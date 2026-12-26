/* Run with:  node --test tests/
 *
 * viagogo's "just sold" toast on the sell pages: reading it, telling a new
 * sale from the same one seen again, matching it to an event, and the
 * spacing of the page refreshes.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/profit.js');
require('../core/viagogo.js');
const SK = require('../core/lastsales.js');
const L = SK.lastSales;

/* the toast's text pieces, in order, as copied from the page on 2026-11-04 */
const LINES = ['Tickets for Albania vs Finland - Nations League were just purchased!', 'S205 • 3 tickets', '$82.24', 'Just sold!'];

test('parseToast reads the section, tickets, price and event', () => {
  assert.deepEqual(L.parseToast(LINES), {
    title: 'Albania vs Finland - Nations League', section: 'S205', row: '', tickets: 3, price: 82.24, currency: 'USD'
  });
});

test('parseToast copes with a row, one ticket, euros and a "Section" word', () => {
  assert.deepEqual(L.parseToast(['Tickets for Kosovo vs Sweden was just purchased!', 'Section E102 • Row 4 • 1 ticket', '€1,045.50']), {
    title: 'Kosovo vs Sweden', section: 'E102', row: '4', tickets: 1, price: 1045.5, currency: 'EUR'
  });
});

test('parseToast says nothing when a part is missing', () => {
  assert.equal(L.parseToast(['Tickets for X were just purchased!', 'S205 • 3 tickets']), null);       // no price
  assert.equal(L.parseToast(['Tickets for X were just purchased!', '$82.24']), null);                 // no section
  assert.equal(L.parseToast(['S205 • 3 tickets', '$82.24']), null);                                    // no event
});

test('only the sell steps count, after a locale too, never the confirmation', () => {
  const at = (p, h = 'sell.viagogo.com') => ({ hostname: h, pathname: p, search: '' });
  assert.ok(L.isSellPage(at('/ww/Secure/Pipeline/Sell/TicketDetails/Quantity')));
  assert.ok(L.isSellPage(at('/Secure/Pipeline/Sell/PriceDetails')));
  assert.ok(!L.isSellPage(at('/ww/Secure/Pipeline/Sell/Confirmed')));
  assert.ok(!L.isSellPage(at('/ww/listings', 'my.viagogo.com')));
  assert.ok(!L.isSellPage(at('/Secure/Pipeline/Sell/Quantity', 'sell.example.com')));
  assert.equal(L.pipelineIdOf({ search: '?ID=02d09c84-45f7-4cf4-9591-64c4eea2ee0c' }), '02d09c84-45f7-4cf4-9591-64c4eea2ee0c');
  assert.equal(L.eventIdIn({ search: '?eventId=161613530&x=1' }), '161613530');
});

test('clean keeps what a sale shows and drops nonsense', () => {
  const s = L.clean({ title: ' Albania vs Finland - Nations League ', section: 'S205', tickets: '3', price: '82.239', currency: 'usd', vgEventId: 'E-1', when: 'Sat 14 Nov' });
  assert.deepEqual(s, {
    vgKey: 'albaniavsfinlandnationsleague', title: 'Albania vs Finland - Nations League', section: 'S205', row: '',
    tickets: 3, price: 82.24, currency: 'USD', when: 'Sat 14 Nov', vgEventId: '', listingId: ''
  });
  assert.equal(L.clean({ title: 'X', section: 'S1', tickets: 0, price: 5 }), null);
  assert.equal(L.clean({ title: 'X', section: 'S1', tickets: 2, price: 0 }), null);
  assert.equal(L.clean({ title: '', section: 'S1', tickets: 2, price: 5 }), null);
});

test('the same toast again is the same sale; a different one is new', () => {
  const a = Object.assign(L.clean({ title: 'Albania vs Finland - Nations League', section: 'S205', tickets: 3, price: 82.24, currency: 'USD' }), { firstSeen: 1000 });
  const b = Object.assign(L.clean({ title: 'Albania vs Finland - Nations League', section: 'N101', tickets: 2, price: 60, currency: 'USD' }), { firstSeen: 2000 });
  const other = Object.assign(L.clean({ title: 'Kosovo vs Sweden', section: 'S205', tickets: 3, price: 82.24, currency: 'USD' }), { firstSeen: 3000 });
  const saved = [a, b, other];
  /* the newest for this event is b: a toast showing b again is b */
  assert.deepEqual(L.compare(saved, L.clean({ title: 'Albania vs Finland - Nations League', section: 'N101', tickets: 2, price: 60, currency: 'USD' })), { latest: b, same: true });
  /* showing a again after b came in: a new sale with a's look (nothing tells them apart) */
  assert.equal(L.compare(saved, L.clean({ title: 'Albania vs Finland - Nations League', section: 'S205', tickets: 3, price: 82.24, currency: 'USD' })).same, false);
  /* a first sale for an event nobody saw yet */
  assert.deepEqual(L.compare(saved, L.clean({ title: 'Serbia vs Albania', section: 'A', tickets: 1, price: 9 })), { latest: null, same: false });
});

test('sameEvent: viagogo ID, then tracked event, then name and date', () => {
  const s = { vgKey: 'albaniavsfinlandnationsleague', title: 'Albania vs Finland - Nations League', when: 'Sat, 14 Nov • 8:45 PM', vgEventId: '', eventKey: 'ebileta:9' };
  assert.ok(L.sameEvent(s, { eventKey: 'ebileta:9' }));
  assert.ok(!L.sameEvent(s, { eventKey: 'ebileta:8' }));
  assert.ok(L.sameEvent(s, { title: 'Albania vs Finland - Nations League', when: '2026-11-14T20:45:00' }));
  assert.ok(!L.sameEvent(s, { title: 'Albania vs Finland - Nations League', when: '2026-11-15T20:45:00' }));
  assert.ok(L.sameEvent(Object.assign({}, s, { vgEventId: '161613530' }), { vgEventId: '161613530', eventKey: 'ebileta:1' }));
  assert.ok(!L.sameEvent(Object.assign({}, s, { vgEventId: '161613530' }), { vgEventId: '161613531', title: s.title }));
  const list = [Object.assign({}, s, { firstSeen: 1 }), Object.assign({}, s, { firstSeen: 5 }), { title: 'Other', firstSeen: 9 }];
  assert.deepEqual(L.forEvent(list, { eventKey: 'ebileta:9' }).map(x => x.firstSeen), [5, 1]);
});

test('reloads wait the picked minutes ± 20 %, never under 5 minutes', () => {
  assert.equal(L.nextDelay(15, 0), 12 * 60000);
  assert.equal(L.nextDelay(15, 1), 18 * 60000);
  assert.equal(L.nextDelay(1, 0.5), 5 * 60000);
  for (let i = 0; i < 50; i++) {
    const d = L.nextDelay(10);
    assert.ok(d >= 8 * 60000 && d <= 12 * 60000);
  }
});

/* ---------------- the scan of every event's sell page ---------------- */

test('sellUrl is viagogo\'s own Sell link for the event', () => {
  assert.equal(L.sellUrl('161613530'), 'https://www.viagogo.com/ww/Secure/Pipeline/Sell/Initialise?EventID=161613530');
  assert.equal(L.sellUrl('E-161613530'), 'https://www.viagogo.com/ww/Secure/Pipeline/Sell/Initialise?EventID=161613530');
  assert.equal(L.sellUrl(''), '');
  assert.equal(L.sellUrl('12'), '');
});

test('isLoginPage knows viagogo\'s sign-in pages and nothing else', () => {
  assert.equal(L.isLoginPage(new URL('https://my.viagogo.com/ww/login?returnUrl=x')), true);
  assert.equal(L.isLoginPage(new URL('https://www.viagogo.com/secure/login')), true);
  assert.equal(L.isLoginPage(new URL('https://sell.viagogo.com/ww/Secure/Pipeline/Sell/TicketDetails/Quantity?ID=1')), false);
  assert.equal(L.isLoginPage(new URL('https://example.com/login')), false);
});

test('isPastWhen: a date 2–200 days back this year is over, anything else is not', () => {
  const now = new Date(2026, 10, 5).getTime();                 // 5 Nov 2026
  assert.equal(L.isPastWhen('Sat, 18 Oct · 20:45', now), true);
  assert.equal(L.isPastWhen('Sat 14 Nov', now), false);
  assert.equal(L.isPastWhen('Wed, 4 Nov', now), false);         // yesterday: still sellable a moment
  assert.equal(L.isPastWhen('Sat, 10 Jan', now), false);        // next year
  assert.equal(L.isPastWhen('', now), false);
});

test('scanTargets: every event the team lists on, once, recent and not over', () => {
  const now = new Date(2026, 10, 5).getTime();
  const day = 86400000;
  const list = L.scanTargets({
    listings: [
      { vgEventId: '161613530', title: 'Albania vs Finland', when: 'Sat 14 Nov', eventKey: 'ebileta:1', seenAt: now - day },
      { vgEventId: '161613530', title: 'Albania vs Finland', when: 'Sat 14 Nov', seenAt: now - day },
      { vgEventId: '161600001', title: 'Old game', when: 'Sat, 18 Oct', seenAt: now - day },
      { vgEventId: '161600002', title: 'Not seen lately', when: 'Sat 21 Nov', seenAt: now - 30 * day },
      { vgEventId: '', title: 'No id', seenAt: now }
    ],
    teamPrices: [{ vgEventId: '161600003', title: 'Kosovo vs Sweden', when: 'Tue 17 Nov', seenAt: now - 2 * day }]
  }, now);
  assert.deepEqual(list.map(x => [x.vgEventId, x.source]), [['161613530', 'yours'], ['161600003', 'team']]);
  assert.equal(list[0].eventKey, 'ebileta:1');
});

test('scanPlan: the team\'s list adds events, leaves some out and sets their interval', () => {
  const now = new Date(2026, 10, 5).getTime();
  const src = {
    listings: [{ vgEventId: '161613530', title: 'Albania vs Finland', when: 'Sat 14 Nov', seenAt: now }],
    teamPrices: [{ vgEventId: '161600003', title: 'Kosovo vs Sweden', when: 'Tue 17 Nov', seenAt: now }],
    watch: {
      '161600003': { mode: 'off' },
      '161699999': { mode: 'add', title: 'Research: Serbia vs England', when: 'Sun 22 Nov', every: 60 },
      '161613530': { every: 2 }
    }
  };
  const plan = L.scanPlan(src, now);
  assert.deepEqual(plan.on.map(x => [x.vgEventId, x.source, x.every]),
    [['161613530', 'yours', 5], ['161699999', 'added', 60]], 'own interval, never under 5 min');
  assert.deepEqual(plan.off.map(x => [x.vgEventId, x.source]), [['161600003', 'team']]);
  assert.equal(plan.on[1].title, 'Research: Serbia vs England');
});

test('eventIdFrom: a viagogo link or the number', () => {
  assert.equal(L.eventIdFrom('https://www.viagogo.com/Sports-Tickets/Soccer/Albania-National-Football-Team-Tickets/E-161613530'), '161613530');
  assert.equal(L.eventIdFrom('https://www.viagogo.com/ww/Secure/Pipeline/Sell/Initialise?EventID=161613530'), '161613530');
  assert.equal(L.eventIdFrom(' 161613530 '), '161613530');
  assert.equal(L.eventIdFrom('hello'), '');
});

test('nextTarget: the longest-waiting event that is due and not set aside', () => {
  const now = 10 * 3600000;
  const hour = 3600000;
  const targets = [{ vgEventId: 'a' }, { vgEventId: 'b' }, { vgEventId: 'c' }, { vgEventId: 'd' }];
  const history = {
    a: { at: now - 2 * hour },
    b: { at: now - 3 * hour, skipUntil: now + hour },           // set aside
    c: { at: now - 10 * 60000 },                                // not due
    d: { at: now - 90 * 60000 }
  };
  assert.equal(L.nextTarget(targets, history, hour, now).vgEventId, 'a');
  assert.equal(L.nextTarget([{ vgEventId: 'e' }].concat(targets), history, hour, now).vgEventId, 'e');   // never visited first
  assert.equal(L.nextTarget([{ vgEventId: 'c' }], history, hour, now), null);
  assert.equal(L.nextTarget([{ vgEventId: 'c', every: 5 }], history, hour, now).vgEventId, 'c', 'its own interval wins');
});

test('scanGap is 45 to 75 seconds', () => {
  assert.equal(L.scanGap(0), 45000);
  assert.equal(L.scanGap(1), 75000);
});

test('recentSoldUrl is the sell page\'s own request, and needs a session', () => {
  assert.equal(L.recentSoldUrl('50e4a792-0922-41c1-a78f-4758882389ec'),
    'https://sell.viagogo.com/Secure/Pipeline/Sell/GetRecentlySoldListingForEvent?ID=50e4a792-0922-41c1-a78f-4758882389ec');
  assert.equal(L.recentSoldUrl('161613530'), '');
  assert.equal(L.recentSoldUrl(''), '');
});

test('parseRecentSold reads viagogo\'s answer as captured on 2026-11-06, and {} as nothing', () => {
  const json = { listingId: 14514628268, quantity: 1, section: 'N207', price: '$21.75', eventName: 'Albania vs Finland - Nations League',
    categoryImageUrl: 'https://media.stubhubstatic.com/x.jpg' };
  assert.deepEqual(L.parseRecentSold(json), {
    title: 'Albania vs Finland - Nations League', section: 'N207', row: '', tickets: 1, price: 21.75, currency: 'USD', listingId: '14514628268'
  });
  assert.equal(L.parseRecentSold({}), null);
  assert.equal(L.parseRecentSold(null), null);
  assert.equal(L.parseRecentSold({ listingId: 1, quantity: 2, section: 'N207', price: '', eventName: 'X' }), null);
  /* the same sale read off the page and asked of viagogo is the same sale */
  const fromApi = L.clean(L.parseRecentSold(json));
  const fromPage = L.clean(L.parseToast(['Tickets for Albania vs Finland - Nations League were just purchased!', 'N207 • 1 ticket', '$21.75', 'Just sold!']));
  assert.equal(L.fingerprint(fromApi), L.fingerprint(fromPage));
  assert.equal(fromApi.listingId, '14514628268');
});

test('compare: another listing is another sale, even at the same section, tickets and price', () => {
  const base = { title: 'Albania vs Finland', section: 'N207', tickets: 1, price: 21.75, currency: 'USD' };
  const saved = [Object.assign({}, L.clean(base), { id: '1', firstSeen: 1, listingId: '14514628268' })];
  assert.equal(L.compare(saved, L.clean(Object.assign({ listingId: '14514628268' }, base))).same, true);
  assert.equal(L.compare(saved, L.clean(Object.assign({ listingId: '14514699999' }, base))).same, false);
  assert.equal(L.compare(saved, L.clean(base)).same, true, 'the toast on a page has no listing: same as before');
});

test('compare: two events with the same name keep their own newest sale', () => {
  /* two nights of one show: the same name, two viagogo events */
  const title = 'Dua Lipa - Radical Optimism Tour';
  const night1 = { title, vgEventId: '161613530', section: 'N207', tickets: 2, price: 120, currency: 'USD', listingId: '14514628268' };
  const night2 = { title, vgEventId: '161613531', section: 'S105', tickets: 4, price: 300, currency: 'USD', listingId: '14514699999' };
  const x = Object.assign(L.clean(night1), { id: '1', firstSeen: 1000 });
  const y = Object.assign(L.clean(night2), { id: '2', firstSeen: 2000 });
  /* night 2's sale is the newest by name, yet night 1 asked again is still night 1's own sale */
  assert.deepEqual(L.compare([x, y], L.clean(night1)), { latest: x, same: true });
  assert.deepEqual(L.compare([x, y], L.clean(night2)), { latest: y, same: true });
  /* a first sale for night 1 is new even though night 2 has one */
  assert.deepEqual(L.compare([y], L.clean(night1)), { latest: null, same: false });
  /* a toast with no event ID still goes by the name */
  const noId = Object.assign({}, night2, { vgEventId: '', listingId: '' });
  assert.equal(L.compare([x, y], L.clean(noId)).same, true);
  /* an old sale saved with no event ID still counts for either night */
  const old = Object.assign(L.clean(Object.assign({}, night1, { vgEventId: '' })), { id: '0', firstSeen: 500 });
  assert.deepEqual(L.compare([old], L.clean(night1)), { latest: old, same: true });
});

test('compare: viagogo\'s display price moves by cents, and the same sale stays the same', () => {
  const base = { title: 'Albania vs Serbia', vgEventId: '161613530', section: 'N207', tickets: 2, currency: 'USD' };
  const at = (price, listingId) => L.clean(Object.assign({ price, listingId }, base));
  const saved = [Object.assign(at(185.26, '14514628268'), { id: '1', firstSeen: 1 })];
  /* the same listing: $185.28, and whatever the rate does over days */
  assert.equal(L.compare(saved, at(185.28, '14514628268')).same, true);
  assert.equal(L.compare(saved, at(176.40, '14514628268')).same, true, 'drift adds up while a sale stays the newest');
  /* still a new sale: another listing, or another ticket count from the same one */
  assert.equal(L.compare(saved, at(185.26, '14514699999')).same, false);
  assert.equal(L.compare(saved, L.clean(Object.assign({}, base, { price: 185.26, listingId: '14514628268', tickets: 3 }))).same, false);
  /* a toast on a page has no listing: within 2% is the same price, more is another sale */
  assert.equal(L.compare(saved, at(185.28, '')).same, true);
  assert.equal(L.compare(saved, at(181.60, '')).same, true, '2% under');
  assert.equal(L.compare(saved, at(179.00, '')).same, false, 'over 3% under');
  const toast = [Object.assign(at(185.26, ''), { id: '2', firstSeen: 2 })];
  assert.equal(L.compare(toast, at(185.30, '14514628268')).same, true, 'a toast, then the scan with its listing');
  assert.equal(L.compare(toast, at(195, '14514628268')).same, false);
});

/* the team's rates on 1 Dec: 82 lek a dollar */
const FX = { '2026-12-01': { USD: 82, EUR: 95.6 } };
const DEC1 = new Date(2026, 11, 1, 23, 38).getTime();

test('sectorsIn / inSectors: the per-sector filter of an event\'s sales', () => {
  const sales = [
    { section: 'E', tickets: 2 }, { section: '105', tickets: 4 }, { section: 'BLOCK E', tickets: 3 },
    { section: '101', tickets: 1 }, { section: '', tickets: 9 }, { section: 'S205', tickets: '2' },
  ];
  const secs = L.sectorsIn(sales);
  assert.deepEqual(secs.map(s => s.key), ['101', '105', 'e', 's205'], 'by name, numbers in order, no blank section');
  assert.deepEqual(secs.find(s => s.key === 'e'), { key: 'e', section: 'E', sales: 2, tickets: 5 }, '"BLOCK E" and "E" are one sector');
  assert.equal(L.inSectors(sales, []), sales, 'none picked: every sale');
  assert.equal(L.inSectors(sales, null), sales);
  assert.deepEqual(L.inSectors(sales, ['e', '101']).map(s => s.section), ['E', 'BLOCK E', '101'], 'several picked, order kept');
  assert.deepEqual(L.inSectors(sales, ['nope']), []);
  assert.deepEqual(L.sectorsIn(null), []);
});

test('sectionKey: viagogo\'s "BLOCK E" and the toast\'s "E" are one section', () => {
  assert.equal(L.sectionKey('BLOCK E'), 'e');
  assert.equal(L.sectionKey('Block E'), 'e');
  assert.equal(L.sectionKey('E'), 'e');
  assert.equal(L.sectionKey('Section 101'), '101');
  assert.equal(L.sectionKey('S205'), 's205', 'a letter that only starts like a word stays');
  assert.equal(L.sectionKey('VIP C'), 'vipc');
  assert.equal(L.sectionKey('Block'), 'block', 'nothing left: the whole name');
  /* the toast line is read without the word, viagogo's answer keeps it */
  const toast = L.parseToast(['Tickets for Max Amini were just purchased!', 'Block E • 2 tickets', '$65.98', 'Just sold!']);
  const api = L.parseRecentSold({ listingId: 14600000001, quantity: 2, section: 'BLOCK E', price: '$65.98', eventName: 'Max Amini' });
  assert.equal(toast.section, 'E');
  assert.equal(api.section, 'BLOCK E');
  assert.equal(L.sectionKey(toast.section), L.sectionKey(api.section));
});

test('kept in dollars: a price in lek is turned at the team\'s rate of its day', () => {
  const toUsd = L.dollarsWith(FX, {});
  assert.equal(toUsd(8722, 'ALL', DEC1), 106.37);
  assert.equal(toUsd(240867, 'ALL', DEC1), 2937.4);
  assert.equal(toUsd(100, 'EUR', DEC1), 116.59);
  assert.equal(toUsd(65.98, 'USD', DEC1), 65.98);
  assert.equal(toUsd(65.98, '', DEC1), 65.98, 'no currency: viagogo\'s dollars');
  assert.equal(toUsd(100, 'GBP', DEC1), null, 'no rate: null');
  assert.equal(L.dollarsWith({}, {})(8722, 'ALL', DEC1), null, 'no rates at all: null');
  const lek = L.clean(L.parseRecentSold({ listingId: 14600000002, quantity: 2, section: 'BLOCK E', price: '8,722 L', eventName: 'Max Amini' }));
  assert.equal(lek.currency, 'ALL');
  const usd = L.inDollars(lek, toUsd, DEC1);
  assert.equal(usd.price, 106.37);
  assert.equal(usd.currency, 'USD');
  assert.equal(L.inDollars(lek, L.dollarsWith({}, {}), DEC1), null, 'no rate: not kept at all');
  assert.equal(L.inDollars(Object.assign({}, lek, { price: 65.98, currency: '' }), toUsd, DEC1).currency, 'USD');
});

test('compare: one sale read by the scan and by a toast, in dollars or lek, is one sale (2026-12-02)', () => {
  const toUsd = L.dollarsWith(FX, {});
  const save = (list, read) => {
    const it = L.inDollars(L.clean(Object.assign({ vgEventId: '161700018' }, read)), toUsd, DEC1);
    const { same } = L.compare(list, it, { toUsd });
    if (!same) list.push(Object.assign(it, { id: String(list.length + 1), firstSeen: DEC1 + list.length }));
    return list;
  };
  const api = (price, listingId, section = 'BLOCK E', quantity = 2) => L.parseRecentSold({ listingId, quantity, section, price, eventName: 'Max Amini' });
  const toast = price => L.parseToast(['Tickets for Max Amini were just purchased!', 'Block E • 2 tickets', price, 'Just sold!']);
  /* Max Amini on 30 Nov: BLOCK E, E, BLOCK E, E… */
  const a = [];
  for (const r of [api('$65.98', 14600000001), toast('$65.98'), api('$65.98', 14600000001), toast('$65.98'), api('$65.98', 14600000001)]) save(a, r);
  assert.equal(a.length, 1);
  /* Backstreet Boys: $2,937.08, 240,867 L, $2,937.08… from one listing */
  const b = [];
  for (const p of ['$2,937.08', '240,867 L', '$2,937.08', '240,867 L']) save(b, api(p, 14600000003, '201', 6));
  assert.equal(b.length, 1);
  assert.equal(b[0].currency, 'USD');
  /* the lek read first: kept in dollars, and the toast in dollars after it is the same sale */
  const c = [];
  for (const r of [api('8,722 L', 14600000002), toast('$106.35'), api('$106.35', 14600000002)]) save(c, r);
  assert.deepEqual(c.map(s => [s.section, s.price, s.currency]), [['BLOCK E', 106.37, 'USD']]);
  /* real sales still come in: another listing, another section, another ticket count */
  const d = [];
  for (const r of [api('$65.98', 14600000001), toast('$65.98'), api('$65.98', 14600000009), api('$196.08', 14600000005, 'BLOCK B'), api('$98.04', 14600000005, 'BLOCK B', 1)]) save(d, r);
  assert.equal(d.length, 4);
  /* a row saved in lek before this change still counts, once in dollars */
  const old = [Object.assign(L.clean({ title: 'Max Amini', vgEventId: '161700018', section: 'BLOCK E', tickets: 2, price: 8722, currency: 'ALL' }), { id: '1', firstSeen: DEC1 })];
  assert.equal(L.compare(old, L.inDollars(L.clean(Object.assign({ vgEventId: '161700018' }, toast('$106.35'))), toUsd, DEC1), { toUsd }).same, true);
});

test('sessionsFrom reads viagogo\'s list of sell sessions in the browser', () => {
  const raw = JSON.stringify({
    '161613530': { pipelineStateId: '50e4a792-0922-41c1-a78f-4758882389ec', lastUpdated: 1793949954985 },
    '161600003': { pipelineStateId: '4d27d558-0000-41c1-a78f-4758882389ec', lastUpdated: 1793940000000 },
    junk: { pipelineStateId: 'x' }
  });
  assert.deepEqual(L.sessionsFrom(raw), {
    '161613530': { id: '50e4a792-0922-41c1-a78f-4758882389ec', at: 1793949954985 },
    '161600003': { id: '4d27d558-0000-41c1-a78f-4758882389ec', at: 1793940000000 }
  });
  assert.deepEqual(L.sessionsFrom(JSON.stringify({ state: { '161613530': { pipelineStateId: '50e4a792-0922-41c1-a78f-4758882389ec' } } })),
    { '161613530': { id: '50e4a792-0922-41c1-a78f-4758882389ec', at: 0 } }, 'wrapped');
  assert.deepEqual(L.sessionsFrom('not json'), {});
  assert.deepEqual(L.sessionsFrom(null), {});
});

test('isBotAnswer: 403, 429 or DataDome\'s page', () => {
  assert.equal(L.isBotAnswer(403, ''), true);
  assert.equal(L.isBotAnswer(429, ''), true);
  assert.equal(L.isBotAnswer(200, '{"url":"https://geo.captcha-delivery.com/captcha/?initialCid=x"}'), true);
  assert.equal(L.isBotAnswer(200, '{"listingId":1}'), false);
  assert.equal(L.isBotAnswer(404, 'not found'), false);
});

test('priceSplit and priceText: the total and what each ticket comes to', () => {
  const fmt = (n, c) => `${c === 'USD' ? '$' : c + ' '}${n}`;
  assert.deepEqual(L.priceSplit({ price: 100, tickets: 4 }), { total: 100, each: 25 });
  assert.deepEqual(L.priceSplit({ price: 82.24, tickets: 3 }), { total: 82.24, each: 27.41 });
  assert.deepEqual(L.priceSplit({ price: null, tickets: 3 }), { total: null, each: null });
  assert.equal(L.priceText({ price: 100, tickets: 4, currency: 'USD' }, fmt), '$100 | $25/pc');
  assert.equal(L.priceText({ price: 21.75, tickets: 1, currency: 'USD' }, fmt), '$21.75', 'one ticket: no split');
  assert.equal(L.priceText({ price: 90, tickets: 2, currency: 'EUR' }, fmt), 'EUR 90 | EUR 45/pc');
});

test('byDay and dayLine: each day\'s sales, tickets and heading, newest day first', () => {
  const at = (d, h) => new Date(2026, 10, d, h, 0).getTime();
  const list = [
    { id: 'a', tickets: 4, firstSeen: at(6, 18) },
    { id: 'b', tickets: 2, firstSeen: at(6, 9) },
    { id: 'c', tickets: 3, firstSeen: at(5, 22) },
    { id: 'd', tickets: 1, firstSeen: at(3, 12) }
  ];
  const days = L.byDay(list);
  assert.deepEqual(days.map(g => [g.day, g.sales.map(s => s.id).join(''), g.tickets]), [
    ['2026-11-06', 'ab', 6], ['2026-11-05', 'c', 3], ['2026-11-03', 'd', 1]
  ]);
  const now = at(6, 20);
  assert.equal(L.dayLine(days[0], now), 'Today · 6 Nov · 6 tickets · 2 sales');
  assert.equal(L.dayLine(days[1], now), 'Yesterday · 5 Nov · 3 tickets · 1 sale');
  assert.equal(L.dayLine(days[2], now), 'Tue 3 Nov · 1 ticket · 1 sale');
  assert.equal(L.dayLabel(new Date(2025, 11, 30).getTime(), now), 'Tue 30 Dec 2025');
  assert.deepEqual(L.byDay([]), []);
});

test('scanQueue: the next turns, one request per gap, a turn more to start a session', () => {
  const now = 1e12;
  const t = [{ vgEventId: '1000001' }, { vgEventId: '1000002' }, { vgEventId: '1000003', every: 60 }];
  const h = { '1000001': { at: now - 31 * 60000 }, '1000002': { at: now - 10 * 60000 }, '1000003': { at: 0 } };
  const q = L.scanQueue(t, h, 30 * 60000, { now, gapMs: 60000, withSession: ['1000001', '1000002', '1000003'] });
  assert.equal(q['1000003'], now, 'never asked: first');
  assert.equal(q['1000001'], now + 60000);
  assert.equal(q['1000002'], now + 20 * 60000, 'not due before its interval');
  const late = L.scanQueue(t, h, 30 * 60000, { now, startAt: now + 3600000, gapMs: 60000 });
  assert.ok(Object.values(late).every(v => v >= now + 3600000), 'nothing before a block ends');
  assert.equal(late['1000003'], now + 3600000 + 60000, 'a turn to start its session first');
  const skip = L.scanQueue([{ vgEventId: '1000001' }], { '1000001': { at: 0, skipUntil: now + 5000 } }, 30 * 60000, { now, gapMs: 60000, withSession: ['1000001'] });
  assert.equal(skip['1000001'], now + 5000);
});

test('requestsPerHour', () => {
  assert.equal(L.requestsPerHour([{ vgEventId: '1' }, { vgEventId: '2', every: 60 }], 30), 3);
  assert.equal(L.requestsPerHour(Array.from({ length: 200 }, (_, i) => ({ vgEventId: String(i) })), 15), 60, 'never more than the gap allows');
});

test('scanPlan: every viagogo event an upcoming event links joins, with no listing and no 14-day window', () => {
  require('../core/events.js');
  const now = Date.UTC(2026, 10, 5, 12);
  const ev = (key, over) => Object.assign({ key, title: key, site: null, status: 'scheduled', startsOn: '2026-11-20', startsTime: '20:45', venue: { tz: 'Europe/Tirane' }, links: [] }, over);
  const src = {
    listings: [{ vgEventId: '161613530', title: 'Albania vs Finland', when: 'Sat 14 Nov', seenAt: now }],
    events: {
      a: ev('ev:a', { title: 'Albania vs Finland', links: [{ market: 'viagogo', id: '161613530' }, { market: 'stubhub', id: '9' }] }),
      b: ev('ev:b', { title: 'Kosovo vs Sweden', links: [{ market: 'viagogo', id: '161600003' }, { market: 'viagogo', id: '161600004' }] }),
      c: ev('ev:c', { status: 'cancelled', links: [{ market: 'viagogo', id: '161600005' }] }),
      d: ev('ev:d', { startsOn: '2026-11-01', links: [{ market: 'viagogo', id: '161600006' }] }),
      e: ev('ev:e', { links: [{ market: 'viagogo', id: '161600007' }] }),
      f: { key: 'ebileta:1', title: 'Old site event', date: 'Sht 26 sht 2026 20:45', links: [{ market: 'viagogo', id: '161600008' }] }
    },
    watch: { '161600007': { mode: 'off' } }
  };
  const plan = L.scanPlan(src, now);
  assert.deepEqual(plan.on.map(x => [x.vgEventId, x.source, x.eventKey]).sort(),
    [['161600003', 'event', 'ev:b'], ['161600004', 'event', 'ev:b'], ['161613530', 'yours', 'ev:a']], 'cancelled, over and left out are not scanned');
  assert.deepEqual(plan.off.map(x => [x.vgEventId, x.source]), [['161600007', 'event']], '"Leave out" still leaves one out');
  assert.equal(plan.on.find(x => x.vgEventId === '161600003').title, 'Kosovo vs Sweden');
  assert.ok(plan.on.find(x => x.vgEventId === '161600003').when.includes('20:45'));
  assert.equal(L.SOURCE_TEXT.event, 'an event links it');
});

test("a sale's event as the lists name it: its name and day, no #number (owner 2026-12-11)", () => {
  const now = new Date(2026, 11, 11).getTime();
  assert.equal(L.eventDay('2026-09-26', now), 'Sat 26 Sep');
  assert.equal(L.eventDay('2027-03-25', now), 'Thu 25 Mar 2027', 'another year says so');
  assert.equal(L.eventDay('Sat, 26 Sep', now), 'Sat 26 Sep', "viagogo's own date text, without its comma");
  assert.equal(L.eventDay('', now), '');
  assert.equal(L.eventLine({ eventNum: 18, eventTitle: 'Max Amini', eventDate: '2026-12-20', title: 'Max Amini Tickets', when: 'Sun, 20 Dec' }, now), 'Max Amini · Sun 20 Dec');
  assert.equal(L.eventLine({ eventTitle: 'Max Amini', eventDate: '', when: 'Sun, 20 Dec' }, now), 'Max Amini · Sun 20 Dec', "no day on the event: viagogo's");
  assert.equal(L.eventLine({ eventTitle: '', title: 'Albania vs Belarus - Nations League', when: 'Sat, 26 Sep' }, now), 'Albania vs Belarus - Nations League · Sat 26 Sep', "not matched: viagogo's title and date");
  assert.equal(L.eventLine({ title: 'Albania vs Finland', when: '' }, now), 'Albania vs Finland');
  assert.equal(L.eventLine({}, now), '');
});

test('answerText: what Get last sale now came back with, the same words in the drawer and the app', () => {
  const sale = { section: 'E106', tickets: 2, price: 170, currency: 'USD' };
  assert.equal(L.answerText({ kind: 'sale', sale }, s => `${s.section}!`), 'New sale saved: E106!.', 'the caller says how a sale reads');
  assert.match(L.answerText({ kind: 'sale', sale }), /^New sale saved: E106 · 2 tickets · 170 USD \| 85 USD\/pc\.$/, 'with no caller wording, a plain one');
  assert.match(L.answerText({ kind: 'same', sale }), /still shows the last saved sale \(E106/);
  assert.equal(L.answerText({ kind: 'none' }), 'viagogo has no sale to show for this event.');
  assert.match(L.answerText({ kind: 'blocked', blockedUntil: Date.now() + 3600000 }), /^Not asked: viagogo's bot check is on until /);
  assert.equal(L.answerText({ kind: 'blocked' }), "Not asked: viagogo's bot check is on.");
  assert.match(L.answerText({ kind: 'timeout' }), /^No PC answered\./, 'the app: no PC took the ask');
  assert.equal(L.answerText({ kind: 'error', why: 'HTTP 500' }), 'No answer: HTTP 500.');
  assert.equal(L.answerText(null), 'No answer.');
  assert.ok(L.answerOk({ kind: 'sale' }) && L.answerOk({ kind: 'none' }) && !L.answerOk({ kind: 'blocked' }) && !L.answerOk({ kind: 'timeout' }));
  assert.equal(L.BY_TEXT.app, 'from the app, with Get last sale now');
});

/* ---------------- the charts (the app's Sold tab) ---------------- */

test('median and quantile: the middle of the prices', () => {
  assert.equal(L.median([]), null);
  assert.equal(L.median(null), null);
  assert.equal(L.median([5]), 5);
  assert.equal(L.median([9, 1, 5]), 5, 'sorted first');
  assert.equal(L.median([1, 2, 3, 10]), 2.5, 'even: the mean of the two middle ones');
  assert.equal(L.median([2, NaN, 'x', 4]), 3, 'only numbers count');
  assert.equal(L.quantile([], 0.5), null);
  assert.equal(L.quantile([10, 20, 30, 40, 50], 0.25), 20);
  assert.equal(L.quantile([10, 20], 0.5), 15, 'between the two nearest');
});

test('eachUsd: a sale\'s price per ticket, in dollars', () => {
  const toUsd = L.dollarsWith(FX, {});
  assert.equal(L.eachUsd({ price: 100, tickets: 4, currency: 'USD', firstSeen: DEC1 }, toUsd), 25);
  assert.equal(L.eachUsd({ price: 8722, tickets: 2, currency: 'ALL', firstSeen: DEC1 }, toUsd), 53.19, 'lek at the rate of its day');
  assert.equal(L.eachUsd({ price: 8722, tickets: 2, currency: 'ALL', firstSeen: DEC1 }, null), null, 'no rate: no price');
  assert.equal(L.eachUsd({ price: 100, tickets: 0 }, toUsd), null, 'no ticket count: no price per ticket');
  assert.equal(L.eachUsd({ price: 0, tickets: 2 }, toUsd), null);
});

test('topSectors: the sectors with the most tickets keep the colours', () => {
  const sales = [
    { section: 'E', tickets: 2 }, { section: '105', tickets: 4 }, { section: 'BLOCK E', tickets: 3 },
    { section: '101', tickets: 1 }, { section: '102', tickets: 1 }
  ];
  assert.deepEqual(L.topSectors(sales, 2), ['e', '105'], '"BLOCK E" and "E" add up');
  assert.deepEqual(L.topSectors(sales, 4), ['e', '105', '101', '102'], 'a tie goes by name');
  assert.deepEqual(L.topSectors(sales, 0), []);
  assert.deepEqual(L.topSectors(null, 3), []);
});

test('overTime: one point per priced sale, every day from first to last', () => {
  const at = (d, h) => new Date(2026, 11, d, h).getTime();
  const sales = [
    { section: 'E', tickets: 2, price: 100, currency: 'USD', firstSeen: at(3, 20) },
    { section: '105', tickets: 1, price: 40, currency: 'USD', firstSeen: at(1, 9) },
    { section: 'BLOCK E', tickets: 4, price: 200, currency: 'USD', firstSeen: at(1, 18) },
    { section: '105', tickets: 2, price: 0, currency: 'USD', firstSeen: at(3, 21) },
    { section: '105', tickets: 1, price: 10, currency: 'USD', firstSeen: 0 }
  ];
  const t = L.overTime(sales);
  assert.deepEqual(t.points.map(p => [p.each, p.key]), [[40, '105'], [50, 'e'], [50, 'e']], 'oldest first, per ticket');
  assert.equal(t.noPrice, 1, 'the sale with no price is counted, not drawn');
  assert.deepEqual(t.days.map(d => d.day), ['2026-12-01', '2026-12-02', '2026-12-03'], 'the empty day in between too');
  assert.deepEqual(t.days.map(d => d.tickets), [5, 0, 4]);
  assert.deepEqual(t.days.map(d => d.median), [45, null, 50]);
  assert.deepEqual(t.days[0].bySector, { 105: 1, e: 4 });
  assert.deepEqual(t.days[2].bySector, { e: 2, 105: 2 }, 'a sale with no price still sold its tickets');
  assert.equal(t.days[1].at, new Date(2026, 11, 2).getTime(), 'a day starts at its midnight');
  const longer = L.overTime(sales, { to: at(5, 12) });
  assert.equal(longer.days.length, 5, 'the days run on to `to`');
  assert.deepEqual(L.overTime([]), { points: [], days: [], noPrice: 0 });
  assert.deepEqual(L.overTime(null).days, []);
});

test('overTime: a clock change does not skip or repeat a day', () => {
  const from = new Date(2026, 2, 27, 12).getTime(), to = new Date(2026, 3, 1, 12).getTime();
  const t = L.overTime([{ section: 'A', tickets: 1, price: 5, firstSeen: from }, { section: 'A', tickets: 1, price: 5, firstSeen: to }]);
  assert.deepEqual(t.days.map(d => d.day), ['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31', '2026-04-01']);
});

test('sectorPrices: each sector\'s prices per ticket, the best-paying first', () => {
  const toUsd = L.dollarsWith(FX, {});
  const sales = [
    { section: 'E', tickets: 2, price: 100, currency: 'USD', firstSeen: DEC1 },
    { section: 'BLOCK E', tickets: 1, price: 70, currency: 'USD', firstSeen: DEC1 },
    { section: 'E', tickets: 1, price: 30, currency: 'USD', firstSeen: DEC1 },
    { section: '105', tickets: 2, price: 8722, currency: 'ALL', firstSeen: DEC1 },
    { section: '101', tickets: 2, price: 0, firstSeen: DEC1 },
    { section: '', tickets: 2, price: 50, firstSeen: DEC1 }
  ];
  const s = L.sectorPrices(sales, { toUsd });
  assert.deepEqual(s.map(x => x.key), ['105', 'e'], 'by median, highest first; no priced sale or no section: left out');
  const e = s[1];
  assert.deepEqual(e.prices, [30, 50, 70]);
  assert.equal(e.median, 50);
  assert.equal(e.low, 30);
  assert.equal(e.high, 70);
  assert.equal(e.q1, 40);
  assert.equal(e.q3, 60);
  assert.equal(e.sales, 3);
  assert.equal(e.tickets, 4);
  assert.equal(e.section, 'E', 'the name its first sale gave');
  assert.equal(s[0].median, 53.19, 'lek turned into dollars');
  assert.deepEqual(L.sectorPrices(null), []);
});
