/* Browser test: the event drawer on StubHub (docs/plans/stubhub.md phase 2).
 *
 * A stand-in stubhub.ie event page built from what the owner's signed-in page
 * showed on 2026-12-06: window.__INITIAL_STATE__ with the first 20 listings
 * and the section list, the fees switch (#price-with-fees, ?priceWithFees=
 * false), "Sign Out" in the header, rows li.RoyalTicketListPanel (yours with
 * the red "My Listing"), and a list (div.RoyalTicketList__container) that
 * loads 20 more from /bfx/api/search/inventory/v2/listings when scrolled to
 * its end. content/sites/stubhub-page.js runs at the start of the page, in
 * its world, as bg/stubhub.js registers it; the drawer on load, with a
 * stand-in for the service worker.
 *
 *   node tests/browser/stubhub-event.mjs
 *   CHROME=/path/to/chrome node tests/browser/stubhub-event.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(HERE, '../..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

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

const EV = '107524102';
const PATH = `/backstreet-boys-las-vegas-tickets-12-26-2026/event/${EV}/`;
const url = q => `https://www.stubhub.ie${PATH}${q ? '?' + q : ''}`;

/* 45 listings in three sections; the 7th is yours (Section 107, row 31) */
const SECS = [[3322292, 'Section 107', 660216, 'Level 100'], [3463557, 'Section 409', 660217, 'Level 400'], [3503621, 'Floor General Admission', 719500, 'Floor General Admission']];
const LISTINGS = Array.from({ length: 45 }, (_, i) => {
  const [sectionId, sectionName, zoneId, zoneName] = SECS[i % 3];
  return {
    price: { amount: 200 + i * 5, currency: 'USD' }, sectionId, sectionName, zoneId, zoneName, splitVector: i % 4 ? [1, 2] : [2],
    sellerOwnInd: i === 6 ? 1 : 0, listingType: 'c2cListing', sellerType: 'TRADER', faceValue: { amount: 130, currency: 'USD' },
    seats: [{ isGA: 0, listingId: 3342320000 + i, row: String(10 + (i % 20)), seatNumber: 'To Be Defined' }]
  };
});

/* the stand-in page; ?bot=1 is StubHub's robot check instead */
const PAGE = q => {
  const p = new URLSearchParams(q);
  if (p.get('bot') === '1') return `<!doctype html><html><head><title>Pardon Our Interruption</title></head><body><h1>Pardon Our Interruption</h1><p>As you were browsing something about your browser made us think you were a bot.</p><div id="px-captcha"></div></body></html>`;
  const noFees = p.get('priceWithFees') === 'false';
  const out = p.get('signedout') === '1';
  /* ?inner=1: the list itself scrolls inside its box (StubHub gives both the same class) */
  const inner = p.get('inner') === '1';
  const state = {
    event: { id: Number(EV), name: 'Backstreet Boys Las Vegas Tickets', eventDateLocal: '2026-12-26T20:00:00-08:00', currencyCode: 'USD', venue: { id: 102777035, name: 'Sphere', city: 'Las Vegas' } },
    listings: { eventId: Number(EV), offset: 0, totalListings: LISTINGS.length, hasMore: true, currency: 'USD', data: LISTINGS.slice(0, 20),
      sectionStats: SECS.map(([sectionId, sectionName, zoneId, zoneName]) => ({ sectionId, sectionName, zoneId, zoneName, totalListings: 15 })) },
    query: { data: noFees ? { priceWithFees: false } : {}, defaults: { multiSectionSelect: true, priceWithFees: true } }
  };
  return `<!doctype html><html><head><meta charset="utf-8"><title>Backstreet Boys Las Vegas Tickets | Sphere - 12/26/2026 | StubHub</title>
<style>body{margin:0;font-family:Arial}${inner ? 'ul.RoyalTicketList__container{height:300px;overflow-y:auto;margin:0}' : 'div.RoyalTicketList__container{height:320px;overflow-y:auto}'}li{height:60px;border-bottom:1px solid #ddd}</style></head>
<body><header><a href="/">StubHub</a><a href="/my/listings">My Listings</a><a href="#">${out ? 'Sign In' : 'Sign Out'}</a></header>
<script>window.__INITIAL_STATE__ = ${JSON.stringify(state)};</script>
<label class="LabeledOption__label">Show prices with estimated fees<input id="price-with-fees" class="TogglePill__checkbox" type="checkbox" ${noFees ? '' : 'checked'}></label>
<div class="RoyalTicketList__container"><ul class="RoyalTicketList__container"></ul><div class="RoyalInfiniteScroll__Loader">Loading…</div></div>
<script>
(function () {
  const S = window.__INITIAL_STATE__;
  const ul = document.querySelector('ul.RoyalTicketList__container');
  const box = document.querySelector(${inner ? "'ul.RoyalTicketList__container'" : "'div.RoyalTicketList__container'"});
  const fees = !document.getElementById('price-with-fees').checked ? 1 : 1.3;
  const draw = list => { for (const d of list) ul.insertAdjacentHTML('beforeend', '<li class="RoyalTicketListPanel"><div class="SectionRowSeat__sectionTitle">' + d.sectionName + '</div><div class="SectionRowSeat__row">Row ' + d.seats[0].row + '</div>' + (d.sellerOwnInd ? '<span class="RoyalTicketListPanel__mylistingstring">My Listing</span>' : '') + '<div class="AdvisoryPriceDisplay__content">€' + Math.round(d.price.amount * 0.92 * fees) + '</div></li>'); };
  draw(S.listings.data);
  let loaded = S.listings.data.length, busy = false;
  window.__fetches = 0;
  box.addEventListener('scroll', () => {
    if (busy || loaded >= S.listings.totalListings || box.scrollTop + box.clientHeight < box.scrollHeight - 5) return;
    busy = true;
    window.__fetches++;
    fetch('/bfx/api/search/inventory/v2/listings?eventId=${EV}&start=' + loaded + '&rows=20&priceType=nonBundledPrice')
      .then(r => r.json()).then(j => { setTimeout(() => { draw(j.listing); loaded += j.listing.length; busy = false; }, 150); });
  });
})();
</script></body></html>`;
};
const API = u => {
  const start = Number(u.searchParams.get('start')) || 0, rows = Number(u.searchParams.get('rows')) || 20;
  return JSON.stringify({ eventId: Number(EV), start, rows, totalListings: LISTINGS.length, currency: 'USD', listing: LISTINGS.slice(start, start + rows) });
};

/* the service worker's answers */
const STUB = `(() => {
  const kept = { ui: {} };
  const copy = v => JSON.parse(JSON.stringify(v));
  const area = {
    get: async k => { if (!k) return copy(kept); const out = {}; for (const key of [].concat(k)) if (key in kept) out[key] = copy(kept[key]); return out; },
    set: async obj => { Object.assign(kept, copy(obj)); },
    remove: async k => { for (const key of [].concat(k)) delete kept[key]; }
  };
  const log = (k, v) => { const all = JSON.parse(localStorage.getItem('__log') || '{}'); (all[k] = all[k] || []).push(v); localStorage.setItem('__log', JSON.stringify(all)); };
  /* the service worker's listScanStep to the drawer (bg/listscan.js pace) */
  window.__step = m => { let out = null; if (window.__onMsg) window.__onMsg(m, {}, r => { out = r; }); return out; };
  window.chrome = {
    runtime: {
      id: 'seat-tracker-test', lastError: null, getURL: p => 'https://ext.local/' + p, onMessage: { addListener(f) { window.__onMsg = f; } },
      sendMessage(msg, cb) {
        const reply = data => setTimeout(() => cb({ ok: true, data }), 10);
        /* a scheduled scan's job for this tab (__job), as bg/listscan.js answers it */
        if (msg.type === 'listScanJob' || msg.type === 'listScanDone') {
          const job = JSON.parse(localStorage.getItem('__job') || 'null');
          if (msg.type === 'listScanDone') { localStorage.removeItem('__job'); localStorage.setItem('__jobDone', JSON.stringify(msg)); return reply({ result: msg.ok ? 'stored' : 'failed' }); }
          if (!job || (msg.jobId && msg.jobId !== job.jobId)) return reply(null);
          if (msg.ready) { localStorage.setItem('__jobReady', String(Date.now())); return reply({ ok: true }); }
          return reply(job);
        }
        if (/^(saveVgScan|vgScans|deleteVgScan|vgScanRows|vgScanGate|vgScanHold|shBlocked|updateEventInfo|createEvent)$/.test(msg.type)) {
          log(msg.type, JSON.parse(JSON.stringify(Object.assign({}, msg, msg.scan ? { scan: { market: msg.scan.market, eventId: msg.scan.eventId, signedIn: msg.scan.signedIn, currency: msg.scan.currency, complete: msg.scan.complete, rows: msg.scan.rows.length, kind: msg.scan.summary && msg.scan.summary.kind, mine: msg.scan.rows.filter(r => r.mine).map(r => r.id) } } : {}))));
          if (msg.type === 'vgScanGate') return reply(localStorage.getItem('__gate') === 'recent' ? { go: false, why: 'recent', at: Date.now() - 600000, by: 'Ana', list: [] } : { go: true, list: [] });
          if (msg.type === 'saveVgScan') return reply({ answer: { stored: true, id: 'db1' }, list: [Object.assign({}, msg.scan, { rows: null, dbId: 'db1', by: 'Office PC' })] });
          if (msg.type === 'shBlocked') return reply({ blockedUntil: Date.now() + 6 * 3600e3 });
          if (msg.type === 'updateEventInfo' || msg.type === 'createEvent') return reply({ event: { key: msg.key || 'ev:new', num: 7, title: 'Backstreet Boys' }, warnings: [], moved: null });
          /* ?__vgOther: the event's viagogo page has one stored scan (docs/plans/stubhub.md phase 3) */
          const vgOther = !!localStorage.getItem('__vgOther');
          const VG_SCAN = { dbId: '901', id: '901', at: Date.now() - 2 * 3600e3, by: 'Ana', market: 'viagogo', eventId: '161600111', complete: true, signedIn: true, currency: 'USD' };
          if (msg.type === 'vgScans' && msg.market === 'viagogo' && vgOther) return reply([Object.assign({}, VG_SCAN, { rows: null })]);
          if (msg.type === 'vgScanRows' && vgOther) return reply([Object.assign({}, VG_SCAN, { rows: [
            { id: 'v1', k: '1', label: '107', row: '10', price: 201, currency: 'USD', qtyMin: 2, qtyMax: 2, mine: false, sold: false, features: [] },
            { id: 'v2', k: '2', label: '107', row: '3', price: 150, currency: 'USD', qtyMin: 1, qtyMax: 4, mine: true, sold: false, features: [] },
            { id: 'v3', k: 'name:PARKING', label: 'Parking', row: '', price: 30, currency: 'USD', qtyMin: 1, qtyMax: 1, mine: false, sold: false, features: [] }
          ] })]);
          return reply(msg.type === 'vgScans' ? [] : null);
        }
        setTimeout(() => {
          if (msg.type !== 'state') return cb({ ok: true, data: null });
          const links = JSON.parse(localStorage.getItem('__links') || '[]');
          cb({ ok: true, data: {
            auth: { signedIn: true, email: 'you@example.com', userId: 'me' },
            settings: SK.settings.normalize({}),
            venues: [], sites: [], requests: [], scans: {}, catalog: [], devices: [], snoozeUntil: 0, meta: {}, team: [], teamPrices: [], listings: [], compares: [], lastSales: [],
            events: [Object.assign({ key: 'ev:7', num: 7, site: null, hasSite: false, title: 'Backstreet Boys', date: '26.12.2026', archived: false, sectors: [], cats: {}, links, kind: 'other', status: 'scheduled', startsOn: '2026-12-26' },
              localStorage.getItem('__vgOther') ? { sectors: [{ id: 1, code: '107', name: '107' }], names: [SK.names.fromRow({ id: 1, market: 'stubhub', label: 'Section 107', codes: ['107'], how: 'picked', event_key: 'ev:7' })] } : {})],
            fxDays: { '2026-12-06': { USD: 83, EUR: 97 } }, fxOverride: {},
            lastSaleScan: { blockedUntil: 0, list: [] },
            stubhub: { on: true, blockedUntil: Number(localStorage.getItem('__shBlocked') || 0) },
            fx: { day: '2026-12-06', rates: { USD: 83 }, fetched: {}, manual: [] }
          } });
        }, 15);
      }
    },
    storage: { local: area, session: area, onChanged: { addListener() {} } }
  };
})();`;

const FILES = ['core/util.js', 'core/events.js', 'core/features.js', 'core/rules.js', 'core/registry.js', 'core/settings.js', 'core/profit.js', 'core/help.js',
  'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js', 'core/names.js', 'core/viagogo.js', 'core/stubhub.js', 'core/layouts.js', 'core/listscan.js', 'core/market.js', 'core/team.js', 'core/face.js', 'core/score.js',
  'core/lastsales.js', 'ui/components.js', 'ui/lastsalewatch.js', 'content/sites/viagogo-event.js'];
/* the page script at the start (world MAIN, document_start), the drawer once loaded (document_idle) */
const INJECT = fs.readFileSync(path.join(EXT, 'content/sites/stubhub-page.js'), 'utf8') + '\n;\n' + STUB +
  '\nwindow.addEventListener("load", function () {\n' + FILES.map(f => fs.readFileSync(path.join(EXT, f), 'utf8')).join('\n;\n') + '\n});';

let failures = 0;
function expect(cond, label, extra) {
  console.log(cond ? '  ✓' : '  ✗', label, cond || extra === undefined ? '' : JSON.stringify(extra).slice(0, 700));
  if (!cond) failures++;
}
async function until(fn, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* loading */ }
    await sleep(150);
  }
  return null;
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-sh-'));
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

async function openTab(b) {
  const { targetId } = await b.cmd('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.cmd('Target.attachToTarget', { targetId, flatten: true });
  const tab = { errors: [] };
  b.on(msg => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') { const d = msg.params.exceptionDetails; tab.errors.push((d.exception && d.exception.description) || d.text); }
    else if (msg.method === 'Fetch.requestPaused') {
      const { requestId, request } = msg.params;
      const u = new URL(request.url);
      let body = null, type = 'text/plain';
      if (u.host === 'www.stubhub.ie' && u.pathname.startsWith('/bfx/api/search/inventory/v2/listings')) { body = API(u); type = 'application/json'; }
      else if (u.host === 'www.stubhub.ie') { body = PAGE(u.search); type = 'text/html; charset=utf-8'; }
      else {
        const f = path.join(EXT, decodeURIComponent(u.pathname));
        if (f.startsWith(EXT) && fs.existsSync(f) && fs.statSync(f).isFile()) { body = fs.readFileSync(f); type = f.endsWith('.css') ? 'text/css' : f.endsWith('.png') ? 'image/png' : 'text/plain'; }
      }
      (body === null ? b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }, sessionId)
        : b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body: Buffer.from(body).toString('base64') }, sessionId)).catch(() => {});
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
    await until(() => tab.eval(`document.readyState === 'complete' && !!document.getElementById('sk-vg-drawer')`), 10000);
  };
  return tab;
}

const D = `(() => { const h = document.getElementById('sk-vg-drawer'); return h && h.shadowRoot; })()`;
const sub = t => t.eval(`(${D} || { querySelector: () => null }).querySelector('.dr-sub')?.textContent || ''`);
const title = t => t.eval(`(${D} || { querySelector: () => null }).querySelector('.dr-title')?.textContent || ''`);
const noticeText = t => t.eval(`(${D} || { querySelector: () => null }).querySelector('.dr-notice')?.textContent || ''`);
const buttons = t => t.eval(`[...${D}.querySelectorAll('.dr-bar button')].map(b => b.textContent)`);
const clickButton = (t, re) => t.eval(`(() => { const b = [...${D}.querySelectorAll('button')].find(x => ${re}.test(x.textContent)); if (!b || b.disabled) return false; b.click(); return true; })()`);
const openDrawer = async t => {
  await until(() => t.eval(`!!${D}`), 8000);
  await t.eval(`(() => { const b = [...${D}.querySelectorAll('button')].find(x => x.textContent === '▴'); if (b) b.click(); return true; })()`);
  return until(() => t.eval(`!!${D}.querySelector('.dr-body')`), 5000);
};
const stored = t => t.eval(`JSON.parse(sessionStorage.getItem('seat-tracker:vg-event:${EV}') || 'null')`);
const logOf = (t, k) => t.eval(`(JSON.parse(localStorage.getItem('__log') || '{}')[${JSON.stringify(k)}] || [])`);

(async () => {
  const b = await launch();
  try {
    const t = await openTab(b);

    console.log('\n== the drawer on a StubHub event page, fees on');
    await t.go(url(''));
    await t.eval(`localStorage.clear(); true`);
    await t.go(url(''));
    expect(/^StubHub · Backstreet Boys Las Vegas/.test(await title(t)), 'the drawer opens on a stubhub.ie event page, named from the page\'s state', await title(t));
    const bar0 = await buttons(t);
    expect(bar0.includes('Prices without fees') && bar0.includes('Sell'), 'with the fees switch on, the bar offers the page without fees; and StubHub\'s Sell', bar0);
    const sellAt = await t.eval(`(() => { const o = []; const real = window.open; window.open = u => { o.push(u); return null; }; [...${D}.querySelectorAll('.dr-bar button')].find(b => b.textContent === 'Sell').click(); window.open = real; return o[0]; })()`);
    expect(sellAt === `https://www.stubhub.ie/sell/sellTicket?eventIds=${EV}`, 'Sell opens StubHub\'s sell page for the event', sellAt);
    await openDrawer(t);
    expect(/Scan opens the page without them first/.test(await sub(t)), 'nothing scanned: it says Scan opens the page without the fees first', await sub(t));
    const tabs0 = await t.eval(`[...${D}.querySelectorAll('.dr-tabs button')].map(b => b.textContent)`);
    expect(!tabs0.some(x => /Last sales/.test(x)), 'no Last sales tab on StubHub', tabs0);
    expect(/No event has this StubHub event yet/.test(await t.eval(`${D}.querySelector('.dr-link')?.textContent || ''`)), 'the bar says no event has this StubHub event yet');

    /* another filter on as well: the page is scanned as it is, fees and all, and not stored (D20) */
    await t.go(url('quantity=2'));
    await openDrawer(t);
    expect(/filters are on, and a scan with them is not stored/.test(await sub(t)), 'a quantity in the address: the bar says a scan of it is not stored', await sub(t));
    await clickButton(t, /^Scan$/);
    expect(!!(await until(async () => /Scanned: 45 listings in 3 sections/.test(await noticeText(t)), 30000)), 'Scan scrolls StubHub\'s list to the end: 45 listings in 3 sections', await noticeText(t));
    let st = await stored(t);
    expect(st && st.scan.filtered === true && st.market === 'stubhub' && (await t.eval('location.search')) === '?quantity=2', 'scanned where it is, with the fees on: marked filtered (not the store\'s prices)', st && st.scan);
    expect(await noticeText(t) === 'Scanned: 45 listings in 3 sections. Not stored: StubHub\'s filters or its fees were on. Clear them (Prices without fees) and scan again.'
      && !(await logOf(t, 'saveVgScan')).length && !(await logOf(t, 'vgScanGate')).length,
      'not stored, and the note says why; the event was not claimed for a scan that could not be stored', await noticeText(t));

    console.log('\n== without fees: read, sorted and stored');
    await t.go(url(''));
    await clickButton(t, /^Prices without fees$/);
    await until(() => t.eval(`location.search.includes('priceWithFees=false')`), 8000);
    await until(() => t.eval(`document.readyState === 'complete' && !!document.getElementById('sk-vg-drawer')`), 10000);
    expect(await t.eval(`location.search`) === '?priceWithFees=false', 'Prices without fees opens the page again without them', await t.eval('location.search'));
    expect(!(await buttons(t)).includes('Prices without fees'), 'and the bar stops asking');
    await t.go(url(''));
    await openDrawer(t);
    await clickButton(t, /^Scan$/);
    expect(!!(await until(() => t.eval(`location.search === '?priceWithFees=false'`), 10000)), 'Scan with the fees on opens the page without them (the clean address, D29)…', await t.eval('location.search'));
    expect(!!(await until(async () => /^Scanned: 45 listings in 3 sections\. Stored for the team\.$/.test(await noticeText(t)), 40000)), '…and scans there by itself: 45 listings, stored for the team (every complete scan is)', await noticeText(t));
    const saved = await until(async () => (await logOf(t, 'saveVgScan'))[0], 8000);
    expect(saved && !saved.auto && saved.scan.market === 'stubhub' && saved.scan.eventId === EV && saved.scan.kind === 'sh|USD' && saved.scan.rows === 45 && saved.scan.mine.join() === '3342320006',
      'stored as a StubHub scan: its market, its kind, its rows and yours', saved);
    expect(saved && Array.isArray(saved.mapNames) && saved.mapNames.length === 3 && saved.mapNames.some(n => n.label === 'Section 107' && n.sprite === '3322292'), 'with StubHub\'s section list for the names', saved && saved.mapNames);
    expect((await logOf(t, 'vgScans')).every(x => x.market === 'stubhub'), 'the stored scans asked are StubHub\'s');
    const shGates = await logOf(t, 'vgScanGate');
    expect(shGates.length === 1 && shGates[0].market === 'stubhub' && shGates[0].vgEventId === EV, 'StubHub\'s event was held for the team while it scanned', shGates);
    st = await stored(t);
    expect(st && st.scan.complete && !st.scan.filtered && st.scan.signedIn === true, 'complete, nothing filtered, signed in to StubHub', st && st.scan);
    expect(st && JSON.stringify(Object.keys(st.sections).sort()) === JSON.stringify(SECS.map(s => String(s[0])).sort()), 'sections by StubHub\'s section id', st && Object.keys(st.sections));
    expect(st && st.sections['3322292'].label === 'Section 107' && st.sections['3322292'].rows.length === 15, 'Section 107 has its 15 listings', st && st.sections['3322292']);
    expect(st && Object.keys(st.own).join() === '3342320006', 'your listing is the one StubHub marks as yours', st && Object.keys(st.own));
    const r0 = st && st.sections['3322292'].rows[0];
    expect(r0 && r0.price === 200 && r0.currency === 'USD' && r0.qtyMin === 2 && r0.qtyMax === 2 && r0.row === '10', 'a row: StubHub\'s price without fees in the event\'s currency, quantities, row', r0);
    expect((await t.eval('window.__fetches')) === 2, 'the page itself loaded the two more pages (nothing asked of StubHub by Seat Tracker)', await t.eval('window.__fetches'));
    await t.go(url('priceWithFees=false&inner=1'));
    await openDrawer(t);
    await clickButton(t, /^Scan( again)?$/);
    expect(!!(await until(async () => /Scanned: 45 listings/.test(await noticeText(t)), 30000)), 'also when the list itself scrolls inside its box', await noticeText(t));

    console.log('\n== which event');
    await clickButton(t, /^Create event from this page$/);
    const draft = await until(() => t.eval(`(() => { const f = ${D}.querySelector('.dr-create'); return f ? f.textContent : ''; })()`), 4000);
    expect(!!draft, 'Create event from this page opens the form');
    const links = await t.eval(`[...${D}.querySelectorAll('.dr-create input, .dr-create textarea')].map(i => i.value).filter(v => /stubhub|viagogo/.test(v))`);
    expect(links.length === 1 && links[0].startsWith(`https://www.stubhub.ie${PATH}`), 'filled with this page as its StubHub link', links);
    await t.eval(`localStorage.setItem('__links', JSON.stringify([{ market: 'stubhub', id: '${EV}', url: 'https://www.stubhub.ie${PATH}' }])); true`);
    await t.go(url('priceWithFees=false'));
    await openDrawer(t);
    expect(/\[7\] Backstreet Boys/.test(await title(t)), 'an event whose StubHub links hold the page is the page\'s event', await title(t));

    console.log('\n== a scheduled scan\'s tab: StubHub\'s list scrolled step by step (docs/plans/listing-scans.md T11, T12)');
    await t.eval(`localStorage.removeItem('__log'); true`);
    await t.go(url('priceWithFees=false'));
    await sleep(3000);
    expect(!(await logOf(t, 'vgScanGate')).length && !(await logOf(t, 'saveVgScan')).length, 'with no job for its tab, the drawer scans nothing by itself');
    const job = { jobId: 's1', market: 'stubhub', eventId: EV, eventKey: 'ev:7', title: 'Backstreet Boys', scope: { kind: 'all', codes: null, ids: [] },
      filtered: false, problem: '', layoutId: '', url: url('priceWithFees=false'), reloads: 0 };
    await t.eval(`localStorage.setItem('__job', ${JSON.stringify(JSON.stringify(job))}); localStorage.removeItem('__jobDone'); localStorage.removeItem('__jobReady'); true`);
    await t.go(job.url);
    expect(!!(await until(() => t.eval(`localStorage.getItem('__jobReady')`), 15000)), 'the drawer in the tab takes its job, waits for the list and says it is ready');
    let answer = null, steps = 0;
    for (; steps < 12; steps++) {
      answer = await t.eval(`__step({ type: 'listScanStep', jobId: 's1', act: true, marker: false })`);
      if (!answer || answer.done) break;
      await sleep(800);
    }
    expect(!!answer && answer.done && steps <= 5 && (await t.eval('window.__fetches')) === 2,
      'each step scrolls the list once and tells it so (scroll events): the page loads its two more pages, and the drawer says when the list is whole', { answer, steps, fetches: await t.eval('window.__fetches') });
    const jobDone = await until(() => t.eval(`JSON.parse(localStorage.getItem('__jobDone') || 'null')`), 10000);
    const autoSaved = (await logOf(t, 'saveVgScan'))[0];
    expect(!!jobDone && jobDone.jobId === 's1' && jobDone.ok === true && jobDone.stored === true && jobDone.listings === 45, 'read to the end and stored; listScanDone says so', jobDone);
    expect(autoSaved && autoSaved.auto === true && autoSaved.eventKey === 'ev:7' && autoSaved.scan.market === 'stubhub' && autoSaved.scan.rows === 45 && !(await logOf(t, 'vgScanGate')).length,
      'stored as a scheduled scan of the job\'s event; no gate asked (the worker holds the event)', autoSaved);
    await t.eval(`['__job', '__jobDone', '__jobReady'].forEach(k => localStorage.removeItem(k)); true`);

    console.log('\n== StubHub\'s robot check');
    await t.go(url('bot=1'));
    await sleep(500);
    const blocked = await until(async () => (await logOf(t, 'shBlocked'))[0], 8000);
    expect(!!blocked, 'its robot page pauses this PC\'s scheduled StubHub scans', blocked);

    console.log('\n== one list with the event\'s viagogo page (phase 3)');
    await t.eval(`localStorage.setItem('__vgOther', '1'); localStorage.setItem('__links', JSON.stringify([{ market: 'stubhub', id: '${EV}', url: 'https://www.stubhub.ie${PATH}' }, { market: 'viagogo', id: '161600111', url: 'https://www.viagogo.com/E-161600111' }])); true`);
    await t.go(url('priceWithFees=false'));
    await openDrawer(t);
    await clickButton(t, /^Scan$/);
    await until(async () => /Scanned: 45 listings/.test(await noticeText(t)), 30000);
    const plat = await until(() => t.eval(`[...${D}.querySelectorAll('.dr-plat button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : ''))`).then(x => (x && x.length ? x : null)), 8000);
    expect(plat && plat.join() === 'All*,viagogo,StubHub', 'the event\'s viagogo scan is there: All / viagogo / StubHub, on All', plat);
    const mt = () => t.eval(`(() => { const tb = ${D}.querySelector('.dr-merged-table'); return tb ? { head: [...tb.querySelectorAll('th')].map(x => x.textContent), rows: [...tb.querySelectorAll('tr.sec')].map(tr => [...tr.cells].map(c => c.textContent)) } : null; })()`);
    let M1 = await mt();
    expect(M1 && M1.head.join('|') === 'Section|StubHub|viagogo|Cheapest anywhere|Yours', 'one table: this page\'s platform first, then viagogo, cheapest anywhere, yours', M1 && M1.head);
    const r107 = M1 && M1.rows.find(r => r[0] === '107');
    expect(r107 && r107[2] === '$150.00 · 2' && /vg/.test(r107[3]) && /vg 1st of 2/.test(r107[4]) && /SH 3rd of 15/.test(r107[4]), 'Section 107 mapped through the names list: both platforms on one row, in dollars, ranks per platform', r107);
    expect(M1 && M1.rows.some(r => /^Parking/.test(r[0]) && /not mapped/.test(r[0])), 'viagogo\'s Parking, not mapped, under its own name', M1 && M1.rows.map(r => r[0]));
    const tilesM = await t.eval(`[...${D}.querySelectorAll('.dr-merged .dr-tile')].map(x => x.textContent)`);
    expect(tilesM.includes('1on both, counted once') && tilesM.includes('47listings'), 'the look-alike (row 10, 2 tickets, $200 / $201) counted once: 45 + 3 − 1', tilesM);
    const srcText = await t.eval(`${D}.querySelector('.dr-merge-src').textContent`);
    expect(/SH this scan/.test(srcText) && /vg stored .*2 h.* by Ana/.test(srcText), 'where each side is from, and how old', srcText);
    await t.eval(`[...${D}.querySelectorAll('.dr-merged-table tr.sec')].find(tr => tr.cells[0].textContent === '107').click(); true`);
    const lines = await until(() => t.eval(`[...${D}.querySelectorAll('.dr-merge-row')].map(x => x.textContent)`).then(x => (x && x.length ? x : null)), 3000);
    expect(lines && lines.some(x => /also on viagogo/.test(x)) && lines.some(x => /also on StubHub \(counted there\)/.test(x)), 'its listings: the pair says so on both sides', lines);
    await clickButton(t, /^viagogo$/);
    M1 = await mt();
    expect(M1 && M1.head.join('|') === 'Section|viagogo|Cheapest anywhere|Yours' && M1.rows.length === 2, 'viagogo only: its two sections', M1);
    await clickButton(t, /^StubHub$/);
    expect(!(await mt()) && !!(await t.eval(`!!${D}.querySelector('.dr-table')`)), 'StubHub (this page\'s own): the usual table');
    await clickButton(t, /^All$/);
    await clickButton(t, /^Changes/);
    const chSw = await until(() => t.eval(`[...${D}.querySelectorAll('.dr-plat button')].map(b => b.textContent)`).then(x => (x && x.length ? x : null)), 3000);
    expect(chSw && chSw.join() === 'StubHub,viagogo', 'Changes: per platform, with a switch', chSw);
    await clickButton(t, /^viagogo$/);
    expect(/One viagogo scan stored/.test(await t.eval(`${D}.querySelector('.dr-diff-view').textContent`)), 'viagogo\'s changes: one stored, nothing to compare yet');
    await clickButton(t, /^StubHub$/);
    await t.eval(`localStorage.removeItem('__vgOther'); true`);

    console.log('\n== signed out of StubHub');
    await t.go(url('priceWithFees=false&signedout=1'));
    expect(/Signed out of StubHub/.test(await sub(t)), 'the subtitle says your own listings are not marked', await sub(t));

    expect(!t.errors.length, 'no script errors', t.errors);
  } catch (e) {
    console.error(e);
    failures++;
  } finally {
    b.close();
  }
  console.log(failures ? `\n✗ ${failures} failed` : '\n✓ StubHub drawer checks passed');
  process.exit(failures ? 1 : 0);
})();
