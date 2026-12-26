/* Run with:  node --test tests/
 *
 * Listing scans (docs/plans/listing-scans.md, 7.17.0): the marketplaces'
 * layouts (core/layouts.js), an event's scope and the schedule
 * (core/listscan.js), the layout and section figures a page carries
 * (core/stubhub.js, core/viagogo.js), compact rows, scopes and coverage in
 * stored scans (core/market.js), and the team's interval (core/settings.js).
 * The layouts are made-up stand-ins shaped like Sphere's on StubHub and
 * viagogo (2026-12-08). The scan PC per event (docs/plans/scan-devices.md,
 * 7.18.0): the pick, canScan, runnerOf, split, the picker and status texts,
 * and the two notifications it sends.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/util.js');
require('../core/profit.js');
require('../core/events.js');
require('../core/names.js');
require('../core/layouts.js');
require('../core/listscan.js');
require('../core/market.js');
require('../core/stubhub.js');
require('../core/viagogo.js');
const SK = require('../core/settings.js');
const L = SK.layouts, S = SK.listScan, M = SK.market;

/* ---------------- a venue, an event, a layout --------------------------- */

const VENUE = {
  id: 'sphere', name: 'Sphere',
  sections: [
    { code: '104', name: '', stand: 'Level 100' }, { code: '105', name: '', stand: 'Level 100' }, { code: '106', name: '', stand: 'Level 100' },
    { code: '201', name: '', stand: 'Level 200' }, { code: '202', name: '', stand: 'Level 200' }, { code: 'FLOOR', name: '' }
  ]
};
const name = (label, codes, how, market) => ({ venueId: 'sphere', eventKey: null, market: market || 'stubhub', key: SK.names.keyOf(label), label, codes, how: how || 'picked' });
const EV = (extra) => Object.assign({
  key: 'ev1', venueId: 'sphere', venue: VENUE, startsOn: '2027-01-10', status: 'scheduled',
  links: [{ market: 'viagogo', id: '161889173', url: '' }, { market: 'stubhub', id: '107524102', url: '' }],
  sectors: VENUE.sections.map(s => ({ id: s.code, code: s.code, name: s.code })),
  names: [name('Upper Tier', ['201', '202']), name('Parking', [], 'off'), name('Mystery Box', [], 'auto')],
  extra: {}
}, extra);
const SH_LAYOUT = () => L.clean({
  market: 'stubhub', layoutId: '1802335', label: 'Endstage', sections: [
    ['3322291', 'Section 106', 'Level 100'], ['3322289', 'Section 104', 'Level 100'], ['3322290', ' Section 105 ', 'Level 100'],
    ['3322310', 'Section 201', 'Level 200'], ['3322320', 'Upper Tier', 'Level 200'], ['3322400', 'Parking', ''],
    ['3322401', 'Mystery Box', 'Suites'], ['3322402', 'VIP Box', 'Suites'], ['3322500', 'Floor', 'Floor']
  ]
});

/* ---------------- core/layouts.js ------------------------------------------ */

test('a layout is cleaned: sections trimmed, sorted by id, bad and twice-seen ids left out; its sig follows its content', () => {
  const a = L.clean({ market: 'stubhub', layoutId: 1802335, label: ' Endstage ', sections: [['20', ' B ', 'Z'], ['3', 'A', ''], ['x1', 'bad', ''], ['20', 'again', ''], [' 100 ', 'C']] });
  assert.equal(a.layoutId, '1802335');
  assert.equal(a.label, 'Endstage');
  assert.deepEqual(a.sections, [['3', 'A', '', 'A'], ['20', 'B', 'Z', 'B'], ['100', 'C', '', 'C']], 'each with its short name');
  const b = L.clean({ market: 'stubhub', layoutId: '1802335', label: 'Endstage', sections: [{ id: '100', name: 'C' }, { sprite: '3', label: 'A' }, { id: 20, name: 'B', zoneName: 'Z' }] });
  assert.deepEqual(b.sections, a.sections, 'the readers\' object shapes too');
  assert.equal(b.sig, a.sig, 'the same layout in another order has the same sig');
  assert.notEqual(L.clean(Object.assign({}, b, { label: 'Endstage B', sections: b.sections })).sig, a.sig, 'another label is another sig');
  assert.equal(L.clean({ sections: [] }), null, 'no section: no layout');
  assert.equal(L.clean({ market: 'ebay', sections: [['1', 'A']] }).market, 'viagogo');
});

test('a viagogo map with no number is keyed by a hash of its section ids (T3), the same one every time', () => {
  const a = L.clean({ market: 'viagogo', layoutId: '', sections: [['1777148', '309', ''], ['1777116', '104', '']] });
  const b = L.clean({ market: 'viagogo', sections: [['1777116', '104', ''], ['1777148', '309 ', '']] });
  assert.match(a.layoutId, /^h:[0-9a-z]+$/);
  assert.equal(a.layoutId, b.layoutId);
  assert.ok(a.layoutId.length <= 40);
  assert.notEqual(L.clean({ market: 'viagogo', sections: [['1777116', '104', '']] }).layoutId, a.layoutId);
  assert.equal(L.clean({ market: 'viagogo', layoutId: '887225', sections: [['1', 'A']] }).layoutId, '887225');
  assert.match(L.clean({ market: 'viagogo', layoutId: 'not a key!', sections: [['1', 'A']] }).layoutId, /^h:/);
});

test('a platform_layouts row reads back as the layout, and put_layout gets what it takes', () => {
  const lay = SH_LAYOUT();
  const back = L.fromRow({ market: 'stubhub', layout_id: '1802335', venue_id: 'sphere', label: 'Endstage', sections: JSON.parse(JSON.stringify(lay.sections)), updated_at: '2026-12-10T10:00:00Z' });
  assert.equal(back.layoutId, '1802335');
  assert.equal(back.venueId, 'sphere');
  assert.equal(back.sig, lay.sig, 'the same sig as the page\'s: nothing to send');
  assert.deepEqual(L.toArg(lay), { id: '1802335', label: 'Endstage', sections: lay.sections.map(s => s.slice(0, 3)) }, 'the short names are the database\'s own');
  /* docs/plans/sector-short-names.md T3: a row from before short names reads the same, with the rule's */
  const three = L.fromRow({ market: 'stubhub', layout_id: '1802335', label: 'Endstage', sections: lay.sections.map(s => s.slice(0, 3)) });
  assert.deepEqual(three.sections, lay.sections);
  assert.equal(three.sig, lay.sig, 'the short names are not in the sig: no PC sends every layout again');
  const stored = L.fromRow({ market: 'stubhub', layout_id: '1', sections: [['1', 'Section 104', '', 'X104'], ['2', 'Block A', '', '']] });
  assert.deepEqual(stored.sections.map(s => s[3]), ['X104', 'A'], 'the database\'s short name when there is one, else the rule\'s');
});

test('short names: shown short, the name in the tooltip; two names with one short name say which (Q1)', () => {
  assert.equal(L.shortOf('Section 104'), '104');
  assert.deepEqual(L.display('Section 104'), { text: '104', title: 'Section 104' });
  assert.deepEqual(L.display(' VIP  Box '), { text: 'VIP Box', title: '' }, 'nothing to shorten: no tooltip');
  assert.deepEqual(L.displayAll(['Floor General Admission', 'General Admission', 'Section 104', 'GA']).map(d => d.text),
    ['GA (Floor General Admission)', 'GA (General Admission)', '104', 'GA'], 'only names that collide say which; one that is its short name stays');
  assert.deepEqual(L.displayAll(['Section 104', 'section 104']).map(d => d.text), ['104', '104'], 'the same name twice is no collision');
  assert.deepEqual(L.displayAll([]), []);
});

test('idsFor: sector codes -> the layout\'s section ids, through the event\'s names and today\'s rules (T5)', () => {
  const lay = SH_LAYOUT();
  const ev = EV();
  const r = L.idsFor(lay, ['104', '105', '999'], ev);
  assert.deepEqual(r.ids, ['3322289', '3322290'], '"Section 104" is 104 by today\'s rules');
  assert.deepEqual(r.missing, ['999'], 'a code no section is for');
  assert.deepEqual(r.byCode, { 104: ['3322289'], 105: ['3322290'] });
  assert.deepEqual(L.idsFor(lay, ['202'], ev).ids, ['3322320'], 'a tribune name counts for each of its sectors');
  assert.deepEqual(L.idsFor(lay, ['201'], ev).ids, ['3322310', '3322320']);
  assert.deepEqual(L.idsFor(lay, ['FLOOR'], ev).ids, ['3322500']);
  assert.deepEqual(L.idsFor(null, ['104'], ev), { ids: [], missing: ['104'], byCode: {} }, 'no layout: every code missing');
  assert.deepEqual(L.idsFor(lay, [], ev).ids, []);
  assert.equal(L.codesOfName(ev, 'Parking', 'stubhub'), null, 'Not a section');
  assert.deepEqual(L.codesOfName(ev, 'Mystery Box', 'stubhub'), [], 'not mapped, and no rule finds it');
  assert.deepEqual(L.idsForLabels(lay, ['vip box', 'Nowhere']), ['3322402'], 'an unmapped team listing finds its section by name');
  assert.deepEqual(L.idsForLabels(lay, ['Sec 104', 'Block 201']), ['3322289', '3322310'], 'or by its short name (T5)');
  assert.equal(L.nameOf(lay, '3322290'), 'Section 105');
});

test('fillVenue (D31): the missing sections only, by their short names, the zone as the stand; nothing existing changes', () => {
  const add = L.fillVenue({ sections: [{ code: '104', name: '', stand: 'Mine' }, { code: 'floor', name: '' }] }, SH_LAYOUT());
  assert.deepEqual(add, [
    { code: '105', name: '', stand: 'Level 100' }, { code: '106', name: '', stand: 'Level 100' }, { code: '201', name: '', stand: 'Level 200' },
    { code: 'Mystery Box', name: '', stand: 'Suites' }, { code: 'Parking', name: '' }, { code: 'Upper Tier', name: '', stand: 'Level 200' },
    { code: 'VIP Box', name: '', stand: 'Suites' }
  ]);
  assert.deepEqual(L.fillVenue({ sections: [] }, null), []);
  /* S4: names with one short name are one section; Q2: a renamed one says what it is; Q3: zones as they are */
  const ga = L.clean({ market: 'stubhub', layoutId: '9', sections: [['1', 'Floor General Admission', 'Floor'], ['2', 'General Admission', 'Floor'], ['3', 'Block A', 'Tribune North'], ['4', 'Standing', '']] });
  assert.deepEqual(L.fillVenue({ sections: [] }, ga), [
    { code: 'A', name: '', stand: 'Tribune North' }, { code: 'FS', name: 'Standing' }, { code: 'GA', name: 'Floor General Admission', stand: 'Floor' }
  ]);
  assert.deepEqual(L.fillVenue({ sections: [{ code: 'ga' }] }, ga).map(s => s.code), ['A', 'FS'], 'a short name the venue has is not added again');
  const full = { sections: Array.from({ length: 1999 }, (_, i) => ({ code: 'S' + i })) };
  assert.equal(L.fillVenue(full, SH_LAYOUT()).length, 1, 'never past the 2000 sections a venue takes');
});

test('filterUrl and filterOf: several sections in one address, the commas as they are; any other filter is noted (D28, D32)', () => {
  assert.equal(L.filterUrl('viagogo', '161889173', ['1777116', '1777117']), 'https://www.viagogo.com/E-161889173?quantity=0&sections=1777116,1777117');
  assert.equal(L.filterUrl('stubhub', '107524102', ['3322289']), 'https://www.stubhub.ie/event/107524102/?priceWithFees=false&sid=3322289');
  assert.equal(L.filterUrl('stubhub', '107524102', []), 'https://www.stubhub.ie/event/107524102/?priceWithFees=false', 'no ids: the clean page');
  assert.equal(L.filterUrl('viagogo', '12', ['1']), '', 'not an event id');
  const vg = s => ({ search: s });
  assert.deepEqual(L.filterOf('viagogo', vg('?quantity=0&sections=1777116%2C1777117&ticketClasses=5172')), { ids: ['1777116', '1777117'], other: false });
  assert.deepEqual(L.filterOf('viagogo', vg('?quantity=2&sections=1777116')), { ids: ['1777116'], other: true }, 'a quantity is another filter');
  assert.deepEqual(L.filterOf('viagogo', vg('?quantity=0')), { ids: [], other: false });
  assert.deepEqual(L.filterOf('stubhub', vg('?priceWithFees=false&sid=3322289,3322290&quantity=2')), { ids: ['3322289', '3322290'], other: true });
  assert.deepEqual(L.filterOf('stubhub', vg('?priceWithFees=false&sid=3322289,3322289')), { ids: ['3322289'], other: false });
});

test('filterProblem (T8): no layout, a sector without a section, more ids than the site takes, or most of the layout', () => {
  const lay = SH_LAYOUT();
  assert.equal(L.filterProblem('stubhub', ['3322289'], null, []), 'no-layout');
  assert.equal(L.filterProblem('stubhub', ['3322289'], lay, ['999']), 'unmapped');
  assert.equal(L.filterProblem('stubhub', [], lay, []), 'none');
  assert.equal(L.filterProblem('stubhub', lay.sections.slice(0, 7).map(s => s[0]), lay, []), 'most', '7 of 9 is over 70 %');
  assert.equal(L.filterProblem('stubhub', lay.sections.slice(0, 6).map(s => s[0]), lay, []), '');
  const big = { sections: Array.from({ length: 1000 }, (_, i) => [String(i + 1), 'S' + i, '']) };
  const ids = n => big.sections.slice(0, n).map(s => s[0]);
  assert.equal(L.filterProblem('stubhub', ids(100), big, []), '');
  assert.equal(L.filterProblem('stubhub', ids(101), big, []), 'too-many', 'StubHub takes 100');
  assert.equal(L.filterProblem('viagogo', ids(300), big, []), '');
  assert.equal(L.filterProblem('viagogo', ids(301), big, []), 'too-many', 'viagogo takes 300');
});

/* ---------------- core/listscan.js ------------------------------------------ */

test('settingOf: an event\'s scope and interval, normalised; settingValue writes only what differs from the defaults', () => {
  assert.deepEqual(S.settingOf(EV()), { scope: 'all', codes: [], every: null });
  assert.deepEqual(S.settingOf(EV({ extra: { listScan: { scope: 'picked', codes: [' 104 ', '104', '', 'FLOOR'], every: 45 } } })), { scope: 'picked', codes: ['104', 'FLOOR'], every: 60 });
  assert.deepEqual(S.settingOf(EV({ extra: { listScan: { scope: 'nope', every: 0 } } })), { scope: 'all', codes: [], every: 0 });
  assert.equal(S.settingOf(EV({ extra: { listScan: { every: 5000 } } })).every, 1440);
  assert.equal(S.settingOf(EV({ extra: { listScan: { every: 'x' } } })).every, null);
  assert.equal(S.settingValue({ scope: 'all' }), null, 'the defaults: nothing to keep');
  assert.deepEqual(S.settingValue({ scope: 'listed', codes: ['104'] }), { scope: 'listed' });
  assert.deepEqual(S.settingValue({ scope: 'picked', codes: ['104'], every: 120 }), { scope: 'picked', codes: ['104'], every: 120 });
  assert.deepEqual(S.settingValue({ every: 0 }), { scope: 'all', every: 0 });
});

test('minutesOf: the event\'s own interval, else the team\'s (an hour by default, D25)', () => {
  assert.equal(S.minutesOf(EV(), {}), 60);
  assert.equal(S.minutesOf(EV(), { listScanMin: 180 }), 180);
  assert.equal(S.minutesOf(EV(), { listScanMin: 0 }), 0, 'the team turned it off');
  assert.equal(S.minutesOf(EV(), { listScanMin: 45 }), 60, 'not a choice: the default');
  assert.equal(S.minutesOf(EV({ extra: { listScan: { every: 0 } } }), { listScanMin: 60 }), 0, 'off for this event');
  assert.equal(S.minutesOf(EV({ extra: { listScan: { every: 720 } } }), { listScanMin: 0 }), 720, 'on for this one');
  assert.equal(S.everyText(60), 'every hour');
  assert.equal(S.everyText(360, true), 'every 6 h (team)');
  assert.equal(S.everyText(0), 'off');
});

test('standsOf: each sector\'s stand from the venue, on the event\'s own spelling of its codes', () => {
  const ev = EV({ sectors: [{ id: 'a', code: 'Floor', name: '' }, { id: 'b', code: '104', name: '' }, { id: 'c', code: '201', name: '' }] });
  assert.deepEqual(S.standsOf(ev, VENUE), { 104: 'Level 100', 201: 'Level 200' });
  assert.deepEqual(S.standsOf({ sectors: [] }, VENUE), { 104: 'Level 100', 105: 'Level 100', 106: 'Level 100', 201: 'Level 200', 202: 'Level 200' }, 'no sectors of its own: the venue\'s codes');
  assert.deepEqual(S.standsOf(ev, null), {});
});

const TEAM = [
  { eventKey: 'ev1', market: 'stubhub', sectorId: '104', section: 'Section 104', status: 'Active' },
  { eventKey: null, market: 'stubhub', shEventId: '107524102', section: 'Section 105', status: '' },
  { eventKey: null, market: 'stubhub', shEventId: '107524102', section: 'VIP Box', status: 'active' },
  { eventKey: 'ev1', market: 'stubhub', section: 'Section 201', status: 'Sold' },
  { eventKey: 'ev1', market: 'viagogo', vgEventId: '161889173', section: '106', status: 'Active' },
  { eventKey: 'other', market: 'stubhub', shEventId: '999999', section: 'Section 202', status: 'Active' }
];

test('resolve: Everything, picked sectors, and why a scope is empty (D12)', () => {
  const lay = SH_LAYOUT();
  const all = S.resolve({ ev: EV(), market: 'stubhub', layout: lay });
  assert.equal(all.kind, 'all');
  assert.equal(all.codes, null, 'Everything');
  assert.equal(S.scopeRecord(all), null);
  assert.equal(S.scopeText(all), 'Everything');
  const picked = S.resolve({ ev: EV({ extra: { listScan: { scope: 'picked', codes: ['floor', '104', 'nope'] } } }), market: 'stubhub', layout: lay });
  assert.deepEqual([picked.codes, picked.ids, picked.missing, picked.filter, picked.problem], [['FLOOR', '104'], ['3322289', '3322500'], [], true, '']);
  assert.deepEqual(S.scopeRecord(picked), { kind: 'picked', codes: ['FLOOR', '104'], ids: ['3322289', '3322500'] });
  assert.equal(S.scopeText(picked), 'Picked sectors: FLOOR, 104');
  const none = S.resolve({ ev: EV(), setting: { scope: 'picked', codes: ['nope'] }, market: 'stubhub', layout: lay });
  assert.equal(none.why, 'nothing-picked');
  assert.equal(S.WHY[none.why], 'no sector is picked');
  assert.equal(S.resolve({ ev: EV(), setting: { scope: 'listed' }, teamPrices: [], market: 'stubhub', layout: lay }).why, 'no-listings');
});

test('resolve "Sectors with listings" (D5): the team\'s live listings on that market, by sector, section name, or the layout\'s name', () => {
  const lay = SH_LAYOUT();
  const r = S.resolve({ ev: EV(), setting: { scope: 'listed' }, teamPrices: TEAM, market: 'stubhub', layout: lay });
  assert.deepEqual(r.codes, ['104', '105'], 'sold listings, other markets and other events left out');
  assert.deepEqual(r.labels, ['VIP Box'], 'a name that maps to nothing is kept apart');
  assert.deepEqual(r.ids, ['3322289', '3322290', '3322402'], 'and found in the layout by its name');
  assert.equal(r.filter, true);
  const vg = S.resolve({ ev: EV(), setting: { scope: 'listed' }, teamPrices: TEAM, market: 'viagogo', layout: null });
  assert.deepEqual(vg.codes, ['106']);
  assert.deepEqual([vg.filter, vg.problem], [false, 'no-layout'], 'no layout yet: load everything and keep the scope (T8)');
  assert.equal(S.NO_FILTER[vg.problem], "the event's sections aren't known yet");
});

test('resolve "Tribunes with listings" (D6): the whole stand of each listed sector; a venue with no stands says so', () => {
  const lay = SH_LAYOUT();
  const r = S.resolve({ ev: EV(), venue: VENUE, setting: { scope: 'stands' }, teamPrices: TEAM.slice(0, 2), market: 'stubhub', layout: lay });
  assert.deepEqual(r.codes, ['104', '105', '106']);
  assert.deepEqual(r.ids, ['3322289', '3322290', '3322291']);
  const floorOnly = [{ eventKey: 'ev1', market: 'stubhub', sectorId: 'FLOOR', status: 'Active' }];
  assert.deepEqual(S.resolve({ ev: EV(), venue: VENUE, setting: { scope: 'stands' }, teamPrices: floorOnly, market: 'stubhub', layout: lay }).codes, ['FLOOR'], 'a sector with no stand is itself');
  assert.equal(S.resolve({ ev: EV(), venue: { sections: [] }, setting: { scope: 'stands' }, teamPrices: TEAM, market: 'stubhub', layout: lay }).why, 'no-stands');
});

test('inScope: a row by its section id; one without an id only when its name maps to a scope sector (risk 18)', () => {
  const scope = { kind: 'picked', codes: ['104'], ids: ['3322289'] };
  assert.equal(S.inScope({ k: '3322289' }, scope), true);
  assert.equal(S.inScope({ k: '3322290' }, scope), false, 'viagogo\'s card from another sector');
  assert.equal(S.inScope({ k: 'name:SECTION 104', label: 'Section 104' }, scope, EV(), 'stubhub'), true);
  assert.equal(S.inScope({ k: 'name:WEST', label: 'West' }, scope, EV(), 'stubhub'), false);
  assert.equal(S.inScope({ k: 'name:SECTION 104', label: 'Section 104' }, scope), false, 'no event: no way to tell');
  assert.equal(S.inScope({ k: '1' }, null), true, 'Everything');
  const noIds = { kind: 'picked', codes: ['104'], ids: [] };
  assert.equal(S.inScope({ k: '777', label: 'Section 104' }, noIds, EV(), 'stubhub'), true, 'a page loaded whole (no layout yet): by its name');
  assert.equal(S.inScope({ k: '778', label: 'Section 106' }, noIds, EV(), 'stubhub'), false);
  assert.equal(S.inScope({ k: '3322291', label: 'Section 106' }, scope, EV(), 'stubhub'), false, 'an ID outside the scope whose name maps outside it too');
});

test('covers (D23): a scan resets the timer only when it holds the whole of the event\'s scope', () => {
  const ev = { kind: 'listed', codes: ['104', '105'], ids: ['1', '2'] };
  assert.equal(S.covers(null, ev), true, 'Everything covers any');
  assert.equal(S.covers({ kind: 'picked', codes: ['104', '105', '106'], ids: ['1', '2', '3'] }, ev), true);
  assert.equal(S.covers({ kind: 'picked', codes: ['104'], ids: ['1'] }, ev), false);
  assert.equal(S.covers({ kind: 'picked', codes: ['104'], ids: ['1'] }, null), false, 'a scoped scan never covers Everything');
  assert.equal(S.covers({ kind: 'picked', codes: ['104', '105'], ids: [] }, { kind: 'listed', codes: ['104', '105'], ids: [] }), true, 'by codes when there are no ids');
});

test('plan (D3, D27): due scans, most overdue first and enrolled-but-never-timed before all; over, cancelled, left out and off events skipped', () => {
  const now = Date.UTC(2027, 0, 5, 12);
  const H = 3600e3;
  const ev = (key, extra) => EV(Object.assign({ key, links: [{ market: 'viagogo', id: key.replace(/\D/g, '') }, { market: 'stubhub', id: '9' + key.replace(/\D/g, '') }] }, extra));
  const events = [
    ev('e10000'), ev('e20000'), ev('e30000'), ev('e40000', { startsOn: '2027-01-01' }), ev('e50000', { status: 'cancelled' }),
    ev('e60000', { extra: { listScan: { every: 0 } } }), ev('e70000'), ev('e80000', { extra: { listScan: { every: 360 } } })
  ];
  const last = { 'viagogo:10000': now - 3 * H, 'viagogo:20000': now - 30 * 60000, 'viagogo:30000': now - 2 * H, 'viagogo:80000': now - 2 * H, 'viagogo:60000': 0 };
  const enrolled = new Set(events.flatMap(e => [`viagogo:${e.key.replace(/\D/g, '')}`, `stubhub:9${e.key.replace(/\D/g, '')}`]));
  const items = S.plan(events, {}, last, { listScanMin: 60 }, now, { leftOut: ['e70000'], enrolled });
  assert.deepEqual(items.map(i => [i.market, i.platformId, i.never]), [['viagogo', '10000', false], ['viagogo', '30000', false]]);
  assert.equal(items[0].overdueBy, 2 * H);
  assert.equal(items[0].dueAt, now - 2 * H);
  const withSh = S.plan(events, {}, last, { listScanMin: 60 }, now, { stubhub: true, leftOut: new Set(['e70000']), enrolled });
  assert.deepEqual(withSh.slice(0, 2).map(i => i.never), [true, true], 'enrolled but no timed scan yet: first');
  assert.ok(withSh.some(i => i.market === 'stubhub' && i.platformId === '910000'), 'StubHub only on a PC that reads it');
  assert.ok(!withSh.some(i => i.platformId === '40000' || i.platformId === '50000' || i.platformId === '60000' || i.platformId === '70000'));
  const twice = S.plan([ev('e10000'), ev('e10000', { key: 'copy' })], {}, {}, {}, now, { enrolled });
  assert.equal(twice.length, 1, 'one platform event is one item, whichever events link it');
  assert.equal(S.plan(events, {}, last, { listScanMin: 0 }, now, { enrolled }).length, 0, 'the team turned it off');
  assert.equal(S.nextDue(events[0], 'viagogo', '10000', last, {}), now - 2 * H);
  assert.equal(S.nextDue(events[0], 'stubhub', '910000', last, {}), 0, 'never scanned: due now');
  assert.equal(S.nextDue(events[5], 'viagogo', '60000', last, {}), null, 'off');
});

test('plan (D35): only pages someone scanned by hand, per platform; scheduleOf says which wait for that', () => {
  const now = Date.UTC(2027, 0, 5, 12);
  const H = 3600e3;
  const ev = (key, extra) => EV(Object.assign({ key, links: [{ market: 'viagogo', id: key.replace(/\D/g, '') }, { market: 'stubhub', id: '9' + key.replace(/\D/g, '') }] }, extra));
  const events = [ev('e10000'), ev('e20000'), ev('e30000', { extra: { listScan: { every: 0 } } })];
  const last = { 'viagogo:10000': now - 2 * H };
  const keys = items => items.map(i => S.keyOf(i.market, i.platformId));
  assert.deepEqual(S.plan(events, {}, last, {}, now, { stubhub: true }), [], 'no enrolled set: nothing is due');
  assert.deepEqual(S.plan(events, {}, last, {}, now, { stubhub: true, enrolled: [] }), [], 'none enrolled: nothing is due');
  const enrolled = new Set(['viagogo:10000', 'stubhub:920000', 'viagogo:30000']);
  assert.deepEqual(keys(S.plan(events, {}, last, {}, now, { stubhub: true, enrolled })), ['stubhub:920000', 'viagogo:10000'],
    'only enrolled pages; the viagogo page of e20000 and the StubHub page of e10000 wait for their own first scan; e30000 is off');
  assert.deepEqual(keys(S.plan(events, {}, last, {}, now, { stubhub: true, enrolled: ['viagogo:10000'] })), ['viagogo:10000'], 'a list works as well as a Set');

  assert.deepEqual(S.scheduleOf(events[0], 'stubhub', '910000', last, {}, enrolled, now), { state: 'first', at: null }, 'not scanned by hand yet');
  assert.deepEqual(S.scheduleOf(events[0], 'viagogo', '10000', last, {}, enrolled, now), { state: 'due', at: now - H });
  assert.deepEqual(S.scheduleOf(events[1], 'stubhub', '920000', last, {}, enrolled, now), { state: 'due', at: 0 }, 'enrolled, no timed scan yet: due now');
  assert.deepEqual(S.scheduleOf(events[0], 'viagogo', '10000', { 'viagogo:10000': now - 10 * 60000 }, {}, enrolled, now), { state: 'later', at: now + 50 * 60000 });
  assert.deepEqual(S.scheduleOf(events[2], 'viagogo', '30000', last, {}, enrolled, now), { state: 'off', at: null }, 'off wins over enrolled');
  assert.deepEqual(S.scheduleOf(events[2], 'viagogo', '30000', last, {}, [], now), { state: 'off', at: null }, 'and over not enrolled');
});

/* ---------------- the pages: core/stubhub.js, core/viagogo.js -------------- */

test('StubHub: the event\'s layout and its own figures per section, from the page\'s state (D30, D33)', () => {
  const st = {
    event: { venueConfig: { id: 1802335, description: ' Endstage Thrusts ', seatingZones: [
      { id: 1, name: 'Lower Bowl', seatingSections: [{ id: 3322290, name: 'Section 105' }, { id: 3322289, name: 'Section 104' }] },
      { id: 2, name: 'Floor', seatingSections: [{ id: 3322500, name: 'Floor GA' }] }] } },
    listings: { sectionStats: [
      { sectionId: 3322289, sectionName: 'Section 104', totalListings: 19, totalTickets: 52, minTicketPrice: 383.0000152, minTicketPriceWithCurrency: { amount: 383, currency: 'USD' }, medianTicketPrice: 450.5, maxTicketPrice: 920 },
      { sectionId: 'x', totalListings: 1 }] }
  };
  const raw = SK.stubhub.readLayout(st);
  assert.deepEqual(raw, { market: 'stubhub', layoutId: '1802335', label: 'Endstage Thrusts', sections: [['3322290', 'Section 105', 'Lower Bowl'], ['3322289', 'Section 104', 'Lower Bowl'], ['3322500', 'Floor GA', 'Floor']] });
  assert.deepEqual(L.clean(raw).sections.map(s => s[0]), ['3322289', '3322290', '3322500']);
  assert.deepEqual(SK.stubhub.sectionStatsOf(st), { 3322289: [19, 52, 383, 450.5, 920, 'Section 104'] });
  assert.equal(SK.stubhub.readLayout({ event: {} }), null);
  assert.equal(SK.stubhub.sectionStatsOf({ listings: {} }), null, 'no figures: a page that loaded no list (T10)');
  assert.deepEqual(SK.stubhub.sectionStatsOf({ listings: { sectionStats: [] } }), {}, 'figures for no section: nothing listed');
});

/* a viagogo page with its map: what core/viagogo.js asks of it */
function vgDoc({ sections = [], links = [], scripts = [] } = {}) {
  const g = ([sprite, label, eid]) => ({
    getAttribute: a => (a === 'sprite-identifier' ? sprite : null),
    querySelector: s => (s === 'text' ? { textContent: label } : s === '[eid]' ? { getAttribute: () => eid } : null)
  });
  return {
    querySelectorAll: s => {
      if (s === 'g[sprite-identifier]') return sections.map(g);
      if (/^link\[href\*="\/geojson\/"\]/.test(s)) return links.map(h => ({ getAttribute: a => (a === 'href' ? h : null) }));
      if (s === 'script:not([src])') return scripts.map(t => ({ textContent: t }));
      return [];
    }
  };
}

test('viagogo: the map\'s number from its preload link or its inline data, else a hash key; the sections from the map (T3)', () => {
  const sections = [['s1777116', '104', '5172'], ['s1777148', '309', '5173'], ['bad', 'x', '1']];
  const fromLink = SK.viagogo.readLayout(vgDoc({ sections, links: ['https://img.vggcdn.net/svgnew/geojson/e1/887225.geojson'] }));
  assert.deepEqual(fromLink, { market: 'viagogo', layoutId: '887225', label: '', sections: [['1777116', '104', ''], ['1777148', '309', '']] }, 'no zone: viagogo\'s zone ids move');
  const fromScript = SK.viagogo.readLayout(vgDoc({ sections, scripts: ['var a = 1;', '{"svgMapUrl":"https:\\/\\/img.vggcdn.net\\/SvgV2\\/887219.svg"}'] }));
  assert.equal(fromScript.layoutId, '887219', 'the inline data, its slashes escaped');
  assert.equal(SK.viagogo.readLayout(vgDoc({ sections, scripts: ['"svgMapUrl": "https://img.vggcdn.net/SvgV2/887220.svg"'] })).layoutId, '887220');
  const none = SK.viagogo.readLayout(vgDoc({ sections }));
  assert.equal(none.layoutId, '');
  assert.match(L.clean(none).layoutId, /^h:/);
  assert.equal(SK.viagogo.readLayout(vgDoc()), null, 'no map: no layout');
});

test('viagogo: every section picked in the address, and an address picking several', () => {
  const loc = new URL('https://www.viagogo.com/x/E-161889173?quantity=0&sections=1777116,1777117,x,1777116&ticketClasses=5172');
  assert.deepEqual(SK.viagogo.selectedSectionsOf(loc), ['1777116', '1777117']);
  assert.deepEqual(SK.viagogo.selectedSectionOf(loc), { sprite: '1777116', zone: '5172' }, 'the first one, as before');
  const url = SK.viagogo.sectionUrl(loc, [{ sprite: '1', zone: '9' }, { sprite: '2', zone: '9' }, { sprite: '3', zone: '8' }]);
  assert.match(url, /sections=1,2,3&ticketClasses=9,8/);
  assert.match(SK.viagogo.sectionUrl(loc, { sprite: '1777148', zone: '5173' }), /sections=1777148&ticketClasses=5173/);
  assert.equal(new URL(SK.viagogo.sectionUrl(loc, null)).searchParams.get('sections'), '');
});

/* ---------------- stored scans: compact rows, scopes, coverage -------------- */

const vrow = (id, k, label, price, extra) => Object.assign({ id, anon: false, k, label, row: '', price, currency: 'USD', qtyMin: 2, qtyMax: 2, features: [], mine: false, sold: false }, extra);
const scan = (rows, at, extra) => Object.assign({ v: 1, id: String(at), eventId: '107524102', market: 'stubhub', name: 'Sphere', start: '', at, savedAt: at, complete: true, signedIn: true, currency: 'USD', shown: rows.length, total: rows.length, scope: null, rows }, extra);

test('compact rows (D34): the section name once per section, defaults left out; read back whole, old scans as they were', () => {
  const rows = [
    vrow('1', '3322289', 'Section 104', 383),
    vrow('2', '3322289', 'Section 104', 400, { row: '10', qtyMin: null, qtyMax: null, features: ['Aisle'], tags: ['Instant Download'], mine: true }),
    vrow('3', '3322290', 'Section 105', 410, { currency: 'EUR', anon: true, sold: true }),
    vrow('4', 'name:WEST', 'West', 50, { label: 'West' })
  ];
  const c = M.compactRows(rows, 'USD');
  assert.deepEqual(c.labels, { 3322289: 'Section 104', 3322290: 'Section 105', 'name:WEST': 'West' });
  assert.deepEqual(c.rows[0], { id: '1', k: '3322289', price: 383, qtyMin: 2, qtyMax: 2 });
  assert.deepEqual(c.rows[1], { id: '2', k: '3322289', row: '10', price: 400, features: ['Aisle'], mine: true, tags: ['Instant Download'] });
  assert.deepEqual(c.rows[2], { id: '3', anon: true, k: '3322290', price: 410, currency: 'EUR', qtyMin: 2, qtyMax: 2, sold: true });
  assert.deepEqual(M.expandRows(c.rows, { labels: c.labels, currency: 'USD' }), rows, 'whole again');
  assert.ok(JSON.stringify(c).length < JSON.stringify(rows).length * 0.75, 'and a good deal smaller');
  const odd = M.compactRows([vrow('1', '9', 'A', 1), vrow('2', '9', 'B', 1)], 'USD');
  assert.equal(odd.rows[1].label, 'B', 'a row named otherwise than its section keeps its own name');
  assert.deepEqual(M.expandRows(odd.rows, { labels: odd.labels, currency: 'USD' }).map(r => r.label), ['A', 'B']);
  assert.equal(M.expandRows(rows, { labels: null }), rows, 'a scan from before 7.17.0 passes through');
});

test('scanToRow writes compact rows, labels and the scope; scanFromRow gives the scan back whole', () => {
  const scope = { kind: 'picked', codes: ['104'], ids: ['3322289'] };
  const s = scan([vrow('1', '3322289', 'Section 104', 383), vrow('2', '3322289', 'Section 104', 390, { sold: true })], 5000, { scope });
  const r = M.scanToRow(s, { eventKey: 'ev1', by: 'Office PC' });
  assert.deepEqual(r.scope, scope);
  assert.deepEqual(r.labels, { 3322289: 'Section 104' });
  assert.equal(r.rows[0].label, undefined);
  assert.equal(r.listings, 1, 'only listings for sale');
  const back = M.scanFromRow(JSON.parse(JSON.stringify(Object.assign({ id: 9, created_at: new Date(5000).toISOString() }, r))));
  assert.deepEqual(back.rows, s.rows);
  assert.deepEqual(back.scope, scope);
  assert.deepEqual(back.labels, { 3322289: 'Section 104' }, 'kept, for rows fetched later');
  assert.equal(M.scanToRow(scan([], 1, { scope: { kind: 'all' } })).scope, null, 'Everything is stored as none');
  const zero = M.scanToRow(scan([], 1, { scope }));
  assert.deepEqual([zero.rows, zero.labels, zero.listings], [[], {}, 0], 'a scoped scan with nobody selling');
  const old = M.scanFromRow({ scanned_at: new Date(1).toISOString(), currency: 'USD', rows: [vrow('1', '9', 'E101', 5)] });
  assert.equal(old.rows[0].label, 'E101', 'an old scan\'s rows as they are');
  assert.equal(old.scope, null);
  assert.equal(M.scanFromRow({ scanned_at: new Date(1).toISOString(), labels: { 9: 'E101' } }).rows, null, 'listed without its rows');
});

test('the timer flag (D23): a scan of Everything always restarts the event timer; a scoped one only when it says so', () => {
  const scope = { kind: 'picked', codes: ['104'], ids: ['3322289'] };
  assert.equal(M.scanToRow(scan([vrow('1', '3322289', 'Section 104', 383)], 1)).resets, true, 'Everything');
  assert.equal(M.scanToRow(scan([], 1, { scope })).resets, false, 'scoped, by hand');
  assert.equal(M.scanToRow(scan([], 1, { scope, resets: true })).resets, true, 'scoped, covering the whole scope');
  assert.equal(M.scanFromRow({ scanned_at: new Date(1).toISOString(), resets: false }).resets, false);
  assert.equal(M.scanFromRow({ scanned_at: new Date(1).toISOString() }).resets, true, 'a scan from before: of Everything');
  const ev = EV({ extra: { listScan: { scope: 'picked', codes: ['104', 'FLOOR'] } } });
  const own = S.scopeRecord(S.resolve({ ev, market: 'stubhub', layout: SH_LAYOUT() }));
  assert.equal(S.covers({ kind: 'picked', codes: ['104', 'FLOOR', '105'], ids: ['3322289', '3322500', '3322290'] }, own), true);
  assert.equal(S.covers({ kind: 'picked', codes: ['104'], ids: ['3322289'] }, own), false);
  assert.equal(S.covers(null, own), true, 'Everything covers any scope');
});

test('deleting a stored scan (D36, T14): the scan measured against it, and the one before it, from the list alone; its changes measured again', () => {
  const H = 3600e3;
  const sum = (kind, fromId) => ({ kind, delta: fromId ? { fromId } : null });
  const list = [
    { dbId: '1', at: 1 * H, summary: sum('sh|USD', null) },
    { dbId: '2', at: 2 * H, summary: sum('sh|EUR', null) },
    { dbId: '3', at: 3 * H, summary: sum('sh|USD', '1') },
    { dbId: '4', at: 4 * H, summary: sum('sh|USD', '3') },
    { dbId: '5', at: 5 * H, summary: sum('sh|EUR', '2') }
  ];
  const ids = x => [x.next && x.next.dbId, x.before && x.before.dbId];
  assert.deepEqual(ids(M.afterDelete(list, '3')), ['4', '1'], 'the scan after it, against the one before it of its kind');
  assert.deepEqual(ids(M.afterDelete(list, 3)), ['4', '1'], 'a number id too');
  assert.deepEqual(ids(M.afterDelete(list, '1')), ['3', null], 'nothing before it: its changes are cleared');
  assert.deepEqual(ids(M.afterDelete(list, '4')), [null, null], 'the newest: nothing depends on it');
  assert.deepEqual(ids(M.afterDelete(list, '2')), ['5', null], 'the scan before of another kind does not count');
  assert.deepEqual(ids(M.afterDelete([], '9')), [null, null]);
  const a = scan([vrow('1', '3322289', 'Section 104', 383), vrow('2', '3322289', 'Section 104', 390)], 1 * H, { dbId: '1' });
  const c = scan([vrow('1', '3322289', 'Section 104', 383)], 3 * H, { dbId: '3' });
  const d = M.redelta(c, a);
  assert.equal(d.fromId, '1');
  assert.equal(d.gone.listings, 1, 'measured against the scan before the deleted one');
  assert.deepEqual(d, M.scanSummary(c, a).delta);
  assert.equal(M.redelta(c, null), null);
  assert.equal(M.redelta(c, Object.assign({}, a, { currency: 'EUR' })), null, 'another kind');
  assert.equal(M.redelta(Object.assign({}, c, { rows: null }), a), null, 'rows needed');
});

test('two scans with scopes are compared on what both covered (D14): nothing outside is "gone" or "new"', () => {
  const all = scan([vrow('1', '10', 'A', 20), vrow('2', '11', 'B', 30), vrow('3', '12', 'C', 40)], 1000);
  const onlyA = scan([vrow('1', '10', 'A', 18), vrow('9', '10', 'A', 25)], 2000, { scope: { kind: 'picked', codes: ['A'], ids: ['10'] } });
  const d = M.diffScans(all, onlyA);
  assert.deepEqual(d.overlap, ['10']);
  assert.deepEqual(d.changes.map(c => [c.kind, c.k]).sort(), [['changed', '10'], ['new', '10']]);
  assert.equal(d.totals.removed, 0, 'B and C are not gone: the scan did not read them');
  assert.equal(M.diffScans(all, all).overlap, null, 'two scans of Everything: everything, as before');
  const bc = scan([vrow('2', '11', 'B', 31)], 3000, { scope: { kind: 'picked', codes: ['B', 'C'], ids: ['11', '12'] } });
  const dd = M.diffScans(all, bc);
  assert.deepEqual(dd.changes.map(c => [c.kind, c.k]).sort(), [['changed', '11'], ['gone', '12']], 'C was in scope and is empty now: gone');
  const cmp = M.compareScans([all, onlyA, bc]);
  assert.deepEqual(cmp.overlap, [], 'no section all three read');
  assert.equal(cmp.tracks.length, 0);
  const sum = M.scanSummary(onlyA, all);
  assert.equal(sum.delta.shared, 1);
  assert.equal(sum.delta.gone.listings, 0);
  assert.deepEqual(sum.delta.sections['10'].min, [20, 18]);
  assert.equal(M.scanSummary(all, null).delta, null);
  assert.equal('shared' in M.scanSummary(all, all).delta, false);
});

test('a scoped StubHub scan keeps StubHub\'s figures for the sections outside its scope, never for those in it (D33)', () => {
  const scope = { kind: 'picked', codes: ['104'], ids: ['3322289'] };
  const stats = { 3322289: [19, 52, 383, 450, 920, 'Section 104'], 3322290: [29, 70, 300, 410, 800, 'Section 105'] };
  const s = scan([vrow('1', '3322289', 'Section 104', 383)], 1000, { scope, sectionStats: stats });
  assert.deepEqual(M.scanSummary(s, null).outside, { 3322290: [29, 70, 300, 410, 800, 'Section 105'] });
  assert.equal('outside' in M.scanSummary(Object.assign({}, s, { scope: null }), null), false, 'a scan of Everything has the rows');
  const snap = M.snapshotOf(M.emptyStore('107524102', 'stubhub'), { scope, sectionStats: stats }, 1000);
  assert.deepEqual([snap.scope, snap.sectionStats], [scope, stats], 'the drawer hands both to the snapshot');
});

test('dayOf: each section says how many scans read it (covered) or only had StubHub\'s figures (seen); sales only from rows (D21)', () => {
  const T0 = Date.UTC(2026, 11, 10, 9), H = 3600e3;
  const scopeA = { kind: 'picked', codes: ['A'], ids: ['10'] };
  const s1 = scan([vrow('1', '10', 'A', 20), vrow('2', '11', 'B', 30)], T0);
  const s2 = scan([vrow('1', '10', 'A', 20)], T0 + H, { scope: scopeA, sectionStats: { 11: [3, 6, 25, 30, 40, 'B'], 12: [1, 2, 99, 99, 99, 'C'] } });
  const s3 = scan([], T0 + 2 * H, { scope: scopeA, sectionStats: { 11: [2, 4, 28, 30, 31, 'B'] } });
  s1.summary = M.scanSummary(s1, null);
  s2.summary = M.scanSummary(s2, s1);
  s3.summary = M.scanSummary(s3, s2);
  const k = M.dayOf([s1, s2, s3]).kinds['sh|USD'];
  assert.deepEqual([k.sections['10'].covered, k.sections['10'].seen], [3, 0]);
  assert.deepEqual(k.sections['10'].sold, [1, 2, 40], 'A sold out in the last scan, which read it');
  assert.deepEqual([k.sections['11'].covered, k.sections['11'].seen], [1, 2]);
  assert.deepEqual(k.sections['11'].sold, [0, 0, 0], 'B was outside the later scans: never "sold"');
  assert.deepEqual(k.sections['11'].last, [2, 4, 28, 30], 'its last figures are StubHub\'s');
  assert.equal(k.sections['11'].low, 25);
  assert.deepEqual([k.sections['12'].label, k.sections['12'].covered, k.sections['12'].seen], ['C', 1, 1]);
  assert.deepEqual(k.sections['10'].last, [0, 0, null, null], 'A empty at the last scan that read it');
  assert.deepEqual(k.points.map(p => p.length), [5, 6, 6], 'a scoped scan\'s point says so');
});

/* ---------------- core/settings.js ------------------------------------------ */

test('the team\'s interval: listScanMin, an hour by default, one of the choices, shared by the team', () => {
  assert.equal(SK.settings.normalize({}).listScanMin, 60);
  assert.equal(SK.settings.normalize({ listScanMin: 360 }).listScanMin, 360);
  assert.equal(SK.settings.normalize({ listScanMin: '0' }).listScanMin, 0);
  assert.equal(SK.settings.normalize({ listScanMin: 45 }).listScanMin, 60);
  assert.equal(SK.settings.scopeOf('listScanMin'), 'team');
  assert.equal(SK.settings.scopeOf('vgAutoScan'), 'device');
  assert.deepEqual(SK.settings.LIST_SCAN_CHOICES, S.EVERY_CHOICES, 'settings and listscan agree');
});

/* ---------------- the scan PC (docs/plans/scan-devices.md, 7.18.0) ---------- */

const NOW = Date.parse('2026-12-17T12:00:00Z');
const MIN = 60e3;
const ok = { on: true, pausedUntil: 0, since: 0 };
const PC = (id, extra) => Object.assign({ id, userId: 'u-' + id, name: id, lastSeen: NOW - MIN, scan: { viagogo: ok, stubhub: Object.assign({ site: true }, ok) } }, extra);
const picked = (id, more) => EV({ extra: Object.assign({ device: { listScan: id } }, more || {}) });

test('the pick lives in extra.device, task by task; setting or clearing it keeps the rest of extra (P21)', () => {
  assert.equal(S.deviceOf(EV()), '');
  assert.equal(S.deviceOf(picked('pc-home')), 'pc-home');
  assert.equal(S.deviceOf(EV({ extra: { device: { later: 'pc-x' } } })), '', 'another task\'s PC is not the scan PC');
  assert.equal(S.deviceOf(EV({ extra: { device: 'pc-home' } })), '', 'a bad shape reads as none');
  const extra = { listScan: { every: 180 }, sweepMin: 30 };
  const set = S.deviceValue(extra, 'pc-home');
  assert.deepEqual(set, { listScan: { every: 180 }, sweepMin: 30, device: { listScan: 'pc-home' } });
  assert.deepEqual(extra, { listScan: { every: 180 }, sweepMin: 30 }, 'a new object: the old one is untouched');
  assert.deepEqual(S.deviceValue(set, null), extra, 'cleared: the empty device goes');
  assert.deepEqual(S.deviceValue({ device: { listScan: 'a', later: 'b' } }, ''), { device: { later: 'b' } }, 'another task\'s pick stays');
});

test('canScan: offline after 15 min, a PC before 7.18.0, switched off, StubHub off, paused (P2, P6, P7, P10)', () => {
  assert.deepEqual(S.canScan(PC('a'), 'viagogo', NOW), { why: '', since: 0 });
  assert.deepEqual(S.canScan(PC('a', { lastSeen: NOW - 15 * MIN }), 'viagogo', NOW), { why: '', since: 0 }, '15 min exactly is still online');
  assert.deepEqual(S.canScan(PC('a', { lastSeen: NOW - 16 * MIN }), 'viagogo', NOW), { why: 'offline', since: NOW - 16 * MIN }, 'since: when it was last seen');
  assert.equal(S.canScan(PC('a', { scan: {} }), 'viagogo', NOW).why, 'old', '{} = before 7.18.0 = can\'t scan');
  assert.equal(S.canScan(PC('a', { scan: null }), 'stubhub', NOW).why, 'old');
  const off = { on: false, pausedUntil: 0, since: NOW - 5 * MIN };
  assert.deepEqual(S.canScan(PC('a', { scan: { viagogo: off, stubhub: ok } }), 'viagogo', NOW), { why: 'off', since: NOW - 5 * MIN });
  assert.equal(S.canScan(PC('a', { scan: { viagogo: ok, stubhub: Object.assign({}, off, { site: false }) } }), 'stubhub', NOW).why, 'stubhub-off');
  assert.equal(S.canScan(PC('a', { scan: { viagogo: ok, stubhub: off } }), 'stubhub', NOW).why, 'off', 'StubHub on there, its switch off');
  const paused = { on: true, pausedUntil: NOW + 60 * MIN, since: NOW - MIN };
  assert.equal(S.canScan(PC('a', { scan: { viagogo: paused, stubhub: ok } }), 'viagogo', NOW).why, 'paused');
  assert.equal(S.canScan(PC('a', { scan: { viagogo: Object.assign({}, paused, { pausedUntil: NOW - 1 }), stubhub: ok } }), 'viagogo', NOW).why, '', 'a pause that ended');
  assert.equal(S.canScan(null, 'viagogo', NOW).why, 'gone');
});

test('runnerOf: the team, the picked PC, or a takeover; one PC for both platforms, StubHub alone falls back (T1, P7)', () => {
  const devs = [PC('pc-home'), PC('pc-office', { lastSeen: NOW - 20 * MIN })];
  const team = S.runnerOf(EV(), 'viagogo', devs, NOW);
  assert.equal(team.mode, 'team');
  const r = S.runnerOf(picked('pc-home'), 'viagogo', devs, NOW);
  assert.deepEqual([r.mode, r.deviceId, r.device.id, r.why], ['picked', 'pc-home', 'pc-home', '']);
  const t = S.runnerOf(picked('pc-office'), 'viagogo', devs, NOW);
  assert.deepEqual([t.mode, t.why, t.since], ['takeover', 'offline', NOW - 20 * MIN]);
  assert.deepEqual(S.runnerOf(picked('pc-gone'), 'viagogo', devs, NOW).mode, 'team', 'a PC no longer listed: the team');
  const noSh = [PC('pc-home', { scan: { viagogo: ok, stubhub: { on: false, pausedUntil: 0, since: NOW - MIN, site: false } } })];
  assert.equal(S.runnerOf(picked('pc-home'), 'viagogo', noSh, NOW).mode, 'picked');
  assert.deepEqual([S.runnerOf(picked('pc-home'), 'stubhub', noSh, NOW).mode, S.runnerOf(picked('pc-home'), 'stubhub', noSh, NOW).why], ['takeover', 'stubhub-off']);
  assert.equal(S.runnerOf(picked('pc-home'), 'viagogo', { 'pc-home': PC('pc-home') }, NOW).mode, 'picked', 'devices as a map too');
});

test('split: this PC\'s own, the team\'s (none picked, or a takeover), and others\' left alone, in plan\'s order (T6, P20)', () => {
  const events = {
    mine: Object.assign(picked('pc-home'), { key: 'mine' }),
    free: Object.assign(EV(), { key: 'free' }),
    down: Object.assign(picked('pc-office'), { key: 'down' }),
    away: Object.assign(picked('pc-lab'), { key: 'away' })
  };
  const devs = [PC('pc-home'), PC('pc-office', { lastSeen: NOW - 60 * MIN }), PC('pc-lab')];
  const item = (eventKey, overdueBy) => ({ eventKey, market: 'viagogo', platformId: '1' + eventKey, every: 60, dueAt: NOW - overdueBy, overdueBy, never: false });
  const items = [item('down', 50), item('away', 40), item('free', 30), item('mine', 20)];
  const s = S.split(items, events, devs, 'pc-home', NOW);
  assert.deepEqual(s.mine.map(x => x.eventKey), ['mine']);
  assert.deepEqual(s.team.map(x => x.eventKey), ['down', 'free'], 'the offline PC\'s event goes to the team');
  assert.deepEqual(s.others.map(x => x.eventKey), ['away']);
  assert.equal(s.team[0].runner.mode, 'takeover');
  assert.equal(s.team[1].runner.mode, 'team');
  assert.deepEqual(S.split(items, Object.values(events), devs, 'pc-lab', NOW).mine.map(x => x.eventKey), ['away'], 'events as a list too');
  /* P20: a PC with the lease runs both, most overdue first */
  assert.deepEqual(s.mine.concat(s.team).sort(S.byDue).map(x => x.eventKey), ['down', 'free', 'mine']);
});

test('the picker: PCs seen in 30 days (and the one picked), by name, saying online, offline or why it can\'t scan (P5, P6)', () => {
  const devs = [PC('Office'), PC('Attic', { lastSeen: NOW - 31 * 86400e3 }), PC('Home', { name: 'Home laptop', lastSeen: NOW - 3 * 3600e3 }), PC('Den', { name: '' })];
  assert.deepEqual(S.pickable(devs, NOW).map(d => d.id), ['Den', 'Home', 'Office'], 'Attic is too old; no name sorts as "a PC with no name"');
  assert.deepEqual(S.pickable(devs, NOW, 'Attic').map(d => d.id), ['Den', 'Attic', 'Home', 'Office'], 'the one picked now stays');
  const realNow = Date.now;
  Date.now = () => NOW;
  try {
    assert.equal(S.pickLabel(devs[2], 'Ergi', NOW), 'Home laptop · Ergi · offline 3 h');
    assert.equal(S.pickLabel(PC('Office'), 'Aldo', NOW), 'Office · Aldo · online');
    assert.equal(S.pickLabel(PC('Office', { scan: { viagogo: { on: false, pausedUntil: 0, since: 0 }, stubhub: ok } }), '', NOW), 'Office · online · ⚠ listing scans off');
    assert.equal(S.pickLabel(PC('Office', { scan: {} }), '', NOW), 'Office · online · ⚠ needs 7.18.0');
    assert.equal(S.pickLabel(PC('Office', { scan: { viagogo: ok, stubhub: { on: false, pausedUntil: 0, since: 0, site: false } } }), '', NOW), 'Office · online · StubHub off');
  } finally { Date.now = realNow; }
});

test('the status line: nothing for the team, "on <PC>", or who can\'t and since when (P22)', () => {
  const devs = [PC('pc-home', { name: 'Home laptop', lastSeen: NOW - 20 * MIN }), PC('pc-office', { name: 'Office' })];
  assert.equal(S.runnerText(S.runnerOf(EV(), 'viagogo', devs, NOW)), '');
  assert.equal(S.runnerText(S.runnerOf(picked('pc-office'), 'viagogo', devs, NOW)), 'on Office');
  assert.match(S.runnerText(S.runnerOf(picked('pc-home'), 'viagogo', devs, NOW)), /^Home laptop offline since .*\d\d:\d\d · team PCs scanning$/);
  const paused = [PC('pc-office', { name: 'Office', scan: { viagogo: { on: true, pausedUntil: NOW + MIN, since: NOW - MIN }, stubhub: ok } })];
  assert.equal(S.runnerText(S.runnerOf(picked('pc-office'), 'viagogo', paused, NOW)), 'Office is paused after a robot check · team PCs scanning');
  assert.deepEqual(S.assignedCounts([picked('a'), picked('a'), picked('b'), EV()]), { a: 2, b: 1 });
});

test('the two new notifications: to the picked PC\'s owner, on for desktop and phone, priority 3 (P16-P18)', () => {
  for (const key of ['scanTakeover', 'scanFailedPc']) {
    const t = SK.settings.notifyType(key);
    assert.ok(t, key);
    assert.deepEqual([t.priority, t.desktop, t.phone, !!t.locked], [3, true, true, false]);
    const n = SK.settings.normalize({});
    assert.deepEqual(n.notify[key], { desktop: true, phone: true }, 'filled into everyone\'s switches');
  }
  assert.equal(SK.settings.notifyType('scanTakeover').title, 'Scan PC offline');
  assert.equal(SK.settings.notifyType('scanFailedPc').title, 'Scheduled scan failed');
});
