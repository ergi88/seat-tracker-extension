/* Run with:  node --test tests/
 *
 * Every update shared in the popup's Updates section is required (2026-12-02):
 * this PC says which Seat Tracker it runs on every database request, the
 * database refuses an older one (supabase/schema.sql client_outdated, checked
 * in tests/db/schema.test.mjs), and a refused PC does nothing else until it is
 * updated: no scan, no alert, no phone command, no page's save.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
/* values made in another realm: compared as plain data */
const eq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg);

/* ---------------- the Supabase client (bg/supabase.js) ---------------- */

function client(answer) {
  const sent = [];
  const store = { auth: { access_token: 't', refresh_token: 'r', expires_at: Date.now() + 3600e3, user: { id: 'u1', email: 'a@b.test' } } };
  const sandbox = {
    console, Date, JSON, Object, Promise, Error, String, Number, Math, Array, URL,
    navigator: { onLine: true },
    chrome: {
      storage: { local: { get: async k => ({ [k]: store[k] }), set: async v => { Object.assign(store, v); } } },
      runtime: { getManifest: () => ({ version: '7.13.3' }) }
    },
    fetch: async (url, init) => {
      sent.push({ url, headers: init.headers });
      const a = answer(url);
      return { status: a.status, ok: a.status < 400, text: async () => JSON.stringify(a.body) };
    }
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of ['core/config.js', 'core/update.js', 'bg/supabase.js']) vm.runInContext(read(f), ctx, { filename: f });
  return { S: vm.runInContext('Supa', ctx), sent };
}

test('every database request says which Seat Tracker asks', async () => {
  const { S, sent } = client(() => ({ status: 200, body: [] }));
  await S.rest('GET', 'events?select=*');
  await S.rpc('sync_status');
  assert.equal(sent.length, 2);
  for (const r of sent) assert.equal(r.headers['X-Client-Info'], 'seat-tracker-extension/7.13.3', r.url);
});

test('the database saying "update required" is told apart from any other failure', async () => {
  const update = { version: '7.14.0', url: 'https://x.test/st.zip', note: 'fixes the duplicates', at: 1 };
  const { S } = client(() => ({
    status: 400,
    body: { code: 'P0001', message: 'Seat Tracker on this PC (7.13.3) is out of date: the team requires 7.14.0 or newer. Download it: https://x.test/st.zip …', hint: 'update_required', details: JSON.stringify(update) }
  }));
  await assert.rejects(S.rpc('sync_status'), e => {
    assert.equal(e.updateRequired, true);
    eq(e.update, update);
    assert.match(e.message, /^Seat Tracker on this PC \(7\.13\.3\) is out of date/, 'the database\'s own words, as the popup shows them');
    return true;
  });
  const other = client(() => ({ status: 400, body: { code: 'P0001', message: 'something else' } })).S;
  await assert.rejects(other.rpc('sync_status'), e => !e.updateRequired && /something else/.test(e.message));
});

/* ---------------- the service worker ---------------- */

/* the whole service worker in one context, as worker.test.js loads it */
function worker() {
  const src = read('background.js');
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
  for (const f of listed.concat('background.js')) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}

function rig() {
  const W = worker();
  const R = vm.runInContext('Remote', W), N = vm.runInContext('Notify', W);
  const C = vm.runInContext('Commands', W), A = vm.runInContext('Alerts', W);
  const meta = {};
  const did = [], told = [];
  W.model = async () => ({ meId: 'u1', me: { id: 'u1' }, team: {}, profiles: {}, meta: Object.assign({}, meta) });
  W.ensureDevice = async () => ({ id: 'pc1', name: 'PC 1' });
  W.setMeta = async changes => { Object.assign(meta, changes); };
  W.updateBadge = async () => {};
  R.pull = async () => {
    const e = new Error('Seat Tracker on this PC (3.5.3) is out of date: the team requires 7.14.0 or newer.');
    e.updateRequired = true;
    e.update = { version: '7.14.0', url: 'https://x.test/st.zip', note: '' };
    throw e;
  };
  for (const [o, k] of [[R, 'heartbeat'], [R, 'fetchDevices'], [C, 'poll'], [A, 'vital'], [A, 'sharedSold'], [A, 'tickets']]) {
    o[k] = async () => { did.push(k); };
  }
  N.local = async (title, body, tag) => { told.push({ title, body, tag }); };
  return { W, meta, did, told, H: vm.runInContext('HANDLERS', W), installed: vm.runInContext('SK.update.installed()', W) };
}

test('refused as outdated: the tick does nothing else, and tells this PC once', async () => {
  const r = rig();
  await r.W.doTick();
  eq(r.did, [], 'no heartbeat, no phone command, no double-sale alarm, no ticket alerts');
  assert.equal(r.meta.updateRequired.version, '7.14.0');
  assert.equal(r.meta.updateRequired.url, 'https://x.test/st.zip');
  assert.equal(r.meta.updateRequired.have, r.installed);
  assert.equal(r.meta.sync, null, 'not a lost connection: no "connection lost" box');
  assert.equal(r.told.length, 1);
  assert.equal(r.told[0].title, 'Seat Tracker needs an update');
  assert.match(r.told[0].body, /requires Seat Tracker 7\.14\.0/);
  const since = r.meta.updateRequired.since;
  await r.W.doTick();
  assert.equal(r.told.length, 1, 'told once per required version');
  assert.equal(r.meta.updateRequired.since, since);
  eq(r.did, []);
});

test('refused as outdated: what a page or the popup asks is refused too, except the update screen\'s own', async () => {
  const r = rig();
  await r.W.doTick();
  r.H.saveLastSale = async () => { r.did.push('saveLastSale'); };
  r.H.testDesktop = async () => 'shown';
  await assert.rejects(r.W.answer({ type: 'saveLastSale', item: {} }), /needs an update first/);
  eq(r.did, [], 'nothing saved');
  assert.equal(await r.W.answer({ type: 'testDesktop' }), 'shown');
  assert.equal(await r.W.blockedByUpdate(), true);
  /* the new version is in: the block was for the version it ran then */
  r.meta.updateRequired = Object.assign({}, r.meta.updateRequired, { have: '0.0.1' });
  assert.equal(await r.W.blockedByUpdate(), false);
  await r.W.answer({ type: 'saveLastSale', item: {} });
  eq(r.did, ['saveLastSale']);
});
