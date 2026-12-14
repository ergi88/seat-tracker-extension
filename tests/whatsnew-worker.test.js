/* Run with:  node --test tests/
 *
 * What's new in the service worker (docs/plans/whats-new-and-notes.md §4, §5):
 * the extension sends its changelog to the team's database once per version,
 * and answers the popup and the help page with the whole list.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

/* the whole service worker in one context, as handmade.test.js loads it */
function worker() {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()), apply: () => anything(), has: () => true
  });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {}, URL, URLSearchParams };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
const W = worker();
const SK = W.SK;
const Supa = vm.runInContext('Supa', W);
const HANDLERS = vm.runInContext('HANDLERS', W);

/* chrome with a real chrome.storage.local and this manifest's version */
function fakeChrome(stored, version) {
  const local = Object.assign({}, stored);
  return {
    local,
    runtime: { getManifest: () => ({ version }) },
    storage: { local: {
      get: async k => (k == null ? Object.assign({}, local) : Object.fromEntries([].concat(k).filter(x => x in local).map(x => [x, local[x]]))),
      set: async o => { Object.assign(local, o); },
      remove: async k => { for (const x of [].concat(k)) delete local[x]; }
    } }
  };
}
async function withChrome(c, rpc, fn) {
  const was = { chrome: W.chrome, rpc: Supa.rpc, model: W.model };
  W.chrome = c;
  Supa.rpc = rpc;
  try { return await fn(); } finally { W.chrome = was.chrome; Supa.rpc = was.rpc; W.model = was.model; }
}

test('the extension sends its changelog once per version', async () => {
  const calls = [];
  const c = fakeChrome({}, '7.18.0');
  await withChrome(c, async (fn, args) => { calls.push([fn, args]); return 1; }, async () => {
    await W.publishChangelog();
    await W.publishChangelog();
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'changelog_add');
  assert.equal(calls[0][1].p_product, 'extension');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0][1].p_entries)), JSON.parse(JSON.stringify(SK.changelog.entries)));
  assert.equal(c.local.changelogSent, '7.18.0');
});

test('a refused or failed send is tried again on the next tick', async () => {
  let n = 0;
  const c = fakeChrome({ changelogSent: '7.17.0' }, '7.18.0');
  await withChrome(c, async () => { n++; if (n === 1) throw new Error('offline'); return 1; }, async () => {
    await assert.rejects(W.publishChangelog(), /offline/);
    assert.equal(c.local.changelogSent, '7.17.0', 'not marked sent');
    await W.publishChangelog();
  });
  assert.equal(n, 2);
  assert.equal(c.local.changelogSent, '7.18.0');
});

test('whatsNew: the team\'s list with this copy\'s, notes fixed in a version with their writer\'s name; seenWhatsNew records it', async () => {
  const c = fakeChrome({ ui: { vgMargin: 0.3, seenVersion: '7.17.0' } }, '7.18.0');
  const m = {
    profiles: { u2: { displayName: 'Aldo' } },
    changelog: { 'app 1.0.0': { product: 'app', version: '1.0.0', released: '2026-12-15', items: [{ type: 'feature', where: 'app', by: 'Ergi', text: 'Notes.' }] } },
    notes: { n1: { id: 'n1', userId: 'u2', kind: 'bug', text: 'Labels overlap', status: 'done', fixedIn: 'app 1.0.0' } }
  };
  await withChrome(c, async () => 0, async () => {
    W.model = async () => m;
    const res = await HANDLERS.whatsNew({});
    assert.equal(res.installed, '7.18.0');
    assert.equal(res.seen, '7.17.0');
    const app = res.list.find(e => e.product === 'app');
    assert.deepEqual(JSON.parse(JSON.stringify(app.fixed)), [{ kind: 'bug', text: 'Labels overlap', by: 'Aldo' }]);
    assert.ok(res.list.some(e => e.product === 'extension' && e.version === SK.changelog.entries[0].version), 'and the bundled changelog');
    await HANDLERS.seenWhatsNew({});
  });
  assert.deepEqual(JSON.parse(JSON.stringify(c.local.ui)), { vgMargin: 0.3, seenVersion: '7.18.0' }, 'the rest of ui kept');
});

test('a first install records its version as seen, so it says nothing about an update', async () => {
  const c = fakeChrome({}, '7.18.0');
  await withChrome(c, async () => 0, async () => {
    await W.onFirstInstall({ reason: 'install' });
    await W.onFirstInstall({ reason: 'update' });
  });
  assert.equal(c.local.ui.seenVersion, '7.18.0');
  const d = fakeChrome({ ui: { seenVersion: '7.17.0' } }, '7.18.0');
  await withChrome(d, async () => 0, () => W.onFirstInstall({ reason: 'update' }));
  assert.equal(d.local.ui.seenVersion, '7.17.0', 'an update keeps the last one shown');
});
