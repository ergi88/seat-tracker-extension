/* Run with:  node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/registry.js');
const SK = require('../core/profit.js');
require('../sites/ebileta.js');
const P = SK.profit;

const near = (a, b, d) => assert.ok(Math.abs(a - b) < (d || 0.01), `${a} ≉ ${b}`);

test('money as the sites write it', () => {
  assert.deepEqual(P.parseMoney('$84.00'), { amount: 84, currency: 'USD' });
  assert.deepEqual(P.parseMoney('$453.60'), { amount: 453.6, currency: 'USD' });
  assert.deepEqual(P.parseMoney('Recommended price: $52'), { amount: 52, currency: 'USD' });
  assert.deepEqual(P.parseMoney('Lekë1,045.00'), { amount: 1045, currency: 'ALL' });
  assert.deepEqual(P.parseMoney('1.045,00 €'), { amount: 1045, currency: 'EUR' });
  assert.deepEqual(P.parseMoney('2 400 RSD'), { amount: 2400, currency: 'RSD' });
  assert.equal(P.parseNumber('84,50'), 84.5);
  assert.equal(P.parseNumber('1,045'), 1045);
});

test('a price box takes a comma or a dot, typed or pasted', () => {
  assert.equal(P.typedNumber('12,5'), '12.5');
  assert.equal(P.typedNumber('12,'), '12.');
  assert.equal(P.typedNumber(',5'), '.5');
  assert.equal(P.typedNumber('1.2.5'), '1.25');
  assert.equal(P.typedNumber('1,2.5'), '1.25');
  assert.equal(P.typedNumber('84.00'), '84.00');
  assert.equal(P.typedNumber(' $84a '), '84');
  assert.equal(P.typedNumber('-3'), '3');
  assert.equal(P.typedNumber(''), '');
  assert.equal(P.typedNumber(null), '');
  assert.equal(P.typedNumber('1.045,50', true), '1045.5');
  assert.equal(P.typedNumber('1,045.50', true), '1045.5');
  assert.equal(P.typedNumber('84,50', true), '84.5');
  assert.equal(P.typedNumber('abc', true), '');
});

test('eBileta price block, in the seat page and as page text', () => {
  const block = `<div class="tabprezzi" id="ordine-0">
      <div class="colore-ordine" style="background: #FF0000;"></div>
      <h2>Tribuna N105</h2>
      <div class="prezzi">Rates from Lekë1,045.00 to Lekë1,500.00</div>
      <button class="testo stretto" onclick="showDialog('dettaglio-ordine-0')">Detail</button>
    </div>`;
  assert.deepEqual(P.priceRange('Rates from Lekë1,045.00 to Lekë1,045.00', 'ALL'), { min: 1045, max: 1045, currency: 'ALL' });
  const html = `<html>${block}<script>var posti = [ [101, true, 10, 20, 8, 0, 'TRIBUNA N105 Rreshti 1 Vendi 1', '1', 7] ];</script></html>`;
  const parsed = SK.ebileta.parseSeats(html);
  assert.equal(parsed.seats.length, 1);
  assert.deepEqual(parsed.price, { min: 1045, max: 1500, currency: 'ALL' });
  assert.equal(SK.ebileta.parseSeats('<html>var posti = [ ];</html>').price, null);
});

test('rates: the day it was read, else the closest earlier day; manual rates win for today only', () => {
  const fx = { '2026-09-15': { USD: 80 }, '2026-09-17': { USD: 83.36, EUR: 97.5 } };
  const NOW = Date.parse('2026-09-17T15:00:00Z');
  assert.deepEqual(P.pickRates(fx, {}, Date.parse('2026-09-16T12:00:00Z'), NOW), { rates: { USD: 80 }, day: '2026-09-15', manual: [] });
  assert.equal(P.pickRates(fx, {}, Date.parse('2026-09-17T08:00:00Z'), NOW).rates.EUR, 97.5);
  assert.equal(P.pickRates(fx, {}, Date.parse('2026-09-01T08:00:00Z'), NOW).day, '2026-09-15');
  const today = P.pickRates(fx, { USD: 90, EUR: 0 }, Date.parse('2026-09-17T08:00:00Z'), NOW);
  assert.deepEqual(today.manual, ['USD']);
  assert.equal(today.rates.USD, 90, 'a manual rate is the live rate');
  const past = P.pickRates(fx, { USD: 90 }, Date.parse('2026-09-16T08:00:00Z'), NOW);
  assert.deepEqual([past.rates.USD, past.manual], [80, []], 'a day gone by keeps the rate saved for it');
  assert.equal(P.rateOf({}, 'ALL'), 1);
  assert.equal(P.rateOf({}, 'USD'), null);
});

test('money kept in lek: filled at the rate of its day, shared out in proportion', () => {
  const fx = { '2026-09-01': { EUR: 99 }, '2026-10-01': { EUR: 96 } };
  const NOW = Date.parse('2026-11-27T10:00:00Z');
  assert.equal(P.lekAt(210, 'EUR', fx, {}, Date.parse('2026-10-05'), NOW), 20160, '3 × 70 € bought on 5 Oct: the rate of 1 Oct');
  assert.equal(P.lekAt(70, 'EUR', fx, {}, Date.parse('2026-08-01'), NOW), 6930, 'bought before any saved day: the oldest');
  assert.equal(P.lekAt(70, 'EUR', fx, { EUR: 100 }, NOW, NOW), 7000, 'bought today: the manual rate, which is the live one');
  assert.equal(P.lekAt(5150, 'ALL', fx, {}, NOW, NOW), 5150);
  assert.equal(P.lekAt(0, 'EUR', fx, {}, NOW, NOW), null, 'no price, no lek');
  assert.equal(P.lekAt(10, 'GBP', fx, {}, NOW, NOW), null, 'no rate, no lek');

  near(P.splitLek(9600, [40, 60])[0], 3840);
  assert.deepEqual(P.splitLek(9000, [0, 0, 0]), [3000, 3000, 3000], 'no prices: equal shares');
  /* a ticket with no price counts as the others' average: 40, (45), 50 */
  P.splitLek(9000, [40, 0, 50]).forEach((x, i) => near(x, 9000 * [40, 45, 50][i] / 135));
  near(P.splitLek(9000, [40, 0, 50]).reduce((a, b) => a + b, 0), 9000);
  assert.deepEqual(P.splitLek(100, []), []);

  assert.equal(P.rateText(70, 6500, 'EUR'), '92.86 L per €');
  assert.equal(P.rateText(1000, 830, 'RSD'), '0.8300 L per RSD');
  assert.equal(P.rateText(100, 100, 'ALL'), '');
});

test('buy price per site', () => {
  const typed = P.buyPriceOf({ site: 'ebileta', request: { buyPrice: 3500, buyCurrency: 'ALL' }, summary: { price: { min: 1, max: 2, currency: 'ALL' } } });
  assert.deepEqual(typed, { amount: 3500, currency: 'ALL', source: 'typed' });
  assert.deepEqual(P.buyPriceOf({ site: 'ebileta', request: {}, summary: { price: { min: 1045, max: 1500, currency: 'ALL' } } }),
    { amount: 1500, currency: 'ALL', source: 'section price', range: [1045, 1500] });
  assert.deepEqual(P.buyPriceOf({ site: 'efinity', request: {}, sector: { meta: { price: 2400 } } }), { amount: 2400, currency: 'RSD', source: 'sector price' });
  const ev = { cats: { 1: { price: 65 }, 2: { price: 55 }, 3: { price: 45 } } };
  assert.deepEqual(P.buyPriceOf({ site: 'posttick', event: ev, request: { cats: ['2', '3'] } }),
    { amount: 55, currency: 'EUR', source: 'picked price', range: [45, 55] });
  assert.equal(P.buyPriceOf({ site: 'posttick', event: ev, request: { cats: [] }, summary: { cats: ['1'] } }).amount, 65);
  assert.equal(P.buyPriceOf({ site: 'ebileta', request: {}, summary: {} }), null);
});

test('the worked example: listing 13988951528, E106, 6 tickets', () => {
  const listing = { price: 84, payout: 453.6, tickets: 6, currency: 'USD' };
  const p = P.profitOf(listing, { amount: 4000, currency: 'ALL' }, { USD: 83.36 });
  near(p.payoutL, 6302.02);
  near(p.costL, 4000);
  near(p.total, 13812.10);
  near(p.winRate, 1.5755, 0.001);
  near(p.breakEven, 53.32);
  assert.equal(P.winRateText(p.winRate), '(x1.6)');
  assert.equal(P.formatLek(p.total, true), '+13,812 L');
  assert.equal(p.atRecommended, undefined, 'viagogo\'s recommended price is not used');
  assert.equal(P.formatMoney(p.breakEven, 'USD'), '$53.32');
});

test('what is missing is said, not guessed', () => {
  assert.equal(P.profitOf({ price: 84, payout: 0, tickets: 6, currency: 'USD' }, null, {}).missing, 'listing');
  assert.equal(P.profitOf({ price: 84, payout: 453.6, tickets: 6, currency: 'USD' }, null, {}).missing, 'rate');
  const noBuy = P.profitOf({ price: 84, payout: 453.6, tickets: 6, currency: 'USD' }, null, { USD: 83.36 });
  assert.equal(noBuy.missing, 'buy');
  near(noBuy.payoutL, 6302.02);
  assert.equal(P.profitOf({ price: 84, payout: 453.6, tickets: 6, currency: 'USD' }, { amount: 20, currency: 'EUR' }, { USD: 83.36 }).missing, 'rate');
});

test('what another price would earn: viagogo keeps the same share', () => {
  const m = P.profitOf({ price: 84, payout: 453.60, tickets: 6, currency: 'USD' }, { amount: 4000, currency: 'ALL' }, { USD: 83.36 });
  const at = P.atPrice(m, 100);
  assert.equal(Math.round(at.payoutPerTicket * 100) / 100, 90, 'viagogo pays 90% of the ask');
  assert.equal(Math.round(at.payout), 540);
  assert.equal(Math.round(at.total), 21014);
  assert.ok(at.winRate > 1.87 && at.winRate < 1.88);
  assert.equal(Math.round(P.atPrice(m, m.breakEven).total), 0, 'nothing is won or lost at the break-even price');
  assert.equal(Math.round(P.atPrice(m, 84).total), Math.round(m.total), 'the price it is set at gives what it earns now');
  for (const bad of [0, -5, null, undefined, 'x']) assert.equal(P.atPrice(m, bad), null);
  assert.equal(P.atPrice(null, 50), null);
  assert.equal(P.atPrice({ missing: 'listing' }, 50), null);
});

test('without a buy price the calculator still shows the payout', () => {
  const m = P.profitOf({ price: 84, payout: 453.60, tickets: 6, currency: 'USD' }, null, { USD: 83.36 });
  const at = P.atPrice(m, 120);
  assert.equal(m.missing, 'buy');
  assert.equal(Math.round(at.payout), 648);
  assert.equal(at.total, undefined, 'no cost, so no profit is claimed');
});

test('a price worked out by hand agrees with the same listing', () => {
  const rates = { USD: 83.36, EUR: 97.5 };
  const real = P.profitOf({ price: 84, payout: 453.60, tickets: 6, currency: 'USD' }, { amount: 4000, currency: 'ALL' }, rates);
  const byHand = P.quote({ buy: 4000, buyCurrency: 'ALL', sell: 84, sellCurrency: 'USD', tickets: 6, keep: 0.9 }, rates);
  assert.equal(Math.round(byHand.total), Math.round(real.total), 'same profit as the listing it copies');
  assert.equal(Math.round(byHand.breakEven * 100), Math.round(real.breakEven * 100));
  assert.equal(byHand.tickets, 6);

  /* the two prices may be in different currencies */
  const mixed = P.quote({ buy: 35, buyCurrency: 'EUR', sell: 84, sellCurrency: 'USD', tickets: 6, keep: 0.9 }, rates);
  assert.equal(Math.round(mixed.costL), Math.round(35 * 97.5));
  assert.ok(mixed.total > 0 && mixed.winRate > 1);

  /* viagogo keeping nothing is the plain difference */
  const whole = P.quote({ buy: 10, buyCurrency: 'ALL', sell: 20, sellCurrency: 'ALL', tickets: 2, keep: 1 }, rates);
  assert.equal(whole.perTicket, 10);
  assert.equal(whole.total, 20);

  assert.equal(P.quote({ buy: 10 }, rates).missing, 'sell', 'an ask is the one thing it cannot do without');
  assert.equal(P.quote({ sell: 50, sellCurrency: 'USD' }, rates).missing, 'buy', 'without a cost it still shows the payout');
  assert.equal(P.quote({ sell: 50, sellCurrency: 'GBP' }, rates).missing, 'rate');
  assert.equal(P.quote({ sell: 50, sellCurrency: 'USD', tickets: 0 }, rates).tickets, 1, 'never fewer than one ticket');
});

test("viagogo's share is learned from the listings it has paid out on", () => {
  assert.equal(P.keepRatio([{ money: { ratio: 0.9 } }, { money: { ratio: 0.8 } }, { money: { ratio: 0.95 } }]), 0.9);
  assert.ok(Math.abs(P.keepRatio([{ money: { ratio: 0.9 } }, { money: { ratio: 0.8 } }]) - 0.85) < 1e-9, 'the middle of an even list');
  assert.equal(P.keepRatio([{ money: { missing: 'buy' } }, {}, null]), null, 'nothing to learn from');
  assert.equal(P.keepRatio([]), null);
  /* each market learned apart: StubHub's listings never move viagogo's share */
  const mixed = [{ money: { ratio: 0.9 } }, { market: 'viagogo', money: { ratio: 0.92 } }, { market: 'stubhub', money: { ratio: 0.85 } }];
  assert.equal(P.keepRatio(mixed, 'stubhub'), 0.85);
  assert.ok(Math.abs(P.keepRatio(mixed, 'viagogo') - 0.91) < 1e-9, 'a listing with no market is viagogo\'s');
  assert.equal(P.keepRatio([{ market: 'viagogo', money: { ratio: 0.9 } }], 'stubhub'), null, 'no StubHub listing: nothing learned');
  assert.equal(P.keepOf('stubhub'), 0.88);
});

test('the prices to aim at: x1.5, x2, x2.5, x3 of what the tickets cost', () => {
  const rates = { USD: 83.36 };
  const q = { buy: 4000, buyCurrency: 'ALL', sellCurrency: 'USD', keep: 0.9 };
  const be = P.breakEvenAsk(q, rates);
  assert.equal(Math.round(be * 100) / 100, 53.32, 'the same break-even a real listing has');
  assert.deepEqual(P.WIN_TARGETS, [1.5, 2, 2.5, 3]);

  /* each target really lands on its win rate */
  for (const w of P.WIN_TARGETS) {
    const ask = P.askFor(be, w);
    const got = P.quote(Object.assign({}, q, { sell: ask, tickets: 1 }), rates);
    assert.ok(Math.abs(got.winRate - w) < 0.005, `asking ${ask} should give x${w}, gave x${got.winRate}`);
    assert.ok(got.winRate >= w, 'rounded up, so the target is really reached');
  }

  /* nothing to aim at without a cost, or without a rate */
  assert.equal(P.breakEvenAsk({ buyCurrency: 'ALL', sellCurrency: 'USD' }, rates), null);
  assert.equal(P.breakEvenAsk({ buy: 4000, buyCurrency: 'ALL', sellCurrency: 'GBP' }, rates), null);
  assert.equal(P.askFor(null, 2), null);
  assert.equal(P.askFor(50, 0), null);
  /* viagogo keeping nothing: the ask is simply the multiple of the cost */
  assert.equal(P.askFor(P.breakEvenAsk({ buy: 10, buyCurrency: 'ALL', sellCurrency: 'ALL', keep: 1 }, rates), 2), 20);
});

/* ---------------- minimum profit (docs/plans/min-profit.md) ---------------- */

test('minimum profit: the listing wins, then the request, then x1.3 of the cost', () => {
  assert.deepEqual(P.minProfit({ listing: 3000, request: 2000, costL: 8000 }), { perTicket: 3000, source: 'listing' });
  assert.deepEqual(P.minProfit({ listing: '', request: '2000', costL: 8000 }), { perTicket: 2000, source: 'request' });
  /* a typed 0 is a choice, not "nothing typed" */
  assert.deepEqual(P.minProfit({ listing: 0, costL: 8000 }), { perTicket: 0, source: 'listing' });
  const d = P.minProfit({ listing: null, request: undefined, costL: 8000 });
  assert.equal(d.source, 'default');
  near(d.perTicket, 2400);
  /* nothing typed and no cost: nothing to go by (C1) */
  assert.deepEqual(P.minProfit({}), { missing: 'buy' });
  assert.deepEqual(P.minProfit({ request: -5, costL: 0 }), { missing: 'buy' });
  assert.equal(P.DEFAULT_WIN, 1.3);
});

test('minimum profit: what each marketplace hands over', () => {
  assert.equal(P.keepOf('viagogo'), 0.9);
  assert.equal(P.keepOf('stubhub'), 0.88);
  assert.equal(P.keepOf('elsewhere'), 0.9);
  assert.equal(P.keepOf(), 0.9);
});

test('minimum profit: the floor is counted over the whole listing (C2)', () => {
  const base = { costL: 8000, perTicket: 2400, sellRate: 83.36, ratio: 0.9 };
  /* nothing sold yet: 4 tickets must bring in (8,000 + 2,400) x 4 = 41,600 L */
  const fresh = P.minFloor(Object.assign({ left: 4, sold: [] }, base));
  assert.equal(fresh.targetL, 41600);
  assert.equal(fresh.needL, 41600);
  assert.equal(fresh.reached, false);
  assert.equal(fresh.price, 138.63);
  /* the plan's example: 2 sold brought 24,000 L, so the 2 left need 17,600 L, 8,800 L each */
  const later = P.minFloor(Object.assign({ left: 2, sold: [{ tickets: 2, payoutL: 24000 }] }, base));
  assert.equal(later.total, 4);
  assert.equal(later.earnedL, 24000);
  assert.equal(later.needL, 17600);
  assert.equal(later.price, 117.3);
  /* the floor is rounded up, so asking it really keeps the minimum */
  assert.ok(later.price * base.sellRate * base.ratio * 2 >= later.needL);
  /* earlier sales already brought in the target: any price keeps it */
  const done = P.minFloor(Object.assign({ left: 1, sold: [{ tickets: 3, payoutL: 50000 }] }, base));
  assert.equal(done.reached, true);
  assert.equal(done.price, null);
  /* a free ticket still has a floor: the minimum itself */
  assert.ok(P.minFloor(Object.assign({}, base, { costL: 0, left: 1 })).price > 0);
  /* without a ratio the whole price is handed over */
  assert.equal(P.minFloor({ costL: 0, perTicket: 100, left: 1, sellRate: 1 }).price, 100);
});

test('minimum profit: what the floor cannot do without', () => {
  const base = { costL: 8000, perTicket: 2400, sellRate: 83.36, ratio: 0.9, left: 2 };
  assert.deepEqual(P.minFloor(Object.assign({}, base, { costL: null })), { missing: 'buy' });
  assert.deepEqual(P.minFloor(Object.assign({}, base, { perTicket: undefined })), { missing: 'buy' });
  assert.deepEqual(P.minFloor(Object.assign({}, base, { sellRate: 0 })), { missing: 'rate' });
  assert.deepEqual(P.minFloor(Object.assign({}, base, { left: 0 })), { missing: 'left' });
});

test('minimum profit: minimumOf puts the minimum and its floor together', () => {
  const m = P.minimumOf({ costL: 8000, left: 4, sellRate: 83.36, ratio: 0.9 });
  assert.equal(m.source, 'default');
  near(m.perTicket, 2400);
  assert.equal(m.price, 138.63);
  const typed = P.minimumOf({ request: 1000, costL: 8000, left: 1, sellRate: 1, ratio: 1 });
  assert.equal(typed.source, 'request');
  assert.equal(typed.price, 9000);
  assert.deepEqual(P.minimumOf({ left: 2, sellRate: 1 }), { missing: 'buy' });
  /* no rate: no floor, but the minimum itself still shows */
  assert.deepEqual(P.minimumOf({ costL: 8000, left: 2 }), { missing: 'rate', perTicket: 2400, source: 'default' });
});

test('minimum profit: how far under the floor a price is', () => {
  assert.deepEqual(P.minCheck(90, 92.8), { below: true, pct: 3 });
  assert.deepEqual(P.minCheck(92.8, 92.8), { below: false, pct: 0 });
  assert.deepEqual(P.minCheck(100, 92.8), { below: false, pct: 0 });
  assert.deepEqual(P.minCheck(0, 92.8), { below: false, pct: 0 });
  assert.deepEqual(P.minCheck(90, null), { below: false, pct: 0 });
  assert.equal(P.minCheck(92.5, 92.8).pct, 0.3);
  assert.equal(P.pctText(3), '3%');
  assert.equal(P.pctText(12.6), '13%');
  assert.equal(P.pctText(0.4), '0.4%');
  assert.equal(P.pctText(0.04), 'under 0.1%');
});

test('minimum profit: locked once the whole listing is sold or the event is over (M6)', () => {
  assert.deepEqual(P.minLocked({ over: true, left: 4 }), { locked: true, why: 'over' });
  assert.deepEqual(P.minLocked({ status: 'Sold' }), { locked: true, why: 'sold' });
  assert.deepEqual(P.minLocked({ left: 0, soldTickets: 4 }), { locked: true, why: 'sold' });
  /* part sold: still editable, the floor for the rest moves */
  assert.deepEqual(P.minLocked({ status: 'Active', left: 2, soldTickets: 2 }), { locked: false, why: '' });
  /* nothing listed and nothing sold is not "sold" */
  assert.deepEqual(P.minLocked({ left: 0, soldTickets: 0 }), { locked: false, why: '' });
  assert.deepEqual(P.minLocked(), { locked: false, why: '' });
});

test('minimum profit: the words under the price box', () => {
  const m = P.minimumOf({ costL: 8000, left: 4, sellRate: 83.36, ratio: 0.9 });
  const below = P.minLine(130, m, 'USD');
  assert.equal(below.kind, 'below');
  assert.equal(below.text, "You're setting $130.00, 6% under $138.63, the lowest price that keeps your 2,400 L/ticket minimum (x1.3 default).");
  const ok = P.minLine(140, m, 'USD');
  assert.equal(ok.kind, 'ok');
  assert.equal(ok.text, '$140.00 keeps your 2,400 L/ticket minimum (x1.3 default) (the lowest is $138.63).');
  assert.equal(P.minLine(null, m, 'USD').text, 'Lowest price for your 2,400 L/ticket minimum (x1.3 default): $138.63.');
  const typed = P.minimumOf({ listing: 3000, costL: 8000, left: 1, sellRate: 1, ratio: 1 });
  assert.ok(!/default/.test(P.minLine(10000, typed, 'ALL').text));
  assert.equal(P.minLine(1, { missing: 'buy' }).text, 'Add a buy price to check your minimum profit.');
  assert.equal(P.minLine(1, { missing: 'rate' }, 'GBP').text, "No exchange rate for GBP yet, so the minimum profit can't be checked.");
  assert.equal(P.minLine(1, { missing: 'left' }).kind, 'missing');
  assert.equal(P.minLine(1, { reached: true, price: null, perTicket: 2400 }).kind, 'reached');
});

test('minimum profit: minState, the one object every screen shows', () => {
  /* a listing at $84, 6 left, 3,000 L typed on it (1,000 on its request: the listing wins) */
  const l = P.minState({ listing: 3000, request: 1000, costL: 8000, price: 84, currency: 'USD', market: 'viagogo', left: 6, ratio: 0.9, sellRate: 83.36, status: 'Active' });
  assert.equal(l.typed, 3000);
  assert.equal(l.typedOn, 'listing');
  assert.equal(l.source, 'listing');
  assert.equal(l.price, 146.62);
  assert.equal(l.below, true);
  assert.equal(l.pct, 42.7);
  assert.equal(l.locked, false);
  /* nothing typed, no ratio: StubHub's 12 % */
  const sh = P.minState({ costL: 8000, price: 200, currency: 'USD', market: 'stubhub', left: 2, sellRate: 83.36 });
  assert.equal(sh.typed, null);
  assert.equal(sh.source, 'default');
  assert.equal(sh.ratio, 0.88);
  assert.equal(sh.below, false);
  /* part sold (C2): the sales count, and it stays editable */
  const part = P.minState({ costL: 8000, request: 2400, price: 100, currency: 'USD', left: 2, sold: [{ tickets: 2, payoutL: 24000 }], ratio: 0.9, sellRate: 83.36, status: 'Active' });
  assert.equal(part.price, 117.3);
  assert.equal(part.soldTickets, 2);
  assert.equal(part.earnedL, 24000);
  assert.equal(part.locked, false);
  /* sold whole: locked, its minimum still shown */
  const sold = P.minState({ listing: 2000, costL: 8000, left: 0, sold: [{ tickets: 4, payoutL: 50000 }], status: 'Sold' });
  assert.equal(sold.locked, true);
  assert.equal(sold.why, 'sold');
  assert.equal(sold.typed, 2000);
  /* locked: no Below minimum any more, even priced under */
  const late = P.minState({ listing: 3000, costL: 8000, price: 10, currency: 'USD', left: 2, sellRate: 83.36, over: true });
  assert.equal(late.locked, true);
  assert.equal(late.below, false);
  /* a request alone: no buy price, nothing to check */
  const none = P.minState({ left: 2 });
  assert.equal(none.missing, 'buy');
  assert.equal(none.below, false);
});

/* ---------------- a lot's money: face value, fees, total paid, Spent (2026-12-24) ---------------- */

test('a lot: face value and total paid typed, the fees worked out', () => {
  /* 2 tickets of 30 € face, 65.45 € paid for the order */
  const m = P.lotMoney('30', '65.45', 2, 'EUR');
  assert.deepEqual([m.price, m.fees, m.paid, m.problem], [30, 5.45, 65.45, '']);
  const lot = { price: m.price, fees: m.fees, qty: 2, currency: 'EUR' };
  assert.equal(P.paidOf(lot), 65.45);
  assert.equal(P.eachOf(lot), 32.73, 'a ticket: the order shared evenly, to the cent');
  assert.deepEqual([P.lotMoney('30', '', 2).fees, P.lotMoney('30', '', 2).paid], [0, 60], 'no total: no fees');
  const nf = P.lotMoney('', '65.45', 2);
  assert.deepEqual([nf.price, nf.fees], [32.72, 0.01], 'no face value: the total shared over the tickets, the cent left as fees');
  assert.match(P.lotMoney('30', '50', 2, 'EUR').problem, /less than the face value of 2 tickets/, 'a total under the face values is refused');
  assert.equal(P.paidOf({ price: null, fees: 5, qty: 2 }), null, 'no face value: no total');
  assert.equal(P.paidOf({ price: 30, qty: 2 }), 60, 'a lot from before the fees: none');
});

test("a lot's Spent while auto: the total paid at the rate of the day it was bought", () => {
  const fx = { '2026-12-01': { EUR: 100 }, '2026-12-10': { EUR: 98 } };
  const lot = { price: 30, fees: 5.45, qty: 2, currency: 'EUR', boughtOn: '2026-12-05' };
  near(P.autoSpent(lot, fx, {}, Date.parse('2026-12-20')), 6545);
  near(P.autoSpent(Object.assign({}, lot, { boughtOn: '2026-12-12' }), fx, { EUR: 90 }, Date.parse('2026-12-20')), 6414.1, 0.02);
  near(P.autoSpent(Object.assign({}, lot, { boughtOn: '' }), fx, { EUR: 90 }, Date.parse('2026-12-20')), 5890.5, 0.02);
  assert.equal(P.autoSpent({ price: 1000, fees: 96, qty: 2, currency: 'ALL', boughtOn: '2026-12-05' }, fx, {}, Date.now()), 2096, 'in lek: what was paid');
  assert.equal(P.autoSpent({ price: null, qty: 2, currency: 'EUR' }, fx, {}, Date.now()), null);
});
