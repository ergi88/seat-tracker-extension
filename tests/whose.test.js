/* Run with:  node --test tests/
 *
 * Selling for someone else (core/whose.js, docs/plans/selling-for-others.md):
 * whose a ticket's money is, most specific first; which tickets a sale took
 * (the app's own rule, lib/lots.js); each sale's and listing's part; what is
 * owed, handed over and still owed.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/viagogo.js');
require('../core/profit.js');
require('../core/sales.js');
require('../core/stages.js');
const SK = require('../core/whose.js');
const W = SK.whose;

const A = 'user-a', B = 'user-b', C = 'user-c';
const lot = (id, o) => Object.assign({ id, userId: A, qty: 4, boughtOn: '2026-11-01', createdAt: 1, assigned: {}, forUser: null, forName: '' }, o);
const ticket = (id, lotId, page, o) => Object.assign({ id, userId: A, purchaseId: lotId, page, saleId: null, reservationId: null, forUser: null, forName: '' }, o);
const listing = (id, o) => Object.assign({ id, userId: A, status: 'Active', tickets: 4, forUser: null, forName: '' }, o);
const sale = (id, o) => Object.assign({ id, userId: A, listingId: null, tickets: 2, soldOn: '2026-11-10', forUser: null, forName: '' }, o);
const links = (listingId, ids) => ids.map(ticketId => ({ listingId, ticketId }));

test('marks: a ticket\'s own mark, "mine" over its lot\'s, else its lot\'s', () => {
  const p = lot('p1', { forUser: B });
  assert.deepEqual(W.whoOfTicket(ticket('t1', 'p1', 1), p), { user: B }, 'no mark of its own: its lot\'s');
  assert.equal(W.whoOfTicket(ticket('t2', 'p1', 2, { forUser: A }), p), null, '"mine" beats the lot\'s mark');
  assert.deepEqual(W.whoOfTicket(ticket('t3', 'p1', 3, { forName: ' Uncle  Tom ' }), p), { name: 'Uncle Tom' }, 'its own mark, a name, tidied');
  assert.equal(W.whoOfTicket(ticket('t4', 'p9', 1), lot('p9')), null, 'no mark anywhere: the seller\'s own');
  assert.equal(W.markOf(ticket('t5', 'p1', 1, { forUser: A })), 'mine');
  assert.deepEqual(W.fieldsOf('mine', A), { forUser: A, forName: '' });
  assert.deepEqual(W.fieldsOf({ name: '  Tom ' }), { forUser: null, forName: 'Tom' });
  assert.deepEqual(W.fieldsOf(null), { forUser: null, forName: '' });
});

test('outside names: one person whatever the case and the spaces; the names used before, once each', () => {
  assert.equal(W.keyOf({ name: 'Uncle Tom' }), 'n:uncletom', 'the database\'s mark_key');
  assert.ok(W.same({ name: 'uncle  tom' }, { name: 'UncleTom' }));
  assert.equal(W.keyOf({ user: B }), B);
  assert.equal(W.keyOf(null), '');
  assert.deepEqual(W.namesUsed([lot('a', { forName: 'Tom' }), sale('b', { forName: 'tom' }), listing('c', { forName: 'Ana B' }), lot('d', { forUser: B })]), ['Ana B', 'Tom']);
  assert.equal(W.labelOf({ user: B }, { [B]: 'Ana' }), 'Ana');
  assert.equal(W.labelOf({ user: 'gone' }, { [B]: 'Ana' }), 'a former teammate', 'someone no longer on the team');
  assert.equal(W.tagOf({ name: 'Tom' }), 'for Tom');
});

test('a mixed sale: the tickets it named, each whose it is', () => {
  const p = lot('p1', { forUser: B });
  const tickets = [ticket('t1', 'p1', 1, { saleId: 's1' }), ticket('t2', 'p1', 2, { saleId: 's1', forUser: A }), ticket('t3', 'p1', 3), ticket('t4', 'p1', 4)];
  const x = { purchases: [p], tickets, links: links('l1', ['t1', 't2', 't3', 't4']), listings: [listing('l1', { tickets: 2 })], sales: [sale('s1', { listingId: 'l1' })] };
  const parts = W.partsAll(x);
  const s1 = parts.sales.s1;
  assert.equal(s1.total, 2);
  assert.equal(s1.ownUnits, 1);
  assert.equal(s1.own, 0.5);
  assert.deepEqual(s1.parts.map(q => [q.key, q.units, q.frac]), [[B, 1, 0.5]]);
  /* viagogo now lists its 2 unsold tickets, both Ana's */
  assert.deepEqual([parts.listings.l1.total, parts.listings.l1.own], [2, 0]);
});

test('a sale that has not said which tickets it took: its listing\'s unsold ones in page order, oldest lot first', () => {
  const older = lot('p0', { boughtOn: '2026-10-01' });
  const p = lot('p1', { forUser: B });
  const tickets = [ticket('t1', 'p1', 1), ticket('t2', 'p1', 2), ticket('o1', 'p0', 1), ticket('o2', 'p0', 2)];
  const x = { purchases: [p, older], tickets, links: links('l1', ['t1', 't2', 'o1', 'o2']), listings: [listing('l1')], sales: [sale('s1', { listingId: 'l1', tickets: 3 })] };
  const a = W.allocate(x);
  assert.deepEqual(a.sales.s1.tickets.map(t => t.id), ['o1', 'o2', 't1'], 'the older lot\'s first, then page order');
  const part = W.partsAll(x).sales.s1;
  assert.deepEqual([part.ownUnits, part.parts[0].units], [2, 1]);
  /* a reservation holds the next one, so the listing lists one */
  const res = { id: 'r1', listingId: 'l1', tickets: 1, createdAt: 1, confirmedAt: 0 };
  const b = W.allocate(Object.assign({}, x, { reservations: [res] }));
  assert.deepEqual(b.listings.l1.tickets.map(t => t.id), [], 'the 4th is held for the buyer viagogo is checking');
});

test('what Ana sees of it (useNamed): a ticket the sale named that she cannot see fills its place, so none of hers is guessed for it', () => {
  /* A's sale of 2 named t1 (A's, not in Ana's view) and t3 (Ana's); t4, Ana's, is still listed */
  const p = lot('p1', { qty: 4 });
  const seen = [ticket('t3', 'p1', 3, { saleId: 's1', forUser: B }), ticket('t4', 'p1', 4, { forUser: B })];
  const x = { purchases: [p], tickets: seen, links: links('l1', ['t3', 't4']), listings: [listing('l1', { tickets: 1 })], sales: [sale('s1', { listingId: 'l1', named: 2 })] };
  const blind = W.partsAll(x).sales.s1;
  assert.deepEqual([blind.parts[0].units, blind.ownUnits], [2, 0], 'without it, t4 is guessed for the ticket she cannot see');
  const a = W.allocate(Object.assign({ useNamed: true }, x));
  assert.deepEqual([a.sales.s1.tickets.map(t => t.id), a.sales.s1.hidden, a.sales.s1.rest], [['t3'], 1, 0]);
  const part = W.partsAll(Object.assign({ useNamed: true }, x)).sales.s1;
  assert.deepEqual([part.total, part.parts[0].key, part.parts[0].units, part.ownUnits], [2, B, 1, 1], 'half of it is hers');
  assert.deepEqual(a.listings.l1.tickets.map(t => t.id), ['t4'], 'and t4 is still listed');
});

test('no lot behind it: the sale\'s mark, else its listing\'s; a sale with its own mark beats its listing\'s', () => {
  const x = {
    purchases: [], tickets: [], links: [],
    listings: [listing('l1', { forName: 'Uncle Tom', tickets: 2 }), listing('l2', { tickets: 2 })],
    sales: [sale('s1', { listingId: 'l1' }), sale('s2', { listingId: 'l1', forUser: C }), sale('s3', { listingId: 'l2' }), sale('s4', { forUser: B, tickets: null })]
  };
  const parts = W.partsAll(x);
  assert.deepEqual(parts.sales.s1.parts.map(q => q.key), ['n:uncletom'], 'the listing\'s mark');
  assert.deepEqual(parts.sales.s2.parts.map(q => q.key), [C], 'the sale\'s own mark wins');
  assert.equal(parts.sales.s3, undefined, 'no mark: all the seller\'s');
  assert.deepEqual([parts.sales.s4.total, parts.sales.s4.own], [1, 0], 'no number of tickets: its mark has it all');
  assert.deepEqual([parts.listings.l1.total, parts.listings.l1.own], [2, 0], 'what the listing lists, all Uncle Tom\'s');
});

test('counted lots (no tickets yet): put on a sale by hand, or on its listing, their mark covers what came off them', () => {
  const p = lot('p1', { forUser: B, qty: 3, assigned: { listings: { l1: 3 } } });
  const q = lot('p2', { qty: 2, assigned: { sales: { s9: 1 } } });
  const x = { purchases: [p, q], tickets: [], links: [], listings: [listing('l1', { tickets: 1 })], sales: [sale('s1', { listingId: 'l1', tickets: 2 }), sale('s9', { tickets: 2 })] };
  const a = W.allocate(x);
  assert.deepEqual(a.sales.s1.lots.map(z => [z.lot.id, z.qty]), [['p1', 2]]);
  assert.deepEqual(a.sales.s9.lots.map(z => [z.lot.id, z.qty]), [['p2', 1]]);
  assert.equal(a.sales.s9.rest, 1, 'what no lot covers');
  const parts = W.partsAll(x);
  assert.equal(parts.sales.s1.own, 0, 'off Ana\'s lot: hers');
  assert.equal(parts.sales.s9, undefined, 'off the seller\'s own lot: theirs');
  assert.deepEqual([a.listings.l1.lots[0].qty, parts.listings.l1.own], [1, 0], 'the one left listed, Ana\'s too');
});

test('a share of the money: a sale\'s totals, a listing\'s total and tickets (per ticket stays)', () => {
  const m = { missing: null, payoutL: 30000, costL: 20000, profitL: 10000, winRate: 1.5, deposited: true };
  assert.deepEqual(W.saleShare(m, 0.25), Object.assign({}, m, { payoutL: 7500, costL: 5000, profitL: 2500 }));
  const lm = { missing: null, tickets: 4, payoutL: 9000, costL: 6000, perTicket: 3000, total: 12000 };
  assert.deepEqual(W.listingShare(lm, { own: 0.5 }), Object.assign({}, lm, { tickets: 2, total: 6000 }));
  assert.equal(W.listingShare(lm, null), lm, 'no part: all of it');
  assert.equal(W.partTag({ parts: [{ who: { user: B } }, { who: { name: 'Tom' } }] }, { [B]: 'Ana' }), 'for Ana and Tom');
});

test('the money owed: final from the deposit, estimates at today\'s rate, the fee, too much or still owed', () => {
  const p = lot('p1', { forUser: B, qty: 4, assigned: { other: [{ id: 'o1', qty: 1, tickets: ['t4'], lek: 5000 }] } });
  const tickets = [ticket('t1', 'p1', 1, { saleId: 's1' }), ticket('t2', 'p1', 2, { saleId: 's1', forUser: A }), ticket('t3', 'p1', 3, { saleId: 's2' }), ticket('t4', 'p1', 4)];
  const x = { purchases: [p], tickets, links: [], listings: [], sales: [sale('s1', { soldOn: '2026-11-10' }), sale('s2', { tickets: 1, soldOn: '2026-11-12' })] };
  const a = W.allocate(x);
  const parts = W.partsAll(x);
  const sales = [
    { id: 's1', soldOn: '2026-11-10', part: parts.sales.s1, money: { payoutL: 20000, deposited: true } },
    { id: 's2', soldOn: '2026-11-12', part: parts.sales.s2, money: { payoutL: 9000, deposited: false } }
  ];
  const items = W.itemsOf({ sales, lots: [p], otherTickets: a.other });
  assert.deepEqual(items.map(i => [i.ref, i.key, i.units, Math.round(i.lek), i.final]), [
    ['o:p1:o1', B, 1, 5000, true], ['s:s1', B, 1, 10000, true], ['s:s2', B, 1, 9000, false]
  ], 'oldest first: the ticket sold outside viagogo (dated by its lot), half of s1 (final), s2 at today\'s rate (an estimate)');
  let [row] = W.owedOf({ items, handovers: [] });
  assert.deepEqual([row.key, Math.round(row.itemsL), Math.round(row.finalL), Math.round(row.estimateL), row.final, row.status], [B, 24000, 15000, 9000, false, 'owed']);
  const draft = W.draftOf(row, 200);
  assert.deepEqual([draft.refs.length, draft.amountAll], [3, 23800], 'a new handover covers every open item, less the fee');
  const h = { id: 'h1', toUser: B, givenOn: '2026-11-20', amountAll: 14800, feeAll: 200, items: [{ ref: 's:s1', toKey: B }, { ref: 'o:p1:o1', toKey: B }] };
  [row] = W.owedOf({ items, handovers: [h] });
  assert.deepEqual([Math.round(row.handedL), row.feeL, Math.round(row.owedL), row.open.map(i => i.ref)], [14800, 200, 9000, ['s:s2']], 'still owed what is not handed over');
  assert.ok(row.items.find(i => i.ref === 's:s1').handover === h);
  const more = Object.assign({}, h, { amountAll: 24000 });
  [row] = W.owedOf({ items: items.filter(i => i.ref !== 's:s2'), handovers: [more] });
  assert.deepEqual([row.final, row.status, Math.round(row.owedL)], [true, 'over', -9200], 'too much handed over, once everything is final');
  /* someone outside the team: a handover to them by name, whatever its case */
  const tom = W.owedOf({ items: [{ ref: 's:x', key: 'n:uncletom', who: { name: 'Uncle Tom' }, lek: 100, final: true }], handovers: [{ id: 'h2', toName: 'uncle tom', amountAll: 100, feeAll: 0, items: [{ ref: 's:x', toKey: 'n:uncletom' }] }] });
  assert.deepEqual([tom.length, tom[0].status, tom[0].who.name], [1, 'settled', 'Uncle Tom']);
});

test('To pass on reads "With Ana" for the one it is held for', () => {
  assert.equal(W.stageLabel('to_pass_on', 'Ana'), 'With Ana');
  assert.equal(W.stageLabel('to_pass_on'), 'To pass on');
  assert.equal(W.stageLabel('done', 'Ana'), 'Done');
});
