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

test('a lot from the checkout: its face value and its fees apart, its Spent typed or at the rate', async () => {
  let rows = null;
  await withWorker(fakeModel(), { insertPurchases: async r => { rows = r; return []; } }, async () => {
    await W.savePurchases([{ accountId: 'a1', eventKey: SITE_EV.key, qty: 2, price: 1000, paid: 2096, currency: 'ALL' }], 'u1');
    assert.deepEqual([rows[0].price, rows[0].fees, rows[0].spent_all, rows[0].spent_auto], [1000, 96, 2096, true], 'in lek: the Spent is what was paid');
    await W.savePurchases([{ accountId: 'a1', eventKey: SITE_EV.key, qty: 2, price: 30, paid: 65.45, spentAll: 6400, currency: 'EUR' }], 'u1');
    assert.deepEqual([rows[0].price, rows[0].fees, rows[0].spent_all, rows[0].spent_auto], [30, 5.45, 6400, false], 'what the bank took, typed, beats any rate');
    await W.savePurchases([{ accountId: 'a1', eventKey: SITE_EV.key, qty: 1, price: 1048, currency: 'ALL' }], 'u1');
    assert.deepEqual([rows[0].price, rows[0].fees], [1048, 0], 'no total: no fees');
    await assert.rejects(W.savePurchases([{ accountId: 'a1', eventKey: SITE_EV.key, qty: 2, price: 30, paid: 50, currency: 'EUR' }], 'u1'), /less than the face value/);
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

/* posttick's newer titles end in the city alone: both Düsseldorf shows say
 * "Düsseldorf - Germany", 4 January at Mitsubishi Electric Halle and 5
 * January at Tonhalle. The page names the hall (extra.hall, from its
 * schema.org location), and the event waits for it before it is placed. */
test('a posttick event is placed at the hall its page names, once loaded, never at the city its title ends in', async () => {
  const title = 'Max Amini - 01/05/2027 17:00 - Düsseldorf - Germany';
  const date = '2027-01-05 17:00';
  assert.equal(W.withInfo({}, title, date).info.venue, 'Düsseldorf, Germany', 'not loaded yet: the title\'s');
  assert.equal(W.withInfo({ hall: 'Tonhalle Düsseldorf' }, title, date).info.venue, 'Tonhalle Düsseldorf');
  assert.equal(W.withInfo({ hall: '' }, title, date).info.venue, 'Düsseldorf, Germany', 'a page that names no hall: the title\'s');
  assert.equal(W.withInfo({ hall: 'Tonhalle Düsseldorf' }, title, date, 'Somewhere').info.venue, 'Tonhalle Düsseldorf', 'over a hint too');

  const key = 'posttick:abstraction_media/2027_01_05_max_amini_tonhalle_duesseldorf';
  const MITSU = { id: 'mitsubishi-electric-halle', name: 'Mitsubishi Electric Halle', city: 'Düsseldorf', tz: 'Europe/Berlin', aliases: ['Mitsubishi Electric Halle'], sections: [] };
  /* the venue an older copy made from the 4 January show's title */
  const CITY = { id: 'vcity', name: 'Düsseldorf, Germany', aliases: ['Düsseldorf, Germany'], sections: [] };
  const m = fakeModel({ venues: { [MITSU.id]: MITSU, [CITY.id]: CITY } });
  m.events[key] = {
    key, num: 12, site: 'posttick', siteId: 'abstraction_media/2027_01_05_max_amini_tonhalle_duesseldorf', title, date,
    sectors: [], extra: W.withInfo({ path: 'events/c' }, title, date), cats: {}, autoMin: null, venueId: null,
    kind: 'other', details: {}, startsOn: '', startsTime: '', status: 'scheduled', links: []
  };
  SK.events.withVenues(m.events, m.venues);
  const writes = [];
  let added = null;
  const apply = async (k, c) => {
    writes.push(JSON.parse(JSON.stringify(c)));
    const e = m.events[k];
    if (c.title) e.title = c.title;
    if (c.extra) e.extra = c.extra;
    if (c.sectors) e.sectors = c.sectors;
    if (c.venue_id) e.venueId = c.venue_id;
    if (c.starts_on) { e.startsOn = c.starts_on; e.startsTime = c.starts_time || ''; }
    return Object.assign({}, e);
  };
  const site = SK.site('posttick');
  const load = site.loadEvent;
  site.loadEvent = async () => ({
    title, date, sectors: [{ id: '1. Parkett A', code: '1. Parkett A', name: '1. Parkett A', meta: { seats: 117 } }],
    extra: { path: 'events/c', hall: 'Tonhalle Düsseldorf' }, cats: {}
  });
  try {
    await withWorker(m, { patchEvent: apply, insertVenue: async r => { added = r; return { id: r.id }; }, pull: async () => ({}) }, async () => {
      assert.equal(await W.placeSiteEvent(key), null, 'tracked, not loaded yet: not placed by the title\'s city');
      assert.equal(writes.length, 0);
      /* the load reads the hall and places the event there */
      await W.ensureEvent(key, { force: true });
    });
  } finally { site.loadEvent = load; }
  assert.equal(writes[0].extra.info.venue, 'Tonhalle Düsseldorf', 'what the lists show');
  assert.equal(added && added.name, 'Tonhalle Düsseldorf', 'a venue of its own, not the city one the other show made');
  const placed = writes[writes.length - 1];
  assert.equal(placed.venue_id, added.id);
  assert.equal(placed.starts_on, '2027-01-05');
  assert.equal(placed.starts_time, '17:00');

  /* the 4 January show's hall finds the drawn venue by its name */
  assert.equal(SK.events.matchVenue('Mitsubishi Electric Halle - D.LIVE', [MITSU, CITY]).id, 'mitsubishi-electric-halle');
});

test('a venue is deleted only while no event is at it', async () => {
  await withWorker(fakeModel(), { pull: async () => ({}), deleteVenue: async () => { throw new Error('should not get here'); } }, async () => {
    await assert.rejects(W.deleteVenue('air-albania'), /1 event is at Air Albania Stadium: #31 Albania vs Serbia/);
  });
});

test('Shorten names: the database\'s preview, then the change with its sig and a full pull; a stale one pulls nothing', async () => {
  const calls = [];
  const pairs = [{ from: 'Section 101', to: '101', merge: false }];
  const stubs = {
    pull: async opts => { calls.push(['pull', !!(opts && opts.full)]); return {}; },
    renameVenueSections: async (id, dry, sig) => { calls.push(['rename', id, dry, sig || null]); return { dry, stale: sig === 'old', sig: 's1', pairs, counts: {} }; }
  };
  await withWorker(fakeModel(), stubs, async () => {
    const preview = await W.shortenVenue('air-albania', true);
    assert.equal(preview.sig, 's1');
    assert.deepEqual(calls, [['rename', 'air-albania', true, null]], 'a preview changes nothing and pulls nothing');
    calls.length = 0;
    await W.shortenVenue('air-albania', false, 'old');
    assert.deepEqual(calls, [['rename', 'air-albania', false, 'old']], 'stale: nothing moved, nothing to pull');
    calls.length = 0;
    await W.shortenVenue('air-albania', false, 's1');
    assert.deepEqual(calls, [['rename', 'air-albania', false, 's1'], ['pull', true]], 'done: a full pull brings everything that moved');
    await assert.rejects(W.shortenVenue('nowhere', true), /That venue no longer exists/);
  });
});

test('track <link>: a PC tracks the event and answers with its page\'s facts in one line (docs/plans/venue-maps.md §4a)', async () => {
  const Commands = vm.runInContext('Commands', W);
  const m = fakeModel();
  const was = { registerFromUrl: W.registerFromUrl, ensureEvent: W.ensureEvent };
  let asked = null, forced = null;
  W.registerFromUrl = async url => {
    asked = url;
    m.events['posttick:org/show'] = {
      key: 'posttick:org/show', num: 52, site: 'posttick', siteId: 'org/show', title: 'Max Amini - 05.01.2027 17:00 - Düsseldorf', date: '2027-01-05 17:00',
      sectors: [{ id: 'Rang A', code: 'Rang A' }, { id: 'Rang B', code: 'Rang B' }],
      extra: { path: 'events/c', workspaceKey: 'ws-1', eventKey: 'ev-1', region: 'eu', chartKey: 'ch-1', currency: '€', pagePrices: { 'CAT 1': 99 }, hall: 'Tonhalle Düsseldorf', sweepMin: 5 }
    };
    return m.events['posttick:org/show'];
  };
  W.ensureEvent = async (key, opts) => { forced = [key, !!(opts && opts.force)]; return m.events[key]; };
  try {
    await withWorker(m, {}, async () => {
      const a = await Commands.run('track https://posttick.com/events/c/org/show/en?_gl=1*abc ref=k7', 'u1');
      assert.equal(asked, 'https://posttick.com/events/c/org/show/en?_gl=1*abc', 'the link as sent, its own "?x=y" too');
      assert.deepEqual(forced, ['posttick:org/show', true], 'its page read now');
      assert.equal(a.title, 'Tracked · [52] Max Amini - 05.01.2027 17:00 - Düsseldorf');
      const lines = a.message.split('\n');
      assert.equal(lines[0], 'Tonhalle Düsseldorf · 2 sectors');
      const facts = JSON.parse(lines[lines.length - 1].replace(/^seat-tracker:/, ''));
      assert.deepEqual(facts, {
        ref: 'k7', key: 'posttick:org/show', site: 'posttick', siteId: 'org/show', num: 52, title: 'Max Amini - 05.01.2027 17:00 - Düsseldorf',
        date: '2027-01-05 17:00', sectors: 2,
        extra: { path: 'events/c', workspaceKey: 'ws-1', eventKey: 'ev-1', region: 'eu', chartKey: 'ch-1', currency: '€', pagePrices: { 'CAT 1': 99 }, hall: 'Tonhalle Düsseldorf' }
      }, 'only the page\'s facts, nothing of the team\'s own settings');
      assert.match((await Commands.run('track', 'u1')).message, /track needs an event link/);
      assert.match((await Commands.run('help', 'u1')).message, /track https:\/\/posttick\.com/);
    });
  } finally { Object.assign(W, was); }
});

test('the phone commands leave hand-made events out of scans and requests', () => {
  const src = fs.readFileSync(path.join(ROOT, 'bg/commands.js'), 'utf8');
  assert.ok(/purpose !== 'get' && !m\.events\[key\]\.site/.test(src), 'event=<n> of a hand-made event is refused for scan, prices, add, set');
  assert.ok(/SK\.events\.kindLabel\(ev\.kind\)/.test(src), 'the events list names its type instead of a site');
});

/* ---------------- listing score: what counts as a face value (docs/plans/listing-score.md 4.3) ---------------- */

test('a price learned from a lot is "learned", never the price list', () => {
  const m = fakeModel({ sectorPrices: { [SITE_EV.key]: { 70: { amount: 3000, currency: 'ALL', source: 'learned' } } } });
  const sec = m.events[SITE_EV.key].sectors[0];
  assert.equal(W.sectorPriceOf(m, m.events[SITE_EV.key], sec, 'u1').source, 'learned');
  m.sectorPrices[SITE_EV.key][70].source = 'typed';
  assert.equal(W.sectorPriceOf(m, m.events[SITE_EV.key], sec, 'u1').source, 'list');
  delete m.sectorPrices[SITE_EV.key][70].source;
  assert.equal(W.sectorPriceOf(m, m.events[SITE_EV.key], sec, 'u1').source, 'list', 'a row from before the column is typed');
});

test('a price typed in the drawer is saved as typed', async () => {
  const m = fakeModel({ sectorPrices: {} });
  const rows = [];
  await withWorker(m, { saveSectorPrice: async row => { rows.push(row); return row; } }, () =>
    W.setSectorPrice({ eventKey: SITE_EV.key, sectorId: '70', amount: 4500, currency: 'ALL' }));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, 'typed');
});

/* ---------------- listing score: Save for team (docs/plans/listing-score.md 6) ---------------- */

/* every write recorded, the model kept in step as the database would */
function pricesWorld(over, stubOver) {
  const m = fakeModel(Object.assign({ sectorPrices: {} }, over));
  const calls = [];
  const stubs = Object.assign({
    pull: async () => ({}),
    linkEventItems: async () => null,
    createEvent: async r => {
      calls.push(['createEvent', r]);
      const ev = Object.assign({ num: 40, sectors: [], extra: {}, cats: {} }, SK.events.eventFromRow(r), { key: r.key, title: r.title, site: null, siteId: null });
      m.events[r.key] = ev;
      SK.events.withVenues(m.events, m.venues);
      return ev;
    },
    patchVenue: async (id, row) => {
      calls.push(['patchVenue', id, row]);
      m.venues[id] = Object.assign({}, m.venues[id], { sections: row.sections });
      SK.events.withVenues(m.events, m.venues);
      return m.venues[id];
    },
    saveSectorPrice: async row => { calls.push(['saveSectorPrice', row]); (m.sectorPrices[row.event_key] = m.sectorPrices[row.event_key] || {})[row.sector_id] = row; return row; }
  }, stubOver || {});
  return { m, calls, stubs };
}
const DRAFT = { kind: 'football', details: { home: 'Albania', away: 'Belarus' }, titleAuto: true, title: '', venueId: 'air-albania', startsOn: '2027-05-01', startsTime: '20:45',
  status: 'scheduled', viagogo: ['https://www.viagogo.com/Sports-Tickets/x/E-161613999'], stubhub: [], ticketUrl: '', faceCurrency: '', notes: '' };
const pricesOf = calls => calls.filter(c => c[0] === 'saveSectorPrice').map(c => [c[1].sector_id, c[1].amount, c[1].currency, c[1].source]);

test('Save for team with no event: a hand-made event from the page, the venue\'s new sections, a price each', async () => {
  const { m, calls, stubs } = pricesWorld();
  const out = await withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: null, draft: DRAFT, vgEventId: '161613999', currency: 'EUR',
    prices: [{ label: 'N101', amount: 30 }, { label: 'VIP', amount: 120 }] }, 'u1'));
  const made = calls.filter(c => c[0] === 'createEvent');
  assert.equal(made.length, 1);
  assert.equal(made[0][1].links[0].id, '161613999', 'the event links this viagogo event');
  assert.equal(out.created, true);
  assert.equal(out.eventKey, made[0][1].key);
  assert.deepEqual([...out.added], ['VIP'], 'N101 is on the venue already');
  assert.deepEqual(calls.find(c => c[0] === 'patchVenue')[2].sections.map(s => s.code), ['N101', 'N102', 'VIP']);
  assert.deepEqual(pricesOf(calls), [['N101', 30, 'EUR', 'typed'], ['VIP', 120, 'EUR', 'typed']]);
  assert.equal(out.saved, 2);
});

test('Save for team on a hand-made event: no new event, only the missing sections added', async () => {
  const { m, calls, stubs } = pricesWorld();
  const out = await withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: HAND.key, draft: null, vgEventId: '159000001', currency: 'EUR',
    prices: [{ label: 'N102', amount: 25 }, { label: 'E1', amount: 40 }] }, 'u1'));
  assert.equal(calls.filter(c => c[0] === 'createEvent').length, 0);
  assert.equal(out.created, false);
  assert.deepEqual([...out.added], ['E1']);
  assert.deepEqual(pricesOf(calls), [['N102', 25, 'EUR', 'typed'], ['E1', 40, 'EUR', 'typed']]);
  /* nothing missing: the venue is not written */
  const again = pricesWorld();
  await withWorker(again.m, again.stubs, () => W.savePricesForTeam({ eventKey: HAND.key, vgEventId: '159000001', currency: 'EUR', prices: [{ label: 'N101', amount: 25 }] }, 'u1'));
  assert.equal(again.calls.filter(c => c[0] === 'patchVenue').length, 0);
});

test('Save for team on a ticket-site event: prices on its sectors, the rest reported, the venue left alone', async () => {
  const { m, calls, stubs } = pricesWorld();
  const out = await withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: SITE_EV.key, vgEventId: '161613516', currency: 'ALL',
    prices: [{ label: 'E106', amount: 1045 }, { label: 'ZZZ', amount: 9 }] }, 'u1'));
  assert.deepEqual(pricesOf(calls), [['70', 1045, 'ALL', 'typed']]);
  assert.deepEqual([...out.unmatched], ['ZZZ']);
  assert.deepEqual([...out.added], []);
  assert.equal(calls.filter(c => c[0] === 'patchVenue').length, 0);
});

test('Save for team skips prices at 0 or below, and refuses when none is left', async () => {
  const { m, calls, stubs } = pricesWorld();
  const out = await withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: HAND.key, vgEventId: '159000001', currency: 'EUR',
    prices: [{ label: 'N101', amount: 0 }, { label: 'N102', amount: -5 }, { label: 'N101', amount: 'x' }, { label: 'N102', amount: 30 }] }, 'u1'));
  assert.deepEqual(pricesOf(calls), [['N102', 30, 'EUR', 'typed']]);
  assert.equal(out.saved, 1);
  await assert.rejects(withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: HAND.key, currency: 'EUR', prices: [{ label: 'N101', amount: 0 }] }, 'u1')), /No price to save/);
});

test('Save for team with no event asks first when listings or sales would move onto the new one', async () => {
  const { m, calls, stubs } = pricesWorld({}, { linkEventItems: async (key, apply) => (apply ? { total: 2 } : { total: 2, mine: { listings: 2 } }) });
  const out = await withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: null, draft: DRAFT, vgEventId: '161613999', currency: 'EUR', prices: [{ label: 'N101', amount: 30 }] }, 'u1'));
  assert.ok(out.confirm && /2/.test(out.text), 'the question, in words');
  assert.equal(calls.length, 0, 'nothing written before the answer');
  const yes = await withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: null, draft: DRAFT, vgEventId: '161613999', currency: 'EUR', prices: [{ label: 'N101', amount: 30 }], confirmed: true }, 'u1'));
  assert.equal(yes.created, true);
  assert.equal(yes.saved, 1);
});

/* ---------------- the stage: Passed (docs/plans/listing-score.md 7) ---------------- */

test('Passed pins a hand-made event over what the team sees; Undo clears it; a tracked event refuses', async () => {
  const patches = [];
  const stubs = { pull: async () => ({}), patchEvent: async (key, row) => { patches.push([key, JSON.parse(JSON.stringify(row))]); return row; } };
  const m = fakeModel({ teamPrices: {} });
  await withWorker(m, stubs, () => W.setStagePin({ eventKey: HAND.key, passed: true }));
  assert.deepEqual(patches.pop(), [HAND.key, { stage_pin: 'passed', pinned_over: 'review' }]);
  /* a teammate lists on its viagogo event: the pin goes over Listed */
  m.teamPrices = { l9: { id: 'l9', userId: 'u2', eventKey: null, vgEventId: '159000001', status: 'active' } };
  await withWorker(m, stubs, () => W.setStagePin({ eventKey: HAND.key, passed: true }));
  assert.deepEqual(patches.pop(), [HAND.key, { stage_pin: 'passed', pinned_over: 'listed' }]);
  await withWorker(m, stubs, () => W.setStagePin({ eventKey: HAND.key, passed: false }));
  assert.deepEqual(patches.pop(), [HAND.key, { stage_pin: null, pinned_over: null }]);
  await assert.rejects(withWorker(m, stubs, () => W.setStagePin({ eventKey: SITE_EV.key, passed: true })), /A tracked event can't be passed/);
  assert.equal(patches.length, 0, 'nothing written for the tracked event');
});

test('viagogo score settings: one field saved keeps the team\'s other four (popup sends one field at a time)', async () => {
  const m = fakeModel({ team: { autoMin: 5, vgScore: { margin: 0.18, cut: 0.1, adjProfit: 5, adjDemand: 8, adjCompetition: 6, f: 2 } } });
  let saved = null;
  await withWorker(m, { saveTeam: async d => { saved = JSON.parse(JSON.stringify(d)); } }, async () => {
    await W.saveSettingsFor('u1', { vgScore: { cut: 0.125 } });
  });
  assert.deepEqual(saved, { autoMin: 5, vgScore: { margin: 0.18, cut: 0.125, adjProfit: 5, adjDemand: 8, adjCompetition: 6, f: 2 } });
  const fresh = SK.settings.normalize({ vgScore: { cut: 0.125 } }).vgScore;
  assert.deepEqual({ ...fresh }, { margin: 0.25, cut: 0.125, adjProfit: 8, adjDemand: 8, adjCompetition: 6, f: 2 }, 'a team with no vgScore yet gets the defaults for the rest');
});

test('viagogo score settings saved before × (1 + margin): the stored margin is brought over first, a margin typed now is kept as typed', async () => {
  let saved = null;
  const stubs = { saveTeam: async d => { saved = JSON.parse(JSON.stringify(d)); } };
  /* stored as 1 − shown ÷ listed (no f): 20% is 25% now; a cut saved alone keeps that */
  const old = fakeModel({ team: { vgScore: { margin: 0.2, cut: 0.1, adjProfit: 8, adjDemand: 8, adjCompetition: 6 } } });
  await withWorker(old, stubs, () => W.saveSettingsFor('u1', { vgScore: { cut: 0.12 } }));
  assert.deepEqual(saved.vgScore, { margin: 0.25, cut: 0.12, adjProfit: 8, adjDemand: 8, adjCompetition: 6, f: 2 });
  /* a margin typed now (30%) onto old settings, or onto none: 30% */
  await withWorker(old, stubs, () => W.saveSettingsFor('u1', { vgScore: { margin: 0.3 } }));
  assert.equal(SK.settings.normalize({ vgScore: saved.vgScore }).vgScore.margin, 0.3);
  await withWorker(fakeModel({ team: {} }), stubs, () => W.saveSettingsFor('u1', { vgScore: { margin: 0.3 } }));
  assert.deepEqual(saved.vgScore, { margin: 0.3, f: 2 });
  assert.equal(SK.settings.normalize({ vgScore: saved.vgScore }).vgScore.margin, 0.3);
});

test('Save for team reads the team first: a section a teammate just added to the venue is kept', async () => {
  const { m, calls, stubs } = pricesWorld({}, {
    pull: async () => {
      /* what the database holds now: a teammate added N103 since this PC last synced */
      const v = m.venues[VENUE.id];
      m.venues[VENUE.id] = Object.assign({}, v, { sections: (v.sections || []).concat([{ code: 'N103', name: 'N103' }]) });
      SK.events.withVenues(m.events, m.venues);
      return {};
    }
  });
  await withWorker(m, stubs, () => W.savePricesForTeam({ eventKey: HAND.key, vgEventId: '159000001', currency: 'EUR', prices: [{ label: 'E1', amount: 40 }] }, 'u1'));
  assert.deepEqual(calls.find(c => c[0] === 'patchVenue')[2].sections.map(s => s.code), ['N101', 'N102', 'N103', 'E1']);
});

test('a learned price-list row keeps the site\'s own price beside it, for the score (listing score 4.3)', () => {
  const m = fakeModel({
    sectorPrices: { 'ebileta:2153': { 70: { amount: 3200, currency: 'ALL', source: 'learned' } } },
    scanMeta: { 'ebileta:2153': { 70: { summary: { price: { min: 2000, max: 2500, currency: 'ALL' } } } } }
  });
  const ev = m.events['ebileta:2153'];
  const p = W.sectorPriceOf(m, ev, ev.sectors[0], 'u1');
  assert.equal(p.source, 'learned', 'the price list still says what was paid');
  assert.equal(p.amount, 3200);
  assert.deepEqual({ ...p.site, range: [...p.site.range] }, { amount: 2500, currency: 'ALL', source: 'site', range: [2000, 2500] });
});

/* ---------------- listing score: the team's price per viagogo section (docs/plans/listing-score.md 15.3) ---------------- */

function facesWorld(extra) {
  const m = fakeModel();
  m.events[SITE_EV.key].extra = structuredClone(extra || {});
  const patches = [];
  const stubs = {
    pull: async () => ({}),
    patchEvent: async (key, row) => { patches.push([key, JSON.parse(JSON.stringify(row))]); if (row.extra) m.events[key].extra = row.extra; return m.events[key]; }
  };
  return { m, patches, stubs };
}
const facesOf = patch => Object.fromEntries(Object.entries(patch[1].extra.viagogo.faces || {}).map(([k, f]) => [k, [f.amount, f.currency, f.label, f.by, typeof f.at]]));

test('Save for team per section: each viagogo section\'s price kept with the event for the whole team; what else the event remembers stays', async () => {
  const { m, patches, stubs } = facesWorld({ sweepMin: 5, viagogo: { events: ['k1'], sectors: { e106: '70' } } });
  const out = await withWorker(m, stubs, () => W.saveViagogoFaces({ eventKey: SITE_EV.key, currency: 'ALL',
    faces: [{ label: 'E106', amount: 3000 }, { label: 'VIP A', amount: 9000.456 }] }, 'u1'));
  assert.equal(patches.length, 1);
  assert.equal(patches[0][0], SITE_EV.key);
  assert.deepEqual(facesOf(patches[0]), { e106: [3000, 'ALL', 'E106', 'u1', 'number'], vipa: [9000.46, 'ALL', 'VIP A', 'u1', 'number'] });
  assert.equal(patches[0][1].extra.sweepMin, 5, 'the event\'s other settings stay');
  assert.deepEqual(patches[0][1].extra.viagogo.events, ['k1'], 'the remembered viagogo events stay');
  assert.deepEqual(patches[0][1].extra.viagogo.sectors, { e106: '70' }, 'the remembered sectors stay');
  assert.equal(out.changed, true);
  assert.deepEqual(Object.keys(out.faces).sort(), ['e106', 'vipa']);
});

test('Save for team per section: a box put back to the automatic price drops the team\'s; nothing to change writes nothing', async () => {
  const { m, patches, stubs } = facesWorld({ viagogo: { events: [], sectors: {}, faces: {
    e106: { amount: 3000, currency: 'ALL', label: 'E106', by: 'u2', at: 1 }, vipa: { amount: 9000, currency: 'ALL', label: 'VIP A', by: 'u2', at: 1 } } } });
  await withWorker(m, stubs, () => W.saveViagogoFaces({ eventKey: SITE_EV.key, currency: 'ALL', faces: [{ label: 'E106', amount: null }] }, 'u1'));
  assert.deepEqual(facesOf(patches.pop()), { vipa: [9000, 'ALL', 'VIP A', 'u2', 'number'] }, 'E106 back to automatic; VIP A as the teammate left it');
  const same = await withWorker(m, stubs, () => W.saveViagogoFaces({ eventKey: SITE_EV.key, currency: 'ALL', faces: [{ label: 'E106', amount: 0 }, { label: 'VIP A', amount: 9000 }] }, 'u1'));
  assert.equal(same.changed, false);
  assert.equal(patches.length, 0, 'nothing written');
  await assert.rejects(withWorker(m, stubs, () => W.saveViagogoFaces({ eventKey: 'ebileta:404', currency: 'ALL', faces: [{ label: 'E106', amount: 1 }] }, 'u1')), /no longer exists/);
});

test('Save for team per section reads the team first: a teammate\'s price saved since this PC synced is kept', async () => {
  const { m, patches, stubs } = facesWorld({});
  stubs.pull = async () => { m.events[SITE_EV.key].extra = { viagogo: { faces: { n1: { amount: 50, currency: 'ALL', label: 'N1', by: 'u2', at: 1 } } } }; return {}; };
  await withWorker(m, stubs, () => W.saveViagogoFaces({ eventKey: SITE_EV.key, currency: 'ALL', faces: [{ label: 'E106', amount: 3000 }] }, 'u1'));
  assert.deepEqual(Object.keys(facesOf(patches.pop())).sort(), ['e106', 'n1']);
});

test('learnViagogo keeps the team\'s section prices when it remembers a viagogo event', async () => {
  const faces = { e106: { amount: 3000, currency: 'ALL', label: 'E106', by: 'u2', at: 1 } };
  const { m, patches, stubs } = facesWorld({ viagogo: { events: [], sectors: {}, faces } });
  await withWorker(m, stubs, () => W.learnViagogo({ eventKey: SITE_EV.key, key: 'shqiperi-serbi', section: 'E106', sectorId: '70' }));
  assert.deepEqual(patches.pop()[1].extra.viagogo, { events: ['shqiperi-serbi'], sectors: { e106: '70' }, faces });
});

test('the drawer reaches Save for team per section through the worker', () => {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  assert.ok(/saveViagogoFaces: msg => me\(\)\.then\(m => saveViagogoFaces\(msg, m\.meId\)\)/.test(src));
});
