/* Run with:  node --test tests/
 *
 * Ticket statuses: one per ticket, worked out from what is recorded; a
 * status set by hand holds until the facts move; when an event is over.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/viagogo.js');
require('../core/profit.js');
require('../core/sales.js');
const SK = require('../core/stages.js');
const S = SK.stages;

const H = 3600000;
/* local times, as the PCs and phones read them */
const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const EVENT = at(2026, 11, 20, 20, 45);
const BEFORE = at(2026, 11, 20, 12);
const AFTER = EVENT + 4 * H;
const getPaid = { id: 'S1', status: 'Get Paid' };
const complete = { id: 'S2', status: 'Complete' };

test('the stages, in order, with the Purchased group', () => {
  assert.deepEqual(S.KEYS, ['awaiting_tickets', 'ready', 'listed', 'reserved', 'sold', 'awaiting_payout', 'paid_out', 'to_pass_on', 'done', 'sold_elsewhere', 'unsold']);
  assert.deepEqual(S.MONEY, ['sold', 'awaiting_payout', 'paid_out', 'to_pass_on', 'done']);
  assert.deepEqual(S.keysOf('purchased'), ['awaiting_tickets', 'ready']);
  assert.deepEqual(S.keysOf('listed'), ['listed']);
  assert.deepEqual(S.keysOf('nope'), []);
  assert.equal(S.label('paid_out'), 'Paid out');
  assert.equal(S.tone('unsold'), 'bad');
});

test('an event is over 3 hours after it starts; one known only by its day, when that day ends', () => {
  assert.equal(S.overAt(EVENT), EVENT + 3 * H);
  assert.equal(S.isOver(EVENT, EVENT + 3 * H - 1), false);
  assert.equal(S.isOver(EVENT, EVENT + 3 * H), true);
  const day = at(2026, 11, 20);
  assert.equal(S.overAt(day), at(2026, 11, 21), 'midnight = no time known: over at the end of the day');
  assert.equal(S.isOver(day, at(2026, 11, 20, 23, 59)), false);
  assert.equal(S.overAt(null), null);
  assert.equal(S.isOver(0, AFTER), false, 'no time: never over');
});

test('a sale\'s money: sold, awaiting payout after the event, paid out on Complete, done in a deposit', () => {
  assert.equal(S.saleStage(getPaid, { eventAt: EVENT, now: BEFORE }), 'sold');
  assert.equal(S.saleStage(getPaid, { eventAt: EVENT, now: AFTER }), 'awaiting_payout');
  assert.equal(S.saleStage(getPaid, { eventAt: null, now: AFTER }), 'sold', 'no event time: stays sold');
  assert.equal(S.saleStage(complete, { eventAt: EVENT, now: BEFORE }), 'paid_out', 'viagogo\'s word wins over the clock');
  assert.equal(S.saleStage(getPaid, { eventAt: EVENT, now: BEFORE, deposited: true }), 'done', 'a deposit is the last word');
});

test('a ticket\'s status, worked out from the furthest fact', () => {
  const st = f => S.ticketStatus(Object.assign({ eventAt: EVENT, now: BEFORE }, f)).key;
  assert.equal(st({ received: false }), 'awaiting_tickets');
  assert.equal(st({ received: true }), 'ready');
  assert.equal(st({ received: true, listed: true }), 'listed');
  assert.equal(st({ received: true, listed: true, reserved: true }), 'reserved');
  assert.equal(st({ received: true, reserved: 'open', unsold: true }), 'reserved', 'a buyer still being checked after the event: still reserved');
  assert.equal(st({ received: true, reserved: 'confirmed' }), 'sold', 'confirmed: sold at once, before its sale is read');
  assert.equal(st({ received: true, reserved: 'confirmed', now: AFTER }), 'awaiting_payout');
  assert.equal(st({ received: true, sold: true, sale: getPaid }), 'sold');
  assert.equal(st({ received: true, sold: true, sale: getPaid, now: AFTER }), 'awaiting_payout');
  assert.equal(st({ received: true, sold: true, sale: complete, now: AFTER }), 'paid_out');
  assert.equal(st({ received: true, sold: true, sale: complete, deposited: true }), 'done');
  assert.equal(st({ received: true, sold: true, sale: null }), 'sold', 'a sale not read yet: still sold');
  assert.equal(st({ received: true, elsewhere: { lek: null } }), 'sold_elsewhere');
  assert.equal(st({ received: true, elsewhere: { lek: 9000 } }), 'done', 'what it brought is known');
  assert.equal(st({ received: true, unsold: true }), 'unsold');
});

test('badges: no PDF yet while it is on sale or sold; take it off', () => {
  const b = f => S.ticketStatus(Object.assign({ eventAt: EVENT, now: BEFORE }, f)).badges;
  assert.deepEqual(b({ received: false }), [], 'awaiting tickets says it already');
  assert.deepEqual(b({ received: false, listed: true }), ['no_pdf']);
  assert.deepEqual(b({ received: false, sold: true, sale: getPaid }), ['no_pdf']);
  assert.deepEqual(b({ received: false, sold: true, sale: getPaid, now: AFTER }), [], 'the event is over: too late to matter');
  assert.deepEqual(b({ received: true, sold: true, sale: getPaid, takeOff: true }), ['take_off']);
  assert.deepEqual(b({ received: false, listed: true, delivery: 'mobile' }), ['not_received'], 'a mobile-transfer ticket is not received, not missing a PDF');
  assert.deepEqual(S.DELIVERY.map(d => d.key), ['pdf', 'mobile']);
});

test('a status set by hand holds while the facts stay as they were, then goes', () => {
  const pinned = S.ticketStatus({ received: true, listed: true, pin: 'sold', pinnedOver: 'listed', now: BEFORE });
  assert.deepEqual([pinned.key, pinned.worked, pinned.pinned, pinned.stalePin], ['sold', 'listed', true, false]);
  const moved = S.ticketStatus({ received: true, sold: true, sale: getPaid, eventAt: EVENT, pin: 'sold', pinnedOver: 'listed', now: BEFORE });
  assert.deepEqual([moved.key, moved.pinned, moved.stalePin], ['sold', false, true], 'the sale came: the facts reached it, the pin goes');
  const back = S.ticketStatus({ received: true, pin: 'sold', pinnedOver: 'listed', now: BEFORE });
  assert.deepEqual([back.key, back.stalePin], ['ready', true], 'taken off the listing: the facts went the other way, the pin goes too');
  const behind = S.ticketStatus({ received: true, sold: true, sale: complete, pin: 'awaiting_payout', pinnedOver: 'paid_out', now: AFTER });
  assert.deepEqual([behind.key, behind.pinned], ['awaiting_payout', true], 'a pin can hold a ticket back (viagogo says paid, nothing came)');
  assert.equal(S.ticketStatus({ received: true, pin: 'nonsense', pinnedOver: 'ready' }).key, 'ready', 'an unknown pin is ignored');
});

test('a ticket has come: its PDF (even one deleted since), or a mobile transfer said received', () => {
  assert.equal(S.isReceived({ filePath: 'u/p/1.pdf' }), true);
  assert.equal(S.isReceived({ fileGoneAt: 1 }), true, 'deleted 7 days after its event: it still came');
  assert.equal(S.isReceived({ receivedAt: 1 }), true);
  assert.equal(S.isReceived({ delivery: 'mobile', filePath: 'u/p/1.pdf' }), false, 'a mobile transfer comes when you say so');
  assert.equal(S.isReceived({ delivery: 'mobile', receivedAt: 1 }), true);
  assert.equal(S.isReceived({}), false);
  assert.equal(S.isReceived(null), false);
});

test('when an event is, read from text: viagogo dates, month first, the coming year', () => {
  const now = at(2026, 11, 27, 12);
  assert.equal(S.eventTime('Shqiperi - Finlande - November 12, 2026, 8:45 PM - Air Albania Stadium', now), at(2026, 11, 12, 20, 45));
  assert.equal(S.eventTime('2026-12-01 20:45', now), at(2026, 12, 1, 20, 45));
  assert.equal(S.eventTime('Sat 14 Nov', now), at(2026, 11, 14), 'no year: this year, two weeks past');
  assert.equal(S.eventTime('Mon 5 Jan', now), at(2027, 1, 5), 'more than 60 days past: next year');
  assert.equal(S.eventTime('Senidah Cair', now), null);
  assert.equal(S.infoTime({ date: '2026-12-01', time: '19:00' }), at(2026, 12, 1, 19));
  assert.equal(S.infoTime({ date: '2026-12-01' }), at(2026, 12, 1), 'the day alone: midnight');
  assert.equal(S.infoTime({}), null);
});

test('when each tracked event is: its title first, else your first listing or sale on it with a date', () => {
  const now = at(2026, 11, 27, 12);
  const events = [
    { key: 'a', title: 'Shqiperi - Finlande - November 12, 2026, 8:45 PM', date: '' },
    { key: 'b', title: 'Senidah Cair', date: '' },
    { key: 'c', title: 'Nobody listed', date: '' }
  ];
  const dated = [
    { eventKey: 'a', userId: 'me', when: '2026-11-13 21:00' },
    { eventKey: 'b', userId: 'me', when: '' },
    { eventKey: 'b', userId: 'me', when: '2026-12-05 20:00' },
    { eventKey: 'c', userId: 'them', when: '2026-12-06 20:00' }
  ];
  assert.deepEqual(S.eventTimes(events, dated, 'me', now), { a: at(2026, 11, 12, 20, 45), b: at(2026, 12, 5, 20) },
    'a teammate\'s listing says nothing about yours');
});

test('Posttick Istanbul: 12/15/2026 is 15 December, at the time the page states', () => {
  const now = at(2026, 11, 29, 12);
  const ev = { key: 'i', title: 'Max Amini - 12/15/2026 - Istanbul - Turkey' };
  assert.deepEqual(S.eventTimes([Object.assign({ date: '2026-12-15 19:30' }, ev)], [], 'me', now), { i: at(2026, 12, 15, 19, 30) });
  assert.deepEqual(S.eventTimes([Object.assign({ date: '' }, ev)], [], 'me', now), { i: at(2026, 12, 15) }, 'the day alone, before the page was read');
  assert.equal(S.eventTime('Max Amini - 12/15/2026 - Istanbul - Turkey', now), at(2026, 12, 15));
});

test('counts add up', () => {
  assert.deepEqual(S.addCounts([{ listed: 2, sold: 1 }, { listed: 1, unsold: 0 }, null]), { listed: 3, sold: 1 });
});

/* which tickets a sale took (the app matched them alone at first; a PC does too now) */
test('viagogo\'s Seats, as written', () => {
  assert.deepEqual(S.parseSeats('1-4'), ['1', '2', '3', '4']);
  assert.deepEqual(S.parseSeats('Seats 1 - 3'), ['1', '2', '3']);
  assert.deepEqual(S.parseSeats('1, 2, 03'), ['1', '2', '3']);
  assert.deepEqual(S.parseSeats('12 to 13'), ['12', '13']);
  assert.deepEqual(S.parseSeats('A1-A3'), ['A1', 'A2', 'A3']);
  assert.deepEqual(S.parseSeats('7; 9 and 11'), ['7', '9', '11']);
  assert.deepEqual(S.parseSeats(''), []);
  assert.deepEqual(S.parseSeats(null), []);
  assert.deepEqual(S.parseSeats('1-400'), [], 'a range that long is not seats');
  assert.deepEqual(S.parseSeats('A1-B3'), []);
  assert.equal(S.seatKey(' a-01 '), 'A01', 'letters kept, case folded');
  assert.equal(S.seatKey('007'), '7');
  assert.equal(S.seatKey(undefined), '');
});

test('a sale is matched when its Seats name exactly its tickets, in its row', () => {
  const entry = (id, seat, row = 'O') => ({ ticket: { id, seat, row, saleId: null } });
  const candidates = [entry('t1', '1'), entry('t2', '2'), entry('t3', '3'), entry('t4', '4'), entry('t5', '3', 'P')];
  const pick = (s, extra = {}) => Object.assign({ sale: Object.assign({ id: 'S', tickets: 2, row: 'O' }, s), matched: 0, candidates }, extra);
  assert.deepEqual(S.autoSellPlan([pick({ seats: '3-4' })]), [{ saleId: 'S', ticketIds: ['t3', 't4'] }]);
  assert.deepEqual(S.autoSellPlan([pick({ seats: '3-4', row: '' })]), [], 'no row: seat 3 is in two rows, ask');
  assert.deepEqual(S.autoSellPlan([pick({ seats: '3' })]), [], 'Seats name 1, the sale took 2: ask');
  assert.deepEqual(S.autoSellPlan([pick({ seats: '' })]), [], 'no Seats: ask');
  assert.deepEqual(S.autoSellPlan([pick({ seats: '8-9' })]), [], 'not on this listing: ask');
  assert.deepEqual(S.autoSellPlan([pick({ seats: '3-4' }, { matched: 1 })]), [], 'one already picked by hand: left alone');
});

test('sold for someone else: To pass on once its money is in the bank, Done once it is handed over (2026-12-05)', () => {
  const held = { forOther: true, handed: false };
  assert.equal(S.saleStage(getPaid, { eventAt: EVENT, now: BEFORE, held }), 'sold', 'not in the bank yet: as any sale');
  assert.equal(S.saleStage(complete, { eventAt: EVENT, now: BEFORE, held }), 'paid_out');
  assert.equal(S.saleStage(complete, { eventAt: EVENT, now: BEFORE, deposited: true, held }), 'to_pass_on', 'in the bank of the seller, not handed over');
  assert.equal(S.saleStage(complete, { eventAt: EVENT, now: BEFORE, deposited: true, held: { forOther: true, handed: true } }), 'done', 'handed over: done');
  assert.equal(S.saleStage(complete, { eventAt: EVENT, now: BEFORE, deposited: true, held: { forOther: false } }), 'done', 'the seller keeps it: done as before');
  const st = f => S.ticketStatus(Object.assign({ eventAt: EVENT, now: BEFORE, received: true }, f)).key;
  assert.equal(st({ sold: true, sale: complete, deposited: true, held }), 'to_pass_on', 'a ticket sold for someone');
  assert.equal(st({ elsewhere: { lek: 9000 }, held }), 'to_pass_on', 'sold outside viagogo for someone, its lek known');
  assert.equal(st({ elsewhere: { lek: 9000 }, held: { forOther: true, handed: true } }), 'done');
  assert.equal(st({ elsewhere: {}, held }), 'sold_elsewhere', 'what it brought not known yet');
  assert.equal(S.label('to_pass_on'), 'To pass on');
  const pinned = S.ticketStatus({ received: true, sold: true, sale: complete, deposited: true, held, pin: 'done', pinnedOver: 'to_pass_on', now: BEFORE });
  assert.equal(pinned.key, 'done', 'it can be pinned by hand, like any status');
});

/* the minimum profit locks once its event is over (docs/plans/min-profit.md M6),
 * by the same clock as Awaiting payout */
test('eventOver: a hand-made event\'s day, a site event\'s date, else the listing\'s own when', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const E = SK.stages.eventOver;
  assert.equal(E({ key: 'a', startsOn: '2026-11-14' }, '', now), true);
  assert.equal(E({ key: 'b', date: '14.11.2026 20:45', title: 'x' }, '', now), true);
  assert.equal(E({ key: 'c', date: '14.12.2026 20:45', title: 'x' }, '', now), false);
  assert.equal(E(null, 'Sat, 14 Nov 2026 • 8:45 PM', now), true);
  assert.equal(E(null, '', now), false, 'nothing known: never over');
});
