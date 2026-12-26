/* Run with:  node --test tests/
 *
 * Sync listings from the app in the service worker (bg/listingsync.js),
 * against stand-ins for Chrome, Supabase (Remote), the alerts (Notify), the
 * sweep (sweepListings) and the My listings reader in the tab: a job run
 * start to end on its own PC only (started, every page read, one complete
 * read saved, done with the result, the tab closed), signed out of viagogo
 * (the reader's 401/403, or the tab sent to the sign-in page), the robot
 * pause, and a job that waited too long timed out and told once.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = x => JSON.parse(JSON.stringify(x));
const MIN = 60000;
const listing = i => ({ id: String(9000 + i), price: 100, currency: 'USD', tickets: 2, section: '104', status: 'Active' });

function world(opts) {
  const o = opts || {};
  let now = Date.UTC(2027, 0, 5, 12);
  const iso = ms => new Date(ms).toISOString();
  const store = { local: Object.assign({}, o.local || {}) };
  const calls = [];
  const named = n => calls.filter(c => c[0] === n);
  const rec = (name, fn) => async (...args) => { calls.push([name, ...plain(args)]); return fn(...args); };
  const jobs = {};
  for (const j of o.jobs || [{ id: 5, user_id: 'me', device_id: 'pc1', status: 'queued', created_at: iso(now - 10e3) }]) jobs[String(j.id)] = Object.assign({}, j);
  const m = {
    meId: 'me', device: { id: o.here || 'pc1', name: 'Home PC' },
    devices: [
      { id: 'pc1', userId: 'me', name: 'Home PC', lastSeen: now },
      { id: 'pc2', userId: 'me', name: 'Laptop', lastSeen: now }
    ],
    profiles: { me: { displayName: 'Ergi' } }, listSyncs: jobs,
    settingsFor: () => ({ listingSync: { device: 'pc1' }, priceWatch: { device: '' }, notify: {} })
  };
  /* as the database: a job moves only once */
  const remote = Object.assign({
    setListingSync: (id, status, reason, result, device) => {
      const j = jobs[String(id)];
      if (!j) return false;
      const okMove = (j.status === 'queued' && ['running', 'failed'].includes(status)) || (j.status === 'running' && ['done', 'failed'].includes(status));
      if (!okMove || (status === 'running' && device !== j.device_id)) return false;
      Object.assign(j, { status, reason: status === 'failed' ? reason : null, result: result || null });
      if (status === 'running') j.started_at = iso(now);
      return true;
    }
  }, o.remote || {});
  const Remote = {};
  for (const [k, fn] of Object.entries(remote)) Remote[k] = rec('Remote.' + k, fn);
  const all = Array.from({ length: o.total === undefined ? 150 : o.total }, (_, i) => listing(i));
  const tabs = new Map();
  let nextTab = 7;
  const sent = [];
  const answer = o.tabAnswer || (msg => {
    if (msg.type === 'pwRead' && msg.ping) return { ready: true };
    if (msg.type === 'pwRead' && msg.all) {
      const from = (msg.page - 1) * msg.size;
      return { items: all.slice(from, from + msg.size), total: all.length };
    }
    return null;
  });
  const chrome = {
    storage: { local: { get: async k => (k in store.local ? { [k]: store.local[k] } : {}), set: async v => Object.assign(store.local, v) } },
    runtime: { getURL: p => 'chrome-extension://x/' + p },
    windows: {
      getLastFocused: async () => ({ id: 1 }),
      create: rec('windows.create', async () => null),
      remove: rec('windows.remove', async () => {})
    },
    tabs: {
      create: rec('tabs.create', async p => { const t = { id: nextTab++, url: o.landsOn || p.url, active: p.active }; tabs.set(t.id, t); return Object.assign({}, t); }),
      get: async id => Object.assign({}, tabs.get(id)),
      update: async (id, p) => Object.assign(tabs.get(id) || {}, p),
      remove: rec('tabs.remove', async id => { tabs.delete(id); }),
      sendMessage: async (id, msg) => { sent.push(plain(msg)); if (!tabs.has(id)) throw new Error('Could not establish connection'); return answer(msg); }
    }
  };
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
    URL, URLSearchParams,
    setTimeout: (fn, ms) => { now += ms || 0; return setTimeout(fn, 0); },
    clearTimeout,
    chrome, Remote,
    model: async () => m,
    sweepListings: rec('sweepListings', async msg => ({
      read: msg.items.length, complete: msg.complete, changes: [{ id: '9000', kind: 'new' }, { id: '9001', kind: 'price' }], unseen: [{ id: '1' }]
    })),
    Notify: { send: rec('Notify.send', async () => ({})) }
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of ['core/util.js', 'core/registry.js', 'core/settings.js', 'core/viagogo.js', 'core/lastsales.js', 'core/listingsync.js', 'bg/listingsync.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return {
    L: vm.runInContext('ListingSync', ctx), m, jobs, store, tabs, sent, calls, named,
    clock: { get now() { return now; }, add: ms => { now += ms; } }
  };
}

/* a job run by jobs() is not awaited there: wait for it to end */
async function settle(w) {
  for (let i = 0; i < 400; i++) {
    if (!w.L.status(w.m).running) return;
    await new Promise(r => setImmediate(r));
  }
  throw new Error('the run never ended');
}
const notices = w => w.named('Notify.send').map(c => [c[1], c[2].title, c[2].message]);

test('its own PC runs the job: started, every page read, one complete read saved, done, the tab closed', async () => {
  const w = world();
  assert.equal(await w.L.jobs(), true);
  await settle(w);
  const moves = w.named('Remote.setListingSync').map(c => [c[1], c[2], c[3], c[5]]);
  assert.deepEqual(moves[0], [5, 'running', null, 'pc1'], 'started on this PC, as itself');
  assert.equal(moves[1][1], 'done');
  assert.deepEqual(w.named('Remote.setListingSync')[1][4], { read: 150, added: 1, changed: 1, unseen: 1, complete: true }, 'done with what was read');
  const open = w.named('tabs.create')[0][1];
  assert.equal(open.url, 'https://my.viagogo.com/listings/');
  assert.equal(open.active, false, 'in the background');
  const reads = w.sent.filter(x => x.all);
  assert.deepEqual(reads.map(x => [x.page, x.size]), [[1, 100], [2, 100]], 'page by page, until a short page');
  const sweep = w.named('sweepListings')[0][1];
  assert.equal(sweep.items.length, 150);
  assert.equal(sweep.complete, true, 'every listing read: one complete read');
  assert.equal(sweep.partial, true, 'as the sidebar reads them (cards only)');
  assert.deepEqual(notices(w), [
    ['listSyncStarted', 'Listing sync started', 'Home PC is reading your viagogo listings now.'],
    ['listSyncDone', 'Listing sync done', '150 listings read: 1 new, 1 changed, 1 not on viagogo, on Home PC.']
  ]);
  const n = w.named('Notify.send')[1][2];
  assert.equal(n.always, true, 'through mute and quiet hours');
  assert.equal(n.userId, 'me');
  assert.equal(w.named('tabs.remove').length, 1, 'the tab is closed');
  assert.equal(w.jobs['5'].status, 'done');
});

test("another PC's job is left to it", async () => {
  const w = world({ here: 'pc2' });
  await w.L.jobs();
  await settle(w);
  assert.equal(w.named('Remote.setListingSync').length, 0);
  assert.equal(w.named('tabs.create').length, 0);
});

test('signed out of viagogo: failed, said why, nothing saved', async () => {
  const w = world({ tabAnswer: msg => (msg.ping ? { ready: true } : { error: 'signed_out' }) });
  await w.L.run(w.jobs['5']);
  assert.equal(w.jobs['5'].status, 'failed');
  assert.equal(w.jobs['5'].reason, 'signed_out');
  assert.equal(w.named('sweepListings').length, 0, 'nothing is saved');
  assert.deepEqual(notices(w).map(x => x[0]), ['listSyncStarted', 'listSyncFailed']);
  assert.equal(notices(w)[1][2], 'Home PC: the PC is not signed in to viagogo. Nothing was changed.');
  assert.equal(w.named('tabs.remove').length, 1, 'the tab is closed');
});

test('My listings sent to the sign-in page is signed out too', async () => {
  const w = world({ landsOn: 'https://my.viagogo.com/login?ReturnUrl=%2Flistings', tabAnswer: () => null });
  await w.L.run(w.jobs['5']);
  assert.equal(w.jobs['5'].reason, 'signed_out');
  const w2 = world({ landsOn: 'https://my.viagogo.com/listings/', tabAnswer: () => null });
  await w2.L.run(w2.jobs['5']);
  assert.equal(w2.jobs['5'].reason, 'layout', "a page that never answers is not signed out: My listings didn't load");
});

test('paused after a robot check: failed at once, no tab', async () => {
  const w = world({ local: { vgBlockedUntil: Date.UTC(2027, 0, 5, 18) } });
  await w.L.run(w.jobs['5']);
  assert.equal(w.jobs['5'].reason, 'robot');
  assert.equal(w.named('tabs.create').length, 0);
});

test('a job that waited 3 minutes times out, from any PC of yours, and is told once', async () => {
  const at = Date.UTC(2027, 0, 5, 12) - 4 * MIN;
  const w = world({ here: 'pc2', jobs: [{ id: 6, user_id: 'me', device_id: 'pc1', status: 'queued', created_at: new Date(at).toISOString() }] });
  await w.L.jobs();
  await w.L.jobs();
  assert.equal(w.jobs['6'].status, 'failed');
  assert.equal(w.jobs['6'].reason, 'timeout');
  assert.deepEqual(notices(w), [['listSyncFailed', 'Listing sync failed', 'Home PC: the PC did not answer in time. Nothing was changed.']],
    'one notice, named after the PC it waited for');
});

test('the popup is told the PC, whether it is this one, and the last run', async () => {
  const w = world();
  await w.L.run(w.jobs['5']);
  const s = w.L.status(w.m);
  assert.equal(s.pc.id, 'pc1');
  assert.equal(s.here, true);
  assert.match(s.last, /^Done \d\d:\d\d · 150 listings read/);
  assert.deepEqual(plain(s.settings), { device: 'pc1' });
});
