/* Run with:  node --test tests/
 *
 * Price watch in the service worker (bg/pricewatch.js), docs/plans/price-watch.md,
 * against stand-ins for Chrome, Supabase (Remote), the alerts (Notify) and the
 * tab's reader and presser: the rounds due on the price watch PC only, a
 * round's rows compared, saved and alerted with the Update button (desktop)
 * and the "price cmp=" action (phone), a refused press, a press that waited
 * past its button's life, a job run start to end (the live price checked
 * first, one price ticket, the price read back), and the PC offline told
 * once per outage. Also the phone's "price" command in the whole worker.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = x => JSON.parse(JSON.stringify(x));
const VG_ID = '161889173';
const MIN = 60000;

const EV = () => ({
  key: 'ev1', title: 'Sphere night', venueId: '', startsOn: '2027-01-10', status: 'scheduled',
  links: [{ market: 'viagogo', id: VG_ID, url: '' }], sectors: [], names: [], extra: {}
});
const LISTING = o => Object.assign({
  id: '9001', userId: 'me', market: 'viagogo', status: 'Active', tickets: 2, price: 120, currency: 'USD',
  section: '104', eventKey: 'ev1', vgEventId: VG_ID, payout: null
}, o);
/* the drawer's rows: mine shows $140 for $120 (r = 1.1667), a competitor at $130 */
const ROWS = [
  { id: '9001', section: '104', price: 140, currency: 'USD', qtyMin: 2, qtyMax: 2, sold: false, mine: true },
  { id: 'c1', section: '104', price: 130, currency: 'USD', qtyMin: 1, qtyMax: 4, sold: false, mine: false },
  { id: 'c2', section: '201', price: 90, currency: 'USD', qtyMin: 1, qtyMax: 4, sold: false, mine: false }
];

function world(opts) {
  const o = opts || {};
  let now = Date.UTC(2027, 0, 5, 12);
  const store = { local: Object.assign({}, o.local || {}) };
  const area = () => ({
    get: async k => (typeof k === 'string' ? (k in store.local ? { [k]: plain(store.local[k]) } : {}) : Object.assign({}, store.local)),
    set: async v => { Object.assign(store.local, plain(v)); },
    remove: async k => { delete store.local[k]; }
  });
  const calls = [];
  const named = n => calls.filter(c => c[0] === n);
  const rec = (name, fn) => async (...args) => { calls.push([name, ...plain(args)]); return fn(...args); };
  const pw = Object.assign({ device: 'pc1', everyMin: 15, gap: 2, maxDrop: 0.10 }, o.pw || {});
  const m = {
    meId: 'me', device: { id: o.here || 'pc1', name: 'PC 1' },
    devices: [
      { id: 'pc1', userId: 'me', name: 'PC 1', lastSeen: o.pc1Seen !== undefined ? o.pc1Seen : now },
      { id: 'pc2', userId: 'me', name: 'Laptop', lastSeen: now }
    ],
    team: {}, events: { ev1: EV() }, venues: {}, teamPrices: o.teamPrices || {}, profiles: { me: { displayName: 'Ergi' }, u2: { displayName: 'Ana' } },
    listings: { '9001': LISTING(o.listing) },
    features: { 'me|ev1': { userId: 'me', eventKey: 'ev1', features: { priceWatch: o.watch !== false }, numbers: {} } },
    priceCmp: o.priceCmp || {}, priceJobs: o.priceJobs || {},
    settingsFor: () => ({ priceWatch: pw, archivedEvents: [], ntfyServer: 'https://ntfy.sh', cmdTopic: 'cmds', notify: {} })
  };
  const handled = new Set();
  const remote = Object.assign({
    markHandled: id => { if (handled.has(id)) return false; handled.add(id); return true; },
    savePriceComparisons: rows => Object.fromEntries(rows.map((r, i) => [r.listing_id, 500 + i])),
    requestPriceUpdate: () => 77,
    setPriceUpdate: () => true,
    pull: () => true
  }, o.remote || {});
  const Remote = {};
  for (const [k, fn] of Object.entries(remote)) Remote[k] = rec(k, fn);
  /* the tabs, and the reader and presser in them */
  const tabs = new Map();
  let nextTab = 7;
  const sent = [];
  const live = { price: o.livePrice !== undefined ? o.livePrice : 120 };
  const answer = o.tabAnswer || (msg => {
    if (msg.type === 'pwRead' && msg.ping) return { ready: true };
    if (msg.type === 'pwRead') return { items: [{ id: '9001', price: live.price, currency: 'USD', tickets: 2, section: '104', payout: null }], total: 1 };
    if (msg.type === 'pwPrice') { live.price = msg.ticket.to; return { ok: true }; }
    return null;
  });
  const chrome = {
    storage: { local: area() },
    runtime: { getURL: p => 'chrome-extension://x/' + p },
    windows: {
      getLastFocused: async () => ({ id: 1 }),
      create: rec('windows.create', async () => null),
      remove: rec('windows.remove', async () => {})
    },
    tabs: {
      create: rec('tabs.create', async p => { const t = { id: nextTab++, url: p.url, active: p.active }; tabs.set(t.id, t); return Object.assign({}, t); }),
      update: rec('tabs.update', async (id, p) => Object.assign(tabs.get(id) || {}, p)),
      remove: rec('tabs.remove', async id => { tabs.delete(id); }),
      sendMessage: async (id, msg) => { sent.push(plain(msg)); if (!tabs.has(id)) throw new Error('Could not establish connection'); return answer(msg); }
    }
  };
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
    URL, URLSearchParams,
    /* waits pass at once, moving the clock on; a question's own time limit
     * (a race the tab's answer wins) is left to fire later */
    setTimeout: (fn, ms) => { now += ms || 0; return setTimeout(fn, 0); },
    clearTimeout,
    chrome, Remote,
    model: async () => m,
    saveListings: rec('saveListings', async () => ({})),
    saveFeatures: rec('saveFeatures', async () => ({})),
    listingMoneyOf: () => null,
    noteVgBlocked: rec('noteVgBlocked', async () => true),
    Layouts: { forEvent: async () => null },
    Notify: { send: rec('Notify.send', async () => ({})) }
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of ['core/util.js', 'core/profit.js', 'core/events.js', 'core/names.js', 'core/features.js', 'core/settings.js', 'core/viagogo.js',
    'core/layouts.js', 'core/pricewatch.js', 'bg/pricewatch.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return {
    P: vm.runInContext('PriceWatch', ctx), SK: vm.runInContext('SK', ctx),
    m, store, tabs, sent, calls, named, live,
    clock: { get now() { return now; }, add: ms => { now += ms; } },
    log: () => plain(store.local.priceWatch || {})
  };
}

/* ---------------- the rounds -------------------------------------------- */

test('rounds are due on the price watch PC only, per viagogo event, every N minutes after the last', async () => {
  const w = world();
  const due = plain(await w.P.due(w.m));
  assert.equal(due.length, 1);
  assert.deepEqual([due[0].kind, due[0].eventKey, due[0].market, due[0].platformId, due[0].every, due[0].never], ['watch', 'ev1', 'viagogo', VG_ID, 15, true]);

  w.store.local.priceWatch = { rounds: { [VG_ID]: { at: w.clock.now - 10 * MIN } }, recent: [] };
  assert.equal((await w.P.due(w.m)).length, 0, '10 of 15 minutes: not yet');
  w.clock.add(6 * MIN);
  assert.equal((await w.P.due(w.m)).length, 1, 'past 15 minutes: due');

  for (const [o, why] of [[{ here: 'pc2' }, 'another PC: none'], [{ watch: false }, 'the box unticked: none'],
    [{ listing: { status: 'Sold' } }, 'no active listing: waiting, no round'], [{ pw: { device: '' } }, 'no price watch PC set: none']]) {
    const x = world(o);
    assert.equal((await x.P.due(x.m)).length, 0, why);
  }
});

test('the round opens My listings for the first listing, reads it fresh, saves it, then goes to the event page', async () => {
  const w = world({ livePrice: 125 });
  const item = (await w.P.due(w.m))[0];
  assert.match(w.P.readUrl(w.m, item), /my\.viagogo\.com\/listings\/\?search=9001/);
  w.tabs.set(3, { id: 3 });
  const r = plain(await w.P.prepare(w.m, item, 3));
  assert.equal(r.ok, true);
  assert.match(r.url, new RegExp(`viagogo\\.com/.*E-${VG_ID}`));
  assert.deepEqual(r.plan.listings, ['9001']);
  assert.equal(r.fresh[0].price, 125);
  assert.equal(w.named('saveListings').length, 1, 'saved like any listings read');
  assert.deepEqual(w.sent.filter(s => s.q).map(s => s.q), [VG_ID], 'one search by the event when it finds the listing');

  const out = world({ tabAnswer: msg => (msg.ping ? { ready: true } : { error: 'signed_out' }) });
  out.tabs.set(3, { id: 3 });
  const s = plain(await out.P.prepare(out.m, item, 3));
  assert.deepEqual([s.ok, s.why, s.signedOut], [false, 'not signed in to viagogo', true]);
});

test('a round compares, saves, and alerts once with the Update button (desktop) and the "price cmp=" action (phone)', async () => {
  const w = world();
  const job = { kind: 'watch', eventKey: 'ev1', platformId: VG_ID, title: 'Sphere night', watch: { fresh: [] } };
  const round = plain(await w.P.afterScan(job, { ok: true, rows: ROWS }));
  assert.deepEqual([round.result, round.compared, round.behind], ['compared', 1, 1]);
  const saved = w.named('savePriceComparisons')[0];
  const cmp = saved[1][0];
  assert.deepEqual([cmp.listing_id, cmp.own_real, cmp.own_shown, cmp.ahead_n, cmp.best.id, cmp.suggest, cmp.alert, cmp.device_id],
    ['9001', 120, 140, 1, 'c1', 109, 'first', 'pc1'], 'the $90 in another section is no competitor; $109 shows below $130');
  assert.equal(saved[2], 150, 'keeps 10 × every minutes, at least 100');

  const [, type, msg] = w.named('Notify.send')[0];
  assert.equal(type, 'priceAhead');
  assert.equal(msg.always, true, 'through quiet hours');
  assert.equal(msg.notifId, 'pw:9001');
  assert.equal(msg.priority, undefined, 'a first alert keeps the type\'s priority');
  assert.deepEqual(msg.buttonsOverride.map(b => [b.title, b.priceCmp || null]), [['Update to $109', 500], ['Open listing', null]]);
  assert.deepEqual(msg.actionsOverride.map(a => [a.action, a.label, a.body || '', a.url]),
    [['http', 'Update to $109', 'price cmp=500', 'https://ntfy.sh/cmds'], ['view', 'Open listing', '', msg.click]]);
  assert.match(msg.title, /^Competitor ahead/);
  assert.equal(w.log().rounds[VG_ID].result, 'compared');

  /* the next round: the same competitor still ahead, already alerted: a refresh at priority 2 */
  w.m.priceCmp = { '9001': Object.assign({}, cmp, { id: 500, at: new Date(w.clock.now).toISOString() }) };
  await w.P.afterScan(job, { ok: true, rows: ROWS });
  const again = w.named('Notify.send')[1];
  assert.equal(again[2].priority, 2, 'the refresh replaces it quietly');
  assert.equal(again[2].notifId, 'pw:9001');
});

test('a teammate ahead is named; over the max drop: no Update button, the text says why', async () => {
  const w = world({ teamPrices: { c1: { id: 'c1', userId: 'u2', market: 'viagogo' } }, pw: { maxDrop: 0.05 } });
  await w.P.afterScan({ eventKey: 'ev1', platformId: VG_ID, watch: { fresh: [] } }, { ok: true, rows: ROWS });
  const msg = w.named('Notify.send')[0][2];
  assert.match(msg.message, /Ana \(teammate\)/);
  assert.match(msg.message, /over your 5% max drop/);
  assert.deepEqual(msg.buttonsOverride.map(b => b.title), ['Open listing']);
  assert.deepEqual(msg.actionsOverride.map(a => a.action), ['view']);
});

test('a round that failed is logged with why; nothing saved, nothing told', async () => {
  const w = world();
  const round = plain(await w.P.afterScan({ eventKey: 'ev1', platformId: VG_ID }, { ok: false, why: 'robot check' }));
  assert.deepEqual([round.result, round.why], ['failed', 'robot check']);
  assert.equal(w.named('savePriceComparisons').length, 0);
  assert.equal(w.named('Notify.send').length, 0);
  assert.equal(w.log().recent[0].kind, 'round');
});

/* ---------------- a press ------------------------------------------------- */

const CMP = (w, o) => Object.assign({ id: 500, listing_id: '9001', event_key: 'ev1', own_real: 120, suggest: 109, r: 1.1667, currency: 'USD', section: '104', at: new Date(w.clock.now).toISOString() }, o);

test('a press asks request_price_update; a refusal says why, on the desktop as Price update failed (not again for the phone)', async () => {
  const w = world({ here: 'pc2' });
  assert.deepEqual(plain(await w.P.press(500, 'desktop')), { ok: true, jobId: 77 });
  assert.deepEqual(w.named('requestPriceUpdate')[0].slice(1), [500, 'desktop']);

  const r = world({ here: 'pc2', remote: { requestPriceUpdate: () => { throw new Error('pw_stale: a newer comparison exists'); } } });
  r.m.priceCmp = { '9001': CMP(r) };
  const out = plain(await r.P.press(500, 'desktop'));
  assert.deepEqual([out.ok, out.reason], [false, 'stale']);
  const [, type, msg] = r.named('Notify.send')[0];
  assert.equal(type, 'priceUpdateFailed');
  assert.equal(msg.notifId, 'pw:9001', 'it replaces the alert pressed');

  const phone = world({ here: 'pc2', remote: { requestPriceUpdate: () => { throw new Error('pw_busy: one already running'); } } });
  phone.m.priceCmp = { '9001': CMP(phone) };
  assert.equal(plain(await phone.P.press(500, 'phone')).reason, 'busy');
  assert.equal(phone.named('Notify.send').length, 0, 'the phone gets the command\'s answer instead');
  assert.equal(plain(await phone.P.press('x', 'phone')).ok, false, 'no number: nothing asked');
});

test('a queued press past its button\'s life fails as pc_offline on any PC of the person, told once', async () => {
  const w = world({ here: 'pc2' });
  const at = new Date(w.clock.now).toISOString();
  w.m.priceCmp = { '9001': CMP(w, { at }) };
  w.m.priceJobs = { 3: { id: 3, user_id: 'me', comparison_id: 500, listing_id: '9001', event_key: 'ev1', device_id: 'pc1', from_price: 120, to_price: 109, currency: 'USD', status: 'queued', created_at: at } };
  await w.P.jobs();
  assert.equal(w.named('setPriceUpdate').length, 0, 'within 15 + 5 minutes it waits');
  w.clock.add(21 * MIN);
  await w.P.jobs();
  assert.deepEqual(w.named('setPriceUpdate')[0].slice(1), [3, 'failed', 'pc_offline']);
  assert.equal(w.named('Notify.send').filter(c => c[1] === 'priceUpdateFailed').length, 1);
});

/* ---------------- a job, start to end ------------------------------------- */

const JOB = (w, o) => Object.assign({ id: 3, user_id: 'me', comparison_id: 500, listing_id: '9001', event_key: 'ev1', device_id: 'pc1',
  from_price: 120, to_price: 109, currency: 'USD', status: 'queued', created_at: new Date(w.clock.now).toISOString() }, o);

test('a job: running, the live price checked, one price ticket, the price read back, done and Price updated', async () => {
  const w = world();
  w.m.priceCmp = { '9001': CMP(w) };
  const status = await w.P._run(JOB(w), { maxDrop: 0.10 });
  assert.equal(status, 'done');
  assert.deepEqual(w.named('setPriceUpdate').map(c => c.slice(2)), [['running'], ['done', null, 109]]);
  const tickets = w.sent.filter(s => s.type === 'pwPrice');
  assert.equal(tickets.length, 1, 'one ticket');
  assert.deepEqual(tickets[0].ticket, { jobId: 3, listingId: '9001', from: 120, to: 109, currency: 'USD', maxDrop: 0.1 });
  assert.equal(w.named('tabs.create')[0][1].active, false, 'a background tab');
  assert.match(w.named('tabs.create')[0][1].url, /search=9001/);
  assert.equal(w.tabs.size, 0, 'closed at the end');
  const [, type, msg] = w.named('Notify.send')[0];
  assert.equal(type, 'priceUpdated');
  assert.equal(msg.notifId, 'pw:9001');
  assert.equal(w.log().recent[0].result, 'done');
});

test('a job stops before any press: the price changed, a newer comparison, a robot pause, over the max drop, signed out', async () => {
  const changed = world({ livePrice: 118 });
  changed.m.priceCmp = { '9001': CMP(changed) };
  assert.equal(await changed.P._run(JOB(changed), { maxDrop: 0.10 }), 'failed');
  assert.deepEqual(changed.named('setPriceUpdate').map(c => c.slice(2, 4)), [['running'], ['failed', 'changed']]);
  assert.equal(changed.sent.filter(s => s.type === 'pwPrice').length, 0, 'no ticket');
  assert.match(changed.named('Notify.send')[0][2].message, /118/);

  const stale = world();
  stale.m.priceCmp = { '9001': CMP(stale, { id: 501 }) };
  await stale.P._run(JOB(stale), { maxDrop: 0.10 });
  assert.deepEqual(stale.named('setPriceUpdate').map(c => c.slice(2, 4)), [['failed', 'stale']], 'never running');

  const robot = world({ local: { vgBlockedUntil: Date.UTC(2027, 0, 5, 13) } });
  robot.m.priceCmp = { '9001': CMP(robot) };
  await robot.P._run(JOB(robot), { maxDrop: 0.10 });
  assert.equal(robot.named('setPriceUpdate')[1][3], 'robot');
  assert.equal(robot.named('tabs.create').length, 0, 'no tab while viagogo is paused');

  const big = world();
  big.m.priceCmp = { '9001': CMP(big) };
  await big.P._run(JOB(big, { to_price: 100 }), { maxDrop: 0.10 });
  assert.equal(big.named('setPriceUpdate')[1][3], 'max_drop');

  const out = world({ tabAnswer: msg => (msg.ping ? { ready: true } : { error: 'signed_out' }) });
  out.m.priceCmp = { '9001': CMP(out) };
  await out.P._run(JOB(out), { maxDrop: 0.10 });
  assert.equal(out.named('setPriceUpdate')[1][3], 'signed_out');
});

test('a job the page refused or that never read back fails with its reason; a robot page pauses viagogo', async () => {
  const refuse = world({ tabAnswer: msg => (msg.ping ? { ready: true } : msg.type === 'pwPrice' ? { ok: false, reason: 'robot' }
    : { items: [{ id: '9001', price: 120, currency: 'USD' }] }) });
  refuse.m.priceCmp = { '9001': CMP(refuse) };
  await refuse.P._run(JOB(refuse), { maxDrop: 0.10 });
  assert.equal(refuse.named('setPriceUpdate')[1][3], 'robot');
  assert.equal(refuse.named('noteVgBlocked').length, 1);

  const back = world({ tabAnswer: msg => (msg.ping ? { ready: true } : msg.type === 'pwPrice' ? { ok: true }
    : { items: [{ id: '9001', price: 120, currency: 'USD' }] }) });
  back.m.priceCmp = { '9001': CMP(back) };
  await back.P._run(JOB(back), { maxDrop: 0.10 });
  assert.deepEqual(back.named('setPriceUpdate')[1].slice(2), ['failed', 'read_back', null]);
  assert.equal(back.sent.filter(s => s.type === 'pwRead' && !s.ping).length, 4, 'the live read and 3 read-backs');
});

test('jobs(): the price watch PC runs its queued job; another PC leaves it', async () => {
  const other = world({ here: 'pc2' });
  other.m.priceCmp = { '9001': CMP(other) };
  other.m.priceJobs = { 3: JOB(other) };
  await other.P.jobs();
  assert.equal(other.named('setPriceUpdate').length, 0);

  const w = world();
  w.m.priceCmp = { '9001': CMP(w) };
  w.m.priceJobs = { 3: JOB(w) };
  await w.P.jobs();
  for (let i = 0; i < 200 && w.named('setPriceUpdate').length < 2; i++) await new Promise(r => setTimeout(r, 1));
  assert.deepEqual(w.named('setPriceUpdate').map(c => c[2]), ['running', 'done']);
});

/* ---------------- the PC offline ------------------------------------------ */

test('the price watch PC unseen for 15 minutes: its owner is told once per outage, from another PC', async () => {
  const w = world({ here: 'pc2', pc1Seen: Date.UTC(2027, 0, 5, 11, 40) });
  await w.P.jobs();
  await w.P.jobs();
  const told = w.named('Notify.send').filter(c => c[1] === 'pricePcOffline');
  assert.equal(told.length, 1, 'once');
  assert.match(told[0][2].message + told[0][2].title, /PC 1/);

  const fine = world({ here: 'pc2', pc1Seen: Date.UTC(2027, 0, 5, 11, 50) });
  await fine.P.jobs();
  assert.equal(fine.named('Notify.send').length, 0, 'seen 10 minutes ago: nothing');
});

test('status for the popup: the PC, the watched event\'s line, its listings and comparison', async () => {
  const w = world();
  w.m.priceCmp = { '9001': CMP(w) };
  const s = plain(await w.P.status(w.m));
  assert.equal(s.here, true);
  assert.deepEqual([s.device.id, s.device.online], ['pc1', true]);
  assert.deepEqual(s.pcs.map(p => p.label), ['PC 1 (this PC)', 'Laptop']);
  const e = s.events.ev1;
  assert.deepEqual([e.ticked, e.every, e.state], [true, 15, 'running']);
  assert.equal(e.listings[0].cmp.id, 500);
  assert.match(e.line, /Price watch/);
});

test('setWatch: the 9th box and its own minutes, through saveFeatures', async () => {
  const w = world();
  await w.P.setWatch(w.m, 'ev1', true, 20);
  await w.P.setWatch(w.m, 'ev1', false, null);
  assert.deepEqual(w.named('saveFeatures').map(c => c[1]), [
    { eventKey: 'ev1', features: { priceWatch: true }, numbers: { priceWatchMin: 20 } },
    { eventKey: 'ev1', features: { priceWatch: false }, numbers: { priceWatchMin: null } }
  ]);
});

/* ---------------- the phone's "price" command, in the whole worker -------- */

function worker() {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(x => x[1]);
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()),
    apply: () => anything(),
    has: () => true
  });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}

test('"price cmp=42" from the phone: asked as you via phone; a refusal answered in words; someone else\'s PC refuses', async () => {
  const W = worker();
  const R = vm.runInContext('Remote', W), C = vm.runInContext('Commands', W);
  const m = { meId: 'u1', device: { id: 'pc2' }, devices: [], events: {}, features: {}, priceCmp: {}, priceJobs: {}, settingsFor: () => ({}) };
  W.model = async () => m;
  const asked = [];
  R.pull = async () => true;
  R.requestPriceUpdate = async (id, via) => { asked.push([id, via]); return 9; };
  const ok = await C.run('price cmp=42', 'u1');
  assert.equal(ok.title, 'Price update asked');
  assert.deepEqual(asked, [[42, 'phone']]);

  R.requestPriceUpdate = async () => { throw new Error('pw_limit: 6 an hour'); };
  const no = await C.run('price cmp=42', 'u1');
  assert.equal(no.title, 'Price update refused');
  assert.match(no.message, /^Nothing was changed: /);

  const n = asked.length;
  await C.run('price event=1', 'u1');
  assert.equal(asked.length, n, '"price event=1" is still "prices"');
  assert.deepEqual([C.parse('price event=1').verb, C.parse('PRICE cmp=4').verb, C.parse('prices').verb], ['prices', 'price', 'prices']);
  const theirs = await C.run('price cmp=42', 'u9');
  assert.match(theirs.message || theirs.title, /signed in as someone else/);
  assert.equal(asked.length, 1);
});
