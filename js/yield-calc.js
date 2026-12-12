/*
 * Phuket rental yield & property investment calculator (guide page) + "show all projects" toggle on area pages.
 * Two property types only: Condo and Villa (townhouses are Villa). Nothing is invented: only price and rent carry example values
 * (flagged), every cost is optional and a blank field means "not included".
 *   total investment   = price + legal/transfer (THB or % of price) + furniture/setup
 *   gross income       = long-term: rent x (12 - vacant months)   |   short-term: average nightly rate x booked nights
 *                        hybrid: short-term in the first N months of the year + long-term rent x (12 - N - empty months)
 *   management         = commission % x gross income (hybrid: one % on the short-term part, one on the long-term part)
 *   net operating inc. = gross income - management - operating expenses (repairs, maintenance, insurance, common area fee,
 *                        cleaning, platform commissions, utilities, other)
 *   gross yield        = gross income / purchase price x 100
 *   net yield          = net operating income / total investment x 100
 *   payback            = total investment / net operating income (only when positive)
 * Tax or other deductions are shown separately after operating income. USD/CNY equivalents are filled by js/fx.js.
 */
(function () {
  'use strict';

  var EXP = ['rep', 'mnt', 'ins', 'cam', 'cln', 'utl', 'oth'];
  var EXP_KEY = { rep: 'e_rep', mnt: 'e_mnt', ins: 'e_ins', cam: 'e_cam', cln: 'e_cln', utl: 'e_utl', oth: 'e_oth' };
  var pos = function (x) { return x > 0 ? x : 0; };

  // gross income of one strategy. s: numbers or null (blank)
  function grossOf(kind, s) {
    if (kind === 'lt') {
      var f = s.vac === null ? 1 : (12 - s.vac) / 12;
      return { gross: pos(s.rent) * 12 * f, complete: pos(s.rent) > 0, occEntered: s.vac !== null, factor: f };
    }
    if (kind === 'hy') {
      var h = hybridParts(s);
      return { gross: h.gs + h.gl, gs: h.gs, gl: h.gl, parts: h, occEntered: true,
        complete: s.stm !== null && pos(s.rate) > 0 && pos(s.nights) > 0 && (h.m >= 12 || pos(s.rent) > 0) };
    }
    return { gross: pos(s.rate) * pos(s.nights), complete: pos(s.rate) > 0 && pos(s.nights) > 0, occEntered: true };
  }
  // hybrid: short-term during m months (high season), long-term rent in the remaining months, minus empty months between tenants
  function hybridParts(s) {
    var m = Math.min(12, pos(s.stm)), ltm = Math.max(0, 12 - m - pos(s.vac));
    return { m: m, ltm: ltm, gs: pos(s.rate) * pos(s.nights), gl: pos(s.rent) * ltm };
  }
  var legalOf = function (sh) { return pos(sh.legal) > 0 ? (sh.legalu === 'pct' ? pos(sh.price) * sh.legal / 100 : sh.legal) : 0; };
  var totalOf = function (sh) { return pos(sh.price) + legalOf(sh) + pos(sh.furn); };
  // costs for a given gross income (clamp=false keeps the formula linear for the target solver)
  function fin(s, G) {
    var plat = pos(s.plat) > 0 ? (s.platu === 'pct' ? G * s.plat / 100 : s.plat) : 0;
    var other = EXP.reduce(function (a, k) { return a + pos(s[k]); }, 0);
    var opex = other + plat;
    var mgmt = pos(s.mgmt) > 0 ? G * s.mgmt / 100 : 0;
    return { plat: plat, other: other, opex: opex, mgmt: mgmt, noi: G - mgmt - opex };
  }
  // hybrid costs: shared yearly costs count once; cleaning and platform fees only on the short-term income; two commission rates
  function finH(s, gs, gl) {
    var plat = pos(s.plat) > 0 ? (s.platu === 'pct' ? gs * s.plat / 100 : s.plat) : 0;
    var other = EXP.reduce(function (a, k) { return a + pos(s[k]); }, 0);
    var opex = other + plat;
    var mgmt = (pos(s.mgmts) > 0 ? gs * s.mgmts / 100 : 0) + (pos(s.mgmtl) > 0 ? gl * s.mgmtl / 100 : 0);
    return { plat: plat, other: other, opex: opex, mgmt: mgmt, noi: gs + gl - mgmt - opex };
  }
  function computeStrategy(sh, kind, s) {
    var g = grossOf(kind, s), f = kind === 'hy' ? finH(s, g.gs, g.gl) : fin(s, g.gross);
    var total = totalOf(sh);
    var tax = pos(s.tax) > 0 ? (s.taxu === 'pct' ? Math.max(f.noi, 0) * s.tax / 100 : s.tax) : 0;
    var incl = [], excl = [];
    ((kind === 'hy' ? pos(s.mgmts) > 0 || pos(s.mgmtl) > 0 : pos(s.mgmt) > 0) ? incl : excl).push('mgmt');
    EXP.forEach(function (k) { (pos(s[k]) > 0 ? incl : excl).push(k); });
    (pos(s.plat) > 0 ? incl : excl).push('plat');
    (tax > 0 ? incl : excl).push('tax');
    return {
      kind: kind, complete: g.complete, occEntered: g.occEntered, gross: g.gross, mgmt: f.mgmt, opex: f.opex, noi: f.noi,
      month: f.noi / 12, tax: tax, after: f.noi - tax, total: total,
      grossYield: sh.price > 0 ? g.gross / sh.price * 100 : null, netYield: total > 0 ? f.noi / total * 100 : null,
      payback: f.noi > 0 && total > 0 ? total / f.noi : null, netAfter: tax > 0 && total > 0 ? (f.noi - tax) / total * 100 : null,
      occupancy: occupancyOf(kind, s), incl: incl, excl: excl, parts: g.parts || null, gs: g.gs, gl: g.gl
    };
  }
  // share of the year with a guest or tenant, in percent
  function occupancyOf(kind, s) {
    if (kind === 'lt') return grossOf('lt', s).factor * 100;
    if (kind === 'st') return pos(s.nights) / 365 * 100;
    return Math.min(100, (pos(s.nights) + hybridParts(s).ltm * 365 / 12) / 365 * 100);
  }
  // income needed to cover the entered costs (before tax): a zero-yield target
  function breakEvenOf(sh, kind, s) {
    var t = targetOf(sh, kind, s, 0);
    if (t.status === 'margin' || (kind !== 'hy' && t.need === undefined)) return null;
    if (kind === 'hy') return { rent: t.rent };
    return { need: t.need, over: t.need > (kind === 'lt' ? 12 : 365) + 0.0001 };
  }
  // multi-year view: income and fixed costs grow by the user's own yearly percentages; percentage costs follow income
  function projectOf(sh, kind, s, years, rg, cg) {
    var rows = [], cum = 0, back = null, total = totalOf(sh);
    for (var n = 1; n <= years; n++) {
      var c = {}, fr = Math.pow(1 + rg / 100, n - 1), fc = Math.pow(1 + cg / 100, n - 1);
      Object.keys(s).forEach(function (k) { c[k] = s[k]; });
      ['rent', 'rate'].forEach(function (k) { if (pos(c[k]) > 0) c[k] *= fr; });
      EXP.forEach(function (k) { if (pos(c[k]) > 0) c[k] *= fc; });
      if (c.platu !== 'pct' && pos(c.plat) > 0) c.plat *= fc;
      if (c.taxu !== 'pct' && pos(c.tax) > 0) c.tax *= fc;
      var net = computeStrategy(sh, kind, c).after;
      cum += net;
      if (back === null && total > 0 && cum >= total) back = n;
      rows.push({ y: n, net: net, cum: cum });
    }
    return { rows: rows, back: back, cum: cum };
  }
  // required income for a desired net yield (linear in gross income: noi = a*G + b)
  function targetOf(sh, kind, s, y) {
    var total = totalOf(sh);
    if (kind === 'hy') {
      // short-term income is kept as entered; solve the long-term rent that reaches the target
      var h = hybridParts(s), b0 = finH(s, 0, 0).noi, as = finH(s, 1, 0).noi - b0, al = finH(s, 0, 1).noi - b0;
      var rq = y / 100 * total, o = { reqNoi: rq, status: '' };
      if (!(al > 0) || !(h.ltm > 0)) { o.status = 'margin'; return o; }
      var gl = (rq - b0 - as * h.gs) / al;
      o.gross = h.gs + Math.max(0, gl); o.month = o.gross / 12; o.rent = Math.max(0, gl) / h.ltm;
      o.status = gl <= 0 ? 'met' : 'ok';
      return o;
    }
    var b = fin(s, 0).noi, a = fin(s, 1).noi - b;
    var reqNoi = y / 100 * total, out = { reqNoi: reqNoi, status: '' };
    if (!(a > 0)) { out.status = 'margin'; return out; }
    var G = Math.max(0, (reqNoi - b) / a);
    out.gross = G; out.month = G / 12;
    var need = null, cap;
    if (kind === 'lt') {
      var g = grossOf('lt', s);
      if (!(g.factor > 0)) { out.status = 'vac'; return out; }
      out.rent = G / (12 * g.factor);
      if (pos(s.rent) > 0) { need = G / s.rent; cap = 12; }
    } else {
      if (pos(s.nights) > 0) out.nightly = G / s.nights;
      if (pos(s.rate) > 0) { need = G / s.rate; cap = 365; }
    }
    if (need !== null) { out.need = need; out.status = need > cap + 0.0001 ? 'over' : need > (kind === 'lt' ? 11 : 270) + 0.0001 ? 'tight' : 'ok'; }
    return out;
  }
  window.NDYield = { strategy: computeStrategy, target: targetOf, breakEven: breakEvenOf, project: projectOf };

  function setup(root) {
    var form = root.querySelector('.yc-inputs');
    var I = JSON.parse(root.querySelector('[data-yc-i18n]').textContent);
    var lang = root.getAttribute('data-lang');
    var loc = root.getAttribute('data-locale') || 'en-US';
    var nf = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
    var pf = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    var yf = new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    var $ = function (k) { return root.querySelector('[data-yc="' + k + '"]'); };
    var el = function (n) { return form.elements[n]; };
    var t = function (k, v) { var s = I['yc.' + k] || k; if (v) Object.keys(v).forEach(function (x) { s = s.replace('{' + x + '}', v[x]); }); return s; };
    var thb = function (n) { return (n < 0 ? '−' : '') + '฿' + nf.format(Math.abs(Math.round(n))); };
    var pct = function (n) { return n === null || !isFinite(n) ? '-' : pf.format(n) + '%'; };
    var NA = '-';
    var project = null, projects = null;

    function val(n) {
      var e = el(n); if (!e) return null;
      if (e.validity && e.validity.badInput) return NaN;
      if (e.value === '') return null;
      var x = Number(e.value);
      return isFinite(x) ? x : NaN;
    }
    function visibleStrats() {
      var cmp = el('cmp').checked, sel = form.querySelector('[name="strategy"]:checked').value;
      return cmp ? ['lt', 'st', 'hy'] : [sel];
    }
    function readShared() { return { price: val('price'), legal: val('legal'), legalu: el('legalu').value, furn: val('furn') }; }
    function readStrat(pre) {
      var g = function (k) { return val(pre + '_' + k); }, o = function (k) { return el(pre + '_' + k).value; };
      var s = { mgmt: g('mgmt'), plat: g('plat'), platu: o('platu'), tax: g('tax'), taxu: o('taxu') };
      EXP.forEach(function (k) { s[k] = g(k); });
      if (pre === 'lt') { s.rent = g('rent'); s.vac = g('vac'); }
      else if (pre === 'hy') { s.stm = g('stm'); s.rate = g('rate'); s.nights = g('nights'); s.rent = g('rent'); s.vac = g('vac'); s.mgmts = g('mgmts'); s.mgmtl = g('mgmtl'); }
      else if (el('st_season').checked) {
        // two seasons are folded into total nights and a weighted average rate, so the engine stays the same
        var hn = pos(g('hnights')), ln = pos(g('lnights')), nights = hn + ln;
        var missing = (hn > 0 && !(pos(g('hrate')) > 0)) || (ln > 0 && !(pos(g('lrate')) > 0));
        s.nights = nights; s.rate = nights > 0 && !missing ? (pos(g('hrate')) * hn + pos(g('lrate')) * ln) / nights : 0;
      }
      else { s.rate = g('rate'); s.nights = g('nights'); }
      return s;
    }
    var field = function (n) { return el(n); };
    function validate(pres) {
      var bad = {}, msgs = [];
      var flag = function (n, m) { bad[n] = true; if (msgs.indexOf(m) < 0) msgs.push(m); };
      var chk = function (n, max, m) { var v = val(n); if (v === null) return; if (isNaN(v) || v < 0) flag(n, t('err_neg')); else if (max !== undefined && v > max) flag(n, m); };
      var p = val('price');
      if (p === null || isNaN(p) || !(p > 0)) flag('price', isNaN(p) || (p !== null && p < 0) ? t('err_neg') : t('err_price'));
      chk('legal', el('legalu').value === 'pct' ? 100 : undefined, t('err_pct')); chk('furn');
      pres.forEach(function (pre) {
        chk(pre + '_mgmt', 100, t('err_pct')); chk(pre + '_mgmts', 100, t('err_pct')); chk(pre + '_mgmtl', 100, t('err_pct')); EXP.forEach(function (k) { chk(pre + '_' + k); });
        chk(pre + '_plat', el(pre + '_platu').value === 'pct' ? 100 : undefined, t('err_pct'));
        chk(pre + '_tax', el(pre + '_taxu').value === 'pct' ? 100 : undefined, t('err_pct'));
        if (pre === 'lt') { chk('lt_rent'); chk('lt_vac', 12, t('err_vac')); }
        else if (pre === 'hy') {
          chk('hy_stm', 12, t('err_hy_stm')); chk('hy_rate'); chk('hy_rent');
          var m = val('hy_stm'), ok = m !== null && !isNaN(m) && m >= 0 && m <= 12;
          chk('hy_nights', ok ? Math.floor(m * 365 / 12) : 365, t('err_hy_nights'));
          chk('hy_vac', ok ? 12 - m : 12, t('err_hy_vac'));
        }
        else if (el('st_season').checked) {
          chk('st_hrate'); chk('st_lrate'); chk('st_hnights', 365, t('err_days')); chk('st_lnights', 365, t('err_days'));
          if (pos(val('st_hnights')) + pos(val('st_lnights')) > 365) { flag('st_hnights', t('err_days')); flag('st_lnights', t('err_days')); }
        }
        else { chk('st_rate'); chk('st_nights', 365, t('err_days')); }
      });
      chk('size'); chk('camrate');
      if (el('py').value) {
        ['rg', 'cg'].forEach(function (n) { var v = val(n); if (v !== null && (isNaN(v) || v < -50 || v > 50)) flag(n, t('err_growth')); });
        chk('resale');
      }
      chk('tgt', 100, t('err_pct'));
      Array.prototype.forEach.call(form.elements, function (e) { if (e.name) e.setAttribute('aria-invalid', bad[e.name] ? 'true' : 'false'); });
      return msgs;
    }

    // an example value only matters while its field is on screen (the long-term rent example is irrelevant in short-term or hybrid mode)
    function hasExample() { return Array.prototype.some.call(form.querySelectorAll('[data-example]'), function (e) { var fs = e.closest('[data-strat]'); return !fs || !fs.hidden; }); }
    var last = null;
    function update() {
      var pres = visibleStrats();
      var cmp = el('cmp').checked;
      ['lt', 'st', 'hy'].forEach(function (pre) {
        var show = pres.indexOf(pre) >= 0;
        form.querySelector('[data-strat="' + pre + '"]').hidden = !show;
        Array.prototype.forEach.call(root.querySelectorAll('[data-col="' + pre + '"]'), function (c) { c.hidden = !show; });
      });
      var isCondo = el('type').value === 'condo';
      $('furn-hint').textContent = isCondo ? t('furn_condo') : t('furn_villa');
      $('example-note').hidden = !hasExample();
      $('legal').hidden = pres.indexOf('st') < 0;
      var seasons = el('st_season').checked;
      $('st-simple').hidden = seasons; $('st-seasons').hidden = !seasons;
      $('same-wrap').hidden = !cmp;

      var msgs = validate(pres), err = $('error');
      err.hidden = !msgs.length; err.textContent = msgs.join(' ');
      var allKeys = ['gross-income', 'mgmt', 'opex', 'noi', 'month', 'tax', 'after', 'gross-yield', 'net-yield', 'net-after', 'payback', 'occ', 'be'];
      var clear = function () {
        ['r-price', 'r-acq', 'r-furn', 'r-total'].forEach(function (k) { $(k).textContent = NA; });
        ['lt', 'st', 'hy'].forEach(function (p) { allKeys.forEach(function (k) { $(p + '-' + k).textContent = NA; var u = root.querySelector('[data-yc-usd="' + p + '-' + k + '"]'); if (u) { u.setAttribute('data-thb', ''); u.textContent = ''; } }); });
        $('lists').innerHTML = ''; $('target-out').innerHTML = ''; $('proj-out').innerHTML = ''; last = null; refreshActions();
      };
      if (msgs.length) { clear(); return; }

      var sh = readShared(); var res = {}, raw = {};
      $('r-price').textContent = thb(pos(sh.price));
      $('r-acq').textContent = legalOf(sh) > 0 ? thb(legalOf(sh)) : t('na');
      $('r-furn').textContent = pos(sh.furn) > 0 ? thb(pos(sh.furn)) : (isCondo ? thb(0) : t('na'));
      $('r-total').textContent = thb(totalOf(sh));
      var notes = [];
      if (hasExample()) notes.push(t('w_example'));
      var usdSets = [];
      ['lt', 'st', 'hy'].forEach(function (pre) {
        var show = pres.indexOf(pre) >= 0; if (!show) return;
        raw[pre] = readStrat(pre); var r = computeStrategy(sh, pre, raw[pre]); res[pre] = r;
        var set = function (k, txt) { $(pre + '-' + k).textContent = txt; };
        if (!r.complete) {
          allKeys.forEach(function (k) { set(k, NA); var u = root.querySelector('[data-yc-usd="' + pre + '-' + k + '"]'); if (u) { u.setAttribute('data-thb', ''); u.textContent = ''; } });
          notes.push(pre === 'st' ? t('w_st_missing') : pre === 'hy' ? t('w_hy_missing') : t('w_lt_missing'));
          return;
        }
        if (pre === 'lt' && !r.occEntered) notes.push(t('w_occ'));
        if (pre === 'hy') notes.push(t('hy_split', { s: thb(r.gs), m: nf.format(r.parts.m), l: thb(r.gl), n: nf.format(r.parts.ltm) }));
        set('gross-income', thb(r.gross)); set('mgmt', r.excl.indexOf('mgmt') >= 0 ? t('na') : thb(r.mgmt)); set('opex', r.opex > 0 ? thb(r.opex) : t('na'));
        set('noi', thb(r.noi)); set('month', thb(r.month)); set('tax', r.tax > 0 ? thb(r.tax) : t('na')); set('after', r.tax > 0 ? thb(r.after) : t('na'));
        set('gross-yield', pct(r.grossYield)); set('net-yield', pct(r.netYield));
        set('payback', r.payback === null ? t('pay_none') : t('years', { n: yf.format(r.payback) }));
        set('net-after', r.netAfter === null ? t('na') : pct(r.netAfter)); set('occ', nf.format(r.occupancy) + '%');
        set('be', breakEvenText(sh, pre, raw[pre]));
        $(pre + '-net-yield').classList.toggle('yc-neg', r.noi < 0);
        usdSets.push([pre + '-gross-income', r.gross], [pre + '-noi', r.noi]);
      });
      usdSets.forEach(function (x) { var u = root.querySelector('[data-yc-usd="' + x[0] + '"]'); if (u) { u.setAttribute('data-thb', x[1] > 0 ? String(Math.round(x[1])) : ''); if (!(x[1] > 0)) u.textContent = ''; } });
      if (window.NDFX && window.NDFX.getRate) window.NDFX.getRate().then(function (c) { if (c) window.NDFX.render(document, c); }).catch(function () {});

      // included / not included lists
      var lab = function (k) { return k === 'mgmt' ? t('h_mgmt') : k === 'plat' ? t('e_plat') : k === 'tax' ? t('r_tax') : t(EXP_KEY[k]); };
      $('lists').innerHTML = pres.filter(function (p) { return res[p] && res[p].complete; }).map(function (p) {
        var r = res[p], nm = t(p);
        return '<div class="yc-list"><strong>' + esc(nm) + '</strong><p><span>' + esc(t('inc_h')) + ':</span> ' + esc(r.incl.map(lab).join(', ') || t('none')) + '</p><p><span>' + esc(t('exc_h')) + ':</span> ' + esc(r.excl.map(lab).join(', ') || t('none')) + '</p></div>';
      }).join('') + (notes.length ? '<div class="yc-list"><strong>' + esc(t('note_h')) + '</strong>' + notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '');

      // target yield
      var ty = val('tgt'), tout = $('target-out'); tout.innerHTML = '';
      if (ty !== null && ty > 0) {
        var html = '';
        pres.forEach(function (main) {
          var tg = targetOf(sh, main, raw[main], ty), rows = [];
          if (tg.status === 'margin') rows.push(['', t('t_margin')]);
          else {
            rows.push([t('t_noi'), thb(tg.reqNoi)], [t('t_gross'), thb(tg.gross)], [t('t_month'), thb(tg.month)]);
            if (main === 'hy') { rows.push([t('t_rent_hy'), thb(tg.rent)]); if (tg.status === 'met') rows.push(['', t('t_met_hy')]); }
            else if (main === 'lt') { if (tg.rent !== undefined) rows.push([t('t_rent'), thb(tg.rent)]); if (tg.need !== undefined) rows.push([t('t_months'), yf.format(tg.need) + ' (' + nf.format(tg.need / 12 * 100) + '%)']); }
            else {
              if (tg.nightly !== undefined) rows.push([t('t_nightly'), thb(tg.nightly)]);
              if (tg.need !== undefined) rows.push([t('t_nights'), nf.format(Math.ceil(tg.need)) + ' (' + nf.format(Math.ceil(tg.need) / 365 * 100) + '%)']); else rows.push(['', t('t_need_st')]);
            }
            if (tg.status === 'over') rows.push(['', main === 'lt' ? t('t_over') : t('t_over_st')]); else if (tg.status === 'ok') rows.push(['', t('t_ok')]); else if (tg.status === 'tight') rows.push(['', main === 'lt' ? t('t_tight') : t('t_tight_st')]); else if (tg.status === 'vac') rows.push(['', t('t_vac')]);
          }
          html += '<h4 class="yc-sub">' + esc(t(main)) + '</h4>' + rows.map(function (x) { return x[0] ? '<div class="yc-out"><span>' + esc(x[0]) + '</span><strong>' + esc(x[1]) + '</strong></div>' : '<p class="ds-note yc-t-msg' + (/over|margin|tight|vac/.test(tg.status) ? ' yc-neg' : '') + '">' + esc(x[1]) + '</p>'; }).join('');
        });
        tout.innerHTML = html;
      }
      $('proj-out').innerHTML = projectionHtml(sh, pres.filter(function (p) { return res[p].complete; }), raw);
      var pn = project ? project.n : '';
      var rp = $('result-project'); rp.hidden = !pn; rp.textContent = pn ? t('project') + ': ' + pn : '';
      last = { sh: sh, res: res, raw: raw, pres: pres, cmp: cmp };
      refreshActions();
    }

    function breakEvenText(sh, kind, s) {
      var b = breakEvenOf(sh, kind, s);
      if (!b) return NA;
      if (kind === 'hy') return t('be_rent', { x: thb(b.rent) });
      if (!(b.need > 0)) return t('be_zero');
      if (b.over) return t('be_none');
      return kind === 'lt' ? t('be_months', { n: yf.format(b.need) }) : t('be_nights', { n: nf.format(Math.ceil(b.need)) });
    }
    function projectionHtml(sh, pres, raw) {
      var years = Number(el('py').value);
      if (!years || !pres.length) return '';
      var data = pres.map(function (p) { return projectOf(sh, p, raw[p], years, val('rg') || 0, val('cg') || 0); });
      var resale = val('resale');
      var head = '<tr><th scope="col">' + esc(t('pj_year')) + '</th>' + pres.map(function (p) { return '<th scope="col">' + esc(t('col_' + p)) + '</th>'; }).join('') + '</tr>';
      var line = function (label, cells) { return '<tr><th scope="row">' + esc(label) + '</th>' + cells.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; };
      var body = data[0].rows.map(function (row, i) {
        return line(String(row.y), data.map(function (d) { return '<strong>' + esc(thb(d.rows[i].net)) + '</strong><br><small>' + esc(t('pj_cum', { x: thb(d.rows[i].cum) })) + '</small>'; }));
      }).join('');
      body += line(t('pj_payback'), data.map(function (d) { return esc(d.back ? t('pj_in_year', { n: d.back }) : t('pj_not_within', { n: years })); }));
      if (resale > 0) body += line(t('pj_gain'), data.map(function (d) { return esc(thb(d.cum + resale - totalOf(sh))); }));
      return '<h4 class="yc-sub">' + esc(t('pj_h', { n: years })) + '</h4><div class="table-responsive"><table class="comp-table yc-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div><p class="ds-note">' + esc(t('pj_note')) + '</p>';
    }

    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    // ----- assumptions (entered values only) used by print + WhatsApp
    var UNIT_OF = { plat: 'platu', tax: 'taxu' };
    function assumptions() {
      var out = [], pres = visibleStrats();
      var push = function (e, group) {
        var lbl = form.querySelector('label[for="' + e.id + '"]'); if (!lbl) return;
        var v = e.value; if (v === '' || e.type === 'checkbox' || e.closest('[hidden]')) return;
        var txt;
        if (e.tagName === 'SELECT') txt = e.options[e.selectedIndex].text; else { txt = nf.format(Number(v)); var sp = e.parentNode.querySelector('span'); if (sp) txt += ' ' + sp.textContent; }
        var m = /^(lt|st|hy)_(plat|tax)$/.exec(e.name); if (m) { var u = el(m[1] + '_' + UNIT_OF[m[2]]); txt = nf.format(Number(v)) + ' ' + u.options[u.selectedIndex].text; }
        out.push([(group ? group + ': ' : '') + lbl.textContent, txt]);
      };
      ['type', 'loc', 'beds', 'price', 'legal', 'furn'].forEach(function (n) { var e = el(n); if (!e || (n === 'loc' && e.value === '')) return; push(e); if (n === 'legal' && e.value !== '') { var l = out[out.length - 1]; l[1] = nf.format(Number(e.value)) + ' ' + el('legalu').options[el('legalu').selectedIndex].text; } });
      pres.forEach(function (pre) {
        var fs = form.querySelector('[data-strat="' + pre + '"]'), g = t(pre);
        Array.prototype.forEach.call(fs.querySelectorAll('input,select'), function (e) {
          if (/_(platu|taxu)$/.test(e.name)) return;
          push(e, pres.length > 1 ? g : '');
        });
      });
      ['size', 'camrate'].forEach(function (n) { push(el(n)); });
      if (val('tgt') > 0) push(el('tgt'));
      if (el('py').value) ['py', 'rg', 'cg', 'resale'].forEach(function (n) { push(el(n)); });
      return out;
    }
    function summaryRows() {
      if (!last) return [];
      var rows = [], ks = [['r_gross', function (r) { return thb(r.gross); }], ['r_mgmt', function (r) { return r.excl.indexOf('mgmt') >= 0 ? t('na') : thb(r.mgmt); }], ['r_opex', function (r) { return r.opex > 0 ? thb(r.opex) : t('na'); }], ['r_noi', function (r) { return thb(r.noi); }], ['r_month', function (r) { return thb(r.month); }], ['r_gy', function (r) { return pct(r.grossYield); }], ['r_ny', function (r) { return pct(r.netYield); }], ['r_pay', function (r) { return r.payback === null ? t('pay_none') : t('years', { n: yf.format(r.payback) }); }], ['r_tax', function (r) { return r.tax > 0 ? thb(r.tax) : t('na'); }], ['r_after', function (r) { return r.tax > 0 ? thb(r.after) : t('na'); }], ['r_nyat', function (r) { return r.netAfter === null ? t('na') : pct(r.netAfter); }], ['r_occ', function (r) { return nf.format(r.occupancy) + '%'; }], ['r_be', function (r) { return breakEvenText(last.sh, r.kind, last.raw[r.kind]); }]];
      ks.forEach(function (k) { rows.push([t(k[0])].concat(last.pres.map(function (p) { var r = last.res[p]; return r && r.complete ? k[1](r) : NA; }))); });
      return rows;
    }

    // ----- share link, WhatsApp, print
    function shareUrl() {
      var q = new URLSearchParams();
      if (project) q.set('project', project.s);
      Array.prototype.forEach.call(form.elements, function (e) {
        if (!e.name || e.name === 'unit') { if (e.name === 'unit' && e.value !== '') q.set('unit', e.value); return; }
        if (e.type === 'radio') { if (e.checked && e.value !== 'lt') q.set(e.name, e.value); return; }
        if (e.type === 'checkbox') { if (e.checked) q.set(e.name, e.value); else if (e.name === 'same') q.set(e.name, '0'); return; }
        // example values stay out of the link, so the recipient still sees them flagged as examples
        if (e.value !== '' && !e.hasAttribute('data-example')) q.set(e.name, e.value);
      });
      return location.origin + location.pathname + '?' + q.toString() + '#yield-calculator';
    }
    function waText() {
      var L = [t('wa_intro')];
      if (project) L.push(t('project') + ': ' + project.n);
      var sh = last.sh;
      L.push(t('r_price') + ': ' + thb(pos(sh.price)));
      last.pres.forEach(function (p) {
        var r = last.res[p]; if (!r || !r.complete) return;
        L.push('', t(p) + ':', t('r_gross') + ': ' + thb(r.gross), t('r_noi') + ': ' + thb(r.noi), t('r_gy') + ': ' + pct(r.grossYield), t('r_ny') + ': ' + pct(r.netYield));
        if (r.tax > 0) L.push(t('r_tax') + ': ' + thb(r.tax), t('r_after') + ': ' + thb(r.after));
      });
      var a = assumptions(); if (a.length) { L.push('', t('wa_assump')); a.forEach(function (x) { L.push('- ' + x[0] + ': ' + x[1]); }); }
      L.push('', shareUrl(), '', t('wa_close'));
      return L.join('\n');
    }
    function refreshActions() {
      var wa = $('wa'), ok = !!last;
      wa.href = ok ? 'https://wa.me/' + root.getAttribute('data-wa') + '?text=' + encodeURIComponent(waText()) : '#';
      wa.setAttribute('aria-disabled', ok ? 'false' : 'true');
      $('print').disabled = !ok; $('link').disabled = !ok;
    }
    function printDoc() {
      if (!last) return;
      var a = assumptions(), rows = summaryRows();
      var head = '<tr><th></th>' + last.pres.map(function (p) { return '<th>' + esc(t('col_' + p)) + '</th>'; }).join('') + '</tr>';
      var inv = [[t('r_price'), thb(pos(last.sh.price))], [t('r_acq'), legalOf(last.sh) > 0 ? thb(legalOf(last.sh)) : t('na')], [t('r_furn'), pos(last.sh.furn) > 0 ? thb(pos(last.sh.furn)) : thb(0)], [t('r_total'), thb(totalOf(last.sh))]];
      var lab = function (k) { return k === 'mgmt' ? t('h_mgmt') : k === 'plat' ? t('e_plat') : k === 'tax' ? t('r_tax') : t(EXP_KEY[k]); };
      var lists = last.pres.filter(function (p) { return last.res[p] && last.res[p].complete; }).map(function (p) { var r = last.res[p]; return '<p><b>' + esc(t(p)) + '</b><br>' + esc(t('inc_h')) + ': ' + esc(r.incl.map(lab).join(', ') || t('none')) + '<br>' + esc(t('exc_h')) + ': ' + esc(r.excl.map(lab).join(', ') || t('none')) + '</p>'; }).join('');
      var d = new Date().toLocaleDateString(loc, { year: 'numeric', month: 'long', day: 'numeric' });
      var html = '<!doctype html><html lang="' + esc(loc) + '"><head><meta charset="utf-8"><title>' + esc(t('p_title')) + '</title><style>body{font:14px/1.5 Arial,"Noto Sans SC","PingFang SC",sans-serif;color:#111;margin:24px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 6px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:5px 8px;text-align:left;vertical-align:top}th{background:#f2f2f2}small{color:#555}</style></head><body><h1>' + esc(t('p_title')) + '</h1>' + (project ? '<p><b>' + esc(t('project')) + ':</b> ' + esc(project.n) + '</p>' : '') + '<small>' + esc(t('p_date', { d: d })) + ' · ' + esc(location.origin + location.pathname) + '</small>'
        + '<h2>' + esc(t('p_inputs')) + '</h2><table>' + a.map(function (x) { return '<tr><th>' + esc(x[0]) + '</th><td>' + esc(x[1]) + '</td></tr>'; }).join('') + '</table>'
        + '<h2>' + esc(t('p_results')) + '</h2><table>' + inv.map(function (x) { return '<tr><th>' + esc(x[0]) + '</th><td colspan="' + last.pres.length + '">' + esc(x[1]) + '</td></tr>'; }).join('') + '</table><br><table>' + head + rows.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th>' + r.slice(1).map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'
        + $('proj-out').innerHTML + lists + (last.pres.indexOf('st') >= 0 || last.pres.indexOf('hy') >= 0 ? '<p><small>' + esc(t('legal_st')) + '</small></p>' : '') + '<p><small>' + esc(t('disclaimer')) + '</small></p></body></html>';
      var fr = document.createElement('iframe'); fr.setAttribute('aria-hidden', 'true'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      document.body.appendChild(fr);
      var doc = fr.contentWindow.document; doc.open(); doc.write(html); doc.close();
      setTimeout(function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) {} setTimeout(function () { if (fr.parentNode) fr.parentNode.removeChild(fr); }, 2000); }, 250);
    }
    function copyLink() {
      var u = shareUrl(), st = $('status'), done = function () { st.textContent = t('a_copied'); setTimeout(function () { st.textContent = ''; }, 3000); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, function () { window.prompt('', u); });
      else { var ta = document.createElement('textarea'); ta.value = u; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { window.prompt('', u); } document.body.removeChild(ta); }
    }

    // ----- project integration (?project=slug&type=&loc=&beds=&price=&unit=)
    var params = new URLSearchParams(location.search);
    function setVal(n, v) { var e = el(n); if (!e || v === null || v === undefined) return false; if (e.tagName === 'SELECT' && !Array.prototype.some.call(e.options, function (o) { return o.value === String(v); })) return false; e.value = String(v); e.removeAttribute('data-example'); return true; }
    function applyParams() {
      var ty = (params.get('type') || '').toLowerCase(); if (ty === 'townhouse' || ty === 'townhome') ty = 'villa'; if (ty === 'condo' || ty === 'villa') setVal('type', ty);
      Array.prototype.forEach.call(form.elements, function (e) {
        if (!e.name || e.name === 'type' || e.name === 'unit') return;
        var v = params.get(e.name); if (v === null) return;
        if (e.type === 'radio') { e.checked = e.value === v; }
        else if (e.type === 'checkbox') { e.checked = v === '1'; }
        else if (e.tagName === 'SELECT') setVal(e.name, v);
        else if (v !== '' && isFinite(Number(v)) && (Number(v) >= 0 || e.name === 'rg' || e.name === 'cg')) { e.value = v; e.removeAttribute('data-example'); }
      });
    }
    function showProject() {
      var box = $('project'); box.hidden = !project;
      if (!project) return;
      $('project-name').textContent = project.n;
      var uw = $('unit-wrap'), us = el('unit');
      while (us.options.length > 1) us.remove(1);
      project.u.forEach(function (u, i) { var o = document.createElement('option'); o.value = String(i); o.textContent = u.n + ' — ' + thb(u.p); us.appendChild(o); });
      uw.hidden = project.u.length < 2;
      var ex = [project.cam ? t('project_cam', { x: project.cam }) : '', project.fur ? t('project_furn', { x: project.fur }) : ''].filter(Boolean).join(' · ');
      var pe = $('project-extra'); pe.textContent = ex; pe.hidden = !ex;
    }
    var SHARED = ['rep', 'mnt', 'ins', 'cam'], STRATS = ['lt', 'st', 'hy'];
    var sharing = function () { return el('cmp').checked && el('same').checked; };
    // when comparing: copy a typed property cost to the other strategies, or fill their blanks when sharing is switched on
    function shareCost(name) {
      var m = /^(lt|st|hy)_(rep|mnt|ins|cam)$/.exec(name); if (!m || !sharing()) return;
      STRATS.forEach(function (p) { el(p + '_' + m[2]).value = el(name).value; });
    }
    function fillShared() {
      if (!sharing()) return;
      var first = form.querySelector('[name="strategy"]:checked').value;
      SHARED.forEach(function (k) {
        var src = [first].concat(STRATS).filter(function (p) { return el(p + '_' + k).value !== ''; })[0];
        if (src) STRATS.forEach(function (p) { var e = el(p + '_' + k); if (e.value === '') e.value = el(src + '_' + k).value; });
      });
    }
    // yearly common area fee = size x monthly rate per sqm x 12
    function applyCamRate() {
      var size = val('size'), rate = val('camrate');
      if (!(size > 0) || !(rate > 0)) return;
      STRATS.forEach(function (p) { el(p + '_cam').value = String(Math.round(size * rate * 12)); });
    }
    function applyUnit(u) {
      if (!u) return;
      el('size').value = u.s ? String(u.s) : '';
      if (u.s && project.camRate) applyCamRate(); else if (project.camRate) STRATS.forEach(function (p) { el(p + '_cam').value = ''; });
      setVal('price', u.p);
      if (u.b !== null && u.b !== undefined) setVal('beds', Math.min(u.b, 4)); else el('beds').value = '';
    }
    function loadProject(slug) {
      fetch(location.pathname.replace(/guides\/.*$/, '') + 'data/calc-projects.json').then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (list) {
        projects = list; var p = list.filter(function (x) { return x.s === slug; })[0]; if (!p) return;
        project = p; showProject();
        if (params.get('type') === null) setVal('type', p.t);
        if (params.get('loc') === null && p.a) setVal('loc', p.a);
        var ui = params.get('unit'), us = el('unit'), idx = -1;
        if (ui !== null && p.u[Number(ui)]) { us.value = ui; if (params.get('price') === null) applyUnit(p.u[Number(ui)]); }
        else { var pr = Number(el('price').value); idx = p.u.findIndex(function (u) { return u.p === pr; }); if (idx >= 0) us.value = String(idx); }
        if (p.camRate && el('camrate').value === '') el('camrate').value = String(p.camRate);
        if (idx >= 0 || ui !== null) { var cu = p.u[Number(us.value)]; if (cu && cu.s && el('size').value === '') el('size').value = String(cu.s); }
        if (['lt_cam', 'st_cam', 'hy_cam'].every(function (n) { return params.get(n) === null; })) applyCamRate();
        if (p.camYear) ['lt_cam', 'st_cam', 'hy_cam'].forEach(function (n) { if (params.get(n) === null && el(n).value === '') el(n).value = String(p.camYear); });
        update();
      }).catch(function () {});
    }
    el('unit').addEventListener('change', function () { var u = project && project.u[Number(this.value)]; if (u) applyUnit(u); update(); });
    $('project-clear').addEventListener('click', function () {
      project = null; showProject(); el('unit').value = '';
      var u = new URL(location.href); u.searchParams.delete('project'); u.searchParams.delete('unit'); try { history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {}
      update();
    });

    // "recommended values": fills only EMPTY fields of one strategy with typical Phuket figures (published ranges, see the research notes).
    // It does not touch the maths; the user can edit every value. Repairs are a THB amount worked out from the income at that moment.
    function recommend(pre) {
      var villa = el('type').value === 'villa';
      var fill = function (n, v) {
        var e = el(pre + '_' + n);
        if (!e || e.value !== '' || !(v > 0)) return;
        e.value = String(Math.round(v)); e.removeAttribute('data-example');
        e.dispatchEvent(new Event('input', { bubbles: true }));
      };
      var size = val('size'), camrate = val('camrate') > 0 ? val('camrate') : 80;
      var income = 0;
      if (pre === 'lt') {
        fill('mgmt', villa ? 30 : 15); fill('vac', 1);
        income = pos(val('lt_rent')) * (12 - pos(val('lt_vac')));
      } else {
        fill('mgmt', villa ? 30 : 15);
        if (!el('st_season').checked) fill('nights', 365 * 0.6);
        if (el('st_plat').value === '') { el('st_plat').value = '10'; el('st_platu').value = 'pct'; el('st_plat').dispatchEvent(new Event('input', { bubbles: true })); }
        var s = readStrat('st'); income = pos(s.rate) * pos(s.nights);
        fill('utl', villa ? 132000 : 48000);
        if (villa && pos(s.nights) > 0) fill('cln', pos(s.nights) / 5 * 2500);
      }
      if (!villa && size > 0) fill('cam', size * camrate * 12);
      if (villa) fill('mnt', (3500 + 2000) * 12);
      fill('ins', villa ? 10000 : 5000);
      fill('rep', income * (villa ? 0.04 : 0.02));
      var st = $('status'); st.textContent = t('rec_done'); setTimeout(function () { st.textContent = ''; }, 6000);
    }
    Array.prototype.forEach.call(form.querySelectorAll('[data-yc-rec]'), function (b) { b.addEventListener('click', function () { recommend(b.getAttribute('data-yc-rec')); }); });

    form.addEventListener('input', function (ev) {
      var e = ev.target;
      if (e && e.removeAttribute) e.removeAttribute('data-example');
      if (e && e.name) { if (e.name === 'size' || e.name === 'camrate') applyCamRate(); else shareCost(e.name); }
      update();
    });
    form.addEventListener('change', function (ev) { if (ev.target.name === 'cmp' || ev.target.name === 'same') fillShared(); update(); });
    $('print').addEventListener('click', printDoc);
    $('link').addEventListener('click', copyLink);
    $('wa').addEventListener('click', function (ev) { if (!last) ev.preventDefault(); });

    applyParams();
    if (params.get('project')) loadProject(params.get('project'));
    update();
  }

  function moreToggle(row) {
    var btn = row.parentNode.querySelector('.loc-more-btn');
    if (!btn || !row.querySelector('.loc-more')) return;
    row.classList.add('is-collapsed'); // collapsed only when JS runs, so every card stays visible without JS
    btn.hidden = false;
    btn.addEventListener('click', function () { row.classList.remove('is-collapsed'); btn.parentNode.removeChild(btn); });
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-yield-calc]'), setup);
    Array.prototype.forEach.call(document.querySelectorAll('.loc-projects'), moreToggle);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
