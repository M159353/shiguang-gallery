/* ==========================================================================
   拾光图库 · 原图预览页脚本
   通过 viewer.html?id=图片路径 打开，渲染大图与信息
   ========================================================================== */

(function () {
  'use strict';

  var img = document.getElementById('viewerImg');
  var stage = document.getElementById('viewerStage');
  var downloadBtn = document.getElementById('downloadBtn');
  var backLink = document.getElementById('backLink');
  var prevBtn = document.getElementById('prevBtn');
  var nextBtn = document.getElementById('nextBtn');
  var stateEl = document.getElementById('viewerState');
  var body = document.getElementById('viewerBody');

  if (!img) return;

  var esc = window.SG.esc;
  var id = new URLSearchParams(location.search).get('id') || '';

  var prevURL = '';
  var nextURL = '';
  var backURL = 'index.html';

  // 图片没加载出来时，把「存原图」按钮一起收掉，免得点到空文件
  img.addEventListener('error', function () {
    if (downloadBtn) downloadBtn.setAttribute('hidden', 'hidden');
  });

  /* 键盘：左右翻张，Esc 回列表 */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft' && prevURL) location.href = prevURL;
    if (e.key === 'ArrowRight' && nextURL) location.href = nextURL;
    if (e.key === 'Escape') location.href = backURL;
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
    document.title = (item.type === 'avatar' ? '头像' : '壁纸') + ' · 拾光图库';

    img.setAttribute('src', item.src);
    img.setAttribute('alt', item.type === 'avatar' ? '头像' : '壁纸');

    // 存原图：先走正常下载，个别浏览器不支持 download 时会跳去打开图片，
    // 这里拦下来改成直接存文件，不跳页
    if (downloadBtn && !downloadBtn.getAttribute('data-bound')) {
      downloadBtn.setAttribute('data-bound', '1');
      downloadBtn.addEventListener('click', function (e) {
        var src = downloadBtn.getAttribute('href');
        if (!src || src === '#') return;

        if (typeof fetch !== 'function') return;   // 老浏览器就让链接自己走

        e.preventDefault();
        var name = window.SG.fileName(src) || '图片';

        fetch(src)
          .then(function (res) {
            if (!res.ok) throw new Error('bad status');
            return res.blob();
          })
          .then(function (blob) {
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          })
          .catch(function () {
            // 存不下来（比如直接用本地文件打开），就提示手动存，不跳页
            var tip = document.querySelector('.save-tip');
            if (tip) {
              tip.textContent = '这个浏览器不让网页直接存文件。长按图片选「保存图片」，或者右键「图片另存为」，存下来也是原图。';
            }
          });
      });
    }

    // 保存原图（电脑端直接下载；手机端也可以长按图片保存）
    downloadBtn.setAttribute('href', item.src);
    downloadBtn.setAttribute('download', window.SG.fileName(item.src));

    // 返回对应列表
    backLink.setAttribute('href', listURL(item.type));

    // 同类型内的上一张 / 下一张（和列表同样的倒序：后放的在前）
    var siblings = items
      .filter(function (it) { return it.type === item.type; })
      .reverse();

    var index = siblings.map(function (it) { return it.id; }).indexOf(item.id);
    var prev = index > 0 ? siblings[index - 1] : null;
    var next = index > -1 && index < siblings.length - 1 ? siblings[index + 1] : null;

    setNav(prevBtn, prev, '上一张');
    setNav(nextBtn, next, '下一张');

    if (stateEl) stateEl.setAttribute('hidden', 'hidden');
    if (stage) stage.removeAttribute('hidden');
    if (body) body.removeAttribute('hidden');
  }

  function setNav(btn, target, label) {
    if (!btn) return;
    if (target) {
      btn.setAttribute('href', 'viewer.html?id=' + encodeURIComponent(target.id));
      btn.textContent = label;
      btn.removeAttribute('aria-disabled');
    } else {
      btn.removeAttribute('href');
      btn.setAttribute('aria-disabled', 'true');
      btn.textContent = label;
    }
  }

  function showState(title, desc) {
    if (stage) stage.setAttribute('hidden', 'hidden');
    if (body) body.setAttribute('hidden', 'hidden');
    if (downloadBtn) downloadBtn.setAttribute('hidden', 'hidden');
    if (!stateEl) return;

    stateEl.innerHTML =
      '<span class="state-title">' + esc(title) + '</span>' +
      '<span>' + esc(desc) + '</span>' +
      '<a class="btn" href="index.html">回到首页</a>';
    stateEl.removeAttribute('hidden');
  }
})();