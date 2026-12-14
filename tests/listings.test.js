/* Run with:  node --test tests/
 *
 * v4: a viagogo listing is the thing being tracked, and carries its own state.
 * These check the two rules the rest of the extension leans on — what state a
 * listing is in, and which requests stop driving scans and alerts because of it.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

/* the whole service worker in one context, exactly as worker.test.js loads it */
function worker() {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()),
    apply: () => anything(),
    has: () => true
  });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

const W = worker();

const listing = over => Object.assign({ id: '13988951528', userId: 'u1', track: 'auto', goneAt: 0 }, over);
const request = over => Object.assign({ id: 'r1', userId: 'u1', listing: '13988951528', done: false, eventKey: 'ebileta:2160' }, over);
const event = { key: 'ebileta:2160', num: 1, title: 'Kosova - Austria' };

test('a listing knows what it is', () => {
  const s = (l, r, ev) => W.listingState(l, r || null, ev || null);

  assert.equal(s(listing(), request(), event), 'tracked', 'bound to an open request');
  assert.equal(s(listing(), request({ done: true }), event), 'done');
  assert.equal(s(listing(), null, event), 'linkable', 'its event is tracked, nothing binds it yet');
  assert.equal(s(listing(), null, null), 'untracked', 'no tracked event matches');
  assert.equal(s(listing({ track: 'off' }), request(), event), 'ignored', 'switched off beats its request');
  assert.equal(s(listing(), request({ bought: true }), event), 'bought', 'its request is bought');
  assert.equal(s(listing({ track: 'off' }), request({ bought: true }), event), 'bought');
  assert.equal(s(listing(), request({ bought: true, done: true }), event), 'done', 'done beats bought');
  /* there is deliberately no "gone": an absence never rewrites a record */
  assert.equal(s(listing({ goneAt: 1 }), request(), event), 'tracked');
  assert.equal(s(listing({ goneAt: 1 }), null, null), 'untracked');
});

test('a listing a read did not see never silences its request', () => {
  /* Not seeing something is not the same as it not being there, so a read
   * reports the absence and leaves every record exactly as it was. */
  const m = {
    listings: { 13977001122: listing({ id: '13977001122', goneAt: Date.now() }) },
    requests: [request({ id: 'unseen', listing: '13977001122' })]
  };
  assert.equal(W.muffled(m, m.requests[0]), false);
  assert.equal(W.openRequests(m, null, 'u1').length, 1, 'it is still scanned and still alerts');
});

test('a request whose listing is switched off stops driving anything', () => {
  const m = {
    listings: {
      13988951528: listing(),
      13990000001: listing({ id: '13990000001', track: 'off' }),
      13977001122: listing({ id: '13977001122', goneAt: Date.now() })
    },
    requests: [
      request({ id: 'live', num: 1 }),
      request({ id: 'off', num: 2, listing: '13990000001' }),
      request({ id: 'unseen', num: 3, listing: '13977001122' }),
      request({ id: 'plain', num: 4, listing: '' }),
      request({ id: 'finished', num: 5, done: true })
    ]
  };

  const open = W.openRequests(m, null, 'u1').map(r => r.id);
  assert.equal(open.join(','), 'live,unseen,plain', 'only the switched-off one is left out');

  /* the cards themselves are still yours: only the acting stops */
  assert.equal(m.requests.length, 5);
  assert.equal(W.muffled(m, m.requests[1]), true, 'switched off: silenced');
  assert.equal(W.muffled(m, m.requests[2]), false, 'not seen by a read: still alerting');
  assert.equal(W.muffled(m, m.requests[0]), false);
  assert.equal(W.muffled(m, m.requests[3]), false, 'a request without a listing is never muffled');
});

test('a teammate\'s request is never muffled by a listing this PC cannot see', () => {
  /* only your own listings are readable, so a row belonging to someone else
   * must never silence their request */
  const m = {
    listings: { 13988951528: listing({ userId: 'u1', track: 'off' }) },
    requests: [request({ id: 'theirs', userId: 'u2' })]
  };
  assert.equal(W.muffled(m, m.requests[0]), false);
  assert.equal(W.openRequests(m, null, 'u2').length, 1);
});

/* the UI pieces, loaded on their own: listingGroups touches no DOM */
function uiOnly() {
  const ctx = vm.createContext({ globalThis: null, document: {}, console, URL, URLSearchParams });
  ctx.globalThis = ctx;
  for (const f of ['core/util.js', 'core/profit.js', 'core/viagogo.js', 'ui/components.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return ctx.SK;
}

test('viagogo\'s words for a listing fold into the four states it filters by', () => {
  const k = uiOnly().viagogo.listingStatus;
  assert.equal(k('Active'), 'active');
  assert.equal(k('live'), 'active');
  assert.equal(k('Pending'), 'pending');
  assert.equal(k('On hold'), 'pending');
  assert.equal(k('Deactivated'), 'deactivated');
  assert.equal(k('Expired'), 'deactivated');
  assert.equal(k('Sold out'), 'sold');
  assert.equal(k(''), 'other', 'a card with no status line is never guessed at');
  assert.equal(k('Something viagogo invents next year'), 'other');
});

test('a listing card with no status line is Deactivated', () => {
  /* viagogo drops the status element entirely once a listing is deactivated,
   * so the absence is the signal — but only a real absence. */
  const V = uiOnly().viagogo;

  /* the smallest DOM parseListingCard can walk: one box of one-line children */
  const leaf = text => ({
    nodeType: 1, tagName: 'DIV', children: [],
    childNodes: [{ nodeType: 3, nodeValue: text }],
    closest: () => null, querySelector: () => null
  });
  const card = status => {
    const texts = [status, 'Albania vs Belarus - Nations League', 'Listing No. 14019310917',
      'Air Albania Stadium, Tirana', 'Tue, 06 Oct', '$89.00', 'Price per ticket',
      "You'll get", '$400.50', 'Section W101', '5 Tickets available'].filter(Boolean);
    const box = { nodeType: 1, tagName: 'DIV', children: texts.map(leaf), childNodes: [], querySelector: () => null };
    box.childNodes = box.children;
    return V.parseListingCard(box);
  };

  const active = card('Active');
  assert.equal(active.status, 'Active', 'a status that is there is read as it is');
  assert.equal(active.title, 'Albania vs Belarus - Nations League');

  const dead = card(null);
  assert.equal(dead.status, 'Deactivated', 'and no status line at all means deactivated');
  assert.equal(V.listingStatus(dead.status), 'deactivated', 'so it filters under Deactivated');
  assert.equal(dead.title, 'Albania vs Belarus - Nations League', 'without eating the card\'s other fields');
  assert.equal(dead.id, '14019310917');
  assert.equal(dead.section, 'W101');

  const odd = card('Scheduled');
  assert.equal(odd.status, 'Scheduled', 'a word viagogo invents later is kept, not turned into deactivated');
  assert.equal(V.listingStatus(odd.status), 'other');
  assert.equal(odd.title, 'Albania vs Belarus - Nations League');
});

test('a price inside viagogo\'s edit button is read, not the date before it', () => {
  /* Editable listings show "$28.00 ✎" as a button. Skipping it left the date
   * "Tue, 06 Oct" just above "Price per ticket", and 06 read as $6. */
  const V = uiOnly().viagogo;
  const leaf = (text, tag) => ({
    nodeType: 1, tagName: tag || 'DIV', children: [],
    childNodes: [{ nodeType: 3, nodeValue: text }],
    closest: sel => (tag === 'BUTTON' && /button/.test(sel) ? {} : null), querySelector: () => null
  });
  const kids = [leaf('Active'), leaf('Albania vs San Marino - Nations League'), leaf('Listing No. 14227497532'),
    leaf('Air Albania Stadium, Tirana'), leaf('Tue, 06 Oct • 8:45 PM'), leaf('$28.00', 'BUTTON'),
    leaf('Price per ticket'), leaf("You'll get"), leaf('$252.00'), leaf('Section N103 • Row Home'),
    leaf('10 Tickets available'), leaf('Show details', 'BUTTON'), leaf('Adjust price', 'BUTTON')];
  const box = { nodeType: 1, tagName: 'DIV', children: kids, childNodes: kids, querySelector: () => null };
  const d = V.parseListingCard(box);
  assert.equal(d.price, 28);
  assert.equal(d.currency, 'USD');
  assert.equal(d.payout, 252);
  assert.equal(d.section, 'N103');

  /* and with no amount there at all, no price — never one out of the date */
  const noPrice = kids.filter(k => k.childNodes[0].nodeValue !== '$28.00');
  const d2 = V.parseListingCard({ ...box, children: noPrice, childNodes: noPrice });
  assert.equal(d2.price, null);
});

test('every listing lands in exactly one group, whatever the worker sent', () => {
  /* Grouping is by the viagogo event the card links to, so two matches that
   * share a name stay apart and a reworded name does not split one in half. */
  const groups = uiOnly().ui.listingGroups({
    events: [{ key: 'e1', num: 1, title: 'Kosova - Austria', siteLabel: 'eBileta Kosovo', date: '04 Oct' }],
    listings: [
      { id: '1', state: 'tracked', eventKey: 'e1', vgEventId: '900', title: 'Kosova - Austria', when: 'Sun 04 Oct', tickets: 6 },
      { id: '2', state: 'linkable', eventKey: 'e1', vgEventId: '900', title: 'Kosova - Austria', tickets: 2 },
      { id: '3', state: 'untracked', eventKey: null, vgEventId: '901', title: 'Kosova - Austria', when: 'Wed 12 Nov', tickets: 4 },
      { id: '4', state: 'ignored', eventKey: 'e1', vgEventId: '900', tickets: 3 },
      { id: '5', state: 'untracked', eventKey: null, vgEventId: '', title: 'Some gig', when: '01 Dec' },
      /* an older service worker still running behind a fresh popup */
      { id: '6', requestId: 'r', eventKey: 'e1', vgEventId: '900' },
      { id: '7', track: 'off', vgEventId: '900' },
      { id: '8' }
    ]
  });
  const placed = Array.from(groups.flatMap(g => g.items.map(l => l.id))).sort();
  assert.equal(placed.join(','), '1,2,3,4,5,6,7,8',
    'nothing is dropped, so the list can never come back empty while listings exist');
  assert.equal(new Set(placed).size, placed.length, 'and nothing is shown twice');

  const named = Object.fromEntries(groups.map(g => [g.key, g]));
  assert.equal(named['E-900'].items.map(l => l.id).join(','), '1,2,6', 'one group per viagogo event');
  assert.equal(named['E-900'].title, 'Kosova - Austria');
  assert.ok(named['E-900'].sub.includes('tracked as [1]'), 'and it says when the event is tracked');
  assert.equal(named['E-901'].items.map(l => l.id).join(','), '3',
    'the same name on another viagogo event is a group of its own');
  assert.equal(named.ignored.items.map(l => l.id).join(','), '4,7', 'ignored ones sit together, out of the way');
  assert.ok(groups.some(g => g.key.startsWith('n:')), 'a card with no event id falls back to its name and date');
  assert.equal(named['E-900'].totals.tickets, 8, 'group totals add up the tickets still listed');
  assert.ok(!groups.some(g => g.key === 'gone'), 'and nothing is ever grouped as gone');
});

test('the listings schema is additive, so an older build still works', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8');
  for (const col of ['track', 'last_sweep_at', 'buy_price', 'buy_currency', 'venue']) {
    assert.ok(new RegExp(`add column if not exists\\s+${col}\\b`).test(sql), `${col} is added, not redefined`);
  }
  assert.ok(/add column if not exists\s+track\s+text not null default 'auto'/.test(sql),
    'track defaults to auto, so rows written by an older build behave exactly as before');
});

test('lists put the request closest to failing first', () => {
  const S = uiOnly().ui;
  const r = (num, options, status, done) => ({ num, done: !!done, eval: { status: status || 'OK', options } });
  const list = [r(1, 12), r(2, 0, 'SPLIT'), r(3, null, 'NOT SCANNED'), r(4, 3), r(5, 1), r(6, 0, 'OK', true)];

  assert.equal(S.sortRequests(list, 'options').map(x => x.num).join(','), '2,5,4,1,3,6',
    'fewest options first, never-scanned below them, done last');
  assert.equal(S.sortRequests(list, 'number').map(x => x.num).join(','), '1,2,3,4,5,6',
    'and the old order is still one setting away');

  /* listings follow their request's options, and the ones with nothing to
   * scan sit after the ones that have something */
  const l = (id, options, num) => ({ id, options, num });
  assert.equal(S.sortListings([l('c', null), l('a', 9, 2), l('b', 1, 7)], 'options').map(x => x.id).join(','), 'b,a,c');
  assert.equal(S.sortListings([l('c', null, 3), l('a', 9, 2), l('b', 1, 7)], 'number').map(x => x.id).join(','), 'a,c,b');
});

/* ---------------- a request follows its listing's ticket count ------ */

test('a listing whose ticket count changes takes its open request along', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const ROOT = path.join(__dirname, '..');
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything(), has: () => true });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });

  const card = (id, tickets) => ({ id, title: 'Albania vs Belarus', when: '26 Sep', section: 'E106', currency: 'USD', price: 84, payout: 75.6 * tickets, tickets, status: 'Active' });
  const was = (id, tickets) => Object.assign(card(id, tickets), { userId: 'me', seenAt: Date.now(), history: [] });
  const M = {
    events: {}, teamPrices: {}, device: { id: 'pc' },
    listings: { '10000001': was('10000001', 8), '10000002': was('10000002', 8), '10000003': was('10000003', 8), '10000004': was('10000004', 2), '10000005': was('10000005', 8) },
    requests: [
      { id: 'r1', num: 1, userId: 'me', listing: '10000001', qty: 8, done: false },
      { id: 'r2', num: 2, userId: 'me', listing: '10000002', qty: 8, done: true },
      { id: 'r3', num: 3, userId: 'me', listing: '10000003', qty: 8, done: false },
      { id: 'r4', num: 4, userId: 'me', listing: '10000004', qty: 2, done: false },
      { id: 'r5', num: 5, userId: 'me', listing: '10000005', qty: 8, done: false }
    ]
  };
  ctx.__M = M;
  ctx.__patched = [];
  vm.runInContext(`
    model = async () => __M;
    Remote.saveListings = async rows => rows.length;
    Remote.patchRequest = async (id, clean) => { __patched.push({ id, clean }); return Object.assign({}, __M.requests.find(r => r.id === id), clean); };
    Remote.resetState = async () => {};
  `, ctx);

  const res = await ctx.saveListings([card('10000001', 7), card('10000002', 7), card('10000003', 8), card('10000004', 0), card('10000005', 7)], 'me');
  assert.deepEqual(ctx.__patched.map(p => [p.id, p.clean.qty]), [['r1', 7], ['r5', 7]],
    'the open requests follow 8 → 7; a done one, an unchanged one and one that ran out to 0 do not');
  assert.deepEqual(JSON.parse(JSON.stringify(res.followed.map(f => [f.num, f.was, f.from, f.to]))), [[1, 8, 8, 7], [5, 8, 8, 7]], 'and the page is told which');
});

/* ---------------- sales from My Sales ------------------------------ */

test('sales are saved once, matched through their listing, and their profit uses its buy price', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const ROOT = path.join(__dirname, '..');
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything(), has: () => true });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });

  const M = {
    events: { 'ebileta:2154': { key: 'ebileta:2154', num: 2, site: 'ebileta', title: 'Shqiperi - San Marino', date: 'Mar 06 tet 2026 20:45',
      sectors: [{ id: '1705', code: 'N105', name: 'N105', meta: {} }] } },
    teamPrices: {}, device: { id: 'pc' }, requests: [], scanMeta: {}, fx: {}, team: {},
    listings: { 14123898111: { id: '14123898111', userId: 'me', eventKey: 'ebileta:2154', sectorId: '1705', buyPrice: 3000, buyCurrency: 'ALL' } },
    sales: {}
  };
  ctx.__M = M;
  ctx.__rows = [];

  /* the real Remote.saveSales on a database that has not run the newer
   * schema.sql: each column it does not know yet is left out, the rest saved */
  vm.runInContext(`
    __posts = []; __mirror = { sales: {} };
    mutateMirror = async fn => fn(__mirror);
    Supa.rest = async (method, table, opts) => {
      const body = opts.body;
      __posts.push(Object.keys(body[0]).sort().join());
      const late = ['seats', 'sold_at'].find(c => c in body[0]);
      if (late) throw new Error("Could not find the '" + late + "' column of 'sales' in the schema cache");
      return body;
    };
  `, ctx);
  const n = await vm.runInContext(`Remote.saveSales([{ sale_id: '7001', user_id: 'me', tickets: 2, seats: '1-2', sold_at: '2026-10-04T08:17:16' }])`, ctx);
  assert.equal(n, 1, 'an older database still saves the sale');
  assert.deepEqual([...ctx.__posts], ['sale_id,seats,sold_at,tickets,user_id', 'sale_id,sold_at,tickets,user_id', 'sale_id,tickets,user_id'],
    'without seats, then without sold_at too');
  assert.equal(ctx.__mirror.sales['7001'].soldAt, '', 'and keeps no time it could not save');
  vm.runInContext(`Supa.rest = async () => { throw new Error('permission denied for table sales'); };`, ctx);
  await assert.rejects(vm.runInContext(`Remote.saveSales([{ sale_id: '7002', user_id: 'me', sold_at: '' }])`, ctx), /permission denied/,
    'any other error still fails the save');

  vm.runInContext(`
    model = async () => __M;
    Remote.saveSales = async rows => { __rows.push(...rows); for (const r of rows) __M.sales[r.sale_id] = {
      id: r.sale_id, userId: r.user_id, eventKey: r.event_key, sectorId: r.sector_id, vgEventId: r.vg_event_id, listingId: r.listing_id,
      title: r.title, when: r.event_when, venue: r.venue, section: r.section, row: r.row_label, seats: r.seats, tickets: r.tickets, currency: r.currency,
      amount: r.amount, status: r.status, soldOn: r.sold_on || '', soldAt: r.sold_at || '', buyPrice: null, buyCurrency: 'ALL', seenAt: Date.now() }; return rows.length; };
  `, ctx);

  const sale = { id: '656096343', listingId: '14123898111', vgEventId: '161613551', title: 'Albania vs San Marino - Nations League', section: 'N105',
    tickets: 3, currency: 'USD', amount: 86.4, status: 'Get Paid', soldAt: '2026-10-04T08:17:16', buyerEmail: 'never@kept.example' };
  const first = await ctx.saveSales([sale], 'me');
  assert.equal(first.saved, 1);
  const row = ctx.__rows[0];
  assert.equal(row.event_key, 'ebileta:2154', 'its listing knows the event');
  assert.equal(row.sector_id, '1705', 'and the sector');
  assert.equal(row.sold_on, '2026-10-04');
  assert.equal(row.sold_at, '2026-10-04T08:17:16', 'and the time it sold, as viagogo wrote it');
  assert.doesNotMatch(JSON.stringify(row), /kept\.example/, 'nothing of the buyer is written');

  const again = await ctx.saveSales([sale], 'me');
  assert.equal(again.saved, 0, 'the same sale read again writes nothing');
  const paid = await ctx.saveSales([Object.assign({}, sale, { status: 'Complete' })], 'me');
  assert.equal(paid.saved, 1, 'but a payout that came in is written');
  /* a sale saved before its time was kept: written once more, with it */
  M.sales['656096343'].soldAt = '';
  const timed = await ctx.saveSales([Object.assign({}, sale, { status: 'Complete' })], 'me');
  assert.equal(timed.saved, 1, 'a sale saved with no time gets its time the next time it is read');
  assert.equal((await ctx.saveSales([Object.assign({}, sale, { status: 'Complete' })], 'me')).saved, 0, 'and only once');

  const [s] = ctx.salesOf(M, 'me');
  assert.equal(s.buy.amount, 3000, 'the profit uses the buy price typed on its listing');
  assert.equal(s.buy.source, 'typed on the listing');
  assert.equal(s.requestNum, null, 'no request behind it');
  assert.equal(new Date(s.time).getDate(), 6, 'its event\'s time, from the tracked event (Mar 06 tet 2026 20:45), for the drawer to date it');
});

test('a bought request stops driving anything, with or without a listing', () => {
  const m = {
    listings: { 13988951528: listing() },
    requests: [
      request({ id: 'live', num: 1 }),
      request({ id: 'held', num: 2, bought: true }),
      request({ id: 'held-unlisted', num: 3, listing: '', bought: true })
    ]
  };
  assert.equal(W.openRequests(m, null, 'u1').map(r => r.id).join(','), 'live');
  assert.equal(W.muffled(m, m.requests[2]), true, 'no listing needed');
});

test('a bought request is never alerted, even when its sector is scanned for another request', async () => {
  const C = worker();
  /* a sector with 3 free seats in a row: a request for 4 is SHORT, one for 2 is OK */
  const seats = [1, 2, 3].map(k => ({ row: '1', label: String(k), x: k * 10, y: 0, free: true }));
  const scan = Object.assign(C.SK.rules.packScan('12', seats, 'x'), { at: Date.now() });
  const was = { status: 'OK', options: 1, free: 5, pendingGone: false, alertLog: {}, scanAt: scan.at - 60000, version: 1 };
  C.__m = {
    events: { 'ebileta:2160': event },
    listings: {},
    requests: [
      request({ id: 'held', num: 1, sec: '12', qty: 4, listing: '', bought: true }),
      request({ id: 'open', num: 2, sec: '12', qty: 4, listing: '', client: 'Ana K.' })
    ],
    scans: { 'ebileta:2160': { 12: scan } },
    state: { held: Object.assign({}, was), open: Object.assign({}, was) },
    settingsFor: () => C.SK.settings.normalize({ confirmGone: false, cooldownMin: 0 })
  };
  C.__sent = [];
  C.__cas = [];
  vm.runInContext(`
    model = async () => __m;
    setMeta = async () => {};
    Remote.casState = async (id) => { __cas.push(id); return true; };
    Remote.baselineState = async () => {};
    Notify.send = async (type, o) => { __sent.push({ type, ids: o.requests.map(r => r.id), title: o.title, message: o.message }); };
  `, C);
  await vm.runInContext(`Alerts.afterScan('ebileta:2160', ['12'])`, C);
  assert.equal(C.__cas.join(','), 'open', 'the bought one is not even judged');
  assert.equal(C.__sent.length, 1);
  assert.equal(C.__sent[0].type, 'gone');
  assert.equal(C.__sent[0].ids.join(','), 'open', 'only the open request is told "no longer fillable"');
  /* the text: sectors in the title, the event's own name, no [n] and no #n */
  assert.equal(C.__sent[0].title, 'No longer fillable · 12');
  assert.equal(C.__sent[0].message, 'Kosova - Austria\n\u{1F534} 12 ×4 SHORT — 0 options · Ana K.');
});

test('a listing finds a hand-made event and its venue section (2026-12-04)', () => {
  /* no ticket site: its sectors are its venue's sections (SK.events.withVenues),
   * so viagogo's section name matches one, as it does a site's sector */
  const m = {
    requests: [],
    events: { 'ev:e1': { key: 'ev:e1', site: null, title: 'Albania vs Serbia', date: '25.03.2027 20:45', venueId: 'v1', extra: {}, sectors: [] } },
    venues: { v1: { id: 'v1', name: 'Air Albania Stadium', sections: [{ code: 'N101', name: 'North lower' }, { code: 'N102', name: '' }] } }
  };
  W.SK.events.withVenues(m.events, m.venues);
  const hit = W.matchListing(m, { id: '14062612642', title: 'Albania vs Serbia - World Cup Qualifier', when: '25 Mar Thu 20:45', section: 'N101' }, 'u1');
  assert.equal(hit.eventKey, 'ev:e1');
  assert.equal(hit.sectorId, 'N101');
});

test('phase 2: a listing, sale or last sale goes to the event that links its viagogo event, before any guess', () => {
  const m = {
    requests: [{ id: 'r1', userId: 'u1', listing: '1400', eventKey: 'ebileta:2160', sec: '1637' }],
    events: {
      'ebileta:2160': { key: 'ebileta:2160', site: 'ebileta', title: 'Albania vs Serbia', date: '25.03.2027 20:45', sectors: [], extra: {} },
      'ev:e2': { key: 'ev:e2', site: null, title: 'Albania vs Serbia (friendly)', date: '01.06.2027 18:00', venueId: 'v1', extra: {}, sectors: [],
        links: [{ market: 'viagogo', id: '161600001', url: '' }] }
    },
    venues: { v1: { id: 'v1', name: 'Air Albania Stadium', sections: [{ code: 'N101', name: '' }] } }
  };
  W.SK.events.withVenues(m.events, m.venues);
  const it = { title: 'Albania vs Serbia - World Cup Qualifier', when: '25 Mar Thu 20:45', section: 'N101' };
  /* its title and date name the eBileta event; its viagogo event is linked to the other one */
  const hit = W.matchListing(m, Object.assign({ id: '1401', vgEventId: '161600001' }, it), 'u1');
  assert.equal(hit.eventKey, 'ev:e2');
  assert.equal(hit.sectorId, 'N101');
  assert.equal(W.matchListing(m, Object.assign({ id: '1401', vgEventId: '161699999' }, it), 'u1').eventKey, 'ebileta:2160', 'not linked: guessed, as before');
  assert.equal(W.matchListing(m, Object.assign({ id: '1400', vgEventId: '161600001' }, it), 'u1').eventKey, 'ebileta:2160', 'a request still decides first');
});

/* ---------------- StubHub's own reads (docs/plans/stubhub.md phase 4) ---------------- */

test('phase 4: a StubHub listing read on My listings takes over the one typed in the app, keeps its lot\'s event, and finds its sector by StubHub\'s name', async () => {
  const ctx = worker();
  const ev = { key: 'ebileta:2160', num: 1, site: 'ebileta', title: 'Albania - Serbia', date: '2026-10-11', links: [{ market: 'stubhub', id: '107500001' }],
    sectors: [{ id: '1107', code: '107', name: '107', meta: {} }],
    names: [{ market: 'stubhub', label: 'Section 107', key: 'SECTION107', codes: ['107'], how: 'picked', eventKey: 'ebileta:2160' }] };
  const M = {
    events: { [ev.key]: ev }, teamPrices: {}, device: { id: 'pc', name: 'Office PC' }, requests: [],
    listings: {
      /* typed in the app: its lot's viagogo event, no StubHub event */
      'sh:3300000047': { id: 'sh:3300000047', userId: 'me', market: 'stubhub', eventKey: 'ebileta:2160', sectorId: null, vgEventId: '161600111', title: 'Albania - Serbia',
        when: '', section: '107', row: '31', status: 'Active', currency: 'USD', price: 550, payout: null, tickets: 2, history: [], seenAt: 1, seenBy: 'app' },
      /* a viagogo one: never touched by a StubHub read */
      '14000000001': { id: '14000000001', userId: 'me', market: 'viagogo', title: 'Albania - Serbia', section: 'E106', status: 'Active', price: 84, currency: 'USD', tickets: 2, history: [], seenAt: Date.now() }
    }
  };
  ctx.__M = M;
  ctx.__rows = [];
  ctx.__patched = [];
  vm.runInContext(`
    model = async () => __M;
    Remote.saveListings = async rows => { __rows.push(...rows); return rows.length; };
    Remote.patchListings = async (ids, body) => { __patched.push({ ids, body }); };
    updateBadge = async () => {};
  `, ctx);
  const read = { id: '3300000047', market: 'stubhub', status: 'Active', title: 'Backstreet Boys Las Vegas', when: '2026-12-26T20:00:00', venue: 'Sphere', shEventId: '107500001',
    section: 'Section 107', sectionId: '3322292', row: '31', currency: 'USD', price: 540, payout: 1000, tickets: 2 };
  const unread = { id: 'sh:3300000099', userId: 'me', market: 'stubhub', eventKey: null, section: 'E1', status: 'Active', seenBy: 'app', history: [] };
  M.listings[unread.id] = unread;
  const res = await ctx.sweepListings({ market: 'stubhub', items: [read], complete: true }, 'me');
  const row = ctx.__rows[0];
  assert.equal(row.listing_id, 'sh:3300000047', 'the same ID as the typed one: its tickets stay on it');
  assert.equal(row.market, 'stubhub');
  assert.equal(row.sh_event_id, '107500001');
  assert.equal(row.vg_event_id, '161600111', 'the lot\'s viagogo event stays');
  assert.equal(row.event_key, 'ebileta:2160', 'the event that links its StubHub event');
  assert.equal(row.sector_id, '1107', '"Section 107" through the names list');
  assert.equal(row.seen_by, 'Office PC', 'read now, no longer typed');
  assert.equal(row.price, 540);
  assert.ok(!('performance' in row) && !('uploaded' in row), 'viagogo\'s own fields are not written');
  assert.equal(res.market, 'stubhub');
  assert.deepEqual(JSON.parse(JSON.stringify(res.unseen)), [{ id: 'sh:3300000099', section: 'E1', typed: true }], 'one StubHub\'s list does not have: reported, never changed; viagogo\'s not even looked at');
  assert.deepEqual(JSON.parse(JSON.stringify(res.changes.map(c => [c.id, c.kind]))), [['sh:3300000047', 'price']]);
  assert.deepEqual([...ctx.__patched[0].ids], ['sh:3300000047']);

  /* read again, the same: nothing written (once every 30 minutes at most) */
  M.listings['sh:3300000047'] = Object.assign({}, M.listings['sh:3300000047'], { price: 540, title: read.title, when: read.when, venue: 'Sphere', section: 'Section 107', sectorId: '1107', seenBy: 'Office PC', seenAt: Date.now(), shEventId: '107500001', payout: 1000 });
  ctx.__rows.length = 0;
  await ctx.saveListings([read], 'me');
  assert.equal(ctx.__rows.length, 0, 'unchanged: not written again');
  /* a teammate's StubHub listing is theirs to save */
  M.teamPrices['sh:3300000047'] = { id: 'sh:3300000047', userId: 'ana', market: 'stubhub' };
  await ctx.saveListings([Object.assign({}, read, { price: 1 })], 'me');
  assert.equal(ctx.__rows.length, 0);
});

test('phase 4: a StubHub sale read on My sales takes over the typed one; Paid set in the app stays; nothing of the buyer', async () => {
  const ctx = worker();
  const M = {
    events: {}, teamPrices: {}, device: { id: 'pc', name: 'Office PC' }, requests: [], fx: {}, team: {},
    listings: { 'sh:3400000001': { id: 'sh:3400000001', userId: 'me', market: 'stubhub', eventKey: 'ebileta:2154', sectorId: '1705', vgEventId: '161613551', tickets: 0, status: 'Sold' } },
    sales: { 'sh:288700001': { id: 'sh:288700001', userId: 'me', market: 'stubhub', listingId: 'sh:3400000001', eventKey: 'ebileta:2154', sectorId: '1705', vgEventId: '161613551',
      tickets: 3, amount: 110, currency: 'EUR', status: 'Complete', soldOn: '2026-11-11', soldAt: '', seenBy: 'app' } }
  };
  ctx.__M = M;
  ctx.__rows = [];
  vm.runInContext(`model = async () => __M; Remote.saveSales = async rows => { __rows.push(...rows); return rows.length; };`, ctx);
  const read = { id: '288700001', market: 'stubhub', listingId: '3400000001', shEventId: '107400001', title: 'England vs Croatia', when: '2026-11-12T19:45:00+0000',
    venue: 'Wembley Stadium', section: 'Section 107', row: '15', seats: '241,242,243', tickets: 3, currency: 'EUR', amount: 113.52, status: 'Delivered', soldAt: '2026-11-11T19:26:29',
    buyerEmail: 'buyer@never.example' };
  const res = await ctx.saveSales([read], 'me');
  assert.equal(res.saved, 1);
  const row = ctx.__rows[0];
  assert.deepEqual([row.sale_id, row.listing_id, row.market, row.sh_event_id], ['sh:288700001', 'sh:3400000001', 'stubhub', '107400001']);
  assert.equal(row.event_key, 'ebileta:2154', 'its listing knows the event');
  assert.equal(row.vg_event_id, '161613551', 'the typed sale\'s viagogo event stays');
  assert.equal(row.section, 'Section 107', 'the section as StubHub names it');
  assert.equal(row.amount, 113.52, 'StubHub\'s total payout');
  assert.equal(row.status, 'Complete', 'Paid, set in the app, is not undone by "Delivered"');
  assert.equal(row.sold_at, '2026-11-11T19:26:29');
  assert.doesNotMatch(JSON.stringify(row), /never\.example/);
  /* a new one, never typed: unpaid as StubHub says */
  const fresh = await ctx.saveSales([Object.assign({}, read, { id: '288700002' })], 'me');
  assert.equal(fresh.saved, 1);
  assert.equal(ctx.__rows[1].status, 'Delivered');
});

test('phase 4: the team\'s prices keep their market; a page pairs only its own platform\'s; the line says StubHub', () => {
  const SKT = require('../core/team.js').team;
  const st = { teamPrices: [
    { listingId: '14000000001', owner: 'Ana', eventKey: 'e1', sectorId: '7', section: 'E106', status: 'Active', price: 84, currency: 'EUR', tickets: 6, seenAt: Date.now(), market: 'viagogo' },
    { listingId: 'sh:3300000047', owner: 'Ergi', eventKey: 'e1', sectorId: '7', section: 'Section 106', status: 'Active', price: 80, currency: 'EUR', tickets: 2, seenAt: Date.now(), market: 'stubhub' }
  ] };
  assert.deepEqual(SKT.teamAt(st, { eventKey: 'e1', sectorId: '7' }).map(t => t.owner), ['Ergi', 'Ana'], 'both, cheapest first');
  assert.deepEqual(SKT.teamAt(st, { eventKey: 'e1', sectorId: '7', market: 'viagogo' }).map(t => t.owner), ['Ana']);
  assert.deepEqual(SKT.teamAt(st, { eventKey: 'e1', sectorId: '7', market: 'stubhub' }).map(t => t.owner), ['Ergi']);
  assert.equal(SKT.priceText(SKT.teamAt(st, { eventKey: 'e1', sectorId: '7' }), t => '€' + t.price), 'Ergi €80 (StubHub) · Ana €84');
});
