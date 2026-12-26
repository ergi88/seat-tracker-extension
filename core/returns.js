/* ------------------------------------------------------------------
 * Seat Tracker - return on capital (docs/plans/return-on-capital.md)
 *
 * How hard each lek worked: the profit a sale made for the money put in
 * and the days that money was locked. The app's Money → Return tab shows
 * it (R22, R23); this file is the pure part, shared with the app
 * (src/shared/sk/core-returns.js), so it is tested here and ready for the
 * before-buying advice of a later phase (R24).
 *
 *   days(from, to)          calendar days between two days, at least 1 (R7, R27)
 *   weightOf(v)             the sold date's weight, 0-100 in steps of 10 (R6)
 *   clocksOf(x)             sold days and cash days of one sale (R5, R6)
 *   itemOf(x, weight)       one sale's (or lot's) measures (R1-R3)
 *   totalOf(items)          money-weighted totals (§3.4)
 *   smallBar(items)         the cost under which a row is a small stake (R17)
 *   ranked(items, by, bar)  ranked rows and small stakes apart (R16, R17)
 *   badges(items, bar)      Most efficient and Most profit (R16)
 *   vsAverage(x, total)     x's return per day ÷ the period's (R20)
 *   compare(items)          the best of each measure and the sentence (R18)
 *   pctText / perDayText / daysText / timesText
 *
 * Money is lek. A return is a fraction (2 = 200 %). Days are calendar days
 * from 'YYYY-MM-DD' (or a time in ms, or a Date), counted in UTC so a
 * day is a day wherever the phone is.
 *
 * Uses SK.profit.formatLek when it is there (the sentence's lek).
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const DAY = 86400000;
  /* the sold date's weight in %, the deposit date has the rest (R6) */
  const DEFAULT_WEIGHT = 50;
  const WEIGHT_STEP = 10;
  /* a small stake: under a third of the period's median cost, or under
   * 1,000 L while the period has fewer than 5 sales (R17) */
  const SMALL_SHARE = 1 / 3;
  const SMALL_FLAT = 1000;
  const SMALL_MIN_SALES = 5;

  const fin = n => typeof n === 'number' && Number.isFinite(n);

  /* a day -> its day number (UTC), or null */
  function dayNum(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) v = v.getTime();
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return null;
      const d = new Date(v);
      return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    if (!m) return null;
    return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY);
  }

  /* calendar days from one day to another, at least 1 (a same-day sale, or
   * one sold before its tickets were bought, counts 1); null without both */
  function days(from, to) {
    const a = dayNum(from), b = dayNum(to);
    if (a === null || b === null) return null;
    return Math.max(1, b - a);
  }

  /* the sold date's weight: 0-100, in steps of 10, 50 when unset */
  function weightOf(v) {
    if (v === null || v === undefined || v === '') return DEFAULT_WEIGHT;
    const n = Number(v);
    if (!Number.isFinite(n)) return DEFAULT_WEIGHT;
    return Math.min(100, Math.max(0, Math.round(n / WEIGHT_STEP) * WEIGHT_STEP));
  }

  /* A sale's two clocks.
   * x = { parts: [{ boughtOn, costL }], soldOn, depositOn, today }
   *   parts: the lots its tickets came from; their days are averaged by
   *   cost (evenly when a cost is missing)
   *   depositOn: the day its payout reached the bank; without it the cash
   *   clock runs to today and the sale is still out
   * -> { soldDays, cashDays, out, boughtOn } (days null when unknown) */
  function clocksOf(x) {
    const o = x || {};
    const parts = (o.parts || []).filter(p => p && dayNum(p.boughtOn) !== null);
    if (!parts.length) return { soldDays: null, cashDays: null, out: !o.depositOn, boughtOn: '' };
    const allCost = parts.every(p => Number(p.costL) > 0);
    const w = p => (allCost ? Number(p.costL) : 1);
    const avg = end => {
      if (dayNum(end) === null) return null;
      let num = 0, den = 0;
      for (const p of parts) { num += w(p) * days(p.boughtOn, end); den += w(p); }
      return den > 0 ? num / den : null;
    };
    const out = dayNum(o.depositOn) === null;
    const boughtOn = parts.map(p => String(p.boughtOn).slice(0, 10)).sort()[0];
    return { soldDays: avg(o.soldOn), cashDays: avg(out ? (o.today === undefined ? Date.now() : o.today) : o.depositOn), out, boughtOn };
  }

  /* the days a sale counts: the two clocks weighed (R6). With one clock
   * unknown, the other alone. */
  function weighted(soldDays, cashDays, weight) {
    const w = weightOf(weight) / 100;
    const s = fin(soldDays) ? soldDays : null, c = fin(cashDays) ? cashDays : null;
    if (s === null && c === null) return null;
    if (s === null) return c;
    if (c === null) return s;
    return w * s + (1 - w) * c;
  }

  /* One sale's (or lot's) measures.
   * x = { costL, payoutL, soldDays, cashDays } -> x with
   *   { profitL, ret, days, perDay, per30, profitPerDay }, or null when it
   *   has no cost, no payout or no days */
  function itemOf(x, weight) {
    const o = x || {};
    const costL = Number(o.costL), payoutL = Number(o.payoutL);
    if (!(costL > 0) || !Number.isFinite(payoutL)) return null;
    const d = weighted(o.soldDays, o.cashDays, weight);
    if (!(d > 0)) return null;
    const profitL = payoutL - costL;
    const ret = profitL / costL;
    const perDay = ret / d;
    return Object.assign({}, o, { costL, payoutL, profitL, ret, days: d, perDay, per30: perDay * 30, profitPerDay: profitL / d });
  }

  /* Money-weighted totals, so a cheap ticket cannot swing a group (§3.4):
   * return = Σ profit ÷ Σ cost; return per day = Σ profit ÷ Σ (cost × days);
   * days = Σ (cost × days) ÷ Σ cost. Sold and cash days alike.
   * -> { n, costL, payoutL, profitL, ret, days, soldDays, cashDays, perDay,
   *      per30, profitPerDay, out (how many are still out) } */
  function totalOf(items) {
    const t = { n: 0, costL: 0, payoutL: 0, profitL: 0, ret: null, days: null, soldDays: null, cashDays: null, perDay: null, per30: null, profitPerDay: null, out: 0 };
    let capDays = 0, sCap = 0, sCost = 0, cCap = 0, cCost = 0;
    for (const x of items || []) {
      if (!x || !(x.costL > 0) || !fin(x.days)) continue;
      t.n++;
      t.costL += x.costL; t.payoutL += x.payoutL; t.profitL += x.profitL;
      capDays += x.costL * x.days;
      if (fin(x.soldDays)) { sCap += x.costL * x.soldDays; sCost += x.costL; }
      if (fin(x.cashDays)) { cCap += x.costL * x.cashDays; cCost += x.costL; }
      if (x.out) t.out++;
    }
    if (!(t.costL > 0)) return t;
    t.ret = t.profitL / t.costL;
    t.days = capDays / t.costL;
    t.soldDays = sCost > 0 ? sCap / sCost : null;
    t.cashDays = cCost > 0 ? cCap / cCost : null;
    t.perDay = t.profitL / capDays;
    t.per30 = t.perDay * 30;
    t.profitPerDay = t.profitL / t.days;
    return t;
  }

  /* the cost under which a row is a small stake (R17): a third of the
   * median cost of the rows, or a flat 1,000 L with fewer than 5 */
  function smallBar(items) {
    const costs = (items || []).map(x => Number(x && x.costL)).filter(c => c > 0).sort((a, b) => a - b);
    if (costs.length < SMALL_MIN_SALES) return SMALL_FLAT;
    const mid = costs.length >> 1;
    const median = costs.length % 2 ? costs[mid] : (costs[mid - 1] + costs[mid]) / 2;
    return median * SMALL_SHARE;
  }
  const isSmall = (x, bar) => !!x && Number(x.costL) < bar;

  /* best first by return per day (then profit), or by profit (then return
   * per day); a row with no number last */
  function sorter(by) {
    const key = by === 'profit' ? 'profitL' : 'perDay';
    const other = by === 'profit' ? 'perDay' : 'profitL';
    const v = (x, k) => (fin(x[k]) ? x[k] : -Infinity);
    return (a, b) => v(b, key) - v(a, key) || v(b, other) - v(a, other);
  }

  /* -> { ranked, small }: the rows that rank, best first, and the small
   * stakes apart, in the same order (they are listed after, unranked) */
  function ranked(items, by, bar) {
    const b = fin(bar) ? bar : smallBar(items);
    const list = (items || []).filter(Boolean).slice().sort(sorter(by));
    return { ranked: list.filter(x => !isSmall(x, b)), small: list.filter(x => isSmall(x, b)) };
  }

  /* Most efficient: the best return per day; Most profit: the most profit.
   * Only rows that made money and are no small stake (R16, R17); one row
   * can take both. -> { efficient, profit } (rows, or null) */
  function badges(items, bar) {
    const b = fin(bar) ? bar : smallBar(items);
    const can = (items || []).filter(x => x && !isSmall(x, b) && x.profitL > 0 && fin(x.perDay));
    const top = (k) => can.reduce((best, x) => (!best || x[k] > best[k] ? x : best), null);
    return { efficient: top('perDay'), profit: top('profitL') };
  }

  /* x's return per day against the period's (R20): 3.1 = three times
   * your average; null when the average made nothing to compare with */
  function vsAverage(x, total) {
    if (!x || !total || !fin(x.perDay) || !(total.perDay > 0)) return null;
    return x.perDay / total.perDay;
  }

  /* ---- words ---- */

  const lekText = n => (SK.profit && SK.profit.formatLek ? SK.profit.formatLek(n) : `${Math.round(n)} L`);

  /* a fraction as a percentage: 2 -> "200%", 0.16 -> "16.0%", 0.004 -> "0.4%" */
  function pctText(x, signed) {
    if (!fin(x)) return '—';
    const p = x * 100;
    const a = Math.abs(p);
    const sign = p < 0 && a >= 0.05 ? '−' : signed && a >= 0.05 ? '+' : '';
    if (a >= 100) return `${sign}${Math.round(a).toLocaleString('en-US')}%`;
    if (a >= 0.05) return `${sign}${a.toFixed(1)}%`;
    return '0%';
  }
  const perDayText = x => (fin(x) ? `${pctText(x)}/day` : '—');
  /* 1 -> "1 day", 12.5 -> "12.5 days", 13 -> "13 days" */
  function daysText(d) {
    if (!fin(d)) return '—';
    const r = Math.round(d * 10) / 10;
    const t = Number.isInteger(r) ? String(r) : r.toFixed(1);
    return `${t} day${r === 1 ? '' : 's'}`;
  }
  /* 3.47 -> "×3.5", 12 -> "×12" */
  function timesText(x) {
    if (!fin(x)) return '—';
    return x >= 10 ? `×${Math.round(x)}` : `×${(Math.round(x * 10) / 10).toFixed(1)}`;
  }

  /* Rows side by side (R18): which one is best on each measure, and the
   * sentence. items carry .label (what the sentence calls them).
   * -> { best: { perDay, profitL, ret, days, soldDays, cashDays } (indexes),
   *      text } */
  function compare(items) {
    const list = (items || []).filter(Boolean);
    const pick = (k, low) => {
      let at = -1;
      list.forEach((x, i) => {
        if (!fin(x[k])) return;
        if (at < 0 || (low ? x[k] < list[at][k] : x[k] > list[at][k])) at = i;
      });
      return at;
    };
    const best = { perDay: pick('perDay'), profitL: pick('profitL'), ret: pick('ret'), days: pick('days', true), soldDays: pick('soldDays', true), cashDays: pick('cashDays', true) };
    if (list.length < 2 || best.perDay < 0) return { best, text: '' };
    const name = x => x.label || 'This one';
    const a = list[best.perDay];
    const others = list.filter((x, i) => i !== best.perDay && fin(x.perDay));
    const b = others.slice().sort((x, y) => y.perDay - x.perDay)[0];
    const parts = [];
    if (!b) return { best, text: '' };
    if (a.perDay <= 0) parts.push(`${name(a)} lost the least per lek per day.`);
    else if (b.perDay > 0) parts.push(`${name(a)} made ${timesText(a.perDay / b.perDay)} more per lek per day than ${name(b)}.`);
    else parts.push(`${name(a)} made the best use of its money; ${name(b)} made none.`);
    const p = best.profitL >= 0 ? list[best.profitL] : null;
    if (p && p !== a) {
      const next = list.filter(x => x !== p && fin(x.profitL)).sort((x, y) => y.profitL - x.profitL)[0];
      if (next && p.profitL > next.profitL) parts.push(`${name(p)} made ${lekText(p.profitL - next.profitL)} more profit.`);
    } else if (p && p === a && fin(b.profitL) && a.profitL > b.profitL) {
      parts.push(`It also made ${lekText(a.profitL - b.profitL)} more profit.`);
    }
    return { best, text: parts.join(' ') };
  }

  SK.returns = {
    DEFAULT_WEIGHT, WEIGHT_STEP, SMALL_SHARE, SMALL_FLAT, SMALL_MIN_SALES,
    dayNum, days, weightOf, clocksOf, weighted, itemOf, totalOf, smallBar, isSmall, ranked, badges, vsAverage, compare,
    pctText, perDayText, daysText, timesText
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
