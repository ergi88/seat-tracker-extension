/* Run with:  node --test tests/
 *
 * The team's stored viagogo scans (bg/scandays.js), against a stand-in for
 * Supabase (Remote): the gate that lets a PC scan an event by hand (signed
 * out, a PC holding the event, a claim lost; since 7.17.0 a scan stored in
 * the last hour no longer holds it), the hold a PC keeps after an
 * almost identical scan, and the roll-up of every day older than 168 hours
 * into one daily record (the cutoff, the grouping, a full page, scans from
 * before summaries, the answers it skips, 30 days a run).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const EV = '161613516';
const HOUR = 3600e3;
const NOW = Date.UTC(2026, 11, 1, 12);
/* what comes out of the vm context, as plain objects of this one */
const plain = x => JSON.parse(JSON.stringify(x));

/* the service worker's scandays.js with the real SK.market and a Remote
 * that records every call; over: Remote's answers */
function load(over) {
  const calls = [];
  const warned = [];
  const rec = (name, fn) => async (...args) => { calls.push([name, ...args]); return fn(...args); };
  const remote = {
    listVgScans: () => [],
    readLease: () => null,
    claimLease: () => true,
    releaseLease: () => undefined,
    dueVgScans: () => [],
    vgScanRows: () => [],
    compactVgDay: () => ({ done: true })
  };
  Object.assign(remote, over || {});
  const Remote = {};
  for (const [k, fn] of Object.entries(remote)) Remote[k] = rec(k, fn);
  const sandbox = { Remote, console: { log() {}, warn: (...a) => warned.push(a.join(' ')), error() {} } };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of ['core/util.js', 'core/market.js', 'bg/scandays.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  const SK = vm.runInContext('SK', ctx);
  return { D: vm.runInContext('ScanDays', ctx), SK, calls, warned, named: n => calls.filter(c => c[0] === n) };
}

const ME = { meId: 'u1', device: { id: 'pc1', name: 'Office PC' }, devices: [{ id: 'pc1', name: 'Office PC' }, { id: 'pc2', name: 'Ana\'s PC' }] };
const listed = (at, by) => ({ dbId: String(at), at, by: by || 'Ana\'s PC', eventId: EV, signedIn: true, currency: 'USD', rows: null });

/* ---------------- gate ------------------------------------------------ */

test('gate: signed out of Seat Tracker, no scan by itself, and nothing asked of Supabase', async () => {
  const w = load();
  const g = await w.D.gate({ meId: null, device: ME.device }, EV, NOW);
  assert.equal(g.go, false);
  assert.equal(g.why, 'signed-out');
  assert.equal(w.calls.length, 0);
});

test('gate (7.17.0): a scan stored a minute ago no longer holds a scan by hand; the lease is still taken', async () => {
  const w = load({ listVgScans: () => [listed(NOW - 3 * HOUR), listed(NOW - 60e3, 'Ana\'s PC')] });
  const g = await w.D.gate(ME, EV, NOW);
  assert.equal(g.go, true);
  assert.equal(g.why, undefined);
  assert.equal(g.list.length, 2, 'the stored list comes back for the drawer');
  assert.deepEqual(w.named('claimLease')[0], ['claimLease', 'vgscan:' + EV, 25 * 60, 'pc1']);
});

test('gate: a PC holding the event (this one too) holds it; a claim lost holds it; otherwise go, with the lease taken', async () => {
  const old = () => [listed(NOW - 61 * 60e3)];
  let w = load({ listVgScans: old, readLease: () => ({ deviceId: 'pc2', expiresAt: NOW + 10 * 60e3 }) });
  let g = await w.D.gate(ME, EV, NOW);
  assert.deepEqual([g.go, g.why, g.until, g.device], [false, 'held', NOW + 10 * 60e3, 'Ana\'s PC']);
  assert.deepEqual(w.named('readLease')[0], ['readLease', 'vgscan:' + EV]);

  w = load({ listVgScans: old, readLease: () => ({ deviceId: 'pc1', expiresAt: NOW + 40 * 60e3 }) });
  g = await w.D.gate(ME, EV, NOW);
  assert.deepEqual([g.go, g.why, g.device], [false, 'held', 'this PC'], 'this PC found nothing new this hour');

  w = load({ listVgScans: old, readLease: () => ({ deviceId: 'pc2', expiresAt: NOW - 1 }), claimLease: () => false });
  g = await w.D.gate(ME, EV, NOW);
  assert.deepEqual([g.go, g.why], [false, 'held'], 'an expired lease, but another PC claimed it first');

  w = load({ listVgScans: old });
  g = await w.D.gate(ME, EV, NOW);
  assert.equal(g.go, true);
  assert.equal(g.list.length, 1);
  assert.deepEqual(w.named('claimLease')[0], ['claimLease', 'vgscan:' + EV, 25 * 60, 'pc1'], '25 minutes: the scan stops at 20');
});

/* ---------------- hold ------------------------------------------------ */

test('hold: none releases the lease; a time keeps it until then', async () => {
  const w = load();
  await w.D.hold(ME, EV, null, NOW);
  assert.deepEqual(w.named('releaseLease')[0], ['releaseLease', 'vgscan:' + EV, 'pc1']);
  await w.D.hold(ME, EV, NOW + 30 * 60e3, NOW);
  assert.deepEqual(w.named('claimLease')[0], ['claimLease', 'vgscan:' + EV, 30 * 60, 'pc1']);
  await w.D.hold(ME, EV, NOW - 1, NOW);
  assert.equal(w.named('releaseLease').length, 2, 'a time already past releases it');
});

/* ---------------- compact --------------------------------------------- */

const sumOf = (at, extra) => Object.assign({ v: 1, kind: 'in|USD', at, listings: 2, tickets: 4, price: { min: 20, p25: 20, med: 25, p75: 30, max: 30 }, sections: {}, delta: null }, extra);
const due = (ev, at, summary) => ({ dbId: String(at) + ev.slice(-2), at, eventId: ev, signedIn: true, currency: 'USD', rows: null, summary: summary === undefined ? sumOf(at) : summary });

test('compact: the cutoff is the start of the UTC day 168 hours back: a day ending exactly 168 hours ago is due, a minute later it is not', async () => {
  let w = load();
  await w.D.compact(ME, Date.UTC(2026, 11, 1, 0, 0));
  assert.deepEqual(w.named('dueVgScans')[0], ['dueVgScans', '2026-11-24T00:00:00.000Z', 1000], 'Nov 23 ended exactly 168 h ago: its scans are before the cutoff');
  w = load();
  await w.D.compact(ME, Date.UTC(2026, 11, 1, 0, 0) - 60e3);
  assert.deepEqual(w.named('dueVgScans')[0], ['dueVgScans', '2026-11-23T00:00:00.000Z', 1000], 'a minute earlier Nov 23 is not due yet');
});

test('compact: one daily record per event and UTC day, from the day\'s scans', async () => {
  const A = '161600001', B = '161600002';
  const d1 = Date.UTC(2026, 10, 20, 9), d2 = Date.UTC(2026, 10, 21, 23, 59);
  const scans = [due(A, d1), due(A, d1 + 3 * HOUR), due(A, d2), due(B, d1 + HOUR)];
  const w = load({ dueVgScans: () => scans });
  const r = await w.D.compact(ME, NOW);
  const sent = w.named('compactVgDay').map(c => [c[1], c[2], c[3].join()]);
  assert.deepEqual(sent, [[A, '2026-11-20', [scans[0].dbId, scans[1].dbId].join()], [A, '2026-11-21', scans[2].dbId], [B, '2026-11-20', scans[3].dbId]]);
  const summary = w.named('compactVgDay')[0][4];
  assert.equal(summary.day, '2026-11-20');
  assert.equal(summary.kinds['in|USD'].scans, 2);
  assert.equal(r.done, 3);
});

test('compact: a full page may cut its last day short, so that day waits for the next run', async () => {
  const A = '161600001', B = '161600002';
  const scans = Array.from({ length: 998 }, (_, i) => due(A, Date.UTC(2026, 10, 20) + i * 60e3))
    .concat([due(B, Date.UTC(2026, 10, 21, 1)), due(B, Date.UTC(2026, 10, 21, 2))]);
  scans.forEach((s, i) => { s.dbId = String(i + 1); });
  const w = load({ dueVgScans: () => scans });
  await w.D.compact(ME, NOW);
  const sent = w.named('compactVgDay');
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1], A);
  assert.equal(sent[0][3].length, 998);
});

test('compact: scans stored before summaries get theirs from their rows, each against the one before it of its kind', async () => {
  const S = load().SK.market;
  const rowOf = (id, price, qtyMax) => ({ id, anon: false, k: '10', label: 'E101', row: '', price, currency: 'USD', qtyMin: 1, qtyMax, features: [], mine: false, sold: false });
  const t = Date.UTC(2026, 10, 20, 9);
  const a = due(EV, t, null), b = due(EV, t + HOUR, null), c = due(EV, t + 2 * HOUR);
  c.summary = sumOf(t + 2 * HOUR, { listings: 1, tickets: 2, delta: { from: t + HOUR, fromId: b.dbId, gone: { listings: 0, tickets: 0, value: 0 }, less: { listings: 0, tickets: 0, value: 0 }, added: { listings: 0, tickets: 0 }, more: { listings: 0, tickets: 0 }, up: 0, down: 0, sections: {} } });
  const withRows = {
    [a.dbId]: Object.assign({}, a, { summary: undefined, rows: [rowOf('1', 20, 4), rowOf('2', 30, 2)] }),
    [b.dbId]: Object.assign({}, b, { summary: undefined, rows: [rowOf('2', 30, 2)] })
  };
  const w = load({ dueVgScans: () => [a, b, c], vgScanRows: ids => ids.map(id => withRows[id]).filter(Boolean) });
  await w.D.compact(ME, NOW);
  assert.deepEqual(plain(w.named('vgScanRows')[0][1]).sort(), [a.dbId, b.dbId].sort(), 'only the scans without a summary are fetched');
  const k = plain(w.named('compactVgDay')[0][4].kinds['in|USD']);
  assert.equal(k.scans, 3);
  assert.equal(k.gaps, 1, 'the first has nothing before it');
  assert.deepEqual(k.sold, { listings: 1, tickets: 4, value: 80, partial: 0 }, 'listing 1 went between the two old scans');
  assert.equal(S.dayKey(k.first.at), '2026-11-20');
});

test('compact: changed, exists or an error skip that day until the next run; exists is logged', async () => {
  const days = [1, 2, 3, 4].map(d => due(EV, Date.UTC(2026, 10, 10 + d, 9)));
  const answers = [{ done: false, reason: 'changed' }, { done: false, reason: 'exists' }, null, { done: true, scans: 1 }];
  let n = 0;
  const w = load({ dueVgScans: () => days, compactVgDay: () => { const a = answers[n++]; if (!a) throw new Error('offline'); return a; } });
  const r = await w.D.compact(ME, NOW);
  assert.equal(w.named('compactVgDay').length, 4, 'every day is tried');
  assert.equal(r.done, 1);
  assert.equal(r.skipped, 3);
  assert.equal(w.warned.length, 1);
  assert.match(w.warned[0], /exists/);
});

test('compact: at most 30 days a run', async () => {
  const scans = Array.from({ length: 35 }, (_, i) => due(EV, Date.UTC(2026, 9, 1 + i, 9)));
  const w = load({ dueVgScans: () => scans });
  await w.D.compact(ME, NOW);
  assert.equal(w.named('compactVgDay').length, 30);
});

/* ---------------- wiring ---------------------------------------------- */

test('the service worker loads scandays.js, answers the drawer, and rolls days up on the clean-up timer', () => {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  assert.match(src, /'bg\/scandays\.js'/);
  assert.doesNotMatch(src, /marketscans|MarketScans|storeMarketScan|resetVgScans/);
  for (const h of ['vgScanGate', 'vgScanHold', 'saveVgScan', 'deleteVgScan']) assert.match(src, new RegExp(`\\b${h}: msg =>`), h);
  assert.match(src, /ticks % 240 === 121[\s\S]{0,200}claimLease\('vgdays', 3 \* 3600, device\.id\)[\s\S]{0,80}ScanDays\.compact\(m, Date\.now\(\)\)/);
  assert.equal(fs.existsSync(path.join(ROOT, 'bg/marketscans.js')), false);
  const remote = fs.readFileSync(path.join(ROOT, 'bg/remote.js'), 'utf8');
  assert.doesNotMatch(remote, /saveMarketScan|deleteVgScans|vg_scans\?on_conflict|'DELETE', `vg_scans/);
});

test('the market-store switch is gone from the settings', () => {
  const S = vm.createContext({});
  for (const f of ['core/util.js', 'core/settings.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), S);
  const settings = S.SK.settings;
  assert.equal('vgMarketStore' in settings.normalize({ vgMarketStore: false }), false);
  assert.equal(settings.normalize({}).vgAutoScan, true);
});

/* ---------------- StubHub (docs/plans/stubhub.md phase 2) -------------- */

test('StubHub: its own stored list, its own lease (shscan:), its own hold; viagogo\'s untouched', async () => {
  const w = load({ listVgScans: (id, market) => (market === 'stubhub' ? [] : [listed(NOW - 10 * 60e3)]) });
  const g = await w.D.gate(ME, EV, NOW, 'stubhub');
  assert.equal(g.go, true, 'a viagogo scan of the same number this hour does not hold StubHub\'s');
  assert.deepEqual(w.named('listVgScans')[0], ['listVgScans', EV, 'stubhub']);
  assert.deepEqual(w.named('readLease')[0], ['readLease', 'shscan:' + EV]);
  assert.deepEqual(w.named('claimLease')[0], ['claimLease', 'shscan:' + EV, 25 * 60, 'pc1']);
  await w.D.hold(ME, EV, null, NOW, 'stubhub');
  assert.deepEqual(w.named('releaseLease')[0], ['releaseLease', 'shscan:' + EV, 'pc1']);
  assert.equal(w.D.leaseOf(EV), 'vgscan:' + EV);
  await w.D.gate(ME, EV, NOW);
  assert.deepEqual(w.named('readLease')[1], ['readLease', 'vgscan:' + EV], 'no market: viagogo');
});

test('compact: one daily record per platform, event and day; StubHub\'s says so', async () => {
  const d1 = Date.UTC(2026, 10, 20, 9);
  const vg = due(EV, d1), sh = Object.assign(due(EV, d1 + HOUR, sumOf(d1 + HOUR, { kind: 'sh|USD' })), { market: 'stubhub' });
  const w = load({ dueVgScans: () => [vg, sh] });
  const r = await w.D.compact(ME, NOW);
  const sent = w.named('compactVgDay').map(c => [c[1], c[2], c[3].join(), c[5]]);
  assert.deepEqual(sent, [[EV, '2026-11-20', vg.dbId, 'viagogo'], [EV, '2026-11-20', sh.dbId, 'stubhub']]);
  assert.ok(w.named('compactVgDay')[1][4].kinds['sh|USD'], 'StubHub\'s record is of its own kind');
  assert.equal(r.done, 2);
});
