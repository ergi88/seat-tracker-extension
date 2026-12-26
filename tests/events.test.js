/* Run with:  node --test tests/
 *
 * Events and venues not tied to a ticket site (core/events.js,
 * docs/plans/events-venues.md phases 1 to 3): the type's title, links, the checks
 * before saving, local times in the venue's time zone, venue sections and
 * finding a venue from a site's text.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/registry.js');
require('../core/viagogo.js');
require('../core/lastsales.js');
require('../core/profit.js');
require('../core/sales.js');
require('../core/stages.js');
const SK = require('../core/events.js');
const E = SK.events;

const AIR = { id: 'air-albania', name: 'Air Albania Stadium', city: 'Tirana', country: 'AL', tz: 'Europe/Tirane', aliases: ['Air Albania'],
  sections: [{ code: 'E106', name: '' }, { code: 'N101', name: 'North lower' }] };
const KONG = { id: 'kongreseve', name: 'Pallati i Kongreseve', city: 'Tirana', tz: 'Europe/Tirane', aliases: ['Kongreseve'], sections: [] };
const ICC = { id: 'icc', name: 'Istanbul Congress Center', city: 'Istanbul', tz: 'Europe/Istanbul', aliases: [], sections: [] };
const DUS = { id: 'dus', name: 'Mitsubishi Electric Halle', city: 'Düsseldorf', tz: 'Europe/Berlin', aliases: [], sections: [] };
const VENUES = [AIR, KONG, ICC, DUS];

test('the title is built from the type\'s fields', () => {
  assert.equal(E.titleOf('football', { home: 'Albania', away: 'Serbia' }), 'Albania vs Serbia');
  assert.equal(E.titleOf('basketball', { home: ' Partizan ' }), 'Partizan');
  assert.equal(E.titleOf('sport', { away: 'Kosovo', competition: 'Nations League' }), 'Kosovo');
  assert.equal(E.titleOf('concert', { artist: 'Dua Lipa', tour: 'Radical Optimism' }), 'Dua Lipa · Radical Optimism');
  assert.equal(E.titleOf('concert', { artist: 'Dua Lipa' }), 'Dua Lipa');
  assert.equal(E.titleOf('concert', { tour: 'Radical Optimism' }), '');
  assert.equal(E.titleOf('festival', { lineup: 'A, B' }), '');
  assert.equal(E.titleOf('theatre', {}), '');
  assert.equal(E.titleOf('other', { home: 'x' }), '');
  assert.deepEqual(E.cleanDetails('concert', { artist: ' X ', home: 'Y', tour: '' }), { artist: 'X' });
});

test('a new event\'s key, and who has a site', () => {
  assert.match(E.newKey(), /^ev:e[a-z0-9]+$/);
  assert.equal(E.hasSite({ site: 'ebileta' }), true);
  assert.equal(E.hasSite({ site: null }), false);
});

test('links: viagogo /E- and EventID=, a bare number, StubHub /event/, nothing else', () => {
  assert.deepEqual(E.parseLink('https://www.viagogo.com/Sports-Tickets/Albania-vs-Serbia/E-161600001'),
    { market: 'viagogo', id: '161600001', url: 'https://www.viagogo.com/Sports-Tickets/Albania-vs-Serbia/E-161600001' });
  assert.equal(E.parseLink('https://www.viagogo.de/ww/Secure/Pipeline/Sell/Initialise?EventID=161600002').id, '161600002');
  assert.deepEqual(E.parseLink('161600003', 'viagogo'), { market: 'viagogo', id: '161600003', url: '' });
  assert.match(E.parseLink('1234', 'viagogo').error, /5 digits/);
  assert.match(E.parseLink('161600003').error, /link/);
  assert.deepEqual(E.parseLink('https://www.stubhub.com/albania-tickets/event/155555/'), { market: 'stubhub', id: '155555', url: 'https://www.stubhub.com/albania-tickets/event/155555/' });
  assert.deepEqual(E.parseLink('https://www.stubhub.co.uk/albania-tickets/grouping/123'), { market: 'stubhub', id: '', url: 'https://www.stubhub.co.uk/albania-tickets/grouping/123' });
  assert.match(E.parseLink('https://www.ticketmaster.com/event/123456').error, /Only viagogo and StubHub/);
  assert.match(E.parseLink('https://viagogo.evil.com/E-1234567').error, /Only viagogo and StubHub/);
  assert.match(E.parseLink('http://www.viagogo.com/E-1234567').error, /https/);
  assert.match(E.parseLink('https://www.viagogo.com/Concert-Tickets').error, /event number/);
  assert.match(E.parseLink('https://www.stubhub.com/event/1', 'viagogo').error, /StubHub link, not viagogo/);
  assert.equal(E.linkUrl({ market: 'viagogo', id: '161600003', url: '' }), 'https://www.viagogo.com/E-161600003');
  assert.equal(E.linkUrl({ market: 'stubhub', id: '9', url: '' }), 'https://www.stubhub.ie/event/9/');
});

const NOW = Date.UTC(2027, 0, 10, 12);
const form = extra => Object.assign({
  kind: 'football', details: { home: 'Albania', away: 'Serbia' }, titleAuto: true, title: '',
  venueId: 'air-albania', startsOn: '2027-03-25', startsTime: '20:45', status: 'scheduled',
  links: [{ market: 'viagogo', text: 'https://www.viagogo.com/E-161600001' }, { market: 'stubhub', text: 'https://www.stubhub.com/event/155555' }]
}, extra);
const ctx = extra => Object.assign({ venues: VENUES, events: [], now: NOW }, extra);

test('check: what a hand-made event needs', () => {
  const ok = E.check(form(), ctx());
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.warnings, []);
  assert.equal(ok.title, 'Albania vs Serbia');
  assert.equal(ok.links.length, 2);
  const none = E.check({ kind: 'other', details: {}, title: '', titleAuto: false, links: [] }, ctx());
  assert.ok(none.errors.some(e => /title/.test(e)) && none.errors.some(e => /date/.test(e)) && none.errors.some(e => /venue/.test(e)), none.errors);
  assert.ok(E.check(form({ kind: '' }), ctx()).errors.some(e => /type/.test(e)));
  assert.ok(E.check(form({ startsOn: '2027-02-30' }), ctx()).errors.some(e => /not a day/.test(e)));
  assert.ok(E.check(form({ startsTime: '25:00' }), ctx()).errors.some(e => /20:45/.test(e)));
  assert.ok(E.check(form({ faceCurrency: 'euro' }), ctx()).errors.some(e => /three-letter/.test(e)));
  assert.ok(E.check(form({ ticketUrl: 'ticketmaster' }), ctx()).errors.some(e => /web address/.test(e)));
  /* the picture: a web address, or nothing (the type's art) */
  assert.ok(E.check(form({ imageUrl: 'stadium.jpg' }), ctx()).errors.some(e => /image link must be a web address/.test(e)));
  assert.ok(E.check(form({ imageUrl: 'https://x.y/' + 'a'.repeat(2000) }), ctx()).errors.some(e => /image link is too long/.test(e)));
  assert.equal(E.check(form({ imageUrl: ' https://images.x.com/p/1?w=800 ' }), ctx()).imageUrl, 'https://images.x.com/p/1?w=800');
  assert.deepEqual(E.imageCheck(''), { errors: [], warnings: [], imageUrl: '' });
  assert.ok(E.imageCheck('http://x.y/a.png').warnings.some(w => /https/.test(w)), 'http:// may not show: a warning, saved anyway');
  /* a typed title stops the building */
  assert.equal(E.check(form({ titleAuto: false, title: 'Shqipëri – Serbi' }), ctx()).title, 'Shqipëri – Serbi');
  /* a ticket-site event keeps its own title, date and venue */
  assert.deepEqual(E.check({ site: 'ebileta', kind: 'other', details: {}, links: [] }, ctx()).errors, []);
});

test('check: warnings that do not stop Save', () => {
  const w = E.check(form({ links: [] }), ctx()).warnings;
  assert.ok(w.some(x => /No viagogo link/.test(x)) && w.some(x => /No StubHub link/.test(x)), w);
  const past = E.check(form({ startsOn: '2026-12-01' }), ctx());
  assert.deepEqual(past.errors, []);
  assert.ok(past.warnings.some(x => /over/.test(x)), 'an event in the past is allowed, with a warning');
  assert.ok(E.check(form({ links: [{ market: 'viagogo', text: 'https://www.ticketmaster.com/x' }] }), ctx()).errors.some(e => /^viagogo: Only/.test(e)));
});

test('check: a taken link, a taken slot, TBA against TBA, cancelled ones left out', () => {
  const ev12 = { key: 'ev:12', num: 12, title: 'Albania vs Serbia', venueId: 'air-albania', startsOn: '2027-03-25', startsTime: '20:45', status: 'scheduled',
    links: [{ market: 'viagogo', id: '161600001', url: '' }] };
  const taken = E.check(form({ venueId: 'kongreseve' }), ctx({ events: [ev12] }));
  assert.ok(taken.errors.some(e => e === 'viagogo event 161600001 is already on #12 Albania vs Serbia.'), taken.errors);
  const slot = E.check(form({ links: [] }), ctx({ events: [ev12] }));
  assert.ok(slot.errors.some(e => /#12 Albania vs Serbia is already at this venue on that day and time/.test(e)), slot.errors);
  assert.deepEqual(E.check(form({ links: [] }), ctx({ events: [ev12], key: 'ev:12' })).errors, [], 'editing the event itself');
  assert.deepEqual(E.check(form({ links: [], startsTime: '17:00' }), ctx({ events: [ev12] })).errors, [], 'another time that day');
  assert.deepEqual(E.check(form({ links: [] }), ctx({ events: [Object.assign({}, ev12, { status: 'cancelled' })] })).errors, [], 'a cancelled event takes no slot');
  assert.deepEqual(E.check(form({ links: [], status: 'cancelled' }), ctx({ events: [ev12] })).errors, [], 'nor does a cancelled one being saved');
  const tba = Object.assign({}, ev12, { startsTime: '', links: [] });
  const both = E.check(form({ links: [], startsTime: '' }), ctx({ events: [tba] }));
  assert.ok(both.errors.some(e => /no time set: give one of them a time/.test(e)), both.errors);
  assert.deepEqual(E.check(form({ links: [], startsTime: '21:00' }), ctx({ events: [tba] })).errors, [], 'TBA and a time do not clash');
  /* the same link twice is kept once */
  assert.equal(E.check(form({ links: [{ market: 'viagogo', text: '161600009' }, { market: 'viagogo', text: 'https://www.viagogo.com/E-161600009' }] }), ctx()).links.length, 1);
});

test('dateText reads back through parseWhen, splitEventTitle and eventTime', () => {
  const ev = { key: 'ev:1', site: null, title: 'Albania vs Serbia', startsOn: '2027-03-25', startsTime: '20:45' };
  const text = E.dateText(ev);
  assert.equal(text, '25.03.2027 20:45');
  assert.deepEqual(SK.viagogo.parseWhen(text), { day: 25, month: 3, minutes: 20 * 60 + 45 });
  const info = SK.util.splitEventTitle(ev.title, { date: text });
  assert.equal(info.name, 'Albania vs Serbia');
  assert.equal(info.date, '2027-03-25');
  assert.equal(info.time, '20:45');
  assert.equal(new Date(SK.stages.eventTime(`${text} ${ev.title}`)).getFullYear(), 2027);
  assert.equal(E.dateText({ startsOn: '2027-03-25' }), '25.03.2027');
  assert.equal(SK.viagogo.parseWhen('25.03.2027').minutes, null);
  assert.equal(E.whenText(ev), 'Thu 25 Mar 2027 · 20:45');
  assert.equal(E.whenText({ startsOn: '2027-03-25' }), 'Thu 25 Mar 2027 · time TBA');
});

test('startsAt: the local time at the venue, across a daylight-saving change', () => {
  /* Tirana in winter is UTC+1, in summer UTC+2 (the change: 28 March 2027) */
  assert.equal(E.startsAt({ startsOn: '2027-03-25', startsTime: '20:45' }, AIR).at, Date.UTC(2027, 2, 25, 19, 45));
  assert.equal(E.startsAt({ startsOn: '2027-03-29', startsTime: '20:45' }, AIR).at, Date.UTC(2027, 2, 29, 18, 45));
  /* Istanbul has no summer time: UTC+3 all year */
  assert.equal(E.startsAt({ startsOn: '2027-07-01', startsTime: '21:00' }, ICC).at, Date.UTC(2027, 6, 1, 18, 0));
  assert.equal(E.startsAt({ startsOn: '2027-01-15', startsTime: '21:00' }, ICC).at, Date.UTC(2027, 0, 15, 18, 0));
  /* Düsseldorf, UTC+1 then UTC+2 */
  assert.equal(E.startsAt({ startsOn: '2027-03-27', startsTime: '20:00' }, DUS).at, Date.UTC(2027, 2, 27, 19, 0));
  assert.equal(E.startsAt({ startsOn: '2027-03-28', startsTime: '20:00' }, DUS).at, Date.UTC(2027, 2, 28, 18, 0));
  /* TBA: the local midnight; no venue: Europe/Tirane; the venue on the event itself */
  assert.deepEqual(E.startsAt({ startsOn: '2027-01-15' }, null), { at: Date.UTC(2027, 0, 14, 23, 0), tba: true });
  assert.equal(E.startsAt({ startsOn: '2027-01-15', startsTime: '21:00', venue: ICC }).at, Date.UTC(2027, 0, 15, 18, 0));
  assert.equal(E.startsAt({ startsOn: '' }), null);
  /* SK.stages.eventTimes takes it before any text */
  const times = SK.stages.eventTimes([{ key: 'ev:1', title: 'X', date: 'nonsense', startsOn: '2027-07-01', startsTime: '21:00', venue: ICC }], [], 'me', NOW);
  assert.equal(times['ev:1'], Date.UTC(2027, 6, 1, 18, 0));
});

test('isOver: once the local day has ended at the venue', () => {
  const ev = { startsOn: '2027-03-25', startsTime: '20:45' };
  assert.equal(E.isOver(ev, AIR, Date.UTC(2027, 2, 25, 22, 59)), false);
  assert.equal(E.isOver(ev, AIR, Date.UTC(2027, 2, 25, 23, 0)), true);
  assert.equal(E.isOver(ev, ICC, Date.UTC(2027, 2, 25, 21, 0)), true);
  assert.equal(E.isOver({}, AIR, NOW), false);
});

test('venue sections: as sectors, the editor with ranges, and back', () => {
  assert.deepEqual(E.sectionsOf(AIR), [{ id: 'E106', code: 'E106', name: 'E106' }, { id: 'N101', code: 'N101', name: 'North lower' }]);
  assert.deepEqual(E.sectionsOf(null), []);
  const p = E.parseSections('N101-N103\nE206 · East upper\nA-C\n\nVIP 1, VIP 2\nSperrsitz links\n007-009');
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.sections.map(s => s.code), ['N101', 'N102', 'N103', 'E206', 'A', 'B', 'C', 'VIP 1', 'VIP 2', 'Sperrsitz links', '007', '008', '009']);
  assert.equal(p.sections[3].name, 'East upper');
  assert.deepEqual(E.parseSections('A1\na 1').errors, ['a 1 is there twice']);
  assert.match(E.parseSections('N1-N9999').errors[0], /500/);
  assert.equal(E.sectionsText([{ code: 'N101', name: '' }, { code: 'E206', name: 'East upper' }]), 'N101\nE206 · East upper');
  /* a hand-made event's sectors are its venue's sections; a site event keeps its own */
  const events = { 'ev:1': { key: 'ev:1', site: null, venueId: 'air-albania', sectors: [] }, 'ebileta:1': { key: 'ebileta:1', site: 'ebileta', venueId: 'air-albania', sectors: [{ id: '7', code: 'E106' }] } };
  E.withVenues(events, VENUES);
  assert.equal(events['ev:1'].venue, AIR);
  assert.deepEqual(events['ev:1'].sectors.map(s => s.id), ['E106', 'N101']);
  assert.deepEqual(events['ebileta:1'].sectors, [{ id: '7', code: 'E106' }]);
  /* the venue's section is what a viagogo section name finds */
  assert.equal(SK.viagogo.sectorFor(events['ev:1'], 'n 101').code, 'N101');
});

test('matchVenue: equal first, then contained, the longest', () => {
  assert.equal(E.matchVenue('AIR ALBANIA STADIUM', VENUES), AIR);
  assert.equal(E.matchVenue('Pallati i Kongreseve, Tirana', VENUES), KONG);
  assert.equal(E.matchVenue('Kongreseve', VENUES), KONG);
  assert.equal(E.matchVenue('SC Cair', VENUES), null);
  assert.equal(E.matchVenue('', VENUES), null);
  /* a short spelling never matches inside a longer text */
  assert.equal(E.matchVenue('Darena Hall', [{ id: 'x', name: 'Are', aliases: ['DA'] }]), null);
  assert.deepEqual(E.findVenues('tirana', VENUES).map(v => v.id), ['air-albania', 'kongreseve']);
  assert.deepEqual(E.findVenues('air alb', VENUES).map(v => v.id), ['air-albania']);
});

test('venueCheck: what a venue needs, the duplicate and the look-alike', () => {
  assert.deepEqual(E.venueCheck({ name: 'Arena Kombetare', city: 'Tirana', country: 'al', tz: 'Europe/Tirane' }, VENUES).errors, []);
  const none = E.venueCheck({ name: '', tz: '' }, VENUES);
  assert.ok(none.errors.some(e => /name/.test(e)) && none.errors.some(e => /time zone/.test(e)), none.errors);
  assert.ok(E.venueCheck({ name: 'X', tz: 'Mars/Olympus' }, VENUES).errors.some(e => /not a time zone/.test(e)));
  assert.ok(E.venueCheck({ name: 'air albania stadium', city: 'TIRANA', tz: 'Europe/Tirane' }, VENUES).errors.some(e => /already a venue/.test(e)));
  assert.deepEqual(E.venueCheck({ id: 'air-albania', name: 'Air Albania Stadium', city: 'Tirana', country: 'AL', tz: 'Europe/Tirane' }, VENUES).errors, [], 'itself, when edited');
  assert.ok(E.venueCheck({ name: 'Air Albania', city: 'Durres', country: 'AL', tz: 'Europe/Tirane' }, VENUES).warnings.some(w => /Looks like Air Albania Stadium/.test(w)));
  assert.ok(E.venueCheck({ name: 'Somewhere', tz: 'Europe/Tirane' }, VENUES).warnings.some(w => /No city/.test(w)));
  assert.ok(E.venueCheck({ name: 'X', tz: 'Europe/Tirane', capacity: '-3' }, VENUES).errors.some(e => /capacity/.test(e)));
  assert.ok(E.venueCheck({ name: 'X', tz: 'Europe/Tirane', sectionsText: 'A1\nA1' }, VENUES).errors.some(e => /twice/.test(e)));
});

test('eventInfo: the structured fields first, else as before', () => {
  const venue = { name: 'Air Albania Stadium' };
  const hand = { key: 'ev:1', site: null, title: 'Albania vs Serbia', date: '25.03.2027 20:45', startsOn: '2027-03-25', startsTime: '20:45', venue,
    extra: { info: { name: 'old', date: '', time: '', venue: '' } } };
  assert.deepEqual(SK.util.eventInfo(hand), { name: 'Albania vs Serbia', date: '2027-03-25', time: '20:45', venue: 'Air Albania Stadium' });
  const site = { key: 'ebileta:1', site: 'ebileta', title: 'Shqiperi - Finlande - November 12, 2026, 8:45 PM - AIR ALBANIA STADIUM', date: '' };
  const before = SK.util.eventInfo(site);
  assert.equal(before.name, 'Shqiperi - Finlande');
  assert.equal(before.venue, 'Air Albania Stadium');
  const withVenue = SK.util.eventInfo(Object.assign({}, site, { venue: { name: 'Air Albania' }, startsOn: '2026-11-12', startsTime: '' }));
  assert.deepEqual(withVenue, { name: 'Shqiperi - Finlande', date: '2026-11-12', time: '', venue: 'Air Albania' });
});

test('rows both ways, the form, sellers and the database\'s words', () => {
  const ev = E.eventFromRow({ venue_id: 'air-albania', kind: 'football', details: { home: 'A' }, title_auto: true, starts_on: '2027-03-25', starts_time: '20:45:00',
    status: 'postponed', links: [{ market: 'viagogo', id: '161600001', url: '' }], ticket_url: 'https://x.y/z', face_currency: 'EUR', notes: 'n' });
  assert.deepEqual(ev, { venueId: 'air-albania', kind: 'football', details: { home: 'A' }, titleAuto: true, startsOn: '2027-03-25', startsTime: '20:45',
    status: 'postponed', links: [{ market: 'viagogo', id: '161600001', url: '' }], ticketUrl: 'https://x.y/z', faceCurrency: 'EUR', notes: 'n', stagePin: null, pinnedOver: null, imageUrl: '' });
  assert.equal(E.eventFromRow({ image_url: 'https://i.x/a.jpg' }).imageUrl, 'https://i.x/a.jpg');
  assert.deepEqual(E.eventRow({ imageUrl: ' https://i.x/a.jpg ' }), { image_url: 'https://i.x/a.jpg' });
  assert.deepEqual(E.eventRow({ notes: 'n' }), { notes: 'n' }, 'no imageUrl given: the picture is left as it is');
  assert.equal(E.formFields(E.formOf({ key: 'ev:1', imageUrl: 'https://i.x/a.jpg' })).imageUrl, 'https://i.x/a.jpg');
  assert.deepEqual(E.eventFromRow({}).links, []);
  assert.deepEqual(E.eventRow({ startsTime: '', faceCurrency: 'eur', kind: 'concert', details: { artist: 'X', home: 'Y' } }),
    { kind: 'concert', details: { artist: 'X' }, starts_time: null, face_currency: 'EUR' });
  assert.deepEqual(E.venueRow({ aliases: 'A, B\nC', capacity: '', country: 'de' }), { aliases: ['A', 'B', 'C'], capacity: null, country: 'DE' });
  const f = E.formOf(Object.assign({ key: 'ev:1', title: 'T', site: null }, ev));
  assert.deepEqual(f.viagogo, ['161600001']);
  assert.deepEqual(E.formLinks(f), [{ market: 'viagogo', text: '161600001' }]);
  assert.equal(E.formOf().titleAuto, true);
  assert.equal(E.sellerLabel('ticketmaster'), 'Ticketmaster');
  assert.equal(E.sellerLabel('official'), 'Official site');
  assert.equal(E.sellerLabel('Club shop'), 'Club shop');
  assert.equal(E.sellerValue('other', ' Club shop '), 'Club shop');
  assert.deepEqual(E.sellerChoice('Club shop'), { choice: 'other', typed: 'Club shop' });
  assert.equal(E.sellerDefault({ site: 'ebileta-ks' }, 'axs'), 'ebileta');
  assert.equal(E.sellerDefault({ site: null }, 'axs'), 'axs');
  assert.equal(E.readable('Supabase: link_taken: viagogo event 1 is already on #12 Albania vs Serbia'), 'Viagogo event 1 is already on #12 Albania vs Serbia.');
  assert.equal(E.readable('Supabase: no_site: this event has no ticket site to scan'), 'This event has no ticket site to scan.');
  assert.equal(E.readable('some other error'), 'some other error');
  assert.equal(E.inUseText({ counts: { lots: 2, listings: 3, sales: 0, requests: 0 }, by: ['Ardit', 'Ergi'] }),
    'Can\'t delete: 2 lots and 3 listings are on it (Ardit, Ergi). Archive it instead: that hides it for you only.');
});

test('phase 2: the viagogo numbers of an event and of the form, what a save links anew, and the question in words', () => {
  const ev = { links: [{ market: 'viagogo', id: '161600001', url: '' }, { market: 'stubhub', id: '9' }, { market: 'viagogo', id: '161600001' }, { market: 'viagogo', id: '12' }] };
  assert.deepEqual(E.vgIdsOf(ev), ['161600001']);
  assert.deepEqual(E.vgIdsOf(null), []);
  assert.deepEqual(E.formVgIds({ viagogo: ['https://www.viagogo.com/Sports-Tickets/X/E-161600002', '161600003', 'not a link', ''] }), ['161600002', '161600003']);
  assert.deepEqual(E.newVgIds(['161600001'], ['161600001', '161600002']), ['161600002']);
  assert.deepEqual(E.newVgIds(['161600001', '161600002'], ['161600001']), [], 'a link taken away moves nothing');
  const counts = { mine: { lots: 2, listings: 3, sales: 1 }, team: { lots: 3, listings: 1, sales: 0 }, market: { lastSales: 12, scans: 3, days: 0 },
    from: [{ key: 'ebileta:2153', num: 12, title: 'Albania - Serbia', n: 2 }, { key: 'posttick:9', num: 14, title: 'Other', n: 1 }], total: 25 };
  assert.equal(E.linkText(counts, { num: 31, title: 'Albania vs Serbia' }),
    'Moving onto #31 Albania vs Serbia: your 2 lots, 3 listings and 1 sale; 4 lots and listings of teammates; 12 last sales and 3 saved scans. ' +
    '2 of them were on #12 Albania - Serbia and 1 on #14 Other.');
  assert.equal(E.linkText({ mine: {}, team: { sales: 1 }, market: { days: 2 }, from: [] }, { title: 'Max Amini' }),
    'Moving onto the new event Max Amini: 1 sale of a teammate; 2 days of scans.');
});

test('phase 2: New event filled from a viagogo event (the drawer, Make this an event)', () => {
  const d = E.draftFromViagogo({
    name: 'Albania vs Serbia - World Cup Qualifier', start: '2027-03-25T20:45:00+01:00',
    venue: 'Air Albania Stadium (Arena Kombëtare), Tirana, Albania', vgEventId: '161600001',
    url: 'https://www.viagogo.com/Sports-Tickets/Albania-vs-Serbia/E-161600001'
  }, VENUES, NOW);
  assert.equal(d.kind, 'football');
  assert.deepEqual(d.details, { home: 'Albania', away: 'Serbia', competition: 'World Cup Qualifier' });
  assert.equal(d.title, 'Albania vs Serbia');
  assert.equal(d.titleAuto, true);
  assert.equal(d.startsOn, '2027-03-25');
  assert.equal(d.startsTime, '20:45', 'the page\'s own local time');
  assert.equal(d.venueId, 'air-albania', 'matched by name inside viagogo\'s longer text');
  assert.equal(d.venueName, '');
  assert.deepEqual(d.viagogo, ['https://www.viagogo.com/Sports-Tickets/Albania-vs-Serbia/E-161600001']);
  assert.deepEqual(E.formFields(d).viagogo, d.viagogo);
  /* a listing group: viagogo's own "when" (no year), the number only, a venue nobody has */
  const g = E.draftFromViagogo({ name: 'Max Amini', when: '06 Jan Wed 21:30', venue: 'Zenith, Paris, France', vgEventId: '161699999' }, VENUES, NOW);
  assert.equal(g.kind, 'other');
  assert.equal(g.title, 'Max Amini');
  assert.equal(g.titleAuto, false);
  assert.equal(g.startsOn, '2028-01-06', 'more than two days back this year: next year');
  assert.equal(g.startsTime, '21:30');
  assert.equal(g.venueId, '');
  assert.equal(g.venueName, 'Zenith');
  assert.equal(g.venueCity, 'Paris');
  assert.deepEqual(g.viagogo, ['161699999']);
  assert.equal(E.draftFromViagogo({ name: 'X', when: '12 Jan Tue 20:00' }, VENUES, NOW).startsOn, '2027-01-12');
});

test('phase 3: the hand-made events a ticket-site event looks like, and the questions in words', () => {
  /* the eBileta event: its slot was taken, so its day is only in its date text */
  const site = { key: 'ebileta:5001', num: 12, site: 'ebileta', siteLabel: 'eBileta', title: 'SHQIPERI - ITALI', date: '01.09.2027 20:45',
    venueId: 'air-albania', startsOn: '', links: [{ market: 'viagogo', id: '300000002' }] };
  const hand = { key: 'ev:a', num: 31, title: 'Albania vs Italy', venueId: 'air-albania', startsOn: '2027-09-01', links: [] };
  const linked = { key: 'ev:b', num: 7, title: 'Italy away day', venueId: 'kongreseve', startsOn: '2027-09-02', links: [{ market: 'viagogo', id: '300000002' }] };
  const other = { key: 'ev:c', num: 40, title: 'Another night', venueId: 'air-albania', startsOn: '2027-09-03', links: [] };
  const twin = { key: 'ebileta:5009', num: 13, site: 'ebileta', title: 'Same day, also a site', venueId: 'air-albania', startsOn: '2027-09-01', links: [] };
  assert.equal(E.siteDayOf(site), '2027-09-01', 'the day its date text says');
  const found = E.lookAlikes(site, { a: hand, b: linked, c: other, t: twin, s: site });
  assert.deepEqual(found.map(x => [x.event.key, x.why]), [['ev:b', 'viagogo'], ['ev:a', 'day']], 'a shared viagogo event first, then the same venue and day; never another site event');
  assert.deepEqual(E.lookAlikes(Object.assign({}, site, { extra: { apart: ['ev:a'] } }), [hand, linked]).map(x => x.event.key), ['ev:b'], 'Keep apart is remembered on the site event');
  assert.deepEqual(E.lookAlikes(Object.assign({}, site, { links: [], vgEventId: '300000002' }), [linked]).map(x => x.why), ['viagogo'], 'the viagogo event its listings point to counts too');
  assert.deepEqual(E.lookAlikes(hand, [site]), [], 'only a ticket-site event asks');
  assert.equal(E.lookAlikeText(site, hand, 'day'), 'Is #12 SHQIPERI - ITALI (eBileta) the same event as #31 Albania vs Italy? Same venue and day.');
  assert.match(E.lookAlikeText(site, linked, 'viagogo'), /#7 links a viagogo event it is on\.$/);

  const dry = { dry: true, num: 31, own: false, counts: { lots: 3, listings: 1, sales: 0 } };
  assert.equal(E.mergeText(dry, hand, site),
    'Make #31 Albania vs Italy the eBileta event SHQIPERI - ITALI? Everything on it stays with it: 3 lots and 1 listing (the whole team\'s). It keeps #31. Then it can have requests and seat scans.');
  assert.match(E.mergeText({ num: 12, own: true, counts: {} }, hand, site), /Nothing is on it yet\. It becomes #12, the eBileta event's number: that one has requests/);
  assert.equal(E.mergeRefused({ merged: false, reason: 'no_site' }), 'Pick an event that has a ticket site.');
  assert.equal(E.mergeRefused(null), 'The events were not merged: try again.');
  assert.equal(E.mergedText({ merged: true, num: 31 }, site), '#31 is now the eBileta event SHQIPERI - ITALI: requests and seat scans work on it.');
});

/* ---------------- the Stage (docs/plans/listing-score.md, section 7) ---------------- */

test('stage: tracked, listed, holding, review, in that order', () => {
  const hand = { key: 'ev:1', site: null };
  assert.equal(E.laneOf({ key: 'ebileta:1', site: 'ebileta' }, { listed: true, holding: true }), 'tracked');
  assert.equal(E.laneOf(hand, { listed: true, holding: true }), 'listed');
  assert.equal(E.laneOf(hand, { listed: false, holding: true }), 'holding');
  assert.equal(E.laneOf(hand, { listed: false, holding: false }), 'review');
  assert.equal(E.laneOf(hand, {}), 'review');
  assert.deepEqual(E.LANES.map(l => l.label), ['Tracked', 'Listed', 'Holding', 'Under review', 'Passed']);
});

test('the team stage leaves out holding, which is private', () => {
  const hand = { key: 'ev:1', site: null };
  assert.equal(E.teamLaneOf(hand, { listed: false }), 'review');
  assert.equal(E.teamLaneOf(hand, { listed: true }), 'listed');
  assert.equal(E.teamLaneOf({ key: 'ebileta:1', site: 'ebileta' }, { listed: false }), 'tracked');
});

test('passed holds while the team stage stays, drops when it moves, never hides your holding', () => {
  const ev = { key: 'ev:1', site: null, stagePin: 'passed', pinnedOver: 'review' };
  assert.equal(E.laneOf(ev, { listed: false, holding: false }), 'passed');
  assert.equal(E.laneOf(ev, { listed: true, holding: false }), 'listed');
  assert.equal(E.laneOf(ev, { listed: false, holding: true }), 'holding');
  const overListed = { key: 'ev:1', site: null, stagePin: 'passed', pinnedOver: 'listed' };
  assert.equal(E.laneOf(overListed, { listed: true, holding: false }), 'passed');
  assert.equal(E.laneOf(overListed, { listed: false, holding: false }), 'review');
  /* a pin on an event that got tracked since is dropped */
  assert.equal(E.laneOf({ key: 'ebileta:1', site: 'ebileta', stagePin: 'passed', pinnedOver: 'review' }, {}), 'tracked');
});

test('no pin on a tracked event; the pin names the team stage it was set over', () => {
  assert.equal(E.pinFor({ key: 'ebileta:1', site: 'ebileta' }, { listed: false }), null);
  assert.deepEqual(E.pinFor({ key: 'ev:1', site: null }, { listed: false }), { stage_pin: 'passed', pinned_over: 'review' });
  assert.deepEqual(E.pinFor({ key: 'ev:1', site: null }, { listed: true }), { stage_pin: 'passed', pinned_over: 'listed' });
});

test('rows carry the pin both ways', () => {
  const ev = E.eventFromRow({ key: 'ev:1', stage_pin: 'passed', pinned_over: 'review' });
  assert.equal(ev.stagePin, 'passed');
  assert.equal(ev.pinnedOver, 'review');
  const none = E.eventFromRow({ key: 'ev:2' });
  assert.equal(none.stagePin, null);
  assert.equal(none.pinnedOver, null);
  assert.deepEqual(E.eventRow({ stagePin: 'passed', pinnedOver: 'listed' }), { stage_pin: 'passed', pinned_over: 'listed' });
  assert.deepEqual(E.eventRow({ stagePin: null, pinnedOver: null }), { stage_pin: null, pinned_over: null });
  assert.deepEqual(E.eventRow({ notes: 'x' }), { notes: 'x' });
});

test('search finds an event by its stage when one is given', () => {
  const ev = { title: 'Dua Lipa', kind: 'concert', status: 'scheduled', venue: AIR };
  assert.match(E.searchText(ev, 'Under review'), /Under review/);
  assert.doesNotMatch(E.searchText(ev), /review/);
});

/* ---------------- the stage: Listed and the Passed pin (listing-score.md 7) ---------------- */

test('listed: a live team listing on the event, by its key or one of its viagogo events', () => {
  const hand = { key: 'ev:e1', site: null, links: [{ market: 'viagogo', id: '161613999', url: '' }] };
  assert.equal(E.listedOf(hand, [{ eventKey: 'ev:e1', status: 'active' }]), true);
  assert.equal(E.listedOf(hand, [{ eventKey: null, vgEventId: '161613999', status: 'pending' }]), true, 'a listing no event was paired with, on its viagogo event');
  assert.equal(E.listedOf(hand, [{ eventKey: 'ev:e1', status: '' }]), true, 'no status read yet counts as live, as the team view does');
  assert.equal(E.listedOf(hand, [{ eventKey: 'ev:e1', status: 'sold' }, { eventKey: 'ev:e1', status: 'expired' }]), false, 'gone or sold out does not count');
  assert.equal(E.listedOf(hand, [{ eventKey: 'ev:e2', vgEventId: '161600000', status: 'active' }]), false);
  assert.equal(E.listedOf(hand, []), false);
  assert.equal(E.listedOf(null, [{ eventKey: 'ev:e1', status: 'active' }]), false);
});

test('Passed writes the pin over what the team sees, Undo clears it, a tracked event refuses', () => {
  const hand = { key: 'ev:e1', site: null };
  assert.deepEqual(E.pinRow(hand, { listed: false }, true), { stage_pin: 'passed', pinned_over: 'review' });
  assert.deepEqual(E.pinRow(hand, { listed: true }, true), { stage_pin: 'passed', pinned_over: 'listed' });
  assert.deepEqual(E.pinRow(hand, { listed: false }, false), { stage_pin: null, pinned_over: null });
  assert.throws(() => E.pinRow({ key: 'ebileta:1', site: 'ebileta' }, { listed: false }, true), /A tracked event can't be passed\./);
});

test('stage facts, the same in the drawer and the app: the team\'s listings, your own off viagogo, your lots', () => {
  const ev = { key: 'ev:9', site: null, links: [{ market: 'viagogo', id: '161600099', url: '' }] };
  const f = E.stageFactsOf(ev, {
    teamPrices: [{ eventKey: 'ev:other', vgEventId: '', status: 'Active' }],
    listings: [{ market: 'stubhub', eventKey: 'ev:9', vgEventId: '', status: 'Active' }],
    purchases: [{ eventKey: null, vgEventId: '161600099' }]
  });
  assert.deepEqual({ ...f }, { listed: false, listedMine: true, holding: true }, 'a StubHub listing of yours is yours alone; a lot kept by its viagogo event is on it');
  assert.equal(E.stageFactsOf(ev, { teamPrices: [{ eventKey: null, vgEventId: '161600099', status: 'Pending' }] }).listed, true, 'a team listing on one of its viagogo events');
  const none = E.stageFactsOf(ev, { listings: [{ market: 'stubhub', eventKey: 'ev:9', status: 'Sold' }], purchases: [{ eventKey: 'ev:other', vgEventId: '161600099' }] });
  assert.deepEqual({ ...none }, { listed: false, listedMine: false, holding: false }, 'a sold listing is not live; a lot on another event is that event\'s');
  assert.deepEqual({ ...E.stageFactsOf(ev, {}) }, { listed: false, listedMine: false, holding: false });
  assert.equal(E.stageFactsOf(ev, { listings: [{ market: 'viagogo', eventKey: 'ev:9', status: 'Active' }] }).listedMine, false,
    'your own viagogo listing is the team\'s (team_prices): it never shows over a pin');
});

test('your own listing on another market shows Listed to you, over Passed, and Passed still works for you', () => {
  const ev = { key: 'ev:9', site: null };
  const mine = { listed: false, listedMine: true, holding: false };
  assert.equal(E.laneOf(ev, mine), 'listed');
  assert.equal(E.teamLaneOf(ev, mine), 'review', 'the team does not see it');
  assert.deepEqual(E.pinRow(ev, mine, true), { stage_pin: 'passed', pinned_over: 'review' });
  const pinned = Object.assign({}, ev, { stagePin: 'passed', pinnedOver: 'review' });
  assert.equal(E.pinnedOf(pinned, mine), true, 'so Undo passed is offered');
  assert.equal(E.laneOf(pinned, mine), 'listed', 'your own listing shows over the pin, for you');
  assert.equal(E.laneOf(pinned, { listed: false, listedMine: false, holding: false }), 'passed', 'the team sees Passed');
  assert.equal(E.pinnedOf(pinned, { listed: true }), false, 'a team listing since: the pin no longer holds');
  assert.equal(E.pinnedOf({ key: 'ebileta:1', site: 'ebileta', stagePin: 'passed', pinnedOver: 'review' }, {}), false, 'never on a tracked event');
});
