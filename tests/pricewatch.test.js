/* Run with:  node --test tests/
 *
 * Price watch (docs/plans/price-watch.md): who counts as ahead (T6), r from
 * this scan or the last (PW9, PW13), the suggestion rounded down (PW15), a
 * comparison and what it alerts (PW7, PW8, PW16, PW26), the checks before a
 * change (PW25), the settings, and every text of §3.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/settings.js');
require('../core/profit.js');
require('../core/names.js');
require('../core/lastsales.js');
const SK = require('../core/pricewatch.js');
const PW = SK.pricewatch;

/* the user's listing: $125 real, 2 tickets, E106 */
const OWN = { id: '14000000001', price: 125, currency: 'USD', tickets: 2, section: 'E106', eventKey: 'ebileta:2153', vgEventId: '161613600' };
/* a scan row (SK.viagogo.readRows) */
const row = (id, price, over) => Object.assign({ id, section: 'E106', price, currency: 'USD', qtyMin: 2, qtyMax: 4, sold: false }, over);
/* r = 92.40 / 125 = 0.7392 */
const ownRow = row('14000000001', 92.4, { qtyMin: 2, qtyMax: 2, mine: true });

test('eligible: same section, not sold, same currency, can sell the quantity (T6)', () => {
  const ctx = { id: OWN.id, section: PW.sectionKey('E106'), currency: 'USD', q: 2 };
  assert.equal(PW.eligible(row('1', 90), ctx), true);
  assert.equal(PW.eligible(row('1', 90, { section: 'Section E106' }), ctx), true, '"Section E106" is E106');
  assert.equal(PW.eligible(row('1', 90, { section: 'E107' }), ctx), false, 'another section');
  assert.equal(PW.eligible(row('1', 90, { sold: true }), ctx), false, 'sold');
  assert.equal(PW.eligible(row('1', 90, { currency: 'EUR' }), ctx), false, 'another currency');
  assert.equal(PW.eligible(row('1', 90, { qtyMin: 1, qtyMax: 1 }), ctx), false, 'one ticket does not count against a pair');
  assert.equal(PW.eligible(row('1', 90, { qtyMin: 1, qtyMax: 3 }), ctx), true, 'one to three can sell two');
  assert.equal(PW.eligible(row(OWN.id, 90), ctx), false, 'not the listing itself');
  assert.equal(PW.eligible(row('1', null), ctx), false, 'no price');
});

test('qtyOf: the own row\'s split, else min(tickets, 2)', () => {
  assert.equal(PW.qtyOf(OWN, { qtyMin: 3 }), 3);
  assert.equal(PW.qtyOf(OWN, null), 2);
  assert.equal(PW.qtyOf({ tickets: 1 }, null), 1);
  assert.equal(PW.qtyOf({ tickets: 6 }, { qtyMin: null }), 2);
});

test('ratio: from this scan, else the last comparison while the price is the same (PW9, PW13)', () => {
  assert.deepEqual(PW.ratio(OWN, ownRow, null), { r: 0.7392, from: 'scan' });
  assert.deepEqual(PW.ratio(OWN, null, { r: 0.74, own_real: 125 }), { r: 0.74, from: 'last' });
  assert.equal(PW.ratio(OWN, null, { r: 0.74, own_real: 130 }), null, 'its price changed since: skipped');
  assert.equal(PW.ratio(OWN, null, null), null);
  assert.equal(PW.ratio({ price: 0 }, ownRow, null), null);
});

test('suggest: gap below the target\'s shown price, rounded down to a whole unit (PW15)', () => {
  assert.deepEqual(PW.suggest({ shown: 90.1 }, 0.7392, 2), { price: 119, shown: 87.96 });
  assert.deepEqual(PW.suggest({ shown: 64.83 }, 0.7392, 2), { price: 84, shown: 62.09 }, '(64.83 − 2) / 0.7392 = 84.99 → 84');
  assert.equal(PW.suggest({ shown: 1 }, 0.7392, 2), null, 'nothing above 0');
  assert.equal(PW.suggest({ shown: 90 }, 0, 2), null);
});

test('compare: the first comparison is a summary of who is ahead (PW16)', () => {
  const rows = [ownRow, row('2', 90.1), row('3', 84.3, { qtyMax: 2 }), row('4', 95), row('5', 80, { section: 'W101' }), row('6', 70, { qtyMin: 1, qtyMax: 1 })];
  const c = PW.compare(OWN, rows, null, { 3: 'Ana' }, { gap: 2, maxDrop: 0.10 });
  assert.equal(c.first, true);
  assert.equal(c.alert, 'first');
  assert.equal(c.ahead_n, 2, 'W101 and the single ticket do not count; $95 is behind');
  assert.equal(c.rank, 3);
  assert.deepEqual(c.ahead.map(x => x.id), ['3', '2'], 'cheapest first');
  assert.equal(c.ahead[0].mate, 'Ana', 'a teammate is named');
  assert.equal(c.best.id, '3', 'beat the cheapest on a first comparison');
  assert.equal(c.suggest, 111, '(84.30 − 2) / 0.7392 = 111.33 → 111');
  assert.equal(c.overMax, true, '125 → 111 is 11.2 %: over 10 %');
});

test('compare: over max drop is flagged; the alert has no button (PW27, T8)', () => {
  const rows = [ownRow, row('3', 84.3)];
  const c = PW.compare(OWN, rows, null, {}, { gap: 2, maxDrop: 0.10 });
  assert.equal(c.suggest, 111);
  assert.equal(Math.round(c.drop * 1000), 112);
  assert.equal(c.overMax, true);
  assert.equal(PW.canUpdate(c, 0.10), false);
  assert.equal(PW.canUpdate(c, 0.15), true);
  const t = PW.alertText(c, null, { maxDrop: 0.10 });
  assert.equal(t.button, false);
  assert.match(t.message, /\$111 is 11% below \$125: over your 10% max drop\. Change it by hand or raise the limit\./);
});

test('compare: a new listing ahead alerts, beating the cheapest mover (PW7, PW8)', () => {
  const prev = { own_real: 125, r: 0.7392, ahead: [], best: null, alerted: false };
  const rows = [ownRow, row('2', 90.1), row('7', 91), row('4', 95)];
  const c = PW.compare(OWN, rows, prev, {}, { gap: 2, maxDrop: 0.10 });
  assert.equal(c.first, false);
  assert.equal(c.alert, 'new');
  assert.deepEqual(c.new_ahead.map(x => x.id), ['2', '7']);
  assert.equal(c.best.id, '2');
  assert.equal(c.suggest, 119);
  assert.equal(c.suggest_shown, 87.96);
  assert.equal(c.alerted, true);
  /* the next round: the same one still ahead -> the same alert, refreshed (PW26) */
  const c2 = PW.compare(OWN, [ownRow, row('2', 89.5), row('7', 91)], Object.assign({}, c, { alerted: true }), {}, { gap: 2 });
  assert.equal(c2.alert, 'refresh');
  assert.equal(c2.best.id, '2');
  assert.equal(c2.suggest, 118, 'with the new numbers');
  /* nobody new and the old target gone: nothing to say */
  const c3 = PW.compare(OWN, [ownRow, row('7', 91)], Object.assign({}, c2, { alerted: true }), {}, { gap: 2 });
  assert.equal(c3.alert, null);
  assert.equal(c3.alerted, false);
  assert.equal(c3.ahead_n, 1, 'still counted');
  assert.equal(c3.suggest, 120, 'and a suggestion stays, for the app');
  /* ahead before, nothing new, never alerted: quiet */
  const c4 = PW.compare(OWN, [ownRow, row('7', 91)], c3, {}, { gap: 2 });
  assert.equal(c4.alert, null);
});

test('compare: a price changed since the last comparison starts again (first)', () => {
  const prev = { own_real: 130, r: 0.74, ahead: [{ id: '2' }] };
  const c = PW.compare(OWN, [ownRow, row('2', 90.1)], prev, {}, { gap: 2 });
  assert.equal(c.first, true);
  assert.equal(c.alert, 'first');
  assert.deepEqual(c.new_ahead, []);
});

test('compare: own listing missing from the scan uses the last r, else is skipped (PW13)', () => {
  const prev = { own_real: 125, r: 0.74, ahead: [], best: null };
  const c = PW.compare(OWN, [row('2', 90.1)], prev, {}, { gap: 2 });
  assert.equal(c.r_from, 'last');
  assert.equal(c.own_shown, 92.5);
  assert.equal(c.alert, 'new');
  assert.equal(PW.compare(OWN, [row('2', 90.1)], null, {}, { gap: 2 }), null);
  assert.equal(PW.compare(Object.assign({}, OWN, { price: 126 }), [row('2', 90.1)], prev, {}, { gap: 2 }), null);
});

test('compare: nobody ahead, no suggestion, no alert', () => {
  const c = PW.compare(OWN, [ownRow, row('4', 95)], null, {}, {});
  assert.equal(c.ahead_n, 0);
  assert.equal(c.rank, 1);
  assert.equal(c.suggest, null);
  assert.equal(c.alert, null);
  assert.equal(c.alerted, false);
});

test('compare: profit at the new price, in lek (PW11, PW12)', () => {
  const rates = { USD: 90 };
  const money = SK.profit.profitOf({ price: 125, payout: 225, tickets: 2, currency: 'USD' }, { amount: 8000, currency: 'ALL' }, rates);
  const c = PW.compare(OWN, [ownRow, row('2', 90.1)], null, {}, { gap: 2, money });
  /* payout ratio 0.9: 119 × 0.9 × 90 = 9,639 L a ticket − 8,000 = 1,639 × 2 */
  assert.equal(c.profit_lek, 3278);
  assert.equal(c.profitWas, 4250);
  const loss = SK.profit.profitOf({ price: 125, payout: 225, tickets: 2, currency: 'USD' }, { amount: 11000, currency: 'ALL' }, rates);
  const c2 = PW.compare(OWN, [ownRow, row('2', 90.1)], null, {}, { gap: 2, money: loss });
  assert.ok(c2.profit_lek < 0);
  assert.match(PW.alertText(c2, null, { maxDrop: 0.10 }).message, /Profit at \$119: LOSS −2,722 L \(2 tickets\) · was −1,750 L/);
  assert.equal(PW.alertText(c2, null, { maxDrop: 0.10 }).button, true, 'below cost: warn, still offer');
});

test('checks: the pure part of PW25', () => {
  const job = { from: 125, to: 119 };
  assert.equal(PW.checks(job, 125, { maxDrop: 0.10 }), '');
  assert.equal(PW.checks(job, 130, { maxDrop: 0.10 }), 'changed');
  assert.equal(PW.checks(job, 125, { maxDrop: 0.03 }), 'max_drop');
  assert.equal(PW.checks(job, 125, { expires: 1000, now: 2000 }), 'stale');
  assert.equal(PW.checks({ from: 125, to: 126 }, 125, {}), 'other', 'never up');
  assert.equal(PW.checks({ from: 125, to: 119.5 }, 125, {}), 'other', 'whole units only');
  assert.equal(PW.checks(job, undefined, {}), '', 'no live price known yet');
});

test('settings, intervals, keep and expiry', () => {
  assert.deepEqual(PW.settingsOf({}), { device: '', everyMin: 15, gap: 2, maxDrop: 0.10 });
  assert.deepEqual(PW.settingsOf({ priceWatch: { device: 'pc', everyMin: 20, gap: 3, maxDrop: 0.5 } }), { device: 'pc', everyMin: 20, gap: 3, maxDrop: 0.25 });
  assert.equal(PW.settingsOf({ everyMin: 17 }).everyMin, 15);
  assert.equal(PW.everyOf({ priceWatchMin: 30 }, { priceWatch: { everyMin: 10 } }), 30, 'the event\'s own wins');
  assert.equal(PW.everyOf({ priceWatchMin: null }, { priceWatch: { everyMin: 10 } }), 10);
  assert.equal(PW.keepMin(15), 150);
  assert.equal(PW.keepMin(30), 300);
  assert.equal(PW.expiresAt({ at: '2027-03-20T12:00:00Z' }, 15), Date.parse('2027-03-20T12:20:00Z'));
  const s = SK.settings.normalize({ priceWatch: { device: ' pc-1 ', everyMin: 25, gap: '', maxDrop: 0.001 } });
  assert.deepEqual(s.priceWatch, { device: 'pc-1', everyMin: 15, gap: 2, maxDrop: 0.01 });
  assert.equal(SK.settings.scopeOf('priceWatch'), 'user', 'each person\'s');
  for (const k of ['priceAhead', 'priceUpdated', 'priceUpdateFailed', 'pricePcOffline']) assert.ok(SK.settings.notifyType(k), k);
  assert.equal(SK.settings.notifyType('priceAhead').through, true);
  assert.equal(SK.settings.notifyType('pricePcOffline').through, undefined, 'offline waits for quiet hours');
});

test('reasonOf: the database\'s refusals in words', () => {
  assert.equal(PW.reasonOf(new Error('pw_stale: listing 1 has a newer comparison')), 'stale');
  assert.equal(PW.reasonOf('pw_max_drop: 125 to 100 is over your 10 % max drop'), 'max_drop');
  assert.equal(PW.reasonOf(new Error('fetch failed')), 'other');
  assert.equal(PW.reasonText('layout'), 'the edit page looked different (viagogo changed its layout)');
  assert.equal(PW.reasonText('nonsense'), 'something went wrong');
});

test('texts of §3', () => {
  const ev = { key: 'ebileta:2153', title: 'Albania - Serbia', startsOn: '2027-12-01', startsTime: '20:45', venue: { name: 'Air Albania' } };
  const prev = { own_real: 125, r: 0.7392, ahead: [], best: null };
  const c = PW.compare(OWN, [ownRow, row('2', 90.1)], prev, {}, { gap: 2 });
  const t = PW.alertText(c, ev, { maxDrop: 0.10, now: Date.UTC(2027, 2, 1) });
  assert.equal(t.title, 'Competitor ahead · E106 · Albania - Serbia · Wed 1 Dec 20:45');
  assert.equal(t.message, [
    'Yours: $92.40 shown (listed $125, 2 tickets)',
    'Them: $90.10 shown (4 tickets) · new',
    'Set $119 → shows ≈ $87.96 (2.14 below them)'
  ].join('\n'));
  assert.equal(t.button, true);
  assert.equal(PW.buttonLabel(c), 'Update to $119');
  const mate = PW.compare(OWN, [ownRow, row('2', 90.1)], prev, { 2: 'Ana' }, { gap: 2 });
  assert.match(PW.alertText(mate, ev, {}).message, /Them: \$90\.10 shown \(4 tickets\) · Ana \(teammate\)/);
  const first = PW.compare(OWN, [ownRow, row('2', 90.1), row('3', 84.3)], null, {}, { gap: 2 });
  assert.match(PW.alertText(first, ev, { maxDrop: 0.2 }).message, /^2 listings ahead of you in E106 · cheapest \$84\.30\nYours:/);

  const job = { listing_id: '14000000001', from_price: 125, to_price: 119, currency: 'USD' };
  assert.deepEqual(PW.updatedText(job, ev, c, Date.UTC(2027, 2, 1)), {
    title: 'Price updated · E106 · Albania - Serbia · Wed 1 Dec 20:45',
    message: 'Listing 14000000001: $125 → $119 (shows ≈ $87.96)'
  });
  assert.equal(PW.failedText(job, ev, 'changed', 130, c).message,
    'Listing 14000000001 stays at $125: its price changed on viagogo since the alert ($130).');
  assert.match(PW.failedText(job, null, 'layout', null, null).message, /stays at \$125: the edit page looked different/);
  assert.equal(PW.offlineText('Home laptop', 0).title, 'Price watch PC offline');
  assert.match(PW.offlineText('Home laptop', 0).message, /^Home laptop has been offline:/);
  assert.equal(PW.command(42), 'price cmp=42');

  assert.equal(PW.statusLine({ device: null }), 'Price watch · no price watch PC set — Settings');
  assert.match(PW.statusLine({ device: { name: 'Home laptop', online: false, since: Date.UTC(2027, 2, 1, 12, 40) } }), /^Price watch · Home laptop offline since .*\d\d:\d\d$/);
  assert.equal(PW.statusLine({ device: { name: 'Home laptop', online: true }, listings: [] }), 'Price watch · you have no active viagogo listing here');
  assert.match(PW.statusLine({ device: { name: 'Home laptop', online: true }, listings: [{ section: 'E106' }, { section: 'N105' }, { section: 'E106' }], next: Date.UTC(2027, 2, 1, 13, 15) }),
    /^Price watch · 3 listings in E106, N105 · on Home laptop · next .*\d\d:\d\d$/);
});
