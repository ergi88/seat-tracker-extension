/* Venue maps (docs/plans/venue-maps.md): every drawing in supabase/maps/
 * checks, and every venue's drawing holds its sectors and is found from them,
 * never taken for another hall. Moved here from the app's tests/venues.test.js
 * on 2026-12-23 with the drawings (the app repo is public; it keeps Air
 * Albania's and the device-memory test). Run with:  node --test tests/ */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'supabase/maps');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/maps.js'));

const STORED = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));
const VENUES = STORED.map(SK.maps.load);

/* as the app's venueFor finds an event's drawing (src/lib/venues.js), less the device's memory */
function venueFor(event) {
  const mapId = event.venue && (event.venue.mapId || event.venue.map_id);
  return SK.maps.byId(VENUES, mapId) || SK.maps.match(event, SK.maps.forSite(VENUES, event.site));
}

test('every drawing checks, is named by its file, and turns back into itself', () => {
  for (const [i, d] of STORED.entries()) {
    assert.deepEqual(SK.maps.check(d), [], d.id);
    assert.ok(VENUES[i], d.id + ' loads');
    assert.deepEqual(SK.maps.store(VENUES[i]), d, d.id + ' stores as it was');
  }
  assert.deepEqual(STORED.map(d => d.id + '.json'), fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort());
  for (const d of STORED) assert.ok(fs.existsSync(path.join(DIR, d.id + '.sql')), d.id + '.sql is there');
});

test('every venue file holds its drawing as its JSON has it (node scripts/map-sql.mjs <id>)', async () => {
  const { fileText, ids } = await import('../scripts/map-sql.mjs');
  for (const id of ids()) assert.equal(fs.readFileSync(path.join(DIR, id + '.sql'), 'utf8').replace(/\r\n/g, '\n'), fileText(id), id);
});

const AIR = VENUES.find(v => v.id === 'air-albania');
/* the 60 sector codes of ebileta:2174 (EGNATIA - MIDTJYLLAND), as stored */
const REAL = ['E101', 'E102', 'E103', 'E104', 'E105', 'E106', 'E107', 'E108', 'E109', 'E201', 'E202', 'E203', 'E204', 'E205',
  'E206', 'E207', 'E208', 'E209', 'E210', 'E211', 'MEDIA', 'N101', 'N102', 'N103', 'N104', 'N105', 'N106', 'N201', 'N202',
  'N203', 'N204', 'N205', 'N206', 'N207', 'S101', 'S102', 'S103', 'S104', 'S201', 'S202', 'S203', 'S204', 'S205', 'SKYBOX',
  'TETRAPLEGJIK N', 'TETRAPLEGJIK S', 'TETRAPLEGJIK V', 'V VIP', 'V101', 'V102', 'V103', 'V201', 'V202', 'W101', 'W102',
  'W103', 'W104', 'W105', 'W106', 'W107'];
const event = codes => ({ sectors: codes.map((code, i) => ({ id: String(i), code })) });

test('every section of the stadium drawn exactly once', () => {
  const codes = AIR.sections.map(s => s.code);
  assert.equal(codes.length, 54);
  assert.equal(new Set(codes).size, 54);
});

test('every real sector is either drawn or listed under the map', () => {
  const placed = new Set([...AIR.sections.map(s => s.code), ...AIR.offMap]);
  assert.deepEqual(REAL.filter(c => !placed.has(c)), []);
});

test('an event is at Air Albania when its sectors say so, whatever its title', () => {
  assert.equal(venueFor(event(REAL)), AIR);
  assert.equal(venueFor(event(['A', 'B', 'C'])), null);                         // Posttick blocks
  assert.equal(venueFor(event(['E101', 'E102', 'W105'])), null);                // a few look-alikes are not a stadium
  assert.equal(venueFor({ sectors: [] }), null);
});

test('a stadium eBileta has taken sold-out sectors off is still that stadium', () => {
  /* only the north and south stands left on sale, plus the extras: 16 of 54 drawn */
  const left = REAL.filter(c => /^[NS]\d/.test(c) || AIR.offMap.includes(c));
  assert.ok(left.filter(c => !AIR.offMap.includes(c)).length < 54 * 0.6);
  assert.equal(venueFor(Object.assign(event(left), { site: 'ebileta' })), AIR);
  /* a handful left, but the venue says where it is played */
  const few = ['N101', 'N102', 'V VIP'];
  assert.equal(venueFor(Object.assign(event(few), { site: 'ebileta' })), null);
  assert.equal(venueFor(Object.assign(event(few), { site: 'ebileta', info: { venue: 'AIR ALBANIA STADIUM' } })), AIR);
  assert.equal(venueFor(Object.assign(event(few), { site: 'ebileta', title: 'EGNATIA - MIDTJYLLAND - Air Albania' })), AIR);
  /* sectors from elsewhere mixed in: not this stadium */
  assert.equal(venueFor(Object.assign(event([...left.slice(0, 6), 'A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1']), { site: 'ebileta' })), null);
});

test('mirrored corners sit on the other side of the halfway line', () => {
  const at = code => AIR.sections.find(s => s.code === code);
  const cx = s => (s.shape === 'rect' ? s.x + s.w / 2 : s.label.x);
  for (const [west, east] of [['E203', 'E209'], ['E102', 'E108'], ['W102', 'W106'], ['E202', 'E210'], ['N206', 'S202']]) {
    assert.ok(Math.abs(cx(at(west)) + cx(at(east)) - 1352) < 1, `${west} / ${east}`);
  }
});

/* Max Amini on Posttick (both dates): the 11 blocks as stored, code = short name */
const KONG = VENUES.find(v => v.id === 'kongreseve');
const MAX = ['A3', 'A2', 'A5', 'A4', 'B', 'D1', 'D2', 'C', 'A1', 'A6', 'D3'];

test('Pallati i Kongreseve: every Max Amini block drawn exactly once', () => {
  const codes = KONG.sections.map(s => s.code).sort();
  assert.deepEqual(codes, [...MAX].sort());
});

test('a venue only matches its own ticket site', () => {
  assert.equal(venueFor(Object.assign(event(MAX), { site: 'posttick' })), KONG);
  assert.equal(venueFor(Object.assign(event(MAX), { site: 'ebileta' })), null);          // an "A1" elsewhere is another hall
  assert.equal(venueFor(Object.assign(event(REAL), { site: 'ebileta-ks' })), null);       // Kosovo plays at Fadil Vokrri
  assert.equal(venueFor(Object.assign(event(REAL), { site: 'ebileta' })), AIR);
});

/* Senidah on eFinity, as stored on 2026-10-09 */
const SEN = VENUES.find(v => v.id === 'senidah-arena');
const SENIDAH = ['A TRIBINE', 'B TRIBINE', 'C TRIBINE', 'D TRIBINE', 'E TRIBINE', 'F DOLE', 'F TRIBINE', 'G TRIBINE', 'H TRIBINE',
  'I TRIBINE', 'J TRIBINE', 'K TRIBINE', 'PARTER', 'FAN PIT DESNO', 'FAN PIT LEVO', 'Bar Table',
  ...Array.from({ length: 125 }, (_, i) => 'BARSKI STO ' + (i + 1))];

test('Senidah: every sector is drawn, or is a table inside the Bar Table grid', () => {
  const drawn = new Set(SEN.sections.map(s => s.code));
  assert.deepEqual(SENIDAH.filter(c => !drawn.has(c) && !SEN.covered.test(c)), []);
  assert.equal(venueFor(Object.assign(event(SENIDAH), { site: 'efinity' })), SEN);
});

test('the bar-table grid numbers 1..125 like viagogo: 1 to 25 along the stage, 101 at the back left', () => {
  const g = SEN.sections.find(s => s.shape === 'grid');
  const all = [];
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) all.push(g.table(r, c));
  assert.deepEqual([...all].sort((a, b) => a - b), Array.from({ length: 125 }, (_, i) => i + 1));
  assert.equal(g.table(0, 0), 101);
  assert.equal(g.table(4, 0), 1);
  assert.equal(g.table(4, 24), 25);
});

/* Max Amini in Istanbul on Posttick (15 December 2026): the 9 sections as
 * stored, code = short name ("Block A" -> "A", "VIP A" stays) */
const ICC = VENUES.find(v => v.id === 'istanbul-congress-center');
const ISTANBUL = ['VIP C', 'VIP B', 'C', 'B', 'D', 'F', 'E', 'VIP A', 'A'];

test('Istanbul Congress Center: every Max Amini section drawn exactly once', () => {
  assert.deepEqual(ICC.sections.map(s => s.code).sort(), [...ISTANBUL].sort());
  assert.equal(venueFor(Object.assign(event(ISTANBUL), { site: 'posttick' })), ICC);
});

test('Istanbul and Tirana share "B" and "C" but are never taken for each other', () => {
  assert.equal(venueFor(Object.assign(event(MAX), { site: 'posttick' })), KONG);
  assert.equal(venueFor(Object.assign(event(ISTANBUL), { site: 'posttick' })), ICC);
  assert.equal(venueFor(Object.assign(event(['A', 'B', 'C']), { site: 'posttick' })), null, 'three letters are not a hall');
  assert.equal(venueFor(Object.assign(event(ISTANBUL), { site: 'ebileta' })), null, 'only on Posttick');
});

/* a point inside a polygon (ray casting) */
function within(points, px, py) {
  let odd = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}

function sectionsInside(venue) {
  const [x, y, w, h] = venue.viewBox;
  const inside = (px, py) => px >= x && px <= x + w && py >= y && py <= y + h;
  for (const s of venue.sections) {
    assert.ok(s.points.every(([px, py]) => inside(px, py)), `${s.code} outline`);
    assert.ok(inside(s.label.x, s.label.y), `${s.code} label`);
    assert.ok(within(s.points, s.label.x, s.label.y), `${s.code} label inside its section`);
  }
}

test('Istanbul: every section and its label sit inside the drawing, the stage at the top', () => {
  sectionsInside(ICC);
  assert.ok(ICC.stage.y + ICC.stage.h <= Math.min(...ICC.sections.flatMap(s => s.points.map(p => p[1])) ), 'the stage is above every seat');
});

/* Max Amini in Düsseldorf on Posttick (4 January 2027): the 31 sections as
 * stored, code = short name ("Block 12" -> "12"); each side bench is one
 * sector though the chart draws it in two pieces */
const DUS = VENUES.find(v => v.id === 'mitsubishi-electric-halle');
const DUESSELDORF = ['J', '31', '32', '33', '34', '35', '36', 'Sperrsitz rechts', '11', '12', '13', '14', '15', '16', 'Sperrsitz links',
  '5', '4', '3', '25', '24', '23', '22', '2', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

test('Düsseldorf: every Max Amini section drawn exactly once', () => {
  assert.equal(DUESSELDORF.length, 31);
  assert.deepEqual(DUS.sections.map(s => s.code).sort(), [...DUESSELDORF].sort());
  assert.equal(venueFor(Object.assign(event(DUESSELDORF), { site: 'posttick' })), DUS);
  assert.equal(venueFor(Object.assign(event(DUESSELDORF), { site: 'ebileta' })), null, 'only on Posttick');
});

test('Düsseldorf has Istanbul\'s A-F, and Tirana\'s B and C, but the three halls are never taken for each other', () => {
  for (const [codes, hall] of [[DUESSELDORF, DUS], [ISTANBUL, ICC], [MAX, KONG]]) {
    assert.equal(venueFor(Object.assign(event(codes), { site: 'posttick' })), hall, hall.name);
  }
});

test('Düsseldorf: every section and its label sit inside the drawing, the stage at the top touching none', () => {
  sectionsInside(DUS);
  const st = DUS.stage;
  const box = s => {
    const xs = s.points.map(p => p[0]), ys = s.points.map(p => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  for (const s of DUS.sections) {
    const b = box(s);
    const apart = b.x1 <= st.x || b.x0 >= st.x + st.w || b.y1 <= st.y || b.y0 >= st.y + st.h;
    assert.ok(apart, `${s.code} clear of the stage`);
  }
  /* the stands along the walls run up beside the stage; every block on the floor is below it */
  for (const code of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', '2', '22']) {
    assert.ok(box(DUS.sections.find(s => s.code === code)).y0 >= st.y + st.h, `${code} below the stage`);
  }
  /* the outline holds every corner of every section */
  const outline = DUS.outline.match(/-?\d+(\.\d+)?/g).map(Number);
  const ring = [];
  for (let i = 0; i < outline.length; i += 2) ring.push([outline[i], outline[i + 1]]);
  for (const s of DUS.sections) assert.ok(s.points.every(([px, py]) => within(ring, px, py)), `${s.code} inside the hall`);
});

/* Max Amini in Hamburg on Posttick (11 January 2027): the 11 sections as
 * stored, on two floors; posttick's names are the codes as they are */
const CCH = VENUES.find(v => v.id === 'cch-hamburg');
const PARKETT = ['Parkett Links', 'Parkett Mitte', 'Parkett Rechts', 'Hochparkett Mitte', 'Hochparkett Links', 'Hochparkett Rechts'];
const RANG = ['Seitenrang Rechts', 'Rang Rechts', 'Rang Mitte', 'Rang Links', 'Seitenrang Links'];
const HAMBURG = [...PARKETT, ...RANG];

test('Hamburg: every Max Amini section drawn exactly once', () => {
  assert.equal(HAMBURG.length, 11);
  assert.deepEqual(CCH.sections.map(s => s.code).sort(), [...HAMBURG].sort());
  assert.equal(venueFor(Object.assign(event(HAMBURG), { site: 'posttick' })), CCH);
  assert.equal(venueFor(Object.assign(event(HAMBURG), { site: 'ebileta' })), null, 'only on Posttick');
  /* a few sections are not the hall; the venue's name with them is */
  assert.equal(venueFor(Object.assign(event(['Rang Mitte', 'Rang Links']), { site: 'posttick' })), null);
  assert.equal(venueFor(Object.assign(event(['Rang Mitte', 'Rang Links']), { site: 'posttick', info: { venue: 'CCH - Congress Center Hamburg' } })), CCH);
  /* the team's venue naming the drawing decides */
  assert.equal(venueFor({ venue: { mapId: 'cch-hamburg' }, sectors: [] }), CCH);
});

/* Max Amini at the Tonhalle Düsseldorf on Posttick (5 January 2027): the 36
 * blocks as stored, posttick's names as they are (their odd spaces too); a
 * centre block posttick draws in two halves is one sector, drawn once */
const TON = VENUES.find(v => v.id === 'tonhalle-duesseldorf');
const TONHALLE = ['1. Parkett A', '1. Parkett G',
  '2. Parkett B links', '2. Parkett B rechts', '2. Parkett C links', '2. Parkett C rechts', '2. Parkett D links', '2. Parkett D rechts',
  '2. Parkett E links', '2. Parkett E rechts', '2. Parkett F links', '2. Parkett F rechts',
  '3. Parkett A links (Podium)', '3 . Parkett A rechts', '3 . Parkett B links', '3 . Parkett B rechts', '3 . Par kett C links',
  '3 . Parkett C rechts', '3 . Parkett D rechts', '3 . Parkett E links', '3 . Parkett E rechts', '3. Parkett F links',
  '3. Parkett F rechts', '3 . Parkett G links', '3. Parkett G rechts (Podium)',
  'Rang A rechts', 'Rang B links', 'Rang B rechts', 'Rang C links', 'Rang C rechts', 'Rang D links', 'Rang E links',
  'Rang E rechts', 'Rang F links', 'Rang F rechts', 'Rang G links'];

test('Tonhalle: every Max Amini block drawn exactly once, each with a short name to write on it', () => {
  assert.equal(TONHALLE.length, 36);
  assert.deepEqual(TON.sections.map(s => s.code).sort(), [...TONHALLE].sort());
  assert.equal(venueFor(Object.assign(event(TONHALLE), { site: 'posttick' })), TON);
  assert.equal(venueFor(Object.assign(event(TONHALLE), { site: 'ebileta' })), null, 'only on Posttick');
  assert.equal(venueFor({ venue: { mapId: 'tonhalle-duesseldorf' }, sectors: [] }), TON, 'the team\'s venue naming the drawing decides');
  const text = code => TON.sections.find(s => s.code === code).label.text;
  assert.deepEqual(['1. Parkett A', '2. Parkett F rechts', '3 . Par kett C links', '3 . Parkett D rechts', 'Rang D links', '3. Parkett A links (Podium)'].map(text),
    ['1A', '2F rechts', '3C links', '3D', 'Rang D', '3A Podium']);
  assert.equal(new Set(TON.sections.map(s => s.label.text)).size, 36, 'no two blocks written the same');
});

test('Tonhalle: a few blocks with the hall\'s name find it; with the city alone they do not', () => {
  const few = ['Rang D links', 'Rang E links'];
  assert.equal(venueFor(Object.assign(event(few), { site: 'posttick', info: { venue: 'Tonhalle Düsseldorf' } })), TON);
  assert.equal(venueFor(Object.assign(event(few), { site: 'posttick', info: { venue: 'Düsseldorf, Germany' } })), null,
    'the title\'s city is both Düsseldorf halls');
});

test('the five Posttick halls are never taken for each other', () => {
  for (const [codes, hall] of [[TONHALLE, TON], [HAMBURG, CCH], [DUESSELDORF, DUS], [ISTANBUL, ICC], [MAX, KONG]]) {
    assert.equal(venueFor(Object.assign(event(codes), { site: 'posttick' })), hall, hall.name);
  }
});

test('Tonhalle: every block inside the round hall and clear of the stage, its writing and badge on it', () => {
  sectionsInside(TON);
  const n = TON.outline.match(/-?\d+(\.\d+)?/g).map(Number);
  const hall = [];
  for (let i = 0; i < n.length; i += 2) hall.push([n[i], n[i + 1]]);
  const st = TON.stage;
  assert.ok(st.points.every(([px, py]) => within(hall, px, py)), 'the stage inside the hall');
  assert.ok(within(st.points, st.lx, st.ly), 'the stage word on the stage');
  for (const s of TON.sections) {
    assert.ok(s.points.every(([px, py]) => within(hall, px, py)), `${s.code} inside the hall`);
    /* each corner pulled a little toward the label, so a corner shared with the stage counts as outside it */
    const inner = s.points.map(([px, py]) => [px + (s.label.x - px) * 0.1, py + (s.label.y - py) * 0.1]);
    assert.ok(inner.every(([px, py]) => !within(st.points, px, py)), `${s.code} clear of the stage`);
    /* big enough that the free count shows under the name; the badge on its own block, on no other */
    assert.ok(s.label.size >= 16, `${s.code} shows its free count`);
    assert.ok(within(s.points, s.label.bx, s.label.by), `${s.code}'s badge on it`);
    assert.ok(!TON.sections.some(o => o !== s && within(o.points, s.label.bx, s.label.by)), `${s.code}'s badge on no other block`);
  }
  /* the floor in front of the stage, the Podium blocks behind it */
  const ys = st.points.map(p => p[1]);
  const at = code => TON.sections.find(s => s.code === code).label;
  for (const code of ['1. Parkett A', '1. Parkett G']) assert.ok(at(code).y > Math.max(...ys), `${code} in front of the stage`);
  for (const code of ['3. Parkett A links (Podium)', '3. Parkett G rechts (Podium)']) assert.ok(at(code).y < Math.min(...ys), `${code} behind the stage`);
});

test('Hamburg: Parkett on the left, Rang on the right, each inside its own hall and clear of its stage', () => {
  sectionsInside(CCH);
  const rings = CCH.outline.split('M').filter(s => s.trim()).map(sub => {
    const n = sub.match(/-?\d+(\.\d+)?/g).map(Number);
    const ring = [];
    for (let i = 0; i < n.length; i += 2) ring.push([n[i], n[i + 1]]);
    return ring;
  });
  assert.equal(rings.length, 2, 'one hall outline per floor');
  assert.equal(CCH.stage.length, 2, 'one stage per floor');
  const [vx, vy, vw, vh] = CCH.viewBox;
  for (const [i, codes] of [PARKETT, RANG].entries()) {
    const ring = rings[i];
    const stage = CCH.stage[i];
    assert.ok(within(stage.points, stage.lx, stage.ly), 'the stage word is on its stage');
    assert.ok(stage.points.every(([px, py]) => within(ring, px, py)), 'the stage is inside its hall');
    for (const code of codes) {
      const s = CCH.sections.find(x => x.code === code);
      assert.ok(s.points.every(([px, py]) => within(ring, px, py)), `${code} inside its floor's hall`);
      /* each corner pulled a little toward the label, so a corner the section shares with the stage counts as outside it */
      const inner = s.points.map(([px, py]) => [px + (s.label.x - px) * 0.1, py + (s.label.y - py) * 0.1]);
      assert.ok(inner.every(([px, py]) => !within(stage.points, px, py)), `${code} clear of the stage`);
      assert.ok(i === 0 ? s.label.x < CCH.stage[1].lx - 600 : s.label.x > CCH.stage[0].lx + 400, `${code} on its floor's side`);
    }
  }
  /* the floor names sit above the drawing, each over its own floor */
  assert.deepEqual(CCH.texts.map(t => t.text), ['PARKETT', 'RANG']);
  for (const [i, t] of CCH.texts.entries()) {
    assert.ok(t.x > vx && t.x < vx + vw && t.y > vy && t.y < vy + vh, `${t.text} inside the drawing`);
    const xs = rings[i].map(p => p[0]);
    assert.ok(t.x > Math.min(...xs) && t.x < Math.max(...xs), `${t.text} over its own floor`);
    assert.ok(t.y < Math.min(...rings[i].map(p => p[1])), `${t.text} above the hall`);
  }
});

/* Wembley Stadium (England vs Norway, 30 March 2027), traced from StubHub's
 * own map (venue configuration 1815837): 148 blocks, the code its number,
 * each in its stand, StubHub's zone */
const WEM = VENUES.find(v => v.id === 'wembley');
const range = (a, z) => Array.from({ length: z - a + 1 }, (_, i) => String(a + i));
const WEMBLEY = [...range(101, 144), ...range(201, 252), ...range(501, 552)];

test('Wembley: every block drawn exactly once, in its stand', () => {
  assert.equal(WEMBLEY.length, 148);
  assert.deepEqual(WEM.sections.map(s => s.code), WEMBLEY);
  const count = {};
  for (const s of WEM.sections) count[s.stand] = (count[s.stand] || 0) + 1;
  assert.deepEqual(count, { 'Longside Lower': 20, 'Shortside Lower': 24, 'Club Level': 52, 'Longside Upper': 20, 'Shortside Upper': 32 });
  const stand = code => WEM.sections.find(s => s.code === code).stand;
  assert.deepEqual(['101', '105', '106', '117', '118', '127', '128', '139', '140', '144'].map(stand),
    ['Longside Lower', 'Longside Lower', 'Shortside Lower', 'Shortside Lower', 'Longside Lower', 'Longside Lower',
      'Shortside Lower', 'Shortside Lower', 'Longside Lower', 'Longside Lower']);
  assert.deepEqual(['501', '506', '522', '532', '548'].map(stand), ['Longside Upper', 'Shortside Upper', 'Longside Upper', 'Shortside Upper', 'Longside Upper']);
});

test('Wembley: its events find it, and it is never another venue', () => {
  assert.equal(venueFor({ venue: { mapId: 'wembley' }, sectors: [] }), WEM, 'the team\'s venue naming the drawing decides');
  assert.equal(venueFor(event(WEMBLEY)), WEM);
  assert.equal(venueFor(Object.assign(event(['101', '102']), { info: { venue: 'Wembley Stadium' } })), WEM, 'a few blocks and the venue\'s name');
  assert.equal(venueFor(event(['101', '102', '103'])), null, 'a few numbers alone are not Wembley');
  assert.equal(venueFor(Object.assign(event(WEMBLEY), { site: 'ebileta' })), null, 'no ticket site sells it');
  for (const [codes, hall] of [[REAL, AIR], [DUESSELDORF, DUS], [ISTANBUL, ICC], [MAX, KONG], [HAMBURG, CCH], [TONHALLE, TON]]) {
    assert.equal(venueFor(event(codes)), hall, hall.name);
  }
});

test('Wembley: every block inside the bowl, the pitch clear in the middle, the stand names round it', () => {
  sectionsInside(WEM);
  const n = WEM.outline.match(/-?\d+(\.\d+)?/g).map(Number);
  const bowl = [];
  for (let i = 0; i < n.length; i += 2) bowl.push([n[i], n[i + 1]]);
  for (const s of WEM.sections) assert.ok(s.points.every(([px, py]) => within(bowl, px, py)), `${s.code} inside the bowl`);
  /* the pitch: inside the bowl, touching no block, the lower tier all round it */
  const p = WEM.pitch;
  const edge = [];
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    edge.push([p.x + f * p.w, p.y], [p.x + f * p.w, p.y + p.h], [p.x, p.y + f * p.h], [p.x + p.w, p.y + f * p.h]);
  }
  for (const [px, py] of edge) {
    assert.ok(within(bowl, px, py), 'the pitch is inside the bowl');
    for (const s of WEM.sections) assert.ok(!within(s.points, px, py), `the pitch is clear of ${s.code}`);
  }
  const mid = s => [s.points.reduce((a, q) => a + q[0], 0) / s.points.length, s.points.reduce((a, q) => a + q[1], 0) / s.points.length];
  const at = code => mid(WEM.sections.find(s => s.code === code));
  assert.ok(at('103')[1] < p.y && at('122')[1] > p.y + p.h && at('133')[0] < p.x && at('112')[0] > p.x + p.w,
    'north side above the pitch, south below, west end left, east end right');
  /* the stand names: inside the drawing, outside the bowl, on their own side */
  const [vx, vy, vw, vh] = WEM.viewBox;
  const xs = bowl.map(q => q[0]), ys = bowl.map(q => q[1]);
  const t = Object.fromEntries(WEM.texts.map(x => [x.text, x]));
  for (const x of WEM.texts) assert.ok(x.x > vx && x.x < vx + vw && x.y > vy && x.y < vy + vh && !within(bowl, x.x, x.y), `${x.text} inside the drawing, off the bowl`);
  assert.ok(t['NORTH STAND'].y < Math.min(...ys) && t['SOUTH STAND'].y > Math.max(...ys), 'north on top, south at the bottom');
  assert.ok(t['WEST STAND'].x < Math.min(...xs) && t['EAST STAND'].x > Math.max(...xs), 'west on the left, east on the right');
  assert.equal(t['WEST STAND'].rotate, -90);
  assert.equal(t['EAST STAND'].rotate, 90);
});

/* Sphere at The Venetian Resort, Las Vegas (Backstreet Boys, 26 December
 * 2026), traced from StubHub's own map (venue configuration 1802335): the
 * four levels every show there has, and Backstreet Boys' floor, the code
 * StubHub's short name ("Section 101" -> 101), each in its stand, StubHub's zone */
const SPH = VENUES.find(v => v.id === 'sphere');
const SPHERE_SEATS = [...range(101, 110), ...range(201, 211), ...range(301, 311), ...range(403, 409)];
const SPHERE = ['GA', ...SPHERE_SEATS, 'Riser A', 'Riser B'];

test('Sphere: every section drawn exactly once, in its stand', () => {
  assert.equal(SPHERE_SEATS.length, 39);
  assert.deepEqual(SPH.sections.map(s => s.code), SPHERE);
  const count = {};
  for (const s of SPH.sections) count[s.stand] = (count[s.stand] || 0) + 1;
  assert.deepEqual(count, { 'Floor General Admission': 1, 'Level 100': 10, 'Level 200': 11, 'Level 300': 11, 'Level 400': 7, Risers: 2 });
  const stand = code => SPH.sections.find(s => s.code === code).stand;
  assert.deepEqual(['GA', '101', '211', '301', '409', 'Riser B'].map(stand),
    ['Floor General Admission', 'Level 100', 'Level 200', 'Level 300', 'Level 400', 'Risers']);
});

test('Sphere: its events find it, and it is never Wembley or another venue', () => {
  assert.equal(venueFor({ venue: { mapId: 'sphere' }, sectors: [] }), SPH, 'the team\'s venue naming the drawing decides');
  assert.equal(venueFor(event(SPHERE)), SPH);
  assert.equal(venueFor(event(SPHERE_SEATS)), SPH, 'the seats alone, with no floor sold');
  for (const name of ['Sphere at The Venetian Resort', 'Sphere']) {
    assert.equal(venueFor(Object.assign(event(['101', '102']), { info: { venue: name } })), SPH, `a few sections and the venue's name: ${name}`);
  }
  assert.equal(venueFor(event(['101', '102', '103'])), null, 'a few numbers alone are neither Wembley nor the Sphere');
  assert.equal(venueFor(event(WEMBLEY)), WEM, 'Wembley\'s blocks (101-110 and 201-211 too) are still Wembley');
  assert.equal(venueFor(Object.assign(event(['101', '102']), { info: { venue: 'Wembley Stadium' } })), WEM);
  assert.equal(venueFor(Object.assign(event(SPHERE), { site: 'ebileta' })), null, 'no ticket site sells it');
  for (const [codes, hall] of [[REAL, AIR], [DUESSELDORF, DUS], [ISTANBUL, ICC], [MAX, KONG], [HAMBURG, CCH], [TONHALLE, TON]]) {
    assert.equal(venueFor(event(codes)), hall, hall.name);
  }
});

test('Sphere: every section inside the bowl, the stage at the top, the floor in front of it and the levels behind', () => {
  sectionsInside(SPH);
  const n = SPH.outline.match(/-?\d+(\.\d+)?/g).map(Number);
  const bowl = [];
  for (let i = 0; i < n.length; i += 2) bowl.push([n[i], n[i + 1]]);
  for (const s of SPH.sections) assert.ok(s.points.every(([px, py]) => within(bowl, px, py)), `${s.code} inside the bowl`);
  const stage = SPH.stage.points;
  assert.ok(stage.every(([px, py]) => within(bowl, px, py)), 'the stage inside the bowl');
  /* the stage's name on the stage, clear of every section, above them all */
  assert.ok(within(stage, SPH.stage.lx, SPH.stage.ly), 'STAGE written on the stage');
  for (const s of SPH.sections) {
    assert.ok(!within(s.points, SPH.stage.lx, SPH.stage.ly), `the stage clear of ${s.code}`);
    assert.ok(!within(stage, s.label.x, s.label.y), `${s.code} off the stage`);
  }
  const top = Math.min(...stage.map(p => p[1]));
  for (const s of SPH.sections) assert.ok(s.points.every(p => p[1] >= top), `${s.code} below the stage's top`);
  /* front to back: the floor, then levels 100, 200, 300, 400, each further from the stage in the middle */
  const at = code => SPH.sections.find(s => s.code === code).label;
  const middle = ['GA', '105', '206', '306', '406'].map(c => at(c).y);
  assert.deepEqual(middle, [...middle].sort((a, b) => a - b), 'the floor nearest the stage, level 400 the farthest');
  assert.ok(at('101').x < at('GA').x && at('110').x > at('GA').x, '101 on the left, 110 on the right');
  assert.ok(at('Riser B').x < at('GA').x && at('Riser A').x > at('GA').x, 'Riser B on the left, Riser A on the right');
});

/* The O2, London (Chase Atlantic, 13 May 2027), traced from StubHub's own map
 * (venue configuration 467178, "GENERIC Standing"): the standing floor, the
 * lower tier 101-118, the upper tier 401-422 (StubHub's "Lower 101" -> 101)
 * and 30 hospitality sections under StubHub's names, each in its stand */
const O2 = VENUES.find(v => v.id === 'the-o2');
const O2_SEATS = [...range(101, 118), ...range(401, 422)];
const O2_PREMIUM = ['A101', 'Club 101', 'Deck 101', 'Deck 102', 'Deck 105', 'Deck 106', 'Deck 107', 'Deck 109', 'Deck 111', 'Deck 112',
  'Deck 113', 'Deck 118', 'Lounge 104', 'Lounge 110', 'Lounge 112', 'Suite 201', 'Suite 248', 'Suite 301', 'Suite 302', 'Suite 304',
  'Suite 318', 'Suite 337', 'Suite 338', 'Suite 339', 'Suite 347', 'Terrace A', 'Terrace B',
  'The NinetyThird - RES 1', 'The NinetyThird - RES 2', 'The NinetyThird - RES 3'];
const THE_O2 = ['FS', ...O2_SEATS, ...O2_PREMIUM];

test('The O2: every section drawn exactly once, in its stand', () => {
  assert.equal(THE_O2.length, 71);
  assert.deepEqual(O2.sections.map(s => s.code), THE_O2);
  const count = {};
  for (const s of O2.sections) count[s.stand] = (count[s.stand] || 0) + 1;
  assert.deepEqual(count, { Floor: 1, Lower: 18, Upper: 22, Premium: 30 });
  const stand = code => O2.sections.find(s => s.code === code).stand;
  assert.deepEqual(['FS', '101', '118', '401', '422', 'Deck 106', 'Suite 347', 'The NinetyThird - RES 2'].map(stand),
    ['Floor', 'Lower', 'Lower', 'Upper', 'Upper', 'Premium', 'Premium', 'Premium']);
});

test('The O2: its events find it, and it is never Wembley, the Sphere or another venue', () => {
  assert.equal(venueFor({ venue: { mapId: 'the-o2' }, sectors: [] }), O2, 'the team\'s venue naming the drawing decides');
  assert.equal(venueFor(event(THE_O2)), O2);
  assert.equal(venueFor(event(O2_SEATS)), O2, 'the two tiers alone, with no floor or hospitality sold');
  for (const name of ['The O2', 'The O2 Arena']) {
    assert.equal(venueFor(Object.assign(event(['101', '401']), { info: { venue: name } })), O2, `a few sections and the venue's name: ${name}`);
  }
  assert.equal(venueFor(Object.assign(event(['101', '102']), { info: { venue: 'O2 Arena Prague' } })), null, 'Prague\'s O2 Arena is not The O2');
  assert.equal(venueFor(event(['101', '102', '103'])), null, 'a few numbers alone are not The O2');
  assert.equal(venueFor(event(WEMBLEY)), WEM, 'Wembley (101-118 too) is still Wembley');
  assert.equal(venueFor(event(SPHERE)), SPH, 'the Sphere (101-110 and 403-409 too) is still the Sphere');
  assert.equal(venueFor(event(SPHERE_SEATS)), SPH);
  assert.equal(venueFor(Object.assign(event(THE_O2), { site: 'ebileta' })), null, 'no ticket site sells it');
  for (const [codes, hall] of [[REAL, AIR], [DUESSELDORF, DUS], [ISTANBUL, ICC], [MAX, KONG], [HAMBURG, CCH], [TONHALLE, TON]]) {
    assert.equal(venueFor(event(codes)), hall, hall.name);
  }
});

test('The O2: every section inside the bowl, the stage on the left, the floor in front of it, the tiers round it', () => {
  sectionsInside(O2);
  const n = O2.outline.match(/-?\d+(\.\d+)?/g).map(Number);
  const bowl = [];
  for (let i = 0; i < n.length; i += 2) bowl.push([n[i], n[i + 1]]);
  for (const s of O2.sections) assert.ok(s.points.every(([px, py]) => within(bowl, px, py)), `${s.code} inside the bowl`);
  /* the stage: inside the bowl, clear of every section, left of them all but the lower tier behind it (114-117) */
  const st = O2.stage;
  const corners = [[st.x, st.y], [st.x + st.w, st.y], [st.x, st.y + st.h], [st.x + st.w, st.y + st.h]];
  assert.ok(corners.every(([px, py]) => within(bowl, px, py)), 'the stage inside the bowl');
  for (const s of O2.sections) {
    assert.ok(!within(s.points, st.x + st.w / 2, st.y + st.h / 2), `the stage clear of ${s.code}`);
    assert.ok(!(s.label.x > st.x && s.label.x < st.x + st.w && s.label.y > st.y && s.label.y < st.y + st.h), `${s.code} off the stage`);
  }
  const fs = O2.sections.find(s => s.code === 'FS');
  const box = s => {
    const xs = s.points.map(p => p[0]), ys = s.points.map(p => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const floor = box(fs);
  assert.ok(st.x + st.w <= floor.x0, 'the stage left of the floor');
  for (const s of O2.sections) if (s !== fs) assert.ok(!within(fs.points, s.label.x, s.label.y), `${s.code} off the floor`);
  /* round the floor: 111 above it, 102 below, 107 right of it, 116 left (behind the stage); each upper block beyond its lower one */
  const at = code => O2.sections.find(s => s.code === code).label;
  assert.ok(at('111').y < floor.y0 && at('102').y > floor.y1 && at('107').x > floor.x1 && at('116').x < st.x,
    '111 above the floor, 102 below, 107 right of it, 116 behind the stage');
  assert.ok(at('420').y < at('111').y && at('403').y > at('102').y && at('411').x > at('107').x, 'the upper tier beyond the lower one');
  /* a badge placed by hand: on its own section, or just beside it on no other one; every turned label has one */
  for (const s of O2.sections) {
    if (s.label.bx === undefined) continue;
    assert.ok(within(s.points, s.label.bx, s.label.by) || !O2.sections.some(o => o !== s && within(o.points, s.label.bx, s.label.by)),
      `${s.code}'s badge on it, or beside it on no other section`);
  }
  const turned = O2.sections.filter(s => s.label.rotate);
  assert.ok(turned.length >= 8, 'labels on the thin strips are turned along them');
  assert.ok(turned.every(s => s.label.bx !== undefined), 'each turned label says where its badge goes');
});
