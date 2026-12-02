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
const STORE = 'https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop';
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
  const update = { version: '7.14.0', url: STORE, note: 'fixes the duplicates', at: 1 };
  const { S } = client(() => ({
    status: 400,
    body: { code: 'P0001', message: 'Seat Tracker on this PC (7.13.3) is out of date: the team requires 7.14.0 or newer. Get it from the Chrome Web Store: https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop …', hint: 'update_required', details: JSON.stringify(update) }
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

/* the whole service worker in one context, as worker.test.js loads it.
 * over: { runtime: {…}, alarms: {…} } stands in for those parts of chrome */
function worker(over) {
  const src = read('background.js');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()),
    apply: () => anything(),
    has: () => true
  });
  const part = o => new Proxy(anything(), { get: (t, k) => (k in o ? o[k] : k === 'then' ? undefined : anything()) });
  const chrome = over ? part(Object.fromEntries(Object.entries(over).map(([k, v]) => [k, part(v)]))) : anything();
  const sandbox = { chrome, fetch: anything(), navigator: { onLine: true }, console, URL, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}

function rig(over) {
  const W = worker(over);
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
    e.update = { version: '7.14.0', url: STORE, note: '' };
    throw e;
  };
  for (const [o, k] of [[R, 'heartbeat'], [R, 'fetchDevices'], [C, 'poll'], [A, 'vital'], [A, 'sharedSold'], [A, 'tickets']]) {
    o[k] = async () => { did.push(k); };
  }
  N.local = async (title, body, tag, ms, opts) => { told.push({ title, body, tag, opts }); };
  return { W, meta, did, told, H: vm.runInContext('HANDLERS', W), installed: vm.runInContext('SK.update.installed()', W) };
}

test('refused as outdated: the tick does nothing else, and tells this PC once', async () => {
  const r = rig();
  await r.W.doTick();
  eq(r.did, [], 'no heartbeat, no phone command, no double-sale alarm, no ticket alerts');
  assert.equal(r.meta.updateRequired.version, '7.14.0');
  assert.equal(r.meta.updateRequired.url, STORE);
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

/* ---------------- the Chrome Web Store (2026-12-03) ---------------- */

/* chrome.runtime and chrome.alarms for a copy from the Store (or one loaded unpacked) */
function store(opts) {
  const o = Object.assign({ fromStore: true, check: { status: 'no_update' } }, opts);
  const seen = { checks: 0, reloads: 0, onUpdate: null, onAlarm: null };
  const runtime = {
    id: 'abcdefghijklmnopabcdefghijklmnop',
    getManifest: () => Object.assign({ version: '7.14.0' }, o.fromStore ? { update_url: 'https://clients2.google.com/service/update2/crx' } : {}),
    requestUpdateCheck: async () => { seen.checks++; return o.check; },
    reload: () => { seen.reloads++; },
    onUpdateAvailable: { addListener: f => { seen.onUpdate = f; } }
  };
  const alarms = { onAlarm: { addListener: f => { seen.onAlarm = f; } } };
  return { over: { runtime, alarms }, seen };
}
const signedIn = team => async () => ({ meId: 'u1', me: { id: 'u1', email: 'a@b.test' }, team, profiles: { u1: { displayName: 'Aldo' } }, meta: {} });

test('only a copy from the Chrome Web Store can require a version, and only the one it runs', async () => {
  const unpacked = rig(store({ fromStore: false }).over);
  let saved = null;
  vm.runInContext('Remote', unpacked.W).saveTeam = async d => { saved = d; };
  unpacked.W.model = signedIn({});
  await assert.rejects(unpacked.H.shareUpdate({ note: 'x' }), /Only a PC that runs Seat Tracker from the Chrome Web Store/);
  assert.equal(saved, null, 'nothing required: the Store may not have that version');

  const r = rig(store().over);
  vm.runInContext('Remote', r.W).saveTeam = async d => { saved = d; };
  r.W.model = signedIn({ other: 1 });
  const u = await r.H.shareUpdate({ note: ' faster scans ', version: '9.9.9', url: 'https://elsewhere.test/st.zip' });
  eq({ version: u.version, url: u.url, note: u.note, by: u.by }, { version: '7.14.0', url: STORE, note: 'faster scans', by: 'Aldo' },
    'the version this PC runs and its Store page, whatever the message says');
  assert.equal(saved.other, 1, 'the rest of the team settings kept');
  assert.equal(saved.update.version, '7.14.0');

  r.W.model = signedIn({ update: { version: '7.15.0', url: STORE, at: 1 } });
  await assert.rejects(r.H.shareUpdate({}), /7\.15\.0 is already required and this PC runs 7\.14\.0/, 'never lowers what is required');
});

test('Update now: a Store copy fetches the new version and restarts as soon as it is in', async () => {
  const s = store({ check: { status: 'update_available', version: '7.15.0' } });
  const r = rig(s.over);
  const a = await r.H.updateNow();
  eq(a, { status: 'update_available', version: '7.15.0' });
  assert.equal(s.seen.checks, 1);
  assert.equal(s.seen.reloads, 0, 'not before Chrome has downloaded it');
  s.seen.onUpdate({ version: '7.15.0' });
  assert.equal(s.seen.reloads, 1, 'downloaded: restarts into it at once');
});

test('Update now with nothing new, or on a copy loaded unpacked', async () => {
  const s = store();
  const r = rig(s.over);
  assert.equal((await r.H.updateNow()).status, 'no_update');
  assert.equal(s.seen.reloads, 0);
  const u = store({ fromStore: false });
  const ru = rig(u.over);
  assert.equal((await ru.H.updateNow()).status, 'unpacked');
  assert.equal(u.seen.checks, 0, 'Chrome can never update an unpacked copy: it is not asked');
});

test('a version Chrome downloaded by itself is installed at the start of the next sync, not mid-tick', async () => {
  const s = store();
  rig(s.over);
  s.seen.onUpdate({ version: '7.15.0' });
  assert.equal(s.seen.reloads, 0, 'not while a tick may be running');
  s.seen.onAlarm({ name: 'event-list' });
  assert.equal(s.seen.reloads, 0, 'only the sync alarm restarts it');
  s.seen.onAlarm({ name: 'sync' });
  assert.equal(s.seen.reloads, 1);
});

test('a newer version required: a Store copy asks the Store itself and stays quiet; an unpacked one is told to install it', async () => {
  const team = { update: { version: '7.15.0', url: STORE, note: '', at: Date.now(), by: 'Aldo' } };
  const s = store();
  const r = rig(s.over);
  r.W.model = signedIn(team);
  await r.W.remindUpdate();
  assert.equal(s.seen.checks, 1, 'asked the Store at once');
  eq(r.told, [], 'no notification: it updates by itself');
  await r.W.remindUpdate();
  assert.equal(s.seen.checks, 1, 'not again within 10 minutes');

  const u = store({ fromStore: false });
  const ru = rig(u.over);
  ru.W.model = signedIn(team);
  await ru.W.remindUpdate();
  assert.equal(ru.told.length, 1);
  assert.equal(ru.told[0].title, 'Seat Tracker 7.15.0 is required');
  assert.match(ru.told[0].body, /loaded unpacked, so Chrome can't update it/);
  assert.equal(ru.told[0].opts.click, STORE, 'a click opens the Store page');
});

test('refused as outdated: a Store copy fetches the update at once; an unpacked one is sent to the Store', async () => {
  const s = store();
  const r = rig(s.over);
  await r.W.doTick();
  assert.equal(s.seen.checks, 1);
  assert.match(r.told[0].body, /fetching it from the Chrome Web Store and restarts by itself/);
  assert.equal(r.meta.updateRequired.have, '7.14.0');
  const u = store({ fromStore: false });
  const ru = rig(u.over);
  await ru.W.doTick();
  assert.equal(u.seen.checks, 0);
  assert.match(ru.told[0].body, /loaded unpacked: click to install Seat Tracker from the Chrome Web Store/);
  assert.equal(ru.told[0].opts.click, STORE);
});
