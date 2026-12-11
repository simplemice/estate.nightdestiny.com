// Team-side internal estimate for a rental request. Not part of the website.
//   npm run quote                      then paste the WhatsApp inquiry and press Ctrl+D
//   npm run quote -- small-pool-villa 2026-12-24 2027-01-03 4
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
await import('../js/fx.js'); // same rate providers and USD rounding as the website
const fx = globalThis.NDFX;
await import('../js/rent-pricing.js');
const { quote } = globalThis.NDRent;
const fail = (m) => { console.error(m); process.exit(1); };

const rent = Object.fromEntries(readdirSync(root('content/properties/rent')).filter((f) => f.endsWith('.json'))
  .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(root(`content/properties/rent/${f}`), 'utf8'))]));

// The inquiry carries the property name in the visitor's language, so read it from the built page of each language.
function slugOf(name) {
  const titles = (slug) => ['', 'ru/', 'zh/'].map((l) => {
    try { return (/data-property="([^"]*)"/.exec(readFileSync(root(`${l}rent/${slug}/index.html`), 'utf8')) || [])[1]; } catch { return null; }
  });
  return Object.keys(rent).find((s) => [rent[s].title, ...titles(s)].includes(name));
}

function fromMessage(text) {
  const get = (label) => (new RegExp(`^${label}: (.+)$`, 'm').exec(text) || [])[1]?.trim();
  const date = (s) => { const t = Date.parse(`${s} UTC`); return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10); };
  const slug = slugOf(get('Property'));
  if (!slug) fail('Could not match the "Property:" line to a rental listing.');
  return { slug, checkIn: date(get('Check-in')), checkOut: date(get('Check-out')), guests: Number(get('Adults') || 0) + Number(get('Children') || 0) };
}

const args = process.argv.slice(2);
const req = args.length
  ? { slug: args[0], checkIn: args[1], checkOut: args[2], guests: Number(args[3] || 0) }
  : fromMessage(readFileSync(0, 'utf8'));

let config;
try { config = JSON.parse(readFileSync(root('content/rent-rates.json'), 'utf8')); } catch (e) { fail(`Cannot read content/rent-rates.json: ${e.message}`); }
let q;
try { q = quote(config, req.slug, req); } catch (e) { fail(e.message); }

const thb = (n) => (n === null ? 'no rate' : `THB ${n.toLocaleString('en-US')}`);
const usdRate = q.totalThb === null ? null : await fx.getRate().catch(() => null);
const usd = usdRate ? fx.formatUsd(fx.convert(q.totalThb, usdRate.rate, false), 'en') : '';
const listing = rent[req.slug] || {};

console.log(`INTERNAL ESTIMATE - not a confirmed quotation. Check availability first.

Property: ${listing.title || req.slug} (${listing.propertyType || 'n/a'})
Check-in: ${req.checkIn}   Check-out: ${req.checkOut}
Nights: ${q.count}   Guests: ${req.guests || 'not given'}
Pricing categories: ${q.categories.join(', ')}
`);
for (const n of q.nights) console.log(`  ${n.date}  ${n.category}${n.weekend ? ' + weekend' : ''}  ${thb(n.thb)}`);
console.log(`\nEstimated total: ${thb(q.totalThb)}${usd ? ` (about ${usd} USD at ${usdRate.rate} THB/USD)` : q.totalThb === null ? '' : ' (USD rate unavailable)'}`);
for (const w of q.warnings) console.log(`WARNING: ${w}`);
