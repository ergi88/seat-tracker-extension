/* Run with:  node --test tests/
 *
 * Section names (docs/plans/stubhub.md, phase 1): the key of a name (the
 * same in SQL), today's matching and what is only a suggestion, the event's
 * own name over its venue's, Not a section, the zone answer of
 * SK.viagogo.sectorFor, what a stored scan adds, and the Sections check.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/registry.js'));
require(path.join(ROOT, 'core/names.js'));
require(path.join(ROOT, 'core/viagogo.js'));
const NM = SK.names;
const V = SK.viagogo;

const CCH = ['Parkett Links', 'Parkett Mitte', 'Parkett Rechts', 'Hochparkett Mitte', 'Hochparkett Links', 'Hochparkett Rechts',
  'Rang Rechts', 'Rang Mitte', 'Rang Links', 'Seitenrang Rechts', 'Seitenrang Links'].map(c => ({ id: c, code: c, name: c }));
const AIR = ['E106', 'E105', 'N103', 'S103', 'N101', 'V VIP', 'TETRAPLEGJIK N'].map(c => ({ id: c, code: c, name: c }));
const row = (x) => NM.fromRow(Object.assign({ id: 1, market: 'viagogo', how: 'picked', codes: [] }, x, { name_key: NM.keyOf(x.label) }));

test('the key of a name: accents off, letters and digits, upper case', () => {
  assert.equal(NM.keyOf('Parkett links'), 'PARKETTLINKS');
  assert.equal(NM.keyOf('PARKETT-LINKS'), 'PARKETTLINKS');
  assert.equal(NM.keyOf('Parkétt Links'), 'PARKETTLINKS');
  assert.equal(NM.keyOf('Großer Saal'), 'GROSSERSAAL');
  assert.equal(NM.keyOf('Shqipëri – Čair · Đ'), 'SHQIPERICAIRD');
  assert.equal(NM.keyOf(' sector 103 '), 'SECTOR103');
  assert.equal(NM.keyOf(null), '');
  assert.equal(NM.FOLD_FROM.length, NM.FOLD_TO.length);
});

test('schema.sql name_key() folds with the very same strings', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8');
  const m = /create or replace function public\.name_key[\s\S]*?translate\([\s\S]*?'ẞ', 'SS'\),\s*'([^']+)',\s*'([^']+)'\)/.exec(sql);
  assert.ok(m, 'name_key() is in schema.sql');
  assert.equal(m[1], NM.FOLD_FROM);
  assert.equal(m[2], NM.FOLD_TO);
});

test('matching a new name: certain, a suggestion, or nothing — never a guess', () => {
  assert.deepEqual(NM.match('E106', AIR), { codes: ['E106'], how: 'matched' });
  assert.deepEqual(NM.match('e 106', AIR), { codes: ['E106'], how: 'matched' });
  assert.deepEqual(NM.match('Sector E-106', AIR), { codes: ['E106'], how: 'matched' }, 'stand words off');
  assert.deepEqual(NM.match('Parkett Links', CCH), { codes: ['Parkett Links'], how: 'matched' });
  assert.deepEqual(NM.match('103', AIR), { codes: [], how: '' }, '"103" may be N103 or S103: nothing offered, a person picks');
  assert.deepEqual(NM.match('103', AIR.filter(s => s.code !== 'S103')), { codes: ['N103'], how: 'matched' }, 'one sector ending in it: the rule of SK.resolveSector');
  assert.deepEqual(NM.match('Block 101', AIR), { codes: ['N101'], how: 'suggest' }, 'the same digits alone: a suggestion');
  assert.deepEqual(NM.match('W103', AIR).how, '', 'no sector of the venue');
  /* a tribune is only ever a suggestion */
  assert.deepEqual(NM.match('Parkett', CCH), { codes: ['Parkett Links', 'Parkett Mitte', 'Parkett Rechts'], how: 'suggest' });
  assert.deepEqual(NM.match('Rang', CCH), { codes: ['Rang Rechts', 'Rang Mitte', 'Rang Links'], how: 'suggest' });
  assert.deepEqual(NM.match('Hochparkett', CCH).codes.length, 3);
  /* one number over two sides: a suggestion (Face value's "split") */
  const efinity = ['210 RIGHT P', '210 LEFT K', '211'].map(c => ({ id: c, code: c, name: c }));
  assert.deepEqual(NM.match('210', efinity), { codes: ['210 RIGHT P', '210 LEFT K'], how: 'suggest' });
  assert.deepEqual(NM.match('210 Left', efinity), { codes: ['210 LEFT K'], how: 'matched' }, 'its side words narrow it to one');
  assert.deepEqual(NM.match('Block 211', efinity), { codes: ['211'], how: 'matched' });
  /* StubHub's zero-padded numbers under a zone name: the number alone does not make it certain */
  const numbered = ['16', '17', 'L16'].map(c => ({ id: c, code: c, name: c }));
  assert.deepEqual(NM.match('Shortside Lower 016', numbered), { codes: ['16'], how: 'suggest' });
  assert.deepEqual(NM.match('Parking', CCH), { codes: [], how: '' });
  assert.deepEqual(NM.match('E106', []), { codes: [], how: '' });
});

test('short names (docs/plans/sector-short-names.md): every case of the list SQL is checked on too', () => {
  const { cases } = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/short-names.json'), 'utf8'));
  for (const [name, short] of cases) assert.equal(NM.shortOf(name), short, name);
  assert.equal(NM.shortOf(null), '');
  assert.equal(NM.renamedOf('Floor General Admission'), true, 'a rename made it');
  assert.equal(NM.renamedOf('GA'), false, 'GA is GA already');
  assert.equal(NM.renamedOf('Section 101'), false, 'only a word went');
  assert.equal(NM.stripOf('Sector Block A'), 'A');
});

test('schema.sql section_rename() has the same renames as SK.names.RENAMES', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8');
  const body = /create or replace function public\.section_rename[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql);
  assert.ok(body, 'section_rename() is in schema.sql');
  const pairs = Object.fromEntries([...body[1].matchAll(/when '([A-Z0-9]+)' then '([A-Z]+)'/g)].map(m => [m[1], m[2]]));
  assert.deepEqual(pairs, NM.RENAMES);
  const words = /\^\(\(([a-z|]+)\)\\M/.exec(sql);
  assert.ok(words, 'section_strip() lists its words');
  assert.deepEqual(words[1].split('|'), NM.SECTOR_WORDS, 'and they are SK.names.SECTOR_WORDS, in order');
});

test('a name whose short name is one sector\'s code is that sector (T5)', () => {
  const venue = ['GA', 'FS', 'A', 'VIP A', '101'].map(c => ({ id: c, code: c, name: c }));
  assert.deepEqual(NM.match('Floor General Admission', venue), { codes: ['GA'], how: 'matched' });
  assert.deepEqual(NM.match('Pitch Standing', venue), { codes: ['FS'], how: 'matched' });
  assert.deepEqual(NM.match('Block A', venue), { codes: ['A'], how: 'matched' }, 'A, not VIP A');
  assert.deepEqual(NM.match('Sector VIP A', venue), { codes: ['VIP A'], how: 'matched' });
  assert.deepEqual(NM.match('Sec 101', venue), { codes: ['101'], how: 'matched' });
  assert.deepEqual(NM.match('Block 101', AIR), { codes: ['N101'], how: 'suggest' }, 'eBileta\'s codes are never a short name: still a suggestion');
});

test('"Parkett (Parkett Links, Mitte, Rechts)": shared words said once', () => {
  assert.equal(NM.codesText(['Parkett Links', 'Parkett Mitte', 'Parkett Rechts']), 'Parkett Links, Mitte, Rechts');
  assert.equal(NM.zoneText('Parkett', ['Parkett Links', 'Parkett Mitte']), 'Parkett (Parkett Links, Mitte)');
  assert.equal(NM.codesText(['E105', 'E106']), 'E105, E106');
  assert.equal(NM.codesText(['E106']), 'E106');
});

test('the list an event reads: its own name over its venue\'s, per marketplace', () => {
  const rows = [
    row({ id: 1, venue_id: 'cch', label: 'Parkett', codes: ['Parkett Links', 'Parkett Mitte', 'Parkett Rechts'] }),
    row({ id: 2, venue_id: 'cch', label: 'Rang', codes: ['Rang Mitte'] }),
    row({ id: 3, event_key: 'ev:1', label: 'Rang', codes: ['Rang Links'] }),
    row({ id: 4, venue_id: 'cch', label: 'Rang', market: 'stubhub', codes: ['Rang Rechts'] }),
    row({ id: 5, venue_id: 'other', label: 'Parkett', codes: ['X'] })
  ];
  const events = { a: { key: 'ev:1', venueId: 'cch', sectors: CCH }, b: { key: 'ev:2', venueId: 'cch', sectors: CCH }, c: { key: 'ev:3', venueId: null, sectors: CCH } };
  NM.attach(events, rows);
  assert.deepEqual(events.a.names.map(r => r.id).sort(), ['1', '2', '3', '4']);
  assert.deepEqual(events.c.names, []);
  assert.equal(NM.find(events.a, 'rang', 'viagogo').id, '3', 'the event\'s own name first');
  assert.equal(NM.find(events.b, 'RANG', 'viagogo').id, '2', 'another event at the venue reads the venue\'s');
  assert.equal(NM.find(events.b, 'Rang', 'stubhub').id, '4', 'each marketplace its own');
  assert.equal(NM.find(events.c, 'Parkett', 'viagogo'), null, 'an event with no venue reads only its own');
  assert.deepEqual(NM.scopeOf(events.a), { venueId: 'cch', eventKey: null });
  assert.deepEqual(NM.scopeOf(events.c), { venueId: null, eventKey: 'ev:3' });
});

test('sectorFor reads the names list first: matched, zone, off; then today\'s rules', () => {
  const ev = { key: 'ev:1', venueId: 'cch', site: null, sectors: CCH };
  NM.attach([ev], [
    row({ id: 1, venue_id: 'cch', label: 'Parkett', codes: ['parkett links', 'Parkett Mitte', 'Parkett Rechts'] }),
    row({ id: 2, venue_id: 'cch', label: 'Saal 2', codes: ['Rang Mitte'] }),
    row({ id: 3, venue_id: 'cch', label: 'Parking', how: 'off' }),
    row({ id: 4, venue_id: 'cch', label: 'Loge', how: 'auto' }),
    row({ id: 5, venue_id: 'cch', label: 'Elsewhere', codes: ['Nowhere'] })
  ]);
  assert.deepEqual(V.sectorFor(ev, 'Parkett'), { code: '', codes: ['Parkett Links', 'Parkett Mitte', 'Parkett Rechts'], how: 'zone' },
    'a tribune: no one sector, its codes as the event writes them');
  assert.deepEqual(V.sectorFor(ev, 'saal-2'), { code: 'Rang Mitte', how: 'matched' });
  assert.deepEqual(V.sectorFor(ev, 'PARKING'), { code: '', how: 'off' });
  assert.deepEqual(V.sectorFor(ev, 'Loge'), { code: 'Loge', how: 'pick' }, 'not mapped: today\'s rules');
  assert.deepEqual(V.sectorFor(ev, 'Elsewhere'), { code: 'Elsewhere', how: 'pick' }, 'codes on none of the event\'s sectors: today\'s rules');
  assert.deepEqual(V.sectorFor(ev, 'Rang Links'), { code: 'Rang Links', how: 'matched' }, 'a name not in the list: today\'s rules');
  /* the list beats the old per-event memory */
  const old = Object.assign({}, ev, { viagogo: { sectors: { saal2: 'Rang Links' } } });
  assert.equal(V.sectorFor(old, 'Saal 2').code, 'Rang Mitte');
  assert.equal(V.sectorFor(Object.assign({}, ev, { names: [] }, { viagogo: { sectors: { saal2: 'Rang Links' } } }), 'Saal 2').how, 'remembered');
  assert.deepEqual(V.sectorFor(Object.assign({}, ev, { sectors: [] }), 'Parkett'), { code: 'Parkett', how: 'waiting' });
});

test('what a stored scan adds: new names, matched or not; nothing a person mapped changes', () => {
  const ev = { key: 'ev:1', venueId: 'cch', site: null, sectors: CCH };
  const now = Date.parse('2026-12-05T12:00:00Z');
  NM.attach([ev], [
    row({ id: 1, venue_id: 'cch', label: 'Parkett', codes: ['Parkett Links'], last_seen: '2026-12-05T08:00:00Z' }),
    row({ id: 2, venue_id: 'cch', label: 'Rang', how: 'auto', last_seen: '2026-12-05T08:00:00Z' }),
    row({ id: 3, venue_id: 'cch', label: 'Old', how: 'auto', last_seen: '2026-12-01T08:00:00Z' })
  ]);
  const out = NM.addSeen(ev, [
    { label: 'Parkett' }, { label: 'Parkett Mitte', platformId: '204' }, { label: 'Rang' }, { label: 'Balkon' }, { label: 'Old' }, { label: ' ' }, { label: 'parkett mitte' }
  ], 'viagogo', now);
  assert.deepEqual(out, [
    { label: 'Parkett Mitte', platform_id: '204', codes: ['Parkett Mitte'], how: 'auto' },
    { label: 'Balkon', platform_id: '', codes: [], how: 'auto' },
    { label: 'Old', platform_id: '', codes: [], how: 'auto' }
  ], 'new names (matched or not), and one not seen for a day; a known one seen today is not sent again');
});

test('the names in a stored scan and in a daily record', () => {
  const scan = { sections: { 204: { label: 'Parkett', listings: 3 }, 'name:BALKON': { label: '', listings: 1 } } };
  assert.deepEqual(NM.namesOfSummary(scan), [{ label: 'Parkett', platformId: '204', listings: 3 }, { label: 'BALKON', platformId: '', listings: 1 }]);
  const day = { kinds: { 'USD in': { sections: { 204: { label: 'Parkett', last: [5, 9, 80, 90] } } }, 'EUR out': { sections: { 204: { label: 'Parkett', last: [2, 2, 1, 1] } } } } };
  assert.deepEqual(NM.namesOfSummary(day), [{ label: 'Parkett', platformId: '204', listings: 5 }]);
  assert.deepEqual(NM.namesOfSummary(null), []);
});

test('the Sections check: per map sector, not mapped, tribunes, Not a section, unsold', () => {
  const ev = { key: 'ev:1', venueId: 'cch', site: null, sectors: CCH };
  NM.attach([ev], [
    row({ id: 1, venue_id: 'cch', label: 'Parkett', codes: ['Parkett Links', 'Parkett Mitte', 'Parkett Rechts'] }),
    row({ id: 2, venue_id: 'cch', label: 'Saal 2', codes: ['Rang Mitte'] }),
    row({ id: 3, venue_id: 'cch', label: 'Parking', how: 'off' }),
    row({ id: 4, venue_id: 'cch', label: 'Rang', how: 'auto' }),
    row({ id: 5, venue_id: 'cch', label: 'Shortside 4', market: 'stubhub', how: 'auto' })
  ]);
  const scans = { viagogo: { sections: { 1: { label: 'Parkett', listings: 4 }, 2: { label: 'Rang Links', listings: 2 }, 3: { label: 'Saal 2', listings: 1 }, 4: { label: 'Rang', listings: 7 }, 5: { label: 'Balkon', listings: 1 } } } };
  const c = NM.checkOf(ev, scans);
  const sec = code => c.sectors.find(s => s.code === code);
  assert.equal(c.sectors.length, 11, 'one row per map sector');
  assert.deepEqual(sec('Rang Links').names.viagogo.map(x => [x.label, x.listings]), [['Rang Links', 2]], 'a name today\'s rules match certainly counts as mapped');
  assert.deepEqual(sec('Rang Mitte').names.viagogo.map(x => x.label), ['Saal 2']);
  assert.equal(sec('Rang Mitte').listings.viagogo, 1);
  assert.deepEqual(c.zones.map(z => z.text), ['Parkett (Parkett Links, Mitte, Rechts)']);
  assert.deepEqual(c.off.map(x => x.label), ['Parking']);
  assert.deepEqual(c.unmapped.map(x => [x.market, x.label, x.listings, x.suggestion && x.suggestion.codes.length]),
    [['viagogo', 'Rang', 7, 3], ['viagogo', 'Balkon', 1, null], ['stubhub', 'Shortside 4', 0, null]], 'most listings first; Rang offered as a tribune');
  assert.deepEqual(c.counts, { viagogo: 2, stubhub: 1 });
  assert.equal(NM.warningOf(c.counts), '2 viagogo names and 1 StubHub name not mapped');
  assert.equal(NM.warningOf({ viagogo: 0 }), '');
  assert.deepEqual(c.unsold, ['Hochparkett Mitte', 'Hochparkett Links', 'Hochparkett Rechts', 'Rang Rechts', 'Seitenrang Rechts', 'Seitenrang Links'],
    'the map sectors no platform names (a tribune covers its own)');
  assert.equal(c.noSectors, false);
});

test('no sectors anywhere: the names become the venue\'s sections (asked first)', () => {
  const ev = { key: 'ev:9', venueId: 'v1', site: null, sectors: [] };
  NM.attach([ev], [row({ id: 1, venue_id: 'v1', label: 'Parking', how: 'off' })]);
  const c = NM.checkOf(ev, { viagogo: { sections: { a: { label: 'Block 10', listings: 2 }, b: { label: 'Block 9', listings: 1 }, c: { label: 'Parking', listings: 1 } } } });
  assert.equal(c.noSectors, true);
  assert.deepEqual(NM.sectionsFromNames(c), [{ code: '9', name: '' }, { code: '10', name: '' }], 'by their short names, in natural order, Not a section left out');
  const ga = NM.checkOf(ev, { viagogo: { sections: { a: { label: 'Floor General Admission', listings: 2 }, b: { label: 'General Admission', listings: 1 }, c: { label: 'Section 101', listings: 1 } } } });
  assert.deepEqual(NM.sectionsFromNames(ga), [{ code: '101', name: '' }, { code: 'GA', name: 'Floor General Admission' }],
    'names with one short name are one section; a renamed one says what it is');
});
