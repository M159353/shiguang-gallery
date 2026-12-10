/* ==========================================================================
   拾光图库 · 列表页脚本
   读 data/works.js 里的清单，渲染卡片，按真人 / 二次元筛选
   页面用 #grid 上的 data 属性控制：
     data-mode="list" data-type="avatar|wallpaper"  只显示某一类
     data-mode="home" data-limit="8"                首页混合预览
   ========================================================================== */

(function () {
  'use strict';

  var grid = document.getElementById('grid');
  if (!grid) return;

  var mode = grid.getAttribute('data-mode') || 'list';
  var fixedType = grid.getAttribute('data-type') || '';
  var limit = parseInt(grid.getAttribute('data-limit') || '0', 10) || 0;

  var stateEl = document.getElementById('gridState');
  var filtersEl = document.getElementById('filters');
  var subEl = document.getElementById('filtersSub');
  var resultEl = document.getElementById('resultLine');

  var ALL = null;          // 全部素材
  var BASE = [];           // 当前页面范围内的素材（头像页就只含头像）
  var currentFilter = '全部';
  var currentSex = '';     // 男 / 女 / 空 = 不限
  var currentDir = '';     // 竖屏 v / 横屏 h / 空 = 不限

  /* ---------- 取数据（common.js 里已缓存，不会重复请求） ---------- */
  window.SG.loadData()
    .then(function (list) {
      ALL = list;
      BASE = fixedType ? ALL.filter(function (it) { return it.type === fixedType; }) : ALL;

      window.SG.fillCounts(ALL);
      renderChipCounts();
      bindFilter();
      renderGrid();
    })
    .catch(function (err) {
      if (stateEl) {
        stateEl.innerHTML =
          '<span class="state-title">素材列表没加载出来</span>' +
          '<span>如果是直接双击打开的页面，浏览器会拦着不让读文件，' +
          '用本地服务器打开一下就好。</span>';
        stateEl.removeAttribute('hidden');
      }
      if (window.console) console.warn('[拾光图库] 数据加载失败：', err);
    });

  /* ---------- 筛选 ---------- */
  function bindFilter() {
    if (filtersEl) {
      filtersEl.addEventListener('click', function (e) {
        var btn = e.target.closest('.chip');
        if (!btn) return;

        var next = btn.getAttribute('data-filter') || '全部';
        if (next === currentFilter) return;      // 点的是当前项，不用重绘

        currentFilter = next;
        renderActiveChip();
        renderChipCounts();
        renderGrid();
        flashGrid();
      });
    }

    /* 男女、竖屏横屏：和上面那排互不影响，点一下加上，再点一下取消 */
    if (subEl) {
      subEl.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-sex], [data-dir]');
        if (!btn) return;

        var sex = btn.getAttribute('data-sex');
        var dir = btn.getAttribute('data-dir');

        if (sex) {
          currentSex = currentSex === sex ? '' : sex;
        } else {
          currentDir = currentDir === dir ? '' : dir;
        }

        renderActiveSub();
        renderChipCounts();
        renderGrid();
        flashGrid();
      });
    }

    // 空结果里的「看全部」按钮
    document.addEventListener('click', function (e) {
      var reset = e.target.closest('[data-reset-filter]');
      if (!reset) return;
      e.preventDefault();
      currentFilter = '全部';
      currentSex = '';
      currentDir = '';
      renderActiveChip();
      renderActiveSub();
      renderChipCounts();
      renderGrid();
      flashGrid();
    });
  }

  /* 换分类后，让列表有一次看得见的刷新：
     内容淡入，并且列表不在视野里时带过去 */
  function flashGrid() {
    grid.classList.remove('is-swap');
    void grid.offsetWidth;
    grid.classList.add('is-swap');

    var box = grid.getBoundingClientRect();
    var toolbar = filtersEl ? filtersEl.getBoundingClientRect() : box;
    var headerEl = document.querySelector('.site-header');
    var headerH = headerEl ? headerEl.offsetHeight : 0;

    if (box.top < headerH + 60 || box.top > window.innerHeight - 140) {
      var target = window.scrollY + box.top - (headerH + toolbar.height + 28);
      window.scrollTo({ top: Math.max(target, 0), behavior: 'smooth' });
    }
  }

  function renderActiveChip() {
    if (!filtersEl) return;
    Array.prototype.forEach.call(filtersEl.querySelectorAll('.chip'), function (chip) {
      var on = chip.getAttribute('data-filter') === currentFilter;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function renderActiveSub() {
    if (!subEl) return;
    Array.prototype.forEach.call(subEl.querySelectorAll('[data-sex]'), function (chip) {
      var on = chip.getAttribute('data-sex') === currentSex;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(subEl.querySelectorAll('[data-dir]'), function (chip) {
      var on = chip.getAttribute('data-dir') === currentDir;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ---------- 数量统计 ---------- */
  function matchedByCat(it) {
    return currentFilter === '全部' || it.category === currentFilter;
  }

  // 筛选按钮上的数字，按当前页面范围统计
  function renderChipCounts() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-chip-count]'), function (el) {
      var key = el.getAttribute('data-chip-count');
      var n = key === 'all'
        ? BASE.length
        : BASE.filter(function (it) { return it.category === key; }).length;
      el.textContent = n;
    });

    // 男女跟着分类走
    Array.prototype.forEach.call(document.querySelectorAll('[data-sex-count]'), function (el) {
      var key = el.getAttribute('data-sex-count');
      el.textContent = BASE.filter(function (it) {
        return matchedByCat(it) && it.sex === key;
      }).length;
    });

    // 竖屏横屏再叠一层性别
    Array.prototype.forEach.call(document.querySelectorAll('[data-dir-count]'), function (el) {
      var key = el.getAttribute('data-dir-count');
      el.textContent = BASE.filter(function (it) {
        if (!matchedByCat(it)) return false;
        if (currentSex && it.sex !== currentSex) return false;
        return it.orient === key;
      }).length;
    });
  }

  /* ---------- 列表 ---------- */
  function renderGrid() {
    var list = BASE.filter(function (it) {
      if (!matchedByCat(it)) return false;
      if (currentSex && it.sex !== currentSex) return false;
      if (currentDir && it.orient !== currentDir) return false;
      return true;
    }).reverse();   // 清单是按放图先后排的，倒过来就是后放的在前

    if (limit > 0) list = list.slice(0, limit);

    // 结果数量，让筛选的动静看得见
    if (resultEl) {
      var label = [];
      if (currentFilter !== '全部') label.push(currentFilter);
      if (currentSex) label.push(currentSex);
      if (currentDir === 'v') label.push('竖屏');
      if (currentDir === 'h') label.push('横屏');

      resultEl.textContent = label.length
        ? label.join(' ') + ' ' + list.length + ' 张'
        : '共 ' + list.length + ' 张';
    }

    if (!list.length) {
      grid.innerHTML = '';
      var filtered = BASE.length && (currentFilter !== '全部' || currentSex || currentDir);
      showState(
        filtered ? '这个条件还没有图' : '还没有放图',
        filtered ? '换个条件看看，或者点下面回到全部。' : '图放进去就会出现在这里。',
        !!filtered
      );
      return;
    }

    if (stateEl) {
      stateEl.setAttribute('hidden', 'hidden');
      stateEl.classList.remove('is-empty');
    }

    var thumbExtra = mode === 'home' ? 'is-mixed' : '';
    grid.innerHTML = list.map(function (it, i) {
      return cardHTML(it, thumbExtra, i);
    }).join('');
  }

  /* 从详情页退回来时，有的手机浏览器会直接把上次的列表还原，
     图片不重新请求，看着像只剩刚看过的那一张。回来就重画一遍。 */
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && BASE.length) renderGrid();
  });

  function cardHTML(item, thumbExtra, index) {
    var esc = window.SG.esc;
    var thumbClass = thumbExtra || window.SG.thumbClass(item.type);
    var alt = item.type === 'avatar' ? '头像' : '壁纸';
    // 前几张直接加载，剩下的再懒加载，省得来回切页时一片空白
    var loading = (index || 0) < 8 ? 'eager' : 'lazy';

    // 壁纸按原图比例出卡，竖的横的都完整显示，不裁
    var ratio = '';
    if (!thumbExtra && item.type === 'wallpaper' && item.w > 0 && item.h > 0) {
      var r = item.w / item.h;
      if (r > 1.9) r = 1.9;
      if (r < 0.5) r = 0.5;
      ratio = ' style="--ratio: ' + r.toFixed(4) + '"';
    }

    return '<a class="card" href="viewer.html?id=' + encodeURIComponent(item.id || '') + '" aria-label="看原图">' +
        '<div class="thumb ' + thumbClass + '"' + ratio + '>' +
          '<img src="' + esc(item.src) + '" alt="' + alt + '" loading="' + loading + '" decoding="async">' +
          '<span class="thumb-fallback" hidden>' +
            '<span class="ph-mark"></span>' +
            '<span class="ph-text">稍后补上</span>' +
          '</span>' +
          '<span class="thumb-hint">看原图</span>' +
        '</div>' +
      '</a>';
  }

  function showState(title, desc, withReset) {
    if (!stateEl) return;
    stateEl.classList.add('is-empty');
    stateEl.innerHTML =
      '<span class="state-title">' + window.SG.esc(title) + '</span>' +
      '<span>' + window.SG.esc(desc) + '</span>' +
      (withReset ? '<button class="btn" type="button" data-reset-filter>看全部</button>' : '');
    stateEl.removeAttribute('hidden');
  }
})();