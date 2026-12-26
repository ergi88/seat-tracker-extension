/* Browser test: the popup actually opens.
 *
 * popup.html is loaded fresh from disk every time it is clicked, so a name
 * used before it is declared, or a core/*.js left out of its script tags,
 * only shows up when someone opens it. Chrome is the only thing that can say.
 * This loads the real page with a stand-in service worker and checks the
 * listings view renders, filters, searches and switches to events.
 *
 *   node tests/browser/popup.mjs
 *   CHROME=/path/to/chrome node tests/browser/popup.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(os.tmpdir(), 'seat-tracker-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const STORE = 'https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop';

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) : [];
  for (const d of dirs) {
    for (const p of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-linux/chrome']) {
      const f = path.join(base, d, p);
      if (fs.existsSync(f)) return f;
    }
  }
  throw new Error('Chrome for Testing not found — set CHROME=/path/to/chrome');
}

/* A state in the shape buildState() really sends, with one listing of each
 * kind, so every branch of the listings view is drawn at least once. */
const STUB = `(() => {
  window.__opened = [];
  window.__updated = [];
  window.__activeTab = 'https://news.example.com/whatever';
  const area = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  window.__state = () => {
    const sec = (id, code) => ({ id, code, name: 'TRIBUNA ' + code, meta: {}, hint: '', summary: null, url: null });
    const ev = { key: 'ebileta-ks:1215', num: 1, site: 'ebileta-ks', siteLabel: 'eBileta Kosovo', siteId: '1215',
      title: 'Kosova - Austria - October 4, 2026, 6:00 PM - FADIL VOKRRI STADIUM', date: '', archived: false, open: 1, total: 1, teamOpen: 1, teamTotal: 1,
      otherOwners: [], worst: 'OK', cats: {}, currency: 'EUR', autoMin: null, autoEvery: 5, lastScanAt: Date.now() - 60000,
      lastScanBy: 'this PC', scanner: '', health: null, url: '', viagogo: null, hasSite: true, kind: 'other', status: 'scheduled', links: [], sectors: [sec('444', 'J2'), sec('445', 'E106')],
      /* phase 3: a hand-made event it looks like (the worker's lookAlikes), until Keep apart */
      twins: window.__apart ? [] : [{ key: 'ev:e1', num: 2, title: 'Albania vs Serbia', why: 'day', text: 'Is #1 Kosova - Austria (eBileta Kosovo) the same event as #2 Albania vs Serbia? Same venue and day.' }] };
    /* an event made with New event: no ticket site, so no requests (core/events.js) */
    const venue = { id: 'air-albania', name: 'Air Albania Stadium', city: 'Tirana', country: 'AL', tz: 'Europe/Tirane', kind: 'stadium',
      aliases: ['AIR ALBANIA STADIUM'], sections: [{ code: 'N101', name: 'North lower' }], events: 1 };
    const hand = { key: 'ev:e1', num: 2, site: null, siteLabel: 'Football', siteId: null, hasSite: false, kind: 'football', kindLabel: 'Football', scanDevice: window.__pc || '',
      details: { home: 'Albania', away: 'Serbia' }, titleAuto: true, title: 'Albania vs Serbia', date: '25.03.2027 20:45', archived: false,
      open: 0, total: 0, teamOpen: 0, teamTotal: 0, otherOwners: [], worst: null, cats: {}, currency: '', autoMin: null, autoEvery: 0,
      lastScanAt: 0, lastScanBy: '', scanner: '', health: null, url: 'https://fshf.org/bileta', viagogo: null,
      sectors: [{ id: 'N101', code: 'N101', name: 'North lower', meta: {}, hint: '', summary: null, url: null }],
      status: 'scheduled', venueId: 'air-albania', venue, startsOn: '2027-03-25', startsTime: '20:45', tba: false,
      whenText: 'Thu 25 Mar 2027 · 20:45', over: false, links: [{ market: 'viagogo', id: '159000001', url: '', href: 'https://www.viagogo.com/E-159000001' }],
      ticketUrl: 'https://fshf.org/bileta', faceCurrency: 'EUR', notes: '', warnings: ['No StubHub link.'] };
    const req = { id: 'r7', num: 7, eventKey: ev.key, sec: '445', code: 'E106', qty: 6, listing: '13988951528', done: false,
      cats: [], client: '', eval: { status: 'OK', options: 12 }, free: 331, buy: null, teamPrices: [], muffled: false,
      listingTrack: 'auto', sectorName: 'TRIBUNA E106', priceTag: '', line: '', scanNote: '', pendingGone: false,
      listingUrl: 'https://my.viagogo.com/listings/?search=13988951528', sectorUrl: null, profit: null };
    const base = { title: 'Kosova - Austria', when: 'Sun 04 Oct 2026', row: '', vgEventId: '161613551',
      history: [], buy: null, money: null, seenAt: Date.now() - 120000, lastSweepAt: 0, goneAt: 0,
      currency: 'USD', price: 84, tickets: 6, done: false, sectorId: null };
    const listings = [
      Object.assign({}, base, { id: '13988951528', section: 'E106', code: 'E106', status: 'Active', statusKind: 'active',
        track: 'auto', state: 'tracked', options: 12, requestId: 'r7', num: 7, reqStatus: 'OK',
        eventKey: ev.key, eventNum: 1, eventTitle: ev.title, sectorId: '445',
        /* two of its sales, and where their money stands */
        sales: [{ id: '700001', tickets: 2, soldOn: '2026-10-01', stage: 'awaiting_payout' }, { id: '700002', tickets: 1, soldOn: '2026-09-20', stage: 'done' }],
        /* its minimum profit (docs/plans/min-profit.md): the x1.3 default, priced 3% under its floor, part sold */
        minProfit: { typed: null, typedOn: null, perTicket: 2400, source: 'default', missing: null, price: 86.6, currency: 'USD', costL: 8000,
          left: 6, earnedL: 24000, soldTickets: 3, sold: [], reached: false, below: true, pct: 3, locked: false, why: '', ratio: 0.9 } }),
      Object.assign({}, base, { id: '13990000001', section: 'J2', code: 'J2', status: 'Pending', statusKind: 'pending',
        track: 'auto', state: 'linkable', options: null, requestId: null, num: null, reqStatus: null,
        eventKey: ev.key, eventNum: 1, eventTitle: ev.title,
        /* a buyer viagogo is checking, marked by hand */
        reservations: [{ id: 'rz1', listingId: '13990000001', tickets: 2, seats: '3-4', confirmedAt: 0, createdAt: Date.now() - 3600000 }] }),
      Object.assign({}, base, { id: '13977001122', section: 'B12', code: 'B12', status: 'Deactivated', statusKind: 'deactivated',
        track: 'auto', state: 'untracked', options: null, requestId: null, num: null, reqStatus: null,
        eventKey: null, eventNum: null, eventTitle: '', title: 'Shqiperi - Serbia', vgEventId: '161780042',
        when: 'Wed 12 Nov 2026' }),
      Object.assign({}, base, { id: '13961234567', section: 'N201', code: 'N201', status: 'Active', statusKind: 'active',
        track: 'off', state: 'ignored', options: null, requestId: null, num: null, reqStatus: null,
        eventKey: ev.key, eventNum: 1, eventTitle: ev.title }),
      /* a listing the service worker never stamped: an older worker, still running */
      Object.assign({}, base, { id: '13955550000', section: 'W101', code: 'W101', status: 'Sold', statusKind: 'sold',
        eventKey: ev.key, eventNum: 1, eventTitle: ev.title,
        /* sold whole: its minimum stays, locked */
        minProfit: { typed: 3000, typedOn: 'listing', perTicket: 3000, source: 'listing', missing: 'left', price: null, currency: 'USD', costL: 8000,
          left: 0, earnedL: 0, soldTickets: 6, sold: [], reached: false, below: false, pct: 0, locked: true, why: 'sold', ratio: 0.9 } })
    ];
    /* Features per event (core/features.js): your boxes, in the shape viewOf
     * sends; Ana has Watch seats on the ticket-site event */
    const F = SK.features;
    const ticks = window.__ticks || (window.__ticks = { 'ev:e1': { vgStale: true } });
    const nums = window.__nums || (window.__nums = {});
    const featuresOf = (e, mirror, others) => {
      const mine = {};
      const row = ticks[e.key] || {};
      for (const f of F.FEATURES) mine[f.key] = Object.assign({ ticked: !!row[f.key] },
        F.stateOf(f.key, { ev: mirror, team: {}, scanned: true, summaryDaily: true, now: Date.now() }));
      const rows = [{ userId: 'me', eventKey: e.key, features: row }].concat(Object.keys(others || {}).map(k =>
        ({ userId: others[k][0], eventKey: e.key, features: { [k]: true } })));
      return { mine, numbers: Object.assign({ vgSalesMin: 4, vgPricePct: 10 }, nums[e.key] || {}), others: others || {},
        who: F.whoLine(rows, e, uid => uid, 'me'), any: F.FEATURES.some(f => row[f.key]), scanned: true };
    };
    /* scheduled listing scans (docs/plans/listing-scans.md): the hand-made event has a viagogo page */
    const lsSet = Object.assign({ scope: 'all', codes: [], every: null }, window.__lsSetting || {});
    ev.listScan = { scope: 'all', codes: [], every: null };
    ev.listScanEvery = 60;
    hand.listScan = lsSet;
    hand.listScanEvery = lsSet.every === null ? 60 : lsSet.every;
    ev.features = featuresOf(ev, { key: ev.key, site: 'ebileta-ks', status: 'scheduled', links: [], extra: window.__sweepOff ? { sweepMin: 0 } : {} }, { seats: ['Ana'] });
    ev.yours = ev.features.any;
    hand.features = featuresOf(hand, { key: hand.key, site: null, status: 'scheduled', links: hand.links, extra: {} });
    hand.yours = hand.features.any;
    const stale = (ticks['ev:e1'] || {}).vgStale
      ? [{ eventKey: 'ev:e1', num: 2, market: 'viagogo', vgEventId: '159000001', at: 0, by: '', url: 'https://www.viagogo.com/E-159000001',
          text: '[2] Albania vs Serbia · viagogo E-159000001 · never stored' },
        /* docs/plans/stubhub.md phase 5: a StubHub link too */
        { eventKey: 'ev:e1', num: 2, market: 'stubhub', vgEventId: '107524102', at: 0, by: '', url: 'https://www.stubhub.ie/x/event/107524102/',
          text: '[2] Albania vs Serbia · StubHub 107524102 · never stored' }] : [];
    /* a venue with long codes (docs/plans/sector-short-names.md S9): short once Shorten names is applied */
    const arena = { id: 'arena-durres', name: 'Arena Durres', city: 'Durres', country: 'AL', tz: 'Europe/Tirane', kind: 'arena', aliases: [], events: 0,
      sections: window.__shortened ? [{ code: '101', name: '' }, { code: 'GA', name: 'Standing area' }, { code: '102', name: '' }]
        : [{ code: 'Section 101', name: '' }, { code: 'Floor General Admission', name: '' }, { code: 'GA', name: 'Standing area' }] };
    /* Price watch (bg/pricewatch.js status): yours, with this PC picked once window.__pwPc is set */
    const pwOn = !!(ticks['ev:e1'] || {}).priceWatch;
    const pwEvery = (nums['ev:e1'] || {}).priceWatchMin || 15;
    const priceWatch = { settings: { device: window.__pwPc || '', everyMin: 15, gap: 2, maxDrop: 0.1 },
      device: window.__pwPc ? { id: 'pc1', name: 'This PC', online: true, since: Date.now(), version: '' } : null,
      pcs: [{ id: 'pc1', label: 'This PC (this PC)', online: true, thisPc: true }, { id: 'pc9', label: 'Old laptop · offline', online: false, thisPc: false }],
      here: !!window.__pwPc, recent: [],
      events: pwOn ? { 'ev:e1': { ticked: true, every: pwEvery, own: !!(nums['ev:e1'] || {}).priceWatchMin, state: window.__pwPc ? 'running' : 'waiting',
        text: window.__pwPc ? '' : 'waiting: no price watch PC set (Settings → Price watch)',
        line: window.__pwPc ? 'Price watch · 1 listing in N101 · on This PC · next 14:15' : 'Price watch · waiting: no price watch PC set (Settings → Price watch)',
        listings: [], nextAt: null, last: null } } : {},
      jobs: window.__pwJob ? [{ id: 3, user_id: 'me', event_key: 'ev:e1', listing_id: '15305347609', status: 'running', to_price: 74, currency: 'USD' }] : [] };
    return {
      priceWatch,
      stale, sweepLoad: { events: 1, perHour: { 'ebileta-ks': 4 }, text: 'The team sweeps 1 event: about 4 eBileta Kosovo requests an hour.' },
      now: Date.now(),
      auth: { signedIn: true, email: 'you@example.com', userId: 'me', displayName: 'Sam Rivers', problem: '' },
      device: { id: 'pc1', name: 'This PC' }, settings: SK.settings.normalize({}),
      sites: SK.siteList().map(x => ({ id: x.id, label: x.label, can: x.can, pages: x.pages, badges: x.badges, pushSelectors: x.pushSelectors })),
      notifyTypes: SK.settings.NOTIFY_TYPES, meta: {}, pushLog: [], legacy: false,
      /* three requests in the event, minus the ones deleted */
      events: [ev, hand], venues: [venue, arena], requests: [req, Object.assign({}, req, { id: 'r8', num: 8, code: 'J2', sec: '444', listing: '', listingUrl: null }),
        Object.assign({}, req, { id: 'r9', num: 9, listing: '', listingUrl: null })].filter(r => !(window.__deleted || []).includes(r.id)),
      scans: {}, catalog: [], listings, teamPrices: [], scopePrices: [],
      devices: [{ id: 'pc1', name: 'This PC', owner: 'Sam Rivers', lastSeen: Date.now(), online: true, thisPc: true, scan: { viagogo: { on: true, pausedUntil: 0, since: 0 }, stubhub: { on: false, pausedUntil: 0, since: 0, site: false } } },
        { id: 'home', name: 'Home laptop', owner: 'Ana', lastSeen: Date.now() - 60000, online: true, thisPc: false, scan: { viagogo: { on: true, pausedUntil: 0, since: 0 }, stubhub: { on: true, pausedUntil: 0, since: 0, site: true } } }],
      team: [{ userId: 'me', name: 'Sam Rivers', me: true }],
      fx: { day: '2026-09-17', rates: { USD: 83.36 }, fetched: { USD: 83.36 }, manual: [], source: "Iliria'98", ratesAt: Date.parse('2026-09-17T07:30:00Z') },
      /* the last-sales scan: one listed event, one added by hand, one left out */
      lastSaleScan: { every: 30, here: true, holder: '', asking: true, perHour: 3, blockedUntil: 0, pausedUntil: 0, events: 2, withSession: 1,
        last: { at: Date.now() - 5 * 60000, vgEventId: '161613530', title: 'Albania vs Finland - Nations League', result: 'sale', by: 'scan' },
        slowUntil: Date.now() + 20 * 3600000,
        blocks: [{ at: Date.now() - 10 * 3600000, until: Date.now() - 4 * 3600000, endedAt: Date.now() - 4 * 3600000, ended: 'time', by: 'scan', title: 'Kosovo vs Sweden', why: 'asking for the last sale, HTTP 403' }],
        list: [
        { vgEventId: '161613530', title: 'Albania vs Finland - Nations League', when: 'Thu 12 Nov', source: 'yours', on: true, every: 30, ownEvery: null,
          lastAt: Date.now() - 5 * 60000, lastResult: 'sale', lastBy: 'scan', nextAt: Date.now() + 25 * 60000, etaAt: Date.now() + 25 * 60000, skipUntil: 0, session: true, sales: 4 },
        { vgEventId: '161699999', title: 'Serbia vs England', when: 'Sun 22 Nov', source: 'added', on: true, every: 60, ownEvery: 60,
          lastAt: 0, lastResult: '', nextAt: Date.now(), etaAt: Date.now() + 3 * 60000, skipUntil: 0, session: false, sales: 0 },
        { vgEventId: '161600003', title: 'Kosovo vs Sweden', when: 'Tue 17 Nov', source: 'team', on: false, every: 30, ownEvery: null,
          lastAt: 0, lastResult: '', nextAt: 0, skipUntil: 0, session: false, sales: 0 }] },
      snoozeUntil: 0
    };
  };
  window.chrome = {
    runtime: {
      id: 'seat-tracker-test', lastError: null,
      getURL: p => 'https://ext.local/' + p,
      onMessage: { addListener() {} },
      sendMessage(msg, cb) {
        (window.__log = window.__log || []).push(JSON.parse(JSON.stringify(msg)));
        if (msg.type === 'deleteRequests') window.__deleted = (window.__deleted || []).concat(msg.ids);
        window.__sent = (window.__sent || []).concat([JSON.parse(JSON.stringify(msg))]);
        const answers = {
          /* phase 2: a viagogo event something already carries asks first (plan 2.7) */
          createEvent: () => (msg.fields && msg.fields.viagogo.includes('161780042') && !msg.confirmed
            ? { confirm: { total: 2 }, text: 'Moving onto the new event Shqiperi - Serbia: your 1 listing; 1 last sale.' }
            : { event: { key: 'ev:new', num: 3, title: 'Albania vs Kosovo' }, warnings: ['No StubHub link.'], moved: msg.confirmed ? { total: 2 } : null }),
          forgetEvent: () => ({ deleted: false, reason: 'in_use', counts: { requests: 0, lots: 2, listings: 0, sales: 0 }, by: ['Ardit'] }),
          /* phase 3: the question (a site event tracked before, or one loaded from its link), Merge, Back, Keep apart */
          mergePreview: () => (msg.into
            ? { from: msg.from, created: false, into: { key: msg.into, num: 1, title: 'Kosova - Austria', siteLabel: 'eBileta Kosovo' },
                text: 'Make #2 Albania vs Serbia the eBileta Kosovo event Kosova - Austria? Nothing is on it yet. It keeps #2. Then it can have requests and seat scans.' }
            : { from: msg.from, created: true, into: { key: 'ebileta:2200', num: 9, title: 'Shqiperi - Serbi', siteLabel: 'eBileta' },
                text: "Make #2 Albania vs Serbia the eBileta event Shqiperi - Serbi? Everything on it stays with it: 2 lots (the whole team's). It keeps #2. Then it can have requests and seat scans." }),
          mergeEvents: () => ({ merged: true, key: msg.into, num: 2, text: '#2 is now the eBileta event Shqiperi - Serbi: requests and seat scans work on it.' }),
          mergeBack: () => ({ removed: true }),
          /* Shorten names: the preview; Apply on it finds the venue changed (stale, the new preview); Apply again does it */
          venueShorten: () => {
            const pairs = [{ from: 'Section 101', to: '101', merge: false }, { from: 'Floor General Admission', to: 'GA', merge: true }];
            const counts = { events: 1, lots: 2, prices: 1 };
            if (msg.dry !== false) return { dry: true, stale: false, sig: 's1', pairs, counts };
            const now = pairs.concat([{ from: 'Section 102', to: '102', merge: false }]);
            if (msg.sig === 's1') return { dry: false, stale: true, sig: 's2', pairs: now, counts };
            window.__shortened = true;
            return { dry: false, stale: false, sig: 's3', pairs: now, counts };
          },
          keepApart: () => { window.__apart = true; return { changed: true }; },
          /* What's new (docs/plans/whats-new-and-notes.md §5): the list, this copy, the last one shown */
          whatsNew: () => ({ installed: '7.18.0', seen: window.__seen === undefined ? '7.18.0' : window.__seen, list: [
            { product: 'extension', version: '7.18.0', date: '2026-12-15', fixed: [{ kind: 'bug', text: 'Labels overlap', by: 'Aldo' }],
              items: [{ type: 'feature', where: 'extension', by: 'Ergi', text: 'A margin box in the drawer.' }, { type: 'feature', where: 'database', by: 'Ergi', text: 'Notes tables.' }] },
            { product: 'app', version: '1.0.0', date: '2026-12-15', fixed: [], items: [{ type: 'feature', where: 'app', by: 'Ergi', text: 'Notes button.' }] }] }),
          seenWhatsNew: () => { window.__seen = '7.18.0'; return true; },
          /* Features per event: what the worker stores, so the next state shows it */
          saveFeatures: () => {
            if (msg.features) window.__ticks[msg.eventKey] = Object.assign({}, window.__ticks[msg.eventKey], msg.features);
            if (msg.numbers) window.__nums[msg.eventKey] = Object.assign({}, window.__nums[msg.eventKey], msg.numbers);
            return { saved: true };
          },
          sweepDefault: () => { window.__sweepOff = false; return { changed: true }; },
          /* the scheduled listing scans (bg/listscan.js status), and an event's setting */
          setEventListScan: () => {
            window.__lsSetting = Object.assign({ scope: 'all', codes: [], every: null }, window.__lsSetting || {}, msg.change);
            return window.__lsSetting;
          },
          vgUnblock: () => { window.__vgPaused = 0; return true; },
          /* Price watch on an event (docs/plans/price-watch.md): the 9th box and its minutes */
          setPriceWatch: () => {
            const ticks = window.__ticks[msg.eventKey] = window.__ticks[msg.eventKey] || {};
            ticks.priceWatch = !!msg.on;
            (window.__nums[msg.eventKey] = window.__nums[msg.eventKey] || {}).priceWatchMin = msg.every === undefined ? null : msg.every;
            return {};
          },
          /* the scan PC of an event (docs/plans/scan-devices.md) */
          setEventScanDevice: () => {
            window.__pc = msg.deviceId || '';
            window.__pcState = window.__pc ? { deviceId: window.__pc, name: 'Home laptop', mode: 'picked', why: '', since: 0, market: 'viagogo', text: 'on Home laptop' } : null;
            return { device: window.__pc };
          },
          listScanStatus: () => {
            const s = Object.assign({ scope: 'all', codes: [], every: null }, window.__lsSetting || {});
            return { on: true, every: 60, here: { viagogo: true, stubhub: false }, job: null, waiting: null, last: null,
              sites: { viagogo: { here: true, holder: '', blockedUntil: window.__vgPaused || 0, nextAt: Date.now(), due: 2, behindMs: 0, next: { eventKey: 'ev:e1', id: '159000001', title: 'Albania vs Serbia' } } },
              recent: [{ at: Date.now() - 600000, result: 'stored', eventKey: 'ev:e1', market: 'viagogo', id: '159000001', title: 'Albania vs Serbia', listings: 120, kept: null, loaded: null, filtered: false, kind: 'all', problem: '' },
                { at: Date.now() - 900000, result: 'skipped', eventKey: 'ev:e1', market: 'viagogo', id: '159000002', title: 'Albania vs Serbia', why: 'no-listings', kind: 'listed' }],
              events: { 'ev:e1': { every: s.every === null ? 60 : s.every, own: s.every !== null, scope: s.scope, pages: 1, state: window.__lsFirst ? 'first' : 'later', nextAt: Date.now() + 40 * 60000, pc: window.__pcState || null } } };
          }
        };
        setTimeout(() => cb({ ok: true, data: msg.type === 'state' ? window.__state() : msg.type === 'deleteDevices' ? { removed: msg.ids.length } : answers[msg.type] ? answers[msg.type]() : null }), 10);
      }
    },
    tabs: {
      /* tab.url is only readable where the extension holds a host permission,
         so a tab we cannot see comes back without one */
      query: () => Promise.resolve([{ id: 7, url: window.__activeTab || undefined }]),
      create: o => { window.__opened.push(o.url); return Promise.resolve({}); },
      update: (id, o) => { window.__updated.push(o.url); return Promise.resolve({}); }
    },
    storage: { local: area, session: area, onChanged: { addListener() {} } }
  };
})();`;

let failures = 0;
function expect(cond, label, extra) {
  console.log(cond ? '  ✓' : '  ✗', label, cond || extra === undefined ? '' : JSON.stringify(extra).slice(0, 500));
  if (!cond) failures++;
}
async function until(fn, ms) {
  const end = Date.now() + (ms || 6000);
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* not yet */ }
    await sleep(80);
  }
  return null;
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-popup-'));
  const proc = spawn(findChrome(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--window-size=460,900', '--lang=en-US'], { stdio: ['ignore', 'ignore', 'pipe'] });
  proc.stderr.resume();
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) {
    try { port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]) || 0; } catch (e) { await sleep(250); }
  }
  let version = null;
  for (let i = 0; i < 40 && port && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (e) { await sleep(250); }
  }
  if (!version) throw new Error('Chrome did not start');
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map(), handlers = [];
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
    } else if (msg.method) handlers.forEach(h => h(msg));
  };
  const cmd = (method, params, sessionId) => new Promise((resolve, reject) => {
    const i = ++id;
    pending.set(i, { resolve, reject });
    ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId }));
  });
  return { cmd, on: h => handlers.push(h), close() { try { ws.close(); } catch (e) { /* gone */ } proc.kill(); } };
}

async function openTab(b) {
  const { targetId } = await b.cmd('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.cmd('Target.attachToTarget', { targetId, flatten: true });
  const tab = { errors: [] };
  b.on(msg => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      tab.errors.push((d.exception && d.exception.description) || d.text);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      tab.errors.push(msg.params.args.map(a => a.description || a.value).join(' '));
      return;
    }
    if (msg.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = msg.params;
    const f = path.join(EXT, decodeURIComponent(new URL(request.url).pathname));
    let body = null, type = 'text/plain';
    if (f.startsWith(EXT) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      body = fs.readFileSync(f);
      type = f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html; charset=utf-8'
        : f.endsWith('.png') ? 'image/png' : 'text/javascript';
    }
    if (body === null) { b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }, sessionId).catch(() => {}); return; }
    b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body: Buffer.from(body).toString('base64') }, sessionId).catch(() => {});
  });
  await b.cmd('Page.enable', {}, sessionId);
  await b.cmd('Runtime.enable', {}, sessionId);
  await b.cmd('Emulation.setDeviceMetricsOverride', { width: 460, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await b.cmd('Page.addScriptToEvaluateOnNewDocument', { source: STUB }, sessionId);
  await b.cmd('Fetch.enable', { patterns: [{ urlPattern: 'https://ext.local/*' }] }, sessionId);
  tab.eval = async expression => {
    const r = await b.cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  tab.go = async url => {
    await b.cmd('Page.navigate', { url }, sessionId);
    await until(() => tab.eval('document.readyState === "complete"'), 8000);
  };
  tab.shot = async name => {
    const r = await b.cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, sessionId);
    const f = path.join(SHOTS, name);
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    return f;
  };
  return tab;
}

const READ = `window.__t = {
  cards: () => [...document.querySelectorAll('#listings .reqs .req')].map(n => n.innerText.replace(/\\s+/g, ' ').trim()),
  groups: () => [...document.querySelectorAll('#listings .group-title')].map(n => n.textContent),
  chips: () => [...document.querySelectorAll('#listings .filter-chips button')].map(n => n.textContent),
  empty: () => { const n = document.querySelector('#listings .empty'); return n ? n.textContent : ''; },
  press: (sel, text) => {
    const b = [...document.querySelectorAll(sel)].find(x => x.textContent.trim().startsWith(text));
    if (!b) return false;
    b.click();
    return true;
  }
}; true`;

(async () => {
  const t0 = Date.now();
  const b = await launch();
  try {
    const t = await openTab(b);

    console.log('\n== the popup opens');
    await t.go('https://ext.local/popup/popup.html');
    await until(() => t.eval('!!document.querySelector("#listings .reqs .req")'), 8000);
    await t.eval(READ);

    expect(t.errors.length === 0, 'nothing throws while it loads', t.errors);
    expect(await t.eval('!document.getElementById("main").hidden'), 'and it opens signed in, on the listings view');

    const stripes = await t.eval('[...document.querySelectorAll("#listings .req")].map(n => [...n.classList].find(c => c.startsWith("lst-")))');
    /* group order, and inside a group the one with a scan behind it first:
     * the tracked E106 has 12 options, the other two have none to sort on */
    expect(stripes.join(',') === 'lst-active,lst-sold,lst-pending,lst-deactivated,lst-active',
      'every card is striped by what viagogo calls the listing', stripes);
    const words = await t.eval('[...document.querySelectorAll("#listings .req .pill")].map(n => n.textContent)');
    expect(['Active', 'Pending', 'Sold', 'Deactivated'].every(w => words.includes(w)),
      'and says the word next to it', words);

    const cards = await t.eval('window.__t.cards()');
    expect(cards.length === 5, 'every listing is drawn, none dropped', { drawn: cards.length, cards });
    expect(await t.eval('window.__t.empty()') === '', 'so the empty message stays away', await t.eval('window.__t.empty()'));

    const groups = await t.eval('window.__t.groups()');
    expect(groups.includes('Kosova - Austria') && groups.includes('Shqiperi - Serbia'),
      'one group per viagogo event, named as viagogo names it', groups);
    expect(groups.includes('Ignored'), 'with the ignored ones out of the way at the end', groups);
    const subs = await t.eval('[...document.querySelectorAll("#listings .group-sub")].map(n => n.textContent)');
    expect(subs.some(x => x.includes('tracked as [1]')), 'and a group says when its event is tracked', subs);
    const sums = await t.eval('[...document.querySelectorAll("#listings .group-sum")].map(n => n.innerText.replace(/\\s+/g, " "))');
    expect(sums.length === groups.length && sums[0].includes('tickets'), 'every group totals its tickets', sums);

    console.log('\n== the status filter');
    const chips = await t.eval('window.__t.chips()');
    expect(chips[0] === 'All 5', 'the chips count what is there', chips);
    expect(chips.join(' ').includes('Active 2') && chips.join(' ').includes('Pending 1')
      && chips.join(' ').includes('Deactivated 1') && chips.join(' ').includes('Sold 1'),
    'Active, Pending, Deactivated and Sold, as viagogo names them', chips);

    await t.eval('window.__t.press("#listings .filter-chips button", "Pending")');
    await sleep(120);
    expect((await t.eval('window.__t.cards()')).length === 1, 'picking one narrows the list');
    await t.eval('window.__t.press("#listings .filter-chips button", "All")');
    await sleep(120);
    expect((await t.eval('window.__t.cards()')).length === 5, 'and All brings them back');

    console.log('\n== search and the empty states');
    await t.eval('(() => { const s = document.getElementById("search"); s.value = "J2"; s.dispatchEvent(new Event("input")); })()');
    await sleep(150);
    expect((await t.eval('window.__t.cards()')).length === 1, 'the search box narrows by sector');
    await t.eval('(() => { const s = document.getElementById("search"); s.value = "zzzz"; s.dispatchEvent(new Event("input")); })()');
    await sleep(150);
    expect((await t.eval('window.__t.empty()')).includes('nothing matches "zzzz"'),
      'and says which of the two reasons it found nothing', await t.eval('window.__t.empty()'));
    await t.eval('(() => { const s = document.getElementById("search"); s.value = ""; s.dispatchEvent(new Event("input")); })()');
    await sleep(150);

    console.log('\n== the buttons');
    expect(await t.eval('window.__t.press("#listings .list-head button", "Scan listings")'), 'Scan listings is there and clickable');
    await sleep(150);
    const opened = await t.eval('window.__opened');
    expect(opened.length === 1 && opened[0].endsWith('#sk-scan'), 'and it opens the listings page asking for a scan', opened);
    expect(t.errors.length === 0, 'still nothing thrown', t.errors);

    console.log('\n== reservations');
    const res = await t.eval(`[...document.querySelectorAll('#listings .resitem')].map(x => x.textContent)`);
    expect(res.length === 1 && /Reserved/.test(res[0]) && /2 tickets · seats 3-4/.test(res[0]) && /Confirm/.test(res[0]) && /Cancel/.test(res[0]),
      'a reservation shows on its listing, with Confirm and Cancel', res);
    const marks = await t.eval(`[...document.querySelectorAll('#listings .resline > button')].filter(b => b.textContent === 'Reserved…').length`);
    expect(marks === 3, 'Reserved… is offered on the active and pending listings only', marks);
    await t.eval(`[...document.querySelectorAll('#listings .resitem button')].find(b => b.textContent === 'Confirm').click()`);
    const conf = await until(() => t.eval(`(window.__sent || []).find(m => m.type === 'confirmReservation')`), 2000);
    expect(conf && conf.id === 'rz1', 'Confirm asks the service worker to confirm that reservation', conf);

    console.log('\n== minimum profit');
    const badges = await t.eval(`[...document.querySelectorAll('#listings .pill.below-min')].map(x => x.textContent)`);
    expect(badges.length === 1 && badges[0] === 'Below minimum −3%', 'a listing priced under its floor wears Below minimum, the others nothing', badges);
    const mins = await t.eval(`[...document.querySelectorAll('#listings .minline')].map(x => ({ ph: x.querySelector('input').placeholder, value: x.querySelector('input').value, off: x.querySelector('input').disabled, note: (x.querySelector('.note') || {}).textContent || '' }))`);
    const dflt = mins.find(x => /x1\.3 default: 2,400 L/.test(x.ph));
    expect(!!dflt && dflt.value === '' && !dflt.off && /Lowest price \$86\.60 · 6 left, 24,000 L already in/.test(dflt.note),
      'empty, the field shows the x1.3 default greyed, with the floor and the sold part', mins);
    const locked = mins.find(x => x.value === '3000');
    expect(!!locked && locked.off && /whole listing is sold/.test(locked.note), 'a listing sold whole keeps its minimum, locked', mins);
    await t.eval(`(() => { const i = [...document.querySelectorAll('#listings .minline input')].find(x => !x.disabled); i.value = '2600'; i.dispatchEvent(new Event('change')); return true; })()`);
    const setMin = await until(() => t.eval(`(window.__sent || []).find(m => m.type === 'setMinProfit')`), 2000);
    expect(setMin && setMin.kind === 'listing' && setMin.id === '13988951528' && setMin.lek === 2600, 'typing a minimum saves it on that listing', setMin);

    console.log('\n== sale stages');
    const stages = await t.eval(`[...document.querySelectorAll('#listings .stageline')].map(x => [...x.querySelectorAll('.stageitem')].map(i => [i.querySelector('.pill').textContent, i.querySelector('.stagen').textContent, i.querySelector('.pill').className]))`);
    expect(stages.length === 1 && JSON.stringify(stages[0].map(x => x.slice(0, 2))) === JSON.stringify([['Awaiting payout', '2 tickets'], ['Done', '1 ticket']])
      && /stg-low/.test(stages[0][0][2]) && /stg-ok/.test(stages[0][1][2]),
      'a listing with sales shows how many of its tickets are at each stage, in its colour; one with none shows nothing', stages);

    console.log('  screenshot:', await t.shot('popup-listings.png'));

    console.log('\n== opening a listing while already on the listings page');
    await t.eval('window.__opened = []; window.__updated = [];');
    expect(await t.eval('window.__t.press("#listings .row-acts button", "Open")'), 'a listing has an Open button');
    await sleep(200);
    expect((await t.eval('window.__opened')).length === 1 && (await t.eval('window.__updated')).length === 0,
      'from an unrelated page it opens a tab, as before',
      { opened: await t.eval('window.__opened'), updated: await t.eval('window.__updated') });

    await t.eval('window.__activeTab = "https://my.viagogo.com/listings/?activeTab=ACTIVE"; window.__opened = []; window.__updated = [];');
    await t.eval('window.__t.press("#listings .row-acts button", "Open")');
    await sleep(200);
    const updated = await t.eval('window.__updated');
    expect((await t.eval('window.__opened')).length === 0 && updated.length === 1,
      'but with the listings page already open it changes that page instead of stacking a tab',
      { opened: await t.eval('window.__opened'), updated });
    expect(updated[0] && updated[0].includes('search=13988951528'),
      'and it goes to that one listing', updated);

    await t.eval('window.__activeTab = "https://my.viagogo.com/sales/"; window.__opened = []; window.__updated = [];');
    await t.eval('window.__t.press("#listings .row-acts button", "Open")');
    await sleep(200);
    expect((await t.eval('window.__opened')).length === 1,
      'a different viagogo page is still a different page, so that opens a tab',
      { opened: await t.eval('window.__opened'), updated: await t.eval('window.__updated') });

    console.log('\n== switching to events');
    await t.eval('window.__t.press("#viewswitch button", "Events")');
    await sleep(200);
    expect(await t.eval('document.getElementById("listings").hidden'), 'the listings view goes away');
    expect(await t.eval('!document.getElementById("events").hidden && !!document.querySelector("#events .req")'),
      'and the old events view still works');
    expect(t.errors.length === 0, 'with nothing thrown either way', t.errors);
    const card = await t.eval(`(() => { const e = document.querySelector('#events .event'); return { title: e.querySelector('.event-title').textContent, tile: e.querySelector('.date-tile').innerText.replace(/\\s+/g, ' ').trim(), when: e.querySelector('.event-when').innerText.replace(/\\s+/g, ' ').trim() }; })()`);
    expect(card.title === '[1] Kosova - Austria' && /Oct 4 Sun/i.test(card.tile) && /18:00/.test(card.when) && /Fadil Vokrri Stadium/.test(card.when),
      'the event card shows the name, a date tile, the time and the venue apart', card);
    console.log('  screenshot:', await t.shot('popup-events.png'));

    console.log('\n== deleting several requests at once');
    const bar0 = await t.eval(`(() => { const b = document.querySelector('#events .bulk-bar'); return b && b.innerText.trim(); })()`);
    const picks = await t.eval(`document.querySelectorAll('#events .req input.pick').length`);
    expect(bar0 === 'Select all 3' && picks === 3, 'the event has a Select all, and each of its 3 requests a checkbox', { bar0, picks });
    await t.eval(`(() => { document.querySelectorAll('#events .req input.pick')[0].click(); return true; })()`);
    const one = await t.eval(`(() => { const b = document.querySelector('#events .bulk-bar'); const all = b.querySelector('input'); return { text: b.innerText.replace(/\\s+/g, ' ').trim(), some: all.indeterminate }; })()`);
    expect(/^1 of 3 selected Clear Delete 1$/.test(one.text) && one.some, 'ticking one says 1 of 3, half-ticks Select all, and offers Delete 1', one);
    await t.eval(`(() => { document.querySelector('#events .bulk-bar input').click(); return true; })()`);
    const all = await t.eval(`(() => ({ text: document.querySelector('#events .bulk-bar').innerText.replace(/\\s+/g, ' ').trim(), ticked: [...document.querySelectorAll('#events .req input.pick')].every(x => x.checked) }))()`);
    expect(/^3 of 3 selected Clear Delete 3$/.test(all.text) && all.ticked, 'Select all ticks every request of the event', all);
    await t.eval(`(() => { window.__asked = ''; window.confirm = m => { window.__asked = m; return false; }; [...document.querySelectorAll('#events .bulk-bar button')].find(b => /^Delete/.test(b.textContent)).click(); return true; })()`);
    const asked = await t.eval('window.__asked');
    expect(/Delete 3 requests\?/.test(asked) && /#7, #8, #9/.test(asked) && !(await t.eval(`(window.__log || []).some(m => m.type === 'deleteRequests')`)),
      'it asks first, naming them, and saying no deletes nothing', asked);
    await t.eval(`(() => { window.confirm = () => true; [...document.querySelectorAll('#events .bulk-bar button')].find(b => /^Delete/.test(b.textContent)).click(); return true; })()`);
    const sentDel = await until(() => t.eval(`(() => { const m = (window.__log || []).find(x => x.type === 'deleteRequests'); return m ? m.ids.join(',') : null; })()`), 3000);
    expect(sentDel === 'r7,r8,r9' || (sentDel && sentDel.split(',').sort().join(',') === 'r7,r8,r9'), 'yes deletes all 3 in one message', sentDel);

    console.log('\n== events with no ticket site (core/events.js)');
    const handCard = await t.eval(`(() => { const e = document.querySelector('#events .event.hand'); return e ? { text: e.innerText.replace(/\\s+/g, ' ').trim(), scan: [...e.querySelectorAll('button')].some(b => b.textContent === '↻'), missing: [...e.querySelectorAll('.chip.missing')].map(x => x.textContent) } : null; })()`);
    expect(!!handCard && /\[2\] Albania vs Serbia/.test(handCard.text) && /Football/.test(handCard.text) && /20:45/.test(handCard.text) && /Air Albania Stadium · Tirana/.test(handCard.text),
      'a hand-made event has its own card: type, local time, venue', handCard);
    expect(!!handCard && !handCard.scan && handCard.missing.join() === 'no StubHub link', 'no scan button, and the missing StubHub link in the warning colour', handCard);
    const reqEvents = await t.eval(`[...document.querySelectorAll('#addForm select option')].map(o => o.value)`);
    expect(reqEvents.includes('ebileta-ks:1215') && !reqEvents.includes('ev:e1'), 'Add → Request lists only events with a ticket site', reqEvents);
    await t.eval(`(() => { const e = document.querySelector('#events .event:not(.hand)'); [...e.querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    expect(await t.eval(`[...document.querySelectorAll('#events .event:not(.hand) .event-menu button')].some(b => b.textContent === 'Edit event info')`), 'a ticket-site event\'s menu has Edit event info');
    await t.eval(`(() => { const e = document.querySelector('#events .event.hand'); [...e.querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    const handMenu = await t.eval(`[...document.querySelectorAll('#events .event.hand .event-menu button')].map(b => b.textContent)`);
    expect(handMenu.join('|') === 'Features…|Edit event|Add ticket-site link|Open ticket link ↗|Archive|Delete event', 'its menu: Features…, Edit event, Add ticket-site link, Open ticket link, Archive, Delete event', handMenu);
    await t.eval(`(() => { window.confirm = () => true; [...document.querySelectorAll('#events .event.hand .event-menu button')].find(b => b.textContent === 'Delete event').click(); return true; })()`);
    const refused = await until(() => t.eval(`(() => { const w = document.querySelector('#events .event.hand .event-extras .event-health'); return w ? w.innerText.replace(/\\s+/g, ' ') : null; })()`), 3000);
    expect(!!refused && /^Can't delete: 2 lots are on it \(Ardit\)\./.test(refused) && /Archive/.test(refused), 'Delete on an event in use says what is there and offers Archive', refused);

    console.log('\n== scheduled listing scans (docs/plans/listing-scans.md)');
    const handLs = () => t.eval(`(() => { const s = document.querySelector('#events .event.hand .event-sub .ls'); return s ? { text: s.textContent, own: s.classList.contains('own') } : null; })()`);
    const ls0 = await until(async () => { const x = await handLs(); return x && x.text === 'listings every hour · everything' ? x : null; }, 4000);
    expect(!!ls0 && !ls0.own && !(await t.eval(`!!document.querySelector('#events .event:not(.hand) .event-sub .ls')`)),
      'an event with a viagogo page says how often its listings are scanned and what; one without (the eBileta event) says nothing', ls0 || await handLs());
    if (!(await t.eval(`!!document.querySelector('#events .event.hand .event-menu')`))) {
      await t.eval(`(() => { [...document.querySelector('#events .event.hand').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
      await sleep(120);
    }
    const lsSels = await t.eval(`[...document.querySelectorAll('#events .event.hand .event-menu select')].map(s => ({ value: s.value, options: [...s.options].map(o => o.textContent) }))`);
    expect(lsSels.length === 4 && lsSels[0].options.join('|') === 'Listing scans: team default (every hour)|Listing scans: off|Listing scans: every hour|Listing scans: every 2 h|Listing scans: every 3 h|Listing scans: every 6 h|Listing scans: every 12 h|Listing scans: every 24 h'
      && lsSels[1].options.join('|') === 'Scan scope: Everything|Scan scope: Sectors with listings|Scan scope: Tribunes with listings|Scan scope: Pick sectors…' && lsSels[0].value === '' && lsSels[1].value === 'all',
      'its ⋯ menu: how often (the team\'s by default) and what (D16), the scan PC and Price watch', lsSels);
    const lsSel = (i, v) => t.eval(`(() => { const s = document.querySelectorAll('#events .event.hand .event-menu select')[${i}]; s.value = '${v}'; s.dispatchEvent(new Event('change')); return true; })()`);
    await lsSel(0, '120');
    const setEvery = await until(() => t.eval(`(window.__log || []).filter(x => x.type === 'setEventListScan')[0] || null`), 3000);
    const ls2 = await until(async () => { const x = await handLs(); return x && x.text === 'listings every 2 h · everything' ? x : null; }, 4000);
    expect(!!setEvery && setEvery.key === 'ev:e1' && setEvery.change.every === 120 && !!ls2 && ls2.own && /Listing scans of this event: Everything, every 2 h\./.test(await t.eval(`document.getElementById('statusbar').textContent`)),
      'a new interval is saved on the event (the team\'s), said, and the line follows', { setEvery, ls2, bar: await t.eval(`document.getElementById('statusbar').textContent`) });
    await t.eval(`window.__lsFirst = true; true`);
    if (!(await t.eval(`!!document.querySelector('#events .event.hand .event-menu')`))) {
      await t.eval(`(() => { [...document.querySelector('#events .event.hand').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
      await sleep(120);
    }
    await lsSel(1, 'picked');
    const pickBox = () => t.eval(`(() => { const p = document.querySelector('#events .event.hand .ls-pick'); return p ? { labels: [...p.querySelectorAll('.sector-checklist label')].map(l => (l.querySelector('input').checked ? '+' : '-') + l.textContent), count: p.querySelector('.row .note').textContent } : null; })()`);
    const pb = await until(pickBox, 3000);
    expect(!!pb && pb.labels.join() === '-N101North lower' && pb.count === 'none picked' && !(await t.eval(`(window.__log || []).filter(x => x.type === 'setEventListScan').length > 1`)),
      'Pick sectors… opens the checklist under the event (the venue\'s sections; nothing saved yet)', pb);
    await t.eval(`(() => { [...document.querySelectorAll('#events .event.hand .ls-pick button')].find(b => b.textContent === 'Save').click(); return true; })()`);
    expect(!!(await until(async () => /Pick at least one sector/.test(await t.eval(`document.getElementById('statusbar').textContent`)), 3000)), 'Save with none picked says to pick one');
    await t.eval(`(() => { document.querySelector('#events .event.hand .ls-pick .sector-checklist input').click(); [...document.querySelectorAll('#events .event.hand .ls-pick button')].find(b => b.textContent === 'Save').click(); return true; })()`);
    const setPick = await until(() => t.eval(`(window.__log || []).filter(x => x.type === 'setEventListScan')[1] || null`), 3000);
    const ls3 = await until(async () => { const x = await handLs(); return x && /scan once by hand/.test(x.text) ? x : null; }, 4000);
    expect(!!setPick && setPick.change.scope === 'picked' && setPick.change.codes.join() === 'N101' && !(await t.eval(`!!document.querySelector('#events .event.hand .ls-pick')`)),
      'ticking N101 and Save stores the picked sectors on the event, and the box closes', setPick);
    expect(!!ls3 && ls3.text === 'listings: scan once by hand to start', 'no page of the event scanned by hand yet: its line says to scan it once (D35)', ls3 || await handLs());
    await t.eval(`window.__lsFirst = false; window.__vgPaused = Date.now() + 3 * 3600e3; true`);
    await t.eval(`(() => { [...document.querySelector('#events .event.hand').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    const menuNow = await t.eval(`[...document.querySelectorAll('#events .event.hand .event-menu select')].map(s => s.options[s.selectedIndex].textContent).concat([...document.querySelectorAll('#events .event.hand .event-menu button')].filter(b => b.textContent === 'Sectors…').map(b => b.textContent))`);
    expect(menuNow.join('|') === "Listing scans: every 2 h|Scan scope: Picked sectors (1)|Scan PC: the team's PCs (none picked)|Price watch: off|Sectors…", 'the menu shows its own interval and picked sectors, with Sectors… to change them', menuNow);
    await lsSel(0, '');
    const ls4 = await until(async () => { const x = await handLs(); return x && x.text === 'listings every hour · picked sectors (1)' ? x : null; }, 4000);
    expect(!!ls4 && ls4.own, 'back to the team\'s interval; its own scope still marks it', ls4 || await handLs());

    /* the scan PC (docs/plans/scan-devices.md P5, P6, P11, P22) */
    if (!(await t.eval(`!!document.querySelector('#events .event.hand .event-menu')`))) {
      await t.eval(`(() => { [...document.querySelector('#events .event.hand').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
      await sleep(120);
    }
    const pcSel = await t.eval(`(() => { const s = document.querySelectorAll('#events .event.hand .event-menu select')[2]; return s ? { value: s.value, options: [...s.options].map(o => o.textContent), title: s.title } : null; })()`);
    expect(!!pcSel && pcSel.value === '' && pcSel.options.join('|') === "Scan PC: the team's PCs (none picked)|Scan PC: Home laptop · Ana · online|Scan PC: This PC · Sam Rivers · online · StubHub off (this PC)"
      && /Take part in scheduled listing scans/.test(pcSel.title),
      'the ⋯ menu offers the team\'s PCs by name, with who uses them and what they can do (none picked yet)', pcSel);
    await lsSel(2, 'home');
    const setPc = await until(() => t.eval(`(window.__log || []).filter(x => x.type === 'setEventScanDevice')[0] || null`), 3000);
    const ls5 = await until(async () => { const x = await handLs(); return x && /on Home laptop$/.test(x.text) ? x : null; }, 4000);
    expect(!!setPc && setPc.key === 'ev:e1' && setPc.deviceId === 'home' && /now run on Home laptop\./.test(await t.eval(`document.getElementById('statusbar').textContent`)),
      'picking Home laptop saves it on the event and says so', { setPc, bar: await t.eval(`document.getElementById('statusbar').textContent`) });
    expect(!!ls5 && ls5.text === 'listings every hour · picked sectors (1) · on Home laptop' && ls5.own, 'the event line says which PC scans it', ls5 || await handLs());

    /* the Listing scans box: who scans, what is due, what happened; a robot check's pause */
    const lsLines = await until(() => t.eval(`(() => { const l = [...document.querySelectorAll('#listScan .ls-card:not(.bad) .ls-line')].map(x => x.textContent.trim()); return l.length ? l : null; })()`), 3000);
    expect(!!lsLines && /^Scans: each event every hour unless it has its own, one at a time per site, in a background tab of the last window \(a minimized window when none is open\)\. Only pages someone scanned once by hand\. An event with a picked PC is scanned by that PC while it can\.$/.test(lsLines[0])
      && /^viagogo: paused until .+ \(its robot check\) · 2 pages due · next: Albania vs Serbia$/.test(lsLines[1]) && lsLines[2] === 'Picked PCs: Home laptop (1 event)' && lsLines.length === 3,
      'the box says how often, one PC per site in a background tab, and that this PC\'s viagogo scans are paused', lsLines);
    expect(await t.eval(`document.getElementById('listScanSum').textContent`) === 'paused', 'its heading says paused');
    const recent = await t.eval(`[...document.querySelectorAll('#listScan .set-log .detail')].map(x => x.textContent)`);
    expect(recent.length === 2 && /^\d\d?:\d\d(?: [AP]M)? · Albania vs Serbia \(viagogo\) — stored 120 listings$/.test(recent[0]) && /— skipped: the team has no live listing on it$/.test(recent[1]),
      'this PC\'s last scans, in words', recent);
    /* the picked PC goes offline: the next refresh shows the takeover */
    await t.eval(`window.__pcState = { deviceId: 'home', name: 'Home laptop', mode: 'takeover', why: 'offline', since: Date.now() - 20 * 60000, market: 'viagogo', text: 'Home laptop offline since 14:02 · team PCs scanning' }; true`);
    await t.eval(`(() => { [...document.querySelectorAll('#listScan .ls-card.bad button')].find(b => b.textContent === 'Start again now').click(); return true; })()`);
    expect(!!(await until(() => t.eval(`(window.__log || []).some(x => x.type === 'vgUnblock')`), 3000)), 'Start again now lifts the pause');
    const lsDue = await until(() => t.eval(`(() => { const l = [...document.querySelectorAll('#listScan .ls-card .ls-line')].map(x => x.textContent.trim()); return /this PC scans them/.test(l[1] || '') ? l[1] : null; })()`), 4000);
    expect(lsDue === 'viagogo: this PC scans them · 2 pages due · next: Albania vs Serbia', 'then this PC scans them: what is due and what comes next', lsDue);
    const takenOver = await until(() => t.eval(`(() => { const l = [...document.querySelectorAll('#listScan .ls-card .ls-line.warn')].map(x => x.textContent.trim()); return l.length ? l : null; })()`), 3000);
    const ls6 = await handLs();
    const ls6warn = await t.eval(`!!document.querySelector('#events .event.hand .event-sub .ls.warn')`);
    expect(!!takenOver && takenOver.join() === '#2 Albania vs Serbia: Home laptop offline since 14:02 · team PCs scanning'
      && !!ls6 && ls6.text === 'listings every hour · picked sectors (1) · Home laptop offline since 14:02 · team PCs scanning' && ls6warn,
      'the picked PC offline: the Listing scans box and the event line say the team\'s PCs scan it, as a warning', { takenOver, ls6, ls6warn });
    const takePart = await t.eval(`[...document.querySelectorAll('#settings label.check span')].map(s => s.textContent).filter(x => /listing scans/.test(x))`);
    const teamSel = await t.eval(`(() => { const l = [...document.querySelectorAll('#settings label')].find(x => /^Listing scans/.test(x.textContent)); const s = l && l.querySelector('select'); return s ? { value: s.value, options: [...s.options].map(o => o.textContent) } : null; })()`);
    expect(takePart.join('|') === 'Take part in scheduled viagogo listing scans (opens a background tab)' && !!teamSel && teamSel.value === '60'
      && teamSel.options.join('|') === 'Off|Every hour|Every 2 h|Every 3 h|Every 6 h|Every 12 h|Every 24 h',
      'Settings: this PC takes part (On-site panels), and the team\'s interval (Scanning)', { takePart, teamSel });
    await t.eval(`(() => { const s = [...document.querySelectorAll('#settings label')].find(x => /^Listing scans/.test(x.textContent)).querySelector('select'); s.value = '180'; s.dispatchEvent(new Event('change')); return true; })()`);
    const teamSaved = await until(() => t.eval(`(window.__log || []).find(x => x.type === 'saveSettings' && x.changes && x.changes.listScanMin !== undefined) || null`), 3000);
    expect(!!teamSaved && teamSaved.changes.listScanMin === 180, 'a new team interval is saved', teamSaved);
    if (await t.eval(`!!document.querySelector('#events .event.hand .event-menu')`)) await t.eval(`(() => { [...document.querySelector('#events .event.hand').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    expect(t.errors.length === 0, 'nothing thrown', t.errors);

    console.log('\n== Features per event (core/features.js)');
    const staleCard = await t.eval(`(() => { const c = document.querySelector('#events .stale-card'); return c ? { text: c.innerText.replace(/\\s+/g, ' '), first: c === document.querySelector('#events').querySelector('.stale-card, .event'), buttons: [...c.querySelectorAll('button')].map(b => b.textContent) } : null; })()`);
    expect(!!staleCard && /Not scanned lately/i.test(staleCard.text) && /\[2\] Albania vs Serbia · viagogo E-159000001 · never stored/.test(staleCard.text)
      && staleCard.buttons.includes('Open on viagogo ↗') && staleCard.first, 'Not scanned lately sits on top of Events, one row per ticked viagogo event', staleCard);
    expect(!!staleCard && /StubHub 107524102 · never stored/.test(staleCard.text) && staleCard.buttons.filter(b => /^Open on/.test(b)).join('|') === 'Open on viagogo ↗|Open on StubHub ↗',
      'phase 5: a StubHub row too, with Open on StubHub', staleCard && staleCard.buttons);
    await t.eval(`[...document.querySelectorAll('#events .stale-card button')].find(b => b.textContent === 'Open on viagogo ↗').click()`);
    const openedVg = await until(() => t.eval(`window.__opened.concat(window.__updated).includes('https://www.viagogo.com/E-159000001')`), 2000);
    expect(!!openedVg, 'Open on viagogo opens the event page, where the drawer scans it');
    const handLine = await t.eval(`(() => { const x = document.querySelector('#events .event.hand .event-features'); return x ? x.textContent : null; })()`);
    expect(handLine === 'Features: Scan reminder', 'a hand-made event shows your ticked features', handLine);

    await t.eval(`(() => { const e = document.querySelector('#events .event:not(.hand)'); [...e.querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    const siteMenu = await t.eval(`[...document.querySelectorAll('#events .event:not(.hand) .event-menu button')].map(b => b.textContent)`);
    expect(siteMenu[0] === 'Features…', 'Features… is first in a ticket-site event\'s menu too', siteMenu);
    await t.eval(`[...document.querySelectorAll('#events .event:not(.hand) .event-menu button')].find(b => b.textContent === 'Features…').click()`);
    const formOf = sel => `(() => { const f = document.querySelector('${sel} .features-form'); if (!f) return null;
      return { head: f.querySelector('.ff-head strong').textContent, groups: [...f.querySelectorAll('.ff-group')].map(g => g.textContent),
        rows: [...f.querySelectorAll('.ff-row')].map(r => ({ label: r.querySelector('label').textContent.trim(), on: r.querySelector('input[type=checkbox]').checked,
          disabled: r.querySelector('input[type=checkbox]').disabled, num: r.querySelector('.ff-num') ? { value: r.querySelector('.ff-num').value, disabled: r.querySelector('.ff-num').disabled } : null,
          notes: r.querySelector('.ff-notes') ? r.querySelector('.ff-notes').innerText.replace(/\\s+/g, ' ').trim() : '' })) }; })()`;
    const siteForm = await until(() => t.eval(formOf('#events .event:not(.hand)')), 2000);
    const rowOf = (form, label) => form && form.rows.find(r => r.label === label);
    expect(!!siteForm && siteForm.rows.length === 9 && siteForm.groups.join('|') === 'Seats on the ticket site|Marketplace',
      'Features… opens the 9 boxes, in their two groups', siteForm);
    const seatsRow = rowOf(siteForm, 'Watch seats');
    expect(!!seatsRow && !seatsRow.on && !seatsRow.disabled && /also on for Ana/.test(seatsRow.notes) && /The team sweeps 1 event: about 4 eBileta Kosovo requests an hour\./.test(seatsRow.notes),
      'Watch seats: tickable, who else has it, and what the team\'s sweeping costs', seatsRow);
    const vgRow = rowOf(siteForm, 'Last sale');
    expect(!!vgRow && vgRow.disabled && /needs a viagogo link/.test(vgRow.notes) && /Edit event/.test(vgRow.notes),
      'a viagogo box with no viagogo link is greyed, says why and offers Edit event', vgRow);
    const salesRow = rowOf(siteForm, 'Estimated sales');
    expect(!!salesRow && salesRow.num && salesRow.num.value === '4' && salesRow.num.disabled, 'its number shows the default and waits for the tick', salesRow);

    await t.eval(`(() => { const r = [...document.querySelectorAll('#events .event:not(.hand) .features-form .ff-row')].find(x => x.querySelector('label').textContent.trim() === 'Watch seats'); r.querySelector('input[type=checkbox]').click(); return true; })()`);
    const savedSeats = await until(() => t.eval(`(() => { const m = (window.__log || []).filter(x => x.type === 'saveFeatures').pop(); return m ? m : null; })()`), 2000);
    expect(!!savedSeats && savedSeats.eventKey === 'ebileta-ks:1215' && savedSeats.features && savedSeats.features.seats === true && !savedSeats.numbers,
      'ticking sends that one box for that event', savedSeats);
    const siteLine = await until(() => t.eval(`(() => { const x = document.querySelector('#events .event:not(.hand) .event-features'); return x && /you/.test(x.textContent) ? x.textContent : null; })()`), 3000);
    expect(siteLine === 'Features: Watch seats — you, Ana', 'the event\'s Features line names who has what, you first', siteLine);
    const ticked = await t.eval(formOf('#events .event:not(.hand)'));
    expect(!!rowOf(ticked, 'Watch seats') && rowOf(ticked, 'Watch seats').on, 'the form stays open and shows the tick', ticked && rowOf(ticked, 'Watch seats'));

    /* the event's own sweep set to Off stops Watch seats; Sweep: Default puts it back */
    await t.eval(`(() => { window.__sweepOff = true; return true; })()`);
    await t.eval(`(() => { const r = [...document.querySelectorAll('#events .event:not(.hand) .features-form .ff-row')].find(x => x.querySelector('label').textContent.trim() === 'Sectors on sale'); r.querySelector('input[type=checkbox]').click(); return true; })()`);
    const offRow = await until(async () => { const f = await t.eval(formOf('#events .event:not(.hand)')); const r = rowOf(f, 'Watch seats'); return r && /sweep is Off/.test(r.notes) ? r : null; }, 3000);
    expect(!!offRow && /Sweep: Default/.test(offRow.notes), 'an event swept Off says Watch seats is not running and offers Sweep: Default', offRow);
    await t.eval(`[...document.querySelectorAll('#events .event:not(.hand) .features-form button')].find(b => b.textContent === 'Sweep: Default').click()`);
    const sentDefault = await until(() => t.eval(`(() => { const m = (window.__log || []).find(x => x.type === 'sweepDefault'); return m ? m.key : null; })()`), 2000);
    expect(sentDefault === 'ebileta-ks:1215', 'Sweep: Default asks the worker for that event', sentDefault);
    const backOn = await until(async () => { const f = await t.eval(formOf('#events .event:not(.hand)')); const r = rowOf(f, 'Watch seats'); return r && !/sweep is Off/.test(r.notes) ? r : null; }, 3000);
    expect(!!backOn, 'and the note goes once it is back on the default', backOn);

    /* then a hand-made event: no seats boxes, and a number changes only while its box is ticked */
    await t.eval(`(() => { const r = [...document.querySelectorAll('#events .event:not(.hand) .features-form button')].find(b => b.textContent === 'Close'); r.click(); return true; })()`);
    await sleep(120);
    expect(await t.eval(`!document.querySelector('#events .event:not(.hand) .features-form')`), 'Close hides the checklist');

    await t.eval(`(() => { const e = document.querySelector('#events .event.hand'); [...e.querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    await t.eval(`[...document.querySelectorAll('#events .event.hand .event-menu button')].find(b => b.textContent === 'Features…').click()`);
    const handForm = await until(() => t.eval(formOf('#events .event.hand')), 2000);
    const handSeats = rowOf(handForm, 'Watch seats');
    expect(!!handSeats && handSeats.disabled && /needs a ticket site/.test(handSeats.notes) && /Add ticket-site link/.test(handSeats.notes),
      'on a hand-made event the seats boxes are greyed, with Add ticket-site link', handSeats);
    const handSales = rowOf(handForm, 'Estimated sales');
    expect(!!handSales && !handSales.disabled && handSales.num && handSales.num.disabled, 'its viagogo boxes can be ticked', handSales);
    await t.eval(`(() => { const r = [...document.querySelectorAll('#events .event.hand .features-form .ff-row')].find(x => x.querySelector('label').textContent.trim() === 'Estimated sales'); r.querySelector('input[type=checkbox]').click(); return true; })()`);
    const numOn = await until(async () => { const f = await t.eval(formOf('#events .event.hand')); const r = rowOf(f, 'Estimated sales'); return r && r.on && !r.num.disabled ? r : null; }, 3000);
    expect(!!numOn, 'ticked, its number can be changed', numOn);
    await t.eval(`(() => { const i = [...document.querySelectorAll('#events .event.hand .features-form .ff-row')].find(x => x.querySelector('label').textContent.trim() === 'Estimated sales').querySelector('.ff-num'); i.value = '7'; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const savedNum = await until(() => t.eval(`(() => { const m = (window.__log || []).filter(x => x.type === 'saveFeatures' && x.numbers).pop(); return m || null; })()`), 2000);
    expect(!!savedNum && savedNum.eventKey === 'ev:e1' && savedNum.numbers.vgSalesMin === 7 && !savedNum.features, 'a new number is saved on its own', savedNum);
    await t.eval(`[...document.querySelectorAll('#events .event.hand .features-form .ff-row')].find(x => x.querySelector('label').textContent.trim() === 'Watch seats').querySelectorAll('button')[0].click()`);
    const linkBox = await until(() => t.eval(`!document.querySelector('#events .event.hand .features-form') && !!document.querySelector('#events .event.hand .event-extras') && document.querySelector('#events .event.hand .event-extras').innerText.length > 0`), 2000);
    expect(!!linkBox, 'Add ticket-site link closes the checklist and opens the ticket-site box', linkBox);

    console.log('\n== Price watch (docs/plans/price-watch.md)');
    if (!(await t.eval(`!!document.querySelector('#events .event.hand .event-menu')`))) {
      await t.eval(`(() => { [...document.querySelector('#events .event.hand').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
      await sleep(120);
    }
    const pwSel = () => t.eval(`(() => { const s = [...document.querySelectorAll('#events .event.hand .event-menu select')].find(x => /^Price watch/.test(x.options[0].textContent)); return s ? { value: s.value, options: [...s.options].map(o => o.textContent) } : null; })()`);
    const pw0 = await pwSel();
    expect(!!pw0 && pw0.value === 'off' && pw0.options.join('|') === 'Price watch: off|Price watch: on · every 15 min (your setting)|Price watch: on · every 10 min|Price watch: on · every 15 min|Price watch: on · every 20 min|Price watch: on · every 30 min',
      'a viagogo event\'s ⋯ menu: Price watch off, or on at your setting or every 10–30 min', pw0);
    await t.eval(`(() => { [...document.querySelector('#events .event:not(.hand)').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    expect(await t.eval(`![...document.querySelectorAll('#events .event:not(.hand) .event-menu select')].some(x => /^Price watch/.test(x.options[0].textContent))`),
      'an event with no viagogo link has no Price watch');
    await t.eval(`(() => { [...document.querySelector('#events .event.hand').querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    await t.eval(`(() => { const s = [...document.querySelectorAll('#events .event.hand .event-menu select')].find(x => /^Price watch/.test(x.options[0].textContent)); s.value = '20'; s.dispatchEvent(new Event('change')); return true; })()`);
    const pwSet = await until(() => t.eval(`(window.__log || []).filter(x => x.type === 'setPriceWatch')[0] || null`), 3000);
    expect(!!pwSet && pwSet.eventKey === 'ev:e1' && pwSet.on === true && pwSet.every === 20, 'on every 20 min: sent for that event', pwSet);
    const pwBar = await until(async () => /Pick your price watch PC in Settings → Price watch/.test(await t.eval(`document.getElementById('statusbar').textContent`)), 3000);
    expect(!!pwBar, 'with no price watch PC it says where to pick one');
    const pwLineOf = () => t.eval(`(() => { const s = document.querySelector('#events .event.hand .event-sub .pw'); return s ? { text: s.textContent, warn: s.classList.contains('warn'), own: s.classList.contains('own') } : null; })()`);
    const pl0 = await until(async () => { const x = await pwLineOf(); return x && /waiting/.test(x.text) ? x : null; }, 3000);
    expect(!!pl0 && pl0.text === 'Price watch · waiting: no price watch PC set (Settings → Price watch)' && pl0.warn && pl0.own, 'the event\'s line says why it waits, in the warning colour', pl0);

    /* Settings → Price watch: your own PCs only */
    const pwGroup = () => t.eval(`(() => { const g = document.querySelector('#settings [data-group=pricewatch]'); if (!g) return null;
      const sels = g.querySelectorAll('select'); const inputs = g.querySelectorAll('input');
      return { pcs: [...sels[0].options].map(o => o.textContent), pc: sels[0].value, every: sels[1].value, gap: inputs[0].value, drop: inputs[1].value, note: g.querySelector('p.note:last-of-type').textContent }; })()`);
    const g0 = await until(pwGroup, 3000);
    expect(!!g0 && g0.pcs.join('|') === 'none (price watch stops)|This PC (this PC)|Old laptop · offline' && g0.pc === '' && g0.every === '15' && g0.gap === '2' && g0.drop === '10'
      && /No price watch PC/.test(g0.note), 'Settings → Price watch: your PCs, every 15 min, gap 2, max drop 10%', g0);
    await t.eval(`(() => { const s = document.querySelector('#settings [data-group=pricewatch] select'); s.value = 'pc1'; s.dispatchEvent(new Event('change')); return true; })()`);
    const pcSaved = await until(() => t.eval(`(window.__log || []).find(x => x.type === 'saveSettings' && x.changes && x.changes.priceWatch) || null`), 3000);
    expect(!!pcSaved && JSON.stringify(pcSaved.changes) === '{"priceWatch":{"device":"pc1"}}', 'picking a PC saves only that', pcSaved);
    await t.eval(`(() => { const i = document.querySelectorAll('#settings [data-group=pricewatch] input')[1]; i.value = '40'; i.dispatchEvent(new Event('change')); return true; })()`);
    const dropSaved = await until(() => t.eval(`(window.__log || []).filter(x => x.type === 'saveSettings' && x.changes && x.changes.priceWatch && x.changes.priceWatch.maxDrop)[0] || null`), 3000);
    expect(!!dropSaved && dropSaved.changes.priceWatch.maxDrop === 0.25, 'a max drop over 25% is saved as 25%', dropSaved);

    /* with the PC picked: running, and an update under way */
    await t.eval(`window.__pwPc = 'pc1'; true`);
    await t.eval(`(() => { [...document.querySelectorAll('#events .event.hand .event-menu select')].find(x => /^Price watch/.test(x.options[0].textContent)).dispatchEvent(new Event('change')); return true; })()`);
    const pl1 = await until(async () => { const x = await pwLineOf(); return x && /on This PC/.test(x.text) ? x : null; }, 3000);
    expect(!!pl1 && pl1.text === 'Price watch · 1 listing in N101 · on This PC · next 14:15' && !pl1.warn, 'running: its listings, the PC and the next round', pl1);
    await t.eval(`window.__pwJob = true; true`);
    await t.eval(`(() => { [...document.querySelectorAll('#events .event.hand .event-menu select')].find(x => /^Price watch/.test(x.options[0].textContent)).dispatchEvent(new Event('change')); return true; })()`);
    const pl2 = await until(async () => { const x = await pwLineOf(); return x && /Updating/.test(x.text) ? x : null; }, 3000);
    expect(!!pl2 && pl2.text === 'Updating listing 15305347609 to $74…', 'while an update runs the line says so', pl2);
    await t.eval(`window.__pwJob = false; true`);

    /* Features: the 9th box's minutes are a choice, never an empty number */
    await t.eval(`[...document.querySelectorAll('#events .event.hand .event-menu button')].find(b => b.textContent === 'Features…').click()`);
    const pwRow = await until(async () => { const f = await t.eval(formOf('#events .event.hand')); return rowOf(f, 'Price watch'); }, 2000);
    expect(!!pwRow && pwRow.on && pwRow.num && pwRow.num.value === '20' && !pwRow.num.disabled, 'Features shows Price watch ticked, at this event\'s 20 min', pwRow);
    await t.eval(`(() => { const s = [...document.querySelectorAll('#events .event.hand .features-form .ff-row')].find(x => x.querySelector('label').textContent.trim() === 'Price watch').querySelector('select.ff-num'); s.value = ''; s.dispatchEvent(new Event('change')); return true; })()`);
    const backToYours = await until(() => t.eval(`(() => { const m = (window.__log || []).filter(x => x.type === 'saveFeatures' && x.numbers && 'priceWatchMin' in x.numbers).pop(); return m || null; })()`), 2000);
    expect(!!backToYours && backToYours.numbers.priceWatchMin === null, '"your setting" saves no number of its own (null, not 0)', backToYours);
    await t.eval(`(() => { const b = [...document.querySelectorAll('#events .event.hand .features-form button')].find(x => x.textContent === 'Close'); if (b) b.click(); return true; })()`);
    await t.eval(`window.__ticks['ev:e1'].priceWatch = false; window.__pwPc = ''; true`);

    console.log('\n== New event');
    await t.eval('window.__t.press("#addForm .seg button", "New event")');
    await sleep(150);
    expect(await t.eval('!!document.querySelector("#addForm .ev-form")'), 'Add → New event opens the form');
    const setField = (label, value) => `(() => { const l = [...document.querySelectorAll('#addForm .ev-form label, #addForm .ev-form .field')].find(x => x.firstChild && x.firstChild.textContent === ${JSON.stringify(label)}); const i = l.querySelector('input, textarea'); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`;
    const formErrors = () => t.eval(`[...document.querySelectorAll('#addForm .ev-msgs .note.err')].map(x => x.textContent)`);
    const formWarnings = () => t.eval(`[...document.querySelectorAll('#addForm .ev-msgs .note.warn')].map(x => x.textContent)`);
    await t.eval(`[...document.querySelectorAll('#addForm .ev-form button')].find(b => b.textContent === 'Create event').click()`);
    const errs = await until(async () => { const l = await formErrors(); return l.length ? l : null; }, 2000);
    expect(!!errs && errs.includes('Type the title.') && errs.includes('Pick the date.') && errs.some(x => /^Pick the venue/.test(x)), 'Create with nothing says what is missing', errs);
    expect(!(await t.eval(`(window.__log || []).some(m => m.type === 'createEvent')`)), 'and sends nothing');
    await t.eval(setField('Home team', 'Albania'));
    await t.eval(setField('Away team', 'Kosovo'));
    const built = await t.eval(`[...document.querySelectorAll('#addForm .ev-form .field')].find(x => x.firstChild.textContent === 'Title').querySelector('input').value`);
    expect(built === 'Albania vs Kosovo', 'the title builds itself from the teams', built);
    await t.eval(`(() => { const i = document.querySelector('#addForm .ev-venue .picker input'); i.focus(); i.value = 'tirana'; i.dispatchEvent(new Event('input')); document.querySelector('#addForm .ev-venue .picker-list li').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()`);
    await sleep(120);
    const picked = await t.eval(`(document.querySelector('#addForm .ev-venue b') || {}).textContent || ''`);
    expect(picked === 'Air Albania Stadium · Tirana', 'a venue is found by its city and picked', picked);
    await t.eval(setField('Date', '2027-03-25'));
    await t.eval(setField('Time (empty: TBA)', '20:45'));
    const clash = await formErrors();
    expect(clash.includes('#2 Albania vs Serbia is already at this venue on that day and time.'), 'the same venue, day and time is refused as you type', clash);
    await t.eval(setField('Time (empty: TBA)', '18:00'));
    await t.eval(setField('viagogo links', 'https://www.viagogo.com/E-159000001'));
    const taken = await formErrors();
    expect(taken.includes('viagogo event 159000001 is already on #2 Albania vs Serbia.') && taken.length === 1, 'a viagogo event already on another event is refused', taken);
    await t.eval(setField('viagogo links', 'https://www.viagogo.com/Football/E-159000777'));
    expect((await formErrors()).length === 0 && (await formWarnings()).includes('No StubHub link.'), 'a free slot and a new link: no error, the missing StubHub link warned', { e: await formErrors(), w: await formWarnings() });
    await t.eval(`[...document.querySelectorAll('#addForm .ev-form button')].find(b => b.textContent === 'Create event').click()`);
    const made = await until(() => t.eval(`(window.__log || []).find(m => m.type === 'createEvent') || null`), 3000);
    expect(!!made && made.fields.kind === 'football' && made.fields.titleAuto === true && made.fields.details.home === 'Albania' && made.fields.venueId === 'air-albania'
      && made.fields.startsOn === '2027-03-25' && made.fields.startsTime === '18:00' && made.fields.viagogo.join() === 'https://www.viagogo.com/Football/E-159000777',
    'Create event sends the form to the service worker', made);
    const said = await until(() => t.eval(`(() => { const s = document.getElementById('statusbar'); return s && !s.hidden && /Created/.test(s.textContent) ? s.textContent : null; })()`), 3000);
    expect(!!said && /Created #3 Albania vs Kosovo\. No StubHub link\./.test(said), 'and says what it made', said);
    console.log('  screenshot:', await t.shot('popup-new-event.png'));
    expect(t.errors.length === 0, 'nothing thrown', t.errors);

    console.log('\n== Shorten names (docs/plans/sector-short-names.md S9)');
    await t.eval('window.__t.press("#addForm .seg button", "Request")');
    await sleep(120);
    await t.eval('window.__t.press("#addForm .seg button", "New event")');
    await sleep(150);
    await t.eval(`(() => { const c = [...document.querySelectorAll('#addForm .ev-venue button')].find(b => b.textContent === 'Change'); if (c) c.click(); return true; })()`);
    await sleep(80);
    await t.eval(`(() => { const i = document.querySelector('#addForm .ev-venue .picker input'); i.focus(); i.value = 'durres'; i.dispatchEvent(new Event('input')); document.querySelector('#addForm .ev-venue .picker-list li').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()`);
    await sleep(120);
    const shBtn = await t.eval(`(() => { const b = [...document.querySelectorAll('#addForm .ev-venue .shorten button')].find(x => x.textContent === 'Shorten names'); return b ? b.title : null; })()`);
    expect(!!shBtn && /^2 section codes of Arena Durres can be shorter \("Section 101" → "101"\)/.test(shBtn),
      'a venue with long codes offers Shorten names, saying how many and one of them', shBtn);
    await t.eval(`(() => { window.__log = []; [...document.querySelectorAll('#addForm .ev-venue .shorten button')].find(x => x.textContent === 'Shorten names').click(); return true; })()`);
    const shPrev = await until(() => t.eval(`(() => { const s = document.querySelector('#addForm .ev-venue .shorten'); return s && s.querySelector('.shorten-list')
      ? { lines: [...s.querySelectorAll('.shorten-list li')].map(x => x.textContent), notes: [...s.querySelectorAll('.note')].map(x => x.textContent), buttons: [...s.querySelectorAll('button')].map(x => x.textContent) } : null; })()`), 3000);
    const shAsk = await t.eval(`(window.__log || []).filter(m => m.type === 'venueShorten')`);
    expect(!!shPrev && shPrev.lines.join('|') === 'Section 101 → 101|Floor General Admission → GA (merges)'
      && shPrev.notes[0] === 'Moves with them on 1 hand-made event at it: 2 lots, 1 price.' && shPrev.buttons.join('|') === 'Apply|Cancel'
      && shAsk.length === 1 && shAsk[0].dry === true && shAsk[0].venueId === 'arena-durres',
      'it shows the database\'s preview first (old → new, what merges, what moves), nothing changed', { shPrev, shAsk });
    await t.eval(`(() => { [...document.querySelectorAll('#addForm .ev-venue .shorten button')].find(x => x.textContent === 'Apply').click(); return true; })()`);
    const shStale = await until(() => t.eval(`(() => { const s = document.querySelector('#addForm .ev-venue .shorten'); const w = s && s.querySelector('.note.warn');
      return w ? { warn: w.textContent, lines: [...s.querySelectorAll('.shorten-list li')].map(x => x.textContent) } : null; })()`), 3000);
    expect(!!shStale && /changed since that preview/.test(shStale.warn) && shStale.lines.length === 3 && !(await t.eval('window.__shortened || false')),
      'the venue changed since the preview: nothing applied, the new preview shown', shStale);
    await t.eval(`(() => { [...document.querySelectorAll('#addForm .ev-venue .shorten button')].find(x => x.textContent === 'Apply').click(); return true; })()`);
    const shDone = await until(() => t.eval(`(() => { const s = document.getElementById('statusbar'); return s && !s.hidden && /shortened/.test(s.textContent) ? s.textContent : null; })()`), 3000);
    const shSent = await t.eval(`(window.__log || []).filter(m => m.type === 'venueShorten').map(m => [m.dry, m.sig || ''])`);
    expect(!!shDone && /Arena Durres: 3 section codes shortened\./.test(shDone) && JSON.stringify(shSent) === JSON.stringify([[true, ''], [false, 's1'], [false, 's2']]),
      'Apply sends what the preview showed (its sig) and says what it did', { shDone, shSent });
    const shAfter = await until(() => t.eval(`(() => { const v = document.querySelector('#addForm .ev-venue'); return v && /Arena Durres/.test(v.textContent) && !v.querySelector('.shorten button') ? v.textContent : null; })()`), 3000);
    expect(!!shAfter, 'then its codes are short: no Shorten names', shAfter);
    expect(t.errors.length === 0, 'nothing thrown', t.errors);
    await t.eval('window.__t.press("#addForm .seg button", "Request")');

    console.log('\n== Make this an event (phase 2: plan 2.7)');
    await t.eval('window.__t.press("#viewswitch button", "Listings")');
    await sleep(150);
    const makeBtns = await t.eval(`[...document.querySelectorAll('#listings .group-head')].map(h => [h.querySelector('.group-title').textContent, [...h.querySelectorAll('button')].map(b => b.textContent).join('|')])`);
    expect(makeBtns.some(([title, b]) => title === 'Shqiperi - Serbia' && b === 'Make this an event') && makeBtns.filter(([, b]) => b === 'Make this an event').length === 1,
      'the listing group no event has offers Make this an event; the others do not', makeBtns);
    await t.eval(`[...document.querySelectorAll('#listings .group-head button')].find(b => b.textContent === 'Make this an event').click()`);
    const draftForm = await until(() => t.eval(`(() => { const f = document.querySelector('#addForm .ev-form'); if (!f) return null;
      const field = n => [...f.querySelectorAll('label, .field')].find(x => x.firstChild && x.firstChild.textContent === n);
      return { title: field('Title').querySelector('input').value, day: field('Date').querySelector('input').value,
        link: field('viagogo links').querySelector('input').value }; })()`), 3000);
    expect(!!draftForm && draftForm.title === 'Shqiperi - Serbia' && draftForm.day === '2026-11-12' && draftForm.link === '161780042',
      'New event opens filled from the group: its name, its date, its viagogo event', draftForm);
    await t.eval(`(() => { const i = document.querySelector('#addForm .ev-venue .picker input'); i.focus(); i.value = 'tirana'; i.dispatchEvent(new Event('input')); document.querySelector('#addForm .ev-venue .picker-list li').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()`);
    await sleep(120);
    await t.eval(`window.__log = []`);
    await t.eval(`[...document.querySelectorAll('#addForm .ev-form button')].find(b => b.textContent === 'Create event').click()`);
    const confirmBox = await until(() => t.eval(`(() => { const c = document.querySelector('#addForm .ev-confirm'); return c ? c.innerText.replace(/\\s+/g, ' ') : null; })()`), 3000);
    expect(!!confirmBox && /Moving onto the new event Shqiperi - Serbia: your 1 listing; 1 last sale\./.test(confirmBox) && /Link and save/.test(confirmBox) && /Back/.test(confirmBox),
      'Save first says what the link would move: Link and save, or Back', confirmBox);
    await t.eval(`[...document.querySelectorAll('#addForm .ev-confirm button')].find(b => b.textContent === 'Back').click()`);
    await sleep(120);
    expect(await t.eval(`!document.querySelector('#addForm .ev-confirm') && [...document.querySelectorAll('#addForm .ev-form button')].some(b => b.textContent === 'Create event')`),
      'Back: nothing saved, the form as it was');
    await t.eval(`[...document.querySelectorAll('#addForm .ev-form button')].find(b => b.textContent === 'Create event').click()`);
    await until(() => t.eval(`!!document.querySelector('#addForm .ev-confirm')`), 3000);
    await t.eval(`[...document.querySelectorAll('#addForm .ev-confirm button')].find(b => b.textContent === 'Link and save').click()`);
    const linked = await until(() => t.eval(`(() => { const s = document.getElementById('statusbar'); return s && !s.hidden && /moved onto it/.test(s.textContent) ? s.textContent : null; })()`), 3000);
    const sentMake = await t.eval(`(window.__log || []).filter(m => m.type === 'createEvent')`);
    expect(!!linked && /Created #3 .*\. 2 items moved onto it\./.test(linked) && sentMake.length === 3 && sentMake[2].confirmed === true && sentMake[0].confirmed === false,
      'Link and save sends it again, confirmed, and says what moved', { linked, sentMake: sentMake.map(m => m.confirmed) });
    expect(t.errors.length === 0, 'nothing thrown', t.errors);
    await t.eval('window.__t.press("#addForm .seg button", "Request")');
    await t.eval('window.__t.press("#viewswitch button", "Events")');

    console.log('\n== a ticket site on a hand-made event (phase 3: plan 2.8)');
    const pairs = await t.eval(`(() => { const b = document.querySelector('#events .merge-pairs'); return b ? { text: b.innerText.replace(/\\s+/g, ' ').trim(), buttons: [...b.querySelectorAll('button')].map(x => x.textContent) } : null; })()`);
    expect(!!pairs && /^Same event\? Is #1 Kosova - Austria \(eBileta Kosovo\) the same event as #2 Albania vs Serbia\? Same venue and day\./.test(pairs.text) && pairs.buttons.join('|') === 'Merge…|Keep apart',
      'a site event that looks like a hand-made one asks on top of the events: Merge… or Keep apart', pairs);
    await t.eval(`window.__log = []`);
    await t.eval(`[...document.querySelectorAll('#events .merge-pairs button')].find(b => b.textContent === 'Merge…').click()`);
    const pairAsk = await until(() => t.eval(`(() => { const c = document.querySelector('#events .merge-pairs .merge-confirm'); return c ? c.innerText.replace(/\\s+/g, ' ').trim() : null; })()`), 3000);
    const prev = await t.eval(`(window.__log || []).filter(m => m.type === 'mergePreview')`);
    expect(!!pairAsk && /^Make #2 Albania vs Serbia the eBileta Kosovo event Kosova - Austria\?/.test(pairAsk) && /Merge/.test(pairAsk) && /Back/.test(pairAsk)
      && prev.length === 1 && prev[0].from === 'ev:e1' && prev[0].into === 'ebileta-ks:1215' && !prev[0].url,
      'Merge… first shows what the merge would do (the database\'s dry run): Merge or Back', { pairAsk, prev });
    await t.eval(`[...document.querySelectorAll('#events .merge-confirm button')].find(b => b.textContent === 'Back').click()`);
    await sleep(150);
    expect(await t.eval(`!document.querySelector('#events .merge-confirm') && (window.__log || []).every(m => m.type !== 'mergeBack' && m.type !== 'mergeEvents')`),
      'Back on a site event tracked before: nothing merged, nothing taken away');
    await t.eval(`[...document.querySelectorAll('#events .merge-pairs button')].find(b => b.textContent === 'Keep apart').click()`);
    const apartSent = await until(() => t.eval(`(window.__log || []).find(m => m.type === 'keepApart')`), 3000);
    await sleep(150);
    expect(!!apartSent && apartSent.from === 'ev:e1' && apartSent.into === 'ebileta-ks:1215' && await t.eval(`!document.querySelector('#events .merge-pairs')`),
      'Keep apart is sent for the whole team, and the question goes', apartSent);

    await t.eval(`(() => { const e = document.querySelector('#events .event.hand'); [...e.querySelectorAll('button')].find(b => b.textContent === '⋯').click(); return true; })()`);
    await sleep(120);
    await t.eval(`[...document.querySelectorAll('#events .event.hand .event-menu button')].find(b => b.textContent === 'Add ticket-site link').click()`);
    await sleep(120);
    expect(await t.eval(`!!document.querySelector('#events .event.hand .merge-link input') && !document.querySelector('#events .event.hand .event-menu')`),
      'Add ticket-site link opens a box for the site\'s page');
    const typeLink = `(() => { const i = document.querySelector('#events .event.hand .merge-link input'); i.value = 'https://www.ebileta.al/event/2200'; i.dispatchEvent(new Event('input')); return true; })()`;
    await t.eval(typeLink);
    await t.eval(`window.__log = []`);
    await t.eval(`[...document.querySelectorAll('#events .event.hand .merge-link button')].find(b => b.textContent === 'Load').click()`);
    const cardAsk = await until(() => t.eval(`(() => { const c = document.querySelector('#events .event.hand .merge-confirm'); return c ? c.innerText.replace(/\\s+/g, ' ').trim() : null; })()`), 3000);
    console.log('  screenshot:', await t.shot('popup-merge.png'));
    const prev2 = await t.eval(`(window.__log || []).filter(m => m.type === 'mergePreview')`);
    expect(!!cardAsk && /^Make #2 Albania vs Serbia the eBileta event Shqiperi - Serbi\? Everything on it stays with it: 2 lots \(the whole team's\)\. It keeps #2\./.test(cardAsk)
      && prev2.length === 1 && prev2[0].url === 'https://www.ebileta.al/event/2200' && prev2[0].from === 'ev:e1',
      'Load: the PC loads the site event, then asks before anything is merged', { cardAsk, prev2 });
    await t.eval(`[...document.querySelectorAll('#events .event.hand .merge-confirm button')].find(b => b.textContent === 'Back').click()`);
    const backSent = await until(() => t.eval(`(window.__log || []).find(m => m.type === 'mergeBack')`), 3000);
    await sleep(150);
    expect(!!backSent && backSent.into === 'ebileta:2200' && backSent.created === true && await t.eval(`!!document.querySelector('#events .event.hand .merge-link input')`),
      'Back takes away the site event loaded only for the question, and goes back to the link', backSent);
    await t.eval(typeLink);
    await t.eval(`[...document.querySelectorAll('#events .event.hand .merge-link button')].find(b => b.textContent === 'Load').click()`);
    await until(() => t.eval(`!!document.querySelector('#events .event.hand .merge-confirm')`), 3000);
    await t.eval(`[...document.querySelectorAll('#events .event.hand .merge-confirm button')].find(b => b.textContent === 'Merge').click()`);
    const merged = await until(() => t.eval(`(() => { const s = document.getElementById('statusbar'); return s && !s.hidden && /is now the eBileta event/.test(s.textContent) ? s.textContent : null; })()`), 3000);
    const mergeSent = await t.eval(`(window.__log || []).filter(m => m.type === 'mergeEvents')`);
    expect(!!merged && mergeSent.length === 1 && mergeSent[0].from === 'ev:e1' && mergeSent[0].into === 'ebileta:2200'
      && await t.eval(`!document.querySelector('#events .merge-confirm, #events .merge-link')`),
      'Merge merges, says so, and the boxes close', { merged, mergeSent });
    expect(t.errors.length === 0, 'nothing thrown', t.errors);

    console.log('\n== viagogo last sales: its own section, every event with its last and next turn');
    const lsCard = await t.eval(`[...document.querySelectorAll('#lastSales .ls-card .ls-line')].map(x => x.textContent.trim())`);
    expect(lsCard.length >= 3 && /^Scan: Running on this PC · 2 events, each every 30 min .*about 3 requests an hour.*half speed/.test(lsCard[0])
      && /^Last request: (?:yesterday )?\d\d:\d\d \(5 min ago\) · Albania vs Finland - Nations League — saved a new sale$/.test(lsCard[1])
      && /^Next request: about (?:tomorrow )?\d\d:\d\d \(in 3 min\) · Serbia vs England$/.test(lsCard[2]),
      'the section says it runs here, when it asked last and what, and what comes next', lsCard);
    const sum = await t.eval(`document.getElementById('lastSalesSum').textContent`);
    expect(sum === '· 2 events', 'its heading counts the events', sum);
    const teamEvery = await t.eval(`(() => { const s = document.querySelector('#lastSales .ls-scan .form select'); return s ? { opts: [...s.options].map(o => o.textContent), value: s.value } : null; })()`);
    expect(!!teamEvery && teamEvery.opts.join(',') === 'Off,5 min,10 min,15 min,30 min,1 h,2 h,4 h' && teamEvery.value === '30',
      'the team interval is a list from 5 min to 4 h, on the team\'s 30', teamEvery);
    await t.eval(`(() => { const s = document.querySelector('#lastSales .ls-scan .form select'); s.value = '5'; s.dispatchEvent(new Event('change')); return true; })()`);
    const everySaved = await until(() => t.eval(`(window.__log || []).find(x => x.type === 'saveSettings' && x.changes && x.changes.lastSaleScanMin !== undefined) || null`), 3000);
    expect(!!everySaved && everySaved.changes.lastSaleScanMin === 5, 'picking 5 min saves it for the team', everySaved);
    const hist = await t.eval(`[...document.querySelectorAll('.ls-blocks .detail')].map(x => x.textContent)`);
    expect(hist.length === 1 && /by the scan, asking about Kosovo vs Sweden, asking for the last sale, HTTP 403 · ended by itself at/.test(hist[0]),
      'past bot checks: when, what was being asked, how it ended', hist);
    const ls = await t.eval(`[...document.querySelectorAll('.ls-row')].map(r => [...r.querySelectorAll('b, .ls-sub, button')].map(x => x.textContent.trim()).join(' '))`);
    expect(ls.length === 3 && /^Serbia vs England Sun 22 Nov · added by hand · every 60 min Last: not asked yet Next: about (?:tomorrow )?\d\d:\d\d \(in 3 min\)/.test(ls[0])
      && /^Albania vs Finland - Nations League Thu 12 Nov · you list on it · every 30 min \(team\) · 4 sales saved Last: (?:yesterday )?\d\d:\d\d \(5 min ago\) — saved a new sale Next: about (?:tomorrow )?\d\d:\d\d \(in 25 min\) Get now/.test(ls[1])
      && /Kosovo vs Sweden .*the team lists on it · left out.*Get now Scan again/.test(ls[2]),
      'every event with its source, last answer and next turn, the next turn first; the left-out one last', ls);
    await t.eval(`(() => { document.querySelectorAll('.ls-row')[1].querySelector('button').click(); return true; })()`);
    const getNow = await until(() => t.eval(`(() => { const m = (window.__log || []).find(x => x.type === 'lastSaleCheckNow'); return m || null; })()`), 3000);
    expect(!!getNow && getNow.vgEventId === '161613530' && getNow.by === 'hand', 'Get now asks about that event at once', getNow);
    const own = await t.eval(`[...document.querySelectorAll('.ls-row select')].map(s => s.value)`);
    expect(JSON.stringify(own) === JSON.stringify(['60', '']), 'each with its interval: the team\'s, or its own', own);
    await t.eval(`(() => { const i = document.querySelector('.ls-add input'); i.value = 'https://www.viagogo.com/Sports-Tickets/Soccer/E-161677777'; i.dispatchEvent(new Event('input')); [...document.querySelectorAll('.ls-add button')][0].click(); return true; })()`);
    await t.eval(`(() => { document.querySelectorAll('.ls-row')[0].querySelector('button.icon').click(); return true; })()`);
    await t.eval(`(() => { const s = document.querySelectorAll('.ls-row select')[1]; s.value = '120'; s.dispatchEvent(new Event('change')); return true; })()`);
    const lsSent = await until(() => t.eval(`(() => { const m = (window.__log || []).filter(x => x.type === 'setLastSaleEvent'); return m.length >= 3 ? m : null; })()`), 3000);
    expect(!!lsSent && lsSent[0].vgEventId === '161677777' && lsSent[0].change.on === true
      && lsSent[1].vgEventId === '161699999' && lsSent[1].change.on === false
      && lsSent[2].vgEventId === '161613530' && lsSent[2].change.every === 120,
      'a pasted link adds its event; ✕ removes one; the interval can be changed', lsSent);
    /* viagogo's bot check: when, what was being asked, until when, and the way out */
    await t.eval(`(() => {
      const base = window.__state;
      window.__state = () => { const st = base(); Object.assign(st.lastSaleScan, {
        blockedUntil: Date.now() + 5 * 3600000 + 30 * 60000,
        block: { at: Date.now() - 30 * 60000, until: Date.now() + 5 * 3600000 + 30 * 60000, by: 'scan', vgEventId: '161613530', title: 'Albania vs Finland - Nations League', why: 'asking for the last sale, HTTP 403' } });
        return st; };
      document.querySelectorAll('.ls-row')[0].querySelector('button').click();
      return true; })()`);
    const blockedText = await until(() => t.eval(`(() => { const c = document.querySelector('#lastSales .ls-card.bad'); return c ? c.textContent : null; })()`), 3000);
    expect(!!blockedText && /viagogo showed its bot check at (?:yesterday )?\d\d:\d\d \(by the scan, asking about Albania vs Finland - Nations League, asking for the last sale, HTTP 403\)\. Nothing asks viagogo on this PC until (?:tomorrow )?\d\d:\d\d \(in 5 h 30 min\)/.test(blockedText)
      && /Open viagogo/.test(blockedText) && /Start again now/.test(blockedText),
      'blocked: when it happened, what was being asked, when it starts again, and the buttons', blockedText);
    const sum2 = await t.eval(`document.getElementById('lastSalesSum').textContent`);
    expect(/^· bot check, stopped until \d\d:\d\d$/.test(sum2), 'the heading says so too', sum2);
    const nowOff = await t.eval(`[...document.querySelectorAll('.ls-row .ls-ctl button')].filter(b => b.textContent === 'Get now').every(b => b.disabled)`);
    expect(nowOff, 'Get now waits for the bot check to end');
    await t.eval(`(() => { [...document.querySelectorAll('#lastSales .ls-card.bad button')].find(b => b.textContent === 'Open viagogo').click(); return true; })()`);
    const vgOpened = await until(() => t.eval(`window.__opened.find(u => /Initialise\\?EventID=161613530/.test(u)) || null`), 2000);
    expect(!!vgOpened, 'Open viagogo opens the sell page of the event that was being asked about', vgOpened);
    await t.eval(`(() => { [...document.querySelectorAll('#lastSales .ls-card.bad button')].find(b => b.textContent === 'Start again now').click(); return true; })()`);
    const unb = await until(() => t.eval(`(window.__log || []).some(x => x.type === 'vgUnblock') || null`), 2000);
    expect(!!unb, 'Start again now lifts the stop');

    await t.eval(`(() => { const d = document.getElementById('lastSalesBox'); d.open = true; for (const x of document.querySelectorAll('#addBox, #events')) x.hidden = true; d.scrollIntoView(); return true; })()`);
    await sleep(200);
    console.log('  screenshot:', await t.shot('popup-last-sales.png'));

    /* Updates: a newer version required by a teammate, two PCs, Update now, and requiring one */
    await t.eval(`(() => {
      window.confirm = () => true;
      const base = window.__state;
      window.__state = () => { const st = base(); st.lastSaleScan.blockedUntil = 0; st.lastSaleScan.block = null;
        st.update = { installed: '3.0.0', pending: true, fromStore: true, ready: '', storeUrl: ${JSON.stringify(STORE)},
          requiredFrom: Date.now() - 3000000, blocked: null,
          latest: { version: '3.1.0', url: ${JSON.stringify(STORE)}, note: 'fixes the viagogo listings', at: Date.now() - 3600000, by: 'Aldo' } };
        st.devices = [{ id: 'pc1', name: 'Office', owner: 'Sam Rivers', lastSeen: Date.now(), online: true, thisPc: true, version: '3.0.0' },
          { id: 'pc2', name: 'Laptop', owner: 'Aldo', lastSeen: Date.now() - 3 * 3600000, online: false, thisPc: false, version: '3.1.0' }];
        return st; };
      document.getElementById('lastSalesBox').open = false;
      document.getElementById('updateBox').open = true;
      document.getElementById('muteBtn').click();
      return true; })()`);
    /* any answer re-reads the state: the mute menu's 30 min does */
    await t.eval(`(() => { [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click(); return true; })()`);
    const bar = await until(() => t.eval(`(() => { const b = document.getElementById('updateBar'); return b && !b.hidden ? b.textContent : null; })()`), 3000);
    expect(!!bar && /Seat Tracker 3\.1\.0 is required \(this PC has 3\.0\.0\)/.test(bar) && /Update now/.test(bar),
      'the bar at the top says a newer version is required, with Update now', bar);
    const upSum = await t.eval(`document.getElementById('updateSum').textContent`);
    expect(upSum === '· 3.1.0 required', 'so does the Updates heading', upSum);
    const upText = await t.eval(`document.getElementById('update').textContent`);
    expect(/This PC: Seat Tracker 3\.0\.0, from the Chrome Web Store\./.test(upText) && /Required: 3\.1\.0 by Aldo/.test(upText)
      && /fixes the viagogo listings/.test(upText) && /fetches it from the Chrome Web Store by itself and restarts/.test(upText)
      && !/unzip|download the zip|over your old Seat Tracker folder/i.test(upText),
      'the section: this PC, what is required, by whom, the note and the steps (no zip to download)', upText.slice(0, 500));
    const pcs = await t.eval(`[...document.querySelectorAll('.up-pc')].map(r => r.className + ' | ' + r.textContent)`);
    expect(pcs.length === 2 && /old/.test(pcs[0]) && /3\.0\.0 · stopped until updated/.test(pcs[0]) && !/old/.test(pcs[1].split('|')[0]),
      'each PC with its version; the one behind is marked, stopped since the update is required', pcs);
    expect(/Counts: since .*a PC on an older version does nothing for the team until it installs it/.test(upText)
      && /Update this PC to 3\.1\.0 first\./.test(upText) && !/Require 3\.0\.0/.test(upText),
      'the section says from when it counts, and a PC behind cannot require its own older version', upText);
    await t.eval(`(() => { [...document.querySelectorAll('#updateBar button')].find(b => b.textContent === 'Update now').click(); return true; })()`);
    const upAsked = await until(() => t.eval(`(window.__log || []).some(x => x.type === 'updateNow') || null`), 3000);
    expect(!!upAsked, 'Update now asks the service worker to fetch it from the Store');
    await t.eval(`(() => { [...document.querySelectorAll('#update button')].find(b => b.textContent === 'Open the Store page').click(); return true; })()`);
    const storePage = await until(() => t.eval(`window.__opened.find(u => u.startsWith(${JSON.stringify(STORE)})) || null`), 2000);
    expect(!!storePage, 'Open the Store page opens Seat Tracker in the Chrome Web Store', storePage);
    await t.eval(`(() => { for (const x of document.querySelectorAll('#listings, #viewswitch')) x.hidden = true; document.getElementById('updateBox').scrollIntoView(); return true; })()`);
    await sleep(200);
    console.log('  screenshot:', await t.shot('popup-updates.png'));

    /* an up-to-date copy from the Store requires its own version; an unpacked one cannot */
    await t.eval(`(() => {
      const base = window.__state;
      window.__pending = base;
      window.__state = () => { const st = base(); st.update = Object.assign({}, st.update, { installed: '3.2.0', pending: false }); return st; };
      document.getElementById('muteBtn').click();
      [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click();
      return true; })()`);
    const req1 = await until(() => t.eval(`(() => { const b = [...document.querySelectorAll('#update button')].find(b => b.textContent === 'Require 3.2.0 on every PC'); return b ? true : null; })()`), 3000);
    expect(!!req1, 'an up-to-date Store copy offers Require 3.2.0 on every PC');
    await t.eval(`(() => {
      const box = document.getElementById('update');
      const note = box.querySelector('.up-form input');
      note.value = 'faster scans'; note.dispatchEvent(new Event('input'));
      [...box.querySelectorAll('button')].find(b => b.textContent === 'Require 3.2.0 on every PC').click();
      return true; })()`);
    const shared = await until(() => t.eval(`(window.__log || []).find(x => x.type === 'shareUpdate') || null`), 3000);
    expect(!!shared && shared.note === 'faster scans' && !shared.version && !shared.url,
      'Require sends only the note: the version and link are this copy\'s own', shared);
    await t.eval(`(() => { [...document.querySelectorAll('#update button')].find(b => b.textContent === 'Take it back').click(); return true; })()`);
    const cleared = await until(() => t.eval(`(window.__log || []).some(x => x.type === 'clearUpdate') || null`), 3000);
    expect(!!cleared, 'the required version can be taken back');
    await t.eval(`(() => {
      const base = window.__pending;
      window.__state = () => { const st = base(); st.update = Object.assign({}, st.update, { installed: '3.2.0', pending: false, fromStore: false }); return st; };
      document.getElementById('muteBtn').click();
      [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click();
      return true; })()`);
    const unp = await until(() => t.eval(`(() => { const x = document.getElementById('update').textContent; return /loaded unpacked/.test(x) ? x : null; })()`), 3000);
    const unpButtons = await t.eval(`[...document.querySelectorAll('#update button')].map(b => b.textContent)`);
    expect(!!unp && /Only a PC that runs Seat Tracker from the Chrome Web Store can require a version/.test(unp)
      && !unpButtons.some(b => /^(Update now|Require )/.test(b)), 'an unpacked copy can neither update itself nor require a version', unpButtons);
    await t.eval(`(() => { window.__state = window.__pending; return true; })()`);

    /* A REQUIRED UPDATE: the database refuses this PC, so the popup shows only how to update */
    await t.eval(`(() => {
      const base = window.__state;
      window.__unblocked = base;
      window.__state = () => { const st = base();
        st.update = Object.assign({}, st.update, { blocked: { version: '3.1.0', url: ${JSON.stringify(STORE)}, note: 'fixes the viagogo listings', have: '3.0.0', since: Date.now(), fromStore: true } });
        return st; };
      document.getElementById('muteBtn').click();
      [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click();
      return true; })()`);
    const req = await until(() => t.eval(`(() => { const b = document.querySelector('#blocked .upreq'); return b ? b.textContent : null; })()`), 3000);
    expect(!!req && /Update required/.test(req) && /requires Seat Tracker 3\.1\.0; this PC runs 3\.0\.0/.test(req) && /does nothing for the team/.test(req)
      && /Update now/.test(req) && /Check again/.test(req) && !/zip|Reload Seat Tracker/i.test(req),
      'blocked: the Update required card, with the versions and Update now', req);
    const hiddenMain = await t.eval(`document.getElementById('main').hidden && document.getElementById('scanBtn').hidden`);
    expect(hiddenMain === true, 'and nothing else: the panel and the scan button are gone');
    console.log('  screenshot:', await t.shot('popup-update-required.png'));
    await t.eval(`(() => {
      const base = window.__unblocked;
      window.__state = () => { const st = base();
        st.update = Object.assign({}, st.update, { blocked: { version: '3.1.0', url: ${JSON.stringify(STORE)}, note: '', have: '3.0.0', since: Date.now(), fromStore: false } });
        return st; };
      document.getElementById('muteBtn').click();
      [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click();
      return true; })()`);
    const req2 = await until(() => t.eval(`(() => { const b = document.querySelector('#blocked .upreq'); return b && /loaded unpacked/.test(b.textContent) ? b.textContent : null; })()`), 3000);
    expect(!!req2 && !/Update now/.test(req2) && /remove this old copy at chrome:\/\/extensions/.test(req2),
      'blocked and loaded unpacked: install the Store copy, then remove this one', req2);
    await t.eval(`(() => { [...document.querySelectorAll('#blocked button')].find(b => b.textContent === 'Open the Store page').click(); return true; })()`);
    const dl2 = await until(() => t.eval(`window.__opened.filter(u => /chromewebstore\.google\.com/.test(u)).length >= 2 || null`), 2000);
    expect(!!dl2, 'Open the Store page opens Seat Tracker in the Chrome Web Store');
    await t.eval(`(() => {
      window.__state = window.__unblocked;
      document.getElementById('muteBtn').click();
      [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click();
      return true; })()`);
    const back = await until(() => t.eval(`!document.getElementById('main').hidden || null`), 3000);
    expect(!!back, 'updated: the popup is back');

    /* Settings: old PCs can be taken off the list */
    await t.eval(`(() => {
      window.confirm = () => true;
      const base = window.__state;
      const day = 86400000;
      window.__state = () => { const st = base();
        st.devices = [{ id: 'pc1', name: 'Office', owner: 'Sam Rivers', lastSeen: Date.now(), online: true, thisPc: true, version: '7.4.0' },
          { id: 'pc2', name: 'Laptop', owner: 'Aldo', lastSeen: Date.now() - 3 * 3600000, online: false, thisPc: false, version: '7.4.0' },
          { id: 'pc3', name: 'Old desk', owner: 'Aldo', lastSeen: Date.now() - 40 * day, online: false, thisPc: false, version: '6.0.0' },
          { id: 'pc4', name: '', owner: 'Sam Rivers', lastSeen: Date.now() - 90 * day, online: false, thisPc: false, version: '' }];
        return st; };
      document.getElementById('updateBox').open = false;
      document.getElementById('settingsBox').open = true;
      document.getElementById('muteBtn').click();
      return true; })()`);
    await t.eval(`(() => { [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click(); return true; })()`);
    const devs = await until(() => t.eval(`(() => { const rows = [...document.querySelectorAll('#settings .device-row')]; return rows.length === 4 ? rows.map(r => r.textContent + (r.querySelector('.device-x') ? ' [x]' : '')) : null; })()`), 3000);
    expect(!!devs && !/\[x\]/.test(devs[0]) && devs.slice(1).every(r => /\[x\]/.test(r)) && /unnamed PC/.test(devs[3]),
      'every PC but this one (and any online) has a × to take it off', devs);
    const sweepText = await t.eval(`([...document.querySelectorAll('#settings button')].find(b => /not seen for 30 days/.test(b.textContent)) || {}).textContent || ''`);
    expect(sweepText === 'Remove 2 not seen for 30 days', 'one button takes off every PC not seen for 30 days', sweepText);
    await t.eval(`(() => { [...document.querySelectorAll('#settings button')].find(b => /not seen for 30 days/.test(b.textContent)).click(); return true; })()`);
    const swept = await until(() => t.eval(`(() => { const m = (window.__log || []).find(x => x.type === 'deleteDevices'); return m ? m.ids.join(',') : null; })()`), 3000);
    expect(swept === 'pc3,pc4', 'it sends only the two old ones', swept);
    await t.eval(`(() => { window.__log = []; [...document.querySelectorAll('#settings .device-x')][0].click(); return true; })()`);
    const oneDev = await until(() => t.eval(`(() => { const m = (window.__log || []).find(x => x.type === 'deleteDevices'); return m ? m.ids.join(',') : null; })()`), 3000);
    expect(oneDev === 'pc2', '× takes off that one PC', oneDev);
    await t.eval(`(() => { document.getElementById('settingsBox').scrollIntoView(); return true; })()`);
    await sleep(200);
    console.log('  screenshot:', await t.shot('popup-devices.png'));

    /* Settings: the viagogo score (team). Each field saves only itself, so a
     * second change never puts back the first one's old value (the worker
     * deep-merges it into the team's vgScore) */
    await t.eval(`window.__log = []`);
    const vgFields = await t.eval(`(() => {
      const head = [...document.querySelectorAll('#settings .set-title')].find(h => h.textContent.trim() === 'viagogo score');
      const grp = head && head.closest('.set-group');
      /* the % boxes are text boxes (ui.decimalInput): a comma typed in one is a dot */
      const ins = grp ? [...grp.querySelectorAll('input[type=number], input[inputmode=decimal]')] : [];
      if (ins.length !== 5) return null;
      const set = (i, v) => { i.value = v; i.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: v.slice(-1) })); i.dispatchEvent(new Event('change', { bubbles: true })); };
      const shown = ins.map(i => i.value);
      set(ins[0], '20'); set(ins[1], '12,5'); set(ins[3], '30');
      return shown; })()`);
    expect(!!vgFields && vgFields.join(',') === '25,10,8,8,6', 'the viagogo score block shows the defaults (margin %, cut %, three weights)', vgFields);
    const vgSaved = await until(() => t.eval(`(() => { const m = (window.__log || []).filter(x => x.type === 'saveSettings' && x.changes && x.changes.vgScore); return m.length === 3 ? JSON.stringify(m.map(x => x.changes.vgScore)) : null; })()`), 3000);
    expect(vgSaved === '[{"margin":0.2},{"cut":0.125},{"adjDemand":20}]',
      'the percentages are saved as fractions, a weight is held to 0-20, and each save sends only its own field', vgSaved);

    /* Shared tickets (bought with Alex): the double-sale alarm for a listing
     * of mine and one of Alex's, the Shared pill, and Done on Alex's */
    await t.eval(`(() => {
      window.confirm = q => { window.__asked = q; return true; };
      const base = window.__state;
      window.__state = () => { const st = base();
        st.listings[0].shared = { with: ['Alex'] };
        /* 2 of its 6 tickets are sold for Ana (background.js buildState: part, forTag) */
        st.listings[0].part = { total: 6, ownUnits: 4, own: 4 / 6, parts: [{ who: { user: 'u-ana' }, key: 'u-ana', units: 2, frac: 2 / 6 }] };
        st.listings[0].forTag = 'for Ana';
        st.vital = { tickets: 1, groups: [
          { key: 'sh:77', market: 'stubhub', listingName: 'StubHub listing 77', status: 'Active', where: 'Kosova - Austria · Sun 4 Oct 18:00',
            url: '', mine: true, ownerName: '', shared: true, items: [{ key: 'takeoff:t1:sh:77', ticketId: 't1', seat: 'E106 row 5 seat 1', sold: 'sold on viagogo (sale 7001)', maybe: false }] },
          { key: 'A1', market: 'viagogo', listingName: 'Alex\\'s viagogo listing A1', status: 'Active', where: 'Kosova - Austria · Sun 4 Oct 18:00',
            url: '', mine: false, ownerName: 'Alex', shared: true, items: [{ key: 'takeoff:t1:A1', ticketId: 't1', seat: 'E106 row 5 seat 1', sold: 'sold on viagogo (sale 7001)', maybe: false }] }] };
        return st; };
      document.getElementById('settingsBox').open = false;
      for (const x of document.querySelectorAll('#listings, #viewswitch')) x.hidden = false;
      document.getElementById('muteBtn').click();
      return true; })()`);
    await t.eval(`(() => { [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click(); return true; })()`);
    const vit = await until(() => t.eval(`(() => { const g = [...document.querySelectorAll('#vital .vital-grp')]; return g.length === 2 ? g.map(x => ({ text: x.innerText.replace(/\\s+/g, ' '), link: [...x.querySelectorAll('button')].some(b => /viagogo listing/.test(b.textContent)) })) : null; })()`), 3000);
    expect(!!vit && /^Take it off StubHub listing 77 \(Active\)/.test(vit[0].text) && /shared tickets/.test(vit[0].text),
      'mine: take it off, and it is shared', vit && vit[0]);
    expect(!!vit && /^Call Alex: it must come off Alex's viagogo listing A1 \(Active\)/.test(vit[1].text) && !vit[1].link,
      'Alex\'s: call Alex, no viagogo link (it opens only for Alex)', vit && vit[1]);
    await t.eval('window.__t.press("#viewswitch button", "Listings")');
    const pill = await until(() => t.eval(`(() => { const p = document.querySelector('#listings .pill.shared'); return p ? p.textContent + ' | ' + p.title : null; })()`), 3000);
    expect(!!pill && /^Shared \| Tickets shared with Alex\./.test(pill), 'a listing holding shared tickets says so', pill);
    const forPill = await t.eval(`(() => { const p = document.querySelector('#listings .pill.for-other'); return p ? p.textContent + ' | ' + p.title : null; })()`);
    expect(!!forPill && /^for Ana \| 2 tickets of these are sold for Ana: their money is theirs/.test(forPill), 'a listing selling tickets for Ana says so', forPill);
    const forSums = await t.eval('[...document.querySelectorAll("#listings .group-sum")].map(n => n.innerText.replace(/\\s+/g, " "))');
    expect(forSums.some(x => /^3 listings · 16 tickets\b/.test(x) && x.includes('+ 2 tickets for others')), 'and its group counts your tickets (18 less Ana\'s 2), hers apart', forSums);
    await t.eval(`(() => { window.__log = []; [...document.querySelectorAll('#vital .vital-grp')][1].querySelector('button.primary').click(); return true; })()`);
    const off = await until(() => t.eval(`(window.__log || []).find(x => x.type === 'takenOff') || null`), 3000);
    expect(!!off && off.listingId === 'A1' && off.ticketIds.join() === 't1', 'anyone may press Done on Alex\'s listing', off);
    const askedAlex = await t.eval('window.__asked || ""');
    expect(/^Did Alex take it off Alex's viagogo listing A1\?/.test(askedAlex) && /for everyone\.$/.test(askedAlex), 'asking whether Alex took it down', askedAlex);
    await t.eval(`(() => { document.getElementById('vital').scrollIntoView(); return true; })()`);
    await sleep(200);
    console.log('  screenshot:', await t.shot('popup-shared.png'));
    expect(t.errors.length === 0, 'nothing thrown', t.errors);

    /* What's new (docs/plans/whats-new-and-notes.md §5): the newest version in Updates, and "Updated to …" once */
    console.log('\n== What\'s new');
    await t.eval(`(() => { window.__seen = '7.17.0'; window.__sent = []; document.getElementById('updateBox').open = true; document.getElementById('muteBtn').click(); return true; })()`);
    await t.eval(`(() => { [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click(); return true; })()`);
    const wnLine = await until(() => t.eval(`(() => { const b = document.getElementById('whatsNewLine'); return b && !b.hidden ? b.textContent : null; })()`), 3000);
    expect(!!wnLine && /Updated to 7\.18\.0/.test(wnLine) && /What's new/.test(wnLine), 'a newer copy than the last one shown says "Updated to 7.18.0 · What\'s new"', wnLine);
    const wnCard = await t.eval(`(() => { const c = document.querySelector('#update .wn-card'); return c ? c.textContent : null; })()`);
    expect(!!wnCard && /What's new · Extension 7\.18\.0 · 15 Dec/.test(wnCard) && /ExtensionA margin box in the drawer\. · by Ergi/.test(wnCard)
      && /DatabaseNotes tables\./.test(wnCard) && /Fixed from Notes/.test(wnCard) && /Labels overlap/.test(wnCard) && !/Notes button/.test(wnCard),
      'Updates shows the extension\'s newest version: each change with where and who, and the bugs fixed in it', wnCard);
    const wnAll = await t.eval(`(() => { const a = [...document.querySelectorAll('#update .wn-card a')].find(x => x.textContent === 'All changes'); return a ? a.getAttribute('href') : null; })()`);
    expect(!!wnAll && wnAll.endsWith('help/help.html#whats-new'), 'All changes goes to the help page\'s What\'s new', wnAll);
    await t.eval(`(() => { [...document.querySelectorAll('#whatsNewLine button')].find(b => b.textContent === "What's new").click(); return true; })()`);
    const wnGone = await until(() => t.eval(`document.getElementById('whatsNewLine').hidden || null`), 3000);
    const wnSent = await t.eval(`window.__sent.map(m => m.type + (m.path ? ':' + m.path : ''))`);
    expect(!!wnGone && wnSent.includes('seenWhatsNew') && wnSent.includes('openPage:help/help.html#whats-new'),
      'pressing it opens What\'s new and the line goes for good', wnSent);
    await t.eval(`(() => { window.__seen = null; document.getElementById('muteBtn').click(); return true; })()`);
    await t.eval(`(() => { [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click(); return true; })()`);
    await sleep(300);
    expect(await t.eval(`document.getElementById('whatsNewLine').hidden`), 'nothing shown yet (a first install): no line');
    await t.eval(`(() => { window.__seen = '7.17.0'; document.getElementById('muteBtn').click(); return true; })()`);
    await t.eval(`(() => { [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click(); return true; })()`);
    const wnBack = await until(() => t.eval(`document.getElementById('whatsNewLine').hidden ? null : true`), 3000);
    expect(!!wnBack, 'after another update, it shows again', await t.eval(`({ seen: window.__seen, menu: document.getElementById('muteMenu').textContent, line: document.getElementById('whatsNewLine').outerHTML })`));
    await t.eval(`(() => { [...document.querySelectorAll('#whatsNewLine button')].find(b => b.textContent === '×').click(); return true; })()`);
    expect(!!(await until(() => t.eval(`document.getElementById('whatsNewLine').hidden && window.__seen === '7.18.0' || null`), 3000)),
      '× puts it away for good too', await t.eval(`({ seen: window.__seen, hidden: document.getElementById('whatsNewLine').hidden, html: document.getElementById('whatsNewLine').outerHTML, sent: window.__sent.map(m => m.type).slice(-5) })`));
    await t.eval(`(() => { window.__seen = undefined; return true; })()`);

    /* the platform filter (docs/plans/stubhub.md phase 3): once a StubHub listing is there */
    console.log('\n== viagogo and StubHub listings');
    await t.eval(`(() => {
      const base2 = window.__state;
      window.__state = () => { const st = base2();
        st.listings.push(Object.assign({}, st.listings[0], { id: 'sh:5551', market: 'stubhub', section: 'E105', code: 'E105', shared: null, part: null, forTag: '', sales: [], reservations: [] }));
        return st; };
      document.getElementById('muteBtn').click();
      return true; })()`);
    await t.eval(`(() => { [...document.querySelectorAll('#muteMenu button')].find(b => b.textContent === '30 min').click(); return true; })()`);
    const plats = await until(() => t.eval(`(() => { const b = [...document.querySelectorAll('#listings .plat-chips button')].map(n => n.textContent); return b.length ? b : null; })()`), 3000);
    expect(!!plats && plats.join() === 'All 6,viagogo 5,StubHub 1', 'All / viagogo / StubHub, with their counts', plats);
    const shPill = await t.eval(`(() => { const p = document.querySelector('#listings .pill.market-sh'); return p ? p.textContent : null; })()`);
    expect(shPill === 'SH', 'a StubHub listing carries the SH chip', shPill);
    await t.eval('window.__t.press("#listings .plat-chips button", "StubHub 1")');
    await sleep(150);
    const shCards = await t.eval('window.__t.cards()');
    expect(shCards.length === 1 && /SH E105/.test(shCards[0]), 'StubHub: only its listing', shCards);
    await t.eval('window.__t.press("#listings .plat-chips button", "All 6")');
    await sleep(150);
    expect((await t.eval('window.__t.cards()')).length === 6, 'All brings every listing back');
    expect(t.errors.length === 0, 'nothing thrown', t.errors);

    console.log(failures ? `\n✗ ${failures} check(s) failed · ${Math.round((Date.now() - t0) / 1000)} s`
      : `\n✓ all popup checks passed · ${Math.round((Date.now() - t0) / 1000)} s`);
  } finally {
    b.close();
  }
  process.exit(failures ? 1 : 0);
})();
