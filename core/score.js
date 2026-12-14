/* ------------------------------------------------------------------
 * Seat Tracker - the listing score (docs/plans/listing-score.md)
 *
 * Is a viagogo event good to list on, and which sections? A scanned price
 * is a display price: the margin takes it back to what it was listed at,
 * viagogo's cut takes that to what the seller gets (the sell price), and
 * the sell price over the section's face value is its multiplier. The
 * multiplier goes on the owner's curve (x2 net is 80), then small
 * adjustments for profit, demand and competition.
 *
 * Pure: no chrome.*, no DOM. Used by the drawer and, copied by
 * `npm run sync-core`, by the app, so both show the same number.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  /* the owner's curve: multiplier -> base score, linear between the points */
  const CURVE = [[0, 0], [1, 40], [1.5, 65], [2, 80], [3, 90], [4, 100]];

  /* what a listing scanned at p is listed at: the shown price plus the
     margin (owner, 2026-12-13: × (1 + margin); shown $80 at 25% is $100) */
  function listedPrice(p, margin) {
    return p * (1 + margin);
  }
  /* what the seller gets for a listing scanned at p (per ticket) */
  function sellPrice(p, margin, cut) {
    return listedPrice(p, margin) * (1 - cut);
  }

  /* linear between points; the first/last segment's ends hold */
  function lerp(points, x) {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i];
      if (x <= x1) {
        const [x0, y0] = points[i - 1];
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
      }
    }
    return points[points.length - 1][1];
  }

  /* the curve on a multiplier; above x4 it is 100 shown "100+" */
  function baseScore(mult) {
    if (!Number.isFinite(mult)) return null;
    if (mult > CURVE[CURVE.length - 1][0]) return { score: 100, plus: true };
    return { score: lerp(CURVE, Math.max(0, mult)), plus: false };
  }

  function band(score) {
    return score < 40 ? 'bad' : score < 80 ? 'ok' : 'good';
  }

  /* one currency into another through lek (SK.profit's rates); null with no rate */
  function convert(n, from, to, rates) {
    if (!Number.isFinite(n)) return null;
    if (from === to) return n;
    const P = SK.profit;
    const a = P.rateOf(rates, from), b = P.rateOf(rates, to);
    return a && b ? n * a / b : null;
  }

  function median(nums) {
    const s = nums.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  const round4 = n => Math.round(n * 10000) / 10000;

  /* The gap between what a team listing was listed at and what the scan
   * shows for it. Measured from the team's listings found in this scan
   * (median; a match outside 0–50% is noise); else the newest measured
   * margin stored with a scan of the same kind; else the team default. */
  /* a margin stored before the formula changed (snapshot v1: 1 − shown ÷
     listed) as × (1 + margin): 20% then is 25% now */
  const fromOldMargin = m => Math.round(m / (1 - m) * 10000) / 10000;

  /* override: a margin set on this PC (the drawer's box); it beats the
     measured one, which comes back beside it as measured */
  function marginOf({ rows, teamListings, rates, kind, snapshots, settings, override }) {
    const byId = new Map();
    for (const l of teamListings || []) if (l && l.listingId != null) byId.set(String(l.listingId), l);
    const found = [];
    /* viagogo shows every viewer prices relative to them: only the scanner's
       own listings (rows viagogo marks "Your listing") tell this scan's margin;
       a teammate's never does (owner, 2026-12-12) */
    for (const r of rows || []) {
      if (!r || !r.mine || r.id == null || !(r.price > 0)) continue;
      const l = byId.get(String(r.id));
      if (!l || !(l.price > 0)) continue;
      const listed = convert(Number(l.price), l.currency, r.currency, rates);
      if (!(listed > 0)) continue;
      const pct = listed / r.price - 1;
      if (pct >= 0 && pct <= 1) found.push(pct);
    }
    const measured = found.length ? round4(median(found)) : null;
    const set = Number(override);
    if (override !== null && override !== undefined && override !== '' && Number.isFinite(set) && set >= 0 && set <= 1) {
      return { pct: round4(set), from: 'set', n: found.length, at: null, measured };
    }
    if (found.length) return { pct: measured, from: 'measured', n: found.length, at: null };

    let best = null;
    for (const s of snapshots || []) {
      const m = s && s.margin;
      if (!m || m.from !== 'measured' || s.kind !== kind || !Number.isFinite(m.pct)) continue;
      if (!best || s.at > best.at) best = s;
    }
    if (best) return { pct: (best.v || 1) < 2 ? fromOldMargin(best.margin.pct) : best.margin.pct, from: 'snapshot', n: 0, at: best.at };

    const dflt = settings && Number.isFinite(settings.margin) ? settings.margin : 0.25;
    return { pct: dflt, from: 'default', n: 0, at: null };
  }

  /* ---------------- sections, listings, the event ---------------- */

  const DAY = 24 * 3600e3;
  const WEEK = 7 * DAY;
  const r2 = n => Math.round(n * 100) / 100;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const forSale = r => r && !r.sold && r.price > 0;
  /* a listing's tickets: its largest quantity; one when it was not read */
  const ticketsOf = r => (r.qtyMax > 0 ? Number(r.qtyMax) : 1);

  /* adjustment points (spec 4.4), each later times its cap */
  const PROFIT_PTS = [[0, -1], [25, 0], [100, 1]];              // $ per ticket at the 25th percentile
  const DEMAND_PTS = [[0, -1], [0.10, 0], [0.30, 1]];           // sell-through over 7 days
  const TICKETS_PTS = [[10, 0.5], [40, 0], [100, -0.5]];        // tickets listed in the section
  const WAR_PTS = [[0.10, 0.5], [0.20, 0], [0.30, -0.5]];       // (median − p25) / median
  const LOW_DATA = 3;                                           // fewer listings than this: "low data"

  /* linear between the two nearest, as a spreadsheet's PERCENTILE */
  function quantile(sorted, p) {
    if (!sorted.length) return null;
    const pos = p * (sorted.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  /* every ticket's price, cheapest first: a listing of 3 counts 3 times */
  function ticketPrices(rows) {
    const out = [];
    for (const r of rows) for (let i = ticketsOf(r); i > 0; i--) out.push(r.price);
    return out.sort((a, b) => a - b);
  }

  /* profit in dollars per ticket -> points times the cap; unknown (no rate) is 0 */
  function profitAdj(sell, face, cur, rates, cap) {
    const usd = convert(sell - face, cur, 'USD', rates);
    return usd === null ? 0 : lerp(PROFIT_PTS, usd) * cap;
  }

  function demandAdj(d, tickets, cap) {
    if (!d || !(d.sold >= 0) || (d.sold === 0 && !(d.days >= 2))) return 0;
    const through = d.sold + tickets > 0 ? d.sold / (d.sold + tickets) : 0;
    return lerp(DEMAND_PTS, through) * cap;
  }

  function competitionAdj(tickets, p25, med, cap) {
    const war = med > 0 ? (med - p25) / med : 0;
    return (lerp(TICKETS_PTS, tickets) + lerp(WAR_PTS, war)) * cap;
  }

  /* base plus adjustments, kept to 0–100; "100+" only while it is still 100 */
  function finalScore(base, adj) {
    const score = clamp(base.score + adj.profit + adj.demand + adj.competition, 0, 100);
    return { score: r2(score), plus: base.plus && score === 100 };
  }

  /* The event's score from a scan (a store: SK.market's live store or
   * SK.market.storeOf a stored scan).
   * ctx = { faceOf(section) -> { amount, currency, split } | null (the
   *         dearest of a split section), rates, margin: marginOf(...),
   *         settings: normalize(...).vgScore, demand: { [k]: { sold, days } },
   *         scanCurrency }
   * -> { score, plus, best: [k], priced, of, state: 'scored' | 'review' | 'unpriced',
   *      margin, tickets, sections: { [k]: {...} }, listings: { [rowId]: { mult, score, plus } } } */
  function event(store, ctx) {
    const set = (ctx && ctx.settings) || {};
    const caps = { profit: Number(set.adjProfit) || 0, demand: Number(set.adjDemand) || 0, competition: Number(set.adjCompetition) || 0 };
    const cut = Number.isFinite(set.cut) ? set.cut : 0.10;
    const margin = (ctx && ctx.margin) || { pct: Number.isFinite(set.margin) ? set.margin : 0.20, from: 'default', n: 0, at: null };
    const rates = (ctx && ctx.rates) || {};
    const sections = {}, listings = {};
    let of = 0, priced = 0, tickets = 0;

    for (const s of Object.values((store && store.sections) || {})) {
      const live = (s.rows || []).filter(forSale);
      if (!live.length) continue;
      of++;
      const k = s.key;
      const prices = ticketPrices(live);
      const p25 = quantile(prices, 0.25), med = quantile(prices, 0.5);
      const cur = (ctx && ctx.scanCurrency) || live[0].currency || 'USD';
      const n = prices.length;
      tickets += n;
      const out = sections[k] = {
        label: s.label || '', listings: live.length, tickets: n, lowData: live.length < LOW_DATA,
        p25: r2(p25), score: null, plus: false, mult: null, base: null, adj: null,
        face: null, faceCur: null, split: false, picked: false, from: null, prices: [], range: null, noRate: false
      };
      const f = ctx && ctx.faceOf ? ctx.faceOf(s) : null;
      if (!f || !(Number(f.amount) > 0)) continue;
      priced++;
      Object.assign(out, { face: Number(f.amount), faceCur: f.currency || cur, split: !!f.split, picked: !!f.picked });
      /* where the price in use came from (here, team, auto) and every price the section is known to have: the labels */
      out.from = f.from || (f.picked ? 'here' : 'auto');
      out.prices = (Array.isArray(f.prices) && f.prices.length ? f.prices : [{ amount: Number(f.amount), currency: f.currency || cur }])
        .map(p => ({ amount: Number(p.amount), currency: p.currency || out.faceCur }));
      const face = convert(Number(f.amount), out.faceCur, cur, rates);
      if (!(face > 0)) { out.noRate = true; continue; }
      /* several prices (15.2): the multiplier against the dearest and the
         cheapest; the score stays on the price in use (picked, else the dearest) */
      const hiFace = f.range && f.range.hi ? convert(Number(f.range.hi.amount), f.range.hi.currency || out.faceCur, cur, rates) : null;
      const loFace = f.range && f.range.lo ? convert(Number(f.range.lo.amount), f.range.lo.currency || out.faceCur, cur, rates) : null;
      const ranged = hiFace > 0 && loFace > 0 && hiFace !== loFace;
      const rangeOf = x => (ranged ? [x / hiFace, x / loFace] : null);

      const sell = sellPrice(p25, margin.pct, cut);
      out.mult = sell / face;
      out.range = rangeOf(sell);
      const base = baseScore(out.mult);
      const adj = {
        profit: r2(profitAdj(sell, face, cur, rates, caps.profit)),
        demand: r2(demandAdj(ctx.demand && ctx.demand[k], n, caps.demand)),
        competition: r2(competitionAdj(n, p25, med, caps.competition))
      };
      Object.assign(out, { base: r2(base.score), adj }, finalScore(base, adj));

      for (const r of live) {
        const lsell = sellPrice(r.price, margin.pct, cut);
        const lmult = lsell / face;
        const lbase = baseScore(lmult);
        const ladj = { profit: profitAdj(lsell, face, cur, rates, caps.profit), demand: adj.demand, competition: adj.competition };
        listings[String(r.id)] = Object.assign({ mult: lmult, range: rangeOf(lsell) }, finalScore(lbase, ladj));
      }
    }

    const scored = Object.entries(sections).filter(([, x]) => x.score !== null);
    let state = 'scored', score = null, plus = false;
    if (!of) state = 'review';
    else if (!scored.length) state = 'unpriced';
    else {
      const w = scored.reduce((t, [, x]) => t + x.tickets, 0);
      score = r2(scored.reduce((t, [, x]) => t + x.score * x.tickets, 0) / w);
      plus = score === 100 && scored.every(([, x]) => x.plus);
    }
    const best = scored.slice().sort(([, a], [, b]) => b.score - a.score || b.tickets - a.tickets).slice(0, 3).map(([k]) => k);
    return { score, plus, best, priced, of, state, margin, tickets, sections, listings };
  }

  /* Sold in a section over the last 7 days, from the stored scans' summaries
   * (scanSummary's delta: gone + fewer, in tickets). days: whole days
   * between the oldest and the newest stored scan counted. kind: only the
   * scans of that kind (each delta is taken against its own kind). */
  function demandOf(summaries, k, now, kind) {
    const list = (summaries || []).filter(x => x && x.at >= now - WEEK && x.at <= now && (!kind || x.kind === kind));
    if (!list.length) return { sold: 0, days: 0 };
    let sold = 0, lo = Infinity, hi = -Infinity;
    for (const x of list) {
      lo = Math.min(lo, x.at); hi = Math.max(hi, x.at);
      const d = x.delta && x.delta.sections && x.delta.sections[k];
      if (d) sold += ((d.gone && d.gone[1]) || 0) + ((d.less && d.less[1]) || 0);
    }
    return { sold, days: Math.floor((hi - lo) / DAY) };
  }

  /* Sold in a section over the last 7 days, from viagogo's "just sold"
   * toasts. Used only when there are under 2 stored scans (their deltas
   * already hold these sales). days: back to the oldest sale of the event. */
  function demandFromLastSales(sales, label, now) {
    const want = SK.util.normKey(label);
    const list = (sales || []).filter(s => s && s.firstSeen >= now - WEEK && s.firstSeen <= now);
    if (!list.length) return { sold: 0, days: 0 };
    let sold = 0, lo = Infinity;
    for (const s of list) {
      lo = Math.min(lo, s.firstSeen);
      /* viagogo's own name for it, or the sector the sale was paired with */
      if (SK.util.normKey(s.section) === want || (s.code && SK.util.normKey(s.code) === want)) sold += Number(s.tickets) || 0;
    }
    return { sold, days: Math.floor((now - lo) / DAY) };
  }

  /* what a stored scan keeps (summary.score): enough for the app to show a
   * score for a scan it cannot rework, and the margin fallback */
  function snapshotOf(e) {
    const sections = {};
    for (const [k, x] of Object.entries((e && e.sections) || {})) {
      if (x.face === null) continue;
      sections[k] = { score: x.score, mult: x.mult === null ? null : Math.round(x.mult * 1000) / 1000, face: x.face, faceCur: x.faceCur };
    }
    const m = (e && e.margin) || {};
    return {
      v: 2, score: e ? e.score : null, plus: !!(e && e.plus), state: e ? e.state : 'review',
      priced: e ? e.priced : 0, of: e ? e.of : 0,
      margin: { pct: m.pct, from: m.from, n: m.n || 0, at: m.at === undefined ? null : m.at },
      sections
    };
  }

  /* "1,500.50", "1.500,50", "1500", "12.5", "45,5", "1.500" (thousands) */
  function parseAmount(t) {
    const s = String(t === null || t === undefined ? '' : t).trim();
    if (!/\d/.test(s)) return null;
    const dot = s.lastIndexOf('.'), com = s.lastIndexOf(',');
    let dec = -1;
    if (dot >= 0 && com >= 0) dec = Math.max(dot, com);
    else {
      const sep = dot >= 0 ? '.' : com >= 0 ? ',' : '';
      if (sep && s.split(sep).length === 2 && s.length - s.indexOf(sep) - 1 !== 3) dec = s.indexOf(sep);
    }
    const whole = (dec >= 0 ? s.slice(0, dec) : s).replace(/[.,]/g, '');
    const n = Number(dec >= 0 ? whole + '.' + s.slice(dec + 1) : whole);
    return Number.isFinite(n) ? n : null;
  }

  /* A pasted list of section prices, "A 30, B 45\nVIP: 120", matched to the
   * event's section labels by SK.util.normKey. The last of a repeat wins.
   * -> { prices: [{ label, amount }], unknown: [text] } */
  function parsePriceList(text, labels) {
    const byKey = new Map();
    for (const l of labels || []) byKey.set(SK.util.normKey(l), l);
    const prices = new Map(), unknown = [];
    for (const part of String(text || '').split(/\s*(?:[\r\n;]+|,(?!\d))\s*/)) {
      const t = part.trim();
      if (!t) continue;
      const m = /^(.+?)[\s:=]+[$€£]?\s*(\d[\d.,]*)\s*[A-Za-z$€£]{0,4}$/.exec(t);
      const label = m && byKey.get(SK.util.normKey(m[1]));
      const amount = m ? parseAmount(m[2]) : null;
      if (label && amount !== null) prices.set(label, amount);
      else {
        const name = m ? m[1].trim() : t;
        if (!unknown.includes(name)) unknown.push(name);
      }
    }
    return { prices: [...prices].map(([label, amount]) => ({ label, amount })), unknown };
  }

  /* ---------------- the words, the same in the drawer and the app ---------------- */

  /* "68", "100+", "—" */
  function text(score, plus) {
    if (score === null || score === undefined || !Number.isFinite(score)) return '—';
    return plus ? '100+' : String(Math.round(score));
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* "Margin 20% · from 3 team listings · viagogo cut 10%" */
  /* the margin line in its parts: the drawer puts a box where pct is */
  function marginParts(m, settings) {
    const pct = x => `${Math.round((Number(x) || 0) * 100)}%`;
    const cut = settings && Number.isFinite(settings.cut) ? settings.cut : 0.10;
    let from = '';
    if (m && m.from === 'set') {
      from = ' · set on this PC';
      if (m.measured !== null && m.measured !== undefined) from += m.n === 1 ? ` · your listing measures ${pct(m.measured)}` : ` · your ${m.n} listings measure ${pct(m.measured)}`;
    } else if (m && m.from === 'measured') from = ` · from ${m.n} of your listings`;
    else if (m && m.from === 'snapshot' && m.at) { const d = new Date(m.at); from = ` · from the ${d.getDate()} ${MONTHS[d.getMonth()]} scan`; }
    else from = ' (default)';
    return { pct: pct(m && m.pct), from, cut: `viagogo cut ${pct(cut)}` };
  }
  function marginLine(m, settings) {
    const p = marginParts(m, settings);
    return `Margin ${p.pct}${p.from} · ${p.cut}`;
  }

  /* how a listing's multiplier is made, a line each, for its tooltip:
   * shown + margin = listed, less the cut = to the seller, ÷ face = x.
   * money(n, currency) formats; rates as convert's -> [string] */
  function multWhy({ price, currency, margin, cut, face, faceCur, rates }, money) {
    const pct = x => `${Math.round((Number(x) || 0) * 100)}%`;
    const listed = listedPrice(price, margin);
    const sell = sellPrice(price, margin, cut);
    const out = [
      `${money(price, currency)} shown + ${pct(margin)} margin = ${money(listed, currency)} listed`,
      `less viagogo's ${pct(cut)} cut = ${money(sell, currency)} to the seller`
    ];
    if (!(Number(face) > 0)) { out.push('no face value: no multiplier'); return out; }
    const fc = faceCur || currency;
    const f = convert(Number(face), fc, currency, rates);
    if (!(f > 0)) { out.push(`÷ face ${money(Number(face), fc)}: no rate today, no multiplier`); return out; }
    const m = sell / f;
    const mt = 'x' + (m < 1.1 ? m.toFixed(2) : m.toFixed(1));
    out.push(fc === currency ? `÷ face ${money(Number(face), fc)} = ${mt}` : `÷ face ${money(Number(face), fc)} (${money(f, currency)}) = ${mt}`);
    return out;
  }

  /* A sector's price (sectorPriceOf's answer, in the worker and the app) as
   * a face value, or null: the team's price list ('list') or the ticket
   * site's own price ('site'), a range at its dearest (a split section).
   * A price-list row learned from what a lot cost is not a face value: the
   * site's price kept beside it (site) is used, if there is one (4.3).
   * -> { amount, currency, split } | null */
  const FACE_SOURCES = ['list', 'site'];
  function faceOfPrice(price) {
    const p = price && price.source === 'learned' ? price.site : price;
    if (!p || !FACE_SOURCES.includes(p.source) || !(Number(p.amount) > 0)) return null;
    const top = p.range && Number(p.range[1]) > Number(p.amount) ? Number(p.range[1]) : Number(p.amount);
    return { amount: top, currency: p.currency, split: !!(p.range && Number(p.range[0]) !== Number(p.range[1])) };
  }

  /* Every price a sector is known to have (sectorPriceOf's answer), as the
   * prices panel's labels: the price list's, the site's (a range: both
   * ends), under a learned row the site's beside it; never what was paid.
   * -> [{ amount, currency }] */
  function knownPricesOf(price) {
    const p = price && price.source === 'learned' ? price.site : price;
    if (!p || !FACE_SOURCES.includes(p.source) || !(Number(p.amount) > 0)) return [];
    const out = [{ amount: Number(p.amount), currency: p.currency }];
    for (const x of p.range || []) {
      if (Number(x) > 0 && !out.some(o => o.amount === Number(x))) out.push({ amount: Number(x), currency: p.currency });
    }
    return out;
  }

  /* A section's face value for the score (15.2, 15.3): the price put in
   * (picked: { amount, currency, from: 'here' | 'team' }), else the dearest
   * of the prices it is known to have. prices: each once, dearest first (the
   * labels); range: the cheapest and the dearest, when there are several.
   * -> { amount, currency, split, picked, from, prices, range } | null */
  function sectionFace(known, picked) {
    const seen = new Set(), prices = [];
    for (const p of known || []) {
      if (!p || !(Number(p.amount) > 0)) continue;
      const id = `${p.currency}|${Number(p.amount)}`;
      if (seen.has(id)) continue;
      seen.add(id);
      prices.push({ amount: Number(p.amount), currency: p.currency });
    }
    prices.sort((a, b) => b.amount - a.amount);
    const one = prices.length && prices.every(p => p.currency === prices[0].currency);
    const range = one && prices.length > 1 ? { lo: prices[prices.length - 1], hi: prices[0] } : null;
    const split = prices.length > 1;
    if (picked && Number(picked.amount) > 0) {
      return { amount: Number(picked.amount), currency: picked.currency, split, picked: true, from: picked.from || 'here', prices, range };
    }
    if (!prices.length) return null;
    return { amount: prices[0].amount, currency: prices[0].currency, split, picked: false, from: 'auto', prices, range };
  }

  /* The prices panel's currency when the event has none: the venue's country
   * (the currencies Seat Tracker converts), else EUR. */
  const COUNTRY_CURRENCY = { AL: 'ALL', RS: 'RSD', GB: 'GBP', US: 'USD' };
  function currencyOfCountry(country) {
    return COUNTRY_CURRENCY[String(country || '').trim().toUpperCase()] || 'EUR';
  }

  SK.score = { text, marginLine, marginParts, multWhy, listedPrice, CURVE, sellPrice, baseScore, band, convert, marginOf, event, demandOf, demandFromLastSales, snapshotOf, parsePriceList, parseAmount, currencyOfCountry, faceOfPrice, knownPricesOf, sectionFace };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
