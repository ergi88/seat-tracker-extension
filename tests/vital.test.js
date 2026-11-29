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
  const log = { handled: new Set(), alerts: [], pushes: [], here: [], patched: [], unlinked: [], sales: [], listingPatches: [],
    shareSold: [], shareUnlinked: [], soldPushes: [], soldHere: [] };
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
  R.shareSell = async (ids, sale) => {
    log.shareSold.push([ids, sale]);
    for (const id of ids) { const box = m.tickets[id] ? m.tickets : m.sharedTickets; box[id] = Object.assign({}, box[id], { saleId: sale }); }
    return ids.length;
  };
  R.shareUnlink = async (lid, ids) => {
    log.shareUnlinked.push([lid, ids]);
    const gone = k => k.listingId === lid && ids.includes(k.ticketId);
    m.ticketLinks = m.ticketLinks.filter(k => !gone(k));
    m.sharedLinks = (m.sharedLinks || []).filter(k => !gone(k));
    return ids.length;
  };
  N.vitalHere = async list => { log.here.push(list); return true; };
  N.vitalPush = async (uid, g, msg, from) => { log.pushes.push({ uid, key: g.key, title: msg.title, message: msg.message, from }); return { ok: true }; };
  N.sharedSoldPush = async (uid, msg) => { log.soldPushes.push({ uid, title: msg.title, message: msg.message }); return { ok: true }; };
  N.soldHere = async a => { log.soldHere.push(a); return true; };
  N.reply = async () => ({ ok: true });
  return { W, A, log };
}

/* ---------------- shared tickets: teammates who bought together ---------- */

const ALEX = 'u2';
const today = new Date().toISOString().slice(0, 10);
const listingOf = (id, o) => Object.assign({ id, userId: ME, eventKey: null, vgEventId: '555', title: 'Concert X', when, section: 'A1', row: '5',
  status: 'Active', tickets: 4, currency: 'USD', price: 100, history: [], market: 'viagogo' }, o);
const settingsOf = uid => ({ phoneTopic: 'topic-' + uid, cmdTopic: 'cmd-' + uid, ntfyServer: 'https://ntfy.sh', notify: {}, quiet: { enabled: false } });

/* my lot of 4 (on my V1 and sh:77), shared with Alex 2 and 2; Alex lists all 4 on Alex's own viagogo listing A1 */
function sharedMirror(over) {
  const m = mirror();
  m.profiles[ALEX] = { displayName: 'Alex' };
  m.settingsFor = settingsOf;
  m.shares = { g1: { id: 'g1', userId: ME, purchaseId: 'p1', members: [{ user: ME, qty: 2 }, { user: ALEX, qty: 2 }], createdAt: 1 } };
  for (const t of Object.values(m.tickets)) t.shareId = 'g1';
  m.sharedListings = { A1: listingOf('A1', { userId: ALEX }) };
  m.sharedLinks = ['t1', 't2', 't3', 't4'].map(t => ({ listingId: 'A1', ticketId: t }));
  m.sharedSales = {};
  return Object.assign(m, over);
}
const alexSold = () => ({ sharedSales: { AS1: { id: 'AS1', userId: ALEX, listingId: 'A1', tickets: 1, market: 'viagogo', named: 1, soldOn: today } } });

test('shared tickets: Alex sold one on viagogo; mine must come off my listings, and this PC pushes Alex\'s alarm too', async () => {
  const m = sharedMirror(alexSold());
  m.tickets.t1.saleId = 'AS1';
  const { A, log } = rig(m);
  const out = await A.vital();
  eq(out.groups.map(g => g.key), ['sh:77', 'V1'], 'my StubHub and viagogo listings still hold t1 (not A1: it sold there)');
  eq(out.partners, [ALEX]);
  eq(log.pushes.map(p => [p.uid, p.key, p.from]), [[ME, 'sh:77', ME], [ME, 'V1', ME], [ALEX, 'sh:77', ME], [ALEX, 'V1', ME]]);
  const alex = log.pushes.filter(p => p.uid === ALEX);
  assert.equal(alex[0].title, 'DOUBLE SALE RISK · Ergi must take it off StubHub', 'Alex is told whose listing it is');
  assert.match(alex[0].message, /Ergi's StubHub listing 77/);
  assert.match(alex[0].message, /Call Ergi: it must come off StubHub now/);
  eq(log.alerts.map(r => [r.user_id, r.type, r.data.listingId]), [[ME, 'takeOff', 'sh:77'], [ME, 'takeOff', 'V1'], [ALEX, 'takeOff', 'sh:77'], [ALEX, 'takeOff', 'V1']]);
  assert.ok(log.handled.has(`once:${ALEX}:takeoff:t1:V1`), 'the same key Alex\'s own PCs would claim');
  assert.ok([...log.handled].some(id => /^vital:u2:V1:\d+$/.test(id)));

  await A.vital();
  assert.equal(log.pushes.length, 4, 'the same minute: nothing twice, to anyone');
  assert.equal(log.alerts.length, 4, 'one Inbox row per incident, each');
});

test('shared tickets: Alex\'s Taken off posts to my command topic, saying it is Alex\'s', async () => {
  const m = sharedMirror();
  const W = worker();
  W.model = async () => m;
  W.withLocal = async () => {};
  W.TextEncoder = TextEncoder;                 // the real publish() splits long texts by bytes
  const sent = [];
  W.fetch = async (url, o) => { sent.push(JSON.parse(o.body)); return { ok: true, text: async () => '' }; };
  const N = vm.runInContext('Notify', W);
  await N.vitalPush(ALEX, { key: 'V1' }, { title: 'T', message: 'M', click: '' }, ME);
  assert.equal(sent[0].topic, 'topic-u2', 'Alex\'s phone');
  assert.equal(sent[0].priority, 5);
  eq(sent[0].actions.map(a => [a.label, a.url, a.body]), [['Taken off', 'https://ntfy.sh/cmd-u1', 'off listing=V1 by=u2']], 'a PC of mine is on: it does it');
  await N.vitalPush(ME, { key: 'V1' }, { title: 'T', message: 'M', click: '' }, ME);
  eq(sent[1].actions.map(a => [a.url, a.body]), [['https://ntfy.sh/cmd-u1', 'off listing=V1']], 'mine as before');
  await N.sharedSoldPush(ALEX, { title: 'SOLD', message: 'M', click: '' });
  eq([sent[2].topic, sent[2].priority, sent[2].tags], ['topic-u2', 5, ['rotating_light', 'handshake']]);
});

test('shared tickets: Done by anyone in the share, on my listing or on Alex\'s', async () => {
  const m = sharedMirror(alexSold());
  m.tickets.t1.saleId = 'AS1';
  const { W, log } = rig(m);
  const C = vm.runInContext('Commands', W);
  const ans = await C.run('off listing=V1 by=u2', ME);
  assert.equal(ans.title, 'Taken off · 1 ticket');
  assert.equal(ans.to, ALEX, 'the answer goes to Alex, who pressed it');
  assert.match(ans.message, /for everyone in the share/);
  eq(log.unlinked, [['V1', ['t1']]], 'my listing: my own link, deleted directly');

  /* I sold t2 on V1: Alex's A1 still holds it */
  m.sales.S2 = { id: 'S2', userId: ME, listingId: 'V1', tickets: 1, market: 'viagogo' };
  m.tickets.t2.saleId = 'S2';
  const v = W.vitalState(m, ME);
  const theirs = v.groups.find(g => g.key === 'A1');
  eq([theirs.mine, theirs.ownerName, theirs.listingName, theirs.url, theirs.shared], [false, 'Alex', 'Alex\'s viagogo listing A1', '', true], 'no link: it opens only for Alex');
  await assert.rejects(W.takenOff('A1', ['t2'], 'u3'), /not yours/, 'nobody outside the share');
  assert.equal(await W.takenOff('A1', ['t2'], ME), 1);
  eq(log.shareUnlinked, [['A1', ['t2']]], 'Alex\'s listing: through share_unlink');
  assert.equal(W.vitalState(m, ME).groups.some(g => g.key === 'A1'), false);
});

test('a shared ticket sold: every one in the share hears it once, in their own words', async () => {
  const m = sharedMirror(alexSold());
  m.tickets.t1.saleId = 'AS1';
  const { A, log } = rig(m);
  assert.equal((await A.sharedSold()).sent, 2);
  eq(log.soldPushes.map(p => p.uid), [ME, ALEX], 'the seller too');
  const [mine, alex] = log.soldPushes;
  assert.equal(mine.title, 'SOLD · 1 shared ticket · by Alex on viagogo');
  assert.match(mine.message, /Take them down now\./);
  assert.equal(alex.title, 'SOLD · 1 shared ticket · by you on viagogo');
  assert.match(alex.message, /Call Ergi to take them down now\./);
  eq(log.alerts.map(r => [r.user_id, r.type, r.data.key]), [[ME, 'sharedSold', 'sharedsold:AS1'], [ALEX, 'sharedSold', 'sharedsold:AS1']]);
  eq(log.soldHere.map(a => a.title), [mine.title], 'the pop-up and the sound on this PC: mine only');
  assert.equal((await A.sharedSold()).sent, 0, 'once');
  assert.equal(log.soldPushes.length, 2);
});

test('a shared ticket sold, typed in the app: the app claimed it, no PC sends it again', async () => {
  const m = sharedMirror(alexSold());
  m.tickets.t1.saleId = 'AS1';
  const { A, log } = rig(m);
  log.handled.add('once:u1:sharedsold:AS1');
  log.handled.add('once:u2:sharedsold:AS1');
  assert.equal((await A.sharedSold()).sent, 0);
  eq([log.soldPushes.length, log.alerts.length], [0, 0]);
});

test('Alex\'s tickets shared with me: my sale names them through share_sell; Sold on StubHub too, and both hear at once', async () => {
  const s = i => ({ id: 's' + i, userId: ALEX, purchaseId: 'p9', page: i, row: '5', seat: String(i), sectorText: '', saleId: null, reservationId: null,
    delivery: 'pdf', receivedAt: 1, filePath: 'x', fileGoneAt: 0, eventAt: 0, createdAt: i, shareId: 'g9' });
  const m = mirror({
    purchases: {}, tickets: {},
    listings: { V9: listingOf('V9', { tickets: 3 }), 'sh:99': listingOf('sh:99', { market: 'stubhub', tickets: 3 }) },
    ticketLinks: ['s1', 's2', 's3'].flatMap(t => [{ listingId: 'V9', ticketId: t }, { listingId: 'sh:99', ticketId: t }]),
    sales: { S9: { id: 'S9', userId: ME, listingId: 'V9', tickets: 1, seats: '1', row: '5', market: 'viagogo', soldOn: today } }
  });
  m.profiles[ALEX] = { displayName: 'Alex' };
  m.settingsFor = settingsOf;
  m.shares = { g9: { id: 'g9', userId: ALEX, purchaseId: 'p9', members: [{ user: ALEX, qty: 2 }, { user: ME, qty: 1 }], createdAt: 1 } };
  m.sharedLots = { p9: { id: 'p9', userId: ALEX, eventKey: null, vgEventId: '555', eventTitle: 'Concert X', section: 'A1', qty: 3, assigned: {} } };
  m.sharedTickets = { s1: s(1), s2: s(2), s3: s(3) };
  const { W, A, log } = rig(m);
  const out = await A.vital();
  eq(log.shareSold, [[['s1'], 'S9']], 'Alex\'s ticket: marked through the database, never patched directly');
  eq(log.patched, []);
  eq(out.groups.map(g => [g.key, g.items.map(a => a.ticket.id)]), [['sh:99', ['s1']]]);
  eq(log.pushes.map(p => [p.uid, p.key]), [[ME, 'sh:99'], [ALEX, 'sh:99']], 'Alex hears that my StubHub listing still has it');

  const sale = await W.soldOnStubhub('sh:99', '555', ['s2'], ME);
  assert.equal(sale.id, 'sh:555');
  eq(log.shareSold[1], [['s2'], 'sh:555']);
  eq(log.soldPushes.map(p => [p.uid, p.title]), [
    [ALEX, 'SOLD · 1 shared ticket · by Ergi on viagogo'], [ME, 'SOLD · 1 shared ticket · by you on viagogo'],
    [ALEX, 'SOLD · 1 shared ticket · by Ergi on StubHub'], [ME, 'SOLD · 1 shared ticket · by you on StubHub']
  ], 'at once, not on the next tick: both sales, both of us, the buyer first');
});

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
    url: v.groups[0].url, mine: true, ownerName: '', shared: false,
    items: [{ key: 'takeoff:t2:V1', ticketId: 't2', seat: 'A1 row 5 seat 2', sold: 'sold on StubHub (order 900)', maybe: false }]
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

test('the PC\'s copy of shared tickets: whole, apart from your own rows, and your links to a teammate\'s tickets stay', async () => {
  const W = worker();
  W.structuredClone = structuredClone;
  const R = vm.runInContext('Remote', W), S = vm.runInContext('Supa', W);
  let local = {};
  W.readLocal = async keys => { const out = {}; for (const k of keys) out[k] = local[k] === undefined ? null : structuredClone(local[k]); return out; };
  W.withLocal = async (fn, keys) => { const out = await fn(await W.readLocal(keys)); if (out && out.__patch) local = Object.assign({}, local, out.__patch); };
  const status = {
    member: true, now: new Date().toISOString(), tickets: '|0', ticketLinks: 'a|2', purchases: '|0', accounts: '|0',
    shares: 'a|1', sharedLots: 'a|1', sharedTickets: 'a|2', sharedLinks: 'a|1', sharedListings: 'a|1', sharedSales: 'a|12000.50|1', sharedReservations: '|0'
  };
  const rows = {
    listings: [{ listing_id: 'sh:99', user_id: ME, market: 'stubhub', status: 'Active', tickets: 2 }],
    /* my StubHub listing holds Alex's shared s1 (my link, read with my own) */
    listing_tickets: [{ listing_id: 'sh:99', ticket_id: 's1' }, { listing_id: 'sh:99', ticket_id: 'gone' }],
    shares: [{ id: 'g9', user_id: ALEX, purchase_id: 'p9', members: [{ user: ALEX, qty: 1 }, { user: ME, qty: '1' }], created_at: '2026-11-01T00:00:00Z' }],
    shared_lots: [{ id: 'p9', user_id: ALEX, vg_event_id: '555', event_title: 'Concert X', qty: 2, assigned: { other: [] } }],
    shared_tickets: [{ id: 's1', user_id: ALEX, purchase_id: 'p9', share_id: 'g9', sold_at: null, row_label: '5', seat: '1' },
      { id: 'orphan', user_id: ALEX, purchase_id: 'nolot', share_id: 'g9' }],
    shared_links: [{ listing_id: 'A1', ticket_id: 's1' }],
    shared_listings: [{ listing_id: 'A1', user_id: ALEX, market: 'viagogo', status: 'Active', tickets: 2 }],
    shared_sales: [{ sale_id: 'AS1', user_id: ALEX, listing_id: 'A1', tickets: 1, named: 1, banked_all: '12000.50', banked_on: '2026-11-20' }]
  };
  S.rpc = async fn => (fn === 'sync_status' ? status : null);
  S.rest = async (method, url) => structuredClone(rows[url.split('?')[0]] || []);
  await R.pull();
  const m = local.mirror;
  eq(m.ticketLinks, [{ listingId: 'sh:99', ticketId: 's1' }], 'my link to Alex\'s ticket stays (a link to no ticket goes)');
  eq(Object.keys(m.sharedTickets), ['s1'], 'a shared ticket with no lot goes');
  eq([m.sharedTickets.s1.shareId, m.sharedTickets.s1.userId], ['g9', ALEX]);
  eq(m.shares.g9.members, [{ user: ALEX, qty: 1 }, { user: ME, qty: 1 }]);
  eq([m.sharedSales.AS1.named, m.sharedSales.AS1.bankedAll, m.sharedSales.AS1.bankedOn], [1, 12000.5, '2026-11-20']);
  eq([Object.keys(m.tickets), Object.keys(m.purchases), Object.keys(m.sales)], [[], [], []], 'never mixed into your own rows');
  eq(Object.keys(m.sharedListings), ['A1']);
  assert.equal(m.fingerprints.sharedSales, 'a|12000.50|1');
});
