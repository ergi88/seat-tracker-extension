/* The stand-in StubHub My listings / My sales pages for the browser tests
 * stubhub-listings.mjs and stubhub-sales.mjs (docs/plans/stubhub.md phase 4).
 *
 * Built from what the owner's signed-in pages showed on 2026-12-06:
 * www.stubhub.ie/my/listings and /my/sales, the session_userGUID cookie (who
 * you are), and the three addresses those pages ask with your login:
 *   /bfx-mya/api/bfm/seller/events/summary/v1/<seller>?…page=…   your events
 *   /bfx-mya/api/bfm/seller/listings/v2/<seller>?eventId=…&page=… an event's listings
 *   /bfx-mya/api/bfm/seller/sales/<seller>?…start=…&rows=20       your sales
 * Numbers made up; each sale carries a buyer that must never leave the page.
 * content/sites/stubhub-page.js runs at the start of the page (its world),
 * the sidebar scripts (bg/stubhub.js MINE_JS) once it has loaded, with a
 * stand-in for the service worker.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const sleep = ms => new Promise(r => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const bases = [path.join(os.homedir(), 'Library/Caches/ms-playwright'), path.join(process.env.LOCALAPPDATA || '', 'ms-playwright')];
  for (const base of bases) {
    const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) : [];
    for (const d of dirs) {
      for (const p of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-linux/chrome', 'chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
        const f = path.join(base, d, p);
        if (fs.existsSync(f)) return f;
      }
    }
  }
  throw new Error('Chrome for Testing not found — set CHROME=/path/to/chrome');
}

export const SELLER = 'ABCDEF0123456789ABCDEF0123456789';
const EVENTS = [
  { eventId: 107500001, eventName: 'Backstreet Boys Las Vegas Tickets', venueDescription: 'Sphere', eventDate: '2026-12-26T20:00:00', soldTickets: 0, totalQuantityTickets: 52 },
  { eventId: 107500002, eventName: 'Albania vs Serbia Tickets', venueDescription: 'Air Albania Stadium', eventDate: '2027-03-25T20:45:00', soldTickets: 1, totalQuantityTickets: 4 }
];
/* 25 listings on the first event (two pages), 1 on the second */
const listingOf = (n, i, status = 'ACTIVE') => ({
  listingId: n, section: `Section ${101 + (i % 5)}`, row: String(10 + i), seats: [], isGa: false, quantity: 2, quantityRemain: 2,
  pricePerTicket: { amount: 200 + i, currency: 'USD' }, payoutPerTicket: { amount: 180 + i, currency: 'USD' }, status,
  venueConfig: { section: { id: 3322000 + i, name: `Section ${101 + (i % 5)}` }, zone: { id: 660215, name: 'Level 100' } }, endDate: '2026-12-26T08:00:00'
});
export const LISTINGS = {
  107500001: Array.from({ length: 25 }, (_, i) => listingOf(3300000001 + i, i, i === 24 ? 'INACTIVE' : 'ACTIVE')),
  107500002: [listingOf(3300000101, 3)]
};
/* 45 sales, newest first */
export const SALES = Array.from({ length: 45 }, (_, i) => ({
  saleId: String(288700001 + i), eventId: String(i % 2 ? 107500002 : 107500001), listingId: String(3300000001 + (i % 20)), quantity: 2,
  section: `Section ${101 + (i % 5)}`, row: String(10 + (i % 20)), seats: i % 3 ? `${i * 2 + 1},${i * 2 + 2}` : 'General Admission',
  saleDate: new Date(Date.UTC(2026, 10, 30, 12) - i * 3600e3).toISOString().slice(0, 19), status: i % 4 ? 'DELIVERED' : 'PAID',
  pricePerTicket: { amount: 90, currency: 'EUR' }, payoutPerTicket: { amount: 80, currency: 'EUR' }, totalPayout: { amount: 160, currency: 'EUR' },
  eventDescription: EVENTS[i % 2].eventName.replace(/ Tickets$/, ''), eventDate: EVENTS[i % 2].eventDate, venueDescription: EVENTS[i % 2].venueDescription,
  buyerEmail: `buyer${i}@never.example`, buyerFirstName: 'Nevername', buyerLastName: 'Keptout', buyerPhone: '+44 7000 000000',
  deliveryAddress: { line1: '1 Private Road' }, attendees: [{ name: 'Nevername Keptout' }]
}));

/* what the stand-in seller addresses answer: -> { status, body } */
export const api = { status: 200, asks: [] };
function answer(u, method) {
  api.asks.push({ at: Date.now(), method, path: u.pathname + u.search });
  if (api.status !== 200) return { status: api.status, body: JSON.stringify({ message: 'Unauthorized' }) };
  const m = u.pathname.match(/^\/bfx-mya\/api\/bfm\/seller\/(events\/summary\/v1|listings\/v2|sales)\/([0-9A-F]{32})$/);
  if (!m || m[2] !== SELLER) return { status: 404, body: '{}' };
  const q = u.searchParams;
  if (m[1] === 'events/summary/v1') {
    const page = Number(q.get('page')) || 0;
    return { status: 200, body: JSON.stringify({ content: page ? [] : EVENTS, last: true, totalElements: EVENTS.length }) };
  }
  if (m[1] === 'listings/v2') {
    const all = LISTINGS[q.get('eventId')] || [], page = Number(q.get('page')) || 0, per = Number(q.get('perPage')) || 20;
    return { status: 200, body: JSON.stringify({ content: all.slice(page * per, page * per + per), last: (page + 1) * per >= all.length, totalElements: all.length }) };
  }
  const start = Number(q.get('start')) || 0, rows = Number(q.get('rows')) || 20;
  return { status: 200, body: JSON.stringify({ sales: { numFound: SALES.length, sale: SALES.slice(start, start + rows) } }) };
}

/* the page; ?signedout=1: no session_userGUID cookie */
const PAGE = (pathname, q) => {
  const out = new URLSearchParams(q).get('signedout') === '1';
  const title = /\/my\/sales/.test(pathname) ? 'My Sales' : /\/my\/listings/.test(pathname) ? 'My Listings' : 'StubHub';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title} | StubHub</title><style>body{margin:0;font-family:Arial}</style></head>
<body><header><a href="/">StubHub</a><a href="/my/listings">My Listings</a><a href="/my/sales">My Sales</a><a href="#">${out ? 'Sign In' : 'Sign Out'}</a></header>
<script>document.cookie = ${JSON.stringify(out ? 'session_userGUID=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT' : `session_userGUID=${SELLER.toLowerCase()}; path=/`)};</script>
<main><h1>${title}</h1><p>StubHub's own list is drawn here by StubHub.</p></main></body></html>`;
};

/* the service worker: keeps what the sidebar saves, in sessionStorage */
const STUB = `(() => {
  window.__log = [];
  const S = k => JSON.parse(sessionStorage.getItem(k) || 'null');
  if (!S('__listings')) sessionStorage.setItem('__listings', JSON.stringify({
    /* typed in the app with Sold on StubHub's number: a read takes it over */
    'sh:3300000001': { id: 'sh:3300000001', market: 'stubhub', title: 'Backstreet Boys Las Vegas', section: '101', row: '10', status: 'Active', price: 210, currency: 'USD', tickets: 2, seenBy: 'app', seenAt: Date.now() - 86400e3 },
    /* typed, and StubHub's list does not have it */
    'sh:3300000999': { id: 'sh:3300000999', market: 'stubhub', title: 'Backstreet Boys Las Vegas', section: 'Floor', row: '', status: 'Active', price: 300, currency: 'USD', tickets: 2, seenBy: 'app', seenAt: Date.now() - 86400e3 },
    /* viagogo's: never on this page */
    '14000000001': { id: '14000000001', market: 'viagogo', title: 'Backstreet Boys Las Vegas', section: '101', status: 'Active', price: 80, currency: 'USD', tickets: 2, seenBy: 'Office PC', seenAt: Date.now() }
  }));
  if (!S('__sales')) sessionStorage.setItem('__sales', JSON.stringify({
    'sh:288700001': { id: 'sh:288700001', market: 'stubhub', title: 'Backstreet Boys Las Vegas', section: '101', row: '10', tickets: 2, amount: 150, currency: 'EUR', status: '', soldOn: '2026-11-30', seenBy: 'app' }
  }));
  const keep = (k, v) => sessionStorage.setItem(k, JSON.stringify(v));
  const store = {};
  const area = {
    get: async k => { const out = {}; for (const key of (k ? [].concat(k) : Object.keys(store))) if (key in store) out[key] = JSON.parse(JSON.stringify(store[key])); return out; },
    set: async o => { Object.assign(store, JSON.parse(JSON.stringify(o))); },
    remove: async () => {}
  };
  window.__state = () => ({
    auth: { signedIn: true, email: 'you@example.com', userId: 'me' }, settings: SK.settings.normalize({}),
    sites: SK.siteList().map(x => ({ id: x.id, label: x.label, can: x.can, pages: x.pages, badges: x.badges, pushSelectors: x.pushSelectors })),
    events: [], requests: [], scans: {}, catalog: [], devices: [], compares: [], team: [{ userId: 'me', name: 'Sam Rivers', me: true }], teamPrices: [],
    listings: Object.values(S('__listings')), sales: Object.values(S('__sales')),
    stubhub: { on: true, blockedUntil: 0 }, fx: { day: '2026-12-06', rates: { USD: 83, EUR: 97 }, fetched: {}, manual: [] }, snoozeUntil: 0, meta: {}
  });
  window.chrome = {
    runtime: {
      id: 'seat-tracker-test', lastError: null, getURL: p => 'https://ext.local/' + p, onMessage: { addListener() {} },
      sendMessage(msg, cb) {
        if (msg.type !== 'state') window.__log.push(JSON.parse(JSON.stringify(msg)));
        setTimeout(() => {
          if (msg.type === 'state') return cb({ ok: true, data: window.__state() });
          if (msg.type === 'sweepListings' || msg.type === 'saveListings') {
            const all = S('__listings');
            const ids = new Set();
            for (const it of msg.items) {
              const id = 'sh:' + it.id;
              ids.add(id);
              all[id] = Object.assign({}, all[id] || {}, it, { id, market: 'stubhub', seenBy: 'Office PC', seenAt: Date.now() });
            }
            keep('__listings', all);
            const unseen = msg.type === 'sweepListings'
              ? Object.values(all).filter(l => l.market === 'stubhub' && !ids.has(l.id)).map(l => ({ id: l.id, section: l.section, typed: l.seenBy === 'app' })) : [];
            return cb({ ok: true, data: { saved: msg.items.length, unseen, changes: [], market: 'stubhub' } });
          }
          if (msg.type === 'saveSales') {
            const all = S('__sales');
            let saved = 0;
            for (const it of msg.items) {
              const id = 'sh:' + it.id;
              const was = all[id];
              if (was && was.seenBy !== 'app' && was.status === it.status) continue;
              all[id] = Object.assign({}, was || {}, it, { id, listingId: it.listingId ? 'sh:' + it.listingId : null, market: 'stubhub', seenBy: 'Office PC', seenAt: Date.now() });
              saved++;
            }
            keep('__sales', all);
            return cb({ ok: true, data: { read: msg.items.length, saved } });
          }
          cb({ ok: true, data: null });
        }, 10);
      }
    },
    storage: { local: area, session: area, onChanged: { addListener() {} } }
  };
})();`;

/* bg/stubhub.js MINE_JS, in its order */
const MINE_JS = ['core/util.js', 'core/events.js', 'core/features.js', 'core/rules.js', 'core/registry.js', 'core/settings.js',
  'core/profit.js', 'core/help.js', 'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js', 'core/names.js',
  'core/viagogo.js', 'core/stubhub.js', 'core/market.js', 'core/sales.js', 'core/stages.js', 'core/lastsales.js', 'core/team.js',
  'ui/components.js', 'content/shell.js', 'content/sites/stubhub.js'];
/* every answer the page script gives the sidebar, kept to look for the buyer */
const WATCH = `window.__got = []; window.addEventListener('message', e => { if (e.data && e.data.kind === 'got') window.__got.push(JSON.stringify(e.data)); });`;
const INJECT = fs.readFileSync(path.join(EXT, 'content/sites/stubhub-page.js'), 'utf8') + '\n;\n' + WATCH + '\n;\n' + STUB +
  '\nwindow.addEventListener("load", function () {\n' + MINE_JS.map(f => fs.readFileSync(path.join(EXT, f), 'utf8')).join('\n;\n') + '\n});';

export let failures = 0;
export function expect(cond, label, extra) {
  console.log(cond ? '  ✓' : '  ✗', label, cond || extra === undefined ? '' : JSON.stringify(extra).slice(0, 700));
  if (!cond) failures++;
}
export async function until(fn, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* loading */ }
    await sleep(150);
  }
  return null;
}

export async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-shmy-'));
  const proc = spawn(findChrome(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', '--lang=en-US'], { stdio: ['ignore', 'ignore', 'pipe'] });
  proc.stderr.resume();
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]) || 0; } catch (e) { await sleep(250); } }
  let version = null;
  for (let i = 0; i < 40 && port && !version; i++) { try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (e) { await sleep(250); } }
  if (!version) throw new Error('Chrome did not start');
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map(), handlers = [];
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result); }
    else if (msg.method) handlers.forEach(h => h(msg));
  };
  const cmd = (method, params, sessionId) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); });
  return { cmd, on: h => handlers.push(h), close() { try { ws.close(); } catch (e) { /* gone */ } proc.kill(); } };
}

export async function openTab(b) {
  const { targetId } = await b.cmd('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.cmd('Target.attachToTarget', { targetId, flatten: true });
  const tab = { errors: [] };
  b.on(msg => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') { const d = msg.params.exceptionDetails; tab.errors.push((d.exception && d.exception.description) || d.text); }
    else if (msg.method === 'Fetch.requestPaused') {
      const { requestId, request } = msg.params;
      const u = new URL(request.url);
      let body = null, type = 'text/plain', status = 200;
      if (u.host === 'www.stubhub.ie' && u.pathname.startsWith('/bfx-mya/')) { const a = answer(u, request.method); body = a.body; status = a.status; type = 'application/json'; }
      else if (u.host === 'www.stubhub.ie') { body = PAGE(u.pathname, u.search); type = 'text/html; charset=utf-8'; }
      (body === null ? b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }, sessionId)
        : b.cmd('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: type }], body: Buffer.from(body).toString('base64') }, sessionId)).catch(() => {});
    }
  });
  await b.cmd('Page.enable', {}, sessionId);
  await b.cmd('Runtime.enable', {}, sessionId);
  await b.cmd('Page.addScriptToEvaluateOnNewDocument', { source: INJECT }, sessionId);
  await b.cmd('Fetch.enable', { patterns: [{ urlPattern: 'https://www.stubhub.ie/*' }, { urlPattern: 'https://ext.local/*' }] }, sessionId);
  tab.eval = async expression => {
    const r = await b.cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };
  tab.go = async target => {
    await b.cmd('Page.navigate', { url: target }, sessionId);
    await until(() => tab.eval(`document.readyState === 'complete'`), 10000);
  };
  return tab;
}

/* the sidebar (content/shell.js, site stubhub) */
export const R = `(() => { const h = document.getElementById('sk-host-stubhub'); return h && h.shadowRoot; })()`;
export const text = (t, sel) => t.eval(`(() => { const r = ${R}; const n = r && r.querySelector(${JSON.stringify(sel)}); return n ? n.innerText : null; })()`);
export const all = t => t.eval(`(() => { const r = ${R}; return r ? r.textContent : ''; })()`);
export const click = (t, re) => t.eval(`(() => { const b = [...${R}.querySelectorAll('button')].find(x => ${re}.test(x.textContent)); if (!b || b.disabled) return false; b.click(); return true; })()`);
export const rows = t => t.eval(`[...${R}.querySelectorAll('li.sh-row')].map(li => [li.dataset.id, li.innerText.replace(/\\s+/g, ' ')])`);
export const logOf = (t, type) => t.eval(`window.__log.filter(m => m.type === ${JSON.stringify(type)})`);
/* ask the page script for something, as the sidebar does: -> its answer */
export const relay = (t, p) => t.eval(`new Promise(res => {
  const id = 'test-' + Math.random();
  const on = e => { if (e.data && e.data.kind === 'got' && e.data.id === id) { window.removeEventListener('message', on); res(e.data); } };
  window.addEventListener('message', on);
  window.postMessage({ source: 'seat-tracker-sh', kind: 'get', id, path: ${JSON.stringify(p)} }, location.origin);
  setTimeout(() => res({ timeout: true }), 8000);
})`);
/* the gaps between asks, in ms */
export const gaps = list => list.slice(1).map((a, i) => a.at - list[i].at);
