/* Run with:  node --test tests/
 *
 * Return on capital (docs/plans/return-on-capital.md): calendar days (R7,
 * R27), the two clocks and their weights (R6), one sale's measures (R1-R3),
 * money-weighted totals (§3.4), small stakes (R17), badges (R16), the
 * benchmark (R20), the comparison (R18) and the words.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/profit.js');
const SK = require('../core/returns.js');
const R = SK.returns;

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg || ''} ${a} ≈ ${b}`);

/* the owner's example (plan §3.3) */
const A = R.itemOf({ label: 'A', costL: 1000, payoutL: 3000, soldDays: 5, cashDays: 20 }, 50);
const B = R.itemOf({ label: 'B', costL: 5000, payoutL: 8000, soldDays: 11, cashDays: 15 }, 50);

test('days: calendar days, at least 1 (R7, R27)', () => {
  assert.equal(R.days('2026-12-01', '2026-12-06'), 5);
  assert.equal(R.days('2026-12-01', '2026-12-01'), 1, 'same day counts 1');
  assert.equal(R.days('2026-12-10', '2026-12-01'), 1, 'sold before bought counts 1');
  assert.equal(R.days('2026-02-27', '2026-03-02'), 3, 'across a month end');
  assert.equal(R.days('2026-03-28', '2026-03-30'), 2, 'across the clock change');
  assert.equal(R.days('2026-12-01T23:59:00', '2026-12-02'), 1, 'only the day part counts');
  assert.equal(R.days('', '2026-12-02'), null);
  assert.equal(R.days('2026-12-01', null), null);
});

test('weightOf: 0-100 in steps of 10, 50 by default (R6)', () => {
  assert.equal(R.weightOf(undefined), 50);
  assert.equal(R.weightOf(''), 50);
  assert.equal(R.weightOf('x'), 50);
  assert.equal(R.weightOf(73), 70);
  assert.equal(R.weightOf(-5), 0);
  assert.equal(R.weightOf(140), 100);
});

test('clocksOf: sold days, cash days, still out (R5, R6)', () => {
  const c = R.clocksOf({ parts: [{ boughtOn: '2026-12-01', costL: 1000 }], soldOn: '2026-12-06', depositOn: '2026-12-21' });
  assert.deepEqual(c, { soldDays: 5, cashDays: 20, out: false, boughtOn: '2026-12-01' });
  const out = R.clocksOf({ parts: [{ boughtOn: '2026-12-01', costL: 1000 }], soldOn: '2026-12-06', today: '2026-12-11' });
  assert.equal(out.out, true, 'no deposit: still out');
  assert.equal(out.cashDays, 10, 'the cash clock runs to today');
});

test('clocksOf: several lots average by cost, evenly when a cost is missing', () => {
  const c = R.clocksOf({ parts: [{ boughtOn: '2026-12-01', costL: 3000 }, { boughtOn: '2026-12-09', costL: 1000 }], soldOn: '2026-12-11', depositOn: '2026-12-11' });
  near(c.soldDays, (3000 * 10 + 1000 * 2) / 4000, 'cost-weighted');
  assert.equal(c.boughtOn, '2026-12-01', 'the oldest lot');
  const even = R.clocksOf({ parts: [{ boughtOn: '2026-12-01' }, { boughtOn: '2026-12-09', costL: 1000 }], soldOn: '2026-12-11', depositOn: '2026-12-11' });
  near(even.soldDays, 6, 'evenly');
  assert.equal(R.clocksOf({ parts: [], soldOn: '2026-12-11' }).soldDays, null, 'no lot: no clock (R8)');
});

test('itemOf: the owner\'s example at 50/50 (plan §3.3)', () => {
  assert.equal(A.profitL, 2000);
  assert.equal(A.ret, 2);
  assert.equal(A.days, 12.5);
  near(A.perDay, 0.16);
  near(A.per30, 4.8);
  near(A.profitPerDay, 160);
  assert.equal(B.profitL, 3000);
  near(B.ret, 0.6);
  assert.equal(B.days, 13);
  near(B.perDay, 0.6 / 13);
  near(B.profitPerDay, 3000 / 13);
  assert.equal(A.label, 'A', 'keeps what it was given');
});

test('itemOf: the weights move between the two clocks (R6)', () => {
  const sold = R.itemOf({ costL: 1000, payoutL: 3000, soldDays: 5, cashDays: 20 }, 100);
  near(sold.perDay, 0.4, 'all on the sold date: the owner\'s 40% a day');
  const soldB = R.itemOf({ costL: 5000, payoutL: 8000, soldDays: 11, cashDays: 15 }, 100);
  near(soldB.perDay, 0.6 / 11, '5.5% a day');
  const cash = R.itemOf({ costL: 1000, payoutL: 3000, soldDays: 5, cashDays: 20 }, 0);
  assert.equal(cash.days, 20, 'all on the deposit date');
  assert.equal(R.itemOf({ costL: 1000, payoutL: 3000, soldDays: null, cashDays: 20 }, 100).days, 20, 'one clock: that one');
});

test('itemOf: losses, never sold, and what it cannot work out (R14, R15)', () => {
  const lost = R.itemOf({ costL: 2000, payoutL: 1500, soldDays: 4, cashDays: 4 });
  assert.equal(lost.profitL, -500);
  near(lost.perDay, -0.25 / 4);
  const never = R.itemOf({ costL: 2000, payoutL: 0, soldDays: 30, cashDays: 30 });
  assert.equal(never.ret, -1, 'never sold: −100%');
  assert.equal(R.itemOf({ costL: 0, payoutL: 100, soldDays: 1, cashDays: 1 }), null, 'no cost');
  assert.equal(R.itemOf({ costL: 100, payoutL: NaN, soldDays: 1, cashDays: 1 }), null, 'no payout');
  assert.equal(R.itemOf({ costL: 100, payoutL: 200 }), null, 'no days');
});

test('totalOf: weighted by money, not an average of percentages (§3.4)', () => {
  const tiny = R.itemOf({ costL: 10, payoutL: 100, soldDays: 1, cashDays: 1 });
  const t = R.totalOf([A, B, tiny, null]);
  assert.equal(t.n, 3);
  assert.equal(t.costL, 6010);
  assert.equal(t.profitL, 5090);
  near(t.ret, 5090 / 6010);
  near(t.days, (1000 * 12.5 + 5000 * 13 + 10) / 6010);
  near(t.perDay, 5090 / (1000 * 12.5 + 5000 * 13 + 10));
  near(t.soldDays, (1000 * 5 + 5000 * 11 + 10) / 6010);
  near(t.cashDays, (1000 * 20 + 5000 * 15 + 10) / 6010);
  assert.ok(t.perDay < 0.1, 'the 900% ticket of 10 L barely moves it');
  const empty = R.totalOf([]);
  assert.equal(empty.n, 0);
  assert.equal(empty.perDay, null);
});

test('totalOf: counts the sales still out', () => {
  const out = R.itemOf({ costL: 1000, payoutL: 1200, soldDays: 2, cashDays: 9, out: true });
  assert.equal(R.totalOf([A, out]).out, 1);
});

test('smallBar: a third of the median, or 1,000 L under 5 sales (R17)', () => {
  assert.equal(R.smallBar([A, B]), 1000);
  const five = [3000, 6000, 9000, 12000, 15000].map(c => ({ costL: c }));
  assert.equal(R.smallBar(five), 3000);
  const six = [3000, 6000, 9000, 12000, 15000, 18000].map(c => ({ costL: c }));
  near(R.smallBar(six), 10500 / 3);
  assert.equal(R.isSmall({ costL: 999 }, 1000), true);
  assert.equal(R.isSmall({ costL: 1000 }, 1000), false);
});

test('ranked: by return per day or by profit; small stakes apart (R16, R17)', () => {
  const tiny = R.itemOf({ label: 'tiny', costL: 300, payoutL: 900, soldDays: 1, cashDays: 1 });
  const r = R.ranked([B, tiny, A], 'perDay');
  assert.deepEqual(r.ranked.map(x => x.label), ['A', 'B']);
  assert.deepEqual(r.small.map(x => x.label), ['tiny']);
  assert.deepEqual(R.ranked([A, B], 'profit').ranked.map(x => x.label), ['B', 'A']);
  assert.deepEqual(R.ranked([A, B], 'perDay', 2000).small.map(x => x.label), ['A'], 'a bar given');
});

test('badges: Most efficient and Most profit, never to a small stake or a loss (R16)', () => {
  const b = R.badges([A, B]);
  assert.equal(b.efficient.label, 'A');
  assert.equal(b.profit.label, 'B');
  const tiny = R.itemOf({ label: 'tiny', costL: 300, payoutL: 900, soldDays: 1, cashDays: 1 });
  assert.equal(R.badges([A, B, tiny]).efficient.label, 'A', 'the tiny one is a small stake');
  const lost = R.itemOf({ label: 'lost', costL: 2000, payoutL: 1500, soldDays: 4, cashDays: 4 });
  assert.deepEqual(R.badges([lost]), { efficient: null, profit: null });
  const both = R.badges([A]);
  assert.equal(both.efficient, both.profit, 'one row can take both');
});

test('vsAverage: against the period\'s return per day (R20)', () => {
  const t = R.totalOf([A, B]);
  near(R.vsAverage(A, t), A.perDay / t.perDay);
  assert.ok(R.vsAverage(A, t) > 1 && R.vsAverage(B, t) < 1);
  assert.equal(R.vsAverage(A, { perDay: -0.1 }), null, 'no average to compare with');
});

test('compare: the best of each measure and the sentence (R18)', () => {
  const c = R.compare([A, B]);
  assert.deepEqual(c.best, { perDay: 0, profitL: 1, ret: 0, days: 0, soldDays: 0, cashDays: 1 });
  assert.equal(c.text, 'A made ×3.5 more per lek per day than B. B made 1,000 L more profit.');
  const big = R.itemOf({ label: 'C', costL: 1000, payoutL: 4000, soldDays: 5, cashDays: 5 });
  assert.equal(R.compare([big, A]).text, 'C made ×3.8 more per lek per day than A. It also made 1,000 L more profit.');
  const lost = R.itemOf({ label: 'L', costL: 2000, payoutL: 1500, soldDays: 4, cashDays: 4 });
  assert.equal(R.compare([A, lost]).text, 'A made the best use of its money; L made none. It also made 2,500 L more profit.');
  const lost2 = R.itemOf({ label: 'M', costL: 2000, payoutL: 1000, soldDays: 4, cashDays: 4 });
  assert.match(R.compare([lost, lost2]).text, /^L lost the least per lek per day\./);
  assert.equal(R.compare([A]).text, '', 'one row: nothing to compare');
});

test('words', () => {
  assert.equal(R.pctText(2), '200%');
  assert.equal(R.pctText(0.16), '16.0%');
  assert.equal(R.pctText(0.004), '0.4%');
  assert.equal(R.pctText(0.0001), '0%');
  assert.equal(R.pctText(-1), '−100%');
  assert.equal(R.pctText(0.6, true), '+60.0%');
  assert.equal(R.pctText(146), '14,600%');
  assert.equal(R.pctText(NaN), '—');
  assert.equal(R.perDayText(0.16), '16.0%/day');
  assert.equal(R.daysText(1), '1 day');
  assert.equal(R.daysText(12.5), '12.5 days');
  assert.equal(R.daysText(13), '13 days');
  assert.equal(R.daysText(12.54), '12.5 days');
  assert.equal(R.timesText(3.47), '×3.5');
  assert.equal(R.timesText(12.4), '×12');
});
