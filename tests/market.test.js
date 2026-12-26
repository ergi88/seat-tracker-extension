/* Run with:  node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/profit.js');
const SK = require('../core/market.js');
require('../core/viagogo.js');
const M = SK.market;
const V = SK.viagogo;

/* rows as the event page gives them (from the capture of E-161613516) */
const row = (id, sprite, section, price, mine, extra) => Object.assign({ id, sprite, zone: '26127', section, row: '', price, currency: 'USD', mine: !!mine, sold: false }, extra);
const YOURS = [row('13981313702', '1844496', 'E101', 18, true), row('14048806484', '1844491', 'N102', 20, true), row('13988951528', '1844501', 'E106', 67, true)];

test('your listings pinned into another section never count for it', () => {
  const s202 = [...YOURS, row('13981258451', '1844533', 'S202', 16), row('13989591473', '1844533', 'S202', 16)];
  const store = M.emptyStore('161613516');
  const sec = M.putSection(store, { sprite: '1844533', zone: '26130', label: 'S202' }, s202, true, 1000);
  assert.deepEqual(sec.rows.map(r => r.id), ['13981258451', '13989591473']);
  assert.equal(Object.keys(store.own).length, 3, 'but they are remembered as yours');
  const sum = M.summarize(sec);
  assert.equal(sum.listings, 2);
  assert.equal(sum.kind, 'none');
});

test('rank against every listing of the section by display price; ties share a rank', () => {
  const e101 = [row('13981313702', '1844496', 'E101', 18, true), row('a', '1844496', 'E101', 16), row('b', '1844496', 'E101', 16), row('c', '1844496', 'E101', 30, false, { qtyMax: 2 })];
  const store = M.emptyStore('1');
  const sum = M.summarize(M.putSection(store, { sprite: '1844496', label: 'E101' }, e101, true));
  assert.equal(sum.cheapest, 16);
  assert.equal(sum.mine[0].rank, 3);
  assert.equal(sum.mine[0].gap, 2);
  assert.equal(sum.kind, 'above');
  assert.equal(sum.verdict, '$2.00 above the cheapest');
});

test('verdicts: cheapest, tied cheapest, only listing, sold ones left out', () => {
  const mk = rows => M.summarize({ rows });
  /* the gap is to the nearest seller who is not you: below them it is negative */
  const under = mk([row('m', '1', 'X', 10, true), row('o', '1', 'X', 12)]);
  assert.equal(under.verdict, 'cheapest by $2.00');
  assert.equal(under.mine[0].gap, -2, 'you are $2 under the next seller');
  assert.equal(under.cheapestOther, 12);
  assert.equal(mk([row('m', '1', 'X', 10, true), row('o', '1', 'X', 10)]).verdict, 'tied cheapest');
  assert.equal(mk([row('m', '1', 'X', 10, true), row('o', '1', 'X', 10)]).mine[0].gap, 0);
  assert.equal(mk([row('m', '1', 'X', 10, true)]).mine[0].gap, null, 'nobody to measure against when you are alone');
  assert.equal(mk([row('m', '1', 'X', 10, true)]).verdict, 'only listing');
  const withSold = mk([row('m', '1', 'X', 10, true), row('s', '1', 'X', 5, false, { sold: true })]);
  assert.equal(withSold.verdict, 'only listing');
  assert.equal(withSold.sold, 1);
});

test('a section without a map id is kept by its name ("West Tribuna")', () => {
  const store = M.emptyStore('1');
  const rows = [row('w1', '', 'West Tribuna', 40), row('w2', '', 'West Tribuna', 45, true)];
  const sec = M.putSection(store, { label: 'West Tribuna' }, rows, true);
  assert.equal(sec.key, 'name:WEST TRIBUNA');
  assert.equal(sec.rows.length, 2);
});

test('re-scanning a section replaces it; views sort and filter', () => {
  const store = M.emptyStore('1');
  M.putSection(store, { sprite: '1', label: 'E105' }, [row('a', '1', 'E105', 50), row('m', '1', 'E105', 60, true)], true, 1);
  M.putSection(store, { sprite: '2', label: 'E104' }, [row('b', '2', 'E104', 30)], true, 2);
  M.putSection(store, { sprite: '1', label: 'E105' }, [row('a', '1', 'E105', 50)], true, 3);
  assert.equal(store.sections['1'].rows.length, 1);
  assert.deepEqual(M.sectionsView(store).map(s => s.label), ['E104', 'E105']);
  M.putSection(store, { sprite: '3', label: 'E106' }, [row('c', '3', 'E106', 20), row('m2', '3', 'E106', 35, true)], true, 4);
  assert.deepEqual(M.sectionsView(store, { onlyMine: true }).map(s => s.label), ['E106']);
  const t = M.totals(store);
  assert.deepEqual([t.sections, t.listings, t.withMine, t.cheapestFor, t.oldest], [3, 4, 1, 0, 2]);
});

test('price axis has round ticks around the prices', () => {
  const a = M.axis(7, 143, 6);
  assert.ok(a.min <= 7 && a.max >= 143);
  assert.ok(a.ticks.every(t => Number.isInteger(t / 25) || Number.isInteger(t / 20) || Number.isInteger(t / 50)), JSON.stringify(a));
  assert.deepEqual(M.axis(16, 16).ticks.length > 1, true);
});

test('event page URLs: event id, the selected section, selecting another', () => {
  const loc = new URL('https://www.viagogo.com/ww/Sports-Tickets/Soccer/Albania-National-Football-Team-Tickets/E-161613516?lt=41.3&lg=19.8&quantity=0&sections=1844533&ticketClasses=26130&rows=&seats=&seatTypes=&listingQty=');
  assert.equal(V.isEventPage(loc), true);
  assert.equal(V.isEventPage(new URL('https://my.viagogo.com/listings/')), false);
  assert.equal(V.eventIdOf(loc), '161613516');
  assert.deepEqual(V.selectedSectionOf(loc), { sprite: '1844533', zone: '26130' });
  assert.equal(V.selectedSectionOf(new URL('https://www.viagogo.com/x/E-1?sections=&ticketClasses=')), null);
  const next = new URL(V.sectionUrl(loc, { sprite: '1844530', zone: '26127' }));
  assert.equal(next.searchParams.get('sections'), '1844530');
  assert.equal(next.searchParams.get('ticketClasses'), '26127');
  assert.equal(next.searchParams.get('quantity'), '0', 'other filters are kept');
  assert.equal(new URL(V.sectionUrl(loc, null)).searchParams.get('sections'), '');
});

test('one pass over the whole list: rows sorted into their sections, duplicates once, re-scan replaces', () => {
  const store = M.emptyStore('161613516');
  const rows = [...YOURS, row('a', '1844496', 'E101', 16), row('13981313702', '1844496', 'E101', 18, true),
    row('b', '1844533', 'S202', 16), row('w', '', 'West Tribuna', 40)];
  const scan = M.putAll(store, rows, true, 5, { shown: 6, total: 6 });
  assert.equal(scan.listings, 6);
  assert.deepEqual(Object.keys(store.sections).sort(), ['1844491', '1844496', '1844501', '1844533', 'name:WEST TRIBUNA']);
  assert.deepEqual(store.sections['1844496'].rows.map(r => r.id), ['13981313702', 'a']);
  assert.equal(store.sections['1844496'].label, 'E101');
  assert.equal(M.summarize(store.sections['1844496']).verdict, '$2.00 above the cheapest');
  assert.equal(Object.keys(store.own).length, 3);
  M.putAll(store, [row('b', '1844533', 'S202', 17)], false, 9);
  assert.deepEqual(Object.keys(store.sections), ['1844533']);
  assert.equal(store.scan.complete, false);
  assert.equal(Object.keys(store.own).length, 0);
});

/* ---------------- one scan, compared on another page --------------- */

/* signed in: two of yours in E106, one in N102; the rest is everyone else */
const IN = [
  row('1001', '1844501', 'E106', 60, true, { row: 'ALB', qtyMin: 1, qtyMax: 6, features: ['Aisle seat'], index: 0 }),
  row('1002', '1844501', 'E106', 70, true, { row: '', qtyMin: 2, qtyMax: 4, features: [], index: 1 }),
  row('1003', '1844491', 'N102', 20, true, { row: '', qtyMin: 1, qtyMax: 8, features: [], index: 2 }),
  row('2001', '1844501', 'E106', 55, false, { qtyMin: 1, qtyMax: 2, features: [], index: 3 }),
  row('2002', '1844501', 'E106', 65, false, { qtyMin: 1, qtyMax: 3, features: [], index: 4 }),
  row('2003', '1844533', 'S202', 16, false, { qtyMin: 1, qtyMax: 2, features: [], index: 5 })
];
const scanned = () => {
  const store = M.emptyStore('161613516');
  M.putAll(store, IN, true, 1000);
  return M.compareFrom(store, { name: 'Albania vs Belarus' }, 1000);
};

test('fingerprint: what a buyer sees apart from the price, in any order and case', () => {
  const a = { section: 'E106', row: 'ALB', qtyMin: 1, qtyMax: 6, features: ['Aisle seat', 'Event Organiser'], price: 60 };
  const b = { section: 'e106 ', row: 'alb', qtyMin: 1, qtyMax: 6, features: ['event organiser', 'Aisle  seat'], price: 99 };
  assert.equal(M.fingerprintOf(a), M.fingerprintOf(b), 'price and spelling do not count');
  assert.notEqual(M.fingerprintOf(a), M.fingerprintOf(Object.assign({}, a, { qtyMax: 5 })), 'the quantity does');
});

test('compareFrom keeps only your sections, and only your listings carry an ID', () => {
  const c = scanned();
  assert.deepEqual(c.sections.map(s => s.label).sort(), ['E106', 'N102'], 'S202 has nothing of yours');
  assert.equal(c.expiresAt - c.at, M.COMPARE_TTL);
  const e106 = c.sections.find(s => s.label === 'E106');
  assert.deepEqual(e106.rows.map(r => r.id).sort(), ['', '', '1001', '1002']);
  assert.deepEqual(M.compareMine(c).map(x => x.row.id).sort(), ['1001', '1002', '1003']);
});

test('pack and unpack round trip, with clear errors', () => {
  const c = scanned();
  const text = 'some chat noise\n' + M.packCompare(c);
  assert.deepEqual(M.unpackCompare(text, 2000), c, 'found inside other text');
  assert.throws(() => M.unpackCompare('hello', 2000), /not a Seat Tracker event scan/);
  assert.throws(() => M.unpackCompare(M.packCompare(c).slice(0, 60), 2000), /cut short/);
  assert.throws(() => M.unpackCompare(M.packCompare(c), c.expiresAt + 1), /expired/);
  assert.equal(M.compareLive(c, c.expiresAt - 1), true);
  assert.equal(M.compareLive(c, c.expiresAt), false);
});

test('compareStanding: rank among every listing of the section and the gap to the cheapest other', () => {
  const c = scanned();
  assert.deepEqual(M.compareStanding(c, '1001'), { section: 'E106', rank: 2, listings: 4, gap: 5, price: 60, currency: 'USD', cheapestOther: 55, alone: false });
  assert.equal(M.compareStanding(c, '1002').rank, 4);
  const n102 = M.compareStanding(c, '1003');
  assert.equal(n102.gap, null);
  assert.equal(n102.alone, true, 'alone in its section');
  assert.equal(M.compareStanding(c, '999'), null, 'a listing that scan never saw');
});

/* signed out: no IDs, other prices; the rows are read in viagogo's own order */
const anon = (i, section, sprite, price, extra) => Object.assign({ id: 'x' + i, index: i, sprite, zone: '26127', section, row: '', price, currency: 'USD', mine: false, sold: false, anon: true, qtyMin: 1, qtyMax: 2, features: [] }, extra);
const OUT = [
  anon(0, 'E106', '1844501', 50),
  anon(1, 'E106', '1844501', 63, { row: 'ALB', qtyMin: 1, qtyMax: 6, features: ['Aisle seat'] }),   // 1001, unique and with a row
  anon(2, 'E106', '1844501', 72, { qtyMin: 2, qtyMax: 4 }),                                         // 1002 — but no row
  anon(3, 'E106', '1844501', 74, { qtyMin: 2, qtyMax: 4 }),                                         // ...and a twin
  anon(4, 'S202', '1844533', 15)
];

test('matchSignedOut: very strong is mine, the rest possible, nothing at all is hidden', () => {
  const m = M.matchSignedOut(scanned(), OUT, {}, true);
  const by = id => m.listings.find(l => l.id === id);
  assert.equal(by('1001').status, 'mine', 'row, quantity and features match only each other');
  assert.equal(by('1001').how, 'fingerprint');
  assert.equal(m.rows.x1.status, 'mine');
  assert.equal(by('1002').status, 'possible', 'no row and two lookalikes: only possibly');
  assert.deepEqual(by('1002').matches.map(r => r.id), ['x2', 'x3']);
  assert.equal(m.rows.x2.status, 'possible');
  assert.equal(by('1003').status, 'hidden', 'N102 shows nothing like it signed out');
  assert.equal(m.rows.x4, undefined, 'a section you do not list in is not looked at');
  assert.equal(M.matchSignedOut(scanned(), OUT, {}, false).listings.find(l => l.id === '1003').status, 'unseen',
    'a scan that stopped early cannot call anything hidden');
});

test('matchSignedOut: what you confirm wins, and the numbers follow', () => {
  const first = M.matchSignedOut(scanned(), OUT, {}, true);
  const yes = { [first.rows.x3.key]: 'yes' };
  const m = M.matchSignedOut(scanned(), OUT, yes, true);
  assert.equal(m.rows.x3.status, 'mine');
  assert.equal(m.rows.x3.how, 'you');
  assert.equal(m.listings.find(l => l.id === '1002').status, 'mine');
  assert.equal(m.rows.x2.status, 'other', 'its twin is someone else once you said which is yours');
  const p = M.placeOf(OUT[3], OUT, m);
  assert.deepEqual([p.position, p.of, p.rank, p.listings, p.gap, p.cheapestOther], [4, 5, 4, 4, 24, 50]);

  const no = { [first.rows.x1.key]: 'no' };
  const n = M.matchSignedOut(scanned(), OUT, no, true);
  assert.equal(n.rows.x1.status, 'other', 'a strong match you rejected is not yours');
  assert.equal(n.listings.find(l => l.id === '1001').status, 'hidden');
});

test('your own cards: "Your listing - …" and, since 2026-11, "Your tickets - …"', () => {
  const V = SK.viagogo;
  assert.equal(V.isMineLabel('Your listing - 13981313702'), true);
  assert.equal(V.isMineLabel('Your tickets - 14625523298'), true);
  assert.equal(V.isMineLabel('  your ticket - 1'), true);
  assert.equal(V.isMineLabel('Fan favourite'), false);
  assert.equal(V.isMineLabel('Only 1 left'), false);
  assert.equal(V.isMineLabel(''), false);
});

test('readRows: a signed-out row with no listing ID still counts', () => {
  if (typeof document !== 'undefined') return;
  /* the reader keys a row without data-listing-id by its place in the list */
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../core/viagogo.js'), 'utf8');
  assert.ok(/a\.ensemble_listingCard__root/.test(src), 'the card itself is a row');
  assert.ok(/`x\$\{a\.getAttribute\('data-index'\) \|\| out\.length\}`/.test(src), 'and gets a stand-in key');
});

test('instant download: the label in the details or the tags, any case; only those rows and their sections stay', () => {
  const r = (id, section, extra) => Object.assign({ id, section, price: 50, qtyMax: 2, features: [], tags: [] }, extra);
  assert.equal(M.isInstant(r('1', 'E1', { features: ['Instant Download'] })), true);
  assert.equal(M.isInstant(r('2', 'E1', { tags: ['instant download'] })), true);
  assert.equal(M.isInstant(r('3', 'E1', { features: ['Aisle seat'], tags: ['Fan favourite'] })), false);
  const store = M.emptyStore('1');
  M.putSection(store, { label: 'E1' }, [r('1', 'E1', { features: ['Instant Download'], qtyMax: 4 }), r('3', 'E1')], true, 1);
  M.putSection(store, { label: 'E2' }, [r('4', 'E2')], true, 1);
  const only = M.onlyInstant(store);
  assert.deepEqual(Object.keys(only.sections), ['name:E1'], 'a section with no instant listing drops out');
  assert.deepEqual(only.sections['name:E1'].rows.map(x => x.id), ['1']);
  const t = M.totals(only);
  assert.equal(t.listings, 1);
  assert.equal(t.tickets, 4);
  assert.equal(Object.keys(store.sections).length, 2, 'the scan itself is untouched');
  /* a row the caller keeps (yours, Bought) stays without the label */
  const kept = M.onlyInstant(store, x => x.id === '4');
  assert.deepEqual(Object.keys(kept.sections).sort(), ['name:E1', 'name:E2']);
  assert.equal(M.totals(kept).listings, 2);
});

test('quantity: a range sells every number in it, a single quantity only that one', () => {
  const r = (qtyMin, qtyMax) => ({ qtyMin, qtyMax });
  assert.equal(M.fitsQty(r(1, 10), 2), true, '1 - 10 together: 2 fits');
  assert.equal(M.fitsQty(r(1, 10), 10), true);
  assert.equal(M.fitsQty(r(1, 10), 11), false);
  assert.equal(M.fitsQty(r(4, 4), 2), false, '4 tickets: 2 does not fit');
  assert.equal(M.fitsQty(r(4, 4), 4), true, '4 tickets: 4 does');
  assert.equal(M.fitsQty(r(null, 6), 6), true, 'only a top read: that number');
  assert.equal(M.fitsQty(r(null, null), 2), false, 'quantity never read: never fits a number');
  assert.equal(M.fitsQty(r(null, null), 0), true, 'any: everything');
  assert.equal(M.fitsQty(r(1, 1), 'single'), true, 'single: exactly one ticket');
  assert.equal(M.fitsQty(r(null, 1), 'single'), true);
  assert.equal(M.fitsQty(r(1, 4), 'single'), false, 'single: not a 1 - 4 that also sells one');
  assert.equal(M.fitsQty(r(1, 10), 'single'), false);
  assert.equal(M.fitsQty(r(1, 12), 'over10'), true, '10+: more than 10');
  assert.equal(M.fitsQty(r(14, 14), 'over10'), true);
  assert.equal(M.fitsQty(r(1, 10), 'over10'), false, '10+: 10 is not more than 10');
  assert.equal(M.fitsQty(r(null, null), 'over10'), false);
  assert.equal(M.qtyWords('single'), 'are single tickets');
  assert.equal(M.qtyWords('over10'), 'sell more than 10 tickets');
  assert.equal(M.qtyWords(2), 'sell 2 tickets');
});

test('by price: every section together, cheapest first, sold and unpriced left out, filtered by quantity', () => {
  const sec = (key, label, rows) => ({ key, label, rows });
  const list = [
    sec('a', 'E101', [{ id: '1', price: 30, qtyMin: 1, qtyMax: 10 }, { id: '2', price: 12, qtyMin: 4, qtyMax: 4, sold: true }]),
    sec('b', 'N102', [{ id: '3', price: 20, qtyMin: 4, qtyMax: 4 }, { id: '4', price: 0, qtyMin: 1, qtyMax: 2 }]),
    sec('c', 'S202', [{ id: '5', price: 20, qtyMin: 2, qtyMax: 2 }])
  ];
  assert.deepEqual(M.byPrice(list, 0).map(r => r.id + r.label), ['3N102', '5S202', '1E101']);
  assert.deepEqual(M.byPrice(list, 2).map(r => r.id), ['5', '1'], '2 tickets: the pair and the 1 - 10');
  assert.deepEqual(M.byPrice(list, 4).map(r => r.id), ['3', '1'], '4 tickets: the four and the 1 - 10');
});

/* ---------------- saved scans and what changed ---------------- */

const storeOf = (rows, at, complete) => {
  const store = M.emptyStore('161613516');
  M.putAll(store, rows, complete !== false, at);
  return store;
};
const q = (min, max) => ({ qtyMin: min, qtyMax: max });

test('a saved scan keeps every listing, slimmed, and says whether it was signed in', () => {
  const snap = M.snapshotOf(storeOf([row('1', '10', 'E101', 20, false, q(1, 4)), row('2', '11', 'N102', 30, true, q(2, 2))], 1000), { name: 'Albania v Serbia' }, 2000);
  assert.equal(snap.at, 1000, 'the time of the scan, not of the save');
  assert.equal(snap.savedAt, 2000);
  assert.equal(snap.rows.length, 2);
  assert.equal(snap.signedIn, true);
  assert.deepEqual(Object.keys(snap.rows[0]).sort(), ['anon', 'currency', 'features', 'id', 'k', 'label', 'mine', 'price', 'qtyMax', 'qtyMin', 'row', 'sold'].sort());
  const out = M.snapshotOf(storeOf([row('x0', '10', 'E101', 20, false, { anon: true })], 1000), {}, 2000);
  assert.equal(out.signedIn, false, 'no row with an ID: signed out');
});

test('signed in: new, removed, price and ticket changes are found by listing ID', () => {
  const a = M.snapshotOf(storeOf([
    row('1', '10', 'E101', 20, false, q(1, 4)),
    row('2', '10', 'E101', 25, false, q(2, 2)),
    row('3', '11', 'N102', 40, false, q(4, 4)),
    row('4', '12', 'S202', 50, false, q(2, 2))
  ], 1000), {});
  const b = M.snapshotOf(storeOf([
    row('1', '10', 'E101', 18, false, q(1, 4)),   // cheaper
    row('2', '10', 'E101', 25, false, q(1, 1)),   // sold one
    row('3', '11', 'N102', 45, false, q(4, 4)),   // dearer
    row('5', '11', 'N102', 39, false, q(2, 2)),   // new
    row('6', '13', 'W104', 60, false, q(2, 2))    // new, in a section that had none
  ], 5000), {});
  const d = M.diffScans(a, b);
  assert.equal(d.comparable, true);
  assert.deepEqual(d.changes.filter(c => c.kind === 'new').map(c => c.b.id).sort(), ['5', '6']);
  assert.deepEqual(d.changes.filter(c => c.kind === 'gone').map(c => c.a.id), ['4']);
  const byId = id => d.changes.find(c => c.kind === 'changed' && c.b.id === id);
  assert.equal(byId('1').delta, -2);
  assert.equal(byId('1').qty, null);
  assert.equal(byId('2').delta, 0);
  assert.deepEqual([byId('2').qty.from.qtyMax, byId('2').qty.to.qtyMax], [2, 1]);
  assert.equal(byId('3').delta, 5);
  assert.equal(d.totals.added, 2);
  assert.equal(d.totals.addedTickets, 4);
  assert.equal(d.totals.removed, 1);
  assert.equal(d.totals.removedTickets, 2);
  assert.deepEqual([d.totals.down, d.totals.up, d.totals.qty, d.totals.qtyLess], [1, 1, 1, 1]);
  const sec = k => d.sections.find(s => s.key === k);
  assert.equal(sec('12').status, 'gone');
  assert.equal(sec('13').status, 'new');
  assert.deepEqual([sec('10').a.cheapest, sec('10').b.cheapest], [20, 18]);
  assert.deepEqual([sec('11').a.listings, sec('11').b.listings, sec('11').added, sec('11').up], [1, 2, 1, 1]);
});

test('two listings with different IDs are never paired, even when they look the same', () => {
  const a = M.snapshotOf(storeOf([row('1', '10', 'E101', 20, false, q(2, 2))], 1000), {});
  const b = M.snapshotOf(storeOf([row('2', '10', 'E101', 20, false, q(2, 2))], 5000), {});
  const d = M.diffScans(a, b);
  assert.deepEqual(d.changes.map(c => c.kind).sort(), ['gone', 'new']);
});

test('signed out: rows have no ID, so they are paired by how they look — same price first, then in price order', () => {
  const anon = (i, sprite, section, price, extra) => row('x' + i, sprite, section, price, false, Object.assign({ anon: true }, extra));
  const a = M.snapshotOf(storeOf([
    anon(0, '10', 'E101', 20, Object.assign({ row: 'B' }, q(2, 2))),
    anon(1, '10', 'E101', 30, q(4, 4)),
    anon(2, '10', 'E101', 35, q(4, 4)),
    anon(3, '11', 'N102', 50, q(2, 2))
  ], 1000), {});
  const b = M.snapshotOf(storeOf([
    anon(0, '10', 'E101', 30, q(4, 4)),                          // the same as before
    anon(1, '10', 'E101', 32, q(2, 4)),                          // 35 came down to 32 and sells 2-4 now
    anon(2, '10', 'E101', 20, Object.assign({ row: 'B' }, q(2, 2)))
  ], 5000), {});
  const d = M.diffScans(a, b);
  assert.equal(d.totals.same, 2, 'row B at 20 and the listing at 30 did not change');
  const moved = d.changes.filter(c => c.kind === 'changed');
  assert.equal(moved.length, 1);
  assert.equal(moved[0].how, 'look');
  assert.equal(moved[0].delta, -3);
  assert.deepEqual([moved[0].qty.from.qtyMin, moved[0].qty.to.qtyMin], [4, 2]);
  assert.deepEqual(d.changes.filter(c => c.kind === 'gone').map(c => c.label), ['N102']);
});

test('a signed-in scan against a signed-out one says the prices cannot be compared; a partly read scan is flagged', () => {
  const a = M.snapshotOf(storeOf([row('1', '10', 'E101', 20)], 1000), {});
  const b = M.snapshotOf(storeOf([row('x0', '10', 'E101', 23, false, { anon: true })], 5000, false), {});
  const d = M.diffScans(a, b);
  assert.equal(d.comparable, false);
  assert.deepEqual(d.warnings.sort(), ['signed', 'toPartial']);
});

test('a sold row counts as gone', () => {
  const a = M.snapshotOf(storeOf([row('1', '10', 'E101', 20, false, q(2, 2))], 1000), {});
  const b = M.snapshotOf(storeOf([row('1', '10', 'E101', 20, false, Object.assign({ sold: true }, q(2, 2)))], 5000), {});
  assert.deepEqual(M.diffScans(a, b).changes.map(c => c.kind), ['gone']);
});

test('a saved scan goes to Supabase and back unchanged, and back into a store the views take', () => {
  const st = storeOf([row('1', '10', 'E101', 20, false, { qtyMin: 1, qtyMax: 4, tags: ['Instant Download'] }), row('2', '11', 'N102', 30, true, { qtyMin: 2, qtyMax: 2 }), row('3', '11', 'N102', 25, false, { sold: true })], 1000);
  const snap = M.snapshotOf(st, { name: 'Albania v Serbia', start: 'Sat 14 Nov' }, 2000);
  const rowOut = M.scanToRow(snap, { eventKey: 'ebileta:2160', by: 'Office PC' });
  assert.equal(rowOut.vg_event_id, snap.eventId);
  assert.equal(rowOut.listings, 2, 'a sold row is not for sale');
  assert.equal(rowOut.event_key, 'ebileta:2160');
  const back = M.scanFromRow(Object.assign({ id: 7, created_at: new Date(2000).toISOString() }, JSON.parse(JSON.stringify(rowOut))));
  assert.equal(back.at, snap.at);
  assert.equal(back.id, snap.id);
  assert.deepEqual(back.rows, snap.rows);
  assert.equal(back.by, 'Office PC');
  assert.equal(M.diffScans(snap, back).changes.length, 0);

  const again = M.storeOf(back);
  const view = M.sectionsView(again, { sort: 'section' });
  assert.deepEqual(view.map(s => [s.label, s.sum.listings]), [['E101', 1], ['N102', 1]]);
  assert.equal(M.totals(again).ownListings, 1);
  assert.equal(M.byPrice(view, 'single').length, 0);
  assert.equal(M.byPrice(view, 2).length, 2, '"1-4" sells 2, and so does "2"');
  assert.equal(Object.keys(M.onlyInstant(again).sections).join(), Object.keys(again.sections).find(k => again.sections[k].label === 'E101'), 'instant download read from the tags');
});

test('what this PC kept and what Supabase has, one per scan time, every one kept', () => {
  const s = at => ({ at, id: String(at), rows: [] });
  assert.deepEqual(M.mergeSaved([s(1), s(3)], [s(3), s(2), s(4)], 0).map(x => x.at), [1, 2, 3, 4], 'no cap: every save');
  assert.deepEqual(M.mergeSaved([s(1), s(3)], [s(3), s(2), s(4)], 2).map(x => x.at), [3, 4], 'a cap still keeps the newest');
  assert.deepEqual(M.mergeSaved([s(5)], [], 0).map(x => x.at), [5]);
  /* Supabase lists them without their rows; this PC may hold some with theirs */
  const listed = { at: 9, id: '9', dbId: 'db9', rows: null };
  const here = { at: 9, id: '9', rows: [{ id: '1', price: 20 }] };
  assert.equal(M.mergeSaved([], [listed], 0).length, 1, 'a scan listed without its rows is still a scan');
  for (const both of [M.mergeSaved([listed], [here], 0), M.mergeSaved([here], [listed], 0)]) {
    assert.equal(both.length, 1);
    assert.equal(both[0].rows.length, 1, 'the same scan twice keeps the copy with its rows');
    assert.equal(both[0].dbId, 'db9', 'and the database id of the other');
  }
});

test('three or more saved scans: a timeline of every section, and each listing followed', () => {
  const a = M.snapshotOf(storeOf([
    row('1', '10', 'E101', 20, false, q(2, 2)), row('2', '10', 'E101', 25, false, q(1, 4)), row('3', '11', 'N102', 30, true, q(2, 2))
  ], 1000), {});
  const b = M.snapshotOf(storeOf([
    row('1', '10', 'E101', 18, false, q(2, 2)), row('3', '11', 'N102', 30, true, q(2, 2)), row('4', '12', 'S202', 40, false, q(1, 1))
  ], 2000), {});
  const c = M.snapshotOf(storeOf([
    row('1', '10', 'E101', 18, false, q(2, 2)), row('2', '10', 'E101', 26, false, q(1, 4)), row('3', '11', 'N102', 30, true, q(2, 2)),
    row('4', '12', 'S202', 40, false, Object.assign(q(1, 1), { sold: true }))
  ], 3000), {});
  const T = M.compareScans([c, a, b]);
  assert.deepEqual(T.scans.map(s => s.at), [1000, 2000, 3000], 'oldest first, whatever order they were picked in');
  assert.deepEqual(T.cols.map(x => x.listings), [3, 3, 3], 'the whole event, per scan (a sold one does not count)');
  const sec = k => T.sections.find(s => s.label === k);
  assert.deepEqual(sec('E101').cols.map(x => [x.listings, x.cheapest]), [[2, 20], [1, 18], [2, 18]]);
  assert.equal(sec('E101').changed, true);
  assert.equal(sec('N102').changed, false, 'nothing moved in N102');
  assert.equal(sec('S202').status, '', 'new in the middle, gone at the end: neither new nor gone from first to last');
  assert.deepEqual(sec('S202').cols.map(x => x.listings), [0, 1, 0]);
  const track = id => T.tracks.find(t => t.cells.some(r => r && r.id === id));
  assert.deepEqual(track('1').cells.map(r => r && r.price), [20, 18, 18], 'one listing, its price in every scan');
  assert.deepEqual(track('2').cells.map(r => r && r.price), [25, null, 26], 'gone, then back: still the same listing, by its ID');
  assert.equal(track('2').how, 'id');
  assert.equal(track('3').changed, false);
  assert.equal(T.tracks.length, 4);
  assert.equal(T.steps.length, 2, 'what changed between each scan and the one before');
  assert.deepEqual([T.steps[0].removed, T.steps[0].added, T.steps[0].down], [1, 1, 1]);
  assert.deepEqual(T.warnings, []);
});

test('the timeline signed out: listings followed by how they look, and the warnings', () => {
  const anon = (id, price) => row(id, '10', 'E101', price, false, Object.assign(q(2, 2), { anon: true, row: 'C' }));
  const a = M.snapshotOf(storeOf([anon('x0', 20)], 1000), {});
  const b = M.snapshotOf(storeOf([anon('x0', 22)], 2000, false), {});
  const c = M.snapshotOf(storeOf([row('1', '10', 'E101', 20, false, q(2, 2))], 3000), {});
  const T = M.compareScans([a, b, c]);
  const looked = T.tracks.find(t => t.how === 'look');
  assert.ok(looked && looked.cells[0].price === 20 && looked.cells[1].price === 22, 'paired by look between neighbours');
  assert.deepEqual(T.warnings, ['signed', 'partial'], 'signed in and out mixed; one scan stopped early');
  assert.equal(M.compareScans([a, { at: 5000, rows: null }]).scans.length, 1, 'a scan whose rows are not here yet is left out');
});

/* ---------------- market scans, stored for the team's analysis -------- */

/* ---------------- team scans: kind, summary, worth saving, daily records */
const sn = (rows, at, extra) => Object.assign(M.snapshotOf(storeOf(rows, at), { name: 'Albania v Serbia' }, at), extra);
const H = 3600e3;
const B0 = Date.UTC(2026, 10, 20, 12);
const cur = (c, extra) => Object.assign({ currency: c }, extra);

test('a scan\'s currency is its rows\' most common one; its kind is signed in or out with that currency', () => {
  const s = sn([row('1', '10', 'E101', 20, false, q(1, 2)), row('2', '10', 'E101', 20, false, cur('EUR', q(1, 2))), row('3', '11', 'N102', 30, false, cur('EUR', q(2, 2)))], 1000);
  assert.equal(s.currency, 'EUR');
  assert.equal(M.kindOf(s), 'in|EUR');
  assert.equal(M.kindOf(sn([row('x0', '10', 'E101', 20, false, { anon: true })], 1000)), 'out|USD');
  assert.equal(M.snapshotOf(storeOf([], 1000), {}, 1000).currency, '', 'no rows: no currency');
  assert.equal(M.kindOf({ signedIn: false, currency: '' }), 'out|');
  assert.equal(M.kindOf({ signedIn: true, rows: [{ currency: 'GBP' }] }), 'in|GBP', 'a scan kept from before the currency: its rows say');
  const back = M.scanFromRow(JSON.parse(JSON.stringify(M.scanToRow(Object.assign({}, s, { summary: { v: 1 } })))));
  assert.equal(back.currency, 'EUR', 'to Supabase and back');
  assert.deepEqual(back.summary, { v: 1 }, 'with its summary');
  assert.equal('summary' in M.scanFromRow({ scanned_at: new Date(1000).toISOString() }), false, 'a row listed without its summary has none');
});

/* one event, an hour apart: one listing sold out (1), one sold 2 of 6 (3),
 * one dearer (4), one cheaper with 2 more tickets (5), one new (6), one sold row (7) */
const BEFORE = () => [row('1', '10', 'E101', 20, false, q(1, 4)), row('2', '10', 'E101', 25, false, q(2, 2)), row('3', '11', 'N102', 40, false, q(1, 6)),
  row('4', '11', 'N102', 50, false, q(2, 2)), row('5', '12', 'S202', 60, false, q(2, 2))];
const AFTER = () => [row('2', '10', 'E101', 25, false, q(2, 2)), row('3', '11', 'N102', 40, false, q(1, 4)), row('4', '11', 'N102', 55, false, q(2, 2)),
  row('5', '12', 'S202', 58, false, q(2, 4)), row('6', '10', 'E101', 22, false, q(1, 3)), row('7', '10', 'E101', 30, false, { sold: true, qtyMin: 2, qtyMax: 2 })];

test('scanSummary: listings, tickets and prices for sale, per section too', () => {
  const s = M.scanSummary(sn(AFTER(), B0 + H), null);
  assert.equal(s.v, 1);
  assert.equal(s.kind, 'in|USD');
  assert.equal(s.at, B0 + H);
  assert.equal(s.listings, 5, 'the sold row is not for sale');
  assert.equal(s.tickets, 15);
  assert.deepEqual(s.price, { min: 22, p25: 25, med: 40, p75: 55, max: 58 });
  assert.deepEqual(s.sections['10'], { label: 'E101', listings: 2, tickets: 5, min: 22, med: 23.5, max: 25 });
  assert.deepEqual(s.sections['11'], { label: 'N102', listings: 2, tickets: 6, min: 40, med: 47.5, max: 55 });
  assert.deepEqual(s.sections['12'], { label: 'S202', listings: 1, tickets: 4, min: 58, med: 58, max: 58 });
  assert.equal(s.delta, null, 'no stored scan to compare with');
});

test('scanSummary: what changed since the stored scan before it, gone and fewer tickets at the old price', () => {
  const prev = sn(BEFORE(), B0, { dbId: '41' });
  const d = M.scanSummary(sn(AFTER(), B0 + H), prev).delta;
  assert.equal(d.from, B0);
  assert.equal(d.fromId, '41');
  assert.deepEqual(d.gone, { listings: 1, tickets: 4, value: 80 }, 'listing 1: 4 tickets at 20');
  assert.deepEqual(d.less, { listings: 1, tickets: 2, value: 80 }, 'listing 3: 6 -> 4 at 40');
  assert.deepEqual(d.added, { listings: 1, tickets: 3 });
  assert.deepEqual(d.more, { listings: 1, tickets: 2 });
  assert.equal(d.up, 1);
  assert.equal(d.down, 1);
  assert.deepEqual(d.sections, {
    10: { gone: [1, 4, 80], less: [0, 0, 0], added: [1, 3], min: [20, 22] },
    11: { gone: [0, 0, 0], less: [1, 2, 80], added: [0, 0], min: [40, 40] },
    12: { gone: [0, 0, 0], less: [0, 0, 0], added: [0, 0], min: [60, 58] }
  }, 'what went or came per section, and each section\'s cheapest before and now');
  const fresh = M.scanSummary(sn(AFTER().concat(row('8', '13', 'W301', 70, false, q(1, 2))), B0 + H), prev).delta.sections;
  assert.deepEqual(fresh['13'], { gone: [0, 0, 0], less: [0, 0, 0], added: [1, 2] }, 'a section that came has no cheapest before: no min');
  const went = M.scanSummary(sn(AFTER().filter(r => r.zone !== '12' && r.sprite !== '12'), B0 + H), prev).delta.sections;
  assert.equal(went['12'].min, undefined, 'nor one that went');
  assert.equal(M.scanSummary(sn(AFTER(), B0 + H), sn(BEFORE().map(r => Object.assign(r, { anon: true, id: 'x' + r.id })), B0)).delta, null,
    'a stored scan of another kind (signed out) is no base');
  assert.equal(M.scanSummary(sn(AFTER(), B0 + H), Object.assign(sn(BEFORE(), B0), { rows: null })).delta, null, 'nor one without its rows');
});

/* 50 listings of 20 tickets in one section, 100 to 149 */
const WIDE = () => Array.from({ length: 50 }, (_, i) => row(String(i + 1), '10', 'E101', 100 + i, false, q(20, 20)));
const edit = (rows, id, over) => rows.map(r => (r.id === id ? Object.assign({}, r, over) : r));

test('worthSaving: listings changed, 2 is almost the same, 3 is worth it', () => {
  const prev = sn(WIDE(), B0);
  const two = edit(edit(WIDE(), '49', { price: 160 }), '50', { price: 170 });
  const w2 = M.worthSaving(prev, sn(two, B0 + H), B0 + H);
  assert.equal(w2.worth, false);
  assert.equal(w2.changed, 2);
  assert.equal(w2.why, '2 listings changed since the scan stored 1 h ago');
  assert.equal(M.worthSaving(prev, sn(edit(two, '48', { price: 150 }), B0 + H), B0 + H).worth, true);
  const w0 = M.worthSaving(prev, sn(WIDE(), B0 + 40 * 60e3), B0 + 40 * 60e3);
  assert.equal(w0.worth, false);
  assert.equal(w0.why, 'nothing changed since the scan stored 40 min ago');
  assert.equal(M.worthSaving(prev, sn(edit(WIDE(), '50', { price: 151 }), B0 + H), B0 + H).why, '1 listing changed since the scan stored 1 h ago');
});

test('worthSaving: tickets for sale, 1.9% is almost the same, 2% is worth it', () => {
  const prev = sn(WIDE(), B0);
  const w = M.worthSaving(prev, sn(edit(WIDE(), '50', q(39, 39)), B0 + H), B0 + H);
  assert.equal(w.worth, false, '1000 -> 1019 tickets');
  assert.ok(Math.abs(w.ticketsMove - 0.019) < 1e-9);
  assert.equal(M.worthSaving(prev, sn(edit(WIDE(), '50', q(40, 40)), B0 + H), B0 + H).worth, true, '1000 -> 1020');
  assert.equal(M.worthSaving(prev, sn(edit(WIDE(), '50', q(0, B0)), B0 + H), B0 + H).worth, true, 'and down: 1000 -> 980');
});

test('worthSaving: a section\'s cheapest, 2.9% is almost the same, 3% is worth it', () => {
  const prev = sn(WIDE(), B0);
  assert.equal(M.worthSaving(prev, sn(edit(WIDE(), '1', { price: 97.1 }), B0 + H), B0 + H).worth, false);
  assert.equal(M.worthSaving(prev, sn(edit(WIDE(), '1', { price: 97 }), B0 + H), B0 + H).worth, true);
});

test('worthSaving: a section coming or going is worth it', () => {
  const prev = sn(WIDE(), B0);
  assert.equal(M.worthSaving(prev, sn(WIDE().concat([row('99', '11', 'N102', 300, false, q(2, 2))]), B0 + H), B0 + H).worth, true, 'a section came');
  const withN = sn(WIDE().concat([row('99', '11', 'N102', 300, false, q(2, 2))]), B0);
  assert.equal(M.worthSaving(withN, sn(WIDE(), B0 + H), B0 + H).worth, true, 'a section went');
});

test('worthSaving: always the first of its kind, and a day after the last stored', () => {
  const prev = sn(WIDE(), B0);
  assert.equal(M.worthSaving(null, sn(WIDE(), B0 + H), B0 + H).worth, true);
  assert.equal(M.worthSaving(null, sn(WIDE(), B0 + H), B0 + H).why, 'the first of its kind');
  const out = sn(WIDE().map(r => Object.assign({}, r, { anon: true, id: 'x' + r.id })), B0);
  assert.equal(M.worthSaving(out, sn(WIDE(), B0 + H), B0 + H).worth, true, 'the stored one was signed out');
  assert.equal(M.worthSaving(prev, sn(WIDE(), B0 + 24 * H - 1), B0 + 24 * H - 1).worth, false);
  const day = M.worthSaving(prev, sn(WIDE(), B0 + 24 * H), B0 + 24 * H);
  assert.equal(day.worth, true);
  assert.equal(day.why, 'a day since the last stored');
});

test('dayKey is the UTC day', () => {
  assert.equal(M.dayKey(Date.UTC(2026, 10, 24)), '2026-11-24', 'UTC midnight starts the day');
  assert.equal(M.dayKey(Date.UTC(2026, 10, 24) - 1), '2026-11-23', 'a millisecond before is the day before');
});

test('dayOf: a day\'s scans as one record, per kind, sold summed from the deltas', () => {
  const T0 = Date.UTC(2026, 10, 24, 9);
  /* rows C: listing 2 gone (2 at 25), listing 6 down to 1 ticket (2 at 22) */
  const C = AFTER().filter(r => r.id !== '2').map(r => (r.id === '6' ? Object.assign({}, r, q(1, 1)) : r));
  const s1 = sn(BEFORE(), T0), s2 = sn(AFTER(), T0 + 2 * H), s3 = sn(C, T0 + 5 * H);
  s1.summary = M.scanSummary(s1, null);
  s2.summary = M.scanSummary(s2, s1);
  s3.summary = M.scanSummary(s3, s2);
  const o1 = sn(BEFORE().map(r => Object.assign({}, r, { anon: true, id: 'x' + r.id })), T0 + 3 * H);
  o1.summary = M.scanSummary(o1, null);
  const d = M.dayOf([s1, s2, o1, s3]);
  assert.equal(d.v, 1);
  assert.equal(d.day, '2026-11-24');
  assert.equal(d.main, 'in|USD', 'the kind with the most scans that day');
  assert.deepEqual(Object.keys(d.kinds).sort(), ['in|USD', 'out|USD']);
  const k = d.kinds['in|USD'];
  assert.equal(k.scans, 3);
  assert.deepEqual(k.first, { at: T0, listings: 5, tickets: 16, price: s1.summary.price });
  assert.deepEqual(k.last, { at: T0 + 5 * H, listings: 4, tickets: 11, price: s3.summary.price });
  assert.equal(k.low, 20);
  assert.equal(k.high, 60);
  assert.deepEqual(k.sold, { listings: 4, tickets: 10, value: 254, partial: 2 });
  assert.deepEqual(k.added, { listings: 1, tickets: 3 });
  assert.equal(k.up, 1);
  assert.equal(k.down, 1);
  assert.equal(k.gaps, 1, 'the first scan had nothing to compare with');
  assert.deepEqual(k.sections['10'], { label: 'E101', last: [1, 1, 22, 22], low: 20, sold: [3, 8, 174], added: [1, 3], covered: 3, seen: 0 });
  assert.deepEqual(k.sections['11'], { label: 'N102', last: [2, 6, 40, 47.5], low: 40, sold: [1, 2, 80], added: [0, 0], covered: 3, seen: 0 });
  assert.deepEqual(k.points, [[T0, 5, 16, 20, 40], [T0 + 2 * H, 5, 15, 22, 40], [T0 + 5 * H, 4, 11, 22, 47.5]]);
  assert.equal(d.kinds['out|USD'].scans, 1);
  assert.equal(d.kinds['out|USD'].gaps, 1);
  assert.deepEqual(d.kinds['out|USD'].sold, { listings: 0, tickets: 0, value: 0, partial: 0 });
});

test('shownRatio: viagogo\'s discount from the scanner\'s own listings; dayOf keeps the day\'s middle one', () => {
  const scan = { market: 'viagogo', rows: [
    { id: '1', mine: true, price: 53, currency: 'USD' },
    { id: '2', mine: true, price: 70.7, currency: 'USD' },
    { id: '3', mine: false, price: 40, currency: 'USD' },
    { id: '4', mine: true, price: 50, currency: 'EUR' }
  ] };
  const listings = { 1: { price: 75, currency: 'USD' }, 2: { price: 100, currency: 'USD' }, 4: { price: 70, currency: 'USD' } };
  assert.equal(M.shownRatio(scan, listings), 0.7068, 'the middle of 0.7067 and 0.707; another currency, and not mine, never count');
  assert.equal(M.shownRatio(scan, {}), null, 'none of the listings known');
  assert.equal(M.shownRatio(Object.assign({}, scan, { market: 'stubhub' }), listings), null, 'StubHub shows the seller\'s price');
  assert.equal(M.shownRatio({ rows: [{ id: '1', mine: true, price: 500 }] }, { 1: { price: 75 } }), null, 'a ratio out of all reason is ignored');
  const T0 = Date.UTC(2026, 10, 24, 9);
  const s1 = sn(BEFORE(), T0), s2 = sn(AFTER(), T0 + 2 * H), s3 = sn(AFTER(), T0 + 4 * H);
  s1.summary = Object.assign(M.scanSummary(s1, null), { r: 0.70 });
  s2.summary = Object.assign(M.scanSummary(s2, s1), { r: 0.72 });
  s3.summary = Object.assign(M.scanSummary(s3, s2), { r: 0.71 });
  assert.equal(M.dayOf([s1, s2, s3]).kinds['in|USD'].r, 0.71);
  s1.summary.r = undefined; s2.summary.r = undefined; s3.summary.r = undefined;
  assert.equal('r' in M.dayOf([s1, s2, s3]).kinds['in|USD'], false, 'no r with none of its scans having one');
  assert.equal('rs' in M.dayOf([s1, s2, s3]).kinds['in|USD'], false);
});

test('dayFromRow: a vg_scan_days row as the app takes it', () => {
  const r = { vg_event_id: '161613516', day: '2026-11-24', event_key: 'ebileta:2153', name: 'Albania v Serbia', start_text: '2026-12-20', scans: 7,
    summary: { v: 1, main: 'in|USD' }, created_at: '2026-12-02T03:00:00Z' };
  assert.deepEqual(M.dayFromRow(r), { market: 'viagogo', eventId: '161613516', day: '2026-11-24', eventKey: 'ebileta:2153', name: 'Albania v Serbia', start: '2026-12-20',
    scans: 7, summary: { v: 1, main: 'in|USD' }, at: Date.parse('2026-12-02T03:00:00Z') });
  assert.equal(M.dayFromRow({ vg_event_id: '1', day: '2026-11-24', summary: {} }).eventKey, null);
});

/* ---------------- one list, both platforms (docs/plans/stubhub.md phase 3) ---- */
/* sections map through the event's ticket site, as in the drawer and the app */
require('../core/registry.js');
require('../sites/ebileta.js');

test('mergeScans: both platforms in one list by map sector, ranks per platform, cheapest anywhere in dollars, look-alikes counted once', () => {
  const ev = { site: 'ebileta', sectors: [{ id: 1, code: 'E105', name: 'E105' }, { id: 2, code: 'E106', name: 'E106' }], viagogo: { sectors: {} } };
  const r = (id, label, price, currency, extra) => Object.assign({ id, label, row: '10', price, currency, qtyMin: 2, qtyMax: 2, mine: false, sold: false, features: [] }, extra);
  const vg = { market: 'viagogo', own: true, at: 1000, rows: [r('v1', 'E105', 100, 'USD'), r('v2', 'E105', 120, 'USD', { mine: true }), r('v3', 'Parking', 20, 'USD'), r('v4', 'E106', 90, 'USD', { sold: true })] };
  const sh = { market: 'stubhub', at: 500, rows: [r('s1', 'E105', 92, 'EUR'), r('s2', 'E105', 200, 'EUR', { row: '11' }), r('s3', 'Floor', 50, 'GBP')] };
  const toUsd = (n, c) => (c === 'USD' ? n : c === 'EUR' ? n * 1.1 : null);
  const m = M.mergeScans([sh, vg], { ev, toUsd, now: 1000 + 25 * 3600e3 });
  assert.deepEqual(m.platforms.map(p => [p.market, p.own, p.stale, p.listings]), [['viagogo', true, false, 3], ['stubhub', false, true, 3]], 'the page\'s own first; the other greyed after 24 h');
  const e105 = m.sections.find(s => s.key === 'sec:E105');
  assert.equal(e105.mapped, true);
  assert.deepEqual(e105.rows.map(x => [x.market, x.id, x.usd, x.rank]), [['viagogo', 'v1', 100, 1], ['stubhub', 's1', 101.2, 1], ['viagogo', 'v2', 120, 2], ['stubhub', 's2', 220, 2]], 'by dollars; rank on its own platform');
  assert.equal(e105.rows[0].anywhere, true);
  assert.equal(e105.rows[1].anywhere, false);
  assert.deepEqual(e105.rows[0].pair, { market: 'stubhub', id: 's1' }, 'same row, same tickets, within 2 % in dollars');
  assert.equal(e105.rows[1].counted, false, 'the other platform\'s half is not counted');
  assert.equal(e105.rows[3].pair, null, 'another row never pairs');
  assert.deepEqual([e105.listings, e105.tickets], [3, 6]);
  assert.deepEqual(e105.markets.stubhub, { listings: 2, tickets: 4, cheapest: 92, currency: 'EUR', cheapestUsd: 101.2 });
  assert.ok(m.sections.find(s => s.key === 'name:viagogo:PARKING'), 'a name not mapped: under its own name, per platform');
  const floor = m.sections.find(s => s.key === 'name:stubhub:FLOOR');
  assert.equal(floor.rows[0].usd, null, 'no rate: kept, as shown');
  assert.equal(floor.cheapestUsd, null);
  assert.equal(m.totals.pairs, 1);
  assert.deepEqual(m.totals.byMarket, { viagogo: { listings: 3, tickets: 6 }, stubhub: { listings: 3, tickets: 6 } });
  assert.equal(m.totals.listings, 5, 'six listings, one pair counted once');
});

test('mergeScans: unmapped sections never pair; a platform filter; a 2 % gap is the edge', () => {
  const r = (id, label, price) => ({ id, label, row: 'A', price, currency: 'USD', qtyMin: 1, qtyMax: 4, mine: false, sold: false });
  const near = M.mergeScans([{ market: 'viagogo', own: true, at: 1, rows: [r('v', 'E105', 100)] }, { market: 'stubhub', at: 1, rows: [r('s', 'E105', 102)] }], { now: 2 });
  assert.equal(near.totals.pairs, 0, 'no event: nothing is mapped, nothing pairs');
  assert.equal(near.sections.length, 2);
  const ev = { site: 'ebileta', sectors: [{ id: 1, code: 'E105', name: 'E105' }], viagogo: { sectors: {} } };
  assert.equal(M.mergeScans([{ market: 'viagogo', own: true, at: 1, rows: [r('v', 'E105', 100)] }, { market: 'stubhub', at: 1, rows: [r('s', 'E105', 102)] }], { ev, now: 2 }).totals.pairs, 1, '2 % pairs');
  assert.equal(M.mergeScans([{ market: 'viagogo', own: true, at: 1, rows: [r('v', 'E105', 100)] }, { market: 'stubhub', at: 1, rows: [r('s', 'E105', 102.1)] }], { ev, now: 2 }).totals.pairs, 0, 'just over 2 % does not');
  const only = M.mergeScans([{ market: 'viagogo', own: true, at: 1, rows: [r('v', 'E105', 100)] }, { market: 'stubhub', at: 1, rows: [r('s', 'E105', 101)] }], { ev, now: 2, only: 'stubhub' });
  assert.deepEqual(only.sections.map(s => s.rows.map(x => [x.id, x.counted])), [[['s', true]]], 'StubHub only: its half shows and counts');
  assert.equal(M.marketChip('stubhub'), 'SH');
  assert.equal(M.marketChip('viagogo'), 'vg');
});

test('sections sorted by best score: highest first, unscored last (listing score)', () => {
  const store = M.emptyStore('1');
  M.putSection(store, { sprite: '1', label: 'A' }, [row('a', '1', 'A', 10)], true, 1);
  M.putSection(store, { sprite: '2', label: 'B' }, [row('b', '2', 'B', 10)], true, 1);
  M.putSection(store, { sprite: '3', label: 'C' }, [row('c', '3', 'C', 10)], true, 1);
  M.putSection(store, { sprite: '4', label: 'D' }, [row('d', '4', 'D', 10)], true, 1);
  const scores = { 1: 56, 2: null, 3: 91, 4: 80 };
  assert.deepEqual(M.sectionsView(store, { sort: 'score', scoreOf: s => scores[s.key] }).map(s => s.label), ['C', 'D', 'A', 'B']);
  /* no scores given: in section order, nothing thrown */
  assert.deepEqual(M.sectionsView(store, { sort: 'score' }).map(s => s.label), ['A', 'B', 'C', 'D']);
});
