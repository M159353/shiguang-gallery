/* ==========================================================================
   拾光图库 · 原图预览页脚本
   通过 viewer.html?id=图片路径 打开，渲染大图与信息
   ========================================================================== */

(function () {
  'use strict';

  var img = document.getElementById('viewerImg');
  var stage = document.getElementById('viewerStage');
  var backLink = document.getElementById('backLink');
  var prevBtn = document.getElementById('prevBtn');
  var nextBtn = document.getElementById('nextBtn');
  var stateEl = document.getElementById('viewerState');
  var body = document.getElementById('viewerBody');
  var countEl = document.getElementById('viewerCount');
  var copyBtn = document.getElementById('copyBtn');
  var loadTip = document.getElementById('stageLoading');

  if (!img) return;

  var esc = window.SG.esc;
  var id = new URLSearchParams(location.search).get('id') || '';
  var fullSrc = '';   // 当前正在等的原尺寸大图，用来区分小图失败

  var prevURL = '';
  var nextURL = '';
  var backURL = 'index.html';

  /* 键盘：左右翻张，Esc 回列表 */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft' && prevURL) location.href = prevURL;
    if (e.key === 'ArrowRight' && nextURL) location.href = nextURL;
    if (e.key === 'Escape') location.href = backURL;
  });

  /* 图片加载失败就明说一下，不留一块空白让人猜 */
  img.addEventListener('error', function () {
    var now = img.getAttribute('src');
    if (!now) return;
    // 小图先顶上时挂了不算，等大图那张再说
    if (fullSrc && now !== fullSrc) return;
    if (loadTip) loadTip.setAttribute('hidden', 'hidden');
    showState('这张图没能显示出来', '刷新一下再试，或者回列表换一张。');
  });

  /* 手机上左右滑，翻上一张下一张 */
  var touchX = 0;
  var touchY = 0;
  var swiped = false;

  document.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) return;
    touchX = e.touches[0].clientX;
    touchY = e.touches[0].clientY;
    swiped = false;
  }, { passive: true });

  document.addEventListener('touchmove', function (e) {
    if (swiped || e.touches.length !== 1) return;
    var dx = e.touches[0].clientX - touchX;
    var dy = e.touches[0].clientY - touchY;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

    swiped = true;
    if (dx > 0 && prevURL) location.href = prevURL;
    if (dx < 0 && nextURL) location.href = nextURL;
  }, { passive: true });

  /* 分类 -> 对应的列表页地址 */
  function listURL(type) {
    return type === 'wallpaper' ? 'wallpapers.html' : 'avatars.html';
  }

  window.SG.loadData()
    .then(function (items) {
      var item = items.filter(function (it) { return it.id === id; })[0];

      if (!item) {
        showState('没有找到这张素材', '它可能已经被移动或删除了，回列表看看其他作品吧。');
        return;
      }

      render(item, items);
    })
    .catch(function (err) {
      showState('素材数据没能加载', '刷新一下再试，还不行就换个浏览器。');
      if (window.console) console.warn('[拾光图库] 数据加载失败：', err);
    });

  /* ----------------------------------------------------------------------
     渲染详情
     ---------------------------------------------------------------------- */
  function render(item, items) {
    var kind = item.type === 'avatar' ? '头像' : '壁纸';
    var who = (item.category || '') + (item.sex || '');
    var name = who ? who + kind : kind;
    var alt = item.title ? name + ' · ' + item.title : name;

    document.title = alt + ' · 拾光图库';

    // 先把列表里那张小图顶上去，页面立刻有东西；原尺寸大图在后台接着下
    fullSrc = item.src;
    if (item.thumb) {
      img.classList.add('is-preview');
      img.setAttribute('src', item.thumb);
    }
    img.setAttribute('alt', alt);

    if (loadTip) loadTip.removeAttribute('hidden');
    var full = new Image();
    full.onload = function () {
      img.classList.remove('is-preview');
      img.setAttribute('src', item.src);
      if (loadTip) loadTip.setAttribute('hidden', 'hidden');
    };
    full.onerror = function () {
      if (loadTip) loadTip.setAttribute('hidden', 'hidden');
    };
    full.src = item.src;

    // 返回对应列表，按钮上写清楚回的是哪个区
    backLink.setAttribute('href', listURL(item.type));
    backLink.textContent = item.type === 'avatar' ? '返回头像列表' : '返回壁纸列表';

    // 同类型内的上一张 / 下一张（和列表同样的倒序：后放的在前）
    var siblings = items
      .filter(function (it) { return it.type === item.type; })
      .reverse();

    var index = siblings.map(function (it) { return it.id; }).indexOf(item.id);
    var prev = index > 0 ? siblings[index - 1] : null;
    var next = index > -1 && index < siblings.length - 1 ? siblings[index + 1] : null;

    setNav(prevBtn, prev, '上一张');
    setNav(nextBtn, next, '下一张');

    // 提前取一下相邻两张，点箭头时几乎不用等
    preload(prev);
    preload(next);

    // 告诉人这是第几张，一共多少张
    if (countEl) {
      countEl.textContent = '第 ' + (index + 1) + ' 张，这一类一共 ' + siblings.length + ' 张';
      countEl.removeAttribute('hidden');
    }

    if (stateEl) stateEl.setAttribute('hidden', 'hidden');
    if (stage) stage.removeAttribute('hidden');
    if (body) body.removeAttribute('hidden');

    markForSearch(item, alt);
  }

  /* 每张图都有自己的地址，别让搜索引擎把带参数的页面当成重复页 */
  function markForSearch(item, alt) {
    var url = location.origin + location.pathname + '?id=' + encodeURIComponent(item.id);

    var link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', url);

    var el = document.getElementById('imgJsonLd');
    if (!el) {
      el = document.createElement('script');
      el.type = 'application/ld+json';
      el.id = 'imgJsonLd';
      document.head.appendChild(el);
    }
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ImageObject',
      'name': alt,
      'contentUrl': new URL(item.src, location.href).href,
      'width': item.w || undefined,
      'height': item.h || undefined,
      'isPartOf': { '@id': 'https://m159353.github.io/shiguang-gallery/#website' }
    });
  }

  /* 复制这一页的链接，别人点开直接看到这张 */
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var url = location.href;
      var back = copyBtn.textContent;

      function done() {
        copyBtn.textContent = '已复制，可以发给别人了';
        setTimeout(function () { copyBtn.textContent = back; }, 1800);
      }

      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', 'readonly');
        ta.style.position = 'fixed';
        ta.style.top = '-999px';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); }
        catch (e) { copyBtn.textContent = '复制不了，长按地址栏复制吧'; }
        document.body.removeChild(ta);
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, fallback);
      } else {
        fallback();
      }
    });
  }

  /* 相邻的图先取一份小图，翻过去时先有东西看，大图再慢慢补 */
  function preload(item) {
    if (!item || !item.thumb) return;
    var probe = new Image();
    probe.src = item.thumb;
  }

  function setNav(btn, target, label) {
    if (!btn) return;
    btn.setAttribute('aria-label', label);

    if (target) {
      btn.setAttribute('href', 'p/' + encodeURIComponent(
        target.id.split('/').pop().replace(/\.[^.]+$/, '')
      ) + '.html');
      btn.removeAttribute('aria-disabled');
    } else {
      btn.removeAttribute('href');
      btn.setAttribute('aria-disabled', 'true');   // 没有就整个藏起来，不留灰块
    }
  }

  function showState(title, desc) {
    if (stage) stage.setAttribute('hidden', 'hidden');
    if (body) body.setAttribute('hidden', 'hidden');
    if (!stateEl) return;

    stateEl.innerHTML =
      '<span class="state-title">' + esc(title) + '</span>' +
      '<span>' + esc(desc) + '</span>' +
      '<a class="btn" href="index.html">回到首页</a>';
    stateEl.removeAttribute('hidden');
  }
})();