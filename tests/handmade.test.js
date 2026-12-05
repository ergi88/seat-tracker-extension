/* Run with:  node --test tests/
 *
 * Events with no ticket site (docs/plans/events-venues.md, phase 1), in the
 * service worker: a hand-made event is never scanned, swept or timed, takes
 * no requests, takes lots; Delete says what is still on an event; New event
 * writes what the database expects; a ticket-site event gets its venue and
 * its local day and time; phase 3: a hand-made event merged into a
 * ticket-site event (the question, Merge, Back, Keep apart).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

/* the whole service worker in one context, exactly as worker.test.js loads it */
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
const Remote = vm.runInContext('Remote', W);

const VENUE = {
  id: 'air-albania', name: 'Air Albania Stadium', city: 'Tirana', country: 'AL', tz: 'Europe/Tirane', kind: 'stadium',
  aliases: ['AIR ALBANIA STADIUM', 'Arena Kombëtare'], sections: [{ code: 'N101', name: 'North lower' }, { code: 'N102', name: '' }]
};
const HAND = {
  key: 'ev:e1', num: 31, site: null, siteId: null, title: 'Albania vs Serbia', date: '25.03.2027 20:45',
  sectors: [], extra: {}, cats: {}, autoMin: null, venueId: 'air-albania', kind: 'football',
  details: { home: 'Albania', away: 'Serbia' }, titleAuto: true, startsOn: '2027-03-25', startsTime: '20:45',
  status: 'scheduled', links: [{ market: 'viagogo', id: '159000001', url: '' }], ticketUrl: 'https://fshf.org/bileta', faceCurrency: 'EUR', notes: ''
};
const SITE_EV = {
  /* eBileta's title carries the day, time and venue (SK.util.splitEventTitle) */
  key: 'ebileta:2153', num: 4, site: 'ebileta', siteId: '2153', title: 'Shqiperi - Serbi - August 26, 2026, 8:45 PM - AIR ALBANIA STADIUM', date: '',
  sectors: [{ id: '70', code: 'E106', name: 'E106' }], extra: {},
  cats: {}, autoMin: null, venueId: null, kind: 'other', details: {}, startsOn: '', startsTime: '', status: 'scheduled', links: []
};

/* a model() as bg/store.js builds it: events decorated with their venue */
function fakeModel(over) {
  const m = Object.assign({
    meId: 'u1', me: { id: 'u1' }, team: {}, profiles: {}, requests: [], state: {}, scanMeta: {}, health: {}, scans: {},
    listings: {}, sales: {}, purchases: {}, accounts: { a1: { id: 'a1', userId: 'u1', email: 'a@b.c' } }, fx: {},
    leases: {}, devices: [], device: { id: 'pc', name: 'PC' }, catalog: {}, catalogSites: {},
    events: { [HAND.key]: structuredClone(HAND), [SITE_EV.key]: structuredClone(SITE_EV) },
    venues: { [VENUE.id]: structuredClone(VENUE) }
  }, over || {});
  SK.events.withVenues(m.events, m.venues);
  m.settingsFor = () => SK.settings.normalize({});
  m.settings = m.settingsFor('u1');
  return m;
}

/* swap the worker's model() and Remote methods for one test */
async function withWorker(m, stubs, fn) {
  const was = { model: W.model, updateBadge: W.updateBadge };
  const old = {};
  W.model = async () => m;
  W.updateBadge = async () => {};
  for (const [k, v] of Object.entries(stubs)) { old[k] = Remote[k]; Remote[k] = v; }
  try { return await fn(); } finally {
    Object.assign(W, was);
    Object.assign(Remote, old);
  }
}

test('a hand-made event is never swept or auto-checked, whatever the team says', () => {
  const ev = fakeModel().events[HAND.key];
  assert.equal(W.sweepMinutesOf(ev, { sweepMin: 15 }), 0);
  assert.equal(W.sweepMinutesOf(Object.assign({}, ev, { extra: { sweepMin: 5 } }), {}), 0, 'not even when the event asks for it');
  assert.equal(W.autoMinutesOf(ev, { autoMin: 2 }), 0);
  assert.equal(W.autoMinutesOf({ key: 'ebileta:1', site: 'ebileta', autoMin: null }, { autoMin: 2 }), 2, 'a ticket-site event as before');
  assert.equal(W.eventUrlOf(ev), 'https://fshf.org/bileta', 'its page is its original ticket link');
});

test('a hand-made event is never scanned: no adapter, no scan written', async () => {
  const m = fakeModel();
  let wrote = 0;
  await withWorker(m, { saveScans: async () => { wrote++; }, pull: async () => ({}) }, async () => {
    const ev = await W.ensureEvent(HAND.key, { force: true });
    assert.deepEqual(ev.sectors.map(s => s.code), ['N101', 'N102'], 'its sectors are its venue\'s sections');
    const res = await W.doScanEvent(HAND.key, 'all', {});
    assert.equal(res.scanned, 0);
    assert.match(res.skipped, /no ticket site/);
    assert.equal(JSON.stringify(await W.checkOpenSectors(HAND.key)), '{"opened":[]}');
    assert.equal(JSON.stringify(await W.sweepSectors(HAND.key, { force: true })), '{"swept":0}');
  });
  assert.equal(wrote, 0);
});

test('a hand-made event takes no requests', async () => {
  await withWorker(fakeModel(), { insertRequest: async () => { throw new Error('should not get here'); } }, async () => {
    await assert.rejects(W.addRequest({ eventKey: HAND.key, sec: 'N101', qty: 2 }, 'u1'), /no ticket site/);
  });
});

test('a lot on a hand-made event is saved, with where it was bought', async () => {
  const m = fakeModel({ purchases: { p0: { id: 'p0', userId: 'u1', boughtFrom: 'ticketmaster', boughtOn: '2026-11-01', eventKey: SITE_EV.key, accountId: 'a1', qty: 1 } } });
  let rows = null;
  await withWorker(m, { insertPurchases: async r => { rows = r; return []; } }, async () => {
    await W.savePurchases([{ accountId: 'a1', eventKey: HAND.key, sectorId: 'N101', qty: 2, price: 80, currency: 'EUR' }], 'u1');
    assert.equal(rows[0].event_key, HAND.key);
    assert.equal(rows[0].sector_id, 'N101');
    assert.equal(rows[0].bought_from, 'ticketmaster', 'no ticket site: the last seller you used');
    await W.savePurchases([{ accountId: 'a1', eventKey: SITE_EV.key, qty: 1, price: 10, currency: 'ALL' }], 'u1');
    assert.equal(rows[0].bought_from, 'ebileta', 'a ticket-site event: its site');
    await W.savePurchases([{ accountId: 'a1', eventKey: HAND.key, qty: 1, boughtFrom: 'Club shop' }], 'u1');
    assert.equal(rows[0].bought_from, 'Club shop', 'what the form says wins');
    await assert.rejects(W.savePurchases([{ accountId: 'a1', eventKey: 'ev:gone', qty: 1 }], 'u1'), /Pick the event first/);
  });
});

test('Delete says what is still on the event, and offers Archive', async () => {
  const answer = { deleted: false, reason: 'in_use', counts: { requests: 0, lots: 2, listings: 3, sales: 0 }, by: ['Ardit', 'Ergi'] };
  await withWorker(fakeModel(), { deleteEvent: async () => answer }, async () => {
    const res = await W.forgetEvent(HAND.key);
    assert.equal(res.deleted, false);
    assert.equal(SK.events.inUseText(res), 'Can\'t delete: 2 lots and 3 listings are on it (Ardit, Ergi). Archive it instead: that hides it for you only.');
  });
  await withWorker(fakeModel(), { deleteEvent: async () => ({ deleted: true }) }, async () => {
    const res = await W.forgetEvent(HAND.key);
    assert.equal(res.deleted, true);
  });
});

test('New event writes what the database checks for', async () => {
  let row = null;
  await withWorker(fakeModel(), { pull: async () => ({}), linkEventItems: async () => null, createEvent: async r => { row = r; return Object.assign({ num: 32 }, SK.events.eventFromRow(r), { key: r.key, title: r.title }); } }, async () => {
    const out = await W.createEvent({
      kind: 'concert', details: { artist: 'Dua Lipa', tour: 'Radical Optimism' }, titleAuto: true, title: '',
      venueId: 'air-albania', startsOn: '2027-06-12', startsTime: '', status: 'scheduled',
      viagogo: ['https://www.viagogo.com/Concert-Tickets/Dua-Lipa/E-159111222'], stubhub: [], ticketUrl: '', faceCurrency: 'eur', notes: ''
    }, 'u1');
    assert.match(row.key, /^ev:/);
    assert.equal(row.site, null);
    assert.equal(row.site_id, null);
    assert.equal(row.title, 'Dua Lipa · Radical Optimism', 'built from the fields');
    assert.equal(row.date, '12.06.2027', 'the date text every reader of events.date knows');
    assert.equal(row.starts_time, null, 'no time: TBA');
    assert.equal(row.venue_id, 'air-albania');
    assert.equal(row.face_currency, 'EUR');
    assert.deepEqual(JSON.parse(JSON.stringify(row.links)), [{ market: 'viagogo', id: '159111222', url: 'https://www.viagogo.com/Concert-Tickets/Dua-Lipa/E-159111222' }]);
    assert.equal(row.extra.info.venue, 'Air Albania Stadium');
    assert.ok(out.warnings.includes('No StubHub link.'));
    await assert.rejects(W.createEvent({ kind: 'football', details: { home: 'Albania', away: 'Serbia' }, titleAuto: true, venueId: 'air-albania', startsOn: '2027-03-25', startsTime: '20:45', viagogo: [], stubhub: [] }, 'u1'),
      /#31 Albania vs Serbia is already at this venue on that day and time/, 'the same venue, day and time is refused before the database does');
    await assert.rejects(W.createEvent({ kind: 'other', title: 'Gala', venueId: 'air-albania', startsOn: '2027-04-01', viagogo: ['159000001'], stubhub: [] }, 'u1'),
      /viagogo event 159000001 is already on #31 Albania vs Serbia/);
  });
});

test('phase 2: a new viagogo link asks first when something would move; Link and save writes, then moves', async () => {
  const calls = [];
  const counts = { mine: { lots: 1, listings: 2, sales: 0 }, team: { lots: 0, listings: 1, sales: 0 }, market: { lastSales: 3, scans: 0, days: 0 },
    from: [{ key: 'ebileta:2153', num: 4, title: 'Shqiperi - Serbi', n: 2 }], total: 7 };
  let wrote = null;
  const stubs = {
    pull: async () => ({}),
    linkEventItems: async (key, apply, purchases, ids) => { calls.push({ key, apply, purchases, ids }); return apply ? Object.assign({}, counts, { applied: true }) : counts; },
    createEvent: async r => { wrote = r; return Object.assign({ num: 33 }, SK.events.eventFromRow(r), { key: r.key, title: r.title }); },
    patchEvent: async (k, c) => { wrote = c; return Object.assign({ key: k, num: 31, title: 'Albania vs Serbia' }, SK.events.eventFromRow(c)); }
  };
  const fields = { kind: 'other', title: 'Gala', venueId: 'air-albania', startsOn: '2027-04-01', viagogo: ['159000077'], stubhub: [] };
  await withWorker(fakeModel(), stubs, async () => {
    const ask = await W.createEvent(fields, 'u1', { purchases: ['p9'] });
    assert.ok(ask.confirm && !wrote, 'nothing written yet');
    assert.match(ask.text, /^Moving onto the new event Gala: your 1 lot and 2 listings; 1 listing of a teammate; 3 last sales. 2 of them were on #4 Shqiperi - Serbi.$/);
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { key: calls[0].key, apply: false, purchases: ['p9'], ids: ['159000077'] });
    const done = await W.createEvent(fields, 'u1', { confirmed: true, purchases: ['p9'] });
    assert.ok(wrote && done.event.num === 33 && done.moved.total === 7);
    assert.equal(calls.length, 2, 'Link and save: no second question');
    assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), { key: wrote.key, apply: true, purchases: ['p9'] }, 'moved onto the event just written, by its own links');

    /* Edit: only a link it did not have asks */
    calls.length = 0; wrote = null;
    const hand = { kind: 'football', details: { home: 'Albania', away: 'Serbia' }, titleAuto: true, venueId: 'air-albania', startsOn: '2027-03-25', startsTime: '20:45', stubhub: [] };
    await W.updateEventInfo(HAND.key, Object.assign({ viagogo: ['159000001'], notes: 'gate 3' }, hand), 'u1');
    assert.equal(calls.length, 0, 'the same links: nothing asked, nothing moved');
    assert.ok(wrote);
    const asked = await W.updateEventInfo(HAND.key, Object.assign({ viagogo: ['159000001', '159000002'] }, hand), 'u1');
    assert.match(asked.text, /^Moving onto #31 Albania vs Serbia: /);
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].ids)), ['159000001', '159000002'], 'counted for every link the form has');
    calls.length = 0;
    await W.updateEventInfo(HAND.key, Object.assign({ viagogo: [] }, hand), 'u1');
    assert.equal(calls.length, 0, 'a link taken away moves nothing back');
  });
  /* a database before phase 2 (no link_event_items): saved, nothing asked */
  wrote = null;
  await withWorker(fakeModel(), Object.assign({}, stubs, { linkEventItems: async () => null }), async () => {
    const out = await W.createEvent(fields, 'u1');
    assert.ok(out.event && wrote && out.moved === null);
  });
});

test('phase 3: Add ticket-site link loads the site event, asks with the database\'s dry run, then merges; Back takes a new one away again', async () => {
  const m = fakeModel();
  const calls = [];
  let deleted = null;
  const stubs = {
    pull: async opts => { calls.push(['pull', !!(opts && opts.full)]); return {}; },
    mergeIntoSiteEvent: async (from, into, dry) => {
      calls.push(['merge', from, into, !!dry]);
      return dry ? { merged: false, dry: true, key: into, num: 31, own: false, counts: { lots: 2, listings: 1, sales: 0 } } : { merged: true, key: into, num: 31, moved: { lots: 2, listings: 1, sales: 0 } };
    },
    deleteEvent: async k => { deleted = k; return { deleted: true }; }
  };
  const was = { registerFromUrl: W.registerFromUrl, ensureEvent: W.ensureEvent };
  let loaded = null;
  W.registerFromUrl = async url => {
    loaded = url;
    m.events['ebileta:2200'] = Object.assign(structuredClone(SITE_EV), { key: 'ebileta:2200', num: 40, siteId: '2200', title: 'Shqiperi - Serbi' });
    return m.events['ebileta:2200'];
  };
  W.ensureEvent = async () => ({});
  try {
    await withWorker(m, stubs, async () => {
      const ask = await W.mergePreview(HAND.key, { url: ' https://www.ebileta.al/event/2200 ' });
      assert.equal(loaded, 'https://www.ebileta.al/event/2200');
      assert.deepEqual(JSON.parse(JSON.stringify(ask.into)), { key: 'ebileta:2200', num: 40, title: 'Shqiperi - Serbi', siteLabel: 'eBileta' });
      assert.equal(ask.created, true, 'the site event was added for this question');
      assert.equal(ask.text, 'Make #31 Albania vs Serbia the eBileta event Shqiperi - Serbi? Everything on it stays with it: 2 lots and 1 listing (the whole team\'s). It keeps #31. Then it can have requests and seat scans.');
      assert.deepEqual(calls.filter(c => c[0] === 'merge'), [['merge', HAND.key, 'ebileta:2200', true]], 'only the dry run: nothing merged yet');

      /* Back: the site event loaded only for the question goes again; one tracked before stays */
      assert.equal((await W.mergeBack('ebileta:2200', true)).removed, true);
      assert.equal(deleted, 'ebileta:2200');
      deleted = null;
      assert.equal((await W.mergeBack(SITE_EV.key, false)).removed, false);
      assert.equal(deleted, null);

      /* "Is this #31?" on a site event already tracked: no link to load */
      loaded = null;
      const ask2 = await W.mergePreview(HAND.key, { into: SITE_EV.key });
      assert.equal(loaded, null);
      assert.equal(ask2.created, false);

      calls.length = 0;
      const done = await W.mergeEvents(HAND.key, 'ebileta:2200');
      assert.deepEqual(calls[0], ['merge', HAND.key, 'ebileta:2200', false]);
      assert.ok(calls.some(c => c[0] === 'pull' && c[1] === true), 'a full pull brings the merged event and drops the hand-made one');
      assert.equal(done.text, '#31 is now the eBileta event Shqiperi - Serbi: requests and seat scans work on it.');

      await assert.rejects(W.mergePreview(SITE_EV.key, { into: 'ebileta:2200' }), /Only an event with no ticket site/);
      await assert.rejects(W.mergePreview(HAND.key, { into: HAND.key }), /Pick an event that has a ticket site/);
      await assert.rejects(W.mergePreview(HAND.key, {}), /Paste the event's link on/);
    });
    await withWorker(m, Object.assign({}, stubs, { mergeIntoSiteEvent: async () => ({ merged: false, reason: 'gone' }) }), async () => {
      await assert.rejects(W.mergeEvents(HAND.key, SITE_EV.key), /One of the two events no longer exists/);
    });
  } finally {
    Object.assign(W, was);
  }
});

test('phase 3: Keep apart is remembered on the site event, for the whole team; a day gone by asks no more', async () => {
  let patched = null;
  await withWorker(fakeModel(), { pull: async () => ({}), patchEvent: async (k, c) => { patched = { k, c }; return {}; } }, async () => {
    assert.equal((await W.keepApart(SITE_EV.key, HAND.key)).changed, true);
    assert.equal(patched.k, SITE_EV.key);
    assert.deepEqual(JSON.parse(JSON.stringify(patched.c.extra.apart)), [HAND.key]);
  });
  const m = fakeModel();
  m.events[SITE_EV.key].extra = { viagogo: { events: ['x'] }, apart: [HAND.key] };
  patched = null;
  await withWorker(m, { pull: async () => ({}), patchEvent: async (k, c) => { patched = { k, c }; return {}; } }, async () => {
    assert.equal((await W.keepApart(SITE_EV.key, HAND.key)).changed, false);
    assert.equal(patched, null, 'already kept apart: nothing written');
  });
  assert.equal(W.siteDayPast({ startsOn: '2020-01-01' }), true);
  assert.equal(W.siteDayPast({ startsOn: '2099-01-01' }), false);
  assert.equal(W.siteDayPast({ title: 'No day here' }), false, 'no day known: still asked');
});

test('Edit event info keeps a ticket-site event\'s own title, date and sectors', async () => {
  let changes = null;
  await withWorker(fakeModel(), { pull: async () => ({}), patchEvent: async (k, c) => { changes = c; return {}; } }, async () => {
    await W.updateEventInfo(SITE_EV.key, { kind: 'football', details: { home: 'Albania', away: 'Serbia' }, title: 'ignored', venueId: 'air-albania', startsOn: '2026-08-26', startsTime: '20:45', viagogo: [], stubhub: [] }, 'u1');
    assert.equal(changes.title, undefined);
    assert.equal(changes.date, undefined);
    assert.equal(changes.sectors, undefined);
    assert.equal(changes.venue_id, 'air-albania');
    assert.equal(changes.kind, 'football');
  });
});

test('a ticket-site event gets its venue, and its day and time while the slot is free', async () => {
  const m = fakeModel();
  let changes = null;
  await withWorker(m, { patchEvent: async (k, c) => { changes = c; return Object.assign({}, m.events[k]); } }, async () => {
    await W.placeSiteEvent(SITE_EV.key);
    assert.deepEqual(JSON.parse(JSON.stringify(changes)), { venue_id: 'air-albania', starts_on: '2026-08-26', starts_time: '20:45' }, 'matched by another spelling');
  });
  /* the slot is taken by another event: the venue alone */
  const busy = fakeModel();
  busy.events[HAND.key].startsOn = '2026-08-26';
  busy.events[HAND.key].startsTime = '20:45';
  await withWorker(busy, { patchEvent: async (k, c) => { changes = c; return {}; } }, async () => {
    await W.placeSiteEvent(SITE_EV.key);
    assert.deepEqual(JSON.parse(JSON.stringify(changes)), { venue_id: 'air-albania' });
  });
  /* an unknown venue is added with the site's spelling */
  const fresh = fakeModel({ venues: {} });
  let added = null;
  await withWorker(fresh, { insertVenue: async r => { added = r; return { id: r.id }; }, patchEvent: async (k, c) => { changes = c; return {}; } }, async () => {
    await W.placeSiteEvent(SITE_EV.key);
    assert.equal(added.name, 'Air Albania Stadium', 'the venue text the site gave, as the lists show it');
    assert.deepEqual(JSON.parse(JSON.stringify(added.aliases)), ['Air Albania Stadium']);
    assert.equal(changes.venue_id, added.id);
  });
  /* once placed, nothing more is written */
  const done = fakeModel();
  Object.assign(done.events[SITE_EV.key], { venueId: 'air-albania', startsOn: '2026-08-26' });
  changes = null;
  await withWorker(done, { patchEvent: async (k, c) => { changes = c; return {}; } }, async () => {
    assert.equal(await W.placeSiteEvent(SITE_EV.key), null);
    assert.equal(changes, null);
  });
});

test('a venue is deleted only while no event is at it', async () => {
  await withWorker(fakeModel(), { pull: async () => ({}), deleteVenue: async () => { throw new Error('should not get here'); } }, async () => {
    await assert.rejects(W.deleteVenue('air-albania'), /1 event is at Air Albania Stadium: #31 Albania vs Serbia/);
  });
});

test('the phone commands leave hand-made events out of scans and requests', () => {
  const src = fs.readFileSync(path.join(ROOT, 'bg/commands.js'), 'utf8');
  assert.ok(/purpose !== 'get' && !m\.events\[key\]\.site/.test(src), 'event=<n> of a hand-made event is refused for scan, prices, add, set');
  assert.ok(/SK\.events\.kindLabel\(ev\.kind\)/.test(src), 'the events list names its type instead of a site');
});
