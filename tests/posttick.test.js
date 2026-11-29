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
    version: 370, chartKey: 'chart-1',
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

test('the buy price is in the currency the event sells in', () => {
  const P = SK.profit;
  const cats = { 1: { price: 245 }, 12: { price: 25 } };
  assert.deepEqual(P.buyPriceOf({ site: 'posttick', event: { cats, extra: { currency: '$' } }, request: { cats: ['1'] } }),
    { amount: 245, currency: 'USD', source: 'picked price', range: null });
  assert.equal(P.buyPriceOf({ site: 'posttick', event: { cats, extra: { currency: '€' } }, request: { cats: ['1'] } }).currency, 'EUR');
  /* tracked before the currency was read: euro, as before */
  assert.equal(P.buyPriceOf({ site: 'posttick', event: { cats }, request: { cats: ['1'] } }).currency, 'EUR');
});
