/* ------------------------------------------------------------------
 * Seat Tracker - lot review (docs/plans/lot-review.md)
 *
 * How each lot turned out against the payout its owner expected, and what
 * pays across lots: listed dearer than the market, selling at once or
 * holding, venues, cheap or dear tickets, holding the price high until the
 * final days. The app's lot sheet ("How it went") and Money → Review show
 * it (LR7); this file is the pure part, shared with the app
 * (src/shared/sk/core-reviews.js), so it is tested here (LR15).
 *
 *   sizeOf(x)                   Loss / Small win / Big win (LR14)
 *   outcomeOf(x)                a lot's money: profit, margin, vs expected, size
 *   timelineOf(listings, o)     the lot's asking price per day, from its listings' history
 *   marketOf(o)                 a section's market per day: cheapest, middle, r, sold, added
 *   fillR(market, fallback)     every day an r: its own, else the nearest day's, else fallback
 *   positionOf(price, day)      under the cheapest / between / above the middle (LR9)
 *   sectionSold(market, from, to)  what the section sold for over some days, in listing prices
 *   tooDear(x)                  analysis 1: Too dear / Dear and it paid / About right / Maybe too cheap
 *   sellAtOnce(x)               analysis 2, per lot: what the first 3 days would have paid
 *   styleOf(x)                  analysis 5: Priced to sell / Cut along the way / Held high… (LR13)
 *   heldGroup(days)             analysis 2, your lots: days held, in four groups
 *   beforeBuckets(records, eventDay)  analysis 2, per event: price by days before the event
 *   bandsOf(costs) / bandOf     analysis 4: bands from your own cost per ticket (LR11)
 *   statsOf(lots)               a group's figures
 *   groupBy(lots, keyOf)        lots in groups, each with its figures
 *   adviceOf(x)                 the plain sentences on top (LR16), at most 4, by the money involved
 *   strip(lots)                 the last 10 finished lots, L / s / B
 *   words: SIZE, VERDICT, STYLE, verdictLine, styleLine, sellLine, pct, pts
 *
 * Prices. A listing's price is the seller's ("real"). Scans show the
 * buyer's price, real × r (r per event and viewer, core/market.js
 * shownRatio); market sales from the scans are at that shown price too.
 * Every comparison here is in listing prices: a scan's price ÷ r. With no
 * r for a day (nor the event), its position is unknown, never guessed.
 * Market last sales (the sales view, real × k) count as sales; their price
 * is used only with a k (lastSalesK).
 *
 * Money is lek (the app turns currencies). Days are 'YYYY-MM-DD', UTC, as
 * core/market.js dayKey. Uses SK.returns (days), SK.lastSales.sectionKey,
 * SK.market.dayOf / dayKey and SK.profit.formatLek when they are there.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const DAY = 86400000;
  /* LR12: a verdict needs this many finished lots */
  const MIN_LOTS = 5;
  /* LR13: the final days before the event */
  const FINAL_DAYS = 7;
  /* LR14: with no expected payout, a big win is this margin and more */
  const BIG_MARGIN = 0.25;
  /* LR13 with no market data: within 10% of the first price is "held" */
  const HOLD_SLACK = 0.10;
  /* a price cut: down more than 5% */
  const CUT = 0.05;
  /* Maybe too cheap (O1): sold within 2 days, the section later sold 15% dearer */
  const CHEAP_DAYS = 2;
  const CHEAP_GAP = 0.15;
  /* Sell at once: the 3 days from the day bought */
  const AT_ONCE_DAYS = 3;
  /* advice thresholds (O2) */
  const VENUE_PTS = 0.10;
  const HELD_PTS = 0.10;
  const BAND_PTS = 0.20;
  const MISS = -0.10;
  const MAX_ADVICE = 4;

  const fin = n => typeof n === 'number' && Number.isFinite(n);
  const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));

  /* ---- days ---- */
  function dayNum(v) {
    if (SK.returns && SK.returns.dayNum) return SK.returns.dayNum(v);
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : null;
  }
  /* a time in ms -> its UTC day */
  const dayKey = at => (fin(at) ? new Date(at).toISOString().slice(0, 10) : '');
  const dayOfNum = n => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (day, n) => { const d = dayNum(day); return d === null ? '' : dayOfNum(d + n); };
  /* calendar days from one day to another, at least 1 (as Return on capital) */
  function daysBetween(a, b) {
    if (SK.returns && SK.returns.days) return SK.returns.days(a, b);
    const x = dayNum(a), y = dayNum(b);
    return x === null || y === null ? null : Math.max(1, y - x);
  }
  const median = list => {
    const s = list.filter(fin).slice().sort((a, b) => a - b);
    if (!s.length) return null;
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  /* a section as both a scan and My listings name it ("Section E106" = "E106") */
  function secKey(s) {
    if (SK.lastSales && SK.lastSales.sectionKey) return SK.lastSales.sectionKey(s);
    return String(s || '').toLowerCase().replace(/^(section|sector|block)\s*/, '').replace(/[^a-z0-9]/g, '');
  }

  /* ================================================================ */
  /* the lot's money                                                  */

  /* LR14. x = { costL, payoutL, expectL } -> { size, basis } | null
   *   basis 'expected': judged against the expected payout; 'margin': none
   *   typed (or set after selling), so the fixed 25% margin */
  function sizeOf(x) {
    const o = x || {};
    const cost = num(o.costL), pay = num(o.payoutL);
    if (!(cost > 0) || !fin(pay)) return null;
    if (pay < cost) return { size: 'loss', basis: o.expectL > 0 ? 'expected' : 'margin' };
    if (num(o.expectL) > 0) return { size: pay >= num(o.expectL) ? 'big' : 'small', basis: 'expected' };
    return { size: (pay - cost) / cost >= BIG_MARGIN ? 'big' : 'small', basis: 'margin' };
  }

  /* x = { costL, payoutL, expectL } -> { costL, payoutL, profitL, margin,
   *   expectL, vsExpectL, vsExpect, size, basis } | null */
  function outcomeOf(x) {
    const o = x || {};
    const costL = num(o.costL), payoutL = num(o.payoutL);
    if (!(costL > 0) || !fin(payoutL)) return null;
    const expectL = num(o.expectL) > 0 ? num(o.expectL) : null;
    const s = sizeOf({ costL, payoutL, expectL });
    return {
      costL, payoutL, profitL: payoutL - costL, margin: (payoutL - costL) / costL,
      expectL, vsExpectL: expectL === null ? null : payoutL - expectL, vsExpect: expectL === null ? null : (payoutL - expectL) / expectL,
      size: s.size, basis: s.basis
    };
  }

  /* ================================================================ */
  /* the lot's asking price per day                                   */

  const LIVE = /^\s*(active|pending)\b/i;
  /* A listing's history: [{ at (ms or ISO), price, tickets, status }],
   * oldest first, the last 30 changes (listings.history). The lot's asking
   * price on a day is its cheapest live listing's at that day's end.
   * listings: [{ history, price, status, tickets, currency }]
   * o = { until: 'YYYY-MM-DD' (the last day to count: the event, or today) }
   * -> { days: [{ day, price }], currency, partial } */
  function timelineOf(listings, o) {
    const opts = o || {};
    const per = [];          // [{ from, to, steps: [{ day, price, live }] }]
    let currency = '', partial = false;
    for (const l of listings || []) {
      if (!l) continue;
      const h = (Array.isArray(l.history) ? l.history : [])
        .map(e => ({ at: typeof e.at === 'number' ? e.at : Date.parse(e.at), price: num(e.price), tickets: num(e.tickets), status: String(e.status || '') }))
        .filter(e => fin(e.at)).sort((a, b) => a.at - b.at);
      if (!h.length) continue;
      if (h.length >= 30) partial = true;
      if (!currency && l.currency) currency = String(l.currency);
      per.push(h);
    }
    if (!per.length) return { days: [], currency, partial };
    const first = Math.min(...per.map(h => dayNum(dayKey(h[0].at))));
    const lastSeen = Math.max(...per.map(h => dayNum(dayKey(h[h.length - 1].at))));
    const stillLive = per.some(h => { const e = h[h.length - 1]; return LIVE.test(e.status || 'active') && !(e.tickets === 0); });
    const untilN = dayNum(opts.until);
    const last = stillLive && untilN !== null ? Math.max(lastSeen, untilN) : lastSeen;
    const days = [];
    for (let d = first; d <= last; d++) {
      const end = (d + 1) * DAY;
      let best = null;
      for (const h of per) {
        let cur = null;
        for (const e of h) { if (e.at < end) cur = e; else break; }
        if (!cur || !(cur.price > 0) || !LIVE.test(cur.status || 'active') || cur.tickets === 0) continue;
        if (best === null || cur.price < best) best = cur.price;
      }
      if (best !== null) days.push({ day: dayOfNum(d), price: best });
    }
    return { days, currency, partial };
  }

  /* ================================================================ */
  /* the market of one section, per day                               */

  /* the kind of a record to read: the one in the listing's currency, the
   * day's main kind first */
  function kindIn(summary, currency) {
    if (!summary || !summary.kinds) return null;
    const cur = String(currency || '').toUpperCase();
    const ok = k => !cur || String(k).toUpperCase().endsWith('|' + cur);
    if (summary.main && summary.kinds[summary.main] && ok(summary.main)) return summary.kinds[summary.main];
    const k = Object.keys(summary.kinds).find(ok);
    return k ? summary.kinds[k] : null;
  }

  /* o = { records: [{ day, summary }] (daily records, vg_scan_days),
   *       scans: [{ at, summary }] (stored scans not made a record yet),
   *       section (the listing's section name), currency }
   * -> { [day]: { min, med, offer, soldT, soldV, added, r } } (shown prices;
   *   a day with nothing of that section is left out) */
  function marketOf(o) {
    const x = o || {};
    const want = secKey(x.section);
    const out = {};
    if (!want) return out;
    const days = {};
    for (const r of x.records || []) if (r && r.day && r.summary) days[r.day] = r.summary;
    /* stored scans of a day with no record yet: made into one, as the compaction will */
    if (SK.market && SK.market.dayOf) {
      const byDay = {};
      for (const s of x.scans || []) {
        if (!s || !s.summary || !fin(s.at)) continue;
        const d = dayKey(s.at);
        if (days[d]) continue;
        (byDay[d] = byDay[d] || []).push(s);
      }
      for (const [d, list] of Object.entries(byDay)) days[d] = SK.market.dayOf(list);
    }
    for (const [day, summary] of Object.entries(days)) {
      const k = kindIn(summary, x.currency);
      if (!k) continue;
      let hit = null;
      for (const sec of Object.values(k.sections || {})) {
        if (secKey(sec.label) !== want) continue;
        if (!hit) hit = { min: null, med: null, offer: 0, soldT: 0, soldV: 0, added: 0, r: num(k.r) > 0 ? num(k.r) : null };
        const last = Array.isArray(sec.last) ? sec.last : [];
        if (num(last[2]) > 0) hit.min = hit.min === null ? num(last[2]) : Math.min(hit.min, num(last[2]));
        if (num(last[3]) > 0) hit.med = hit.med === null ? num(last[3]) : hit.med;
        hit.offer += num(last[1]) > 0 ? num(last[1]) : 0;
        const sold = Array.isArray(sec.sold) ? sec.sold : [];
        hit.soldT += num(sold[1]) > 0 ? num(sold[1]) : 0;
        hit.soldV += num(sold[2]) > 0 ? num(sold[2]) : 0;
        const add = Array.isArray(sec.added) ? sec.added : [];
        hit.added += num(add[1]) > 0 ? num(add[1]) : 0;
      }
      if (hit) out[day] = hit;
    }
    return out;
  }

  /* every day an r: its own; else the nearest day's of the same section's
   * market; else fallback (the event's from Price watch, or from any other
   * section). Returns the same map, filled. */
  function fillR(market, fallback) {
    const days = Object.keys(market || {}).sort();
    const known = days.filter(d => market[d].r > 0);
    for (const d of days) {
      if (market[d].r > 0) continue;
      let best = null, gap = Infinity;
      for (const k of known) {
        const g = Math.abs(dayNum(k) - dayNum(d));
        if (g < gap) { gap = g; best = market[k].r; }
      }
      market[d].r = best !== null ? best : num(fallback) > 0 ? num(fallback) : null;
      market[d].rGuess = true;
    }
    return market;
  }

  /* the r an event's records carry, any section's: the middle of its days' */
  function eventR(records, scans) {
    const rs = [];
    for (const r of records || []) for (const k of Object.values((r && r.summary && r.summary.kinds) || {})) if (num(k.r) > 0) rs.push(num(k.r));
    for (const s of scans || []) if (s && s.summary && num(s.summary.r) > 0) rs.push(num(s.summary.r));
    return median(rs);
  }

  /* k = the sales view's price ÷ the listing's price, from your own sales
   * the market's last sales name by listing (core/lastsales.js listing_id).
   * pairs: [{ shown (last sale's price), real (the listing's price then) }] -> k | null */
  function lastSalesK(pairs) {
    const ks = (pairs || []).map(p => num(p && p.shown) / num(p && p.real)).filter(x => fin(x) && x > 0.5 && x < 3);
    const k = median(ks);
    return k === null ? null : Math.round(k * 10000) / 10000;
  }

  /* LR9: where a listing price stood that day, in listing prices.
   * -> 'under' (at or under the cheapest) | 'mid' (up to the middle) | 'above' | null */
  function positionOf(price, m) {
    if (!(price > 0) || !m || !(m.r > 0)) return null;
    const min = m.min > 0 ? m.min / m.r : null, med = m.med > 0 ? m.med / m.r : null;
    if (med === null && min === null) return null;
    if (min !== null && price <= min + 0.005) return 'under';
    if (med === null) return 'mid';
    return price <= med + 0.005 ? 'mid' : 'above';
  }

  /* what the section sold for from one day to another (both counted), in
   * listing prices: { tickets, avg (null without an r), days } */
  function sectionSold(market, from, to) {
    let t = 0, v = 0, vt = 0, n = 0;
    const a = dayNum(from), b = dayNum(to);
    for (const [day, m] of Object.entries(market || {})) {
      const d = dayNum(day);
      if (a !== null && d < a) continue;
      if (b !== null && d > b) continue;
      n++;
      t += m.soldT || 0;
      if (m.soldT > 0 && m.r > 0) { v += m.soldV / m.r; vt += m.soldT; }
    }
    return { tickets: t, avg: vt > 0 ? v / vt : null, days: n };
  }

  /* ================================================================ */
  /* analysis 1: listed dearer than the market? (LR9)                 */

  /* x = { timeline: [{ day, price }] (until it sold out or the event),
   *       market (marketOf, fillR), outcome (outcomeOf), unsold (tickets),
   *       sales: [{ day, price }] (its sales: the day and the listing price) }
   * -> { verdict, daysKnown, daysAbove, cut, sold: sectionSold over its days } | null
   *   verdict 'too_dear' | 'dear_paid' | 'about_right' | 'too_cheap' | null (no market data) */
  function tooDear(x) {
    const o = x || {};
    const tl = (o.timeline || []).filter(d => d && d.price > 0);
    if (!tl.length) return null;
    const market = o.market || {};
    let known = 0, above = 0, cut = false;
    tl.forEach((d, i) => {
      const p = positionOf(d.price, market[d.day]);
      if (p) { known++; if (p === 'above') above++; }
      if (i && d.price < tl[i - 1].price * (1 - CUT)) cut = true;
    });
    const sold = sectionSold(market, tl[0].day, tl[tl.length - 1].day);
    const base = { daysKnown: known, daysAbove: above, cut, sold, days: tl.length };
    if (!known) return Object.assign(base, { verdict: null });
    const out = o.outcome || null;
    const unsold = num(o.unsold) > 0;
    if (above / known > 0.5) {
      const paid = out && out.size === 'big' && !unsold;
      return Object.assign(base, { verdict: paid ? 'dear_paid' : 'too_dear' });
    }
    /* Maybe too cheap (O1): its first sale came within 2 days of listing, at
     * or under the cheapest, and the section later sold 15% dearer */
    const s = (o.sales || []).filter(y => y && y.day && y.price > 0).sort((a, b) => (a.day < b.day ? -1 : 1))[0];
    if (s && dayNum(s.day) - dayNum(tl[0].day) <= CHEAP_DAYS && positionOf(s.price, market[s.day]) === 'under') {
      const later = sectionSold(market, addDays(s.day, 1), null);
      if (later.avg !== null && later.avg >= s.price * (1 + CHEAP_GAP)) return Object.assign(base, { verdict: 'too_cheap', later });
    }
    return Object.assign(base, { verdict: 'about_right' });
  }

  /* ================================================================ */
  /* analysis 2: would selling at once have paid more? (LR10)         */

  /* x = { boughtOn, market (filled), lastSales: [{ day, price }] (the
   *       section's market last sales), k (lastSalesK), qty, keep (0.90) }
   * -> { price (listing price a ticket), payout (all tickets, in the
   *      listing's currency), from: 'scans' | 'sales', tickets } | null */
  function sellAtOnce(x) {
    const o = x || {};
    if (!o.boughtOn || !(num(o.qty) > 0)) return null;
    const keep = num(o.keep) > 0 ? num(o.keep) : 0.9;
    const to = addDays(o.boughtOn, AT_ONCE_DAYS - 1);
    const s = sectionSold(o.market, o.boughtOn, to);
    let price = s.avg, from = 'scans', tickets = s.tickets;
    if (price === null && num(o.k) > 0) {
      const list = (o.lastSales || []).filter(y => y && y.price > 0 && y.day >= o.boughtOn && y.day <= to);
      if (list.length) {
        const t = list.reduce((n, y) => n + (num(y.tickets) > 0 ? num(y.tickets) : 1), 0);
        price = list.reduce((n, y) => n + (y.price / num(o.k)) * (num(y.tickets) > 0 ? num(y.tickets) : 1), 0) / t;
        from = 'sales'; tickets = t;
      }
    }
    if (price === null) return null;
    return { price, payout: price * num(o.qty) * keep, from, tickets };
  }

  /* your lots by days held (bought to last sale): four groups */
  const HELD = [
    { key: 'd3', label: 'up to 3 days', from: 0, to: 3 },
    { key: 'd14', label: '4–14 days', from: 4, to: 14 },
    { key: 'd30', label: '15–30 days', from: 15, to: 30 },
    { key: 'd31', label: '31 days and more', from: 31, to: Infinity }
  ];
  const heldGroup = d => (fin(d) ? HELD.find(g => d >= g.from && d <= g.to) || null : null);

  /* per event: the average shown price per ticket sold, by days before the
   * event (the whole event, its records' main kind). records: [{ day,
   * summary }] -> { buckets: [{ key, label, tickets, avg }], change } where
   * change = the last bucket with sales ÷ the first − 1 */
  const BEFORE = [
    { key: 'b60', label: '60+ days out', from: 60, to: Infinity },
    { key: 'b30', label: '30–59 days', from: 30, to: 59 },
    { key: 'b14', label: '14–29 days', from: 14, to: 29 },
    { key: 'b7', label: '7–13 days', from: 7, to: 13 },
    { key: 'b3', label: '3–6 days', from: 3, to: 6 },
    { key: 'b0', label: 'last 3 days', from: 0, to: 2 }
  ];
  function beforeBuckets(records, eventDay) {
    const e = dayNum(eventDay);
    const acc = BEFORE.map(b => Object.assign({}, b, { tickets: 0, value: 0 }));
    if (e === null) return { buckets: acc.map(b => ({ key: b.key, label: b.label, tickets: 0, avg: null })), change: null };
    for (const r of records || []) {
      if (!r || !r.summary) continue;
      const k = r.summary.kinds && r.summary.kinds[r.summary.main];
      if (!k || !k.sold || !(k.sold.tickets > 0)) continue;
      const left = e - dayNum(r.day);
      if (left < 0) continue;
      const b = acc.find(y => left >= y.from && left <= y.to);
      if (!b) continue;
      b.tickets += k.sold.tickets;
      b.value += k.sold.value / (num(k.r) > 0 ? num(k.r) : 1);
    }
    const buckets = acc.map(b => ({ key: b.key, label: b.label, tickets: b.tickets, avg: b.tickets > 0 ? b.value / b.tickets : null }));
    const withSales = buckets.filter(b => b.avg !== null);
    const change = withSales.length >= 2 ? withSales[withSales.length - 1].avg / withSales[0].avg - 1 : null;
    return { buckets, change };
  }

  /* ================================================================ */
  /* analysis 5: holding the price high (LR13)                        */

  /* x = { timeline, market (filled), eventDay }
   * -> { style, basis: 'market' | 'price' } | null
   *   style 'to_sell' | 'cut_along' | 'held_cut_late' | 'held_to_end' */
  function styleOf(x) {
    const o = x || {};
    const tl = (o.timeline || []).filter(d => d && d.price > 0);
    if (!tl.length) return null;
    const cutoff = o.eventDay ? addDays(o.eventDay, -FINAL_DAYS) : '';
    const pre = cutoff ? tl.filter(d => d.day < cutoff) : tl;
    const post = cutoff ? tl.filter(d => d.day >= cutoff) : [];
    if (!pre.length) return null;
    const lastPre = pre[pre.length - 1].price;
    const cutLate = post.some(d => d.price < lastPre * (1 - CUT));
    const market = o.market || {};
    const pos = pre.map(d => positionOf(d.price, market[d.day]));
    const known = pos.filter(Boolean);
    if (known.length) {
      if (known.every(p => p === 'above')) return { style: cutLate ? 'held_cut_late' : 'held_to_end', basis: 'market' };
      /* at or under the middle from its third day on (or every day it had,
       * when it had no more than two) */
      const tail = pos.slice(2).filter(Boolean);
      const settled = tail.length ? tail : known;
      return { style: settled.every(p => p !== 'above') ? 'to_sell' : 'cut_along', basis: 'market' };
    }
    const first = pre[0].price;
    const held = pre.every(d => d.price >= first * (1 - HOLD_SLACK));
    if (held) return { style: cutLate ? 'held_cut_late' : 'held_to_end', basis: 'price' };
    return { style: 'cut_along', basis: 'price' };
  }
  const isHeld = s => s === 'held_cut_late' || s === 'held_to_end';

  /* ================================================================ */
  /* analysis 4: price bands (LR11)                                   */

  const round500 = n => Math.round(n / 500) * 500;
  /* costs: cost per ticket in lek of the period's finished lots
   * -> { cuts: [..] (ascending), n } | null (fewer than MIN_LOTS) */
  function bandsOf(costs) {
    const s = (costs || []).filter(c => c > 0).sort((a, b) => a - b);
    if (s.length < MIN_LOTS) return null;
    const q = p => { const pos = p * (s.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos); return s[lo] + (s[hi] - s[lo]) * (pos - lo); };
    const raw = s.length < 8 ? [q(0.5)] : [q(0.25), q(0.5), q(0.75)];
    const cuts = [...new Set(raw.map(round500).filter(c => c > 0))].sort((a, b) => a - b);
    return { cuts: cuts.length ? cuts : [round500(q(0.5)) || 500], n: s.length };
  }
  /* -> { key, index, label, from, to } */
  function bandOf(cost, bands) {
    const cuts = (bands && bands.cuts) || [];
    let i = 0;
    while (i < cuts.length && cost >= cuts[i]) i++;
    const from = i ? cuts[i - 1] : 0, to = i < cuts.length ? cuts[i] : null;
    const L = n => lekText(n);
    const label = from === 0 ? `under ${L(to)}` : to === null ? `${L(from)} and more` : `${L(from)}–${L(to)}`;
    return { key: 'band' + i, index: i, label, from, to };
  }

  /* ================================================================ */
  /* groups                                                           */

  /* lots: [{ outcome, bought, sold, unsold, expectL, late, days (held),
   *          mkt: { sold, offer } | null, vsMarket (your price ÷ the
   *          section's sold price) | null }]
   * -> { n, bought, sold, unsold, soldPct, costL, payoutL, profitL, margin,
   *      loss, small, big, withExpect, hit, hitPct, vsExpect (middle),
   *      days (middle), mktPct, vsMarket (middle) } */
  function statsOf(lots) {
    const t = { n: 0, bought: 0, sold: 0, unsold: 0, soldPct: null, costL: 0, payoutL: 0, profitL: 0, margin: null,
      loss: 0, small: 0, big: 0, withExpect: 0, hit: 0, hitPct: null, vsExpect: null, days: null, mktPct: null, vsMarket: null };
    const vs = [], ds = [], vm = [];
    let ms = 0, mo = 0;
    for (const l of lots || []) {
      const o = l && l.outcome;
      if (!o) continue;
      t.n++;
      t.bought += num(l.bought) || 0; t.sold += num(l.sold) || 0; t.unsold += num(l.unsold) || 0;
      t.costL += o.costL; t.payoutL += o.payoutL; t.profitL += o.profitL;
      t[o.size]++;
      if (o.basis === 'expected' && o.expectL !== null) { t.withExpect++; if (o.payoutL >= o.expectL) t.hit++; vs.push(o.vsExpect); }
      if (fin(l.days)) ds.push(l.days);
      if (l.mkt && l.mkt.offer > 0) { ms += l.mkt.sold; mo += l.mkt.offer; }
      if (fin(l.vsMarket)) vm.push(l.vsMarket);
    }
    t.soldPct = t.bought > 0 ? t.sold / t.bought : null;
    t.margin = t.costL > 0 ? t.profitL / t.costL : null;
    t.hitPct = t.withExpect ? t.hit / t.withExpect : null;
    t.vsExpect = median(vs);
    t.days = median(ds);
    t.mktPct = mo > 0 ? Math.min(1, ms / mo) : null;
    t.vsMarket = median(vm);
    return t;
  }

  /* -> [{ key, label, lots, stats }], biggest first */
  function groupBy(lots, keyOf) {
    const m = new Map();
    for (const l of lots || []) {
      const k = keyOf(l);
      if (!k || !k.key) continue;
      if (!m.has(k.key)) m.set(k.key, { key: k.key, label: k.label, order: k.order ?? 0, lots: [] });
      m.get(k.key).lots.push(l);
    }
    return [...m.values()].map(g => Object.assign(g, { stats: statsOf(g.lots) }));
  }

  /* the last 10 finished lots, oldest first: 'L' loss, 's' small, 'B' big */
  function strip(lots) {
    return (lots || []).filter(l => l && l.outcome && l.doneOn).slice()
      .sort((a, b) => (a.doneOn < b.doneOn ? -1 : a.doneOn > b.doneOn ? 1 : 0)).slice(-10)
      .map(l => ({ id: l.id, size: l.outcome.size, mark: l.outcome.size === 'loss' ? 'L' : l.outcome.size === 'big' ? 'B' : 's' }));
  }

  /* ================================================================ */
  /* advice (LR16)                                                    */

  /* x = { lots (finished, with outcome, style, days, venue, band),
   *       held: groupBy days held, venues: groupBy venue, bands: groupBy band }
   * -> [{ key, text, tone: 'good' | 'bad' | '', money, section }] */
  function adviceOf(x) {
    const o = x || {};
    const lots = (o.lots || []).filter(l => l && l.outcome);
    const out = [];
    const money = list => list.reduce((n, l) => n + Math.abs(l.outcome.profitL), 0);
    const all = statsOf(lots);

    /* holding high */
    const held = lots.filter(l => l.style && isHeld(l.style.style));
    if (held.length >= MIN_LOTS) {
      const s = statsOf(held);
      const bad = s.loss + s.small;
      if (bad / s.n > 0.5) out.push({ key: 'held-bad', section: 'held', tone: 'bad', money: money(held),
        text: `Holding the price high didn't pay: ${bad} of ${s.n} lots lost money or missed the target.` });
      else if (s.big / s.n > 0.5) out.push({ key: 'held-good', section: 'held', tone: 'good', money: money(held),
        text: `Holding the price high paid: ${s.big} of ${s.n} lots beat the target.` });
    }

    /* days held */
    const hg = (o.held || []).filter(g => g.stats.n >= MIN_LOTS && fin(g.stats.margin));
    if (hg.length >= 2) {
      const best = hg.reduce((a, b) => (b.stats.margin > a.stats.margin ? b : a));
      const worst = hg.reduce((a, b) => (b.stats.margin < a.stats.margin ? b : a));
      const gap = best.stats.margin - worst.stats.margin;
      if (best !== worst && gap >= HELD_PTS) out.push({ key: 'held-days', section: 'timing', tone: 'good', money: money(best.lots.concat(worst.lots)),
        text: `Lots sold in ${best.label} earned ${pts(gap)} more margin than those sold in ${worst.label}.` });
    }

    /* venues */
    if (fin(all.margin)) {
      for (const g of (o.venues || []).filter(v => v.stats.n >= MIN_LOTS && fin(v.stats.margin))) {
        const gap = g.stats.margin - all.margin;
        if (Math.abs(gap) < VENUE_PTS) continue;
        out.push({ key: 'venue-' + g.key, section: 'venues', tone: gap > 0 ? 'good' : 'bad', money: money(g.lots),
          text: `You make ${gap > 0 ? 'more' : 'less'} at ${g.label}: ${pct(g.stats.margin)} margin over ${g.stats.n} lots, against ${pct(all.margin)} on all of them.` });
      }
    }

    /* price bands */
    const bg = (o.bands || []).filter(g => g.stats.n >= MIN_LOTS && fin(g.stats.soldPct));
    if (bg.length >= 2) {
      const hi = bg.reduce((a, b) => (b.stats.soldPct > a.stats.soldPct ? b : a));
      const lo = bg.reduce((a, b) => (b.stats.soldPct < a.stats.soldPct ? b : a));
      if (hi !== lo && hi.stats.soldPct - lo.stats.soldPct >= BAND_PTS) out.push({ key: 'bands', section: 'bands', tone: '', money: money(hi.lots.concat(lo.lots)),
        text: `Tickets ${hi.label} a ticket sell ${pct(hi.stats.soldPct, false)}; those ${lo.label} only ${pct(lo.stats.soldPct, false)}.` });
    }

    /* the target */
    const typed = lots.filter(l => l.outcome.basis === 'expected' && l.outcome.expectL !== null);
    if (typed.length >= MIN_LOTS) {
      const m = median(typed.map(l => l.outcome.vsExpect));
      if (m !== null && m <= MISS) out.push({ key: 'target', section: 'total', tone: 'bad', money: money(typed),
        text: `You keep missing your expected payout, by about ${pct(-m, false)} (the middle of ${typed.length} lots).` });
    }

    return out.sort((a, b) => b.money - a.money).slice(0, MAX_ADVICE);
  }

  /* ================================================================ */
  /* words                                                            */

  const lekText = n => (SK.profit && SK.profit.formatLek ? SK.profit.formatLek(n) : `${Math.round(n).toLocaleString('en-US')} L`);
  /* 0.42 -> "42%", signed -> "+42%" */
  function pct(x, signed) {
    if (!fin(x)) return '—';
    const p = Math.round(x * 100);
    return `${p < 0 ? '−' : signed && p > 0 ? '+' : ''}${Math.abs(p)}%`;
  }
  /* margin points: 0.12 -> "12 points" */
  const pts = x => `${Math.round(Math.abs(x) * 100)} point${Math.round(Math.abs(x) * 100) === 1 ? '' : 's'}`;

  const SIZE = { loss: 'Loss', small: 'Small win', big: 'Big win' };
  const VERDICT = { too_dear: 'Too dear', dear_paid: 'Dear, and it paid', about_right: 'About right', too_cheap: 'Maybe too cheap' };
  const STYLE = { to_sell: 'Priced to sell', cut_along: 'Cut along the way', held_cut_late: 'Held high, cut late', held_to_end: 'Held high to the end' };
  const STYLES = ['to_sell', 'cut_along', 'held_cut_late', 'held_to_end'];

  const money = (n, cur) => (fin(n) ? `${cur === 'USD' || !cur ? '$' : ''}${Math.round(n).toLocaleString('en-US')}${cur && cur !== 'USD' ? ' ' + cur : ''}` : '—');

  /* analysis 1 in words: "Above the section's middle price on 9 of 12 days.
   * 14 tickets sold in the section meanwhile, at $82 on average. Too dear." */
  function verdictLine(v, currency) {
    if (!v) return 'No listing price history for this lot.';
    if (v.verdict === null) return 'No market data for this section: nobody scanned it while the lot was listed, or viagogo\'s discount on the event is not known.';
    const parts = [];
    parts.push(`Above the section's middle price on ${v.daysAbove} of ${v.daysKnown} day${v.daysKnown === 1 ? '' : 's'} with market data.`);
    if (v.sold && v.sold.tickets > 0) parts.push(`${v.sold.tickets} ticket${v.sold.tickets === 1 ? '' : 's'} sold in the section meanwhile${v.sold.avg !== null ? `, at ${money(v.sold.avg, currency)} on average (listing price)` : ''}.`);
    else parts.push('No sales seen in the section meanwhile.');
    if (v.cut) parts.push('The price was cut along the way.');
    if (v.verdict === 'too_cheap' && v.later && v.later.avg !== null) parts.push(`It sold at once; the section later sold at ${money(v.later.avg, currency)} on average.`);
    parts.push(VERDICT[v.verdict] + '.');
    return parts.join(' ');
  }

  /* analysis 2 in words, both in lek: "Selling in the first 3 days would
   * have paid about 9,800 L; you got 11,200 L (+14%) by waiting 26 days." */
  function sellLine(atOnceL, payoutL, days) {
    if (!fin(atOnceL) || !(atOnceL > 0)) return 'No sales in the section in the 3 days after you bought, to compare with.';
    const diff = fin(payoutL) ? payoutL / atOnceL - 1 : null;
    const wait = fin(days) ? ` by waiting ${days} day${days === 1 ? '' : 's'}` : '';
    if (diff === null) return `Selling in the first 3 days would have paid about ${lekText(atOnceL)}.`;
    return `Selling in the first 3 days would have paid about ${lekText(atOnceL)}; you got ${lekText(payoutL)} (${pct(diff, true)})${wait}.`;
  }

  function styleLine(s) {
    if (!s) return '';
    return `${STYLE[s.style]}${s.basis === 'price' ? ' (from its price alone: no market data)' : ''}.`;
  }

  SK.reviews = {
    MIN_LOTS, FINAL_DAYS, BIG_MARGIN, HOLD_SLACK, CUT, CHEAP_DAYS, CHEAP_GAP, AT_ONCE_DAYS, VENUE_PTS, HELD_PTS, BAND_PTS, MISS, MAX_ADVICE,
    HELD, BEFORE, SIZE, VERDICT, STYLE, STYLES,
    dayKey, addDays, daysBetween, median, secKey,
    sizeOf, outcomeOf, timelineOf, kindIn, marketOf, fillR, eventR, lastSalesK, positionOf, sectionSold,
    tooDear, sellAtOnce, heldGroup, beforeBuckets, styleOf, isHeld, bandsOf, bandOf, statsOf, groupBy, strip, adviceOf,
    pct, pts, verdictLine, sellLine, styleLine
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
