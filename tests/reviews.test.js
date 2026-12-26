/* Lot review (docs/plans/lot-review.md): core/reviews.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/profit.js');
require('../core/lastsales.js');
require('../core/market.js');
require('../core/returns.js');
const SK = require('../core/reviews.js');
const R = SK.reviews;

const T = day => Date.parse(day + 'T12:00:00Z');
const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

/* a daily record with one section, shown prices, r */
function rec(day, { label = 'Section E106', min, med, offer = 10, soldT = 0, soldV = 0, added = 0, r = 0.7, currency = 'USD' } = {}) {
  const kind = 'in|' + currency;
  const k = { scans: 3, sold: { listings: 0, tickets: soldT, value: soldV, partial: 0 }, sections: {
    s1: { label, last: [3, offer, min, med], low: min, sold: [soldT ? 1 : 0, soldT, soldV], added: [0, added] },
    s2: { label: 'Section N101', last: [1, 2, 10, 12], low: 10, sold: [0, 0, 0], added: [0, 0] }
  } };
  if (r) k.r = r;
  return { day, summary: { v: 1, day, main: kind, kinds: { [kind]: k } } };
}

test('the owner\'s example: 2 tickets for 50 €, expecting 100 € — a big win at 100, small at 80, a loss under 50', () => {
  /* in lek at 100 L/€: cost 5,000 L, expected 10,000 L */
  const at = payoutL => R.outcomeOf({ costL: 5000, payoutL, expectL: 10000 });
  const big = at(10000);
  assert.equal(big.size, 'big');
  assert.equal(big.basis, 'expected');
  assert.equal(big.profitL, 5000);
  assert.equal(big.margin, 1);
  assert.equal(big.vsExpectL, 0);
  assert.equal(at(8000).size, 'small', 'a profit, under the target');
  near(at(8000).vsExpect, -0.2);
  assert.equal(at(4999).size, 'loss');
  assert.equal(at(0).size, 'loss', 'unsold: payout 0 (LR6)');
  assert.equal(at(5000).size, 'small', 'even: no loss, under the target');
});

test('with no expected payout, a fixed 25% margin decides (LR14)', () => {
  assert.deepEqual(R.sizeOf({ costL: 5000, payoutL: 6000 }), { size: 'small', basis: 'margin' });
  assert.deepEqual(R.sizeOf({ costL: 5000, payoutL: 6250 }), { size: 'big', basis: 'margin' });
  assert.deepEqual(R.sizeOf({ costL: 5000, payoutL: 4000 }), { size: 'loss', basis: 'margin' });
  assert.equal(R.outcomeOf({ costL: 5000, payoutL: 6000 }).vsExpect, null);
  assert.equal(R.outcomeOf({ costL: 0, payoutL: 6000 }), null, 'no cost, no outcome');
});

test('timelineOf: the cheapest live listing each day, until it sold out; partial with 30 changes', () => {
  const a = { currency: 'USD', history: [
    { at: T('2026-11-01'), price: 100, tickets: 2, status: 'Active' },
    { at: T('2026-11-03'), price: 90, tickets: 2, status: 'Active' },
    { at: T('2026-11-05'), price: 90, tickets: 0, status: 'Sold' }
  ] };
  const b = { currency: 'USD', history: [{ at: T('2026-11-02'), price: 95, tickets: 1, status: 'Active' }, { at: T('2026-11-04'), price: 95, tickets: 1, status: 'Inactive' }] };
  const tl = R.timelineOf([a, b], { until: '2026-11-20' });
  assert.deepEqual(tl.days, [
    { day: '2026-11-01', price: 100 }, { day: '2026-11-02', price: 95 }, { day: '2026-11-03', price: 90 }, { day: '2026-11-04', price: 90 }
  ]);
  assert.equal(tl.currency, 'USD');
  assert.equal(tl.partial, false);
  const live = R.timelineOf([{ history: [{ at: T('2026-11-01'), price: 80, tickets: 2, status: 'Active' }] }], { until: '2026-11-03' });
  assert.equal(live.days.length, 3, 'still listed: up to the last day counted');
  const many = { history: Array.from({ length: 30 }, (_, i) => ({ at: T('2026-11-01') + i * 3600000, price: 80 - i, tickets: 2, status: 'Active' })) };
  assert.equal(R.timelineOf([many], {}).partial, true);
  assert.deepEqual(R.timelineOf([], {}).days, []);
});

test('marketOf reads one section in the listing\'s currency; fillR lends the nearest day\'s r; positionOf in listing prices', () => {
  const m = R.marketOf({ section: 'E106', currency: 'USD', records: [
    rec('2026-11-01', { min: 63, med: 70, r: 0.7, soldT: 2, soldV: 140 }),
    rec('2026-11-02', { min: 56, med: 70, r: null }),
    rec('2026-11-03', { min: 63, med: 77, currency: 'EUR' })
  ] });
  assert.deepEqual(Object.keys(m).sort(), ['2026-11-01', '2026-11-02'], 'another currency never counts');
  assert.equal(m['2026-11-01'].soldT, 2);
  assert.equal(m['2026-11-02'].r, null);
  R.fillR(m, 0.6);
  assert.equal(m['2026-11-02'].r, 0.7, 'the nearest day\'s, before the fallback');
  /* shown 63 / 70 at r 0.7 = listing 90 / 100 */
  assert.equal(R.positionOf(85, m['2026-11-01']), 'under');
  assert.equal(R.positionOf(90, m['2026-11-01']), 'under', 'at the cheapest');
  assert.equal(R.positionOf(95, m['2026-11-01']), 'mid');
  assert.equal(R.positionOf(101, m['2026-11-01']), 'above');
  assert.equal(R.positionOf(101, { min: 63, med: 70, r: null }), null, 'no r: unknown, never guessed');
  const sold = R.sectionSold(m, '2026-11-01', '2026-11-02');
  assert.equal(sold.tickets, 2);
  assert.equal(sold.avg, 100, '140 shown for 2 tickets ÷ 0.7');
  const lone = R.fillR(R.marketOf({ section: 'E106', currency: 'USD', records: [rec('2026-11-02', { min: 56, med: 70, r: null })] }), 0.65);
  assert.equal(lone['2026-11-02'].r, 0.65, 'with no day of its own, the fallback (Price watch, or another section)');
});

test('marketOf makes stored scans of a day with no record into one (as the compaction will)', () => {
  const at = Date.parse('2026-11-04T10:00:00Z');
  const rows = [{ id: 'a', k: 'x', label: 'E106', price: 70, currency: 'USD', qtyMin: 1, qtyMax: 2 }, { id: 'b', k: 'x', label: 'E106', price: 84, currency: 'USD', qtyMin: 1, qtyMax: 2 }];
  const scan = { at, signedIn: true, currency: 'USD', rows };
  scan.summary = Object.assign(SK.market.scanSummary(scan, null), { r: 0.7 });
  const m = R.marketOf({ section: 'Section E106', currency: 'USD', scans: [scan] });
  assert.equal(m['2026-11-04'].min, 70);
  assert.equal(m['2026-11-04'].r, 0.7);
});

test('eventR and lastSalesK: an event\'s r from any section, k from your own sales the market saw', () => {
  assert.equal(R.eventR([rec('2026-11-01', { r: 0.7 }), rec('2026-11-02', { r: 0.72 }), rec('2026-11-03', { r: null })]), 0.71);
  assert.equal(R.eventR([]), null);
  assert.equal(R.lastSalesK([{ shown: 60.76, real: 45 }, { shown: 67.51, real: 50 }]), 1.3502, 'the research\'s Jan 4 event');
  assert.equal(R.lastSalesK([{ shown: 10, real: 100 }]), null, 'out of all reason');
});

/* a lot listed 10 days in a section whose middle is listing 100 (shown 70) */
function tenDays(price, opts = {}) {
  const market = {}, timeline = [];
  for (let i = 0; i < 10; i++) {
    const day = R.addDays('2026-11-01', i);
    market[day] = { min: 63, med: 70, offer: 10, soldT: opts.soldT || 1, soldV: opts.soldV || 70, added: 0, r: 0.7 };
    timeline.push({ day, price: typeof price === 'function' ? price(i) : price });
  }
  return { market, timeline };
}

test('analysis 1: too dear, dear and it paid, about right, maybe too cheap, no market data', () => {
  const dear = tenDays(i => (i < 8 ? 130 : 95));
  const small = R.outcomeOf({ costL: 5000, payoutL: 8000, expectL: 10000 });
  const v = R.tooDear(Object.assign({ outcome: small, unsold: 0 }, dear));
  assert.equal(v.verdict, 'too_dear');
  assert.equal(v.daysAbove, 8);
  assert.equal(v.daysKnown, 10);
  assert.equal(v.cut, true);
  assert.equal(v.sold.tickets, 10);
  near(v.sold.avg, 100);
  assert.match(R.verdictLine(v, 'USD'), /Above the section's middle price on 8 of 10 days.*10 tickets sold.*\$100.*Too dear\./);
  const big = R.outcomeOf({ costL: 5000, payoutL: 11000, expectL: 10000 });
  assert.equal(R.tooDear(Object.assign({ outcome: big, unsold: 0 }, tenDays(130))).verdict, 'dear_paid');
  assert.equal(R.tooDear(Object.assign({ outcome: big, unsold: 1 }, tenDays(130))).verdict, 'too_dear', 'tickets left unsold: it did not pay');
  assert.equal(R.tooDear(Object.assign({ outcome: small, unsold: 0 }, tenDays(98))).verdict, 'about_right');
  /* sold on day 1 at 88 (under the cheapest 90); the section then sold at 115 (shown 80.5) */
  const cheap = tenDays(88, { soldV: 80.5 });
  cheap.timeline = cheap.timeline.slice(0, 2);
  const c = R.tooDear(Object.assign({ outcome: small, unsold: 0, sales: [{ day: '2026-11-02', price: 88 }] }, cheap));
  assert.equal(c.verdict, 'too_cheap');
  near(c.later.avg, 115);
  const none = tenDays(130);
  for (const d of Object.values(none.market)) d.r = null;
  const n = R.tooDear(Object.assign({ outcome: small }, none));
  assert.equal(n.verdict, null);
  assert.match(R.verdictLine(n), /No market data/);
  assert.equal(R.tooDear({ timeline: [], market: {} }), null);
});

test('analysis 2: what selling in the first 3 days would have paid, from the scans, else last sales with k', () => {
  const m = tenDays(100).market;
  const a = R.sellAtOnce({ boughtOn: '2026-11-01', market: m, qty: 2, keep: 0.9 });
  assert.equal(a.from, 'scans');
  near(a.price, 100);
  near(a.payout, 180);
  const b = R.sellAtOnce({ boughtOn: '2026-12-01', market: m, qty: 2, k: 1.35,
    lastSales: [{ day: '2026-12-02', price: 135, tickets: 2 }, { day: '2026-12-09', price: 300, tickets: 1 }] });
  assert.equal(b.from, 'sales');
  near(b.price, 100, 0.001);
  assert.equal(R.sellAtOnce({ boughtOn: '2026-12-01', market: m, qty: 2, lastSales: [{ day: '2026-12-02', price: 135 }] }), null, 'no k: no price');
  assert.match(R.sellLine(9800, 11200, 26), /about 9,800 L; you got 11,200 L \(\+14%\) by waiting 26 days/);
  assert.match(R.sellLine(null, 11200, 26), /No sales/);
  assert.equal(R.heldGroup(3).key, 'd3');
  assert.equal(R.heldGroup(4).key, 'd14');
  assert.equal(R.heldGroup(31).key, 'd31');
  assert.equal(R.heldGroup(null), null);
});

test('analysis 2 per event: price by days before the event, and the change from the first group to the last', () => {
  const recs = [rec('2026-10-01', { soldT: 4, soldV: 280 }), rec('2026-11-25', { soldT: 2, soldV: 168 }), rec('2026-12-02', { soldT: 1, soldV: 70 })];
  const b = R.beforeBuckets(recs, '2026-12-03');
  const by = Object.fromEntries(b.buckets.map(x => [x.key, x]));
  near(by.b60.avg, 100);
  near(by.b7.avg, 120);
  near(by.b0.avg, 100);
  near(b.change, 0);
  assert.equal(R.beforeBuckets(recs, '').change, null);
});

test('analysis 5: the style of a lot, from its price against the middle until 7 days before the event (LR13)', () => {
  const ev = '2026-11-16';                // the final 7 days start 2026-11-09
  const held = tenDays(130);
  assert.deepEqual(R.styleOf(Object.assign({ eventDay: ev }, held)), { style: 'held_to_end', basis: 'market' });
  const late = tenDays(i => (i < 8 ? 130 : 95));
  assert.equal(R.styleOf(Object.assign({ eventDay: ev }, late)).style, 'held_cut_late');
  const toSell = tenDays(i => (i < 1 ? 130 : 95));
  assert.equal(R.styleOf(Object.assign({ eventDay: ev }, toSell)).style, 'to_sell');
  const along = tenDays(i => (i < 5 ? 130 : 95));
  assert.equal(R.styleOf(Object.assign({ eventDay: ev }, along)).style, 'cut_along');
  const blind = tenDays(i => (i < 8 ? 130 : 95));
  for (const d of Object.values(blind.market)) d.r = null;
  assert.deepEqual(R.styleOf(Object.assign({ eventDay: ev }, blind)), { style: 'held_cut_late', basis: 'price' });
  const fell = tenDays(i => 130 - i * 5);
  for (const d of Object.values(fell.market)) d.r = null;
  assert.equal(R.styleOf(Object.assign({ eventDay: ev }, fell)).style, 'cut_along', 'down more than 10% before the final days');
  assert.equal(R.styleOf({ eventDay: '2026-11-02', timeline: [{ day: '2026-11-01', price: 10 }], market: {} }), null, 'listed only in the final days');
  assert.match(R.styleLine({ style: 'held_to_end', basis: 'price' }), /Held high to the end \(from its price alone/);
});

test('analysis 4: bands from the quarters of your own costs, rounded to 500 L (LR11)', () => {
  assert.equal(R.bandsOf([1000, 2000, 3000, 4000]), null, 'fewer than 5 lots');
  assert.deepEqual(R.bandsOf([1000, 2000, 3000, 4000, 9000]).cuts, [3000], 'under 8 lots: two bands at the middle');
  const b = R.bandsOf([2000, 3000, 4000, 5000, 6000, 8000, 12000, 20000]);
  assert.deepEqual(b.cuts, [4000, 5500, 9000]);
  assert.equal(R.bandOf(1500, b).label, 'under 4,000 L');
  assert.equal(R.bandOf(4000, b).label, '4,000 L–5,500 L');
  assert.equal(R.bandOf(25000, b).label, '9,000 L and more');
  assert.equal(R.bandOf(25000, b).index, 3);
});

/* a finished lot for the patterns */
function lot(id, { cost = 5000, pay, expect = null, style = null, days = 10, venue = 'Arena', band = 'band0', bought = 2, sold = 2, doneOn = '2026-11-01', mkt = null } = {}) {
  return { id, outcome: R.outcomeOf({ costL: cost, payoutL: pay, expectL: expect }), style: style ? { style, basis: 'market' } : null,
    days, venue, band, bought, sold, unsold: bought - sold, doneOn, mkt };
}

test('statsOf and groupBy: a group\'s figures, market sell-through next to yours', () => {
  const s = R.statsOf([
    lot('a', { pay: 10000, expect: 10000, mkt: { sold: 5, offer: 10 } }),
    lot('b', { pay: 4000, expect: 8000, sold: 1, mkt: { sold: 1, offer: 10 } }),
    lot('c', { pay: 6500 })
  ]);
  assert.equal(s.n, 3);
  assert.equal(s.profitL, 5500);
  near(s.margin, 5500 / 15000);
  assert.deepEqual([s.loss, s.small, s.big], [1, 0, 2]);
  assert.equal(s.withExpect, 2);
  assert.equal(s.hit, 1);
  near(s.soldPct, 5 / 6);
  near(s.mktPct, 0.3);
  const g = R.groupBy([lot('a', { pay: 1 }), lot('b', { pay: 1, venue: 'Hall' }), lot('c', { pay: 1 })], l => ({ key: l.venue, label: l.venue }));
  assert.deepEqual(g.map(x => [x.key, x.stats.n]), [['Arena', 2], ['Hall', 1]]);
  assert.deepEqual(R.strip([lot('x', { pay: 100, doneOn: '2026-11-02' }), lot('y', { pay: 9000, doneOn: '2026-11-01' })]).map(x => x.mark).join(''), 'BL');
});

test('advice: only from 5 lots, by the money involved, at most 4 (LR12, LR16)', () => {
  const held = [1, 2, 3, 4, 5, 6].map(i => lot('h' + i, { pay: i < 5 ? 4000 : 11000, expect: 10000, style: 'held_to_end', venue: 'Air Albania', days: 40 }));
  const quick = [1, 2, 3, 4, 5].map(i => lot('q' + i, { pay: 9000, expect: 8000, style: 'to_sell', venue: 'Hall', days: 2, band: 'band1', sold: 2 }));
  const lots = held.concat(quick);
  const groups = f => R.groupBy(lots, f);
  const advice = R.adviceOf({
    lots,
    held: groups(l => { const g = R.heldGroup(l.days); return { key: g.key, label: g.label }; }),
    venues: groups(l => ({ key: l.venue, label: l.venue })),
    bands: groups(l => ({ key: l.band, label: l.band === 'band0' ? 'under 4,000 L' : '4,000 L and more' }))
  });
  const keys = advice.map(a => a.key);
  assert.ok(keys.includes('held-bad'), keys.join());
  assert.match(advice.find(a => a.key === 'held-bad').text, /4 of 6 lots/);
  assert.ok(keys.includes('held-days'));
  assert.match(advice.find(a => a.key === 'held-days').text, /up to 3 days earned \d+ points more margin than those sold in 31 days and more/);
  assert.ok(keys.some(k => k.startsWith('venue-')));
  assert.ok(advice.length <= R.MAX_ADVICE);
  for (let i = 1; i < advice.length; i++) assert.ok(advice[i - 1].money >= advice[i].money, 'ordered by the money involved');
  assert.deepEqual(R.adviceOf({ lots: held.slice(0, 4), held: [], venues: [], bands: [] }), [], 'too few lots: no advice');
  const missing = [1, 2, 3, 4, 5].map(i => lot('m' + i, { pay: 7000, expect: 10000 }));
  assert.match(R.adviceOf({ lots: missing }).find(a => a.key === 'target').text, /missing your expected payout, by about 30% \(the middle of 5 lots\)/);
});
