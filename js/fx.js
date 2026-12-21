/*
 * Secondary-currency equivalent for THB prices (indicative only).
 * The page always contains the original THB price. This script only fills in
 * <small class="usd" data-thb="22840000" data-prefix="From "> elements.
 * Currency by page language: Chinese (zh) pages show CNY, French and Italian pages show EUR, English and Russian show USD.
 * Shared rate service: one fetch per page, cached in localStorage, never blocks rendering.
 * USD providers (no API key, CORS enabled): Frankfurter, fallback open.er-api.com.
 * CNY provider: Frankfurter only (free, no key, commercial use allowed, no attribution required). If it is down and the
 * cached rate is too old, the CNY line stays empty and only the THB price shows.
 */
(function (root) {
  'use strict';

  var CFG = {
    key: 'fx:usd-thb:v1',
    freshMs: 6 * 3600e3,      // reuse cached rate for 6h
    maxStaleMs: 72 * 3600e3,  // if provider is down, keep using last valid rate up to 72h, then show THB only
    timeoutMs: 4000,
    minRate: 5, maxRate: 200  // sanity bounds for THB per USD
  };
  var PROVIDERS = [
    { name: 'Frankfurter (ECB reference rates)', url: 'https://api.frankfurter.dev/v2/rate/USD/THB',
      parse: function (j) { return { rate: j && j.rate, asOf: j && j.date }; } },
    { name: 'ExchangeRate-API (open access)', url: 'https://open.er-api.com/v6/latest/USD',
      parse: function (j) { return { rate: j && j.result === 'success' && j.rates && j.rates.THB, asOf: j && j.time_last_update_utc }; } }
  ];

  // CNY profile (Chinese pages). Rate = CNY per 1 THB; CNY = THB x rate (THB stays the source of truth).
  var CFG_CNY = {
    key: 'fx:thb-cny:v1',
    freshMs: 6 * 3600e3,          // Frankfurter publishes a few times a day; refetch at most every 6h per visitor
    maxStaleMs: 72 * 3600e3,      // provider down: keep last valid rate up to 72h after it was fetched
    maxAgeDays: 7,                // never use a rate whose publication date is older than 7 days (covers weekends/holidays)
    timeoutMs: 4000,
    minRate: 0.1, maxRate: 0.5    // sanity bounds for CNY per THB
  };
  var PROVIDERS_CNY = [
    { name: 'Frankfurter', url: 'https://api.frankfurter.dev/v2/rate/THB/CNY',
      parse: function (j) { return { rate: j && j.base === 'THB' && j.quote === 'CNY' ? j.rate : null, asOf: j && j.date }; } }
  ];
  // EUR profile (French and Italian pages). Rate = EUR per 1 THB; EUR = THB x rate.
  var CFG_EUR = { key: 'ndfx_eur_v1', freshMs: 6 * 3600e3, maxStaleMs: 72 * 3600e3, timeoutMs: 6000, maxAgeDays: 10, minRate: 0.012, maxRate: 0.06 };
  var PROVIDERS_EUR = [
    { name: 'Frankfurter', url: 'https://api.frankfurter.dev/v2/rate/THB/EUR',
      parse: function (j) { return { rate: j && j.base === 'THB' && j.quote === 'EUR' ? j.rate : null, asOf: j && j.date }; } },
    { name: 'ExchangeRate-API', url: 'https://open.er-api.com/v6/latest/THB',
      parse: function (j) { return { rate: j && j.result === 'success' && j.rates ? j.rates.EUR : null, asOf: j && j.time_last_update_unix ? new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10) : null }; } }
  ];
  function isCny() { return pageLang() === 'zh'; }
  function isEur() { var l = pageLang(); return l === 'fr' || l === 'it'; }
  function cfg() { return isCny() ? CFG_CNY : isEur() ? CFG_EUR : CFG; }
  function formatEur(eur, lang) {
    if (typeof eur !== 'number' || !isFinite(eur) || eur <= 0) return '';
    var step = eur >= 100000 ? 1000 : eur >= 10000 ? 100 : 10;
    var r = Math.round(eur / step) * step;
    return r > 0 ? r.toLocaleString(lang === 'it' ? 'it-IT' : 'fr-FR') + '\u00A0\u20AC' : '';
  }
  function renderEur(doc, c) {
    var lang = pageLang(), it = lang === 'it', els = doc.querySelectorAll('[data-thb]'), shown = 0, i, el, txt;
    for (i = 0; i < els.length; i++) {
      el = els[i];
      var n = toNumber(el.getAttribute('data-thb'));
      txt = c && n !== null ? formatEur(n * c.rate, lang) : '';
      if (txt) { el.textContent = (el.getAttribute('data-prefix') || (it ? 'Circa ' : 'Env. ')) + txt + (el.getAttribute('data-suffix') || ''); shown++; }
      else el.textContent = '';
    }
    var notes = doc.querySelectorAll('[data-usd-note]');
    for (i = 0; i < notes.length; i++) {
      var span = notes[i].querySelector('.usd-note-text');
      if (!shown || !c) { if (span) span.textContent = ''; continue; }
      if (!span) { span = doc.createElement('span'); span.className = 'usd-note-text'; notes[i].appendChild(span); }
      var rate = c.rate.toLocaleString(it ? 'it-IT' : 'fr-FR', { maximumFractionDigits: 5 });
      span.textContent = it
        ? ' Importi in euro calcolati al cambio 1 THB = ' + rate + ' EUR (' + c.provider + ', ' + c.asOf + '). Valori indicativi; fanno fede i prezzi in baht.'
        : ' Montants en euros calculés au taux de 1 THB = ' + rate + ' EUR (' + c.provider + ', ' + c.asOf + '). Valeurs indicatives ; les prix en bahts font foi.';
    }
    return shown;
  }

  function validRate(r, c) { c = c || cfg(); return typeof r === 'number' && isFinite(r) && r >= c.minRate && r <= c.maxRate; }
  // Publication date check (CNY only): a missing or too old date means the rate is not shown.
  function recentAsOf(asOf) {
    var t = Date.parse(asOf);
    return isFinite(t) && Date.now() - t < CFG_CNY.maxAgeDays * 86400e3;
  }

  /* ---------- conversion (pure) ---------- */
  function toNumber(v) {
    if (typeof v === 'string') v = v.replace(/[,\s฿]/g, '');
    if (v === '' || v === null || v === undefined) return null;
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : null;
  }
  // USD = THB / (THB per USD); CNY = THB x (CNY per THB). Returns null when input or rate is unusable.
  function convert(thb, rate, cny) {
    var n = toNumber(thb);
    if (cny === undefined) cny = isCny();
    if (n === null || !validRate(rate, cny ? CFG_CNY : CFG)) return null;
    return cny ? n * rate : n / rate;
  }
  // CNY display: nearest 1,000 (amounts under 10,000 CNY, e.g. monthly rents, to the nearest 100 so small values are not distorted).
  // Format: "¥ 4,850,000 CNY". Empty string for anything unusable, so 0 / NaN is never shown.
  function formatCny(cny) {
    if (typeof cny !== 'number' || !isFinite(cny) || cny <= 0) return '';
    var step = cny >= 10000 ? 1000 : 100;
    var r = Math.round(cny / step) * step;
    if (r <= 0) return '';
    return '\u00A5 ' + r.toLocaleString('en-US') + ' CNY';
  }
  // Display rounding only: >=100k -> nearest $1,000; 10k-100k -> $100; below -> $10 (rent).
  function formatUsd(usd, lang) {
    if (typeof usd !== 'number' || !isFinite(usd) || usd <= 0) return '';
    var step = usd >= 100000 ? 1000 : usd >= 10000 ? 100 : 10;
    var r = Math.round(usd / step) * step;
    if (r <= 0) return '';
    if (lang === 'ru') return r.toLocaleString('ru-RU') + '\u00A0$';
    if (lang === 'zh') return r.toLocaleString('zh-CN');
    return '$' + r.toLocaleString('en-US');
  }
  function pageLang() { try { return (root.document.documentElement.lang || 'en').slice(0, 2); } catch (e) { return 'en'; } }

  /* ---------- cache ---------- */
  function store() { try { return root.localStorage; } catch (e) { return null; } }
  function readCache() {
    try {
      var s = store(); if (!s) return null;
      var c = JSON.parse(s.getItem(cfg().key) || 'null');
      if (c && validRate(c.rate) && typeof c.fetchedAt === 'number' && ((!isCny() && !isEur()) || recentAsOf(c.asOf))) return c;
    } catch (e) { /* ignore */ }
    return null;
  }
  function writeCache(c) { try { var s = store(); if (s) s.setItem(cfg().key, JSON.stringify(c)); } catch (e) { /* ignore */ } }

  /* ---------- fetch (single in-flight request) ---------- */
  var inflight = null;
  function fetchOne(p) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, cfg().timeoutMs) : null;
    return root.fetch(p.url, { signal: ctl ? ctl.signal : undefined, headers: { Accept: 'application/json' }, credentials: 'omit' })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status); // includes 429 rate limit
        return res.json();
      })
      .then(function (j) {
        var o = p.parse(j);
        if (!validRate(o.rate)) throw new Error('invalid rate');
        if (isCny()) {
          if (!recentAsOf(o.asOf)) throw new Error('rate too old');
          return { base: 'THB', target: 'CNY', rate: o.rate, asOf: o.asOf, provider: p.name, fetchedAt: Date.now() };
        }
        if (isEur()) {
          if (!recentAsOf(o.asOf)) throw new Error('rate too old');
          return { base: 'THB', target: 'EUR', rate: o.rate, asOf: o.asOf, provider: p.name, fetchedAt: Date.now() };
        }
        return { base: 'USD', target: 'THB', rate: o.rate, asOf: o.asOf || null, provider: p.name, fetchedAt: Date.now() };
      }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function fetchRate() {
    if (inflight) return inflight;
    var i = 0, list = isCny() ? PROVIDERS_CNY : isEur() ? PROVIDERS_EUR : PROVIDERS;
    function next() {
      if (i >= list.length) return Promise.reject(new Error('all providers failed'));
      return fetchOne(list[i++]).catch(next);
    }
    inflight = next().then(function (c) { writeCache(c); inflight = null; return c; },
                           function (e) { inflight = null; throw e; });
    return inflight;
  }

  // Resolves to a usable cache record ({rate,...}) or null. Never rejects.
  function getRate() {
    var c = readCache(), now = Date.now();
    if (c && now - c.fetchedAt < cfg().freshMs) return Promise.resolve(c);
    return fetchRate().catch(function () {
      return c && now - c.fetchedAt < cfg().maxStaleMs ? c : null;
    });
  }

  /* ---------- DOM ---------- */
  function bangkok(ts) {
    try {
      var lg = pageLang(), ru = lg === 'ru', zh = lg === 'zh';
      return new Intl.DateTimeFormat(ru ? 'ru-RU' : zh ? 'zh-CN' : 'en-GB', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts)) + (ru ? ' (время Бангкока)' : zh ? '（曼谷时间）' : ' (Bangkok time)');
    } catch (e) { return ''; }
  }
  function renderCny(doc, c) {
    var els = doc.querySelectorAll('[data-thb]'), shown = 0, i, el, txt;
    for (i = 0; i < els.length; i++) {
      el = els[i];
      txt = c ? formatCny(convert(el.getAttribute('data-thb'), c.rate, true)) : '';
      if (txt) { el.textContent = (el.getAttribute('data-prefix') || '\u7EA6 ') + txt + (el.getAttribute('data-suffix') || ''); shown++; } // same label as the THB line (起价 / 约)
      else el.textContent = '';
    }
    var notes = doc.querySelectorAll('[data-usd-note]');
    for (i = 0; i < notes.length; i++) {
      var span = notes[i].querySelector('.usd-note-text');
      if (!shown || !c) { if (span) span.textContent = ''; continue; }
      if (!span) { span = doc.createElement('span'); span.className = 'usd-note-text'; notes[i].appendChild(span); }
      span.textContent = ' \u4EBA\u6C11\u5E01\u91D1\u989D\u6309 1 \u6CF0\u94E2 = ' + c.rate.toFixed(4) + ' \u4EBA\u6C11\u5E01\u6362\u7B97\uFF08' + c.provider + '\uFF0C\u6C47\u7387\u65E5\u671F ' + c.asOf + '\uFF09\u3002\u53C2\u8003\u6C47\u7387\uFF0C\u4EC5\u4F9B\u53C2\u8003\uFF0C\u5B9E\u9645\u4EA4\u6613\u91D1\u989D\u4EE5\u6CF0\u94E2\u4E3A\u51C6\u3002';
    }
    return shown;
  }
  function render(doc, c) {
    if (isCny()) return renderCny(doc, c);
    if (isEur()) return renderEur(doc, c);
    var els = doc.querySelectorAll('[data-thb]'), shown = 0, i, el, txt, ru = pageLang() === 'ru', zh = pageLang() === 'zh';
    for (i = 0; i < els.length; i++) {
      el = els[i];
      txt = c ? formatUsd(convert(el.getAttribute('data-thb'), c.rate), ru ? 'ru' : zh ? 'zh' : 'en') : '';
      if (txt) { el.textContent = (el.getAttribute('data-prefix') || (ru ? '\u2248 ' : zh ? '约 ' : 'Approx. ')) + txt + (ru ? '' : zh ? ' 美元' : ' USD') + (el.getAttribute('data-suffix') || ''); shown++; }
      else el.textContent = '';
    }
    var notes = doc.querySelectorAll('[data-usd-note]');
    for (i = 0; i < notes.length; i++) {
      var span = notes[i].querySelector('.usd-note-text');
      if (!shown || !c) { if (span) span.textContent = ''; continue; }
      if (!span) { span = doc.createElement('span'); span.className = 'usd-note-text'; notes[i].appendChild(span); }
      span.textContent = zh
        ? ' 美元金额按最新可用汇率换算（1 美元 = ' + c.rate.toFixed(2) + ' 泰铢，' + c.provider + '，更新于 ' + bangkok(c.fetchedAt) + '）。仅供参考；实际转账汇率和手续费会有所不同。'
        : ru
        ? ' Эквивалент в USD рассчитан по последнему доступному курсу (1 USD = ' + c.rate.toFixed(2) + ' THB, ' + c.provider + ', обновлено ' + bangkok(c.fetchedAt) + '). Носит справочный характер; фактические курсы и комиссии при переводе отличаются.'
        : ' USD equivalent calculated using the latest available exchange rate (1 USD = ' + c.rate.toFixed(2) + ' THB, ' + c.provider + ', updated ' + bangkok(c.fetchedAt) + '). Indicative only; actual transfer rates and fees differ.';
    }
    return shown;
  }
  function init(doc) {
    doc = doc || root.document;
    if (!doc || !doc.querySelector('[data-thb]')) return Promise.resolve(0);
    var cached = readCache();
    if (cached && Date.now() - cached.fetchedAt < cfg().maxStaleMs) render(doc, cached); // instant paint from cache
    return getRate().then(function (c) { return render(doc, c); });
  }

  var API = { convert: convert, formatUsd: formatUsd, formatCny: formatCny, formatEur: formatEur, isEur: isEur, configEur: CFG_EUR, configCny: CFG_CNY, _providersCny: PROVIDERS_CNY, getRate: getRate, render: render, init: init, config: CFG, _providers: PROVIDERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else {
    root.NDFX = API;
    if (root.document) {
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { init(); });
      else init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
