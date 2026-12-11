# -*- coding: utf-8 -*-
"""
拾光图库 · 更新图片清单

用法：把这个文件和 assets、data 放在同一个文件夹里，双击运行（或在命令行执行
python 更新图片清单.py）。它会扫一遍 assets/avatars 和 assets/wallpapers，
把图片名字整理进 data/works.js，刷新网页就能看到。

文件名格式：分类-名字.jpg，名字只用来区分文件，页面上不显示
    assets/avatars/真人-窗边.jpg
    assets/avatars/二次元-青柠.jpg
    assets/wallpapers/真人-雨后.jpg
分类只认「真人」「二次元」开头。没写分类的图会出现在「全部」里，但点分类看不到。
"""

import os
import re
import struct
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
FOLDERS = [
    ('assets/avatars', ('jpg', 'jpeg', 'png', 'webp', 'gif', 'avif')),
    ('assets/wallpapers', ('jpg', 'jpeg', 'png', 'webp', 'gif', 'avif')),
]
OUT = os.path.join(ROOT, 'data', 'works.js')
CATS = ('真人', '二次元')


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


def write(files):
    lines = [
        '/* 图片清单，由「更新图片清单.py」自动生成，不用手改。',
        '   文件名写成 分类-名字.jpg，例如 真人-窗边.jpg、二次元-青柠.png。名字只用来区分文件，页面不显示。',
        '   w / h 是原图宽高，用来分竖屏和横屏，不用手填。 */',
        '',
        'window.SG_WORKS = [',
    ]
    for f in files:
        w, h = image_size(os.path.join(ROOT, f))
        try:
            import_time = int(os.path.getmtime(os.path.join(ROOT, f)))
        except OSError:
            import_time = 0
        lines.append('  { "path": "%s", "w": %d, "h": %d, "t": %d },' % (f, w, h, import_time))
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


def main():
    files, no_cat = collect()
    write(files)

    print('清单已更新：%d 张图' % len(files))
    for f in files:
        print('  ' + f)

    if no_cat:
        print('')
        print('这些图的名字里没有「真人-」或「二次元-」开头，点分类时会看不到：')
        for n in no_cat:
            print('  ' + n)

    # 尺寸读不出来，壁纸页的竖屏 / 横屏就分不进去
    no_size = [f for f in files if image_size(os.path.join(ROOT, f)) == (0, 0)]
    if no_size:
        print('')
        print('这些图读不到宽高，竖屏 / 横屏筛不出来（不影响正常显示）：')
        for n in no_size:
            print('  ' + n)


if __name__ == '__main__':
    main()