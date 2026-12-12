# -*- coding: utf-8 -*-
"""
拾光图库 · 更新图片清单

用法：双击运行（或命令行 python 更新图片清单.py）。它会做四件事：
  1. 扫 assets/avatars 和 assets/wallpapers，整理成 data/works.js；
  2. 给缺小图的补一张，放进 assets/thumbs/；
  3. 每张图生成一个独立页面，放进 p/（转发和搜索都认这个地址）；
  4. 重写 sitemap.xml，日期用当天。

文件名格式：分类-性别-名字.webp
    assets/avatars/真人-女-靠窗.webp
    assets/avatars/二次元-男-古风.webp
    assets/wallpapers/二次元-女-黄昏.webp
分类只认「真人」「二次元」开头，紧跟「男」或「女」；名字只用来区分文件。
"""

import datetime
import os
import re
import struct
import time
from urllib.parse import quote

ROOT = os.path.dirname(os.path.abspath(__file__))
FOLDERS = [
    ('assets/avatars', ('jpg', 'jpeg', 'png', 'webp', 'gif', 'avif')),
    ('assets/wallpapers', ('jpg', 'jpeg', 'png', 'webp', 'gif', 'avif')),
]
OUT = os.path.join(ROOT, 'data', 'works.js')
PAGE_DIR = os.path.join(ROOT, 'p')
CATS = ('真人', '二次元')

SITE = 'https://m159353.github.io/shiguang-gallery'
CSS_VER = '20261213n'


def natural_key(name):
    """让 2 排在 10 前面"""
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r'(\d+)', name)]


def image_size(path):
    """读图片文件头里的宽高，读不出来就返回 (0, 0)"""
    try:
        with open(path, 'rb') as f:
            data = f.read(262144)
    except OSError:
        return 0, 0

    if len(data) < 32:
        return 0, 0

    if data[:8] == b'\x89PNG\r\n\x1a\n':
        w, h = struct.unpack('>II', data[16:24])
        return w, h

    if data[:6] in (b'GIF87a', b'GIF89a'):
        w, h = struct.unpack('<HH', data[6:10])
        return w, h

    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        fmt = data[12:16]
        if fmt == b'VP8X':
            w = int.from_bytes(data[24:27], 'little') + 1
            h = int.from_bytes(data[27:30], 'little') + 1
            return w, h
        if fmt == b'VP8 ':
            w, h = struct.unpack('<HH', data[26:30])
            return w & 0x3FFF, h & 0x3FFF
        if fmt == b'VP8L':
            bits = int.from_bytes(data[21:25], 'little')
            w = (bits & 0x3FFF) + 1
            h = ((bits >> 14) & 0x3FFF) + 1
            return w, h
        return 0, 0

    if data[:2] == b'\xff\xd8':
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                i += 2
                continue
            if marker in (0xD9, 0xDA):
                break
            seg = struct.unpack('>H', data[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack('>HH', data[i + 5:i + 9])
                return w, h
            i += 2 + seg
        return 0, 0

    return 0, 0


def collect():
    files, no_cat = [], []

    for folder, exts in FOLDERS:
        full = os.path.join(ROOT, folder)
        if not os.path.isdir(full):
            continue
        for name in os.listdir(full):
            if name.startswith('.'):
                continue
            if name.rsplit('.', 1)[-1].lower() not in exts:
                continue
            files.append(folder + '/' + name)
            if not name.startswith(CATS):
                no_cat.append(name)

    # 按文件修改时间排，先放的在前；时间一样的再看文件名
    files.sort(key=lambda p: (os.path.getmtime(os.path.join(ROOT, p)), natural_key(p)))
    return files, no_cat


def ensure_thumbs(files):
    """列表用的小图，缺了就补一张。装了 Pillow 才会做，没装就跳过。"""
    try:
        from PIL import Image
    except ImportError:
        return []

    made = []
    for f in files:
        src = os.path.join(ROOT, f)
        dst = os.path.join(ROOT, 'assets', 'thumbs', os.path.basename(f))
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
            continue
        try:
            im = Image.open(src)
            if im.mode not in ('RGB', 'L'):
                im = im.convert('RGB')
            im.thumbnail((640, 640), Image.LANCZOS)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            im.save(dst, 'WEBP', quality=80, method=4)
            made.append('assets/thumbs/' + os.path.basename(f))
        except Exception as exc:
            print('缩略图没做成：%s（%s）' % (f, exc))
    return made


def parse_name(path):
    """从文件名取出分类、性别、名字"""
    base = os.path.splitext(os.path.basename(path))[0]
    cat = ''
    for c in CATS:
        if base.startswith(c):
            cat = c
            break
    rest = re.sub(r'^(真人|二次元)[\s\-_]*', '', base)
    sex = ''
    m = re.match(r'^(男|女)[\s\-_]+(.+)$', rest)
    if m:
        sex, rest = m.group(1), m.group(2)
    return cat, sex, (rest or base)


def thumb_color(path):
    """取小图的主色，列表和图页加载前先铺这个色，不会白闪一下"""
    try:
        from PIL import Image
        im = Image.open(os.path.join(ROOT, path)).convert('RGB')
        im = im.resize((1, 1), Image.LANCZOS)
        r, g, b = im.getpixel((0, 0))
        return '#%02x%02x%02x' % (r, g, b)
    except Exception:
        return ''


def build_rows(files):
    """整理出每张图的全部信息，生成页面和 sitemap 都用它"""
    rows = []
    for f in files:
        full = os.path.join(ROOT, f)
        w, h = image_size(full)
        try:
            t = int(os.path.getmtime(full))
        except OSError:
            t = 0

        thumb_rel = 'assets/thumbs/' + os.path.basename(f)
        if os.path.exists(os.path.join(ROOT, thumb_rel)):
            tw, th = image_size(os.path.join(ROOT, thumb_rel))
            thumb = thumb_rel
        else:
            thumb, tw, th = f, w, h

        cat, sex, title = parse_name(f)
        kind = 'avatar' if f.startswith('assets/avatars/') else 'wallpaper'
        base = os.path.splitext(os.path.basename(f))[0]

        rows.append({
            'path': f,
            'w': w, 'h': h,
            'thumb': thumb,
            'tw': tw, 'th': th,
            'c': thumb_color(thumb),
            't': t,
            'cat': cat,
            'sex': sex,
            'title': title,
            'type': kind,
            'base': base,
        })
    return rows


def write(rows):
    lines = [
        '/* 图片清单，由「更新图片清单.py」自动生成，不用手改。',
        '   文件名写成 分类-名字.jpg，例如 真人-窗边.jpg、二次元-青柠.png。名字只用来区分文件，页面不显示。',
        '   w / h 是原图宽高，用来分竖屏和横屏；thumb / tw / th 是列表里用的小图，c 是主色，不用手填。 */',
        '',
        'window.SG_WORKS = [',
    ]
    for r in rows:
        lines.append(
            '  { "path": "%s", "w": %d, "h": %d, "thumb": "%s", "tw": %d, "th": %d, "c": "%s", "t": %d },'
            % (r['path'], r['w'], r['h'], r['thumb'], r['tw'], r['th'], r['c'], r['t']))
    lines.append('];')
    lines.append('')

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as fp:
        fp.write('\n'.join(lines))

    bump_version()


def bump_version():
    """给页面里的 works.js 换个版本号，免得浏览器拿旧清单不刷新"""
    stamp = str(int(time.time()))
    for name in os.listdir(ROOT):
        if not name.lower().endswith('.html'):
            continue
        path = os.path.join(ROOT, name)
        try:
            with open(path, 'r', encoding='utf-8') as fp:
                html = fp.read()
        except OSError:
            continue
        new = re.sub(r'src="data/works\.js(\?v=[^"]*)?"',
                     'src="data/works.js?v=%s"' % stamp, html)
        if new != html:
            with open(path, 'w', encoding='utf-8') as fp:
                fp.write(new)


# ---------------------------------------------------------------------------
# 单图页：每张图一个静态地址，转发和搜索都认
# ---------------------------------------------------------------------------

HEAD = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>__TITLE__</title>
<meta name="description" content="__DESC__">
<meta property="og:type" content="article">
<meta property="og:site_name" content="拾光图库">
<meta property="og:title" content="__OGTITLE__">
<meta property="og:description" content="__DESC__">
<meta property="og:url" content="__URL__">
<meta property="og:image" content="__IMGURL__">
<meta property="og:image:type" content="image/webp">
<meta property="og:image:width" content="__TW__">
<meta property="og:image:height" content="__TH__">
<meta property="og:image:alt" content="__ALT__">
<link rel="canonical" href="__URL__">
<meta name="theme-color" content="#f6f6f4">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="manifest" href="../manifest.webmanifest">
<script src="../js/scrolltop.js?v=%s"></script>
<link rel="stylesheet" href="../css/style.css?v=%s">
__PREFETCH__
<script type="application/ld+json">
__JSONLD__
</script>
</head>
<body class="is-photo">

<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="../index.html">
      <span class="brand-dot"></span>
      <span>拾光图库</span>
    </a>

    <nav class="nav" aria-label="主导航">
      <a href="../index.html">首页</a>
      <a href="../avatars.html">头像专区</a>
      <a href="../wallpapers.html">壁纸专区</a>
      <a href="../sponsor.html">赞助支持</a>
      <a href="../about.html">关于我</a>
    </nav>
  </div>
</header>

<main class="wrap viewer">

  <a class="viewer-back" href="../__LIST__">__BACKTEXT__</a>

  <div class="viewer-stage">
    <h1 class="sr-only">__ALT__</h1>
    <img id="viewerImg" src="../__SRC__" width="__W__" height="__H__" alt="__ALT__" decoding="async"__PRIORITY__>

    __PREVBTN__

    __NEXTBTN__
  </div>

  <p class="viewer-count">__COUNT__</p>

  <section class="support-strip">
    <div class="support-text">
      <strong>这张免费存</strong>
      <p>站里的开销靠赞助这一处撑着，下一批图也靠它。</p>
    </div>
    <a class="btn" href="../sponsor.html">赞助支持</a>
  </section>

  <nav class="page-nav" aria-label="翻页">
    __PAGENAV__
  </nav>

  <div class="viewer-actions">
    <button class="btn btn-ghost" id="copyBtn" type="button">复制这张的链接</button>
  </div>

  <div class="viewer-tip">
    <p><strong>怎么存</strong>：手机上长按图片，选「保存图片」；电脑上右键图片，选「图片另存为」。存下来的就是这张大图，加过水印之类的事没有。</p>
  </div>

  <div class="viewer-next">
    <span>还想要别的？</span>
    <a href="../avatars.html">看更多头像</a>
    <a href="../wallpapers.html">看更多壁纸</a>
  </div>

  __MORE__
</main>

<footer class="site-footer">
  <div class="wrap footer-inner">
    <nav class="footer-nav" aria-label="页脚导航">
      <a href="../index.html">首页</a>
      <a href="../avatars.html">头像专区</a>
      <a href="../wallpapers.html">壁纸专区</a>
      <a href="../sponsor.html">赞助支持</a>
      <a href="../about.html">关于我</a>
    </nav>
    <p>© <span data-year>2026</span> 拾光图库，图片自制，只在这里发布</p>
  </div>
</footer>

<div class="dl-toast" id="dlToast" hidden role="status" aria-live="polite">
  <div class="dl-toast-text">
    <p class="dl-toast-title" id="dlToastTitle">存好了</p>
    <p class="dl-toast-sub" id="dlToastSub">想看这里一直有新图，<a href="../sponsor.html">扫码支持</a></p>
  </div>
  <button class="dl-toast-close" id="dlToastClose" type="button" aria-label="关掉提示">×</button>
</div>

<script src="../js/common.js?v=%s"></script>
<script>
(function () {
  /* 点「返回列表」时留一张条子，列表页凭它才知道这是回来看刚才那一段的；
     刷新、从别处进来都没有这张条子，所以一律从顶部开始 */
  var backLink = document.querySelector('.viewer-back');
  if (backLink) {
    backLink.addEventListener('click', function () {
      try {
        sessionStorage.setItem('sg:back', JSON.stringify({
          p: new URL(backLink.href, location.href).pathname,
          t: Date.now()
        }));
      } catch (e) {}
    });
  }

  var copyBtn = document.getElementById('copyBtn');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var back = copyBtn.textContent;
      function done() {
        copyBtn.textContent = '已复制，可以发给别人了';
        setTimeout(function () { copyBtn.textContent = back; }, 1800);
        showToast('链接复制好了，发给别人就能打开这张', sponsorRound());
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(location.href).then(done, function () { done(); });
      } else {
        done();
      }
    });
  }

  /* ---------- 复制之后那一条提示 ---------- */
  var toast = document.getElementById('dlToast');
  var toastTitle = document.getElementById('dlToastTitle');
  var toastSub = document.getElementById('dlToastSub');
  var toastClose = document.getElementById('dlToastClose');
  var toastTimer = 0;
  var toastEnd = 0;

  function hideToast() {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.hidden = true;
    toast.classList.remove('is-on');
  }

  function showToast(text, withSponsor) {
    if (!toast) return;
    toastTitle.textContent = text;
    if (toastSub) toastSub.hidden = !withSponsor;
    toast.hidden = false;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastEnd = Date.now() + 10000;
    toastTimer = setTimeout(hideToast, 10000);
  }

  if (toastClose) toastClose.addEventListener('click', hideToast);
  if (toast) {
    // 鼠标停在上面就别收了，看完再走
    toast.addEventListener('mouseenter', function () { clearTimeout(toastTimer); });
    toast.addEventListener('mouseleave', function () {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(hideToast, Math.max(2000, toastEnd - Date.now()));
    });
  }

  /* 赞助那行不是每次都出：头两次给，之后每五次一次，存十张图不会被念十遍 */
  function sponsorRound() {
    var n = 0;
    try { n = parseInt(localStorage.getItem('sg:dl') || '0', 10) || 0; } catch (e) { n = 0; }
    n++;
    try { localStorage.setItem('sg:dl', String(n)); } catch (e) {}
    return n <= 2 || n % 5 === 0;
  }

  /* ---------- 键盘：左右翻，Esc 回列表，C 复制链接 ---------- */
  var prev = document.querySelector('.page-nav a:not(.is-off):first-child');
  var next = document.querySelector('.page-nav a:not(.is-off):last-child');
  var back = document.querySelector('.viewer-back');

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft' && prev && prev.href) location.href = prev.href;
    else if (e.key === 'ArrowRight' && next && next.href) location.href = next.href;
    else if (e.key === 'Escape' && back && back.href) location.href = back.href;
    else if ((e.key === 'c' || e.key === 'C') && copyBtn) { e.preventDefault(); copyBtn.click(); }
  });

  // 图上左右滑
  var stage = document.querySelector('.viewer-stage');
  if (stage) {
    var sx = 0, sy = 0, moved = false;
    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      moved = false;
    }, { passive: true });
    stage.addEventListener('touchmove', function () { moved = true; }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      if (!moved || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - sx;
      var dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      if (dx < 0 && next && next.href) location.href = next.href;
      else if (dx > 0 && prev && prev.href) location.href = prev.href;
    });
  }
})();
</script>

</body>
</html>
"""


def page_url(row):
    return SITE + '/p/' + quote(row['base']) + '.html'


def img_url(row):
    return SITE + '/' + quote(row['path'])


def label(row):
    kind = '头像' if row['type'] == 'avatar' else '壁纸'
    who = row['cat'] + row['sex']
    head = (who + kind) if who else kind
    return (head + ' · ' + row['title']) if row['title'] else head


def build_pages(rows):
    os.makedirs(PAGE_DIR, exist_ok=True)

    # 同一类里倒序：后放的在前，和列表页一致
    by_type = {'avatar': [], 'wallpaper': []}
    for r in rows:
        by_type[r['type']].append(r)
    for k in by_type:
        by_type[k].sort(key=lambda r: r['t'])

    written = set()
    for kind, group in by_type.items():
        ordered = list(reversed(group))
        for i, r in enumerate(ordered):
            prev_r = ordered[i - 1] if i > 0 else None
            next_r = ordered[i + 1] if i < len(ordered) - 1 else None
            alt = label(r)
            url = page_url(r)
            desc = '%s，原尺寸 %d×%d，不加水印，点开就能存。拾光图库自制，只在站内发布。' % (
                alt, r['w'], r['h'])

            date = datetime.date.fromtimestamp(r['t']).isoformat()

            jsonld = ('{\n'
                      '  "@context": "https://schema.org",\n'
                      '  "@type": "ImageObject",\n'
                      '  "name": "%s",\n'
                      '  "contentUrl": "%s",\n'
                      '  "thumbnailUrl": "%s",\n'
                      '  "width": %d,\n'
                      '  "height": %d,\n'
                      '  "datePublished": "%s",\n'
                      '  "author": { "@type": "Person", "name": "拾光图库" },\n'
                      '  "isPartOf": { "@id": "%s/#website" },\n'
                      '  "mainEntityOfPage": "%s"\n'
                      '}') % (alt.replace('"', ''), img_url(r), SITE + '/' + quote(r['thumb']),
                              r['w'], r['h'], date, SITE, url)

            if kind == 'avatar':
                list_page, back_text = 'avatars.html', '返回头像列表'
            else:
                list_page, back_text = 'wallpapers.html', '返回壁纸列表'

            prev_btn = ''
            if prev_r:
                prev_btn = ('<a class="stage-nav stage-prev" href="%s.html" aria-label="上一张">\n'
                            '      <span class="stage-arrow">‹</span>\n'
                            '      <span class="stage-label">上一张</span>\n'
                            '    </a>') % quote(prev_r['base'])
            next_btn = ''
            if next_r:
                next_btn = ('<a class="stage-nav stage-next" href="%s.html" aria-label="下一张">\n'
                            '      <span class="stage-arrow">›</span>\n'
                            '      <span class="stage-label">下一张</span>\n'
                            '    </a>') % quote(next_r['base'])

            more = more_block(ordered, i)

            if prev_r:
                pn_prev = '<a href="%s.html">‹ 上一张</a>' % quote(prev_r['base'])
            else:
                pn_prev = '<a class="is-off" aria-disabled="true">‹ 上一张</a>'
            if next_r:
                pn_next = '<a href="%s.html">下一张 ›</a>' % quote(next_r['base'])
            else:
                pn_next = '<a class="is-off" aria-disabled="true">下一张 ›</a>'

            pagenav = ('%s\n  <span class="page-nav-count">%d / %d</span>\n  %s'
                       % (pn_prev, i + 1, len(ordered), pn_next))

            # 下一张的页面先取回来，翻的时候几乎不用等
            prefetch = ''
            if next_r:
                prefetch = '<link rel="prefetch" href="%s.html">' % quote(next_r['base'])

            html = HEAD
            while '%s' in html:
                html = html.replace('%s', CSS_VER)
            html = html.replace('__TITLE__', alt + '｜拾光图库')
            html = html.replace('__OGTITLE__', alt + '｜拾光图库')
            html = html.replace('__DESC__', desc)
            html = html.replace('__URL__', url)
            html = html.replace('__IMGURL__', SITE + '/' + quote(r['thumb']))
            html = html.replace('__JSONLD__', jsonld)
            html = html.replace('__LIST__', list_page)
            html = html.replace('__BACKTEXT__', back_text)
            html = html.replace('__SRC__', quote(r['path']))
            html = html.replace('__W__', str(r['w']))
            html = html.replace('__H__', str(r['h']))
            html = html.replace('__ALT__', alt)
            html = html.replace('__BASE__', r['base'])
            html = html.replace('__TW__', str(r['tw']))
            html = html.replace('__TH__', str(r['th']))
            html = html.replace('__PRIORITY__', ' fetchpriority="high"')
            html = html.replace('__PREVBTN__', prev_btn)
            html = html.replace('__NEXTBTN__', next_btn)
            html = html.replace('__COUNT__', '第 %d 张，这一类一共 %d 张 · %d × %d' % (i + 1, len(ordered), r['w'], r['h']))
            html = html.replace('__MORE__', more)
            html = html.replace('__PAGENAV__', pagenav)
            html = html.replace('__PREFETCH__', prefetch)

            out = os.path.join(PAGE_DIR, r['base'] + '.html')
            with open(out, 'w', encoding='utf-8') as fp:
                fp.write(html)
            written.add(r['base'] + '.html')

    # 清掉改名或删图后留下的旧页
    for name in os.listdir(PAGE_DIR):
        if name.endswith('.html') and name not in written:
            os.remove(os.path.join(PAGE_DIR, name))

    return len(written)


def more_block(ordered, index):
    """同一类、同一方向的另外几张；竖版就推竖版，横版就推横版"""
    cur = ordered[index]
    cur_wide = cur['w'] > cur['h']
    same = [r for r in ordered if (r['w'] > r['h']) == cur_wide]
    pos = same.index(cur)

    picks = []
    for step in (1, 2, 3, -1, -2, -3):
        j = pos + step
        if 0 <= j < len(same) and same[j] not in picks:
            picks.append(same[j])
        if len(picks) == 3:
            break
    if not picks:
        return ''

    cards = []
    for r in picks:
        cards.append(
            '<a class="card" href="%s.html" aria-label="看%s">'
            '<div class="thumb">'
            '<img src="../%s" alt="%s" decoding="async">'
            '</div></a>' % (quote(r['base']), label(r), quote(r['thumb']), label(r)))

    return ('<section class="more-from">\n'
            '    <h2>同类的另外几张</h2>\n'
            '    <div class="grid grid-more">\n      %s\n    </div>\n'
            '  </section>' % '\n      '.join(cards))


# ---------------------------------------------------------------------------
# sitemap：页面 + 每张图，日期用当天
# ---------------------------------------------------------------------------

def build_sitemap(rows):
    today = time.strftime('%Y-%m-%d')
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
           '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']

    pages = [
        ('', '1.0', 'weekly'),
        ('avatars.html', '0.9', 'weekly'),
        ('wallpapers.html', '0.9', 'weekly'),
        ('about.html', '0.5', 'monthly'),
        ('sponsor.html', '0.4', 'monthly'),
    ]
    for p, pri, freq in pages:
        out.append('  <url>')
        out.append('    <loc>%s/%s</loc>' % (SITE, p))
        out.append('    <lastmod>%s</lastmod>' % today)
        out.append('    <changefreq>%s</changefreq>' % freq)
        out.append('    <priority>%s</priority>' % pri)
        out.append('  </url>')

    # 单图页，带上图片本身，图片搜索也能进来
    for r in reversed(rows):
        out.append('  <url>')
        out.append('    <loc>%s</loc>' % page_url(r))
        out.append('    <lastmod>%s</lastmod>' % today)
        out.append('    <changefreq>monthly</changefreq>')
        out.append('    <priority>0.6</priority>')
        out.append('    <image:image>')
        out.append('      <image:loc>%s</image:loc>' % img_url(r))
        out.append('      <image:title>%s</image:title>' % label(r))
        out.append('    </image:image>')
        out.append('  </url>')

    out.append('</urlset>')
    out.append('')

    with open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8') as fp:
        fp.write('\n'.join(out))


def main():
    files, no_cat = collect()
    made = ensure_thumbs(files)
    rows = build_rows(files)
    write(rows)
    pages = build_pages(rows)
    build_sitemap(rows)

    print('清单已更新：%d 张图，%d 个单图页' % (len(rows), pages))
    if made:
        print('补了 %d 张小图，放在 assets/thumbs/' % len(made))
    for r in rows:
        print('  ' + r['path'])

    if no_cat:
        print('')
        print('这些图的名字里没有「真人-」或「二次元-」开头，点分类时会看不到：')
        for n in no_cat:
            print('  ' + n)

    no_size = [r['path'] for r in rows if r['w'] == 0 or r['h'] == 0]
    if no_size:
        print('')
        print('这些图读不到宽高，竖屏 / 横屏筛不出来（不影响正常显示）：')
        for n in no_size:
            print('  ' + n)


if __name__ == '__main__':
    main()