/* Run with:  node --test tests/
 *
 * Scheduled listing scans in the service worker (bg/listscan.js) and the
 * marketplaces' layouts it reads (bg/layouts.js), docs/plans/listing-scans.md
 * §5.3, against stand-ins for Chrome, Supabase (Remote) and the drawer in
 * the tab. Only pages someone scanned by hand are opened (D35), one at a
 * time per site and PC, in an inactive muted tab, filtered on the event's
 * scope (D28); the worker paces the list's loading (T12) and closes the tab
 * at the end; an empty scope, a page someone else is scanning, no window,
 * a closed or moved tab, the 25-minute cap and a bot page each end their
 * own way. A layout is written only when it is new or changed (T1) and
 * adds its names to a venue's list once (T6).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const plain = x => JSON.parse(JSON.stringify(x));
const SH_ID = '107524102';
const VG_ID = '161889173';

const VENUE = {
  id: 'sphere', name: 'Sphere',
  sections: [
    { code: '104', name: '', stand: 'Level 100' }, { code: '105', name: '', stand: 'Level 100' }, { code: '106', name: '', stand: 'Level 100' },
    { code: '201', name: '', stand: 'Level 200' }, { code: 'FLOOR', name: '' }
  ]
};
const EV = extra => Object.assign({
  key: 'ev1', title: 'Sphere night', venueId: 'sphere', venue: VENUE, startsOn: '2027-01-10', status: 'scheduled',
  links: [{ market: 'viagogo', id: VG_ID, url: '' }, { market: 'stubhub', id: SH_ID, url: '' }],
  sectors: VENUE.sections.map(s => ({ id: s.code, code: s.code, name: s.code })),
  names: [], extra: { listScan: { scope: 'picked', codes: ['104', 'FLOOR'] } }
}, extra);
const SH_SECTIONS = [
  ['3322291', 'Section 106', 'Level 100'], ['3322289', 'Section 104', 'Level 100'], ['3322290', 'Section 105', 'Level 100'],
  ['3322310', 'Section 201', 'Level 200'], ['3322500', 'Floor', 'Floor']
];

/* the worker's files with the real core, and stand-ins for the rest */
function world(opts) {
  const o = opts || {};
  let now = Date.UTC(2027, 0, 5, 12);
  const store = { session: {}, local: Object.assign({}, o.local || {}) };
  const area = name => ({
    get: async k => (typeof k === 'string' ? (k in store[name] ? { [k]: plain(store[name][k]) } : {}) : Object.assign({}, store[name])),
    set: async v => { Object.assign(store[name], plain(v)); },
    remove: async k => { delete store[name][k]; }
  });
  const calls = [];
  const named = n => calls.filter(c => c[0] === n);
  const rec = (name, fn) => async (...args) => { calls.push([name, ...plain(args)]); return fn(...args); };
  const m = {
    meId: 'me', device: { id: 'pc1', name: 'PC 1' }, devices: [{ id: 'pc1', name: 'PC 1' }, { id: 'pc2', name: 'Ana\'s PC' }],
    leases: {}, team: { listScanMin: 60 }, settings: { vgAutoScan: true, shAutoScan: true },
    events: { ev1: EV(o.ev) }, venues: { sphere: VENUE }, teamPrices: {}, profiles: { me: {} },
    settingsFor: () => ({ archivedEvents: o.archived || [] })
  };
  const remote = Object.assign({
    claimLease: () => true,
    releaseLease: () => undefined,
    vgScanResets: () => ({}),
    enrolledPages: (ids, market) => new Set(market === 'stubhub' ? ids : []),
    eventLayout: (market, id) => (market === 'stubhub' && id === SH_ID ? { layoutId: '1802335', at: now } : null),
    fetchLayout: (market, id) => (market === 'stubhub' && id === '1802335'
      ? { market: 'stubhub', layoutId: '1802335', label: 'Endstage', sections: SH_SECTIONS, sig: 'x', venueId: 'sphere' } : null),
    putLayout: () => ({ layout: 'new', event: 'new', venue: 'set', venue_id: 'sphere', sig: 'x' }),
    venueLayouts: () => []
  }, o.remote || {});
  const Remote = {};
  for (const [k, fn] of Object.entries(remote)) Remote[k] = rec(k, fn);
  /* the tabs, and the drawer in them */
  const tabs = new Map();
  let nextTab = 7;
  const sent = [];
  const answer = o.tabAnswer || (() => ({ rows: 0 }));
  const chrome = {
    storage: { session: area('session'), local: area('local') },
    windows: { getLastFocused: async () => (o.noWindow ? null : { id: 1 }) },
    tabs: {
      create: rec('tabs.create', async p => { const t = { id: nextTab++, url: p.url, status: 'loading', active: p.active, windowId: p.windowId }; tabs.set(t.id, t); return Object.assign({}, t); }),
      get: async id => { if (!tabs.has(id)) throw new Error('No tab with id: ' + id); return Object.assign({}, tabs.get(id)); },
      update: rec('tabs.update', async (id, p) => Object.assign(tabs.get(id) || {}, p)),
      remove: rec('tabs.remove', async id => { tabs.delete(id); }),
      sendMessage: async (id, msg) => { sent.push(plain(msg)); if (!tabs.has(id)) throw new Error('Could not establish connection'); return answer(msg); }
    }
  };
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
    URL, URLSearchParams,
    /* the pacing's waits pass at once, moving the clock on; a step's 10 s
     * answer limit never fires (a tab that is gone throws instead) */
    setTimeout: (fn, ms) => { if (ms >= 10000) return 0; now += ms || 0; return setTimeout(fn, 0); },
    clearTimeout,
    chrome, Remote,
    model: async () => m,
    StubHub: { status: async () => ({ on: o.stubhub !== false, blockedUntil: o.shBlockedUntil || 0 }), blocked: rec('StubHub.blocked', async () => true) },
    Names: { afterStore: rec('Names.afterStore', async () => ({ added: 1 })) },
    ScanDays: { leaseOf: (id, market) => (market === 'stubhub' ? 'shscan:' : 'vgscan:') + id },
    noteVgBlocked: rec('noteVgBlocked', async () => true)
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of ['core/util.js', 'core/profit.js', 'core/events.js', 'core/names.js', 'core/settings.js', 'core/viagogo.js', 'core/stubhub.js',
    'core/market.js', 'core/layouts.js', 'core/listscan.js', 'bg/layouts.js', 'bg/listscan.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  /* each event gets its venue, as bg/store.js model() does */
  vm.runInContext('SK', ctx).events.withVenues(m.events, m.venues);
  return {
    L: vm.runInContext('ListScan', ctx), Y: vm.runInContext('Layouts', ctx), SK: vm.runInContext('SK', ctx),
    m, store, tabs, sent, calls, named,
    clock: { get now() { return now; }, add: ms => { now += ms; } },
    job: async () => plain((await chrome.storage.session.get('listScanJob')).listScanJob || null),
    log: () => plain(store.local.listScan || {}),
    tabOf: id => ({ tab: { id } })
  };
}

/* until the pacing (it runs on its own) is done */
async function settle(cond) {
  for (let i = 0; i < 3000 && !cond(); i++) await new Promise(r => setTimeout(r, 1));
}

/* ---------------- the tick -------------------------------------------- */

test('a tick opens the due page someone scanned by hand, filtered on its scope, in an inactive muted tab; the site and event leases held', async () => {
  const w = world();
  await w.L.tick();
  const opened = w.named('tabs.create');
  assert.equal(opened.length, 1, 'one scan at a time');
  const url = opened[0][1].url;
  assert.equal(url, w.SK.layouts.filterUrl('stubhub', SH_ID, ['3322289', '3322500']), 'StubHub\'s page, on the picked sectors\' sections (D28)');
  assert.equal(opened[0][1].active, false, 'in the background (D18)');
  assert.deepEqual(w.named('tabs.update')[0].slice(1), [7, { muted: true }]);
  assert.deepEqual(w.named('claimLease').map(c => c.slice(1, 3)), [['listscan:stubhub', 600], ['shscan:' + SH_ID, 26 * 60]], 'one PC per site, and the event\'s own lease');
  assert.ok(!w.named('claimLease').some(c => c[1] === 'listscan:viagogo'), 'the viagogo page nobody scanned by hand is not opened (D35)');
  const job = await w.job();
  assert.equal(job.market, 'stubhub');
  assert.equal(job.platformId, SH_ID);
  assert.equal(job.tabId, 7);
  assert.equal(job.filtered, true);
  assert.deepEqual(job.scope.ids, ['3322289', '3322500']);
  assert.deepEqual(job.scope.codes, ['104', 'FLOOR']);
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 1, 'no second tab while one runs');
});

test('only enrolled pages, per platform (D35): a viagogo page someone scanned by hand opens unfiltered when its sections are not known (T8)', async () => {
  const w = world({ remote: { enrolledPages: (ids, market) => new Set(market === 'viagogo' ? ids : []) } });
  await w.L.tick();
  const opened = w.named('tabs.create');
  assert.equal(opened.length, 1);
  assert.equal(opened[0][1].url, w.SK.layouts.filterUrl('viagogo', VG_ID, []), 'no layout yet: the whole page');
  const job = await w.job();
  assert.equal(job.market, 'viagogo');
  assert.equal(job.filtered, false);
  assert.equal(job.problem, 'no-layout');
  assert.deepEqual(job.scope.codes, ['104', 'FLOOR'], 'the scope is kept: the drawer keeps only its rows');
});

test('nothing in scope (D12): logged as skipped with why, no tab, no event lease, and the page waits its turn', async () => {
  const w = world({ ev: { extra: { listScan: { scope: 'listed' } } } });
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 0);
  assert.ok(!w.named('claimLease').some(c => /^shscan:/.test(c[1])));
  const log = w.log();
  assert.equal(log.last.result, 'skipped');
  assert.equal(log.last.why, 'no-listings');
  assert.equal(log.events['stubhub:' + SH_ID].result, 'skipped');
  w.clock.add(30 * 60e3);
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 0, 'not tried again within its interval');
});

test('a page another PC is scanning (its lease) is set aside for 10 minutes; no window open: nothing opens and the event lease goes back', async () => {
  let w = world({ remote: { claimLease: name => !/^shscan:/.test(name) } });
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 0);
  assert.ok(w.log().events['stubhub:' + SH_ID].busyUntil > w.clock.now);
  w = world({ noWindow: true });
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 0);
  assert.deepEqual(w.named('releaseLease').map(c => c[1]), ['shscan:' + SH_ID]);
  assert.equal(w.log().waiting.why, 'no Chrome window is open');
  assert.equal(await w.job(), null);
});

test('nothing opens when: this PC\'s switch is off, StubHub is off or blocked here, another PC does the site, the event is off or every member archived it', async () => {
  const cases = [
    ['switch off', world(), w => { w.m.settings.shAutoScan = false; }],
    ['StubHub off', world({ stubhub: false })],
    ['StubHub blocked', world({ shBlockedUntil: Date.UTC(2027, 0, 5, 18) })],
    ['another PC', world(), w => { w.m.leases['listscan:stubhub'] = { deviceId: 'pc2', expiresAt: w.clock.now + 5 * 60e3 }; }],
    ['event off', world({ ev: { extra: { listScan: { scope: 'all', every: 0 } } } })],
    ['team off', world(), w => { w.m.team.listScanMin = 0; }],
    ['archived by all', world({ archived: ['ev1'] })],
    ['cancelled', world({ ev: { status: 'cancelled' } })]
  ];
  for (const [why, w, prep] of cases) {
    if (prep) prep(w);
    await w.L.tick();
    assert.equal(w.named('tabs.create').length, 0, why);
  }
});

/* ---------------- the drawer and the pacing (T12) ---------------------- */

test('the drawer in that tab gets its job (any other tab gets none); on ready the worker paces the loading, then tells it to finish', async () => {
  let rows = 10;
  const w = world({
    tabAnswer: msg => {
      if (msg.end) return { ok: true };
      const r = { rows };
      if (msg.act && rows < 30) rows += 10;
      return r;
    }
  });
  await w.L.tick();
  assert.equal(await w.L.job({}, w.tabOf(99)), null, 'not a scheduled tab');
  const job = plain(await w.L.job({}, w.tabOf(7)));
  assert.equal(job.eventId, SH_ID);
  assert.deepEqual(job.scope.ids, ['3322289', '3322500']);
  assert.equal(job.filtered, true);
  const started = w.clock.now;
  assert.deepEqual(plain(await w.L.job({ jobId: job.jobId, ready: true }, w.tabOf(7))), { ok: true });
  await settle(() => w.sent.some(s => s.end));
  const steps = w.sent.filter(s => s.type === 'listScanStep');
  assert.ok(steps.length > 10, 'a step at a time');
  assert.equal(steps.filter(s => s.act).length, 4, 'load more: at the start, after each growth, and the second try');
  assert.equal(steps.filter(s => s.marker).length, 1, 'StubHub\'s second try brings the loading marker into view');
  assert.deepEqual(steps[steps.length - 1], { type: 'listScanStep', jobId: job.jobId, end: true }, 'nothing grew for 8 s, then 6 s: finish with what is there');
  assert.ok(w.clock.now - started >= 14000 && w.clock.now - started < 30000);
});

test('pacing on viagogo: one 8 s wait; a list the tab says is whole ends the pacing at once', async () => {
  let w = world({ remote: { enrolledPages: (ids, market) => new Set(market === 'viagogo' ? ids : []) }, tabAnswer: msg => (msg.end ? {} : { rows: 5 }) });
  await w.L.tick();
  let job = plain(await w.L.job({}, w.tabOf(7)));
  await w.L.job({ jobId: job.jobId, ready: true }, w.tabOf(7));
  await settle(() => w.sent.some(s => s.end));
  assert.equal(w.sent.filter(s => s.marker).length, 0);
  assert.equal(w.sent.filter(s => s.act).length, 1);
  w = world({ tabAnswer: () => ({ rows: 40, done: true }) });
  await w.L.tick();
  job = plain(await w.L.job({}, w.tabOf(7)));
  await w.L.job({ jobId: job.jobId, ready: true }, w.tabOf(7));
  await settle(() => w.sent.length >= 1);
  for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r));
  assert.equal(w.sent.length, 1, 'done: the tab finishes by itself');
});

test('listScanDone: the tab closes, the event lease goes back, the result is logged, the page waits its interval and the site 60-120 s', async () => {
  const w = world();
  await w.L.tick();
  const job = plain(await w.L.job({}, w.tabOf(7)));
  assert.equal(await w.L.done({ jobId: 'other', ok: true }, w.tabOf(7)), null, 'another job\'s answer is no answer');
  const last = plain(await w.L.done({ jobId: job.jobId, ok: true, stored: true, listings: 42, kept: 42, loaded: 42, filtered: true }, w.tabOf(7)));
  assert.equal(last.result, 'stored');
  assert.equal(last.listings, 42);
  assert.equal(last.filtered, true);
  assert.ok(!w.tabs.has(7), 'the tab is closed');
  assert.deepEqual(w.named('releaseLease').map(c => c[1]), ['shscan:' + SH_ID]);
  assert.equal(await w.job(), null);
  const pace = plain(w.store.session.listScanPace);
  assert.ok(pace.stubhub - w.clock.now >= 60e3 && pace.stubhub - w.clock.now <= 120e3, 'the next scan on StubHub waits 60-120 s (D19)');
  w.clock.add(3 * 60e3);
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 1, 'stored a moment ago: not due again');
  const st = plain(await w.L.status(w.m, 'ev1'));
  assert.equal(st.last.result, 'stored');
  const sh = st.event.markets.find(x => x.market === 'stubhub');
  const vg = st.event.markets.find(x => x.market === 'viagogo');
  assert.equal(sh.state, 'later');
  assert.equal(sh.nextAt, sh.lastAt + 60 * 60e3);
  assert.equal(vg.state, 'first', 'the viagogo page waits for its first scan by hand (D35)');
  /* the popup's lines: every event with a page, its pages together */
  assert.deepEqual(st.events.ev1, { every: 60, own: false, scope: 'picked', pages: 2, state: 'later', nextAt: sh.nextAt },
    'one page enrolled and stored: the event is later, at its next page');
  assert.equal(st.recent.length, 1);
  assert.equal(st.recent[0].result, 'stored');
});

test('status for the popup: an event no page of which was scanned by hand waits for one (D35); off when its interval is; cancelled and linkless events are left out', async () => {
  const w = world({ remote: { enrolledPages: () => new Set() } });
  w.m.events.ev2 = Object.assign(EV({ key: 'ev2', extra: { listScan: { every: 0 } } }));
  w.m.events.ev3 = Object.assign(EV({ key: 'ev3', status: 'cancelled' }));
  w.m.events.ev4 = Object.assign(EV({ key: 'ev4', links: [] }));
  const st = plain(await w.L.status(w.m));
  assert.deepEqual(Object.keys(st.events).sort(), ['ev1', 'ev2']);
  assert.equal(st.events.ev1.state, 'first');
  assert.equal(st.events.ev1.nextAt, null);
  assert.deepEqual(st.events.ev2, { every: 0, own: true, scope: 'all', pages: 2, state: 'off', nextAt: null });
  assert.deepEqual(st.recent, []);
  assert.equal(st.event, undefined, 'no event asked: no event block');
  w.m.meId = '';
  assert.deepEqual(plain(await w.L.status(w.m)).events, {}, 'signed out: nothing asked of the team');
});

test('failures: a tab closed or sent elsewhere, the 25-minute cap, a page that never asks; a bot page stops the site', async () => {
  let w = world();
  await w.L.tick();
  w.tabs.delete(7);
  await w.L.tick();
  assert.equal(w.log().last.result, 'failed');
  assert.equal(w.log().last.why, 'the tab was closed');
  assert.equal(await w.job(), null);

  w = world();
  await w.L.tick();
  Object.assign(w.tabs.get(7), { url: 'https://www.stubhub.ie/my/listings', status: 'complete' });
  await w.L.tick();
  assert.equal(w.log().last.why, 'the tab went to another page');
  assert.ok(w.tabs.has(7), 'a tab someone took over is left open');

  w = world();
  await w.L.tick();
  await w.L.job({}, w.tabOf(7));
  w.clock.add(26 * 60e3);
  await w.L.tick();
  assert.equal(w.log().last.why, 'it took over 25 minutes');
  assert.ok(!w.tabs.has(7));

  w = world();
  await w.L.tick();
  w.clock.add(4 * 60e3);
  await w.L.tick();
  assert.equal(w.log().last.why, "the page didn't load");

  w = world();
  await w.L.tick();
  const job = plain(await w.L.job({}, w.tabOf(7)));
  await w.L.done({ jobId: job.jobId, ok: false, bot: true, why: 'StubHub\'s bot check' }, w.tabOf(7));
  assert.equal(w.named('StubHub.blocked').length, 1);
  assert.equal(w.named('noteVgBlocked').length, 0);
  assert.equal(w.log().last.bot, true);
});

test('T10: a filtered page with no list fails and the next try loads everything, keeping the scope; once one works it filters again', async () => {
  const w = world();
  await w.L.tick();
  const job = plain(await w.L.job({}, w.tabOf(7)));
  assert.equal(job.filtered, true);
  const last = plain(await w.L.done({ jobId: job.jobId, ok: false, noList: true, filtered: true, why: 'the filtered page showed no list' }, w.tabOf(7)));
  assert.equal(last.result, 'failed');
  assert.equal(last.noList, true);
  w.clock.add(61 * 60e3);
  await w.L.tick();
  const opened = w.named('tabs.create');
  assert.equal(opened.length, 2);
  assert.equal(opened[1][1].url, w.SK.layouts.filterUrl('stubhub', SH_ID, []), 'the whole list this time');
  const j2 = plain(await w.job());
  assert.equal(j2.filtered, false);
  assert.equal(j2.problem, 'no-list');
  assert.deepEqual(j2.scope.codes, ['104', 'FLOOR'], 'the scope is kept: the drawer keeps only its rows');
  const st = plain(await w.L.status(w.m, 'ev1'));
  assert.equal(st.job.filtered, false);
  await w.L.done({ jobId: j2.jobId, ok: true, stored: true, listings: 3, kept: 3, loaded: 90, filtered: false }, w.tabOf(j2.tabId));
  w.clock.add(61 * 60e3);
  await w.L.tick();
  const third = w.named('tabs.create')[2];
  assert.ok(third, 'due again an hour later');
  assert.equal(third[1].url, w.SK.layouts.filterUrl('stubhub', SH_ID, ['3322289', '3322500']), 'filtered again');
});

test('a scan stored by hand counts at once: one that restarts the timer pushes the page back; one that enrols a page makes it due (D23, D35)', async () => {
  let w = world();
  await w.L.stored('stubhub', SH_ID, w.clock.now - 60e3, { resets: true });
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 0, 'scanned a minute ago');
  w = world({ remote: { enrolledPages: () => new Set() } });
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 0, 'nobody scanned it by hand yet');
  await w.L.stored('stubhub', SH_ID, w.clock.now, { resets: false, enrolled: true });
  w.clock.add(60e3);
  await w.L.tick();
  assert.equal(w.named('tabs.create').length, 1, 'enrolled by this PC\'s scan, before the team\'s answer has it');
  assert.equal(await w.L.stored('stubhub', SH_ID, w.clock.now, {}), false, 'a scoped scan by hand that neither resets nor enrols changes nothing');
});

test('the drawer may reload once on the sections its page really has (another layout)', async () => {
  const w = world();
  await w.L.tick();
  const job = plain(await w.L.job({}, w.tabOf(7)));
  const r = plain(await w.L.job({ jobId: job.jobId, reload: { url: 'https://www.stubhub.ie/event/' + SH_ID + '/?sid=1', ids: ['1'], filtered: true } }, w.tabOf(7)));
  assert.deepEqual(r, { ok: true });
  assert.deepEqual((await w.job()).scope.ids, ['1']);
  assert.equal(plain(await w.L.job({ jobId: job.jobId, reload: { url: 'x', ids: [] } }, w.tabOf(7))).ok, false, 'once');
});

/* ---------------- layouts (bg/layouts.js) ------------------------------ */

test('a layout is written when new, changed or the event moved; not again when the same (T1); its names join the venue\'s list once (T6)', async () => {
  const w = world();
  const msg = sections => ({ market: 'stubhub', eventId: SH_ID, layout: { layoutId: '1802335', label: 'Endstage', sections } });
  const a = plain(await w.Y.put(w.m, msg(SH_SECTIONS)));
  assert.equal(a.sent, true);
  assert.equal(a.layout.venueId, 'sphere');
  const put = w.named('putLayout')[0];
  assert.deepEqual(put.slice(1, 3), ['stubhub', SH_ID]);
  assert.equal(put[4], 'sphere', 'the event\'s venue goes with it');
  assert.deepEqual(put[3].sections[0], ['3322289', 'Section 104', 'Level 100'], 'sorted, as SK.layouts.toArg gives it');
  const names = w.named('Names.afterStore');
  assert.equal(names.length, 1);
  assert.ok(names[0][4].every(x => !x.sprite && !x.platformId), 'the names alone, no platform ids (T4)');
  assert.deepEqual(names[0][4].map(x => x.label).slice(0, 2), ['Section 104', 'Section 105']);
  assert.equal(plain(await w.Y.put(w.m, msg(SH_SECTIONS))).sent, false, 'the same layout again: nothing sent');
  assert.equal(w.named('putLayout').length, 1);
  await w.Y.put(w.m, msg(SH_SECTIONS.concat([['3322600', 'Section 301', 'Level 300']])));
  assert.equal(w.named('putLayout').length, 2, 'a section more: sent');
  await w.Y.put(w.m, { market: 'stubhub', eventId: SH_ID, layout: { layoutId: '1802399', label: 'Centre', sections: SH_SECTIONS } });
  assert.equal(w.named('putLayout').length, 3, 'the event moved to another layout: sent');
  assert.equal(plain(await w.Y.put(w.m, { market: 'stubhub', eventId: 'x', layout: { sections: SH_SECTIONS } })).layout, null, 'a bad event id: nothing');
});

test('a layout answered "same" adds no names; a database without the tables stops the writes until the worker restarts', async () => {
  let w = world({ remote: { putLayout: () => ({ layout: 'same', event: 'same', venue: 'kept', venue_id: 'sphere' }) } });
  await w.Y.put(w.m, { market: 'stubhub', eventId: SH_ID, layout: { layoutId: '1802335', sections: SH_SECTIONS } });
  assert.equal(w.named('Names.afterStore').length, 0);
  w = world({ remote: { putLayout: () => { throw new Error('Could not find the function public.put_layout (PGRST202)'); } } });
  const a = plain(await w.Y.put(w.m, { market: 'stubhub', eventId: SH_ID, layout: { layoutId: '1802335', sections: SH_SECTIONS } }));
  assert.equal(a.sent, false);
  const b = plain(await w.Y.put(w.m, { market: 'stubhub', eventId: SH_ID, layout: { layoutId: '1802336', sections: SH_SECTIONS } }));
  assert.match(b.why, /schema\.sql/);
  assert.equal(w.named('putLayout').length, 1);
});

test('forEvent: the team\'s layout fetched once, then this PC\'s copy; none known: null', async () => {
  const w = world();
  const a = plain(await w.Y.forEvent('stubhub', SH_ID));
  assert.equal(a.layoutId, '1802335');
  assert.equal(a.sections.length, 5);
  await w.Y.forEvent('stubhub', SH_ID);
  assert.equal(w.named('eventLayout').length, 1);
  assert.equal(w.named('fetchLayout').length, 1);
  assert.equal(await w.Y.forEvent('viagogo', VG_ID), null);
});

/* ---------------- the worker loads them -------------------------------- */

test('the service worker loads the new files and answers the drawer and popup', () => {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  for (const f of ['core/stubhub.js', 'core/layouts.js', 'core/listscan.js', 'bg/layouts.js', 'bg/listscan.js']) assert.ok(src.includes(`'${f}'`), f);
  for (const h of ['listScanJob', 'listScanDone', 'listScanStatus', 'setEventListScan', 'putLayout', 'layoutFor', 'venueLayouts']) {
    assert.match(src, new RegExp(`\\b${h}\\b[:(]`), h);
  }
  assert.match(src, /ListScan\.ALARM\]: ListScan\.tick/);
  assert.match(src, /ensureAlarm\(ListScan\.ALARM/);
});
