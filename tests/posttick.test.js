/* Run with:  node --test tests/
 *
 * Posttick serves event pages on two paths: the older events on
 * /c/<organiser>/<show>/<lang>/, the newer ones (Max Amini, Istanbul,
 * 15.12.2026) on /events/c/<organiser>/<show>/<lang>, each a 404 on the
 * other's. Both must name the same event, its page must be asked for where
 * it lives, and its prices must keep the currency the page sells in.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/rules.js'));
require(path.join(ROOT, 'core/registry.js'));
require(path.join(ROOT, 'core/profit.js'));
require(path.join(ROOT, 'sites/posttick.js'));
const site = SK.site('posttick');
const PT = SK.posttick;

const ISTANBUL = 'https://posttick.com/events/c/abstraction_media/2026_12_15_max_amini_icc_istanbul/en';
const TIRANA = 'https://posttick.com/c/maxamini2027/2026_11_27_max_amini_pallati_i_kongreseve_albania_930pm/en/';
const WS = 'cafb000b-bff5-4bf9-a7eb-d512c5a0f067';
const EV = '8a48aff2-240a-4cbc-8e82-e5ceb35fd602';

/* the parts of the Istanbul page the adapter reads, as posttick writes them */
const PAGE = `<html><head><title>Max Amini - 12/15/2026 - Istanbul - Turkey - posttick.com</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Event","name":"Max Amini Live in Istanbul",
"startDate":"2026-12-15T19:30:00+03:00","doorTime":"2026-12-15T18:30:00+03:00","eventStatus":"https://schema.org/EventScheduled",
"offers":{"@type":"AggregateOffer","priceCurrency":"USD","availability":"https://schema.org/InStock","lowPrice":"25.00","highPrice":"350.00"}}</script>
</head><body><div id="seat_plan"></div><script>
  new seatsio.SeatingChart({
    divId: 'seat_plan',
    workspaceKey: '${WS}',
    event: '${EV}',
    pricing: { prices: [
      { "category": "Roast Free", "price": 350 },
      { "category": "CAT 1", "price": 245 },
      { "category": "CAT 10", "price": 25 }
    ], priceFormatter: function (price) { return '$' + price; } },
    language: 'en'
  }).render();
</script></body></html>`;

test('both page paths name the same kind of event', () => {
  assert.equal(site.eventFromUrl(ISTANBUL), 'abstraction_media/2026_12_15_max_amini_icc_istanbul');
  assert.equal(site.eventFromUrl(ISTANBUL + '/'), 'abstraction_media/2026_12_15_max_amini_icc_istanbul');
  assert.equal(site.eventFromUrl(ISTANBUL + '?utm=x#seats'), 'abstraction_media/2026_12_15_max_amini_icc_istanbul');
  assert.equal(site.eventFromUrl(TIRANA), 'maxamini2027/2026_11_27_max_amini_pallati_i_kongreseve_albania_930pm');
  assert.equal(site.eventFromUrl('https://www.posttick.com/events/c/org/show/de'), 'org/show');
  /* an organiser's own page is not an event */
  assert.equal(site.eventFromUrl('https://posttick.com/events/c/abstraction_media/en'), null);
  assert.equal(site.eventFromUrl('https://posttick.com/c/maxamini2027/en/'), null);
  assert.equal(site.eventFromUrl('https://posttick.com/events/assets/js/shop.js'), null);
  assert.equal(site.eventFromUrl('https://posttick.com/'), null);
  assert.deepEqual(SK.eventForUrl(ISTANBUL), {
    site: 'posttick', siteId: 'abstraction_media/2026_12_15_max_amini_icc_istanbul',
    key: 'posttick:abstraction_media/2026_12_15_max_amini_icc_istanbul'
  });
});

test('an event remembers which path its page is on', () => {
  assert.deepEqual(site.extraFromUrl(ISTANBUL), { path: 'events/c' });
  assert.deepEqual(site.extraFromUrl(TIRANA), { path: 'c' });
  assert.deepEqual(site.extraFromUrl('https://example.com/'), {});

  const siteId = 'abstraction_media/2026_12_15_max_amini_icc_istanbul';
  assert.equal(site.eventUrl({ siteId, extra: { path: 'events/c' } }),
    'https://posttick.com/events/c/abstraction_media/2026_12_15_max_amini_icc_istanbul/en/');
  /* tracked before there were two paths: /c/, as it always was */
  assert.equal(site.eventUrl({ siteId: 'maxamini2027/x', extra: {} }), 'https://posttick.com/c/maxamini2027/x/en/');
  assert.equal(site.eventUrl({ siteId: 'maxamini2027/x' }), 'https://posttick.com/c/maxamini2027/x/en/');
  assert.equal(site.eventUrl({ siteId: 'maxamini2027/x', extra: { path: '../evil' } }), 'https://posttick.com/c/maxamini2027/x/en/');
});

test('the Istanbul page: chart keys, prices and their currency', () => {
  const page = PT.parsePage(PAGE);
  assert.equal(page.workspaceKey, WS);
  assert.equal(page.eventKey, EV);
  assert.equal(page.title, 'Max Amini - 12/15/2026 - Istanbul - Turkey');
  assert.deepEqual(page.prices, { 'Roast Free': 350, 'CAT 1': 245, 'CAT 10': 25 });
  assert.equal(page.currency, '$');

  assert.equal(PT.parseCurrency('"priceCurrency":"EUR"'), '€');
  assert.equal(PT.parseCurrency('"priceCurrency": "TRY"'), 'TRY');
  assert.equal(PT.parseCurrency('<html>no offer</html>'), null);
});

test('the Istanbul page: when the show starts, on the venue\'s clock (not the door time)', () => {
  assert.equal(PT.parsePage(PAGE).date, '2026-12-15 19:30');
  assert.equal(PT.parseStart('"startDate": "2026-12-11T22:00:00+03:00"'), '2026-12-11 22:00');
  assert.equal(PT.parseStart('"startDate":"2026-12-11"'), '2026-12-11');
  /* the older /c/ pages say nothing: their title has the date and time */
  assert.equal(PT.parseStart('<title>Max Amini - 11.12.2026 - 7:00 PM - posttick.com</title>'), '');
});

/* a stand-in for the service worker's request queue and cache */
function fakeCtx(pages) {
  const asked = [];
  const cache = {};
  const ctx = {
    asked,
    net: {
      async text(url) {
        asked.push(url);
        if (!(url in pages)) throw new Error(`HTTP 404 for ${url}`);
        return pages[url];
      },
      async json(url) {
        asked.push(url);
        assert.match(url, /cdn-eu\.seatsio\.net\/system\/public\/.+\/rendering-info\?event_key=/);
        return {
          chartKey: 'chart-1', drawingVersion: 370, format: 1, channels: [], forSaleConfigsPerEvent: {},
          categories: [{ key: 1, label: 'CAT 1', color: '#c00' }, { key: 12, label: 'CAT 10', color: '#0c0' }, { key: 9, label: 'Roast Free', color: '#00c' }]
        };
      },
      async buffer() { throw new Error('the drawing comes from the cache in these tests'); }
    },
    cacheGet: async name => cache[name],
    cacheSet: async (name, value) => { cache[name] = value; }
  };
  cache.layout = {
    shape: 3, version: 370, chartKey: 'chart-1',
    sectors: [{ label: 'VIP A', rows: [{ label: '1', seats: [{ label: '1', x: 0, y: 0, cat: 1, id: 'VIP A-1-1' }] }] }]
  };
  return ctx;
}

test('a newer event is loaded from /events/c/, in dollars', async () => {
  const siteId = 'abstraction_media/2026_12_15_max_amini_icc_istanbul';
  const url = 'https://posttick.com/events/c/abstraction_media/2026_12_15_max_amini_icc_istanbul/en/';
  const ctx = fakeCtx({ [url]: PAGE });
  const got = await site.loadEvent({ siteId, extra: site.extraFromUrl(ISTANBUL) }, ctx);
  assert.equal(ctx.asked[0], url);
  assert.equal(got.title, 'Max Amini - 12/15/2026 - Istanbul - Turkey');
  assert.equal(got.date, '2026-12-15 19:30');
  /* what the lists show, as the worker saves it from the load */
  assert.deepEqual(SK.util.splitEventTitle(got.title, { date: got.date }),
    { name: 'Max Amini', date: '2026-12-15', time: '19:30', venue: 'Istanbul, Turkey' });
  assert.equal(got.extra.path, 'events/c');
  assert.equal(got.extra.workspaceKey, WS);
  assert.equal(got.extra.eventKey, EV);
  assert.equal(got.extra.currency, '$');
  assert.deepEqual(got.sectors, [{ id: 'VIP A', code: 'VIP A', name: 'VIP A', meta: { seats: 1 } }]);
  assert.equal(got.cats['1'].price, 245);
  assert.equal(got.cats['12'].price, 25);
  assert.equal(got.cats['9'].price, 350);
  assert.equal(site.currency({ extra: got.extra }), '$');
});

test('an event with no path yet finds its page on the other one, and keeps it', async () => {
  const siteId = 'abstraction_media/2026_12_15_max_amini_icc_istanbul';
  const url = 'https://posttick.com/events/c/abstraction_media/2026_12_15_max_amini_icc_istanbul/en/';
  const ctx = fakeCtx({ [url]: PAGE });
  const got = await site.loadEvent({ siteId, extra: {} }, ctx);
  assert.deepEqual(ctx.asked.slice(0, 2), ['https://posttick.com/c/abstraction_media/2026_12_15_max_amini_icc_istanbul/en/', url]);
  assert.equal(got.extra.path, 'events/c');
  assert.equal(got.extra.eventKey, EV);
});

test('a page that cannot be read leaves the chart keys of the last load working', async () => {
  const ctx = fakeCtx({});
  const had = { path: 'events/c', workspaceKey: WS, eventKey: EV, region: 'eu', currency: '$', pagePrices: { 'CAT 1': 245 } };
  const got = await site.loadEvent({ siteId: 'abstraction_media/2026_12_15_max_amini_icc_istanbul', title: 'Max Amini Istanbul', extra: had }, ctx);
  assert.equal(got.extra.eventKey, EV);
  assert.equal(got.extra.currency, '$');
  assert.equal(got.extra.path, 'events/c');
  assert.equal(got.cats['1'].price, 245);
  /* and an event never loaded has nothing to fall back on */
  await assert.rejects(site.loadEvent({ siteId: 'org/unknown', extra: {} }, fakeCtx({})), /HTTP 404/);
});

test('the Tirana show keeps its checked euro table', async () => {
  const siteId = 'maxamini2027/2026_11_27_max_amini_pallati_i_kongreseve_albania_930pm';
  const ctx = fakeCtx({ [TIRANA]: '<html><title>Max Amini - posttick.com</title></html>' });
  const got = await site.loadEvent({ siteId, extra: {} }, ctx);
  assert.equal(ctx.asked[0], TIRANA);
  assert.equal(got.extra.path, 'c');
  assert.equal(got.extra.currency, '€');
  assert.equal(got.cats['1'].price, 182);
});

/* ---------------- Düsseldorf, 04.01.2027 ------------------------------ */

const DUESSELDORF = 'https://posttick.com/events/c/abstraction_media/2027_01_04_max_amini_mitsubishi_duesseldorf/en';

test('Düsseldorf: its link, and 01/04/2027 is 4 January at the time the page states', () => {
  assert.equal(site.eventFromUrl(DUESSELDORF), 'abstraction_media/2027_01_04_max_amini_mitsubishi_duesseldorf');
  assert.deepEqual(site.extraFromUrl(DUESSELDORF), { path: 'events/c' });
  const page = PT.parsePage(`<title>Max Amini - 01/04/2027 7:00 PM - Düsseldorf - Germany - posttick.com</title>
    <script type="application/ld+json">{"startDate":"2027-01-04T19:00:00+01:00","doorTime":"2027-01-04T17:30:00+01:00",
    "offers":{"priceCurrency":"EUR"}}</script><script>seatsio.SeatingChart({ workspaceKey: "${WS}", event: "${EV}",
    pricing: { prices: [{ "category": "Roast Free", "price": 400 }, { "category": "CAT 10", "price": 30 }] } })</script>`);
  assert.equal(page.title, 'Max Amini - 01/04/2027 7:00 PM - Düsseldorf - Germany');
  assert.equal(page.date, '2027-01-04 19:00');
  assert.equal(page.currency, '€');
  assert.equal(page.workspaceKey, WS);
  assert.deepEqual(page.prices, { 'Roast Free': 400, 'CAT 10': 30 });
  /* the title alone reads both ways; the page's own date wins */
  assert.deepEqual(SK.util.splitEventTitle(page.title, { date: page.date }),
    { name: 'Max Amini', date: '2027-01-04', time: '19:00', venue: 'Düsseldorf, Germany' });
});

/* each side bench is drawn as two pieces under one name; a seat's x/y is
 * measured from its own piece's corner, as seats.io sends them */
const BENCH = {
  subChart: {
    sections: [
      { label: 'Block A', topLeft: { x: 731, y: 624 }, categoryKey: 1,
        subChart: { rows: [{ label: '1', seats: [{ label: '1', x: 10, y: 10 }, { label: '2', x: 30, y: 10, categoryKey: 2 }] }] } },
      /* the lower piece: seats 1-90, top to bottom 3, 2, 1 here */
      { label: 'Sperrsitz links', topLeft: { x: 307.77, y: 601.65 },
        subChart: { rows: [{ label: 'Sperrsitz links', seats: [
          { label: '3', x: 14, y: 30, categoryKey: 12 }, { label: '2', x: 14, y: 52, categoryKey: 12 }, { label: '1', x: 14, y: 74, categoryKey: 12 }] }] } },
      { label: 'Block B', topLeft: { x: 1343, y: 624 }, subChart: { rows: [] } },
      /* the upper piece, drawn last: seats 91-116, here 5 and 4 */
      { label: 'Sperrsitz links', topLeft: { x: 307.46, y: 2.55 },
        subChart: { rows: [{ label: 'Sperrsitz links', seats: [
          { label: '5', x: 14, y: 540, categoryKey: 11 }, { label: '4', x: 14, y: 562, categoryKey: 11 }] }] } }
    ]
  }
};

test('Düsseldorf: a section drawn in two pieces is one sector, with every seat on the whole chart', () => {
  const layout = PT.buildLayout(BENCH);
  assert.deepEqual(layout.map(s => s.label), ['Block A', 'Sperrsitz links'], 'one sector per name; an empty section is none');
  const bench = layout[1];
  const seats = bench.rows.flatMap(r => r.seats);
  assert.deepEqual(seats.map(s => s.label), ['3', '2', '1', '5', '4']);
  /* the ids are the chart's own labels, the same for both pieces */
  assert.deepEqual(seats.map(s => s.id), ['3', '2', '1', '5', '4'].map(n => `Sperrsitz links-Sperrsitz links-${n}`));
  assert.deepEqual([seats[0].x, seats[0].y], [307.77 + 14, 601.65 + 30]);
  assert.deepEqual([seats[3].x, seats[3].y], [307.46 + 14, 2.55 + 540]);
  assert.deepEqual(layout[0].rows[0].seats.map(s => [s.x, s.y, s.cat]), [[741, 634, 1], [761, 634, 2]]);
});

test('Düsseldorf: the merged bench runs end to end, so seats together are found across both pieces', () => {
  const bench = PT.buildLayout(BENCH)[1];
  const seats = bench.rows.flatMap(r => r.seats.map(s => ({ row: r.label, label: s.label, x: s.x, y: s.y, free: true, cat: s.cat, id: s.id })));
  const scan = SK.rules.packScan('Sperrsitz links', seats, site.rowOrder);
  assert.equal(scan.rows.length, 1);
  assert.equal(scan.total, 5);
  assert.equal(scan.available, 5);
  /* top to bottom: 5, 4 above the aisle, then 3, 2, 1 */
  assert.deepEqual(scan.rows[0].s.map(p => p[0]), ['5', '4', '3', '2', '1']);
  assert.deepEqual(scan.cats, { 11: { total: 2, avail: 2 }, 12: { total: 3, avail: 3 } });
});

/* seats.io's format 0: every byte shifted by a hash of the chart key */
function encode0(obj, key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (29 * h % 10007 + key.charCodeAt(i)) % 10007;
  return Uint8Array.from(Buffer.from(JSON.stringify(obj)), b => (b + (h & 63)) & 0xff).buffer;
}

test('Düsseldorf: a layout cached before the pieces were merged is built again, once', async () => {
  const cache = {
    layout: { version: 663, chartKey: 'chart-d', sectors: [{ label: 'Sperrsitz links', rows: [] }, { label: 'Sperrsitz links', rows: [] }] }
  };
  const asked = [];
  const ctx = {
    net: {
      async text() { return `<title>Max Amini - posttick.com</title><script>seatsio.SeatingChart({ workspaceKey: "${WS}", event: "${EV}" })</script>`; },
      async json() { return { chartKey: 'chart-d', drawingVersion: 663, format: 0, channels: [], forSaleConfigsPerEvent: {}, categories: [] }; },
      async buffer(url) { asked.push(url); return encode0(BENCH, 'chart-d'); }
    },
    cacheGet: async name => cache[name],
    cacheSet: async (name, value) => { cache[name] = value; }
  };
  const ev = { siteId: 'abstraction_media/2027_01_04_max_amini_mitsubishi_duesseldorf', extra: site.extraFromUrl(DUESSELDORF) };
  const got = await site.loadEvent(ev, ctx);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /\/charts\/chart-d\/published\/663\/format\/0$/);
  assert.deepEqual(got.sectors, [
    { id: 'Block A', code: 'A', name: 'Block A', meta: { seats: 2 } },
    { id: 'Sperrsitz links', code: 'Sperrsitz links', name: 'Sperrsitz links', meta: { seats: 5 } }
  ]);
  assert.equal(cache.layout.shape, 3);
  /* the next load reads it from the cache */
  await site.loadEvent(Object.assign({}, ev, { extra: got.extra }), ctx);
  assert.equal(asked.length, 1);
});

/* posttick re-prices seats per event (seats.io objectCategories): in
 * Düsseldorf 73 seats of D were drawn CAT 4 (130 €) and sell as CAT 5 (90 €),
 * 360 of J drawn CAT 9 (40 €) sell as CAT 10 (30 €) */
test('the seat\'s category for this event wins over the drawing\'s, and keeps the drawing\'s type', () => {
  const catOf = PT.eventCategories({ objectCategories: { 'Block D-3-7': '4', 'Block J-1-1': 8, 'X-1-1': 'vip', 'X-1-2': '' } });
  assert.equal(catOf('Block D-3-7', 3), 4);
  assert.equal(catOf('Block J-1-1', 7), 8);
  assert.equal(catOf('X-1-1', 1), 'vip');
  assert.equal(catOf('X-1-2', 1), 1, 'an empty one is no change');
  assert.equal(catOf('Block D-3-8', 3), 3, 'a seat not re-priced keeps its own');
  assert.equal(PT.eventCategories({})('A-1-1', 5), 5);
  assert.equal(PT.eventCategories({ objectCategories: [] })('0', 5), 5);
  assert.equal(PT.eventCategories(null)('A-1-1', 5), 5);
});

test('Düsseldorf: a scan prices re-priced seats as the chart does, and follows posttick when it changes them', async () => {
  const cache = { layout: { shape: 3, version: 663, chartKey: 'chart-d', sectors: PT.buildLayout(BENCH) } };
  let overrides = { 'Block A-1-2': '4', 'Sperrsitz links-Sperrsitz links-5': '8' };
  const ctx = {
    net: {
      async json() { return { chartKey: 'chart-d', drawingVersion: 663, format: 0, channels: [], forSaleConfigsPerEvent: {}, categories: [], objectCategories: overrides }; },
      async buffer(url) { assert.match(url, /object-statuses/); return encode0({}, 'chart-d'); }
    },
    cacheGet: async name => cache[name],
    cacheSet: async (name, value) => { cache[name] = value; }
  };
  const ev = { siteId: 'abstraction_media/2027_01_04_max_amini_mitsubishi_duesseldorf', extra: { workspaceKey: WS, eventKey: EV, region: 'eu', chartKey: 'chart-d' } };
  const got = await site.scan(ev, ['Block A', 'Sperrsitz links'], ctx);
  const cat = (res, sec, label) => res.results[sec].seats.find(s => s.label === label).cat;
  assert.equal(cat(got, 'Block A', '1'), 1, 'drawn with the section\'s category, not re-priced');
  assert.equal(cat(got, 'Block A', '2'), 4, 'drawn as 2, sold as 4');
  assert.equal(cat(got, 'Sperrsitz links', '5'), 8);
  assert.equal(cat(got, 'Sperrsitz links', '4'), 11);
  /* what the sidebar, the price chips and the app's dots count */
  assert.deepEqual(SK.rules.packScan('Block A', got.results['Block A'].seats, site.rowOrder).cats,
    { 1: { total: 1, avail: 1 }, 4: { total: 1, avail: 1 } });
  /* never stored with the drawing: posttick puts the seat back, the next scan follows */
  assert.equal(cache.layout.sectors[0].rows[0].seats[1].cat, 2);
  overrides = {};
  assert.equal(cat(await site.scan(ev, ['Block A'], ctx), 'Block A', '2'), 2);
});

test('the buy price is in the currency the event sells in', () => {
  const P = SK.profit;
  const cats = { 1: { price: 245 }, 12: { price: 25 } };
  assert.deepEqual(P.buyPriceOf({ site: 'posttick', event: { cats, extra: { currency: '$' } }, request: { cats: ['1'] } }),
    { amount: 245, currency: 'USD', source: 'picked price', range: null });
  assert.equal(P.buyPriceOf({ site: 'posttick', event: { cats, extra: { currency: '€' } }, request: { cats: ['1'] } }).currency, 'EUR');
  /* tracked before the currency was read: euro, as before */
  assert.equal(P.buyPriceOf({ site: 'posttick', event: { cats }, request: { cats: ['1'] } }).currency, 'EUR');
});

/* ---------------- Hamburg, 11.01.2027 --------------------------------- */

const HAMBURG = 'https://posttick.com/events/c/abstraction_media/2027_01_11_max_amini_cch_hamburg/en';
const HAMBURG_ID = 'abstraction_media/2027_01_11_max_amini_cch_hamburg';

test('Hamburg: its link, and 01/11/2027 is 11 January at the time the page states', () => {
  assert.equal(site.eventFromUrl(HAMBURG), HAMBURG_ID);
  assert.deepEqual(site.extraFromUrl(HAMBURG), { path: 'events/c' });
  assert.equal(site.eventUrl({ siteId: HAMBURG_ID, extra: { path: 'events/c' } }), HAMBURG + '/');
  const page = PT.parsePage(`<title>Max Amini - 01/11/2027 5:30 PM - Hamburg - Germany - posttick.com</title>
    <script type="application/ld+json">{"name":"Max Amini Live in Hamburg","startDate":"2027-01-11T17:30:00+01:00",
    "doorTime":"2027-01-11T16:30:00+01:00","offers":{"priceCurrency":"EUR"}}</script>
    <script>seatsio.SeatingChart({ workspaceKey: "${WS}", event: "3cb61d2b-2c4d-4af1-a073-961adde7ab4b",
    pricing: { prices: [{ "category": "Roast Free", "price": 400 }, { "category": "CAT R", "price": 30 }, { "category": "CAT RB", "price": 0 }] } })</script>`);
  assert.equal(page.title, 'Max Amini - 01/11/2027 5:30 PM - Hamburg - Germany');
  assert.equal(page.date, '2027-01-11 17:30');
  assert.equal(page.currency, '€');
  assert.equal(page.eventKey, '3cb61d2b-2c4d-4af1-a073-961adde7ab4b');
  assert.deepEqual(page.prices, { 'Roast Free': 400, 'CAT R': 30, 'CAT RB': 0 });
  /* 01/11 reads as 1 November too; the page's own date wins */
  assert.deepEqual(SK.util.splitEventTitle(page.title, { date: page.date }),
    { name: 'Max Amini', date: '2027-01-11', time: '17:30', venue: 'Hamburg, Germany' });
});

/* CCH Hamburg is drawn on two floors, each measured from its own corner:
 * "Parkett" (Parkett and Hochparkett, by the stage) and "Rang" (the balcony,
 * Rang and Seitenrang). There is no subChart at the top at all. */
const FLOORS = {
  venueType: 'WITH_SECTIONS_AND_FLOORS',
  subChartFloors: [
    { floorName: '1', floorDisplayName: 'Parkett', sections: [
      { label: 'Parkett Links', topLeft: { x: 962.05, y: 1145.29 }, categoryKey: 2,
        subChart: { rows: [{ label: '1', seats: [{ label: '1', x: 10, y: 20, categoryKey: 1 }, { label: '2', x: 30, y: 20 }] }] } },
      { label: 'Parkett Mitte', topLeft: { x: 486.87, y: 1144.78 },
        subChart: { rows: [{ label: '1A', seats: [{ label: '1', x: 10, y: 20, categoryKey: 12 }] },
                           { label: '2', seats: [{ label: '21', x: 10, y: 50, categoryKey: 2 }, { label: '22', x: 30, y: 50, categoryKey: 2 }] }] } }
    ] },
    { floorName: '2', floorDisplayName: 'Rang', sections: [
      { label: 'Rang Mitte', topLeft: { x: 541.91, y: 0.14 },
        subChart: { rows: [{ label: '30', seats: [{ label: '25', x: 12, y: 8, categoryKey: 9 }, { label: '26', x: 32, y: 8, categoryKey: 9 }] }] } },
      { label: 'Seitenrang Links', topLeft: { x: 1244.1, y: 573.91 },
        subChart: { rows: [{ label: '1', seats: [{ label: '1', x: 5, y: 5, categoryKey: 2 }] }] } }
    ] }
  ]
};

test('Hamburg: a chart drawn on floors gives the sectors of every floor, lower floor first', () => {
  const layout = PT.buildLayout(FLOORS);
  assert.deepEqual(layout.map(s => s.label), ['Parkett Links', 'Parkett Mitte', 'Rang Mitte', 'Seitenrang Links']);
  const seats = layout.flatMap(s => s.rows.flatMap(r => r.seats));
  /* the ids are the chart's own labels, as posttick's object statuses name them */
  assert.deepEqual(seats.map(s => s.id), ['Parkett Links-1-1', 'Parkett Links-1-2', 'Parkett Mitte-1A-1', 'Parkett Mitte-2-21',
    'Parkett Mitte-2-22', 'Rang Mitte-30-25', 'Rang Mitte-30-26', 'Seitenrang Links-1-1']);
  /* each seat on its own floor, from its own section's corner */
  assert.deepEqual([seats[0].x, seats[0].y, seats[0].cat], [972.05, 1165.29, 1]);
  assert.equal(seats[1].cat, 2, 'drawn with the section\'s category');
  assert.deepEqual([seats[5].x, seats[5].y], [553.91, 8.14]);
  /* a one-floor chart reads as before */
  assert.deepEqual(PT.buildLayout(BENCH).map(s => s.label), ['Block A', 'Sperrsitz links']);
  assert.deepEqual(PT.buildLayout({}), []);
  assert.deepEqual(PT.buildLayout({ subChartFloors: [null, {}] }), []);
});

test('Hamburg: a layout cached as no sectors (before floors were read) is built again, and scans every floor', async () => {
  const cache = { layout: { shape: 2, version: 119, chartKey: 'chart-h', sectors: [] } };
  const asked = [];
  const info = {
    chartKey: 'chart-h', drawingVersion: 119, format: 0, channels: [], categories: [{ key: 1, label: 'CAT 1' }, { key: 2, label: 'CAT 2' }],
    /* house seats (FOH, camera) are held back for this event */
    forSaleConfigsPerEvent: { [EV]: { forSale: false, objects: ['Parkett Mitte-1A-1'] } },
    objectCategories: { 'Parkett Links-1-2': '1' }
  };
  const ctx = {
    net: {
      async text() { return `<title>Max Amini - posttick.com</title><script>seatsio.SeatingChart({ workspaceKey: "${WS}", event: "${EV}" })</script>`; },
      async json() { return info; },
      async buffer(url) {
        asked.push(url);
        if (/object-statuses/.test(url)) return encode0({ a: { objectLabelOrUuid: 'Rang Mitte-30-26', status: 'booked' } }, 'chart-h');
        return encode0(FLOORS, 'chart-h');
      }
    },
    cacheGet: async name => cache[name],
    cacheSet: async (name, value) => { cache[name] = value; }
  };
  const ev = { siteId: HAMBURG_ID, extra: site.extraFromUrl(HAMBURG) };
  const got = await site.loadEvent(ev, ctx);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /\/charts\/chart-h\/published\/119\/format\/0$/);
  assert.deepEqual(got.sectors.map(s => [s.id, s.code, s.meta.seats]),
    [['Parkett Links', 'Parkett Links', 2], ['Parkett Mitte', 'Parkett Mitte', 3], ['Rang Mitte', 'Rang Mitte', 2], ['Seitenrang Links', 'Seitenrang Links', 1]]);
  assert.equal(cache.layout.shape, 3);

  const res = await site.scan(Object.assign({}, ev, { extra: Object.assign({}, got.extra, { eventKey: EV }) }), got.sectors.map(s => s.id), ctx);
  assert.equal(asked.length, 2, 'the drawing came from the cache; only the statuses were asked for');
  assert.deepEqual(res.errors, []);
  const free = id => res.results[id].seats.filter(s => s.free).map(s => s.id);
  assert.deepEqual(free('Parkett Mitte'), ['Parkett Mitte-2-21', 'Parkett Mitte-2-22'], 'the held-back house seat is not free');
  assert.deepEqual(free('Rang Mitte'), ['Rang Mitte-30-25'], 'a sold seat on the upper floor is not free');
  assert.equal(res.results['Parkett Links'].seats[1].cat, 1, 're-priced for this event');
});

/* ---------------- Tonhalle Düsseldorf, 05.01.2027 --------------------- */

const TONHALLE = 'https://posttick.com/events/c/abstraction_media/2027_01_05_max_amini_tonhalle_duesseldorf/en';
const TONHALLE_ID = 'abstraction_media/2027_01_05_max_amini_tonhalle_duesseldorf';
const TONHALLE_EV = '46a243fd-cced-4791-aff0-248736cb0d82';
/* the parts of its page the adapter reads, as posttick writes them */
const TONHALLE_PAGE = `<html><head><title>Max Amini - 01/05/2027 5:00 PM - Düsseldorf - Germany - posttick.com</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Event","name":"Max Amini Live in Düsseldorf",
"startDate":"2027-01-05T17:00:00+01:00","doorTime":"2027-01-05T16:00:00+01:00","eventStatus":"https://schema.org/EventScheduled",
"location":{"@type":"Place","name":"Tonhalle Düsseldorf","address":{"@type":"PostalAddress","streetAddress":"Ehrenhof 1, 40479 Düsseldorf",
"addressLocality":"Düsseldorf","addressCountry":"Germany"}},
"offers":{"@type":"AggregateOffer","priceCurrency":"EUR","availability":"https://schema.org/InStock"}}</script>
</head><body><script>
  new seatsio.SeatingChart({ divId: 'chart', workspaceKey: "${WS}", event: "${TONHALLE_EV}",
    pricing: { prices: [
      { "category": "Roast Free", "price": 400 }, { "category": "CAT 3", "price": 125 },
      { "category": "CAT 4", "price": 105 }, { "category": "CAT 5", "price": 80 }, { "category": "CAT RB", "price": 0 }
    ], showSectionPricingOverlay: false } }).render();
</script></body></html>`;

test('Tonhalle: its link, 01/05/2027 is 5 January, and the hall is the page\'s, not the title\'s city', () => {
  assert.equal(site.eventFromUrl(TONHALLE), TONHALLE_ID);
  assert.equal(site.eventFromUrl(TONHALLE + '?_gl=1*cpjhix*_ga*MTU4'), TONHALLE_ID, 'a link with tracking still names it');
  assert.deepEqual(site.extraFromUrl(TONHALLE), { path: 'events/c' });
  const page = PT.parsePage(TONHALLE_PAGE);
  assert.equal(page.title, 'Max Amini - 01/05/2027 5:00 PM - Düsseldorf - Germany');
  assert.equal(page.date, '2027-01-05 17:00');
  assert.equal(page.currency, '€');
  assert.equal(page.workspaceKey, WS);
  assert.equal(page.eventKey, TONHALLE_EV);
  assert.deepEqual(page.prices, { 'Roast Free': 400, 'CAT 3': 125, 'CAT 4': 105, 'CAT 5': 80, 'CAT RB': 0 });
  assert.equal(page.venue, 'Tonhalle Düsseldorf');
  /* the title ends in the city alone, as the 4 January show's at Mitsubishi Electric Halle does */
  assert.deepEqual(SK.util.splitEventTitle(page.title, { date: page.date }),
    { name: 'Max Amini', date: '2027-01-05', time: '17:00', venue: 'Düsseldorf, Germany' });
});

test('the hall a posttick page names: its schema.org location, unescaped', () => {
  assert.equal(PT.parseVenue('"location":{"@type":"Place","name":"Mitsubishi Electric Halle - D.LIVE","address":{"@type":"PostalAddress"}}'),
    'Mitsubishi Electric Halle - D.LIVE');
  assert.equal(PT.parseVenue('"location": { "@type": "Place", "name": "Tonhalle D\\u00fcsseldorf" }'), 'Tonhalle Düsseldorf');
  assert.equal(PT.parseVenue('"location":{"name":"CCH - Congress Center Hamburg"}'), 'CCH - Congress Center Hamburg');
  assert.equal(PT.parseVenue('"location":{"name":"Halle &amp; Saal"}'), 'Halle & Saal');
  assert.equal(PT.parseVenue('"location":{"address":{"name":"Ehrenhof"}}'), '', 'a name inside the address is not the hall');
  assert.equal(PT.parseVenue('<html>no event</html>'), '');
  /* the Istanbul page says nothing of its hall */
  assert.equal(PT.parsePage(PAGE).venue, '');
});

test('Tonhalle: a load keeps the hall; a page that names none leaves it empty, but set', async () => {
  const ctx = fakeCtx({ [TONHALLE + '/']: TONHALLE_PAGE });
  const got = await site.loadEvent({ siteId: TONHALLE_ID, extra: site.extraFromUrl(TONHALLE) }, ctx);
  assert.equal(ctx.asked[0], TONHALLE + '/');
  assert.equal(got.extra.hall, 'Tonhalle Düsseldorf');
  assert.equal(got.extra.eventKey, TONHALLE_EV);
  assert.equal(got.extra.currency, '€');
  assert.equal(site.venueOnPage, true, 'the worker places the event by the hall, once loaded');
  /* a page with no schema.org location: '', so the title's venue stands */
  const old = await site.loadEvent({ siteId: 'maxamini2027/2026_11_27_max_amini_pallati_i_kongreseve_albania_930pm', extra: {} },
    fakeCtx({ [TIRANA]: '<html><title>Max Amini - posttick.com</title></html>' }));
  assert.equal(old.extra.hall, '');
  /* a page that cannot be read keeps the hall of the last load */
  const kept = await site.loadEvent({ siteId: TONHALLE_ID, extra: Object.assign({}, got.extra) }, fakeCtx({}));
  assert.equal(kept.extra.hall, 'Tonhalle Düsseldorf');
});

/* Tonhalle draws a centre block as two halves under one name, odd seats left
 * of the aisle and even ones right: "3 . Parkett D rechts" (posttick's own
 * spelling) is both halves of 3. Parkett D, and "Rang D links" both of Rang
 * D. Real positions from the chart, row 8, each from its own half's corner. */
const AISLE = {
  subChart: {
    sections: [
      { label: '3 . Parkett D rechts', topLeft: { x: 918.98, y: 1183.66 },
        subChart: { rows: [{ label: '8', seats: [
          { label: '2', x: 34.49, y: 102.77, categoryKey: 5 }, { label: '4', x: 55.55, y: 101.15, categoryKey: 5 }, { label: '6', x: 76.53, y: 98.75, categoryKey: 5 }] }] } },
      { label: '3 . Parkett D rechts', topLeft: { x: 631.84, y: 1183.13 },
        subChart: { rows: [{ label: '8', seats: [
          { label: '1', x: 256.16, y: 102.77, categoryKey: 5 }, { label: '3', x: 235.1, y: 101.15, categoryKey: 5 }, { label: '5', x: 214.12, y: 98.75, categoryKey: 5 }] }] } },
      /* seat 17 of row 1 is drawn NO FOR SALE (12) */
      { label: '2. Parkett B links', topLeft: { x: 401.38, y: 400.31 },
        subChart: { rows: [{ label: '1', seats: [
          { label: '17', x: 170.32, y: 114.7, categoryKey: 12 }, { label: '15', x: 170.25, y: 135.7, categoryKey: 4 }, { label: '13', x: 169.44, y: 156.69, categoryKey: 4 }] }] } }
    ]
  }
};

test('Tonhalle: a block drawn as two halves is one sector, and seats together stop at its aisle', () => {
  const layout = PT.buildLayout(AISLE);
  assert.deepEqual(layout.map(s => s.label), ['3 . Parkett D rechts', '2. Parkett B links']);
  const block = layout[0];
  const seats = block.rows.flatMap(r => r.seats.map(s => ({ row: r.label, label: s.label, x: s.x, y: s.y, free: true, cat: s.cat, id: s.id })));
  /* odd seats on one half, even on the other: no two seats share an id */
  assert.equal(new Set(seats.map(s => s.id)).size, 6);
  const scan = SK.rules.packScan(block.label, seats, site.rowOrder);
  assert.equal(scan.rows.length, 1, 'one row 8 across the whole block');
  /* along the row 5 3 1 | 2 4 6: the aisle breaks the run between 1 and 2 */
  const row = scan.rows[0].s;
  const order = row.map(p => p[0]);
  assert.ok(['5,3,1,2,4,6', '6,4,2,1,3,5'].includes(order.join(',')), order.join(','));
  assert.deepEqual(row.map(p => p[3]), [0, 0, 0, 1, 0, 0]);
  assert.deepEqual(SK.rules.blocksFor(scan, null).blocks.map(b => b.len), [3, 3], 'three together on each side, never six');
});

test('Tonhalle: a seat of a category posttick sells no ticket for is not free, though seats.io leaves it open', async () => {
  const sells = PT.onSale({ 4: { key: '4', price: 105 }, 10: { key: '10', price: 0 }, 12: { key: '12', price: null } });
  assert.equal(sells(4), true);
  assert.equal(sells('10'), true, 'a ticket at 0 € (CAT RB, the wheelchair companion) is still sold');
  assert.equal(sells(12), false, 'NO FOR SALE has no ticket');
  assert.equal(sells(99), false, 'nor has a category the page never named');
  assert.equal(PT.onSale({ 1: { key: '1', price: null } })(1), true, 'no price known at all: seats.io decides, as before');
  assert.equal(PT.onSale(null)(1), true);

  const cache = { layout: { shape: 3, version: 1934, chartKey: 'chart-t', sectors: PT.buildLayout(AISLE) } };
  const info = {
    chartKey: 'chart-t', drawingVersion: 1934, format: 0, channels: [], forSaleConfigsPerEvent: {},
    categories: [{ key: 3, label: 'CAT 3' }, { key: 4, label: 'CAT 4' }, { key: 5, label: 'CAT 5' }, { key: 12, label: 'NO FOR SALE', color: '#DDDDDD' }],
    /* re-priced for this event, a number as Tonhalle's rendering-info sends it */
    objectCategories: { '2. Parkett B links-1-13': 3 }
  };
  const ctx = {
    net: {
      async json() { return info; },
      async buffer(url) {
        assert.match(url, /object-statuses/);
        return encode0({ a: { objectLabelOrUuid: '3 . Parkett D rechts-8-3', status: 'booked' } }, 'chart-t');
      }
    },
    cacheGet: async name => cache[name],
    cacheSet: async (name, value) => { cache[name] = value; }
  };
  const ev = { siteId: TONHALLE_ID, extra: { workspaceKey: WS, eventKey: TONHALLE_EV, region: 'eu', chartKey: 'chart-t', pagePrices: PT.parsePage(TONHALLE_PAGE).prices } };
  const res = await site.scan(ev, ['2. Parkett B links', '3 . Parkett D rechts'], ctx);
  assert.deepEqual(res.errors, []);
  const free = id => res.results[id].seats.filter(s => s.free).map(s => s.label);
  assert.deepEqual(free('2. Parkett B links'), ['15', '13'], 'seat 17 is NO FOR SALE: posttick\'s cart turns it away');
  assert.deepEqual(free('3 . Parkett D rechts'), ['2', '4', '6', '1', '5'], 'a booked seat on either half is not free');
  assert.equal(res.cats['12'].price, null);
  assert.equal(res.cats['3'].price, 125);
  /* what the sidebar, the price chips and the app's dots count */
  assert.deepEqual(SK.rules.packScan('2. Parkett B links', res.results['2. Parkett B links'].seats, site.rowOrder).cats,
    { 3: { total: 1, avail: 1 }, 4: { total: 1, avail: 1 }, 12: { total: 1, avail: 0 } });
});
