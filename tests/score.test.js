/* Run with:  node --test tests/
 *
 * The listing score (docs/plans/listing-score.md): a scanned viagogo price
 * turned back into what the seller gets, over the section's face value, on
 * the owner's curve (x2 net is 80). A wrong number here steers real buying,
 * so every point of the curve, the margin and each adjustment is pinned.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/rules.js'));
require(path.join(ROOT, 'core/registry.js'));
require(path.join(ROOT, 'core/settings.js'));
require(path.join(ROOT, 'core/profit.js'));
require(path.join(ROOT, 'core/market.js'));
require(path.join(ROOT, 'core/score.js'));
const S = SK.score;
const DEF = SK.settings.normalize({}).vgScore;
const r2 = n => Math.round(n * 100) / 100;

/* ---------------- Task 1: sell price, curve, margin, settings ---------------- */

test('sell price: the shown price plus the margin is what it is listed at, less the cut (owner, 2026-12-13)', () => {
  assert.equal(S.listedPrice(80, 0.25), 100, 'shown $80 at 25%: listed $100');
  assert.equal(r2(S.listedPrice(80, 0.20)), 96, 'shown $80 at 20%: listed $96 (× (1 + margin), never ÷ (1 − margin))');
  assert.equal(S.sellPrice(80, 0.25, 0.10), 90);
  assert.equal(r2(S.sellPrice(80, 0.20, 0.10)), 86.4);
});

test('curve: every point, between them, 100+', () => {
  for (const [m, s] of S.CURVE) assert.equal(S.baseScore(m).score, s);
  assert.equal(S.baseScore(1.25).score, 52.5);
  assert.equal(S.baseScore(2.5).score, 85);
  assert.deepEqual(S.baseScore(4), { score: 100, plus: false });
  assert.deepEqual(S.baseScore(5.2), { score: 100, plus: true });
  assert.equal(S.baseScore(NaN), null);
});

test('bands', () => {
  assert.equal(S.band(39.9), 'bad');
  assert.equal(S.band(40), 'ok');
  assert.equal(S.band(79.9), 'ok');
  assert.equal(S.band(80), 'good');
});

test('convert: same currency as is, through lek otherwise, no rate is null', () => {
  assert.equal(S.convert(10, 'USD', 'USD', {}), 10);
  assert.equal(S.convert(10000, 'ALL', 'USD', { USD: 100 }), 100);
  assert.equal(S.convert(10, 'EUR', 'USD', { USD: 100, EUR: 110 }), 11);
  assert.equal(S.convert(10, 'RSD', 'USD', { USD: 100 }), null);
  assert.equal(S.convert(NaN, 'USD', 'USD', {}), null);
});

test('margin: median of your own listings found in the scan', () => {
  const rows = [{ id: 'a', price: 80, currency: 'USD', mine: true }, { id: 'b', price: 74, currency: 'USD', mine: true }, { id: 'c', price: 90, currency: 'USD', mine: true }, { id: 'x', price: 50, currency: 'USD', mine: true }];
  const teamListings = ['a', 'b', 'c'].map(listingId => ({ listingId, price: 100, currency: 'USD' }));
  assert.deepEqual(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF }), { pct: 0.25, from: 'measured', n: 3, at: null }, 'listed 100 shown at 80, 74 and 90: 25%, 35%, 11%');
});

test('margin: a match outside 0–100% is skipped', () => {
  const m = S.marginOf({ rows: [{ id: 'a', price: 40, currency: 'USD', mine: true }, { id: 'b', price: 120, currency: 'USD', mine: true }], teamListings: [{ listingId: 'a', price: 100, currency: 'USD' }, { listingId: 'b', price: 100, currency: 'USD' }], rates: {}, kind: 'in|USD', snapshots: [], settings: DEF });
  assert.equal(m.from, 'default');
  assert.equal(m.pct, 0.25);
});

test('margin: other currency converted, no rate skipped', () => {
  const rows = [{ id: 'a', price: 80, currency: 'USD', mine: true }];
  const teamListings = [{ listingId: 'a', price: 10000, currency: 'ALL' }];
  assert.equal(S.marginOf({ rows, teamListings, rates: { USD: 100 }, kind: 'in|USD', snapshots: [], settings: DEF }).pct, 0.25);
  assert.equal(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF }).from, 'default');
});

test('margin: newest snapshot of the same kind, else the default', () => {
  const snapshots = [
    { at: 1, v: 2, kind: 'in|USD', margin: { pct: 0.22, from: 'measured' } },
    { at: 2, v: 2, kind: 'in|USD', margin: { pct: 0.18, from: 'measured' } },
    { at: 4, v: 2, kind: 'in|USD', margin: { pct: 0.15, from: 'default' } },
    { at: 3, v: 2, kind: 'out|USD', margin: { pct: 0.3, from: 'measured' } }
  ];
  assert.deepEqual(S.marginOf({ rows: [], teamListings: [], rates: {}, kind: 'in|USD', snapshots, settings: DEF }), { pct: 0.18, from: 'snapshot', n: 0, at: 2 });
  assert.deepEqual(S.marginOf({ rows: [], teamListings: [], rates: {}, kind: 'in|EUR', snapshots, settings: DEF }), { pct: 0.25, from: 'default', n: 0, at: null });
  /* a scan stored before the formula changed (v1) measured 20% as 1 − shown ÷ listed: the same listing is 25% now */
  const old = [{ at: 6, kind: 'in|USD', margin: { pct: 0.2, from: 'measured' } }];
  assert.deepEqual(S.marginOf({ rows: [], teamListings: [], rates: {}, kind: 'in|USD', snapshots: old, settings: DEF }), { pct: 0.25, from: 'snapshot', n: 0, at: 6 });
});

test('margin: viagogo shows prices relative to you, so only your own listings count; a teammate\'s never does', () => {
  /* the owner's case: yours $90 shown as $72 (72 × 1.25: 25%), a teammate's $80 shown as $74 (8%) */
  const rows = [{ id: 'mine', price: 72, currency: 'USD', mine: true }, { id: 'sead', price: 74, currency: 'USD', mine: false }];
  const teamListings = [{ listingId: 'mine', price: 90, currency: 'USD' }, { listingId: 'sead', price: 80, currency: 'USD' }];
  assert.deepEqual(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF }), { pct: 0.25, from: 'measured', n: 1, at: null });
  const theirs = S.marginOf({ rows: [rows[1]], teamListings, rates: {}, kind: 'in|USD', snapshots: [{ at: 5, v: 2, kind: 'in|USD', margin: { pct: 0.21, from: 'measured' } }], settings: DEF });
  assert.deepEqual(theirs, { pct: 0.21, from: 'snapshot', n: 0, at: 5 }, 'none of yours: the last one measured on the event');
});

test('margin: the team default follows the setting', () => {
  const settings = SK.settings.normalize({ vgScore: { margin: 0.3, f: 2 } }).vgScore;
  assert.equal(S.marginOf({ rows: [], teamListings: [], rates: {}, kind: 'in|USD', snapshots: [], settings }).pct, 0.3);
});

test('margin: one set on this PC beats the measured one, which still comes back beside it', () => {
  const rows = [{ id: 'mine', price: 72, currency: 'USD', mine: true }];
  const teamListings = [{ listingId: 'mine', price: 90, currency: 'USD' }];
  assert.deepEqual(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF, override: 0.22 }),
    { pct: 0.22, from: 'set', n: 1, at: null, measured: 0.25 });
  assert.deepEqual(S.marginOf({ rows: [], teamListings: [], rates: {}, kind: 'in|USD', snapshots: [], settings: DEF, override: 0.22 }),
    { pct: 0.22, from: 'set', n: 0, at: null, measured: null }, 'none of yours in the scan: nothing measured');
  assert.equal(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF, override: null }).from, 'measured', 'cleared: measured again');
  assert.equal(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF, override: -1 }).from, 'measured', 'not a margin: ignored');
});

test('team settings: vgScore defaults, clamps, a team key', () => {
  assert.deepEqual(SK.settings.normalize({}).vgScore, { margin: 0.25, cut: 0.10, adjProfit: 8, adjDemand: 8, adjCompetition: 6, f: 2 }, 'the default margin is 25%, as × (1 + margin) (owner, 2026-12-13)');
  assert.equal(SK.settings.normalize({ vgScore: { margin: 1.5, f: 2 } }).vgScore.margin, 1);
  /* saved before the formula changed (no f): the same margin as × (1 + margin) */
  assert.equal(SK.settings.normalize({ vgScore: { margin: 0.2 } }).vgScore.margin, 0.25, '20% as ÷ (1 − margin) is 25% now');
  assert.equal(SK.settings.normalize({ vgScore: { margin: 0.15 } }).vgScore.margin, 0.1765);
  assert.equal(SK.settings.normalize({ vgScore: { margin: 0.25, f: 2 } }).vgScore.margin, 0.25, 'saved with the new formula: as is');
  assert.equal(SK.settings.normalize({ vgScore: { cut: 0.12 } }).vgScore.margin, 0.25, 'no margin saved: the default');
  assert.equal(SK.settings.normalize({ vgScore: { cut: -1 } }).vgScore.cut, 0);
  assert.equal(SK.settings.normalize({ vgScore: { adjProfit: 50 } }).vgScore.adjProfit, 20);
  assert.equal(SK.settings.normalize({ vgScore: { adjDemand: 'x' } }).vgScore.adjDemand, 8);
  assert.ok(SK.settings.TEAM_KEYS.includes('vgScore'));
  assert.equal(SK.settings.scopeOf('vgScore'), 'team');
});

/* ---------------- Task 2: sections, listings, event, snapshot, paste ---------------- */

const NOW = Date.UTC(2026, 11, 6, 12);
const DAY = 24 * 3600e3;
let seq = 0;
/* one scanned listing; the section's key is its label here */
const row = (label, price, qty, extra) => Object.assign({ id: 'r' + (++seq), k: label, label, price, currency: 'USD', qtyMin: qty, qtyMax: qty, sold: false, mine: false }, extra || {});
const storeOf = rows => SK.market.storeOf({ eventId: '1', at: NOW, complete: true, rows });
const ZERO = { margin: 0.15, cut: 0.10, adjProfit: 0, adjDemand: 0, adjCompetition: 0 };
/* margin 25% and cut 10%: a scanned 80 is listed at 100 and sells for 90 */
const ctx = (faces, extra) => Object.assign({
  faceOf: s => faces[s.label] || null,
  rates: { USD: 100, EUR: 110 },
  margin: { pct: 0.25, from: 'measured', n: 3, at: null },
  settings: DEF, demand: {}, scanCurrency: 'USD'
}, extra || {});
const usd = amount => ({ amount, currency: 'USD', split: false });

/* E106: tickets at 60, 80 (×3), 100 -> by ticket the 25th percentile is 80 */
const e106 = () => [row('E106', 60, 1, { id: 'l60' }), row('E106', 80, 3, { id: 'l80' }), row('E106', 100, 1, { id: 'l100' })];

test('section: 25th percentile of tickets, x2 net is 80 before adjustments', () => {
  const e = S.event(storeOf(e106()), ctx({ E106: usd(45) }));
  const s = e.sections.E106;
  assert.equal(s.p25, 80);
  assert.equal(s.mult, 2);
  assert.equal(s.base, 80);
  assert.equal(s.face, 45);
  assert.equal(s.faceCur, 'USD');
  assert.equal(s.tickets, 5);
  assert.equal(s.listings, 3);
});

test('adjustments: each at its points and caps', () => {
  const store = storeOf([
    row('A', 80, 4),                                   // sell 90, face 90: profit $0; 4 tickets, no war
    row('B', 160, 1), row('B', 160, 1),                // sell 180, face 80: profit $100
    row('C', 80, 1),                                   // sell 90, face 65: profit $25
    row('D', 65, 50), row('D', 100, 100),              // 150 tickets, war (100 − 65) / 100 = 35%
    row('E', 80, 11), row('E', 100, 29)                // 40 tickets, war (100 − 80) / 100 = 20%
  ]);
  const faces = { A: usd(90), B: usd(80), C: usd(65), D: usd(50), E: usd(50) };
  const demand = { A: { sold: 0, days: 3 }, B: { sold: 0, days: 1 }, C: { sold: 1, days: 3 }, E: { sold: 10, days: 7 } };
  const e = S.event(store, ctx(faces, { demand }));
  const adj = k => e.sections[k].adj;
  assert.equal(adj('A').profit, -8);
  assert.equal(adj('B').profit, 8);
  assert.equal(adj('C').profit, 0);
  assert.equal(adj('A').demand, -8, '0% sell-through over 3 days');
  assert.equal(adj('B').demand, 0, 'under 2 days and nothing sold is unknown, not bad');
  assert.equal(adj('C').demand, 8, '1 sold of 2 is 50%');
  assert.equal(adj('E').demand, 4, '10 sold of 50 is 20%');
  assert.equal(adj('D').demand, 0, 'no stored scans');
  assert.equal(adj('A').competition, 6, 'few tickets, no war');
  assert.equal(adj('D').competition, -6, 'many tickets, a price war');
  assert.equal(adj('E').competition, 0);
  /* the caps come from the team settings */
  const half = S.event(store, ctx(faces, { demand, settings: Object.assign({}, DEF, { adjProfit: 4, adjDemand: 2, adjCompetition: 3 }) }));
  assert.deepEqual(half.sections.A.adj, { profit: -4, demand: -2, competition: 3 });
  /* the score is the base plus the adjustments: A is x1 (40) − 8 − 8 + 6 */
  assert.equal(e.sections.A.score, 30);
});

test('a score is clamped to 0–100 and 100+ survives only at 100', () => {
  const store = storeOf([row('X', 80, 1), row('Y', 80, 1)]);
  /* X: sell 90 over face 15 is x6 (100+), profit $75 -> +5.33, few tickets +6: stays 100+ */
  /* Y: sell 90 over face 200 is x0.45 (18), profit −$110 -> −8, demand 0 of 1 over 3 days −8, +6 */
  const e = S.event(store, ctx({ X: usd(15), Y: usd(200) }, { demand: { Y: { sold: 0, days: 3 } } }));
  assert.equal(e.sections.X.score, 100);
  assert.equal(e.sections.X.plus, true);
  assert.equal(e.sections.Y.score, 8);
  /* a 100+ pulled below 100 by an adjustment is no longer 100+ */
  const pulled = S.event(storeOf([row('X', 80, 1)]), ctx({ X: usd(15) }, { demand: { X: { sold: 0, days: 3 } }, settings: Object.assign({}, DEF, { adjCompetition: 0, adjProfit: 0 }) }));
  assert.equal(pulled.sections.X.score, 92);
  assert.equal(pulled.sections.X.plus, false);
});

test('low data under 3 listings: score stands, marked', () => {
  const e = S.event(storeOf([row('N105', 80, 1), row('N105', 90, 1), ...e106()]), ctx({ N105: usd(45), E106: usd(45) }));
  assert.equal(e.sections.N105.lowData, true);
  assert.equal(typeof e.sections.N105.score, 'number');
  assert.equal(e.sections.E106.lowData, false);
});

test('split section scored on the price faceOf gives (the dearest)', () => {
  const e = S.event(storeOf(e106()), ctx({ E106: { amount: 60, currency: 'USD', split: true } }));
  assert.equal(e.sections.E106.mult, 1.5);
  assert.equal(e.sections.E106.base, 65);
  assert.equal(e.sections.E106.split, true);
});

test('face in another currency is converted at the day rate', () => {
  /* the scan is in EUR; face 4950 ALL is 45 EUR at 110 lek a euro */
  const rows = e106().map(r => Object.assign(r, { currency: 'EUR' }));
  const e = S.event(storeOf(rows), ctx({ E106: { amount: 4950, currency: 'ALL' } }, { scanCurrency: 'EUR' }));
  assert.equal(e.sections.E106.mult, 2);
  assert.equal(e.sections.E106.face, 4950);
  assert.equal(e.sections.E106.faceCur, 'ALL');
});

test('no rate: section unscored, event still scores', () => {
  const store = storeOf([row('R', 80, 1), ...e106()]);
  const e = S.event(store, ctx({ R: { amount: 5000, currency: 'RSD' }, E106: usd(45) }, { rates: { USD: 100 } }));
  assert.equal(e.sections.R.noRate, true);
  assert.equal(e.sections.R.score, null);
  assert.equal(e.state, 'scored');
  assert.equal(e.score, e.sections.E106.score);
  assert.equal(e.priced, 2);
  assert.equal(e.of, 2);
  assert.deepEqual(e.best, ['E106']);
});

test('sold rows never count; all sold is review', () => {
  const store = storeOf([row('E106', 10, 4, { sold: true }), row('E106', 0, 2), row('E106', 80, 1)]);
  const e = S.event(store, ctx({ E106: usd(45) }));
  assert.equal(e.sections.E106.p25, 80);
  assert.equal(e.sections.E106.tickets, 1);
  assert.equal(e.sections.E106.listings, 1);
  const allSold = storeOf([row('E106', 80, 1, { sold: true }), row('N1', 70, 2, { sold: true })]);
  const r = S.event(allSold, ctx({ E106: usd(45) }));
  assert.equal(r.state, 'review');
  assert.equal(r.score, null);
  assert.equal(r.of, 0);
  assert.equal(S.event(storeOf([]), ctx({})).state, 'review');
});

test('event: ticket-weighted average, best 3, priced of', () => {
  /* caps at 0: A x3 = 90 with 10 tickets; B 112 sells 126 over 90 = x1.4 = 60 with 30; C unpriced */
  const store = storeOf([row('A', 80, 10), row('B', 112, 30), row('C', 50, 5)]);
  const e = S.event(store, ctx({ A: usd(30), B: usd(90) }, { settings: ZERO }));
  assert.equal(e.sections.A.score, 90);
  assert.equal(e.sections.B.score, 60);
  assert.equal(e.score, 67.5);
  assert.equal(e.plus, false);
  assert.deepEqual(e.best, ['A', 'B']);
  assert.equal(e.priced, 2);
  assert.equal(e.of, 3);
  assert.equal(e.state, 'scored');
  assert.equal(e.sections.C.score, null);
  assert.equal(e.sections.C.face, null);
});

test('best: the 3 highest, ties by more tickets', () => {
  const store = storeOf([row('T1', 80, 2), row('T2', 80, 5), row('T3', 80, 1), row('T4', 80, 1)]);
  const e = S.event(store, ctx({ T1: usd(45), T2: usd(45), T3: usd(30), T4: usd(90) }, { settings: ZERO }));
  assert.deepEqual(e.best, ['T3', 'T2', 'T1']);
});

test('unpriced when no section has a face value', () => {
  const e = S.event(storeOf(e106()), ctx({}));
  assert.equal(e.state, 'unpriced');
  assert.equal(e.score, null);
  assert.equal(e.priced, 0);
  assert.equal(e.of, 1);
});

test('the margin the event was scored with comes back with it', () => {
  const e = S.event(storeOf(e106()), ctx({ E106: usd(45) }));
  assert.deepEqual(e.margin, { pct: 0.25, from: 'measured', n: 3, at: null });
});

test('a listing: own multiplier and profit, section demand and competition', () => {
  /* section: 5 tickets, no war -> competition +6, no stored scans -> demand 0 */
  const e = S.event(storeOf(e106()), ctx({ E106: usd(45) }));
  /* 60 sells for 67.5: x1.5 = 65; profit $22.50 -> −0.8 */
  assert.equal(e.listings.l60.mult, 1.5);
  assert.equal(e.listings.l60.score, 70.2);
  /* 100 sells for 112.5: x2.5 = 85; profit $67.50 -> +4.53 */
  assert.equal(e.listings.l100.mult, 2.5);
  assert.equal(e.listings.l100.score, 95.53);
  assert.equal(e.listings.l100.plus, false);
  /* the section: x2 = 80, profit $45 -> +2.13, +6 */
  assert.equal(e.sections.E106.score, 88.13);
  /* no face value: no listing score */
  assert.equal(S.event(storeOf(e106()), ctx({})).listings.l60, undefined);
});

test('demand from stored summaries: 7 days only, gone + fewer', () => {
  const sum = (at, secs) => ({ at, kind: 'in|USD', delta: secs ? { sections: secs } : null });
  const summaries = [
    sum(NOW - 8 * DAY, { E106: { gone: [1, 4, 400], less: [0, 0, 0], added: [0, 0] } }),
    sum(NOW - 5 * DAY, { E106: { gone: [1, 2, 160], less: [1, 1, 80], added: [0, 0] }, N105: { gone: [2, 6, 1], less: [0, 0, 0], added: [0, 0] } }),
    sum(NOW - 2 * DAY, null),
    sum(NOW - 1 * DAY, { E106: { gone: [0, 0, 0], less: [1, 3, 240], added: [0, 0] } })
  ];
  assert.deepEqual(S.demandOf(summaries, 'E106', NOW), { sold: 6, days: 4 });
  assert.deepEqual(S.demandOf(summaries, 'X', NOW), { sold: 0, days: 4 });
  assert.deepEqual(S.demandOf([], 'E106', NOW), { sold: 0, days: 0 });
  /* only the scans of the kind asked for */
  assert.deepEqual(S.demandOf(summaries, 'E106', NOW, 'out|USD'), { sold: 0, days: 0 });
});

test('demand from last sales: this section, the last 7 days', () => {
  const sales = [
    { section: 'E106', tickets: 2, firstSeen: NOW - 1 * DAY },
    { section: 'e 106', tickets: 1, firstSeen: NOW - 2 * DAY },
    { section: 'N105', tickets: 4, firstSeen: NOW - 3 * DAY },
    { section: 'E106', tickets: 5, firstSeen: NOW - 9 * DAY }
  ];
  assert.deepEqual(S.demandFromLastSales(sales, 'E106', NOW), { sold: 3, days: 3 });
  assert.deepEqual(S.demandFromLastSales([], 'E106', NOW), { sold: 0, days: 0 });
});

test('snapshot keeps only what the app needs', () => {
  const e = S.event(storeOf([...e106(), row('C', 50, 5)]), ctx({ E106: usd(45) }));
  const snap = S.snapshotOf(e);
  assert.deepEqual(Object.keys(snap).sort(), ['margin', 'of', 'plus', 'priced', 'score', 'sections', 'state', 'v']);
  assert.deepEqual(snap.sections, { E106: { score: 88.13, mult: 2, face: 45, faceCur: 'USD' } });
  assert.equal(snap.score, 88.13);
  assert.equal(snap.state, 'scored');
  assert.deepEqual(snap.margin, { pct: 0.25, from: 'measured', n: 3, at: null });
  assert.equal(snap.v, 2, 'stored with the × (1 + margin) formula');
  assert.equal(S.snapshotOf(S.event(storeOf([]), ctx({}))).state, 'review');
});

test('parsePriceList', () => {
  const r = S.parsePriceList('A 30, b 45\nVIP: 1.500,50; ZZZ 9, A 35', ['A', 'B', 'VIP']);
  assert.deepEqual(r.prices, [{ label: 'A', amount: 35 }, { label: 'B', amount: 45 }, { label: 'VIP', amount: 1500.5 }]);
  assert.deepEqual(r.unknown, ['ZZZ']);
});

test('parsePriceList: names with digits, thousands both ways, decimals', () => {
  const r = S.parsePriceList('E106 45\nN105 = 1,500.50\nS101: 12.5\nW1 1.500\nW2 45,5\nnonsense', ['E106', 'N105', 'S101', 'W1', 'W2']);
  assert.deepEqual(r.prices, [
    { label: 'E106', amount: 45 }, { label: 'N105', amount: 1500.5 }, { label: 'S101', amount: 12.5 },
    { label: 'W1', amount: 1500 }, { label: 'W2', amount: 45.5 }
  ]);
  assert.deepEqual(r.unknown, ['nonsense']);
  assert.deepEqual(S.parsePriceList('', ['A']), { prices: [], unknown: [] });
});

/* ---------------- shared words: the drawer and the app say the same ---------------- */

test('a score in words: whole numbers, or 100+', () => {
  assert.equal(S.text(67.5, false), '68');
  assert.equal(S.text(100, true), '100+');
  assert.equal(S.text(100, false), '100');
  assert.equal(S.text(null, false), '—');
});

test('the margin line, as the owner wrote it', () => {
  assert.equal(S.marginLine({ pct: 0.25, from: 'measured', n: 3, at: null }, DEF), 'Margin 25% · from 3 of your listings · viagogo cut 10%', 'only the scanner\'s own listings measure it (15.1)');
  assert.equal(S.marginLine({ pct: 0.25, from: 'measured', n: 1, at: null }, DEF), 'Margin 25% · from 1 of your listings · viagogo cut 10%');
  assert.equal(S.marginLine({ pct: 0.22, from: 'set', n: 2, at: null, measured: 0.2441 }, DEF), 'Margin 22% · set on this PC · your 2 listings measure 24% · viagogo cut 10%');
  assert.equal(S.marginLine({ pct: 0.22, from: 'set', n: 0, at: null, measured: null }, DEF), 'Margin 22% · set on this PC · viagogo cut 10%');
  assert.deepEqual(S.marginParts({ pct: 0.22, from: 'set', n: 1, at: null, measured: 0.25 }, DEF), { pct: '22%', from: ' · set on this PC · your listing measures 25%', cut: 'viagogo cut 10%' });
  assert.equal(S.marginLine({ pct: 0.18, from: 'snapshot', n: 0, at: new Date(2026, 11, 4, 15).getTime() }, DEF), 'Margin 18% · from the 4 Dec scan · viagogo cut 10%');
  assert.equal(S.marginLine({ pct: 0.15, from: 'default', n: 0, at: null }, DEF), 'Margin 15% (default) · viagogo cut 10%');
  assert.equal(S.marginLine({ pct: 0.15, from: 'default', n: 0, at: null }, Object.assign({}, DEF, { cut: 0.12 })), 'Margin 15% (default) · viagogo cut 12%');
});

test('demand from last sales also matches the sector a sale was paired with', () => {
  const sales = [{ section: '106', code: 'E106', tickets: 2, firstSeen: NOW - 3 * DAY }];
  assert.deepEqual(S.demandFromLastSales(sales, 'E106', NOW), { sold: 2, days: 3 });
});

test('the prices panel\'s currency from the venue\'s country, EUR otherwise', () => {
  assert.equal(S.currencyOfCountry('AL'), 'ALL');
  assert.equal(S.currencyOfCountry('rs'), 'RSD');
  assert.equal(S.currencyOfCountry('GB'), 'GBP');
  assert.equal(S.currencyOfCountry('US'), 'USD');
  assert.equal(S.currencyOfCountry('XK'), 'EUR', 'Kosovo pays in euros');
  assert.equal(S.currencyOfCountry('DE'), 'EUR');
  assert.equal(S.currencyOfCountry(''), 'EUR');
  assert.equal(S.currencyOfCountry(null), 'EUR');
});

test('a price box reads an amount as the paste does', () => {
  assert.equal(S.parseAmount('30'), 30);
  assert.equal(S.parseAmount('1,500'), 1500);
  assert.equal(S.parseAmount('1.500,50'), 1500.5);
  assert.equal(S.parseAmount('12,5'), 12.5);
  assert.equal(S.parseAmount(' 45 '), 45);
  assert.equal(S.parseAmount('abc'), null);
  assert.equal(S.parseAmount(''), null);
});

test('faceOfPrice: a typed or site price is a face value, a learned one falls through to the site\'s, paid never counts', () => {
  const F = SK.score.faceOfPrice;
  assert.deepEqual(F({ amount: 3000, currency: 'ALL', source: 'list', range: null }), { amount: 3000, currency: 'ALL', split: false });
  assert.deepEqual(F({ amount: 2500, currency: 'ALL', source: 'site', range: [2000, 2500] }), { amount: 2500, currency: 'ALL', split: true }, 'a range: its dearest');
  assert.deepEqual(F({ amount: 3200, currency: 'ALL', source: 'learned', range: null, site: { amount: 2500, currency: 'ALL', source: 'site', range: null } }),
    { amount: 2500, currency: 'ALL', split: false }, 'what a lot cost is not a face value: the site\'s own price is');
  assert.equal(F({ amount: 3200, currency: 'ALL', source: 'learned', range: null, site: null }), null, 'learned and no site price: none');
  assert.equal(F({ amount: 3200, currency: 'ALL', source: 'paid', range: null }), null);
  assert.equal(F(null), null);
  assert.equal(F({ amount: 0, currency: 'ALL', source: 'list' }), null);
});

test('several prices: multipliers as a range against the cheapest and the dearest, the score on the price in use', () => {
  /* 80 sells for 90; prices 40, 60 and 90: the owner picked the middle one */
  const f = { amount: 60, currency: 'USD', split: true, picked: true, from: 'here', range: { lo: { amount: 40, currency: 'USD' }, hi: { amount: 90, currency: 'USD' } },
    prices: [{ amount: 90, currency: 'USD' }, { amount: 60, currency: 'USD' }, { amount: 40, currency: 'USD' }] };
  const e = S.event(storeOf(e106()), ctx({ E106: f }));
  const s = e.sections.E106;
  assert.equal(s.face, 60, 'the score uses the price put in');
  assert.equal(s.mult, 1.5);
  assert.equal(s.picked, true);
  assert.equal(s.from, 'here', 'where the price in use came from');
  assert.deepEqual(s.prices.map(p => p.amount), [90, 60, 40], 'every known price, for the labels');
  assert.deepEqual(s.range.map(x => Math.round(x * 1000) / 1000), [1, 2.25], 'against the dearest (90) and the cheapest (40)');
  const l = e.listings.l60;
  assert.equal(Math.round(l.mult * 1000) / 1000, Math.round((60 * 1.25 * 0.9 / 60) * 1000) / 1000);
  assert.deepEqual(l.range.map(x => Math.round(x * 1000) / 1000), [Math.round(67.5 / 90 * 1000) / 1000, Math.round(67.5 / 40 * 1000) / 1000]);
  /* one price: no range */
  const one = S.event(storeOf(e106()), ctx({ E106: usd(45) }));
  assert.equal(one.sections.E106.range, null);
  assert.equal(one.listings.l60.range, null);
  assert.equal(one.sections.E106.picked, false);
  assert.equal(one.sections.E106.from, 'auto');
  assert.deepEqual(one.sections.E106.prices.map(p => [p.amount, p.currency]), [[45, 'USD']], 'a single price is its own label');
  assert.deepEqual(S.event(storeOf(e106()), ctx({})).sections.E106.prices, [], 'no face value: no label');
});

test('knownPricesOf: every price a sector is known to have, as labels (a range\'s both ends; under a learned row, the site\'s)', () => {
  const K = S.knownPricesOf;
  assert.deepEqual(K({ amount: 3000, currency: 'ALL', source: 'list', range: null }).map(p => p.amount), [3000]);
  assert.deepEqual(K({ amount: 2500, currency: 'ALL', source: 'site', range: [2000, 2500] }).map(p => p.amount), [2500, 2000]);
  assert.deepEqual(K({ amount: 3200, currency: 'ALL', source: 'learned', site: { amount: 2500, currency: 'ALL', source: 'site', range: null } }).map(p => p.amount), [2500]);
  assert.deepEqual(K({ amount: 3200, currency: 'ALL', source: 'paid' }), []);
  assert.deepEqual(K(null), []);
});

test('sectionFace: the price put in, else the dearest; every known price a label; a range when there are several', () => {
  const known = [{ amount: 40, currency: 'USD' }, { amount: 165, currency: 'USD' }, { amount: 90, currency: 'USD' }, { amount: 90, currency: 'USD' }];
  const auto = S.sectionFace(known, null);
  assert.equal(auto.amount, 165, 'nothing put in: the dearest, as before');
  assert.equal(auto.picked, false);
  assert.equal(auto.from, 'auto');
  assert.equal(auto.split, true);
  assert.deepEqual(auto.prices.map(p => p.amount), [165, 90, 40], 'each price once, dearest first');
  assert.deepEqual([auto.range.lo.amount, auto.range.hi.amount], [40, 165]);
  const mid = S.sectionFace(known, { amount: 90, currency: 'USD', from: 'team' });
  assert.equal(mid.amount, 90, 'the middle one, put in by the owner');
  assert.equal(mid.picked, true);
  assert.equal(mid.from, 'team');
  assert.deepEqual([mid.range.lo.amount, mid.range.hi.amount], [40, 165]);
  const one = S.sectionFace([{ amount: 50, currency: 'EUR' }], null);
  assert.equal(one.split, false);
  assert.equal(one.range, null);
  const typed = S.sectionFace([], { amount: 70, currency: 'EUR', from: 'here' });
  assert.deepEqual([typed.amount, typed.currency, typed.picked, typed.from, typed.range], [70, 'EUR', true, 'here', null]);
  assert.equal(S.sectionFace([], null), null);
});

test('multWhy: how a listing\'s multiplier is made, for its tooltip (owner, 2026-12-13)', () => {
  const money = (n, c) => `${c} ${Math.round(n * 100) / 100}`;
  const lines = S.multWhy({ price: 80, currency: 'USD', margin: 0.25, cut: 0.10, face: 50, faceCur: 'USD', rates: {} }, money);
  assert.deepEqual(lines, [
    'USD 80 shown + 25% margin = USD 100 listed',
    'less viagogo\'s 10% cut = USD 90 to the seller',
    '÷ face USD 50 = x1.8'
  ]);
  const other = S.multWhy({ price: 16, currency: 'USD', margin: 0.25, cut: 0.10, face: 1045, faceCur: 'ALL', rates: { USD: 83.33 } }, money);
  assert.equal(other[2], '÷ face ALL 1045 (USD 12.54) = x1.4', 'a face in another currency, converted');
  assert.equal(S.multWhy({ price: 80, currency: 'USD', margin: 0.25, cut: 0.10, face: null, rates: {} }, money)[2], 'no face value: no multiplier');
  assert.equal(S.multWhy({ price: 80, currency: 'USD', margin: 0.25, cut: 0.10, face: 1000, faceCur: 'RSD', rates: {} }, money)[2], '÷ face RSD 1000: no rate today, no multiplier');
});
