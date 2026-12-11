/* WeChat contact dialog. Loaded only on the Chinese home page, project pages and contact page (scripts/build.mjs decides).
 * Opens #wechat-modal from any [data-wechat-open], closes on the close button, the backdrop or Esc, and returns focus.
 * [data-wechat-copy] copies the WeChat ID when one is configured in PageCMS. */
(function () {
  'use strict';
  var modal = document.getElementById('wechat-modal');
  var last = null;

  function open(trigger) {
    if (!modal) return;
    last = trigger || document.activeElement;
    modal.hidden = false;
    document.documentElement.classList.add('wc-open');
    var c = modal.querySelector('.wc-close');
    if (c) c.focus();
    try { if (window.gtag) gtag('event', 'generate_lead', { method: 'wechat_qr', page_path: location.pathname, language: 'zh-Hans' }); } catch (e) { /* analytics optional */ }
  }
  function close() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.documentElement.classList.remove('wc-open');
    if (last && last.focus) last.focus();
  }
  function copy(btn) {
    var id = btn.getAttribute('data-wechat-copy') || '';
    var done = function () {
      var t = btn.textContent;
      btn.textContent = btn.getAttribute('data-done') || '✓';
      setTimeout(function () { btn.textContent = t; }, 1800);
    };
    fallback(id); // synchronous copy inside the click (works without clipboard permission)
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(id).catch(function () { /* already copied above */ }); } catch (e) { /* ignore */ }
    done();
  }
  function fallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    var o = t.closest && t.closest('[data-wechat-open]');
    if (o) { e.preventDefault(); open(o); return; }
    if (t.closest && t.closest('[data-wechat-close]')) { close(); return; }
    var c = t.closest && t.closest('[data-wechat-copy]');
    if (c) { copy(c); return; }
    if (modal && t === modal) close(); // click on the backdrop
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab' && modal && !modal.hidden) { // keep focus inside the dialog
      var f = modal.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      var first = f[0], lastEl = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    }
  });
})();
