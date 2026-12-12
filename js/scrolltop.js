/* ==========================================================================
   拾光图库 · 管住滚动位置
   浏览器习惯把上次看到的位置记着，刷新一下又把人送回原处。
   这个脚本放在 <head> 最前面，页面还是空白的时候就接管：
   除了「从大图点返回列表」这一种情况，其余进入方式一律从最上面开始看。
   ========================================================================== */

(function () {
  'use strict';

  /* 关掉浏览器自己的滚动记忆，位置由这个站自己决定 */
  if ('scrollRestoration' in history) {
    try { history.scrollRestoration = 'manual'; } catch (e) {}
  }

  /* 只有当上一页明确说「我是从这张列表点回来的」，才接着上次的位置，
     其余全当新开：刷新、从别处进来、点站内导航，都从顶部开始 */
  var allow = false;
  try {
    var raw = sessionStorage.getItem('sg:back');
    if (raw) {
      sessionStorage.removeItem('sg:back');       // 一次一用，不留给下一次刷新
      var v = JSON.parse(raw);
      allow = !!v && v.p === location.pathname && (Date.now() - (v.t || 0)) < 60000;
    }
  } catch (e) {
    allow = false;
  }

  window.SG_ALLOW_RESTORE = allow;

  function toTop() {
    if (window.scrollY || window.pageYOffset) window.scrollTo(0, 0);
    var de = document.documentElement;
    var bd = document.body;
    if (de && de.scrollTop) de.scrollTop = 0;
    if (bd && bd.scrollTop) bd.scrollTop = 0;
  }

  if (allow) return;

  toTop();

  /* 浏览器有时会在图片、字体到位之后再把旧位置塞回来，
     所以头三秒每一帧都盯一下；用户一动手就立刻松手，不跟人抢 */
  var released = false;
  function release() { released = true; }
  ['touchstart', 'wheel', 'pointerdown', 'mousedown', 'keydown'].forEach(function (type) {
    window.addEventListener(type, release, { passive: true, once: true });
  });

  var deadline = Date.now() + 3000;
  function guard() {
    if (released || Date.now() > deadline) return;
    toTop();
    requestAnimationFrame(guard);
  }
  requestAnimationFrame(guard);

  document.addEventListener('DOMContentLoaded', function () {
    if (!released) toTop();
  });

  window.addEventListener('load', function () {
    if (!released) toTop();
  });

  /* 从后退缓存里翻出来（按浏览器返回键），位置本来就是对的，不动它 */
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) released = true;
  });
})();