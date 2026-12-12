/* ==========================================================================
   拾光图库 · 全站公用脚本
   负责：清单解析、数量统计、返回顶部、图片加载失败占位、页脚年份
   ========================================================================== */

(function () {
  'use strict';

  var CATS = ['真人', '二次元'];

  /* ----------------------------------------------------------------------
     0. 滚动位置
        刷新、从别处进来都从顶部开始看；只有从大图点「返回列表」才接上次的位置。
        具体由 head 里的 js/scrolltop.js 在页面空白时就接管，这里不再重复处理
     ---------------------------------------------------------------------- */

  /* ----------------------------------------------------------------------
     1. 读清单（data/works.js 里的 window.SG_WORKS）
        每项是 { path, w, h }，也兼容只写路径的旧格式
        文件名就是信息：分类-标题.jpg
     ---------------------------------------------------------------------- */
  function toItem(raw) {
    var path = typeof raw === 'string' ? raw : (raw && raw.path) || '';
    var w = (raw && raw.w) || 0;
    var h = (raw && raw.h) || 0;

    // 列表里用的那张小图，放在 assets/thumbs/，和原图同名
    var thumb = (raw && raw.thumb) || path
      .replace('assets/avatars/', 'assets/thumbs/')
      .replace('assets/wallpapers/', 'assets/thumbs/');
    var tw = (raw && raw.tw) || 0;
    var th = (raw && raw.th) || 0;
    var color = (raw && raw.c) || '';

    var type = path.indexOf('assets/avatars/') === 0 ? 'avatar' : 'wallpaper';
    var base = path.split('/').pop().replace(/\.[^.]+$/, '');

    var category = '';
    for (var i = 0; i < CATS.length; i++) {
      if (base.indexOf(CATS[i]) === 0) { category = CATS[i]; break; }
    }

    // 去掉分类前缀后，如果紧跟「男」「女」，那就是性别，剩下的才是标题
    var rest = base.replace(/^(真人|二次元)[\s\-_]*/, '');
    var sex = '';
    var sexMatch = rest.match(/^(男|女)[\s\-_]+(.+)$/);
    if (sexMatch) {
      sex = sexMatch[1];
      rest = sexMatch[2];
    }

    var title = rest || base;

    // 长边在高就是竖屏，读不到尺寸的留空，两种方向里都不藏它
    var orient = '';
    if (w > 0 && h > 0) orient = h >= w ? 'v' : 'h';

    return {
      id: path,
      src: path,
      thumb: thumb,
      type: type,
      category: category,
      sex: sex,
      title: title,
      w: w,
      h: h,
      tw: tw,
      th: th,
      color: color,
      orient: orient
    };
  }

  function loadData() {
    var files = window.SG_WORKS || [];
    return Promise.resolve(files.map(toItem));
  }

  /* ----------------------------------------------------------------------
     2. 数量统计
     [data-count="all|avatar|wallpaper|真人|二次元"] 显示对应数量，
     可加 data-suffix="张" 补个单位
     ---------------------------------------------------------------------- */
  function countBy(key, list) {
    if (key === 'all') return list.length;
    if (key === 'avatar' || key === 'wallpaper') {
      return list.filter(function (it) { return it.type === key; }).length;
    }
    return list.filter(function (it) { return it.category === key; }).length;
  }

  function fillCounts(list) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-count]'), function (el) {
      var n = countBy(el.getAttribute('data-count'), list);
      var suffix = el.getAttribute('data-suffix');
      var zero = el.getAttribute('data-zero');

      if (n === 0 && zero !== null) {
        el.textContent = zero;
        return;
      }
      el.textContent = n + (suffix ? ' ' + suffix : '');
    });
  }

  /* ----------------------------------------------------------------------
     3. 返回顶部按钮
     ---------------------------------------------------------------------- */
  var backTop = document.getElementById('backTop');

  if (backTop) {
    var toggleBackTop = function () {
      var top = window.pageYOffset || document.documentElement.scrollTop || 0;
      backTop.classList.toggle('is-show', top > 420);
    };

    window.addEventListener('scroll', toggleBackTop, { passive: true });
    toggleBackTop();

    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ----------------------------------------------------------------------
     3.5 筛选条吸顶：页头多高算出来，滑到顶时给条阴影
     ---------------------------------------------------------------------- */
  var headerEl = document.querySelector('.site-header');
  var toolbarEl = document.querySelector('.toolbar');

  function headerHeight() {
    return headerEl ? headerEl.offsetHeight : 0;
  }

  function syncHeaderHeight() {
    document.documentElement.style.setProperty('--header-h', headerHeight() + 'px');
    updateStuck();
  }

  function updateStuck() {
    if (!toolbarEl) return;
    var top = toolbarEl.getBoundingClientRect().top;
    toolbarEl.classList.toggle('is-stuck', top <= headerHeight() + 1);
  }

  if (toolbarEl) {
    window.addEventListener('scroll', updateStuck, { passive: true });
    window.addEventListener('resize', syncHeaderHeight, { passive: true });
    window.addEventListener('load', syncHeaderHeight);
    syncHeaderHeight();
  }

  /* ----------------------------------------------------------------------
     4. 图片：加载成功标记，失败时显示占位
     事件委托，所有图片统一处理，新增图片不用改代码
     ---------------------------------------------------------------------- */
  document.addEventListener('load', function (event) {
    var img = event.target;
    if (img && img.tagName === 'IMG') {
      img.setAttribute('data-loaded', '1');
    }
  }, true);

  document.addEventListener('error', function (event) {
    var img = event.target;
    if (!img || img.tagName !== 'IMG' || img.getAttribute('data-failed') === '1') {
      return;
    }

    img.setAttribute('data-failed', '1');
    img.style.display = 'none';

    var box = img.parentElement;
    var fallback = box ? box.querySelector('.thumb-fallback') : null;
    if (fallback) fallback.removeAttribute('hidden');
  }, true);

  /* ----------------------------------------------------------------------
     5. 页脚年份
     ---------------------------------------------------------------------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  /* ----------------------------------------------------------------------
     7. 对外暴露的小工具
     ---------------------------------------------------------------------- */
  window.SG = {
    loadData: loadData,
    countBy: countBy,
    fillCounts: fillCounts,

    /* 转义 JSON 里的文字，防止特殊字符破坏页面 */
    esc: function (value) {
      if (value === null || value === undefined) return '';
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    /* 取文件名，占位提示里显示该放哪个文件 */
    fileName: function (path) {
      if (!path) return '';
      var parts = String(path).split('/');
      return parts[parts.length - 1];
    }
  };

  // 页面里有数量占位就先填上（列表页由 gallery.js 再次渲染，结果一致）
  if (document.querySelector('[data-count]')) {
    loadData().then(fillCounts).catch(function () { /* 读取失败交给具体页面提示 */ });
  }
})();