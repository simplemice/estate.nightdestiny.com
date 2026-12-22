/*
 * First-visit language detection. Inlined into the <head> of the English (unprefixed) pages only, by scripts/build.mjs.
 * Client-side only: every language URL stays directly reachable, crawlers are never redirected and nothing here touches SEO tags.
 *
 * Priority: 1) saved choice (manual pick, 12 months) -> 2) Cloudflare country via /api/geo -> 3) browser language -> English.
 * Redirects only ever leave an English URL for a prefixed one, so a loop is impossible (prefixed pages do not run this code).
 * Config (/*CFG*\/) is injected at build time: { alt: {lang: hreflang}, home: {lang: '/fr/'}, key, geo }.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else api.run(root);
})(typeof window !== 'undefined' ? window : this, function () {
  var CFG = /*CFG*/ null;
  var DAY = 864e5;
  var COUNTRY = { FR: 'fr', IT: 'it', CN: 'zh', RU: 'ru' };  // one clear language per country; multilingual countries (CH, BE, LU, CA...) are left to the browser
  var SUPPORTED = ['en', 'ru', 'zh', 'fr', 'it'];
  var BOT = /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|bingpreview|lighthouse|pagespeed|gtmetrix|headless|prerender|yandex|baidu|duckduck|ahrefs|semrush|mj12/i;

  // Browser preference: first supported language in the user's own order ('zh-CN' -> zh).
  function fromBrowser(list) {
    for (var i = 0; i < (list || []).length; i++) {
      var p = String(list[i] || '').toLowerCase().split('-')[0];
      if (SUPPORTED.indexOf(p) > -1) return p;
    }
    return null;
  }
  // Country code (or null when unknown) + browser languages -> language.
  function pick(country, langs) {
    var c = String(country || '').toUpperCase();
    return COUNTRY[c] || fromBrowser(langs) || 'en';
  }
  // A stored record is { l: lang, s: 'manual'|'auto', x: expiry ms }.
  function valid(rec, now) {
    return !!rec && SUPPORTED.indexOf(rec.l) > -1 && typeof rec.x === 'number' && rec.x > now;
  }
  // Redirect path: the page's own hreflang alternate (it exists exactly when that translation exists), else the language home.
  function target(lang, altHref, cfg) {
    var path = '';
    if (altHref) { try { path = new URL(altHref, 'https://x.invalid').pathname; } catch (e) { path = ''; } }
    return path || (cfg.home && cfg.home[lang]) || '';
  }
  function isLocalHost(h) { return h === 'localhost' || h === '127.0.0.1' || h === '[::1]'; }

  function run(w) {
    var d = w.document, nav = w.navigator, loc = w.location;
    if (!CFG || nav.webdriver || BOT.test(nav.userAgent || '')) return;
    function store() { try { return w.localStorage; } catch (e) { return null; } }
    function read() {
      var raw = null, rec = null;
      try { var s = store(); raw = s && s.getItem(CFG.key); if (!raw) { var m = d.cookie.match(new RegExp('(?:^|; )' + CFG.key + '=([^;]*)')); raw = m && decodeURIComponent(m[1]); } rec = raw && JSON.parse(raw); } catch (e) { rec = null; }
      return valid(rec, Date.now()) ? rec : null;
    }
    function write(lang, kind, days) {
      var rec = JSON.stringify({ l: lang, s: kind, x: Date.now() + days * DAY });
      try { var s = store(); if (s) s.setItem(CFG.key, rec); } catch (e) {}
      try { d.cookie = CFG.key + '=' + encodeURIComponent(rec) + ';path=/;max-age=' + days * 86400 + ';SameSite=Lax' + (loc.protocol === 'https:' ? ';Secure' : ''); } catch (e) {}
    }
    function go(lang) {
      if (lang === 'en') return;
      var a = d.querySelector('link[rel="alternate"][hreflang="' + (CFG.alt[lang] || lang) + '"]');
      var path = target(lang, a && a.getAttribute('href'), CFG);
      if (!path || path === loc.pathname) return;
      loc.replace(path + loc.search + loc.hash);  // keep query string and fragment; replace() keeps the Back button working
    }
    var rec = read();
    if (rec) { go(rec.l); return; }   // returning visitor: decided before first paint, no network

    var langs = nav.languages && nav.languages.length ? nav.languages : [nav.language || nav.userLanguage];
    var finished = false;
    function fin(country) {
      if (finished) return; finished = true;
      var lang = pick(country, langs);
      write(lang, 'auto', country ? 30 : 1);   // a failed lookup is only remembered for a day, so it is retried
      go(lang);
    }
    var dev = isLocalHost(loc.hostname) && /[?&]nd_geo=([A-Za-z]{2}|none)/.exec(loc.search);  // local testing only, ignored on the live host
    if (dev) { fin(dev[1].toLowerCase() === 'none' ? null : dev[1]); return; }
    if (!w.fetch) { fin(null); return; }
    var ctl = w.AbortController ? new w.AbortController() : null;
    var timer = w.setTimeout(function () { if (ctl) ctl.abort(); fin(null); }, 1500);
    w.fetch(CFG.geo, { cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { w.clearTimeout(timer); fin(j && /^[A-Za-z]{2}$/.test(j.country || '') ? j.country : null); })
      .catch(function () { w.clearTimeout(timer); fin(null); });
  }
  return { pick: pick, fromBrowser: fromBrowser, valid: valid, target: target, run: run, _cfg: function (c) { CFG = c; } };
});
