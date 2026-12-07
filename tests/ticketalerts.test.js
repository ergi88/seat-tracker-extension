/* Run with:  node --test tests/
 *
 * The alerts about the tickets you bought (core/ticketalerts.js): no
 * tickets yet 7 and 2 days before the event, a reservation left unconfirmed
 * for 48 hours, a sold ticket still on another active listing. Worked out
 * from what is recorded, never from a guess.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/viagogo.js');
require('../core/profit.js');
require('../core/sales.js');
require('../core/stages.js');
const SK = require('../core/ticketalerts.js');
const T = SK.ticketAlerts;

const H = 3600000, DAY = 24 * H;
const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const EVENT = at(2026, 12, 1, 20, 45);
const NOW = at(2026, 11, 27, 12);              // 4.4 days before: the 7-day step
const NEAR = at(2026, 11, 30, 12);             // 1.4 days before: the 2-day step
const ME = 'u-me', THEM = 'u-them';

const events = {
  'eb:1': { key: 'eb:1', title: 'Albania - Serbia', date: '', sectors: [{ id: '10', code: 'W105' }],
    extra: { info: { name: 'Albania - Serbia', date: '2026-12-01', time: '20:45' } } }
};
const listing = (id, o) => Object.assign({ id, userId: ME, eventKey: 'eb:1', vgEventId: '', status: 'Active', tickets: 2, when: '', title: 'Albania - Serbia', section: 'W105', row: '5' }, o);
const purchase = (id, o) => Object.assign({ id, userId: ME, eventKey: 'eb:1', vgEventId: '', eventTitle: '', section: '', sectorId: '10', qty: 4, assigned: {}, frozen: false }, o);
const ticket = (id, pid, o) => Object.assign({
  id, userId: ME, purchaseId: pid, page: Number(String(id).replace(/\D/g, '')) || 0, sectorText: '', row: '5', seat: String(id).replace(/\D/g, ''),
  eventAt: 0, saleId: null, reservationId: null, delivery: 'pdf', receivedAt: 0, filePath: '', fileGoneAt: 0, createdAt: 0
}, o);
const byId = list => Object.fromEntries(list.map(o => [o.id, o]));
const run = over => Object.assign({ purchases: {}, tickets: {}, links: [], listings: {}, sales: {}, reservations: {}, events, me: ME, now: NOW }, over);
const four = (o = {}) => [1, 2, 3, 4].map(i => ticket('t' + i, 'p1', o['t' + i]));

test('no tickets: nothing while the event is more than 7 days away', () => {
  const far = run({ purchases: byId([purchase('p1')]), tickets: byId(four()), now: EVENT - 8 * DAY });
  assert.deepEqual(T.noTickets(far), []);
});

test('no tickets, 7 days before: one alert for the event, mild when none of them is on sale', () => {
  const out = T.noTickets(run({ purchases: byId([purchase('p1')]), tickets: byId(four()) }));
  assert.equal(out.length, 1);
  const a = out[0];
  assert.deepEqual([a.type, a.key, a.step, a.missing, a.sold, a.listed], ['noTickets', 'notix:eb:1:7', 7, 4, 0, 0]);
  const msg = T.message('noTickets', [a]);
  assert.equal(msg.title, 'No tickets yet · in 4 days');
  assert.equal(msg.priority, 4);
  assert.match(msg.message, /^Albania - Serbia · Tue 1 Dec 20:45\nW105 · 4 no PDF yet\n/);
});

test('no tickets, 2 days before: the 2-day step, worse when some are sold or listed', () => {
  const tickets = four({
    t1: { saleId: 'S1' },                       // sold
    t2: {},                                     // listed (linked to an active listing)
    t3: { filePath: 'u/p1/3.pdf' },             // here: never counts
    t4: { delivery: 'mobile' }                  // a mobile transfer not received
  });
  const x = run({
    purchases: byId([purchase('p1')]), tickets: byId(tickets), now: NEAR,
    listings: byId([listing('L1')]), links: [{ listingId: 'L1', ticketId: 't2' }],
    sales: byId([{ id: 'S1', userId: ME, listingId: 'L9', tickets: 1 }])
  });
  const [a] = T.noTickets(x);
  assert.deepEqual([a.key, a.step, a.missing, a.mobile, a.sold, a.listed], ['notix:eb:1:2', 2, 3, 1, 1, 1]);
  const msg = T.message('noTickets', [a]);
  assert.equal(msg.title, 'Sold, no tickets yet · in 1 day');
  assert.equal(msg.priority, 4, 'worse, but the top priority is the double-sale alarm\'s alone');
  assert.match(msg.message, /W105 · 2 no PDF yet, 1 not received \(1 sold or reserved, 1 listed\)/);
});

test('no tickets: a reserved one counts as on sale; one sold elsewhere does not count at all', () => {
  const tickets = four({ t1: { reservationId: 'R1' } });
  const x = run({
    purchases: byId([purchase('p1', { assigned: { other: [{ id: 'o1', qty: 1, tickets: ['t2'] }] } })]),
    tickets: byId(tickets), listings: byId([listing('L1')]),
    reservations: byId([{ id: 'R1', userId: ME, listingId: 'L1', tickets: 1, confirmedAt: 0, createdAt: NOW - H }])
  });
  const [a] = T.noTickets(x);
  assert.deepEqual([a.missing, a.sold], [3, 1]);
});

test('no tickets: a counted lot goes by its numbers, a frozen one never counts', () => {
  const x = run({
    purchases: byId([
      purchase('p2', { qty: 3, assigned: { listings: { L1: 2 }, other: [{ id: 'o1', qty: 1 }] } }),
      purchase('p3', { qty: 5, frozen: true })
    ]),
    listings: byId([listing('L1')])
  });
  const [a] = T.noTickets(x);
  assert.deepEqual(a.lots, [{ code: 'W105', missing: 2, mobile: 0, sold: 0, listed: 1, exact: false }]);
  assert.match(T.message('noTickets', [a]).message, /W105 · 2 no PDF yet \(listed\)/);
  assert.equal(T.message('noTickets', [a]).title, 'Listed, no tickets yet · in 4 days');
});

test('no tickets: every ticket here, someone else\'s, no time known or the event started: nothing', () => {
  const here = four({ t1: { receivedAt: NOW }, t2: { filePath: 'a' }, t3: { fileGoneAt: NOW }, t4: { delivery: 'mobile', receivedAt: NOW } });
  assert.deepEqual(T.noTickets(run({ purchases: byId([purchase('p1')]), tickets: byId(here) })), []);
  const theirs = run({ purchases: byId([purchase('p1', { userId: THEM })]), tickets: byId(four().map(t => Object.assign(t, { userId: THEM }))) });
  assert.deepEqual(T.noTickets(theirs), []);
  const undated = run({ purchases: byId([purchase('p9', { eventKey: null, vgEventId: '555', eventTitle: 'Somebody live' })]) });
  assert.deepEqual(T.noTickets(undated), [], 'nothing to count down to');
  assert.deepEqual(T.noTickets(run({ purchases: byId([purchase('p1')]), tickets: byId(four()), now: EVENT + H })), [], 'too late to warn');
});

test('no tickets: a viagogo event nobody tracks takes its time and name from your listings on it', () => {
  const x = run({
    purchases: byId([purchase('p9', { eventKey: null, vgEventId: '777', eventTitle: 'Concert X', section: 'A1', sectorId: null, qty: 2 })]),
    listings: byId([listing('L7', { eventKey: null, vgEventId: '777', when: '2026-12-01 20:45', title: 'Concert X live', status: 'Deactivated' })])
  });
  const [a] = T.noTickets(x);
  assert.deepEqual([a.key, a.name, a.at], ['notix:vg:777:7', 'Concert X live', EVENT]);
  assert.match(T.message('noTickets', [a]).message, /\nA1 · 2 no PDF yet\n/);
});

test('reserved too long: once 48 hours have passed with no Confirm, and only yours', () => {
  const r = (id, o) => Object.assign({ id, userId: ME, listingId: 'L1', tickets: 2, seats: '5-6', confirmedAt: 0, createdAt: NOW - 49 * H }, o);
  const x = run({
    listings: byId([listing('L1')]),
    reservations: byId([r('R1'), r('R2', { createdAt: NOW - 47 * H }), r('R3', { confirmedAt: NOW - H }), r('R4', { listingId: 'gone' }), r('R5', { userId: THEM })])
  });
  const out = T.reservedLong(x);
  assert.deepEqual(out.map(a => [a.type, a.key]), [['reservedLong', 'reserved48:R1']]);
  const msg = T.message('reservedLong', out);
  assert.equal(msg.title, 'Reservation not confirmed · W105');
  assert.match(msg.message, /W105 · row 5 · listing L1 · 2 tickets · seats 5-6/);
  assert.match(msg.click, /my\.viagogo\.com\/listings\/\?search=L1/);
  assert.equal(msg.priority, 4);
});

test('take it off: a ticket sold, still on another active listing; never its own sale\'s, never one ended', () => {
  const tickets = four({ t1: { saleId: 'S1' } });
  const x = run({
    purchases: byId([purchase('p1')]), tickets: byId(tickets),
    listings: byId([listing('L1', { when: '2026-12-01 20:45' }), listing('L2'), listing('L3', { status: 'Deactivated' })]),
    sales: byId([{ id: 'S1', userId: ME, listingId: 'L1', tickets: 1 }]),
    links: [{ listingId: 'L1', ticketId: 't1' }, { listingId: 'L2', ticketId: 't1' }, { listingId: 'L3', ticketId: 't1' }]
  });
  assert.deepEqual(T.takeOff(x).map(a => a.key), ['takeoff:t1:L2']);
});

test('take it off: sold elsewhere counts too; a sale that never said which tickets puts the rest at risk (maybe)', () => {
  const tickets = four({ t1: { saleId: 'S1' } });
  const x = run({
    purchases: byId([purchase('p1', { assigned: { other: [{ id: 'o1', qty: 1, tickets: ['t2'] }] } })]),
    tickets: byId(tickets),
    listings: byId([listing('L1'), listing('L2')]),
    sales: byId([{ id: 'S1', userId: ME, listingId: 'L1', tickets: 1 }, { id: 'S2', userId: ME, listingId: 'L2', tickets: 1 }]),
    links: [{ listingId: 'L2', ticketId: 't1' }, { listingId: 'L2', ticketId: 't2' }, { listingId: 'L1', ticketId: 't3' }, { listingId: 'L2', ticketId: 't3' }]
  });
  const out = T.takeOff(x);
  assert.deepEqual(out.map(a => [a.key, a.elsewhere, a.maybe]), [['takeoff:t1:L2', false, false], ['takeoff:t2:L2', true, false], ['takeoff:t3:L1', false, true]],
    'S2 sold one of L2 and named none: t3, unsold on L2, may be it, and it is still on L1');
  const groups = T.toFix(out);
  assert.deepEqual(groups.map(g => [g.key, g.market, g.items.length]), [['L1', 'viagogo', 1], ['L2', 'viagogo', 2]], 'one push per listing to fix');
  const msg = T.message('takeOff', groups[1].items);
  assert.equal(msg.title, 'DOUBLE SALE RISK · take 2 tickets off viagogo');
  assert.equal(msg.message, [
    'Albania - Serbia · Tue 1 Dec 20:45',
    'viagogo listing L2 (Active) still has:',
    'W105 row 5 seat 1: sold on viagogo (sale S1)',
    'W105 row 5 seat 2: sold elsewhere',
    'Take them off viagogo now, then Done in the app or the popup (or Taken off here). This comes every minute until then.'
  ].join('\n'));
  assert.match(msg.click, /search=L2/, 'one listing: the button opens it');
  assert.equal(msg.priority, 5);
  assert.match(T.message('takeOff', groups[0].items).message, /\nW105 row 5 seat 3: maybe sold on viagogo \(sale S2 did not say which tickets\)\n/);
  assert.deepEqual(T.takeOff(Object.assign({}, x, { now: EVENT + 4 * H })), [], 'once the event is over there is nothing to take off');
});

test('take it off: viagogo and StubHub, both ways; StubHub is named by its number, with no link', () => {
  const tickets = four({ t1: { saleId: 'S1' }, t2: { saleId: 'sh:900' } });
  const x = run({
    purchases: byId([purchase('p1')]), tickets: byId(tickets),
    listings: byId([listing('V1', { tickets: 4 }), listing('sh:77', { tickets: 4, market: 'stubhub' })]),
    sales: byId([{ id: 'S1', userId: ME, listingId: 'V1', tickets: 1 }, { id: 'sh:900', userId: ME, listingId: 'sh:77', tickets: 1, market: 'stubhub' }]),
    links: ['t1', 't2', 't3', 't4'].flatMap(t => [{ listingId: 'V1', ticketId: t }, { listingId: 'sh:77', ticketId: t }])
  });
  const out = T.takeOff(x);
  assert.deepEqual(out.map(a => [a.key, a.market]), [['takeoff:t1:sh:77', 'stubhub'], ['takeoff:t2:V1', 'viagogo']],
    'sold on viagogo: off StubHub; sold on StubHub: off viagogo; never the listing it sold from');
  const groups = T.toFix(out);
  const onSh = groups.find(g => g.key === 'sh:77'), onV = groups.find(g => g.key === 'V1');
  assert.deepEqual([onSh.market, onV.market], ['stubhub', 'viagogo']);
  const sh = T.message('takeOff', onSh.items);
  assert.equal(sh.title, 'DOUBLE SALE RISK · take it off StubHub');
  assert.match(sh.message, /\nStubHub listing 77 \(Active\) still has:\nW105 row 5 seat 1: sold on viagogo \(sale S1\)\nTake it off StubHub now/);
  assert.deepEqual([sh.click, sh.clickLabel], ['', ''], 'no StubHub link');
  assert.match(T.message('takeOff', onV.items).message, /\nviagogo listing V1 \(Active\) still has:\nW105 row 5 seat 2: sold on StubHub \(order 900\)\n/);
  const ended = Object.assign({}, x, { listings: byId([listing('V1', { tickets: 4 }), listing('sh:77', { tickets: 4, market: 'stubhub', status: 'Deactivated' })]) });
  assert.deepEqual(T.takeOff(ended).map(a => a.key), ['takeoff:t2:V1'], 'the StubHub listing ended: that one stops');
  /* sales kept under other keys (an array, or the app's demo): found by their own id all the same */
  const listed = Object.assign({}, x, { sales: Object.values(x.sales) });
  assert.deepEqual(T.takeOff(listed).map(a => a.key), ['takeoff:t1:sh:77', 'takeoff:t2:V1'], 'never the listing a ticket sold from');
});

test('take it off, maybe: every unsold ticket of a sale that named none, until it is known which sold', () => {
  const links = ['t1', 't2', 't3', 't4'].flatMap(t => [{ listingId: 'V1', ticketId: t }, { listingId: 'sh:77', ticketId: t }]);
  const base = {
    purchases: byId([purchase('p1')]), links,
    listings: byId([listing('V1', { tickets: 4 }), listing('sh:77', { tickets: 4, market: 'stubhub' })]),
    sales: byId([{ id: 'S1', userId: ME, listingId: 'V1', tickets: 2, seats: '1-2', row: '5' }])
  };
  const x = run(Object.assign({ tickets: byId(four()) }, base));
  const out = T.takeOff(x);
  assert.deepEqual(out.map(a => [a.ticket.id, a.maybe]), [['t1', true], ['t2', true], ['t3', true], ['t4', true]], 'S1 sold 2 of 4 on viagogo, named none: all 4 may be it');
  assert.deepEqual(out.map(a => a.sales.map(s => s.id)), [['S1'], ['S1'], ['S1'], ['S1']]);
  /* a PC matches it by seats, as the app does */
  const plan = SK.stages.autoSellPlan(T.salePicks(x));
  assert.deepEqual(plan, [{ saleId: 'S1', ticketIds: ['t1', 't2'] }], 'its Seats 1-2 in row 5 name exactly two of the listing\'s tickets');
  const known = run(Object.assign({ tickets: byId(four({ t1: { saleId: 'S1' }, t2: { saleId: 'S1' } })) }, base));
  assert.deepEqual(T.takeOff(known).map(a => [a.ticket.id, a.maybe]), [['t1', false], ['t2', false]], 'known: t3 and t4 drop out, t1 and t2 are sure');
  assert.deepEqual(T.salePicks(known), [], 'a sale that names its tickets is not matched again');
  /* one named by hand of two: the other is still unknown */
  const half = run(Object.assign({ tickets: byId(four({ t3: { saleId: 'S1' } })) }, base));
  assert.deepEqual(T.takeOff(half).map(a => [a.ticket.id, a.maybe]), [['t1', true], ['t2', true], ['t3', false], ['t4', true]]);
});

test('take it off: a confirmed reservation is sold; an open one is not; a counted lot names no tickets', () => {
  const links = ['t1', 't2', 't3', 't4'].flatMap(t => [{ listingId: 'V1', ticketId: t }, { listingId: 'sh:77', ticketId: t }]);
  const r = (o) => Object.assign({ id: 'R1', userId: ME, listingId: 'V1', tickets: 2, confirmedAt: NOW - H, createdAt: NOW - 2 * H }, o);
  const base = {
    purchases: byId([purchase('p1')]), links, tickets: byId(four({ t1: { reservationId: 'R1' }, t2: { reservationId: 'R1' } })),
    listings: byId([listing('V1', { tickets: 4 }), listing('sh:77', { tickets: 4, market: 'stubhub' })])
  };
  const confirmed = T.takeOff(run(Object.assign({ reservations: byId([r()]) }, base)));
  assert.deepEqual(confirmed.map(a => [a.key, a.maybe]), [['takeoff:t1:sh:77', false], ['takeoff:t2:sh:77', false]]);
  assert.match(T.soldText(confirmed[0]), /reservation confirmed/);
  /* its sale read, not joined yet: the reservation is that sale, so the other two are not maybes */
  const read = run(Object.assign({ reservations: byId([r()]), sales: byId([{ id: 'S1', userId: ME, listingId: 'V1', tickets: 2 }]) }, base));
  assert.deepEqual(T.takeOff(read).map(a => a.ticket.id), ['t1', 't2']);
  assert.deepEqual(T.takeOff(run(Object.assign({ reservations: byId([r({ confirmedAt: 0 })]) }, base))), [], 'open: viagogo is still checking, nothing sold yet');
  const counted = run({ purchases: byId([purchase('p2', { qty: 2, assigned: { listings: { V1: 2, 'sh:77': 2 } } })]), listings: base.listings,
    sales: byId([{ id: 'S1', userId: ME, listingId: 'V1', tickets: 2 }]) });
  assert.deepEqual(T.takeOff(counted), [], 'a counted lot is not watched: it has no tickets to name');
});

test('the double-sale alarm is always on, and the top priority is its alone', () => {
  require('../core/settings.js');
  const n = SK.settings.normalize({ notify: { takeOff: { desktop: false, phone: false }, noTickets: { phone: false } } }).notify;
  assert.deepEqual(n.takeOff, { desktop: true, phone: true }, 'its switches cannot turn it off');
  assert.deepEqual(n.noTickets, { desktop: true, phone: false }, 'the others still can');
  const def = SK.settings.notifyType('takeOff');
  assert.deepEqual([def.title, def.priority, def.locked, def.tags[0]], ['Double sale risk', 5, true, 'rotating_light']);
});

test('the texts: when an event is, and how long until it', () => {
  assert.equal(T.whenText(EVENT), 'Tue 1 Dec 20:45');
  assert.equal(T.whenText(at(2026, 12, 1)), 'Tue 1 Dec', 'known only by its day');
  assert.equal(T.leftText(5 * H), 'in 5 hours');
  assert.equal(T.leftText(30 * 60000), 'in 1 hour');
  assert.equal(T.leftText(7 * DAY), 'in 7 days');
  assert.equal(T.leftText(DAY + H), 'in 1 day');
});

/* ---------------- shared tickets: teammates who bought together ---------------- */

const NAMES = { [ME]: 'Ergi', [THEM]: 'Aldo' };
const share = o => Object.assign({ id: 'g1', userId: ME, purchaseId: 'p1', members: [{ user: ME, qty: 2 }, { user: THEM, qty: 2 }], createdAt: NOW - DAY }, o);
const shared = (o = {}) => four(Object.fromEntries(['t1', 't2', 't3', 't4'].map(k => [k, Object.assign({ shareId: 'g1' }, o[k])])));
/* both list all four on viagogo and StubHub: Ergi (the buyer) VA + sh:1, Aldo VB + sh:2 */
const LISTED = byId([
  listing('VA', { tickets: 4 }), listing('sh:1', { tickets: 4, market: 'stubhub' }),
  listing('VB', { tickets: 4, userId: THEM }), listing('sh:2', { tickets: 4, market: 'stubhub', userId: THEM })
]);
const ON_ALL = ['t1', 't2', 't3', 't4'].flatMap(t => ['VA', 'sh:1', 'VB', 'sh:2'].map(l => ({ listingId: l, ticketId: t })));
const sharedRun = (over = {}) => run(Object.assign({
  purchases: byId([purchase('p1', { qty: 5 })]), tickets: byId(shared()), shares: byId([share()]), names: NAMES,
  listings: LISTED, links: ON_ALL
}, over));

test('shared: withShared puts the teammate\'s part with yours, yours first', () => {
  const x = T.withShared({
    purchases: { p9: purchase('p9') }, tickets: {}, links: [{ listingId: 'VB', ticketId: 't1' }], listings: { VA: listing('VA') }, sales: {}, reservations: {},
    shared: {
      lots: [purchase('p1', { userId: THEM })], tickets: [ticket('t1', 'p1', { userId: THEM, shareId: 'g1' })],
      links: [{ listingId: 'VB', ticketId: 't1' }, { listingId: 'VA', ticketId: 't1' }], listings: [listing('VB', { userId: THEM })],
      sales: [{ id: 'S1', userId: THEM, listingId: 'VB', tickets: 1 }], reservations: []
    }
  });
  assert.deepEqual(Object.keys(x.purchases).sort(), ['p1', 'p9']);
  assert.deepEqual(Object.keys(x.listings).sort(), ['VA', 'VB']);
  assert.equal(x.links.length, 2, 'a link in both is one link');
  assert.equal(x.sales.S1.userId, THEM);
  const plain = { purchases: { p9: purchase('p9') }, links: [] };
  assert.equal(T.withShared(plain).purchases.p9.id, 'p9', 'nothing shared: as it was');
});

test('shared: the teammate sees the shared tickets of the buyer\'s lot; the rest stay the buyer\'s; nobody else sees any', () => {
  const five = [...shared(), ticket('t5', 'p1')];
  const x = sharedRun({ tickets: byId(five), me: THEM });
  const [lot] = T.lotsOf(x);
  assert.deepEqual([lot.mine, lot.tickets.map(e => e.t.id)], [false, ['t1', 't2', 't3', 't4']]);
  assert.deepEqual(T.lotsOf(sharedRun({ tickets: byId(five) }))[0].tickets.map(e => e.t.id), ['t1', 't2', 't3', 't4', 't5'], 'the buyer sees all five');
  assert.deepEqual(T.lotsOf(sharedRun({ me: 'u-stranger' })), []);
  assert.deepEqual(T.noTickets(sharedRun({ me: THEM, now: NEAR })), [], 'no PDFs yet: the buyer\'s to chase, not the teammate\'s');
  assert.equal(T.noTickets(sharedRun({ now: NEAR })).length, 1);
});

test('shared: sold on the teammate\'s viagogo, everyone\'s other listings must come down, each told whose', () => {
  const sale = { id: 'S1', userId: THEM, listingId: 'VB', tickets: 2, market: 'viagogo', soldOn: '2026-11-27' };
  const x = sharedRun({ tickets: byId(shared({ t1: { saleId: 'S1' }, t2: { saleId: 'S1' } })), sales: byId([sale]) });
  const mine = T.takeOff(x);
  assert.deepEqual(T.toFix(mine).map(g => [g.key, g.mine, g.ownerName]), [['sh:1', true, ''], ['sh:2', false, 'Aldo'], ['VA', true, '']],
    'never the listing it sold from');
  assert.deepEqual(T.peopleOf(mine), [ME, THEM], 'the buyer and the teammate must both hear');
  const theirs = T.toFix(mine).find(g => g.key === 'sh:2');
  const msg = T.message('takeOff', theirs.items);
  assert.equal(msg.title, 'DOUBLE SALE RISK · Aldo must take 2 tickets off StubHub');
  assert.match(msg.message, /\nAldo's StubHub listing 2 \(Active\) still has:\nW105 row 5 seat 1: sold on viagogo \(sale S1\)\n/);
  assert.match(msg.message, /\nCall Aldo: them must come off StubHub now\. Done in the app or the popup \(or Taken off here\) once they are off\./);
  assert.deepEqual([msg.click, msg.priority], ['', 5], 'a teammate\'s listing opens only for them: no link');
  const own = T.message('takeOff', T.toFix(mine).find(g => g.key === 'VA').items);
  assert.match(own.message, /\nviagogo listing VA \(Active\) still has:\n/);
  assert.match(own.click, /search=VA/);
  /* the same, worked out for the teammate from the very same rows (a PC pushes it to them) */
  const forThem = T.toFix(T.takeOff(Object.assign({}, x, { me: THEM })));
  assert.deepEqual(forThem.map(g => [g.key, g.mine, g.ownerName]), [['sh:1', false, 'Ergi'], ['sh:2', true, ''], ['VA', false, 'Ergi']]);
  const both = T.message('takeOff', forThem.flatMap(g => g.items));
  assert.match(both.message, /Take yours off the other listings now, and call Ergi to take theirs off\./);
});

test('shared: sold, every member hears it once per sale, whoever sold, with the listings still holding them', () => {
  const sale = { id: 'S1', userId: THEM, listingId: 'VB', tickets: 2, market: 'viagogo', soldOn: '2026-11-27' };
  const x = sharedRun({ tickets: byId(shared({ t1: { saleId: 'S1' }, t2: { saleId: 'S1' } })), sales: byId([sale]) });
  const [a, ...rest] = T.sharedSold(x);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.key, a.seller, a.sellerName, a.market, a.maybe, a.tickets.map(t => t.id)], ['sharedsold:S1', THEM, 'Aldo', 'viagogo', false, ['t1', 't2']]);
  assert.deepEqual(a.still.map(s => [s.listing.id, s.mine]), [['VA', true], ['sh:1', true], ['sh:2', false]]);
  const msg = T.message('sharedSold', [a]);
  assert.equal(msg.title, 'SOLD · 2 shared tickets · by Aldo on viagogo');
  assert.equal(msg.priority, 5);
  assert.match(msg.message, /\nAldo: sold on viagogo \(sale S1\)\nStill on:\nviagogo listing VA \(yours\) \(Active\)\nStubHub listing 1 \(yours\) \(Active\)\nAldo's StubHub listing 2 \(Active\)\nTake yours down now, and call Aldo to take theirs down\.$/);
  const forThem = T.sharedSold(Object.assign({}, x, { me: THEM }));
  assert.equal(T.message('sharedSold', forThem).title, 'SOLD · 2 shared tickets · by you on viagogo');
  assert.deepEqual(T.sharedSold(sharedRun()), [], 'nothing sold: nothing to say');
  assert.deepEqual(T.sharedSold(Object.assign({}, x, { now: EVENT + 4 * H })), [], 'the event is over');
});

test('shared, maybe: a teammate\'s sale that named none puts every shared ticket on that listing at risk, under one key', () => {
  const sale = { id: 'S1', userId: THEM, listingId: 'VB', tickets: 2, market: 'viagogo', soldOn: '2026-11-27', seats: '1-2', row: '5' };
  const x = sharedRun({ sales: byId([sale]) });
  assert.deepEqual([...new Set(T.takeOff(x).map(a => a.maybe))], [true]);
  const [a] = T.sharedSold(x);
  assert.deepEqual([a.key, a.maybe, a.tickets.length], ['sharedsold:S1', true, 4]);
  assert.equal(T.message('sharedSold', [a]).title, 'MAYBE SOLD · 4 shared tickets · by Aldo on viagogo');
  /* the teammate's PC matches it by seats; the shared ones go through share_sell */
  assert.deepEqual(SK.stages.autoSellPlan(T.salePicks(Object.assign({}, x, { me: THEM }))), [{ saleId: 'S1', ticketIds: ['t1', 't2'] }]);
  assert.deepEqual(T.salePicks(x), [], 'the buyer\'s PC matches only the buyer\'s own sales');
  /* it named tickets the buyer cannot see (the teammate's own): the database says how many */
  const theirOwn = sharedRun({ sales: byId([Object.assign({}, sale, { named: 2 })]) });
  assert.deepEqual(T.takeOff(theirOwn), [], 'not a maybe');
  assert.deepEqual(T.sharedSold(theirOwn), []);
  const before = sharedRun({ sales: byId([Object.assign({}, sale, { soldOn: '2026-11-20' })]) });
  assert.deepEqual(T.sharedSold(before), [], 'a sale from before the share was made is not one of them');
});

test('shared: sold elsewhere by the teammate, and a confirmed reservation, each heard once', () => {
  const lot = purchase('p1', { qty: 5, assigned: { other: [{ id: 'o1', qty: 1, tickets: ['t3'], by: THEM, at: NOW }] } });
  const x = sharedRun({ purchases: byId([lot]), tickets: byId(shared({ t4: { reservationId: 'R1' } })),
    reservations: byId([{ id: 'R1', userId: THEM, listingId: 'VB', tickets: 1, confirmedAt: NOW - H, createdAt: NOW - 2 * H }]) });
  const out = T.sharedSold(x);
  assert.deepEqual(out.map(a => [a.key, a.seller, a.market]), [['sharedsold:other:o1', THEM, 'elsewhere'], ['sharedsold:res:R1', THEM, 'viagogo']]);
  assert.equal(T.message('sharedSold', [out[0]]).title, 'SOLD · 1 shared ticket · by Aldo elsewhere');
  assert.match(T.message('sharedSold', [out[1]]).message, /Aldo: sold on viagogo \(reservation confirmed\)/);
});

test('shared tickets sold: always on, at the top priority', () => {
  require('../core/settings.js');
  const n = SK.settings.normalize({ notify: { sharedSold: { desktop: false, phone: false } } }).notify;
  assert.deepEqual(n.sharedSold, { desktop: true, phone: true });
  const def = SK.settings.notifyType('sharedSold');
  assert.deepEqual([def.priority, def.locked, def.tags[0]], [5, true, 'rotating_light']);
});

test('take it off, H5: a StubHub listing read down to no more than its unsold tickets no longer has the sold one; viagogo is as before', () => {
  const tickets = four({ t1: { saleId: 'S1' }, t2: { saleId: 'sh:900' } });
  const x = (sh, v) => run({
    purchases: byId([purchase('p1')]), tickets: byId(tickets),
    listings: byId([listing('V1', { tickets: v }), listing('sh:77', { tickets: sh, market: 'stubhub' })]),
    sales: byId([{ id: 'S1', userId: ME, listingId: 'V1', tickets: 1 }, { id: 'sh:900', userId: ME, listingId: 'sh:77', tickets: 1, market: 'stubhub' }]),
    links: ['t1', 't2', 't3', 't4'].flatMap(t => [{ listingId: 'V1', ticketId: t }, { listingId: 'sh:77', ticketId: t }])
  });
  assert.deepEqual(T.takeOff(x(2, 4)).map(a => a.key), ['takeoff:t2:V1'], 'StubHub lists 2: just t3 and t4, the unsold ones: lowered, it stops');
  assert.deepEqual(T.takeOff(x(3, 4)).map(a => a.key), ['takeoff:t1:sh:77', 'takeoff:t2:V1'], '3 is more than the 2 unsold: one sold may still be on it');
  assert.deepEqual(T.takeOff(x(4, 2)).map(a => a.key), ['takeoff:t1:sh:77', 'takeoff:t2:V1'], 'the viagogo count never stops it: a read of viagogo says Sold');
  assert.deepEqual(T.takeOff(x(null, 4)).map(a => a.key), ['takeoff:t1:sh:77', 'takeoff:t2:V1'], 'no count known: still the alarm');
});
