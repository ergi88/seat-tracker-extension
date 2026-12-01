/* Run with:  node --test tests/
 *
 * viagogo market scans: every complete drawer Scan is stored in Supabase for
 * the team's analysis (bg/marketscans.js). These load the whole service worker
 * the way worker.test.js does, with a local storage that really stores and a
 * stand-in for Supabase's save_market_scan, and check every answer the drawer
 * can get, the queue on this PC (20 at most, never one scan twice) and the
 * sync tick that empties it.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function worker() {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()),
    apply: () => anything(),
    has: () => true
  });
  /* chrome.storage.local that keeps what is written; the rest answers to anything */
  const kept = {};
  const copy = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const local = {
    get: async keys => {
      const out = {};
      for (const k of keys === null || keys === undefined ? Object.keys(kept) : [].concat(keys)) if (k in kept) out[k] = copy(kept[k]);
      return out;
    },
    set: async obj => { for (const [k, v] of Object.entries(obj)) kept[k] = copy(v); },
    remove: async keys => { for (const k of [].concat(keys)) delete kept[k]; }
  };
  const runtime = new Proxy({}, { get: (t, k) => (k === 'getManifest' ? () => ({ version: '7.13.0' }) : anything()) });
  const chrome = new Proxy({}, {
    get: (t, k) => (k === 'storage' ? { local, session: anything(), sync: anything(), onChanged: anything() } : k === 'runtime' ? runtime : anything())
  });
  const sandbox = { chrome, fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {}, structuredClone };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  /* Supabase's save_market_scan: what it answers is set per test */
  const R = vm.runInContext('Remote', ctx);
  const calls = [];
  let answer = () => ({ stored: true, id: 1, listings: 3 });
  R.saveMarketScan = async (scan, rows) => { calls.push({ scan, rows }); return answer(scan, rows); };
  return {
    ctx, kept, calls,
    S: vm.runInContext('MarketScans', ctx),
    answer: fn => { answer = fn; },
    queue: () => kept.marketQueue || []
  };
}

/* what the drawer sends: SK.market.marketScanOf's shape */
const payload = (over, rows) => ({
  scan: Object.assign({
    vg_event_id: '161613516', event_key: 'ebileta:2153', name: 'Albania vs Belarus - Nations League', venue: 'Air Albania Stadium',
    start_text: '2026-09-26T20:45:00', event_at_local: '2026-09-26T20:45', scanned_at: '2026-11-30T10:02:00.000Z',
    started_at: '2026-11-30T10:00:00.000Z', duration_ms: 120000, pages: 2, signed_in: true, shown: 3, total: 3, listings: 3,
    page_query: '?quantity=0&sections='
  }, over),
  rows: rows || [{ listing_id: '900001', position: 1, price: 16, currency: 'USD', split: 'range' },
    { listing_id: '900002', position: 2, price: 17, currency: 'USD', split: 'range' },
    { listing_id: '900003', position: 3, price: 18, currency: 'USD', split: 'single' }]
});
const ME = { meId: 'me', device: { id: 'pc-1', name: 'Front desk' }, profiles: { me: { displayName: 'Sam Rivers' }, u2: { displayName: 'Ana Krasniqi' } } };
const SIGNED_OUT = { meId: null, device: { id: 'pc-1', name: 'Front desk' }, profiles: {} };
const failure = (props, message) => Object.assign(new Error(message || 'failed'), props);

test('the switch: on by default, this PC only', () => {
  const { ctx } = worker();
  const S = ctx.SK.settings;
  assert.equal(S.normalize({}).vgMarketStore, true, 'every PC stores its complete scans unless told not to');
  assert.equal(S.normalize({ vgMarketStore: false }).vgMarketStore, false, 'off stays off');
  assert.equal(S.normalize({ vgMarketStore: 'no' }).vgMarketStore, true, 'only a real false turns it off');
  assert.equal(S.scopeOf('vgMarketStore'), 'device', 'a PC signed out of viagogo may want it off while the rest keep it on');
});

test('scanning and saving by themselves: on by default, this PC only', () => {
  const { ctx } = worker();
  const S = ctx.SK.settings;
  assert.equal(S.normalize({}).vgAutoScan, true, 'every PC scans and saves event pages by itself unless told not to');
  assert.equal(S.normalize({ vgAutoScan: false }).vgAutoScan, false, 'off stays off');
  assert.equal(S.normalize({ vgAutoScan: 0 }).vgAutoScan, true, 'only a real false turns it off');
  assert.equal(S.scopeOf('vgAutoScan'), 'device', 'a PC that keeps meeting viagogo\'s bot check turns it off for itself alone');
});

test('stored: stamped with the PC and the versions, never with a user', async () => {
  const w = worker();
  const r = await w.S.store(payload({ user_id: 'someone-else' }), ME);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), { status: 'stored', listings: 3 });
  assert.equal(w.calls.length, 1);
  const sent = w.calls[0].scan;
  assert.equal(sent.device_name, 'Front desk');
  assert.equal(sent.ext_version, '7.13.0', 'the extension\'s version, from manifest.json');
  assert.equal(sent.core_version, w.ctx.SK.config.version, 'and the shared core\'s');
  assert.ok(!('user_id' in sent), 'who scanned is the database\'s to say, from the sign-in');
  assert.equal(w.calls[0].rows.length, 3);
  assert.equal(w.queue().length, 0, 'nothing waits');
  const unnamed = worker();
  await unnamed.S.store(payload(), Object.assign({}, ME, { device: { id: 'pc-9', name: '' } }));
  assert.equal(unnamed.calls[0].scan.device_name, 'pc-9', 'a PC with no name is told by its id');
});

test('recent: who stored the event, by name', async () => {
  const w = worker();
  w.answer(() => ({ stored: false, reason: 'recent', by: 'u2', at: '2026-11-30T09:55:00+00:00' }));
  assert.deepEqual(JSON.parse(JSON.stringify(await w.S.store(payload(), ME))), { status: 'recent', by: 'Ana Krasniqi', at: '2026-11-30T09:55:00+00:00' });
  w.answer(() => ({ stored: false, reason: 'recent', by: 'u9', at: '2026-11-30T09:55:00+00:00' }));
  assert.equal((await w.S.store(payload(), ME)).by, 'a teammate', 'someone with no profile here');
  w.answer(() => ({ stored: false, reason: 'recent', by: 'me', at: '2026-11-30T09:55:00+00:00' }));
  assert.equal((await w.S.store(payload(), ME)).by, 'you', 'yourself, from another PC or a scan just before');
  assert.equal(w.queue().length, 0, 'an event stored by someone is done with: nothing waits');
});

test('queued: signed out of Seat Tracker, offline, Supabase down, or the function not there yet', async () => {
  const w = worker();
  const out = await w.S.store(payload(), SIGNED_OUT);
  assert.deepEqual(JSON.parse(JSON.stringify(out)), { status: 'queued', why: 'signed out' });
  assert.equal(w.calls.length, 0, 'signed out, nothing is even tried');
  assert.equal(w.queue().length, 1);
  assert.equal(w.queue()[0].scan.device_name, 'Front desk', 'stamped when it was made, not when it goes up');

  for (const [what, err] of [
    ['offline', failure({ network: true, offline: true }, 'This PC is offline.')],
    ['Supabase down', failure({ server: true, status: 503 }, 'The Seat Tracker server (Supabase) had a problem (HTTP 503).')],
    ['sign-in expired', failure({ auth: true }, 'Signed out: expired')],
    ['schema.sql not run yet', failure({ status: 404, code: 'PGRST202' }, 'The Supabase function save_market_scan is missing — run supabase/schema.sql in the SQL Editor (it is safe to run again).')]
  ]) {
    const x = worker();
    x.answer(() => { throw err; });
    const r = await x.S.store(payload(), ME);
    assert.equal(r.status, 'queued', what);
    assert.equal(r.why, err.message, `${what}: and says why`);
    assert.equal(x.queue().length, 1, `${what}: it waits on this PC`);
  }
});

test('refused: the database said no, so it is not kept to be refused again', async () => {
  const w = worker();
  w.answer(() => { throw failure({ status: 400, code: 'P0001' }, 'Supabase: bad_scan: 1 to 5000 listings'); });
  assert.deepEqual(JSON.parse(JSON.stringify(await w.S.store(payload(), ME))), { status: 'refused', why: '1 to 5000 listings' });
  w.answer(() => { throw failure({ status: 400, code: 'P0001' }, 'Supabase: not_member: not on the team'); });
  assert.equal((await w.S.store(payload(), ME)).why, 'not on the team');
  assert.equal(w.queue().length, 0);
  assert.equal(w.calls.length, 2);
  assert.equal((await w.S.store({ scan: payload().scan, rows: [] }, ME)).status, 'refused', 'a scan with no rows is never sent');
  assert.equal(w.calls.length, 2, 'not even tried');
});

test('the queue: the newest 20, oldest first, never the same scan twice', async () => {
  const w = worker();
  const at = i => new Date(Date.UTC(2026, 10, 30, 10, i)).toISOString();
  for (let i = 0; i < 25; i++) await w.S.store(payload({ vg_event_id: String(161600000 + i), scanned_at: at(i) }), SIGNED_OUT);
  assert.equal(w.queue().length, 20);
  assert.equal(w.queue()[0].scan.scanned_at, at(5), 'the 5 oldest made room');
  assert.equal(w.queue()[19].scan.scanned_at, at(24));
  await w.S.store(payload({ vg_event_id: '161600024', scanned_at: at(24) }), SIGNED_OUT);
  assert.equal(w.queue().length, 20, 'the same event, kind and time is one scan');
  await w.S.store(payload({ vg_event_id: '161600024', scanned_at: at(24), signed_in: false }), SIGNED_OUT);
  assert.equal(w.queue()[19].scan.signed_in, false, 'signed out of viagogo is another scan');
});

test('the sync tick sends what waits, oldest first, and stops when the connection does', async () => {
  const w = worker();
  const at = i => new Date(Date.UTC(2026, 10, 30, 11, i)).toISOString();
  for (let i = 0; i < 4; i++) await w.S.store(payload({ vg_event_id: String(161610000 + i), scanned_at: at(i) }), SIGNED_OUT);
  assert.deepEqual(JSON.parse(JSON.stringify(await w.S.flush(SIGNED_OUT))), { sent: 0, left: 4 }, 'signed out: nothing goes');

  /* stored, stored by a teammate meanwhile, refused: each leaves; offline: the rest waits */
  const answers = [
    () => ({ stored: true, id: 7, listings: 3 }),
    () => ({ stored: false, reason: 'recent', by: 'u2', at: at(1) }),
    () => { throw failure({ status: 400 }, 'Supabase: bad_scan: event id or scan time missing or wrong'); },
    () => { throw failure({ network: true }, 'This PC is offline.'); }
  ];
  w.answer(() => answers[w.calls.length - 1]());
  const first = await w.S.flush(ME);
  assert.deepEqual(JSON.parse(JSON.stringify(first)), { sent: 3, left: 1 });
  assert.deepEqual(w.calls.map(c => c.scan.scanned_at), [at(0), at(1), at(2), at(3)], 'oldest first');
  assert.equal(w.queue()[0].scan.scanned_at, at(3), 'the one that met the lost connection waits');
  w.answer(() => ({ stored: true, id: 8, listings: 3 }));
  assert.deepEqual(JSON.parse(JSON.stringify(await w.S.flush(ME))), { sent: 1, left: 0 }, 'and goes at the next tick');
  assert.deepEqual(JSON.parse(JSON.stringify(await w.S.flush(ME))), { sent: 0, left: 0 });
});

test('the worker wires it in: the drawer\'s message, and every sync tick', async () => {
  const w = worker();
  vm.runInContext(`model = async () => (${JSON.stringify(ME)});`, w.ctx);
  const H = vm.runInContext('HANDLERS', w.ctx);
  const r = await H.storeMarketScan({ type: 'storeMarketScan', scan: payload() });
  assert.equal(r.status, 'stored');
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const tick = /async function doTick\(\) \{([\s\S]*?)\n\}/.exec(src)[1];
  assert.ok(tick.indexOf('MarketScans.flush(m)') > tick.indexOf('Remote.pull()'), 'the queue goes up after a good sync, every tick');
});
