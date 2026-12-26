/* Run with:  node --test tests/
 *
 * Features per event (docs/plans/event-features.md): each person's ticks on an
 * event, the state of each box, who a running box reaches, the sweep rule,
 * the load line, "Not scanned lately", the market pushes and their texts.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/events.js');
require('../core/registry.js');
require('../core/settings.js');
require('../core/viagogo.js');
require('../core/profit.js');
require('../core/sales.js');
require('../core/stages.js');
require('../core/market.js');
require('../core/names.js');
require('../core/lastsales.js');
require('../sites/ebileta.js');
require('../sites/efinity.js');
require('../sites/posttick.js');
const SK = require('../core/features.js');
const F = SK.features;

const NOW = Date.UTC(2027, 2, 20, 12);
const DAY = 86400e3;
const H = 3600e3;
const A = 'user-a', B = 'user-b', C = 'user-c';

/* a ticket-site event on 25.03.2027 20:45, with three sectors (one sold out) and a viagogo link */
const ev = (over) => Object.assign({
  key: 'ebileta:2153', num: 12, site: 'ebileta', siteId: '2153', title: 'Albania vs Serbia', date: '25.03.2027 20:45',
  status: 'scheduled', extra: {}, links: [{ market: 'viagogo', id: '161613600' }],
  sectors: [{ id: '1', code: 'E106' }, { id: '2', code: 'W101' }, { id: '3', code: 'N105', meta: { status: 'soldout' } }]
}, over);
const row = (userId, eventKey, features, numbers) => F.normalize({ user_id: userId, event_key: eventKey, features, numbers });
const mapOf = (...rows) => Object.fromEntries(rows.map(r => [F.rowKey(r.userId, r.eventKey), r]));
const ctx = (over) => Object.assign({ ev: ev(), archived: false, team: {}, scanned: true, summaryDaily: true, leftOut: [], now: NOW }, over);

test('normalize: the nine keys, true or false; numbers whole and in range; defaults filled', () => {
  const r = F.normalize({ user_id: A, event_key: 'k', features: { seats: true, bogus: true, lastSale: 'yes', vgSales: false }, numbers: { vgSalesMin: 2000, vgPricePct: 7.4, x: 1 } });
  assert.deepEqual(Object.keys(r.features), F.KEYS);
  assert.equal(r.features.seats, true);
  assert.equal(r.features.lastSale, false, 'only a real true ticks');
  assert.equal('bogus' in r.features, false);
  assert.deepEqual(r.numbers, { vgSalesMin: 999, vgPricePct: 7, priceWatchMin: null }, 'clamped and rounded');
  assert.deepEqual(F.normalize({}).numbers, { vgSalesMin: 4, vgPricePct: 10, priceWatchMin: null },
    'defaults: 4 tickets, 10 %, and Price watch: the person\'s own interval (null)');
  assert.equal(F.normalize({ numbers: { priceWatchMin: 45 } }).numbers.priceWatchMin, 30, 'Price watch every 10 to 30 min');
  assert.equal(F.numberError('priceWatchMin', null), '', 'Price watch: none = your setting');
  assert.equal(F.numberError('priceWatchMin', 5), 'a whole number from 10 to 30');
  assert.equal(F.numberError('vgSalesMin', 0), 'a whole number from 1 to 999');
  assert.equal(F.numberError('vgPricePct', '12'), '');
  assert.equal(F.numberError('vgPricePct', 2.5), 'a whole number from 1 to 100');
  assert.deepEqual(F.toRow(A, 'k', { seats: true }, { vgSalesMin: 6 }).features,
    { seats: true, sectorsOpen: false, scanFailing: false, inSummary: false, vgStale: false, lastSale: false, vgSales: false, vgPrice: false, priceWatch: false },
    'an untick is sent as false');
  assert.equal(F.toRow(A, 'k', {}, {}).numbers.priceWatchMin, null, 'no Price watch interval is sent as null (the DB keeps none)');
});

test('stateOf: each state, in order', () => {
  const s = (key, over) => F.stateOf(key, ctx(over));
  assert.deepEqual(s('seats', { ev: ev({ site: null, siteId: null }) }), { state: 'cannot', text: 'needs a ticket site', fix: 'addSite' });
  assert.deepEqual(s('lastSale', { ev: ev({ links: [] }) }), { state: 'cannot', text: 'needs a viagogo link', fix: 'addViagogo' });
  assert.equal(s('seats', { ev: ev({ links: [] }) }).state, 'running', 'a seats box needs no viagogo link');
  assert.equal(s('seats', { ev: ev({ status: 'cancelled' }) }).text, 'not running: the event is cancelled');
  assert.equal(s('seats', { now: Date.UTC(2027, 2, 26, 12) }).text, 'not running: the event is over');
  assert.equal(s('seats', { ev: ev({ status: 'postponed' }) }).state, 'running', 'postponed keeps running');
  assert.equal(s('seats', { archived: true }).state, 'paused');
  assert.deepEqual(s('seats', { ev: ev({ extra: { sweepMin: 0 } }) }), { state: 'teamOff', text: 'not running: sweep is Off for this event', fix: 'sweepDefault' });
  assert.equal(s('seats', { team: { sweepMin: 0 } }).state, 'teamOff', 'the team\'s sweep Off too');
  assert.equal(s('seats', { team: { sweepMin: 0 }, ev: ev({ extra: { sweepMin: 20 } }) }).state, 'running', 'unless the event has its own');
  assert.deepEqual(s('lastSale', { leftOut: ['161613600'] }), { state: 'teamOff', text: 'not running: left out of the last-sales scan', fix: 'putBack' });
  const two = ev({ links: [{ market: 'viagogo', id: '161613600' }, { market: 'viagogo', id: '161613601' }] });
  const half = s('lastSale', { ev: two, leftOut: ['161613601'] });
  assert.equal(half.state, 'running', 'one of two left out: it runs for the other');
  assert.match(half.text, /E-161613601/, 'and names the one left out');
  assert.equal(s('sectorsOpen', { scanned: false }).text, 'waiting: runs while this event is scanned: tick Watch seats, or a request');
  assert.equal(s('inSummary', { summaryDaily: false }).text, 'waiting: your Summary isn\'t Daily (Settings → Notifications)');
  assert.equal(s('vgSales', { scanned: false }).state, 'running', 'the market boxes never wait for seat scans');
  assert.deepEqual(s('scanFailing'), { state: 'running', text: '', fix: null });
  /* Price watch (docs/plans/price-watch.md T1): viagogo only; waits for the person's PC and a listing */
  assert.deepEqual(s('priceWatch', { ev: ev({ links: [{ market: 'stubhub', id: '107524102' }] }) }), { state: 'cannot', text: 'needs a viagogo link', fix: 'addViagogo' });
  assert.equal(s('priceWatch', { archived: true }).state, 'paused');
  assert.deepEqual(s('priceWatch', { pricePc: '' }), { state: 'waiting', text: 'waiting: no price watch PC set (Settings → Price watch)', fix: 'pricePc' });
  assert.equal(s('priceWatch', { pricePc: 'pc-1', vgListings: 0 }).text, 'waiting: you have no active viagogo listing in this event');
  assert.equal(s('priceWatch', { pricePc: 'pc-1', vgListings: 2, scanned: false }).state, 'running', 'it never waits for seat scans');
  assert.equal(s('priceWatch').state, 'running', 'not known here (a teammate\'s PC): not waited on');
});

test('running: Price watch, with what each person has', () => {
  const e = ev();
  const all = mapOf(row(A, e.key, { priceWatch: true }), row(B, e.key, { priceWatch: true }), row(C, e.key, { priceWatch: true }));
  const base = { team: {}, now: NOW, pricePcOf: uid => (uid === C ? '' : `pc-${uid}`), vgListingsOf: uid => (uid === B ? 0 : 1) };
  assert.deepEqual(F.running(all, e, 'priceWatch', base), [A], 'B has no listing in it, C no price watch PC');
  assert.deepEqual(F.running(all, e, 'priceWatch', { team: {}, now: NOW }), [A, B, C], 'not known: running for all of them');
  assert.equal(F.featureOf('priceWatch').own, true, 'its work is its owner\'s, not the team\'s');
});

test('running: who a box reaches — paused by archive, ended, team off, waiting', () => {
  const e = ev();
  const all = mapOf(row(A, e.key, { seats: true, sectorsOpen: true }), row(B, e.key, { sectorsOpen: true, inSummary: true }), row(C, e.key, { sectorsOpen: true }));
  const base = { team: {}, now: NOW, archivedOf: uid => uid === C, summaryDaily: uid => uid === B };
  assert.deepEqual(F.running(all, e, 'sectorsOpen', base), [A, B], 'C archived it');
  assert.deepEqual(F.running(all, e, 'inSummary', base), [B]);
  assert.deepEqual(F.running(all, e, 'sectorsOpen', Object.assign({}, base, { archivedOf: uid => uid === A || uid === C })), [],
    'with the only watcher paused, nothing scans it: the others wait');
  assert.deepEqual(F.running(all, e, 'sectorsOpen', Object.assign({}, base, { archivedOf: uid => uid === A || uid === C, requested: new Set([e.key]) })), [B],
    'a request scans it too');
  assert.deepEqual(F.running(all, ev({ status: 'cancelled' }), 'sectorsOpen', base), []);
  assert.deepEqual(F.running(all, ev({ extra: { sweepMin: 0 } }), 'seats', base), [], 'sweep Off');
});

test('sweptKeys: events with a running Watch seats', () => {
  const evs = { a: ev({ key: 'a' }), b: ev({ key: 'b' }), c: ev({ key: 'c', status: 'cancelled' }), d: ev({ key: 'd' }) };
  const all = mapOf(row(A, 'a', { seats: true }), row(B, 'b', { seats: true }), row(A, 'c', { seats: true }), row(A, 'd', { sectorsOpen: true }));
  assert.deepEqual(F.sweptKeys(all, evs, { now: NOW, archivedOf: (uid, key) => uid === B && key === 'b' }), ['a']);
});

test('sweepMinutes: the one sweep rule', () => {
  assert.equal(F.sweepMinutes(ev({ site: null }), {}, true), 0, 'hand-made: nothing to sweep');
  assert.equal(F.sweepMinutes(ev({ extra: { sweepMin: 20 } }), {}, false), 20, 'its own value');
  assert.equal(F.sweepMinutes(ev({ extra: { sweepMin: 0 } }), {}, true), 0, 'its own Off wins over a watch');
  assert.equal(F.sweepMinutes(ev(), {}, false), 30, 'eBileta by default');
  assert.equal(F.sweepMinutes(ev(), { sweepMin: 15 }, false), 15);
  assert.equal(F.sweepMinutes(ev({ site: 'efinity' }), {}, false), 0, 'eFinity only when watched');
  assert.equal(F.sweepMinutes(ev({ site: 'efinity' }), {}, true), 30);
  assert.equal(F.sweepMinutes(ev({ site: 'posttick' }), { sweepMin: 45 }, true), 45, 'Posttick at the team pace when watched');
  assert.equal(F.sweepMinutes(ev({ site: 'posttick' }), { sweepMin: 0 }, true), 0);
});

test('loadOf: requests an hour, per site', () => {
  const evs = [ev({ key: 'a' }), ev({ key: 'b', site: 'posttick' }), ev({ key: 'c', site: 'efinity' }), ev({ key: 'd' })];
  const load = F.loadOf(evs, { a: 30, b: 60, c: 30 });
  assert.deepEqual(load.perHour, { ebileta: 4, posttick: 5, efinity: 2 }, '2 open sectors × 2 an hour; 2 × 2.5 × 1; 1 × 2');
  assert.equal(load.events, 3);
  assert.equal(load.text, 'The team sweeps 3 events: about 4 eBileta, 2 eFinity and 5 Posttick requests an hour.');
  assert.equal(F.loadOf(evs, {}).text, 'The team sweeps no event now.');
});

test('staleOf: 3 hours with no stored scan, each linked viagogo event on its own', () => {
  const e = ev({ links: [{ market: 'viagogo', id: '161613600' }, { market: 'viagogo', id: '161613601' }] });
  assert.deepEqual(F.staleOf(e, {}, NOW).map(x => [x.vgEventId, x.at]), [['161613600', 0], ['161613601', 0]], 'never stored');
  assert.deepEqual(F.staleOf(e, { 161613600: { at: NOW - 3 * H + 60e3 }, 161613601: { at: NOW - 3 * H } }, NOW).map(x => x.vgEventId), ['161613601'],
    '2 h 59 min is fresh, 3 h is stale');
  assert.deepEqual(F.staleOf(ev({ links: [] }), {}, NOW), []);
});

/* a stored scan's summary with a delta: 5 tickets gone, 2 fewer; three sections' cheapest */
const scanOf = (over, sections) => Object.assign({
  signedIn: false, userId: A, currency: 'USD',
  summary: {
    sections: { 10: { label: 'E106' }, 11: { label: 'W101' }, 12: { label: 'N105' } },
    delta: { from: NOW - H, gone: { listings: 2, tickets: 5, value: 400 }, less: { listings: 1, tickets: 2, value: 140 },
      sections: sections || { 10: { min: [80, 64] }, 11: { min: [40, 46] }, 12: { min: [100, 109.9] }, 13: { gone: [1, 2, 50] } } }
  }
}, over);
const N = F.normalize({}).numbers;

test('marketMoves: sold from gone and fewer; price moves only against the same viewer', () => {
  const out = F.marketMoves(scanOf(), { signedIn: false, userId: B, currency: 'USD' }, N);
  assert.equal(out.sold, 7);
  assert.equal(out.value, 540);
  assert.deepEqual(out.moved.map(x => [x.label, x.from, x.to, x.pct]), [['E106', 80, 64, -20], ['W101', 40, 46, 15]],
    'signed out against signed out (anyone): E106 −20 %, W101 +15 %; N105 +9.9 % is under 10 %; a section that went is no move');
  assert.deepEqual(F.marketMoves(scanOf({ signedIn: true }), { signedIn: true, userId: A, currency: 'USD' }, N).moved.length, 2, 'signed in by the same person');
  assert.deepEqual(F.marketMoves(scanOf({ signedIn: true }), { signedIn: true, userId: B, currency: 'USD' }, N).moved, [], 'signed in by two people: no move');
  assert.deepEqual(F.marketMoves(scanOf(), { signedIn: false, currency: 'EUR' }, N).moved, [], 'another currency');
  assert.deepEqual(F.marketMoves(scanOf(), { signedIn: true, userId: A, currency: 'USD' }, N).moved, [], 'signed in against signed out');
  assert.deepEqual(F.marketMoves(scanOf(), null, N).moved, [], 'no scan before');
  assert.equal(F.marketMoves(scanOf(), { signedIn: false, currency: 'USD' }, { vgPricePct: 9 }).moved.length, 3, 'from 9 %: N105 too');
  const none = F.marketMoves({ summary: { delta: null } }, null, N);
  assert.equal(none.sold, 0, 'the first stored scan of a kind has no delta');
});

test('texts: the summary line, the Features line and the pushes', () => {
  const e = ev();
  const meta = { 1: { at: NOW - H, summary: { available: 1000 } }, 2: { at: NOW - 2 * H, summary: { available: 240 } }, 3: { at: NOW - H, summary: { available: 0 } } };
  assert.match(F.summaryLine(e, meta), /^\[12\] Albania vs Serbia · 2 sectors on sale · 1,240 free · scanned /);
  assert.equal(F.summaryLine(e, {}), '[12] Albania vs Serbia · not scanned yet');
  const names = uid => ({ [A]: 'Aldo', [B]: 'Ana', [C]: 'Ergi' }[uid]);
  const all = mapOf(row(A, e.key, { seats: true, lastSale: true }), row(B, e.key, { seats: true }), row(C, e.key, { lastSale: false }));
  assert.equal(F.whoLine(all, e, names, A), 'Features: Watch seats — you, Ana · Last sale — you');
  assert.equal(F.whoLine(all, e, names, B), 'Features: Watch seats — you, Aldo · Last sale — Aldo');
  assert.equal(F.whoLine(mapOf(row(A, e.key, { seats: true, lastSale: true })), e, names, A), 'Features: Watch seats, Last sale', 'only your own');
  assert.equal(F.whoLine({}, e, names, A), '');
  /* the event by its name and day, no #number; the section by its short name (owner 2026-12-11) */
  assert.equal(F.lastSaleText({ section: 'E106', tickets: 3, price: 82.24, currency: 'USD' }, e, NOW), 'Albania vs Serbia · Thu 25 Mar · just sold · E106 · 3 tickets · $82.24 ($27.41 each)');
  assert.equal(F.lastSaleText({ section: 'Floor General Admission', tickets: 1, price: 40, currency: 'USD' }, e, NOW), 'Albania vs Serbia · Thu 25 Mar · just sold · GA · 1 ticket · $40.00');
  assert.equal(F.lastSaleText({ section: 'Section 104', tickets: 2, price: 50, currency: 'USD' }, e, Date.UTC(2026, 11, 11)), 'Albania vs Serbia · Thu 25 Mar 2027 · just sold · 104 · 2 tickets · $50.00 ($25.00 each)', 'another year says so');
  const moves = F.marketMoves(scanOf(), { signedIn: false, currency: 'USD' }, N);
  assert.match(F.salesText(e, moves), /^\[12\] Albania vs Serbia · ~7 tickets gone since .+ \(≈\$540(\.00)?\)$/);
  assert.equal(F.priceText(e, moves), '[12] Albania vs Serbia · cheapest moved: E106 $80.00 → $64.00 (−20%), W101 $40.00 → $46.00 (+15%)');
  assert.equal(F.staleText(e, '161613600', NOW - 3 * H, NOW), '[12] Albania vs Serbia · viagogo not scanned for 3 h · open it to scan');
  assert.equal(F.staleRowText(e, { vgEventId: '161613600', at: NOW - 5 * H, by: 'Ana\'s PC' }, NOW), '[12] Albania vs Serbia · viagogo E-161613600 · last stored 5 h ago by Ana\'s PC');
});

test('viewOf: one person\'s checklist, with who else has each box on', () => {
  const e = ev();
  const all = mapOf(row(A, e.key, { seats: true }, { vgSalesMin: 6 }), row(B, e.key, { seats: true, lastSale: true }));
  const v = F.viewOf(all, e, A, { team: {}, now: NOW, summaryDaily: () => false }, uid => (uid === B ? 'Ana' : 'Aldo'));
  assert.equal(v.mine.seats.ticked, true);
  assert.equal(v.mine.seats.state, 'running');
  assert.equal(v.mine.inSummary.state, 'waiting', 'Summary not Daily');
  assert.equal(v.mine.sectorsOpen.state, 'running', 'the event is watched, so it is scanned');
  assert.deepEqual(v.others, { seats: ['Ana'], lastSale: ['Ana'] });
  assert.equal(v.numbers.vgSalesMin, 6);
  assert.equal(v.any, true);
  assert.equal(F.viewOf({}, ev({ site: null }), A, { now: NOW }, null).mine.seats.state, 'cannot');
});

/* ---------------- docs/plans/stubhub.md phase 5: Marketplace boxes ---------------- */

const SH = { market: 'stubhub', id: '107524102' };

test('phase 5: the Marketplace boxes need a viagogo or a StubHub link; Last sale stays viagogo\'s', () => {
  const s = (key, c) => F.stateOf(key, ctx(c));
  const shOnly = ev({ links: [SH] });
  assert.equal(F.GROUPS.find(g => g.key === 'viagogo').label, 'Marketplace');
  for (const k of ['vgStale', 'vgSales', 'vgPrice']) {
    assert.equal(s(k, { ev: shOnly }).state, 'running', `${k} on a StubHub link alone`);
    assert.deepEqual(s(k, { ev: ev({ links: [] }) }), { state: 'cannot', text: 'needs a viagogo or StubHub link', fix: 'addViagogo' });
  }
  assert.deepEqual(s('lastSale', { ev: shOnly }), { state: 'cannot', text: 'needs a viagogo link', fix: 'addViagogo' });
  assert.deepEqual(F.marketIds(ev({ links: [SH, { market: 'viagogo', id: '161613600' }] })), [{ market: 'viagogo', id: '161613600' }, { market: 'stubhub', id: '107524102' }]);
});

test('phase 5: Not scanned lately covers StubHub links, keyed apart; its texts name StubHub', () => {
  const e = ev({ links: [{ market: 'viagogo', id: '161613600' }, SH] });
  const latest = { 161613600: { at: NOW - H, by: 'PC 1' }, [F.latestKey('stubhub', '107524102')]: { at: NOW - 4 * H, by: 'PC 2' } };
  assert.equal(F.latestKey('stubhub', '107524102'), 'sh-107524102');
  assert.deepEqual(F.staleOf(e, latest, NOW), [{ market: 'stubhub', vgEventId: '107524102', at: NOW - 4 * H, by: 'PC 2' }]);
  assert.deepEqual(F.staleOf(e, { 107524102: { at: NOW } }, NOW).map(r => r.market), ['viagogo', 'stubhub'], 'viagogo\'s scan of the same number is not StubHub\'s');
  assert.equal(F.staleText(e, '107524102', NOW - 4 * H, NOW, 'stubhub'), '[12] Albania vs Serbia · StubHub not scanned for 4 h · open it to scan');
  assert.equal(F.staleRowText(e, { market: 'stubhub', vgEventId: '107524102', at: 0 }, NOW), '[12] Albania vs Serbia · StubHub 107524102 · never stored');
  assert.equal(F.marketLine(e, latest, NOW), 'market: viagogo scanned 1 h ago · StubHub scanned 4 h ago');
  assert.equal(F.marketLine(e, {}, NOW), 'market: viagogo not stored · StubHub not stored');
  assert.equal(F.marketLine(ev({ links: [] }), latest, NOW), '');
});

test('phase 5: StubHub moves: "removed", and Cheapest moved against any StubHub scan in the same currency', () => {
  const e = ev();
  const scan = { market: 'stubhub', signedIn: true, userId: A, currency: 'USD',
    summary: { sections: { 7: { label: 'Section 107' } }, delta: { from: NOW - H, gone: { tickets: 4, value: 900 }, less: { tickets: 2, value: 1 }, sections: { 7: { min: [200, 150] } } } } };
  const moves = F.marketMoves(scan, { market: 'stubhub', signedIn: false, currency: 'USD' }, { vgPricePct: 10 });
  assert.deepEqual([moves.market, moves.sold, moves.moved.map(x => x.pct)], ['stubhub', 6, [-25]]);
  assert.match(F.salesText(e, moves), /^\[12\] Albania vs Serbia · StubHub · 6 tickets removed since \S.*$/);
  assert.doesNotMatch(F.salesText(e, moves), /≈|~/, 'never an estimate of sales');
  assert.equal(F.priceText(e, moves), '[12] Albania vs Serbia · StubHub · cheapest moved: 107 $200.00 → $150.00 (−25%)');
  assert.deepEqual(F.marketMoves(scan, { market: 'stubhub', currency: 'EUR' }, {}).moved, [], 'another currency');
  assert.deepEqual(F.marketMoves(scan, { market: 'viagogo', signedIn: true, userId: A, currency: 'USD' }, {}).moved, [], 'never against viagogo\'s');
  assert.equal(F.sameViewer({ signedIn: true, userId: A, currency: 'USD' }, { signedIn: false, currency: 'USD' }), false, 'viagogo: as before');
});
