/* Run with:  node --test tests/
 *
 * A ticket-site event made before events had days (2026-12-04) and never
 * opened since has no starts_on, so the database never deletes its requests
 * once it is over (drop_past_requests, supabase/schema.sql). Once a day the
 * cleanup PC gives each such event its day from its own title
 * (placeDaylessEvents, bg/events.js). This runs the real placeSiteEvent and
 * placeDaylessEvents against a stand-in model and Supabase.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'bg/events.js'), 'utf8').replace(/\r\n/g, '\n');
const fnSrc = name => {
  const m = new RegExp(`\\nasync function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n`).exec(src);
  assert.ok(m, `${name} is in bg/events.js`);
  return m[0];
};

function worker(events, venues) {
  const ctx = { console, SK: {} };
  vm.createContext(ctx);
  for (const f of ['core/config.js', 'core/util.js', 'core/events.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  ctx.SK.site = () => ({});                       // eBileta: the venue is in the title
  const m = { events, venues: venues || {} };
  const writes = [];
  ctx.model = async () => m;
  ctx.Remote = {
    patchEvent: async (key, changes) => {
      writes.push({ key, changes });
      const ev = Object.assign({}, m.events[key]);
      if (changes.starts_on) ev.startsOn = changes.starts_on;
      if (changes.venue_id) ev.venueId = changes.venue_id;
      m.events[key] = ev;
      return ev;
    },
    insertVenue: async v => { m.venues[v.id] = Object.assign({ tz: 'Europe/Tirane' }, v); return m.venues[v.id]; },
    pull: async () => {}
  };
  vm.runInContext(fnSrc('placeSiteEvent') + fnSrc('placeDaylessEvents') + 'this.placeDaylessEvents = placeDaylessEvents;', ctx);
  return { run: () => ctx.placeDaylessEvents(), writes, m };
}

test('an old eBileta event gets its day from its title, and only the dayless ones are touched', async () => {
  const w = worker({
    'ebileta:2154': { key: 'ebileta:2154', site: 'ebileta', siteId: '2154', date: '',
      title: 'Shqiperi - San Marino - October 6, 2026, 20:45 - Air Albania Stadium' },
    'ebileta:2153': { key: 'ebileta:2153', site: 'ebileta', siteId: '2153', startsOn: '2026-11-12', venueId: 'v1',
      title: 'Shqiperi - Finlande - November 12, 2026, 8:45 PM - Air Albania Stadium' },
    'ev:1': { key: 'ev:1', site: null, startsOn: '2027-01-01', venueId: 'v1', title: 'Hand-made' }
  }, { v1: { id: 'v1', name: 'Air Albania Stadium', aliases: [], tz: 'Europe/Tirane' } });
  assert.equal(await w.run(), 1, 'one event got a day');
  assert.deepEqual(w.writes.map(x => x.key), ['ebileta:2154'], 'events that have one are left alone');
  const c = w.writes[0].changes;
  assert.equal(c.starts_on, '2026-10-06');
  assert.equal(c.starts_time, '20:45');
  assert.equal(c.venue_id, 'v1', 'and its venue, matched by name');
  assert.equal(await w.run(), 0, 'the next day there is nothing left to do');
});

test('a title with no day in it is skipped without a write, every day', async () => {
  const w = worker({ 'efinity:9': { key: 'efinity:9', site: 'efinity', siteId: '9', date: '', title: 'Concert' } });
  assert.equal(await w.run(), 0);
  assert.deepEqual(w.writes, [], 'nothing to write: no day, no venue');
});

test('the cleanup PC runs it after the database cleanup, under the same daily lease', () => {
  const bg = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  assert.ok(/claimLease\('cleanup', 23 \* 3600, device\.id\)\) \{\s*await Remote\.cleanup\(\);[\s\S]{0,200}await placeDaylessEvents\(\);/.test(bg));
});
