#!/usr/bin/env node
// Verifies the generated multilingual site (run after `npm run build`). Exit code 1 on any hard error.
//   node scripts/i18n-check.mjs [--latin]   (--latin lists Latin words left in Russian / Chinese visible text, for human review)
// Works for every language in scripts/i18n.mjs (English at /, others under their prefix, e.g. /ru/, /zh/).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, LANG_META, DEFAULT_LANG } from './i18n.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/settings.json'), 'utf8')).siteUrl.replace(/\/$/, '');
const errors = [];
const err = (f, m) => errors.push(`${f}: ${m}`);

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', '.git', 'assets', 'img', 'css', 'js', 'fonts', 'content', 'scripts', 'locales', 'docs', 'Source', 'data'].includes(e.name) || dir !== ROOT) walk(p, out); }
    else if (e.name.endsWith('.html')) out.push(path.relative(ROOT, p));
  }
  return out;
};
const all = walk(ROOT);
const PFX = Object.fromEntries(LANGS.filter((l) => LANG_META[l].prefix).map((l) => [l, LANG_META[l].prefix.slice(1) + '/']));
const langOf = (f) => LANGS.find((l) => PFX[l] && f.startsWith(PFX[l])) || DEFAULT_LANG;
const neutral = (f) => { const l = langOf(f); return PFX[l] ? f.slice(PFX[l].length) : f; };
const fileFor = (l, n) => (PFX[l] || '') + n;
const byLang = Object.fromEntries(LANGS.map((l) => [l, new Set(all.filter((f) => langOf(f) === l).map(neutral))]));
const GUIDE = (f) => /^guides\//.test(f); // guides are language-specific: a guide exists only in the languages it was written for
for (const l of LANGS) for (const n of byLang[l]) for (const o of LANGS) if (o !== l && !byLang[o].has(n) && !GUIDE(n)) err(fileFor(l, n), `no ${LANG_META[o].name} counterpart`);

const urlToFile = (u) => { const p = u.replace(SITE, '').split('#')[0].split('?')[0]; const rel = p.endsWith('/') ? p + 'index.html' : p; return rel.replace(/^\//, ''); };
const fileToUrl = (f) => SITE + '/' + (f.endsWith('index.html') ? f.slice(0, -10) : f);
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const cache = new Map();
const htmlOf = (rel) => (cache.has(rel) ? cache.get(rel) : (cache.set(rel, exists(rel) ? read(rel) : null), cache.get(rel)));
const robotsOf = (h) => (h && (h.match(/<meta name="robots" content="([^"]*)"/) || [])[1]) || '';
const isErrorFile = (f) => /(^|\/)(404|5xx)\.html$/.test(f);
const indexableFile = (rel) => { const h = htmlOf(rel); return !!h && !isErrorFile(rel) && !/noindex/.test(robotsOf(h)); };
const visible = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<head[\s\S]*?<\/head>/, ' ').replace(/<[^>]+>/g, ' ');
const SCRIPT = { ru: /[А-Яа-я]/, zh: /[一-鿿]/ };
const latinReport = Object.fromEntries(LANGS.map((l) => [l, new Map()]));

let linkCount = 0;
for (const f of all) {
  const html = htmlOf(f);
  const lang = langOf(f);
  const meta = LANG_META[lang];
  const isError = isErrorFile(f);
  if (!html.includes(`<html lang="${meta.htmlLang}">`)) err(f, `wrong <html lang> (expected ${meta.htmlLang})`);

  const canon = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  const expectedUrl = fileToUrl(f);
  if (!canon) err(f, 'missing canonical');
  else if (canon !== expectedUrl) err(f, `canonical ${canon} != ${expectedUrl}`);
  const ogUrl = (html.match(/<meta property="og:url" content="([^"]+)"/) || [])[1];
  if (ogUrl !== canon) err(f, 'og:url differs from canonical');
  if (!html.includes(`<meta property="og:locale" content="${meta.ogLocale}">`)) err(f, 'wrong og:locale');
  if (/<title>[^<]{71,}<\/title>/.test(html)) err(f, 'title longer than 70 characters');
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch (e) { err(f, 'invalid JSON-LD: ' + e.message); } }

  // hreflang: exactly the languages whose equivalent page exists and is indexable (+ x-default), reciprocal, self-included
  const alts = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]);
  const n = neutral(f);
  const indexLangs = LANGS.filter((l) => indexableFile(fileFor(l, n)));
  const selfIndexable = indexableFile(f);
  if (isError) { if (alts.length) err(f, 'error pages must not declare hreflang'); }
  else if (!selfIndexable || indexLangs.length < 2) { if (alts.length) err(f, 'single-language/draft page must not declare hreflang'); }
  else {
    const want = [...indexLangs.map((l) => LANG_META[l].hreflang), 'x-default'];
    if (alts.map((a) => a[0]).join() !== want.join()) err(f, `hreflang set ${alts.map((a) => a[0])} != ${want}`);
    for (const [h, u] of alts) {
      const l = h === 'x-default' ? DEFAULT_LANG : LANGS.find((x) => LANG_META[x].hreflang === h);
      if (!l) { err(f, `unknown hreflang ${h}`); continue; }
      if (u !== fileToUrl(fileFor(l, n))) err(f, `hreflang ${h} -> ${u} is not the equivalent page`);
      if (!exists(urlToFile(u))) err(f, `hreflang ${h} target missing: ${u}`);
      // reciprocity: the target lists this page back
      const back = htmlOf(urlToFile(u));
      if (back && h !== 'x-default' && !back.includes(`hreflang="${meta.hreflang}" href="${expectedUrl}"`)) err(f, `hreflang ${h} target does not link back`);
    }
    // the title/description must be independent per language (not identical copies) and written in the page's script
    if (lang !== DEFAULT_LANG) {
      const enHtml = htmlOf(n);
      const t = (h) => (h.match(/<title>([^<]*)<\/title>/) || [])[1];
      const d = (h) => (h.match(/<meta name="description" content="([^"]*)"/) || [])[1];
      if (enHtml && t(html) === t(enHtml) && !/^(wynn|fizz)/.test(n)) err(f, `${meta.name} <title> identical to English`);
      if (enHtml && d(html) === d(enHtml)) err(f, `${meta.name} meta description identical to English`);
      if (SCRIPT[lang] && !SCRIPT[lang].test(t(html) || '')) err(f, `${meta.name} <title> not written in ${meta.name}`);
      if (SCRIPT[lang] && !SCRIPT[lang].test(d(html) || '')) err(f, `${meta.name} meta description not written in ${meta.name}`);
    }
  }
  if (!isError && !(html.match(/<h1[\s>]/g) || []).length) err(f, 'missing <h1>');
  if (!isError && (html.match(/<h1[\s>]/g) || []).length > 1) err(f, 'more than one <h1>');

  // switcher present, exactly one active link, targets exist
  const sw = [...html.matchAll(/<details class="lang-switch [^"]*"[^>]*>([\s\S]*?)<\/details>/g)];
  if (sw.length !== 3) err(f, `expected 3 language switchers, found ${sw.length}`);
  sw.forEach((m) => { const links = [...m[1].matchAll(/<a href="([^"]+)"([^>]*)>/g)]; if (links.length !== LANGS.length) err(f, 'switcher link count'); if (links.filter((l) => /is-active/.test(l[2])).length !== 1) err(f, 'switcher must mark exactly one active language'); links.forEach((l) => { if (!exists(urlToFile(l[1]))) err(f, `switcher target missing: ${l[1]}`); }); });

  // internal links: must exist, and each language stays inside its own prefix
  const body = html.slice(html.indexOf('<body'));
  const bodyNoSwitch = body.replace(/<details class="lang-switch[\s\S]*?<\/details>/g, '');
  for (const m of bodyNoSwitch.matchAll(/<a\b[^>]*\shref="([^"#]*)(#[^"]*)?"/g)) {
    const h = m[1];
    if (!h || /^(https?:|mailto:|tel:|javascript:)/.test(h)) continue;
    linkCount++;
    if (!h.startsWith('/')) { err(f, `relative link ${h}`); continue; }
    const p = h.split('?')[0];
    const file = p.endsWith('/') ? (p + 'index.html').replace(/^\//, '') : p.replace(/^\//, '');
    if (!exists(file)) err(f, `broken internal link ${h}`);
    const asset = /\.(css|js|jpg|jpeg|png|webp|svg|ico)$/i.test(p);
    if (!asset && !isError) {
      const target = langOf(file);
      if (target !== lang) err(f, `${meta.name} page links to ${LANG_META[target].name} URL ${h}`);
    }
  }

  if (lang !== DEFAULT_LANG) {
    const text = visible(html);
    for (const w of text.match(/[A-Za-z][A-Za-z'’-]{3,}/g) || []) latinReport[lang].set(w, (latinReport[lang].get(w) || 0) + 1);
  }
}

// sitemap: no duplicates, every URL exists and is indexable, every indexable page listed, alternates consistent with the pages
const sm = read('sitemap.xml');
const locs = [...sm.matchAll(/<url><loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const dup = locs.filter((u, i) => locs.indexOf(u) !== i);
if (dup.length) err('sitemap.xml', `duplicate <loc>: ${dup.slice(0, 3)}`);
locs.forEach((u) => { const f = urlToFile(u); if (!exists(f)) err('sitemap.xml', `URL has no file: ${u}`); else if (!indexableFile(f)) err('sitemap.xml', `noindex page listed: ${u}`); });
const indexable = all.filter(indexableFile);
indexable.forEach((f) => { if (!locs.includes(fileToUrl(f))) err('sitemap.xml', `indexable page missing from sitemap: ${fileToUrl(f)}`); });
for (const m of sm.matchAll(/<url><loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g)) {
  const h = [...m[0].matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)];
  if (h.length === 0) continue; // single-language URL (e.g. guide, or a translation awaiting review): no alternates by design
  const pageAlts = [...(htmlOf(urlToFile(m[1])) || '').matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((x) => `${x[1]}=${x[2]}`).sort().join();
  const smAlts = h.map(([, a, u]) => `${a}=${u}`).sort().join();
  if (pageAlts !== smAlts) err('sitemap.xml', `${m[1]}: alternates differ from the page's hreflang`);
  if (!h.some(([, , u]) => u === m[1])) err('sitemap.xml', `${m[1]}: not listed among its own alternates`);
}
const robots = read('robots.txt');
for (const l of LANGS) if (PFX[l] && new RegExp(`Disallow:\\s*/${PFX[l].slice(0, -1)}/?\\s*$`, 'm').test(robots)) err('robots.txt', `blocks /${PFX[l]}`);
if (!/^Allow:\s*\/\s*$/m.test(robots)) err('robots.txt', 'does not allow /');

console.log(`${all.length} pages (${LANGS.map((l) => `${byLang[l].size} ${LANG_META[l].code}`).join(', ')}), ${locs.length} sitemap URLs (${LANGS.map((l) => `${LANG_META[l].code} ${locs.filter((u) => langOf(urlToFile(u)) === l).length}`).join(', ')}), ${linkCount} internal links checked.`);
if (process.argv.includes('--latin')) for (const l of LANGS.filter((x) => x !== DEFAULT_LANG)) console.log(`${l}: ` + [...latinReport[l]].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([w, c]) => `${w}(${c})`).join(' '));
if (errors.length) { console.error(`\n${errors.length} problem(s):\n  ` + errors.slice(0, 60).join('\n  ')); process.exit(1); }
console.log('i18n check passed.');
