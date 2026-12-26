/* Run with:  node --test tests/
 *
 * The service worker loads background.js and every bg/*.js into one scope
 * through importScripts, so two files (or one file twice) declaring the same
 * name silently replace each other — the last one wins, everywhere. That is
 * how every alert's link once became a Promise: a second eventUrlOf() took
 * the name of the first, and only ntfy noticed, with a 400.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const workerFiles = () => {
  const bg = fs.readdirSync(path.join(ROOT, 'bg')).filter(f => f.endsWith('.js')).map(f => 'bg/' + f);
  return ['background.js', ...bg];
};

/* top-level declarations only: no leading spaces */
function declaredIn(file) {
  const out = [];
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  src.split('\n').forEach((line, i) => {
    const fn = /^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/.exec(line);
    const cn = /^(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=/.exec(line);
    const name = (fn && fn[1]) || (cn && cn[1]);
    if (name) out.push({ name, file, line: i + 1 });
  });
  return out;
}

test('nothing in the service worker is declared twice', () => {
  const all = workerFiles().flatMap(declaredIn);
  const by = new Map();
  for (const d of all) by.set(d.name, (by.get(d.name) || []).concat(d));
  const clashes = [...by.values()].filter(list => list.length > 1)
    .map(list => `${list[0].name}: ${list.map(d => `${d.file}:${d.line}`).join(' and ')}`);
  assert.deepEqual(clashes, [], 'these names would quietly replace each other');
});

test('every file the worker imports is there', () => {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const block = /importScripts\(([\s\S]*?)\);/.exec(src);
  assert.ok(block, 'background.js still calls importScripts');
  const listed = [...block[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(listed.length > 5);
  for (const f of listed) assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} is imported but missing`);
  for (const f of workerFiles().filter(x => x !== 'background.js')) {
    assert.ok(listed.includes(f), `${f} sits in bg/ but is never imported`);
  }
});

test('an event turns into an address, not a promise', () => {
  const src = fs.readFileSync(path.join(ROOT, 'bg/events.js'), 'utf8');
  const fn = /\nfunction eventUrlOf\(ev\) \{([\s\S]*?)\n\}/.exec(src);
  assert.ok(fn, 'eventUrlOf(event) is still there');
  assert.ok(!/async function eventUrlOf/.test(src), 'and nothing else has taken its name');
  /* alerts put its result straight into a notification link */
  const alerts = fs.readFileSync(path.join(ROOT, 'bg/alerts.js'), 'utf8');
  assert.ok(/click: eventUrlOf\(ev\)/.test(alerts));
});

/* Loading every worker script into one context, in the order the worker does.
 * Catches what a syntax check cannot: something that throws while it is being
 * defined, or a name one file expects and another never made. */
test('the whole service worker evaluates, top to bottom', () => {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);

  /* a Chrome that answers to anything, so listeners can be registered */
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()),
    apply: () => anything(),
    has: () => true
  });
  /* the scripts are loaded here in the same order, so the call itself does nothing */
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);

  for (const f of listed.concat('background.js')) {
    const code = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotThrow(() => vm.runInContext(code, ctx, { filename: f }), `${f} throws while loading`);
  }
  /* and the pieces the rest of the worker leans on are really there */
  for (const name of ['util', 'rules', 'settings', 'profit', 'team', 'viagogo', 'ebileta']) {
    assert.ok(ctx.SK[name], `SK.${name} is missing after loading`);
  }
  assert.equal(typeof ctx.SK.registerSite, 'function');
  assert.ok(Object.keys(ctx.SK.sites).length >= 4, 'every site adapter registered itself');
  assert.equal(typeof ctx.eventUrlOf, 'function');
  assert.equal(typeof ctx.resolveEventUrl, 'function');
  assert.equal(ctx.eventUrlOf.constructor.name, 'Function', 'eventUrlOf is not async — its result goes straight into a notification link');
});

/* patch() builds a description of a write; withLocal is what performs one.
 * `await patch(...)` therefore stores nothing and says nothing — it cost two
 * features that looked finished (a stadium read without tracking it, and the
 * cart hold that pauses scans) before anyone noticed. */
test('nothing pretends to write to local storage', () => {
  const offenders = [];
  for (const f of workerFiles()) {
    fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\*|\*|\/\/)/.test(line)) return;
      if (/await\s+patch\s*\(/.test(line)) offenders.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [],
    'patch() only describes a write — return it from a withLocal callback:\n  ' + offenders.join('\n  '));

  /* and every patch that is written is returned from one */
  const src = fs.readFileSync(path.join(ROOT, 'bg/events.js'), 'utf8');
  assert.ok(/withLocal\(store => \{[\s\S]*?return patch\(\{ previews \}\);[\s\S]*?\}, \['previews'\]\)/.test(src),
    'the stadium read without tracking it is stored through withLocal');
  assert.ok(/withLocal\(store => \{[\s\S]*?return patch\(\{ cartHolds: holds \}\);[\s\S]*?\}, \['cartHolds'\]\)/.test(src),
    'and so is the cart hold that pauses scans');
});

/* Taking old PCs off the team's list: never this PC, never one online now. */
test('deleteDevices removes only old PCs, never this one or one online', async () => {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything(), has: () => true });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox; sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });

  const now = Date.now();
  ctx.__devices = [
    { id: 'me', lastSeen: now }, { id: 'live', lastSeen: now - 30000 },
    { id: 'old', lastSeen: now - 40 * 86400000 }, { id: 'laptop', lastSeen: now - 3 * 3600000 }];
  ctx.__sent = null;
  vm.runInContext(`
    model = async () => ({ devices: __devices });
    ensureDevice = async () => ({ id: 'me' });
    Remote.deleteDevices = async ids => { __sent = ids; return ids.length; };`, ctx);
  const H = vm.runInContext('HANDLERS', ctx);

  const r = await H.deleteDevices({ ids: ['me', 'live', 'old', 'laptop', 'nope'] });
  assert.deepEqual([...ctx.__sent], ['old', 'laptop'], 'this PC, an online PC and an unknown id stay');
  assert.equal(r.removed, 2);
  await assert.rejects(() => H.deleteDevices({ ids: ['me', 'live'] }), /Nothing to remove/);
});

/* The scan PC of an event (docs/plans/scan-devices.md P3, P5, T8): any team
 * PC seen in 30 days, written into the event's extra with the rest kept. */
test('setEventScanDevice picks a team PC for an event, keeps the rest of extra, refuses an old or unknown PC, and clears', async () => {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything(), has: () => true });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox; sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });

  const now = Date.now();
  ctx.__m = {
    devices: [{ id: 'home', lastSeen: now - 3600e3 }, { id: 'attic', lastSeen: now - 40 * 86400e3 }],
    events: { 'ev:1': { key: 'ev:1', extra: { listScan: { every: 180 }, sweepMin: 30 } } }
  };
  ctx.__patches = [];
  vm.runInContext(`
    model = async () => __m;
    me = async () => __m;
    Remote.patchEvent = async (key, ch) => { __patches.push([key, JSON.parse(JSON.stringify(ch))]); __m.events[key].extra = ch.extra; };`, ctx);
  const H = vm.runInContext('HANDLERS', ctx);
  const got = x => JSON.parse(JSON.stringify(x));

  assert.deepEqual(got(await H.setEventScanDevice({ key: 'ev:1', deviceId: 'home' })), { device: 'home' });
  assert.deepEqual(got(ctx.__patches[0]), ['ev:1', { extra: { listScan: { every: 180 }, sweepMin: 30, device: { listScan: 'home' } } }]);
  assert.deepEqual(got(await H.setEventScanDevice({ key: 'ev:1', deviceId: 'home' })), { device: 'home' });
  assert.equal(ctx.__patches.length, 1, 'the same pick again writes nothing');
  await assert.rejects(() => H.setEventScanDevice({ key: 'ev:1', deviceId: 'attic' }), /30 days/);
  await assert.rejects(() => H.setEventScanDevice({ key: 'ev:1', deviceId: 'nope' }), /not on the team list/);
  await assert.rejects(() => H.setEventScanDevice({ key: 'ev:9', deviceId: 'home' }), /unknown event/);
  assert.deepEqual(got(await H.setEventScanDevice({ key: 'ev:1', deviceId: '' })), { device: '' });
  assert.deepEqual(got(ctx.__patches[1]), ['ev:1', { extra: { listScan: { every: 180 }, sweepMin: 30 } }], 'cleared: the team\'s PCs again');
});

/* The minimum profit (docs/plans/min-profit.md): your own request or listing
 * only, saved on both of a linked deal, cleared with null, locked once the
 * whole listing sold or the event is over; and its state counts the sales (C2). */
test('setMinProfit saves on your own request and its linked listing, clears, refuses others and a locked one; minStateOf counts the sales', async () => {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything(), has: () => true });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox; sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });

  ctx.__m = {
    meId: 'me',
    events: { 'ev:1': { key: 'ev:1', startsOn: '2099-01-01' }, 'ev:old': { key: 'ev:old', startsOn: '2001-01-01' } },
    requests: [
      { id: 'r1', userId: 'me', eventKey: 'ev:1', listing: '111', qty: 4 },
      { id: 'r2', userId: 'me', eventKey: 'ev:1', listing: '', qty: 2 },
      { id: 'r3', userId: 'ana', eventKey: 'ev:1', listing: '', qty: 2 },
      { id: 'r4', userId: 'me', eventKey: 'ev:old', listing: '', qty: 2 }
    ],
    listings: {
      111: { id: '111', userId: 'me', eventKey: 'ev:1', status: 'Active', tickets: 2, price: 100, payout: 180, currency: 'USD' },
      222: { id: '222', userId: 'me', eventKey: 'ev:1', status: 'Sold', tickets: 0 },
      333: { id: '333', userId: 'ana', eventKey: 'ev:1', status: 'Active', tickets: 2 }
    },
    sales: { s1: { id: 's1', userId: 'me', listingId: '222', tickets: 2 } },
    fx: {}, team: {}, minProfits: { request: {}, listing: {} }
  };
  ctx.__saved = [];
  vm.runInContext(`
    model = async () => __m;
    me = async () => __m;
    Remote.setMinProfit = async (kind, ref, lek) => { __saved.push([kind, ref, lek]); return lek; };`, ctx);
  const H = vm.runInContext('HANDLERS', ctx);
  const got = x => JSON.parse(JSON.stringify(x));

  /* a request with your listing linked: saved on both */
  assert.deepEqual(got(await H.setMinProfit({ kind: 'request', id: 'r1', lek: 2400 })), { kind: 'request', id: 'r1', lek: 2400 });
  assert.deepEqual(got(ctx.__saved), [['listing', '111', 2400], ['request', 'r1', 2400]]);
  /* a request alone, then cleared */
  ctx.__saved.length = 0;
  await H.setMinProfit({ kind: 'request', id: 'r2', lek: '' });
  assert.deepEqual(got(ctx.__saved), [['request', 'r2', null]]);
  /* the listing finds its request too */
  ctx.__saved.length = 0;
  await H.setMinProfit({ kind: 'listing', id: '111', lek: 0 });
  assert.deepEqual(got(ctx.__saved), [['listing', '111', 0], ['request', 'r1', 0]]);
  ctx.__saved.length = 0;
  await assert.rejects(() => H.setMinProfit({ kind: 'request', id: 'r3', lek: 1 }), /someone else/);
  await assert.rejects(() => H.setMinProfit({ kind: 'listing', id: '333', lek: 1 }), /someone else/);
  await assert.rejects(() => H.setMinProfit({ kind: 'request', id: 'r2', lek: -1 }), /0 or more/);
  await assert.rejects(() => H.setMinProfit({ kind: 'listing', id: '222', lek: 1 }), /whole listing is sold/);
  await assert.rejects(() => H.setMinProfit({ kind: 'request', id: 'r4', lek: 1 }), /event is over/);
  await assert.rejects(() => H.setMinProfit({ kind: 'request', id: 'nope', lek: 1 }), /gone/);
  assert.equal(ctx.__saved.length, 0, 'nothing refused was written');

  /* the state: typed on the listing wins; two tickets sold brought 24,000 L (C2) */
  const minStateOf = vm.runInContext('minStateOf', ctx);
  ctx.__m.fx = { [vm.runInContext('SK.util.dayStamp(Date.now())', ctx)]: { USD: 83.36 } };
  ctx.__m.minProfits = { request: { r1: 1000 }, listing: { 111: 2400 } };
  const l = ctx.__m.listings['111'];
  const st = minStateOf(ctx.__m, {
    l: Object.assign({ market: 'viagogo' }, l), r: ctx.__m.requests[0],
    money: { costL: 8000, ratio: 0.9 }, sales: [{ tickets: 2, money: { payoutL: 24000 } }], ev: ctx.__m.events['ev:1']
  });
  assert.equal(st.typed, 2400);
  assert.equal(st.typedOn, 'listing');
  assert.equal(st.price, 117.3);
  assert.equal(st.below, true);
  assert.equal(st.locked, false);
  /* a request alone: its minimum, no floor without a currency */
  const alone = minStateOf(ctx.__m, { r: ctx.__m.requests[1], buy: { amount: 8000, currency: 'ALL' }, ev: ctx.__m.events['ev:1'] });
  assert.equal(alone.source, 'default');
  assert.equal(alone.perTicket, 2400);
  assert.equal(alone.missing, 'rate');
  /* the event is over: locked */
  assert.equal(minStateOf(ctx.__m, { r: ctx.__m.requests[3], ev: ctx.__m.events['ev:old'] }).why, 'over');
});
