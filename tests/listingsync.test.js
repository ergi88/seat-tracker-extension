/* Run with:  node --test tests/
 *
 * Sync listings from the app (core/listingsync.js): which PC a press goes
 * to (your own Listings sync PC, else your Price watch PC, as the
 * database's listing_sync_pc), whether a press can go now and why not
 * (busy, the 2-minute cooldown, offline), the time-outs, the button and the
 * notices' words, and the settings and notice kinds it adds.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/registry.js'));
require(path.join(ROOT, 'core/settings.js'));
require(path.join(ROOT, 'core/listingsync.js'));
const LS = SK.listingSync;

const NOW = Date.UTC(2027, 0, 5, 12);
const MIN = 60000;
const iso = ms => new Date(ms).toISOString();
const cfg = o => SK.settings.normalize(o || {});
const PCS = [
  { id: 'pc-home', userId: 'me', name: 'Home PC', lastSeen: NOW - 20e3 },
  { id: 'pc-pw', userId: 'me', name: 'Laptop', lastSeen: NOW - 30e3 },
  { id: 'pc-old', userId: 'me', name: 'Old', lastSeen: NOW - 10 * MIN },
  { id: 'pc-mate', userId: 'mate', name: 'Office', lastSeen: NOW }
];
const job = o => Object.assign({ id: 1, user_id: 'me', device_id: 'pc-home', status: 'queued', created_at: iso(NOW - 10e3) }, o);
const state = o => LS.stateOf(Object.assign({ cfg: cfg({ listingSync: { device: 'pc-home' } }), devices: PCS, jobs: [], me: 'me', now: NOW }, o));

test('the setting: yours, a PC id, nothing else', () => {
  assert.deepEqual(cfg().listingSync, { device: '' }, 'none by default: the Price watch PC is used');
  assert.deepEqual(cfg({ listingSync: { device: ' pc-home ', other: 1 } }).listingSync, { device: 'pc-home' });
  assert.deepEqual(cfg({ listingSync: 'pc-home' }).listingSync, { device: '' }, 'anything but an object is none');
  assert.equal(SK.settings.scopeOf('listingSync'), 'user', 'each person has their own');
});

test('a press goes to your Listings sync PC, else your Price watch PC, as the database picks it', () => {
  assert.equal(state().pc.id, 'pc-home');
  assert.equal(state().pc.from, 'own');
  const pw = state({ cfg: cfg({ priceWatch: { device: 'pc-pw' } }) });
  assert.equal(pw.pc.id, 'pc-pw', 'no PC of its own: the Price watch PC');
  assert.equal(pw.pc.from, 'priceWatch');
  const mate = state({ cfg: cfg({ listingSync: { device: 'pc-mate' }, priceWatch: { device: 'pc-pw' } }) });
  assert.equal(mate.pc.id, 'pc-pw', "a teammate's PC is never yours: on to the Price watch PC");
  const gone = state({ cfg: cfg({ listingSync: { device: 'pc-gone' } }) });
  assert.equal(gone.why, 'pc_gone', 'a PC no longer listed, with nothing after it');
  assert.equal(gone.pc.name, 'a PC no longer listed');
  const none = state({ cfg: cfg() });
  assert.equal(none.pc, null);
  assert.equal(none.why, 'no_pc');
  assert.equal(none.can, false);
});

test('a press can go when the PC is online, nothing is under way and the cooldown is over', () => {
  const s = state();
  assert.equal(s.can, true);
  assert.equal(s.why, '');
  assert.equal(s.pc.online, true);
  const off = state({ cfg: cfg({ listingSync: { device: 'pc-old' } }) });
  assert.equal(off.why, 'pc_offline', 'a PC not seen for 2 minutes: the press would fail at once');
  assert.equal(state({ cfg: cfg({ listingSync: { device: 'pc-old' } }), here: 'pc-old' }).can, true, 'a PC asking about itself is online');
});

test('one at a time, then 2 minutes after a run its PC ended; a time-out is no run', () => {
  const queued = state({ jobs: [job()] });
  assert.equal(queued.why, 'busy');
  assert.equal(queued.open.id, 1);
  const running = state({ jobs: [job({ status: 'running', started_at: iso(NOW - MIN) })] });
  assert.equal(running.why, 'busy');
  const done = job({ status: 'done', started_at: iso(NOW - 2 * MIN), finished_at: iso(NOW - 30e3), result: { read: 3 } });
  const cool = state({ jobs: [done] });
  assert.equal(cool.why, 'cooldown');
  assert.equal(cool.waitMs, 90e3);
  assert.equal(cool.last.id, 1, 'the last run, for under the button');
  assert.equal(state({ jobs: [done], now: NOW + 90e3 }).can, true, '2 minutes after it ended');
  const failed = job({ status: 'failed', reason: 'signed_out', started_at: iso(NOW - MIN), finished_at: iso(NOW - 10e3) });
  assert.equal(state({ jobs: [failed] }).why, 'cooldown', 'a run that failed counts too');
  const timeout = job({ status: 'failed', reason: 'timeout', started_at: iso(NOW - 6 * MIN), finished_at: iso(NOW - 10e3) });
  assert.equal(state({ jobs: [timeout] }).can, true, 'a time-out (its PC went away) sets no cooldown');
  assert.equal(state({ jobs: [job({ user_id: 'mate' })] }).can, true, "a teammate's job is theirs");
});

test('a job that waited 3 minutes, or ran 5, times out and stops blocking', () => {
  const old = job({ created_at: iso(NOW - 4 * MIN) });
  assert.equal(LS.timedOut(old, NOW), true);
  assert.equal(LS.timedOut(job(), NOW), false);
  assert.equal(LS.timedOut(job({ status: 'running', started_at: iso(NOW - 6 * MIN) }), NOW), true);
  assert.equal(LS.timedOut(job({ status: 'running', started_at: iso(NOW - 4 * MIN) }), NOW), false);
  assert.equal(LS.timedOut(job({ status: 'done' }), NOW + 60 * MIN), false, 'a finished job never times out');
  assert.equal(state({ jobs: [old] }).can, true, 'a stuck job does not block a press (the database times it out first)');
});

test('the button says what is going on', () => {
  assert.equal(LS.buttonText(state()), 'Sync listings');
  assert.equal(LS.buttonText(state({ jobs: [job()] })), 'Waiting for Home PC…');
  assert.equal(LS.buttonText(state({ jobs: [job({ status: 'running', started_at: iso(NOW) })] })), 'Reading on Home PC…');
  const done = job({ status: 'done', started_at: iso(NOW - 2 * MIN), finished_at: iso(NOW - 30e3), result: { read: 3 } });
  assert.equal(LS.buttonText(state({ jobs: [done] })), 'Wait 1:30');
});

test('the result, from what the sweep reported, and the words of the notices', () => {
  const report = {
    read: 24, complete: true,
    changes: [{ id: '1', kind: 'new' }, { id: '2', kind: 'price' }, { id: '2', kind: 'tickets' }, { id: '3', kind: 'status' }],
    unseen: [{ id: '9' }]
  };
  const r = LS.resultOf(report);
  assert.deepEqual(r, { read: 24, added: 1, changed: 2, unseen: 1, complete: true }, 'a listing with two changes is one changed listing');
  assert.equal(LS.resultLine(r), '24 listings read: 1 new, 2 changed, 1 not on viagogo');
  assert.equal(LS.resultLine({ read: 1, complete: true }), '1 listing read: nothing changed');
  assert.match(LS.resultLine({ read: 5, complete: false }), /not every page was read/);
  assert.deepEqual(LS.startedText('Home PC'), { title: 'Listing sync started', message: 'Home PC is reading your viagogo listings now.' });
  assert.equal(LS.doneText('Home PC', r).title, 'Listing sync done');
  assert.equal(LS.doneText('Home PC', r).message, '24 listings read: 1 new, 2 changed, 1 not on viagogo, on Home PC.');
  const f = LS.failedText('Home PC', 'signed_out');
  assert.equal(f.title, 'Listing sync failed');
  assert.equal(f.message, 'Home PC: the PC is not signed in to viagogo. Nothing was changed.');
  assert.match(LS.failedText('Home PC', 'what').message, /something went wrong/, 'an unknown reason still reads');
  assert.match(LS.lastLine(job({ status: 'done', finished_at: iso(NOW), result: r })), /^Done \d\d:\d\d · 24 listings read/);
  assert.match(LS.lastLine(job({ status: 'failed', reason: 'robot', finished_at: iso(NOW) })), /^Failed \d\d:\d\d · viagogo asked/);
  assert.equal(LS.lastLine(null), '');
});

test("the database's refusals read as reasons", () => {
  assert.equal(LS.reasonOf(new Error('lsync_pc_offline: that PC was last seen never')), 'pc_offline');
  assert.equal(LS.reasonOf({ message: 'lsync_cooldown: 80 s to wait' }), 'cooldown');
  assert.equal(LS.reasonOf('lsync_busy: a listing sync is under way'), 'busy');
  assert.equal(LS.reasonOf(new Error('lsync_no_pc: no Listings sync PC set')), 'no_pc');
  assert.equal(LS.reasonOf(new Error('network down')), 'other');
  assert.equal(LS.reasonText('pc_offline'), 'your Listings sync PC is offline');
});

test('its notices: pushed through mute and quiet hours, the end in Inbox, never a pop-up on a PC', () => {
  const kinds = ['listSyncStarted', 'listSyncDone', 'listSyncFailed'].map(k => SK.settings.notifyType(k));
  for (const t of kinds) {
    assert.ok(t, 'the kind exists');
    assert.equal(t.through, true, `${t.key} comes through mute and quiet hours`);
    assert.equal(t.phone, true, `${t.key} is pushed by default`);
  }
  assert.equal(kinds[0].desktop, false, 'started: a push only, no Inbox row');
  assert.equal(kinds[1].desktop && kinds[2].desktop, true, 'done and failed: an Inbox row too');
  assert.equal(kinds[0].priority, 3);
  assert.equal(kinds[1].priority, 3);
  assert.equal(kinds[2].priority, 4, 'a failure is louder');
  const loud = cfg({ pcNotify: { mode: 'follow' } });
  for (const t of kinds) {
    const here = SK.settings.showsHere(loud, t.key);
    assert.equal(here.show, false, `${t.key} never pops up on a PC, even one that shows everything`);
    assert.equal(here.why, 'shown in Inbox only');
  }
});
