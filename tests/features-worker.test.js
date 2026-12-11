/* Run with:  node --test tests/
 *
 * Features per event in the service worker (docs/plans/event-features.md
 * 10.2): a watched event is swept with no request, Sectors on sale and Scan
 * failing go by the ticks, the daily summary line, the Last sale, Estimated
 * sales, Cheapest moved and Scan reminder pushes, and saving ticks.
 * docs/plans/stubhub.md phase 5: the Marketplace boxes on StubHub too, and
 * the summary's market line.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const eq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg);

function worker() {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything(), has: () => true
  });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}

const A = 'ua', B = 'ub', C = 'uc';
const H = 3600e3;
const SOON = new Date(Date.now() + 10 * 24 * H);
const dateText = `${String(SOON.getDate()).padStart(2, '0')}.${String(SOON.getMonth() + 1).padStart(2, '0')}.${SOON.getFullYear()} 20:45`;

/* three events: an eBileta one, a Posttick one, a hand-made one; one viagogo link each */
const event = (key, over) => Object.assign({
  key, num: Number(key.replace(/\D/g, '')) % 100, site: 'ebileta', siteId: key.split(':')[1], title: 'Albania vs Serbia', date: dateText,
  status: 'scheduled', extra: {}, links: [{ market: 'viagogo', id: '1616136' + key.replace(/\D/g, '').slice(-2) }],
  sectors: [{ id: '1', code: 'E106' }, { id: '2', code: 'W101' }]
}, over);

function rig(over) {
  const W = worker();
  const S = vm.runInContext('SK', W);
  const F = S.features;
  const R = vm.runInContext('Remote', W), N = vm.runInContext('Notify', W), Al = vm.runInContext('Alerts', W);
  const settings = {};
  const settingsFor = uid => settings[uid] || (settings[uid] = S.settings.normalize({}));
  const row = (uid, key, features, numbers) => { const r = F.normalize({ user_id: uid, event_key: key, features, numbers }); return [F.rowKey(uid, key), r]; };
  const m = Object.assign({
    meId: A, me: { id: A }, device: { id: 'pc1', name: 'PC 1' }, team: {}, meta: {},
    profiles: { [A]: { displayName: 'Aldo', settings: {} }, [B]: { displayName: 'Ana', settings: {} }, [C]: { displayName: 'Ergi', settings: {} } },
    members: [{ userId: A }, { userId: B }, { userId: C }],
    events: { 'ebileta:2153': event('ebileta:2153'), 'posttick:7001': event('posttick:7001', { site: 'posttick' }), 'ev:9': event('ev:9', { site: null, siteId: null }) },
    requests: [], state: {}, scanMeta: {}, health: {}, listings: {}, features: {}, lastSales: {}, leases: {}, devices: [], venues: {}
  }, over);
  m.settingsFor = settingsFor;
  m.settings = settingsFor(A);
  const log = { sent: [], handled: new Set(), saved: [], meta: [] };
  W.model = async () => m;
  let local = {};
  W.readLocal = async () => Object.assign({}, local);
  W.withLocal = async fn => { const out = await fn(local); if (out && out.__patch) local = Object.assign({}, local, out.__patch); };
  W.setMeta = async ch => { log.meta.push(ch); m.meta = Object.assign({}, m.meta, ch); };
  N.send = async (type, msg) => { log.sent.push({ type, userId: msg.userId, title: msg.title, message: msg.message, click: msg.click }); return { ok: true }; };
  R.markHandled = async id => { if (log.handled.has(id)) return false; log.handled.add(id); return true; };
  R.saveFeatures = async (uid, key, features, numbers) => { log.saved.push({ uid, key, features, numbers }); return null; };
  /* the newest stored scans, both platforms (keyed by SK.features.latestKey) */
  log.latest = {};
  R.latestMarketScans = async () => log.latest;
  return { W, S, F, m, row, log, Al, R, settingsFor };
}

test('a watched event is swept with no request, on every site; not once ended, archived or swept Off', () => {
  const { W, m, row, settingsFor } = rig();
  Object.assign(m.features, Object.fromEntries([row(A, 'ebileta:2153', { seats: true }), row(B, 'posttick:7001', { seats: true }), row(A, 'ev:9', { seats: true })]));
  const map = () => JSON.parse(JSON.stringify(W.sweepMapOf(m, W.watchedKeys(m))));
  eq(map(), { 'ebileta:2153': 30, 'posttick:7001': 30 }, 'eBileta and Posttick at the team pace; a hand-made event has nothing to sweep');
  m.team = { sweepMin: 20 };
  eq(map(), { 'ebileta:2153': 20, 'posttick:7001': 20 });
  m.events['posttick:7001'].extra = { sweepMin: 0 };
  eq(map(), { 'ebileta:2153': 20 }, 'Off on the event wins');
  settingsFor(A).archivedEvents = ['ebileta:2153'];
  eq(map(), {}, 'the only watcher archived it: paused');
  settingsFor(A).archivedEvents = [];
  m.events['ebileta:2153'].status = 'cancelled';
  eq(map(), {}, 'cancelled');
  m.events['ebileta:2153'].status = 'scheduled';
  m.events['ebileta:2153'].date = '01.01.2020 20:45';
  eq(map(), {}, 'over');
});

test('requests still drive what they did: an eBileta event with a request is swept, Posttick not unless watched', () => {
  const { W, m } = rig();
  m.requests = [{ id: 'r1', userId: A, eventKey: 'ebileta:2153', sec: '1', done: false }, { id: 'r2', userId: B, eventKey: 'posttick:7001', sec: '1', done: false }];
  eq(JSON.parse(JSON.stringify(W.sweepMapOf(m, W.watchedKeys(m)))), { 'ebileta:2153': 30 });
});

test('Sectors on sale goes only to the people whose box runs; Scan failing to request holders and tickers', async () => {
  const { m, row, log, Al } = rig();
  Object.assign(m.features, Object.fromEntries([row(A, 'ebileta:2153', { seats: true, sectorsOpen: true }), row(B, 'ebileta:2153', { sectorsOpen: true, scanFailing: true }), row(C, 'posttick:7001', { sectorsOpen: true })]));
  await Al.sectorsOpen('ebileta:2153', [{ id: '2', code: 'W101', name: '', free: 12, longest: 6 }]);
  eq(log.sent.map(x => [x.type, x.userId]), [['sectorsOpen', A], ['sectorsOpen', B]], 'not Ergi: ticked elsewhere');
  log.sent.length = 0;
  m.requests = [{ id: 'r1', userId: C, eventKey: 'ebileta:2153', sec: '1', done: false }];
  await Al.health('ebileta:2153', { type: 'failing', error: 'x', device: 'PC 1' });
  eq(log.sent.map(x => [x.type, x.userId]).sort(), [['failing', B], ['failing', C]], 'the request holder, and Ana who ticked it');
  log.sent.length = 0;
  m.features = Object.fromEntries([row(B, 'ebileta:2153', { sectorsOpen: true })]);
  m.requests = [];
  await Al.sectorsOpen('ebileta:2153', [{ id: '2', code: 'W101', name: '', free: 12, longest: 6 }]);
  eq(log.sent, [], 'nothing scans the event (no watch, no request): waiting, nobody hears');
});

test('the daily summary: a line for each event where In my summary runs', async () => {
  const { m, row, log, Al, settingsFor } = rig();
  settingsFor(A).summaryMode = 'daily';
  m.features = Object.fromEntries([row(A, 'ebileta:2153', { seats: true, inSummary: true })]);
  m.scanMeta['ebileta:2153'] = { 1: { at: Date.now() - H, summary: { available: 40 } }, 2: { at: Date.now() - H, summary: { available: 0 } } };
  await Al.summary('Daily summary', null, A);
  assert.equal(log.sent.length, 1);
  assert.match(log.sent[0].message, /^\[53\] Albania vs Serbia · 1 sector on sale · 40 free · scanned /, 'instead of "No open requests."');
  log.sent.length = 0;
  await Al.summary('Auto-check', ['ebileta:2153'], A);
  eq(log.sent, [], 'the summary after each auto-check stays about requests');
});

test('a new last sale pushes whoever ticked Last sale, once per sale and person', async () => {
  const { m, row, log, Al } = rig();
  m.features = Object.fromEntries([row(A, 'ebileta:2153', { lastSale: true }), row(B, 'ebileta:2153', { lastSale: true }), row(C, 'ebileta:2153', { vgSales: true })]);
  /* the event by its name and day, no #number; the section by its short name (owner 2026-12-11) */
  const sale = { id: '77', vgEventId: '161613653', eventKey: 'ebileta:2153', section: 'Section E106', tickets: 3, price: 82.24, currency: 'USD' };
  await Al.lastSale(sale);
  const day = vm.runInContext('SK', worker()).lastSales.eventDay(`${SOON.getFullYear()}-${String(SOON.getMonth() + 1).padStart(2, '0')}-${String(SOON.getDate()).padStart(2, '0')}`);
  eq(log.sent.map(x => [x.type, x.userId, x.title, x.message]), [
    ['lastSale', A, 'Just sold · E106', `Albania vs Serbia · ${day} · just sold · E106 · 3 tickets · $82.24 ($27.41 each)`],
    ['lastSale', B, 'Just sold · E106', `Albania vs Serbia · ${day} · just sold · E106 · 3 tickets · $82.24 ($27.41 each)`]]);
  await Al.lastSale(sale);
  assert.equal(log.sent.length, 2, 'another PC saving it too: its claim loses');
  m.team = { lastSaleEvents: { 161613653: { mode: 'off' } } };
  await Al.lastSale(Object.assign({}, sale, { id: '78' }));
  assert.equal(log.sent.length, 2, 'left out of the last-sales scan by the team: not running');
});

test('a stored scan pushes Estimated sales and Cheapest moved by each person\'s own numbers', async () => {
  const { m, row, log, Al } = rig();
  m.features = Object.fromEntries([
    row(A, 'ebileta:2153', { vgSales: true, vgPrice: true }),                                    // 4 tickets, 10 %
    row(B, 'ebileta:2153', { vgSales: true, vgPrice: true }, { vgSalesMin: 9, vgPricePct: 25 })]);
  const scan = {
    eventId: '161613653', signedIn: false, userId: A, currency: 'USD',
    summary: { sections: { 10: { label: 'E106' } }, delta: { from: Date.now() - H, gone: { tickets: 5, value: 400 }, less: { tickets: 2, value: 140 }, sections: { 10: { min: [80, 64] } } } }
  };
  await Al.market('ebileta:2153', scan, { signedIn: false, userId: B, currency: 'USD' });
  eq(log.sent.map(x => [x.type, x.userId]), [['vgSales', A], ['vgPrice', A]], 'Ana: 7 tickets is under her 9, −20 % under her 25 %');
  assert.match(log.sent[1].message, /cheapest moved: E106 \$80\.00 → \$64\.00 \(−20%\)/);
  assert.equal(log.sent[0].click, 'https://www.viagogo.com/E-161613653');
  log.sent.length = 0;
  await Al.market('ebileta:2153', Object.assign({}, scan, { signedIn: true }), { signedIn: true, userId: B, currency: 'USD' });
  eq(log.sent.map(x => x.type), ['vgSales'], 'signed in by two people: no price push');
});

test('Scan reminder: the list, and one push when a viagogo event turns stale', async () => {
  const { m, row, log, Al, R } = rig();
  m.features = Object.fromEntries([row(A, 'ebileta:2153', { vgStale: true }), row(B, 'posttick:7001', { vgStale: true })]);
  let latest = { 161613653: { at: Date.now() - 4 * H, by: 'PC 2' }, 161613601: { at: Date.now() - H, by: 'PC 3' } };
  R.latestMarketScans = async () => latest;
  await Al.staleViagogo();
  eq(log.sent.map(x => [x.type, x.userId]), [['vgStale', A]], 'Posttick\'s was stored an hour ago');
  assert.match(log.sent[0].message, /^\[53\] Albania vs Serbia · viagogo not scanned for 4 h · open it to scan$/);
  assert.equal(Object.keys(m.meta.vgLatest.list).length, 2, 'kept for "Not scanned lately"');
  await Al.staleViagogo();
  assert.equal(log.sent.length, 1, 'once per stale stretch');
  latest = { 161613653: { at: Date.now() - 3.5 * H, by: 'PC 2' } };
  await Al.staleViagogo();
  eq(log.sent.map(x => [x.type, x.userId]), [['vgStale', A], ['vgStale', A], ['vgStale', B]], 'a newer stored scan is a new stretch; Posttick\'s is gone now: never stored');
});

test('saving ticks: a box that can\'t run here can\'t be ticked; numbers are checked', async () => {
  const { W, m, row, log } = rig();
  await assert.rejects(W.saveFeatures({ eventKey: 'ev:9', features: { seats: true } }, A), /Watch seats can't run on this event: it needs a ticket site/);
  await W.saveFeatures({ eventKey: 'ev:9', features: { lastSale: true } }, A);
  eq(log.saved[0].features.lastSale, true, 'a viagogo box is fine on a hand-made event with a viagogo link');
  m.features = Object.fromEntries([row(A, 'ev:9', { seats: true })]);
  await W.saveFeatures({ eventKey: 'ev:9', features: { seats: false } }, A);
  eq(log.saved[1].features.seats, false, 'one already ticked can be unticked');
  await assert.rejects(W.saveFeatures({ eventKey: 'ebileta:2153', numbers: { vgPricePct: 0 } }, A), /Percent: a whole number from 1 to 100/);
});

/* ---------------- docs/plans/stubhub.md phase 5: StubHub too ---------------- */

const SH_LINK = { market: 'stubhub', id: '107524102', url: 'https://www.stubhub.ie/albania-vs-serbia-tickets-11-14-2026/event/107524102/' };

test('phase 5: a stored StubHub scan pushes "removed" (same number) and Cheapest moved against any StubHub scan in the same currency, opening StubHub', async () => {
  const { m, row, log, Al } = rig();
  m.events['ebileta:2153'].links.push(SH_LINK);
  m.features = Object.fromEntries([row(A, 'ebileta:2153', { vgSales: true, vgPrice: true }, { vgSalesMin: 6 })]);
  const scan = {
    market: 'stubhub', eventId: '107524102', signedIn: true, userId: A, currency: 'USD',
    summary: { sections: { 10: { label: 'Section 107' } }, delta: { from: Date.now() - H, gone: { tickets: 4, value: 900 }, less: { tickets: 2, value: 400 }, sections: { 10: { min: [200, 240] } } } }
  };
  await Al.market('ebileta:2153', scan, { market: 'stubhub', signedIn: false, userId: B, currency: 'USD' });
  eq(log.sent.map(x => [x.type, x.title]), [['vgSales', '6 tickets removed on StubHub'], ['vgPrice', 'Cheapest moved on StubHub · 107']],
    'signed in against signed out, another person: the same price on StubHub');
  assert.match(log.sent[0].message, /^\[53\] Albania vs Serbia · StubHub · 6 tickets removed since \S/);
  assert.match(log.sent[1].message, /^\[53\] Albania vs Serbia · StubHub · cheapest moved: 107 \$200\.00 → \$240\.00 \(\+20%\)$/);
  assert.equal(log.sent[0].click, SH_LINK.url, 'StubHub\'s page, from its link');
  log.sent.length = 0;
  await Al.market('ebileta:2153', scan, { market: 'stubhub', signedIn: true, userId: A, currency: 'EUR' });
  eq(log.sent.map(x => x.type), ['vgSales'], 'another currency: no price push');
});

test('phase 5: Scan reminder on a StubHub link: the list and one push, keyed apart from viagogo\'s same number', async () => {
  const { m, row, log, Al, W } = rig();
  m.events['ev:9'].links = [SH_LINK];
  m.features = Object.fromEntries([row(A, 'ev:9', { vgStale: true })]);
  log.latest = { 'sh-107524102': { at: Date.now() - 5 * H, by: 'PC 2' }, 107524102: { at: Date.now(), by: 'PC 9' } };
  await Al.staleViagogo();
  eq(log.sent.map(x => [x.type, x.userId, x.click]), [['vgStale', A, SH_LINK.url]]);
  assert.match(log.sent[0].message, /^\[9\] Albania vs Serbia · StubHub not scanned for 5 h · open it to scan$/);
  assert.ok(log.handled.has(`once:stale:${A}:sh-107524102:${log.latest['sh-107524102'].at}`), 'claimed under StubHub\'s key');
  await Al.staleViagogo();
  assert.equal(log.sent.length, 1, 'once per stale stretch');
});

test('phase 5: the daily summary has each event\'s market line: viagogo\'s and StubHub\'s newest stored scan', async () => {
  const { m, row, log, Al } = rig();
  m.events['ebileta:2153'].links.push(SH_LINK);
  m.features = Object.fromEntries([row(A, 'ebileta:2153', { inSummary: true, seats: true })]);
  m.settingsFor(A).summaryMode = 'daily';
  m.scanMeta = { 'ebileta:2153': { 1: { at: Date.now() - H, summary: { available: 40 } } } };
  log.latest = { 161613653: { at: Date.now() - 2 * H } };
  await Al.summary('Daily summary', null, A);
  assert.match(log.sent[0].message, /\nmarket: viagogo scanned 2 h ago · StubHub not stored$/);
});
