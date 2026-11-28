/* Run with:  node --test tests/
 *
 * The double-sale alarm on a PC (bg/alerts.js vital): a ticket sold on one
 * market and still on another's active listing. Every tick, every PC signed
 * in shows it itself; one PC a minute pushes it; one Inbox row per incident;
 * a viagogo sale is matched to its tickets by its seats first. And its
 * Done: the popup's, and Taken off on the push ("off listing=…").
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
/* values made in the worker's own realm: compared as plain data */
const eq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg);

/* the whole service worker in one context, as worker.test.js loads it */
function worker() {
  const src = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  const listed = [...(/importScripts\(([\s\S]*?)\);/.exec(src)[1]).matchAll(/'([^']+)'/g)].map(m => m[1]);
  const anything = () => new Proxy(function () {}, {
    get: (t, k) => (k === 'then' ? undefined : anything()),
    apply: () => anything(),
    has: () => true
  });
  const sandbox = { chrome: anything(), fetch: anything(), navigator: { onLine: true }, console, importScripts: () => {} };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of listed.concat('background.js')) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}

const ME = 'u1';
const H = 3600000;
const SOON = Date.now() + 5 * 24 * H;
const when = new Date(SOON).toISOString().slice(0, 16).replace('T', ' ');

/* a mirror: a lot of 4 tickets, on viagogo listing V1 and StubHub listing sh:77 */
function mirror(over) {
  const tickets = {};
  for (const i of [1, 2, 3, 4]) {
    tickets['t' + i] = { id: 't' + i, userId: ME, purchaseId: 'p1', page: i, row: '5', seat: String(i), sectorText: '', saleId: null, reservationId: null,
      delivery: 'pdf', receivedAt: 1, filePath: 'x', fileGoneAt: 0, eventAt: 0, createdAt: i };
  }
  const listing = (id, o) => Object.assign({ id, userId: ME, eventKey: null, vgEventId: '555', title: 'Concert X', when, section: 'A1', row: '5',
    status: 'Active', tickets: 4, currency: 'USD', price: 100, history: [], market: 'viagogo' }, o);
  const m = Object.assign({
    meId: ME, profiles: { [ME]: { displayName: 'Ergi' } }, device: { id: 'pc1', name: 'PC 1' },
    settingsFor: () => ({ phoneTopic: 'topic', cmdTopic: 'cmd', ntfyServer: 'https://ntfy.sh', notify: {}, quiet: { enabled: false } }),
    events: {}, requests: [], purchases: { p1: { id: 'p1', userId: ME, eventKey: null, vgEventId: '555', eventTitle: 'Concert X', section: 'A1', qty: 4, assigned: {}, frozen: false } },
    tickets, listings: { V1: listing('V1'), 'sh:77': listing('sh:77', { market: 'stubhub' }) },
    ticketLinks: ['t1', 't2', 't3', 't4'].flatMap(t => [{ listingId: 'V1', ticketId: t }, { listingId: 'sh:77', ticketId: t }]),
    sales: {}, reservations: {}
  }, over);
  return m;
}

/* the worker, with this mirror, and the database and the pushes recorded */
function rig(m) {
  const W = worker();
  const R = vm.runInContext('Remote', W), N = vm.runInContext('Notify', W), A = vm.runInContext('Alerts', W);
  const log = { handled: new Set(), alerts: [], pushes: [], here: [], patched: [], unlinked: [], sales: [], listingPatches: [] };
  let local = {};
  W.model = async () => m;
  W.readLocal = async () => Object.assign({}, local);
  W.withLocal = async fn => { const out = fn(local); if (out && out.__patch) local = Object.assign({}, local, out.__patch); };
  W.updateBadge = async () => {};
  R.markHandled = async id => { if (log.handled.has(id)) return false; log.handled.add(id); return true; };
  R.insertAlert = async row => { log.alerts.push(row); return row; };
  R.patchTickets = async (ids, ch) => { log.patched.push([ids, ch]); for (const id of ids) m.tickets[id] = Object.assign({}, m.tickets[id], { saleId: ch.sale_id }); return ids.length; };
  R.unlinkTickets = async (lid, ids) => { log.unlinked.push([lid, ids]); m.ticketLinks = m.ticketLinks.filter(k => !(k.listingId === lid && ids.includes(k.ticketId))); return ids.length; };
  R.insertSale = async row => { log.sales.push(row); const s = { id: row.sale_id, userId: row.user_id, listingId: row.listing_id, tickets: row.tickets, market: row.market }; m.sales[s.id] = s; return s; };
  R.patchListing = async (id, ch) => { log.listingPatches.push([id, ch]); m.listings[id] = Object.assign({}, m.listings[id], ch); return m.listings[id]; };
  N.vitalHere = async list => { log.here.push(list); return true; };
  N.vitalPush = async (uid, g, msg) => { log.pushes.push({ uid, key: g.key, title: msg.title }); return { ok: true }; };
  N.reply = async () => ({ ok: true });
  return { W, A, log };
}

test('sold on viagogo, still on StubHub: shown here, one Inbox row, one push a minute', async () => {
  const m = mirror({ sales: { S1: { id: 'S1', userId: ME, listingId: 'V1', tickets: 1, market: 'viagogo' } } });
  m.tickets.t1.saleId = 'S1';
  const { A, log } = rig(m);
  const out = await A.vital();
  eq(out.groups.map(g => g.key), ['sh:77']);
  assert.equal(log.here.length, 1);
  assert.equal(log.here[0][0].title, 'DOUBLE SALE RISK · take it off StubHub');
  assert.equal(log.alerts.length, 1, 'one row in your alerts');
  assert.equal(log.alerts[0].type, 'takeOff');
  eq(log.pushes.map(p => p.key), ['sh:77']);
  assert.ok([...log.handled].some(id => /^vital:u1:sh:77:\d+$/.test(id)), 'the minute is claimed');

  await A.vital();
  assert.equal(log.alerts.length, 1, 'the same incident: no second row');
  assert.equal(log.pushes.length, 1, 'the same minute: no second push, whichever PC asks');
  assert.equal(log.here.length, 2, 'every PC still shows it itself (it decides how often)');
});

test('a viagogo sale that names no tickets: matched by its seats on the PC, then only those alarm', async () => {
  const m = mirror({ sales: { S1: { id: 'S1', userId: ME, listingId: 'V1', tickets: 2, seats: '1-2', row: '5', market: 'viagogo' } } });
  const { A, log } = rig(m);
  const out = await A.vital();
  eq(log.patched, [[['t1', 't2'], { sale_id: 'S1' }]], 'the PC marks t1 and t2 sold, as the app would');
  eq(out.groups[0].items.map(a => [a.ticket.id, a.maybe]), [['t1', false], ['t2', false]], 't3 and t4 are not at risk');
});

test('seats that do not tell: every unsold ticket of that listing alarms as a maybe', async () => {
  const m = mirror({ sales: { S1: { id: 'S1', userId: ME, listingId: 'V1', tickets: 1, seats: '', market: 'viagogo' } } });
  const { A, log } = rig(m);
  const out = await A.vital();
  eq(log.patched, []);
  eq(out.groups[0].items.map(a => a.maybe), [true, true, true, true]);
});

test('nothing at risk: the pop-up goes, nothing is pushed', async () => {
  const { A, log } = rig(mirror());
  const out = await A.vital();
  eq(out.groups, []);
  eq(log.here, [[]], 'told there is nothing: it clears its pop-up');
  assert.equal(log.pushes.length, 0);
  assert.equal(log.alerts.length, 0);
});

test('the popup\'s and the sidebar\'s banner: plain texts', () => {
  const m = mirror({ sales: { 'sh:900': { id: 'sh:900', userId: ME, listingId: 'sh:77', tickets: 1, market: 'stubhub' } } });
  m.tickets.t2.saleId = 'sh:900';
  const { W } = rig(m);
  const v = W.vitalState(m, ME);
  assert.equal(v.tickets, 1);
  eq(JSON.parse(JSON.stringify(v.groups)), [{
    key: 'V1', market: 'viagogo', listingName: 'viagogo listing V1', status: 'Active', where: v.groups[0].where,
    url: v.groups[0].url, items: [{ key: 'takeoff:t2:V1', ticketId: 't2', seat: 'A1 row 5 seat 2', sold: 'sold on StubHub (order 900)', maybe: false }]
  }]);
  assert.match(v.groups[0].url, /search=V1/);
  eq(W.vitalState(m, null), { groups: [], tickets: 0 });
});

test('Taken off on the push ("off listing="): the tickets at risk come off that listing', async () => {
  const m = mirror({ sales: { S1: { id: 'S1', userId: ME, listingId: 'V1', tickets: 1, market: 'viagogo' } } });
  m.tickets.t1.saleId = 'S1';
  const { W, log } = rig(m);
  const C = vm.runInContext('Commands', W);
  assert.equal(C.parse('off listing=sh:77').verb, 'off');
  const ans = await C.run('off listing=sh:77', ME);
  assert.equal(ans.title, 'Taken off · 1 ticket');
  eq(log.unlinked, [['sh:77', ['t1']]]);
  assert.equal((await C.run('off listing=sh:77', ME)).title, 'Nothing to take off');
  assert.equal((await C.run('off listing=sh:77', 'someone-else')).title, 'Command failed', 'only a PC signed in as you');
  assert.equal(W.vitalState(m, ME).tickets, 0, 'and the alarm stops');
});

test('the popup: Done, and Sold on StubHub (the app\'s rules)', async () => {
  const m = mirror();
  const { W, log } = rig(m);
  const H2 = vm.runInContext('HANDLERS', W);
  assert.equal(typeof H2.takenOff, 'function');
  const sale = await W.soldOnStubhub('sh:77', ' 9876 ', ['t3'], ME);
  eq([sale.id, log.sales[0].market, log.sales[0].listing_id, log.sales[0].tickets, log.sales[0].seats], ['sh:9876', 'stubhub', 'sh:77', 1, '3']);
  eq(log.patched, [[['t3'], { sale_id: 'sh:9876' }]]);
  eq([log.listingPatches[0][1].tickets, log.listingPatches[0][1].status], [3, 'Active'], 'it lists one fewer');
  eq(W.vitalState(m, ME).groups.map(g => [g.key, g.items.map(a => a.ticketId)]), [['V1', ['t3']]], 'and t3 must come off viagogo');
  await assert.rejects(W.soldOnStubhub('sh:77', '9876', ['t4'], ME), /saved already/);
  await assert.rejects(W.soldOnStubhub('V1', '1111', ['t4'], ME), /not a StubHub listing/);
  await assert.rejects(W.soldOnStubhub('sh:77', '', ['t4'], ME), /order number/);
  assert.equal(await W.takenOff('V1', ['t3'], ME), 1);
  assert.equal(W.vitalState(m, ME).tickets, 0);
  await assert.rejects(W.takenOff('V1', ['nope'], ME), /not yours/);
});
