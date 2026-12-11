/* Night-by-night rental estimate, shared by the website request form, scripts/rent-quote.mjs and the tests.
 * Rates: content/rent-rates.json (public: they are sent to the browser).
 * Priority per night: New Year > Christmas > other special dates > high/low season > default rate.
 * The weekend adjustment applies to season and default nights only; a special date gets it only with "weekend": true. */
(function (root) {
'use strict';

const DAY = 86400000;
const toUtc = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === iso ? t : null; // rejects 2027-02-30
};

// A range is ["MM-DD","MM-DD"] (every year, may wrap over New Year) or ["YYYY-MM-DD","YYYY-MM-DD"] (once). Both ends included.
function inRange(iso, [from, to]) {
  const d = from.length === 5 ? iso.slice(5) : iso;
  return from <= to ? d >= from && d <= to : d >= from || d <= to;
}
const anyOf = (iso, ranges) => (ranges || []).some((r) => inRange(iso, r));
const rate = (v) => (Number.isFinite(v) && v > 0 ? v : null);

function nightRate(iso, rules, project) {
  const r = project.rates || {};
  const special = (rules.specialDates || []).find((s) => (!s.projects || s.projects.includes(project.slug)) && anyOf(iso, s.ranges));
  let category, thb, weekendAllowed = false;
  if (anyOf(iso, rules.newYear)) { category = 'New Year'; thb = rate(r.newYear); }
  else if (anyOf(iso, rules.christmas)) { category = 'Christmas'; thb = rate(r.christmas); }
  else if (special) { category = special.name; thb = rate(special.rates?.[project.slug]); weekendAllowed = special.weekend === true; }
  else {
    weekendAllowed = true;
    const season = ['high', 'low'].find((s) => anyOf(iso, rules.seasons?.[s]));
    if (season && rate(r[season])) { category = `${season} season`; thb = r[season]; }
    else { category = 'default'; thb = rate(r.default); }
  }
  const w = rules.weekend || {};
  const weekend = weekendAllowed && thb !== null && Number.isFinite(w.percent) && w.percent !== 0 && (w.days || []).includes(new Date(toUtc(iso)).getUTCDay());
  if (weekend) thb = Math.round(thb * (1 + w.percent / 100));
  return { date: iso, category, weekend, thb };
}

// checkIn / checkOut are YYYY-MM-DD; the check-out date is not a charged night.
function quote(config, slug, { checkIn, checkOut, guests }) {
  const project = config.projects?.[slug];
  if (!project) throw new Error(`no pricing configuration for "${slug}"`);
  const a = toUtc(checkIn), b = toUtc(checkOut);
  if (a === null || b === null) throw new Error('dates must be real dates in YYYY-MM-DD form');
  if (b <= a) throw new Error('check-out must be after check-in');
  const rules = config.defaults || {};
  const nights = [];
  for (let t = a; t < b; t += DAY) nights.push(nightRate(new Date(t).toISOString().slice(0, 10), rules, { ...project, slug }));
  const warnings = [];
  const unpriced = nights.filter((n) => n.thb === null);
  if (unpriced.length) warnings.push(`No rate for ${unpriced.length} night(s): ${[...new Set(unpriced.map((n) => n.category))].join(', ')}. No total calculated.`);
  const min = project.minNights ?? rules.minNights;
  if (min && nights.length < min) warnings.push(`Below minimum stay of ${min} nights.`);
  if (project.recommendedGuests && guests > project.recommendedGuests) warnings.push(`${guests} guests is above the recommended ${project.recommendedGuests}.`);
  return {
    slug, nights, count: nights.length, warnings,
    categories: [...new Set(nights.map((n) => n.category))],
    totalThb: unpriced.length ? null : nights.reduce((s, n) => s + n.thb, 0),
  };
}

root.NDRent = { quote, nightRate, inRange };
})(typeof window !== 'undefined' ? window : globalThis);
