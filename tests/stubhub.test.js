/* Run with:  node --test tests/
 *
 * Reading a StubHub event page (core/stubhub.js, docs/plans/stubhub.md
 * phase 2), from scrubbed stand-ins of what stubhub.ie showed on
 * 2026-12-06: the address, window.__INITIAL_STATE__, a listing as the
 * page's own list address gives it, the pages the list loads as it is
 * scrolled, the section list, filters and the fees switch, signed in or
 * out, StubHub's robot page; and what SK.market makes of a StubHub scan.
 * Phase 4: your own events, listings and sales as StubHub's My listings and
 * My sales pages get them (/bfx-mya/api/bfm/seller/…), scrubbed: made-up
 * numbers, and a buyer that must never be read.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/profit.js'));
require(path.join(ROOT, 'core/market.js'));
require(path.join(ROOT, 'core/stubhub.js'));
const SH = SK.stubhub;
const M = SK.market;

const EV = '107524102';
const loc = (q, p) => ({ hostname: 'www.stubhub.ie', pathname: p || `/backstreet-boys-las-vegas-tickets-12-26-2026/event/${EV}/`, search: q ? '?' + q : '', href: `https://www.stubhub.ie/backstreet-boys-las-vegas-tickets-12-26-2026/event/${EV}/${q ? '?' + q : ''}` });

/* a listing as the list address gives it (scrubbed) */
const listing = (n, sectionId, sectionName, amount, extra) => Object.assign({
  price: { amount, currency: 'USD' }, sectionId, sectionName, zoneId: 9001, zoneName: 'Lower Bowl',
  splitVector: [2, 4], sellerOwnInd: 0, seats: [{ listingId: 3342320000 + n, row: '10', seatNumber: '' }, { listingId: 3342320000 + n, row: '10', seatNumber: '' }],
  faceValue: null, listingType: 'Standard', sellerType: 'Broker'
}, extra);

/* a tiny document: scripts, getElementById, querySelector(All) for what core/stubhub.js asks */
function doc({ scripts = [], links = [], fees, title = '', body = '', captcha = false, h1 = '' } = {}) {
  const el = t => ({ textContent: t });
  return {
    title,
    scripts: scripts.map(el),
    body: { textContent: body },
    getElementById: id => (id === 'price-with-fees' && typeof fees === 'boolean' ? { checked: fees } : null),
    querySelector: s => (/captcha/.test(s) && captcha ? {} : s === 'h1' && h1 ? el(h1) : null),
    querySelectorAll: s => (s === 'a, button' ? links.map(el) : [])
  };
}
const STATE = {
  event: { id: Number(EV), name: 'Backstreet Boys Las Vegas Tickets', eventDateLocal: '2026-12-26T20:00:00-08:00', currencyCode: 'USD', venue: { id: 102777035, name: 'Sphere', city: 'Las Vegas' } },
  listings: {
    offset: 2, totalListings: 45, currency: 'USD', // offset: where the next page starts (2 listings here)
    data: [listing(1, 3322292, 'Section 107', 200), listing(2, 3322293, 'Section 108', 180, { sellerOwnInd: 1 })],
    sectionStats: [{ sectionId: 3322292, sectionName: 'Section 107', zoneId: 9001, zoneName: 'Lower Bowl' }, { sectionId: 3322293, sectionName: 'Section 108', zoneId: 9001, zoneName: 'Lower Bowl' }]
  },
  query: { data: {}, defaults: { priceWithFees: true } }
};
const script = st => `window.dataLayer = []; window.__INITIAL_STATE__ = ${JSON.stringify(st)}; window.x = {"a":"}"};`;

test('the address: stubhub.ie event pages only, and their number', () => {
  assert.equal(SH.isEventPage(loc()), true);
  assert.equal(SH.isEventPage(loc('', `/event/${EV}`)), true, '/event/<id> redirects to the full address');
  assert.equal(SH.isEventPage(loc('', '/backstreet-boys-tickets/performer/123')), false);
  assert.equal(SH.isEventPage({ hostname: 'www.viagogo.com', pathname: `/x/E-${EV}` }), false);
  assert.equal(SH.isEventPage({ hostname: 'stubhub.ie.evil.com', pathname: `/event/${EV}/` }), false);
  assert.equal(SH.eventIdOf(loc()), EV);
  assert.equal(SH.eventUrl(EV), `https://www.stubhub.ie/event/${EV}/`);
  assert.equal(SH.sellUrl(EV), `https://www.stubhub.ie/sell/sellTicket?eventIds=${EV}`);
  assert.equal(SH.sellUrl('abc'), '');
});

test('the page\'s state from its script tag, braces inside strings and all; the event\'s name, start and venue', () => {
  const st = SH.stateOf(doc({ scripts: ['var a = 1;', script(STATE)] }));
  assert.equal(st.listings.totalListings, 45);
  assert.equal(SH.stateOf(doc({ scripts: ['window.__INITIAL_STATE__ = {"broken": '] })), null);
  assert.deepEqual(SH.readEventInfo(null, st), { name: 'Backstreet Boys Las Vegas', start: '2026-12-26T20:00:00-08:00', venue: 'Sphere', city: 'Las Vegas', currency: 'USD', venueId: '102777035' });
  assert.equal(SH.readEventInfo(doc({ h1: ' Backstreet  Boys ' }), {}).name, 'Backstreet Boys', 'no state: the heading');
});

test('a listing becomes a row like viagogo\'s: section id, zone, name, row, price without fees, quantities, yours', () => {
  const r = SH.rowOf(listing(6, 3322292, 'Section 107', 200, { sellerOwnInd: 1, faceValue: { amount: 150, currency: 'USD' } }), 3);
  assert.equal(r.id, '3342320006');
  assert.equal(r.index, 3);
  assert.deepEqual([r.sprite, r.zone, r.section, r.zoneName, r.row], ['3322292', '9001', 'Section 107', 'Lower Bowl', '10']);
  assert.deepEqual([r.price, r.currency, r.qtyMin, r.qtyMax], [200, 'USD', 2, 4]);
  assert.equal(r.mine, true);
  assert.equal(r.anon, false);
  assert.deepEqual(r.face, { amount: 150, currency: 'USD' });
  const tbd = SH.rowOf(listing(7, 1, 'GA', 90, { splitVector: [], seats: [{ listingId: 99, row: 'To Be Defined' }, { listingId: 99, row: '' }] }), 0);
  assert.equal(tbd.row, '', '"To Be Defined" is no row');
  assert.deepEqual([tbd.qtyMin, tbd.qtyMax], [2, 2], 'no split list: the seats count');
  const none = SH.rowOf({ price: { amount: 0 }, seats: [] }, 5);
  assert.deepEqual([none.id, none.anon, none.price, none.currency], ['x5', true, null, '']);
});

test('the pages the list loads, read once each, in list order; how far they reach', () => {
  const first = SH.firstPage(STATE);
  assert.deepEqual([first.start, first.total, first.list.length], [0, 45, 2]);
  const second = SH.pageOf({ start: 2, rows: 20, totalListings: 45, currency: 'USD', listing: [listing(3, 3322292, 'Section 107', 210), listing(1, 3322292, 'Section 107', 200)] });
  assert.equal(SH.pageOf({ nothing: true }), null);
  const pages = { 2: second, 0: first };
  const rows = SH.readRows(pages);
  assert.deepEqual(rows.map(r => r.id), ['3342320001', '3342320002', '3342320003'], 'the listing seen twice is read once');
  assert.deepEqual(SH.listFooter(pages), { shown: 3, total: 45, covered: false });
  const last = SH.pageOf({ start: 40, totalListings: 45, listing: [1, 2, 3, 4, 5].map(n => listing(40 + n, 3322292, 'Section 107', 300)) });
  assert.equal(SH.listFooter({ 0: first, 2: second, 40: last }).covered, true, 'the pages reach the total');
  assert.equal(SH.listFooter({}), null);
  assert.equal(SH.listFooter({ 0: SH.pageOf({ start: 0, listing: [] }) }).covered, true, 'no total: an empty page is the end');
});

test('the first page in the state starts at 0: its offset is where the next page starts (stubhub.ie 2026-12-09)', () => {
  const twenty = Array.from({ length: 20 }, (_, i) => listing(100 + i, 3322289, 'Section 104', 150 + i));
  const st = { listings: { offset: 20, totalListings: 32, currency: 'USD', data: twenty } };
  const first = SH.firstPage(st);
  assert.deepEqual([first.start, first.list.length, first.total], [0, 20, 32]);
  assert.deepEqual(SH.listFooter({ [first.start]: first }), { shown: 20, total: 32, covered: false }, '20 of 32 is not the whole list');
  const next = SH.pageOf({ start: 20, totalListings: 32, listing: Array.from({ length: 12 }, (_, i) => listing(200 + i, 3322289, 'Section 104', 180 + i)) });
  const pages = { [first.start]: first, [next.start]: next };
  assert.equal(SH.readRows(pages).length, 32, 'the second page sits after the first, not on it');
  assert.equal(SH.listFooter(pages).covered, true);
  assert.equal(SH.firstPage({ listings: { offset: 0, data: twenty } }).start, 0, 'an offset of 0 stays 0');
  assert.equal(SH.firstPage({ listings: { data: twenty } }).start, 0, 'no offset: 0');
  assert.equal(SH.firstPage({ listings: { nothing: true } }), null);
  assert.equal(SH.firstPage(null), null);
});

test('sections: StubHub\'s own list first, then what the rows name', () => {
  const pages = { 0: SH.pageOf({ start: 0, totalListings: 1, listing: [listing(9, 3322299, 'Floor A', 500, { zoneId: 9002, zoneName: 'Floor' })] }) };
  assert.deepEqual(SH.readSections(STATE, pages), [
    { sprite: '3322292', zone: '9001', label: 'Section 107', zoneName: 'Lower Bowl' },
    { sprite: '3322293', zone: '9001', label: 'Section 108', zoneName: 'Lower Bowl' },
    { sprite: '3322299', zone: '9002', label: 'Floor A', zoneName: 'Floor' }
  ]);
});

test('filters: a section, a quantity, prices count; the fees switch and advert keys do not', () => {
  assert.deepEqual(SH.listFilters(loc('sid=3322292&quantity=2')), [{ key: 'sid', value: '3322292' }, { key: 'quantity', value: '2' }]);
  assert.deepEqual(SH.listFilters(loc('priceWithFees=false&utm_source=x&gclid=1&quantity=0&listingQty=')), []);
  assert.deepEqual(SH.listFilters('?a=b%20c#frag'), [{ key: 'a', value: 'b c' }]);
  assert.equal(SH.isMineLabel(' My Listing '), true);
  assert.equal(SH.isMineLabel('My Listings page'), false);
});

test('fees: the switch on the page first, then the address, then the state as loaded; the address without them', () => {
  assert.equal(SH.feesOn(doc({ fees: false }), loc(), STATE), false);
  assert.equal(SH.feesOn(doc({ fees: true }), loc('priceWithFees=false'), STATE), true, 'the switch is what the list shows now');
  assert.equal(SH.feesOn(doc(), loc('priceWithFees=false'), STATE), false);
  assert.equal(SH.feesOn(doc(), loc(), STATE), true, 'StubHub\'s default: with fees');
  assert.equal(SH.feesOn(doc(), loc(), { query: { data: { priceWithFees: false } } }), false);
  assert.equal(SH.feesOn(doc(), loc(), null), null);
  assert.equal(SH.noFeesUrl(loc('quantity=2')), `https://www.stubhub.ie/backstreet-boys-las-vegas-tickets-12-26-2026/event/${EV}/?quantity=2&priceWithFees=false`);
});

test('signed in to StubHub by its header; its robot page', () => {
  assert.equal(SH.signedIn(doc({ links: ['My Listings', 'Sign Out'] })), true);
  assert.equal(SH.signedIn(doc({ links: ['Sign In'] })), false);
  assert.equal(SH.signedIn(doc({ links: ['Help'] })), null);
  assert.equal(SH.isBotPage(doc({ title: 'Pardon Our Interruption', body: 'something about your browser made us think you were a bot' })), true);
  assert.equal(SH.isBotPage(doc({ captcha: true, scripts: [script(STATE)] })), true, 'a captcha box, whatever else');
  assert.equal(SH.isBotPage(doc({ scripts: [script(STATE)], body: 'unusual activity in this section' })), false, 'a page with its listing data is no robot page');
});

test('SK.market: a StubHub scan has its market, its own kind (sh|<currency>), says signed in from the header, and loses "removed"', () => {
  const store = M.emptyStore(EV, 'stubhub');
  assert.equal(store.market, 'stubhub');
  M.putAll(store, SH.readRows({ 0: SH.firstPage(STATE) }), true, 1000);
  store.scan = Object.assign({}, store.scan, { at: 1000, complete: true, signedIn: true });
  const snap = M.snapshotOf(store, { name: 'Backstreet Boys Las Vegas' }, 2000);
  assert.equal(snap.market, 'stubhub');
  assert.equal(snap.signedIn, true);
  assert.equal(M.kindOf(snap), 'sh|USD');
  assert.equal(M.kindOf({ market: 'viagogo', signedIn: true, currency: 'USD' }), 'in|USD', 'viagogo\'s kinds stay');
  assert.equal(M.kindOf({ signedIn: false, currency: 'EUR' }), 'out|EUR', 'no market: viagogo');
  assert.equal(M.marketOf({}), 'viagogo');
  assert.equal(M.goneWord('stubhub'), 'removed');
  assert.equal(M.goneWord('viagogo'), 'sold');
  assert.equal(M.marketLabel('stubhub'), 'StubHub');
});

/* ---------------- phase 4: your listings and sales ---------------- */

const SELLER = '0123456789ABCDEF0123456789ABCDEF';
const MY_EVENTS = { content: [{ eventId: 107500001, eventName: 'Backstreet Boys Las Vegas Tickets', performerId: 1, venueId: 102777035, venueDescription: 'Sphere', eventDate: '2026-12-26T20:00:00', saleEndDate: '2026-12-27T04:00:00', soldTickets: 0, totalQuantityTickets: 2 }], last: true, totalElements: 1 };
const MY_LISTING = { listingId: 3300000047, section: 'Section 107', row: '31', seats: [], isGa: false, quantity: 4, quantityRemain: 2, deliveryTypeList: ['PDF'], ticketType: 'ExtMobile',
  pricePerTicket: { amount: 550, currency: 'USD' }, payoutPerTicket: { amount: 500, currency: 'USD' }, status: 'ACTIVE',
  venueConfig: { section: { id: 3322292, name: 'Section 107' }, zone: { id: 660215, name: 'Level 100' } }, endDate: '2026-12-26T08:00:00' };
const MY_SALE = { saleId: '288700001', eventId: '107400001', listingId: '3400000001', quantity: 3, pricePerTicket: { amount: 43, currency: 'EUR' },
  section: 'Shortside Upper 534', rows: '15', row: '15', seats: '241,242,243', saleDate: '2026-11-11T19:26:29', status: 'DELIVERED',
  payoutPerTicket: { amount: 37.84, currency: 'EUR' }, totalPayout: { amount: 113.52, currency: 'EUR' },
  eventDescription: 'England vs Croatia - Nations League 2026-27', eventDate: '2026-11-12T19:45:00+0000', venueDescription: 'Wembley Stadium',
  buyerEmail: 'buyer@never.example', buyerFirstName: 'Never', buyerLastName: 'Kept', buyerId: 1234 };

test('phase 4: My listings and My sales pages, who you are, and the three addresses asked', () => {
  assert.equal(SH.myPageOf(loc('', '/my/listings')), 'listings');
  assert.equal(SH.myPageOf(loc('', '/my/sales')), 'sales');
  assert.equal(SH.myPageOf(loc('', '/my/orders')), '');
  assert.equal(SH.myPageOf({ hostname: 'my.viagogo.com', pathname: '/my/listings' }), '');
  assert.equal(SH.sellerIdOf(`a=1; session_userGUID=${SELLER.toLowerCase()}; b=2`), SELLER, 'the session_userGUID cookie');
  assert.equal(SH.sellerIdOf('track_session_userGUID=' + SELLER), '', 'not a lookalike');
  assert.equal(SH.sellerIdOf(''), '', 'none: signed out');
  for (const u of [SH.myUrls.events(SELLER, 0), SH.myUrls.listings(SELLER, '107500001', 1), SH.myUrls.sales(SELLER, 20)]) assert.equal(SH.isMyApi(u), true, u);
  assert.match(SH.myUrls.listings(SELLER, '107500001', 1), /listings\/v2\/0123456789ABCDEF0123456789ABCDEF\?eventId=107500001&page=1&perPage=20/);
  assert.equal(SH.isMyApi('/bfx-mya/api/bfm/order/1/tickets?x=1'), false, 'nothing else');
  assert.equal(SH.isMyApi(`/bfx-mya/api/bfm/seller/sales/${SELLER}/delete?x`), false);
});

test('phase 4: your events, then each one\'s listings: StubHub\'s words, the payout of what is left, the section id', () => {
  const { events, last } = SH.myEventsOf(MY_EVENTS);
  assert.equal(last, true);
  assert.deepEqual(events, [{ eventId: '107500001', title: 'Backstreet Boys Las Vegas', when: '2026-12-26T20:00:00', venue: 'Sphere', sold: 0, total: 2 }]);
  assert.equal(SH.myEventsOf({ content: [], last: false }).last, true, 'an empty page is the end');
  const { listings } = SH.myListingsOf({ content: [MY_LISTING], last: true }, events[0]);
  assert.deepEqual(listings[0], {
    id: '3300000047', market: 'stubhub', status: 'Active', title: 'Backstreet Boys Las Vegas', when: '2026-12-26T20:00:00', venue: 'Sphere', shEventId: '107500001',
    section: 'Section 107', sectionId: '3322292', zone: 'Level 100', row: '31', currency: 'USD', price: 550, payout: 1000, tickets: 2, endsAt: '2026-12-26T08:00:00'
  });
  assert.deepEqual(['ACTIVE', 'INACTIVE', 'EXPIRED', 'SOLD', 'PENDING', 'SOMETHING_NEW'].map(SH.listingWord), ['Active', 'Deactivated', 'Expired', 'Sold', 'Pending', 'Something New']);
  assert.equal(SH.myListingOf({ status: 'ACTIVE' }, events[0]), null, 'no number: not a listing');
});

test('phase 4: your sales: the order, its listing and event, the total payout; Delivered is not paid; nothing of the buyer', () => {
  const { sales, total, count } = SH.mySalesOf({ sales: { numFound: 4, sale: [MY_SALE] } });
  assert.deepEqual([total, count], [4, 1]);
  assert.deepEqual(sales[0], {
    id: '288700001', market: 'stubhub', listingId: '3400000001', shEventId: '107400001', title: 'England vs Croatia - Nations League 2026-27',
    when: '2026-11-12T19:45:00+0000', venue: 'Wembley Stadium', section: 'Shortside Upper 534', row: '15', seats: '241,242,243', tickets: 3,
    currency: 'EUR', amount: 113.52, status: 'Delivered', soldAt: '2026-11-11T19:26:29'
  });
  assert.doesNotMatch(JSON.stringify(sales), /never\.example|Never|Kept|1234/, 'the buyer is never read');
  assert.equal(SH.mySaleOf(Object.assign({}, MY_SALE, { seats: 'General Admission' })).seats, '', 'General Admission is no seat');
  assert.equal(SH.saleWord('PAID'), 'Complete', 'a payout that came is Complete (SK.sales.isPaid)');
  assert.equal(SH.saleWord('DELIVERED'), 'Delivered');
  assert.deepEqual(SH.mySalesOf({}), { sales: [], total: null, count: 0 });
});
