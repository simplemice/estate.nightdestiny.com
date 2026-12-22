/* Remembers a manual language choice (12 months). Loaded on every page; the choice always beats GeoIP and the browser language.
 * Same storage record as js/lang-detect.js: { l: lang, s: 'manual', x: expiry ms } in localStorage + a first-party cookie. */
(function () {
  var KEY = 'nd_lang';
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.lang-switch a[data-lang]');
    if (!a) return;
    var rec = JSON.stringify({ l: a.getAttribute('data-lang'), s: 'manual', x: Date.now() + 365 * 864e5 });
    try { localStorage.setItem(KEY, rec); } catch (err) {}
    try { document.cookie = KEY + '=' + encodeURIComponent(rec) + ';path=/;max-age=31536000;SameSite=Lax' + (location.protocol === 'https:' ? ';Secure' : ''); } catch (err) {}
  }, true);
})();
