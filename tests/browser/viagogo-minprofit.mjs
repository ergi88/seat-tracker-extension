/* Browser test: the minimum profit's line on viagogo's price screens
 * (docs/plans/min-profit.md, step 5).
 *
 * Stand-in pages built from the spike of 2026-12-18 (§6), no real listing data:
 *   - the sell flow's SeatDetails step (input[name="sectionId"]) and its
 *     PriceDetails step: the event box with a "2x e-ticket" summary button
 *     whose panel ("Section E106") is only put in the page when pressed, the
 *     per-ticket box input[name="ticketPrice"] in [data-testid="input-wrapper"]
 *     with an aria-hidden "US$", the face-value box, and "If all of your
 *     tickets sell, you'll earn US$ …" at 90 %;
 *   - My listings with the real card and a stand-in "Edit your price" dialog
 *     (Price watch's spike: #repricing-map-modal-header, the
 *     …PricePerTicket_non_decimal box opening with the Recommended price).
 * content/sites/viagogo.js runs as in Chrome with a stand-in service worker.
 * Checks the line under, at and over the floor, the section's three sources,
 * the picker, the dialog's listing read from the Adjust price pressed, a page
 * with no price box, and that nothing on viagogo's page is pressed or changed.
 *
 *   node tests/browser/viagogo-minprofit.mjs
 *   CHROME=/path/to/chrome node tests/browser/viagogo-minprofit.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(os.tmpdir(), 'seat-tracker-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) : [];
  for (const d of dirs) {
    for (const p of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-linux/chrome']) {
      const f = path.join(base, d, p);
      if (fs.existsSync(f)) return f;
    }
  }
  throw new Error('Chrome for Testing not found — set CHROME=/path/to/chrome');
}

const CARD = fs.readFileSync(path.join(EXT, 'tests/browser/fixtures/viagogo-listing-card.html'), 'utf8').trim();
const box = html => `<div style="background:#fff;border:1px solid #dde1e6;border-radius:12px;padding:20px 24px">${html}</div>`;

/* SeatDetails: where the section is typed (the combobox; its list is left out) */
const SEAT_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Seat details</title></head>
<body><main style="padding:20px 40px"><h1>Where are your seats?</h1>
<label>Section <input name="sectionId" role="combobox" value=""></label>
<label>Row <input name="rowText" value=""></label>
<label>First seat <input name="firstSeat" value=""></label><label>Last seat <input name="lastSeat" value=""></label>
</main></body></html>`;

/* PriceDetails; ?mode=nobox draws everything but the price box */
const PRICE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Price details</title>
<style>body{margin:0;font-family:Helvetica,Arial,sans-serif}main{padding:20px 40px;max-width:700px}</style></head>
<body><main>
<div class="event"><div><h2>Albania vs Belarus - Nations League</h2><div>Air Albania Stadium, Tirana</div><div>Sat, 26 Sep 2026 • 20:45</div></div>
  <div class="summary"><button type="button" aria-expanded="false" id="sum">2x e-ticket</button></div></div>
<h1>Set your price</h1>
<p>Based on similar listings, we recommend pricing it at US$ 65, which we've prefilled for you.</p>
<div class="price"><label for="tp">Per ticket</label><div data-testid="input-wrapper"><span aria-hidden="true">US$</span><span id="slot"></span></div></div>
<div data-testid="face-value-inline"><label>Face value <input inputmode="decimal" name="faceValue" value="40"></label></div>
<p id="earn"></p>
<script>
(() => {
  const mode = new URLSearchParams(location.search).get('mode') || 'ok';
  const panelSection = new URLSearchParams(location.search).get('panel') || 'E106';
  window.__presses = 0;
  const earn = document.getElementById('earn');
  if (mode !== 'nobox') {
    const i = document.createElement('input');
    i.type = 'text'; i.inputMode = 'decimal'; i.name = 'ticketPrice'; i.id = 'tp'; i.value = '65';
    document.getElementById('slot').replaceWith(i);
    const sync = () => { earn.textContent = "If all of your tickets sell, you'll earn US$ " + (Number(i.value) * 2 * 0.9).toFixed(2); };
    i.addEventListener('input', sync);
    sync();
  }
  const sum = document.getElementById('sum');
  sum.addEventListener('click', () => {
    window.__presses++;
    if (sum.getAttribute('aria-expanded') === 'true') return;
    sum.setAttribute('aria-expanded', 'true');
    const p = document.createElement('div');
    p.className = 'panel';
    p.innerHTML = '<div>Section ' + panelSection + '</div><div>Sell any quantity of my tickets</div>';
    sum.parentElement.append(p);
  });
})();
</script></main></body></html>`;

/* My listings: the real card, its Adjust price opening the dialog with the Recommended $52 */
const LISTINGS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>My listings</title>
<style>body{margin:0;font-family:Helvetica,Arial,sans-serif;background:#f5f6f8}main{padding:20px 40px;display:grid;gap:16px;max-width:900px}
[role=dialog]{position:fixed;inset:60px 25%;background:#fff;border:1px solid #ccc;padding:20px}</style></head>
<body><header style="padding:16px 40px;font-weight:700">My listings</header><main id="list"></main>
<script>
(() => {
  setTimeout(() => {
    document.getElementById('list').innerHTML = ${JSON.stringify(box(CARD))};
    const adjust = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Adjust price');
    adjust.addEventListener('click', () => setTimeout(openDialog, 200));
  }, 400);
  window.__openDialog = () => openDialog();
  function openDialog() {
    if (document.querySelector('[role=dialog]')) return;
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-labelledby', 'repricing-map-modal-header');
    d.innerHTML = '<h2 id="repricing-map-modal-header">Edit your price</h2>'
      + '<div class="tiles"><div><div>$84</div><div>Current price</div></div><div><div>$52</div><div>Recommended price</div></div></div>'
      + '<div class="form"><div><div><label>Price per ticket'
      + '<input type="number" name="editPriceInsightsPricePerTicket_non_decimal" value="52">'
      + '<input type="hidden" name="editPriceInsightsPricePerTicket" value="52"></label></div><p class="earn">You\\'ll get $280.80</p></div></div>'
      + '<div class="footer"><button class="upd">Update price to US$52</button><button class="close">Close</button></div>';
    document.body.append(d);
    window.__updates = 0;
    d.querySelector('.upd').addEventListener('click', () => { window.__updates++; });
    d.querySelector('.close').addEventListener('click', () => d.remove());
  }
})();
</script></body></html>`;

/* the service worker's state: two of your requests in E106 (x1.3 default on
 * #7, 2 tickets; 1,000 L typed on #8, 4 tickets) and your listing
 * 13988951528 at $84 with 3,000 L typed (its floor $146.62) */
const STUB = `(() => {
  window.__log = [];
  window.__changed = [];
  const area = { get: async () => ({}), set: async () => {}, remove: async () => {} };
  window.__state = () => {
    const P = SK.profit;
    const sec = (id, code) => ({ id, code, name: 'TRIBUNA ' + code, meta: {}, hint: '', summary: null, url: null });
    const ev = { key: 'ebileta:2153', num: 1, site: 'ebileta', siteLabel: 'eBileta', siteId: '2153', title: 'Albania vs Belarus',
      date: 'Sat 26 Sep 2026 20:45', archived: false, open: 2, total: 2, teamOpen: 2, teamTotal: 2, otherOwners: [], worst: 'OK',
      cats: {}, currency: '', autoMin: null, autoEvery: 5, lastScanAt: 0, lastScanBy: '', scanner: '', health: null, url: '',
      viagogo: null, sectors: [sec('1601', 'E105'), sec('1602', 'E106')] };
    const rates = { USD: 83.36, EUR: 97.5 };
    const buy = { amount: 8000, currency: 'ALL', source: 'section price' };
    const req = (id, num, qty, typed) => ({ id, num, eventKey: ev.key, sec: '1602', code: 'E106', qty, listing: '', done: false,
      cats: [], client: '', eval: { status: 'OK', options: 12 }, free: 331, buy, teamPrices: [],
      minProfit: P.minState({ request: typed, costL: 8000, left: qty }) });
    const card = { id: '13988951528', title: 'Albania vs Belarus - Nations League', when: 'Sat, 26 Sep • 8:45 PM', section: 'E106', row: 'ALB',
      status: 'Active', statusKind: 'active', currency: 'USD', price: 84, payout: 453.6, tickets: 6, market: 'viagogo' };
    const lb = { amount: 8000, currency: 'ALL', source: 'typed on the listing' };
    const money = Object.assign(P.profitOf(card, lb, rates), { rateDay: '2026-09-17', manualRates: [], listing: card });
    const listings = window.__noListing ? [] : [Object.assign({}, card, { history: [], requestId: null, num: null, code: 'E106', reqStatus: null,
      eventKey: ev.key, eventNum: 1, eventTitle: ev.title, sectorId: '1602', buy: lb, buyPrice: 8000, buyCurrency: 'ALL', money,
      minProfit: P.minState({ listing: 3000, costL: money.costL, price: 84, currency: 'USD', market: 'viagogo', left: 6, ratio: money.ratio, sellRate: 83.36, status: 'Active' }) })];
    return { auth: { signedIn: true, email: 'you@example.com' }, settings: SK.settings.normalize({}),
      sites: SK.siteList().map(x => ({ id: x.id, label: x.label, can: x.can, pages: x.pages, badges: x.badges, pushSelectors: x.pushSelectors })),
      events: [ev], requests: [req('r7', 7, 2, null), req('r8', 8, 4, 1000)], scans: {}, catalog: [], devices: [], listings, compares: [],
      team: [{ userId: 'me', name: 'Sam Rivers', me: true }], teamPrices: [], teamRequests: [], lastSales: [],
      fx: { day: '2026-09-17', rates, fetched: rates, manual: [] }, snoozeUntil: 0, meta: {} };
  };
  window.chrome = {
    runtime: {
      id: 'seat-tracker-test', lastError: null,
      getURL: p => 'https://ext.local/' + p,
      onMessage: { addListener() {} },
      sendMessage(msg, cb) {
        window.__log.push(JSON.parse(JSON.stringify(msg)));
        setTimeout(() => {
          if (msg.type === 'state') return cb({ ok: true, data: window.__state() });
          if (msg.type === 'saveListings') return cb({ ok: true, data: { read: msg.items.length, saved: msg.items.length } });
          cb({ ok: true, data: null });
        }, 15);
      }
    },
    storage: { local: area, session: area, onChanged: { addListener: f => window.__changed.push(f) } }
  };
})();`;

let failures = 0;
function expect(cond, label, extra) {
  console.log(cond ? '  ✓' : '  ✗', label, cond || extra === undefined ? '' : JSON.stringify(extra).slice(0, 600));
  if (!cond) failures++;
}
async function until(fn, ms) {
  const end = Date.now() + (ms || 6000);
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* not yet */ }
    await sleep(100);
  }
  return null;
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-browser-'));
  const proc = spawn(findChrome(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--window-size=1400,900', '--lang=en-US'], { stdio: ['ignore', 'ignore', 'pipe'] });
  proc.stderr.resume();          // nobody reads Chrome's log: a full pipe would stop it dead
  /* the port Chrome really took, from the profile it writes it into */
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) {
    try { port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]) || 0; } catch (e) { await sleep(250); }
  }
  let version = null;
  for (let i = 0; i < 40 && port && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (e) { await sleep(250); }
  }
  if (!version) throw new Error('Chrome did not start');
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map(), handlers = [];
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
    } else if (msg.method) handlers.forEach(h => h(msg));
  };
  const cmd = (method, params, sessionId) => new Promise((resolve, reject) => {
    const i = ++id;
    pending.set(i, { resolve, reject });
    ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId }));
  });
  return { cmd, on: h => handlers.push(h), close() { try { ws.close(); } catch (e) { /* gone */ } proc.kill(); } };
}

async function openTab(b) {
  const { targetId } = await b.cmd('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.cmd('Target.attachToTarget', { targetId, flatten: true });
  const tab = { errors: [] };
  b.on(msg => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      tab.errors.push((d.exception && d.exception.description) || d.text);
      return;
    }
    if (msg.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = msg.params;
    const u = new URL(request.url);
    let body = null, type = 'text/plain';
    if (u.host === 'my.viagogo.com') { body = LISTINGS_PAGE; type = 'text/html; charset=utf-8'; }
    else if (u.host === 'sell.viagogo.com') { body = /SeatDetails/i.test(u.pathname) ? SEAT_PAGE : PRICE_PAGE; type = 'text/html; charset=utf-8'; }
    else {
      const f = path.join(EXT, decodeURIComponent(u.pathname));
      if (f.startsWith(EXT) && fs.existsSync(f) && fs.statSync(f).isFile()) {
        body = fs.readFileSync(f);
        type = f.endsWith('.css') ? 'text/css' : f.endsWith('.png') ? 'image/png' : 'text/plain';
      }
    }
    if (body === null) { b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }, sessionId).catch(() => {}); return; }
    b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body: Buffer.from(body).toString('base64') }, sessionId).catch(() => {});
  });
  await b.cmd('Page.enable', {}, sessionId);
  await b.cmd('Runtime.enable', {}, sessionId);
  await b.cmd('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await b.cmd('Page.addScriptToEvaluateOnNewDocument', { source: STUB }, sessionId);
  await b.cmd('Fetch.enable', { patterns: [{ urlPattern: 'https://my.viagogo.com/*' }, { urlPattern: 'https://sell.viagogo.com/*' }, { urlPattern: 'https://ext.local/*' }] }, sessionId);
  tab.eval = async expression => {
    const r = await b.cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  tab.go = async url => {
    await b.cmd('Page.navigate', { url }, sessionId);
    await until(() => tab.eval(`document.readyState === 'complete' && location.href === ${JSON.stringify(url)}`), 8000);
  };
  tab.shot = async name => {
    const r = await b.cmd('Page.captureScreenshot', { format: 'png' }, sessionId);
    const f = path.join(SHOTS, name);
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    return f;
  };
  return tab;
}

const FILES = ['core/util.js', 'core/rules.js', 'core/registry.js', 'core/settings.js', 'core/profit.js', 'core/help.js',
  'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js', 'core/names.js', 'core/viagogo.js', 'core/market.js', 'core/team.js', 'ui/components.js', 'content/shell.js',
  'content/sites/viagogo.js'];

const READ = `window.__t = {
  root() { const h = document.getElementById('sk-host-viagogo'); return h && h.shadowRoot; },
  line() { const h = document.querySelector('[data-sk-line="min"]'); const m = h && h.shadowRoot.querySelector('.m'); return m ? { kind: m.className.replace('m ', ''), text: m.textContent, role: m.getAttribute('role'), under: h.parentElement.contains(document.querySelector('input[name="ticketPrice"], input[name$="PricePerTicket_non_decimal"]')) } : null; },
  side(sel) { const r = this.root(); const n = r && r.querySelector(sel); return n ? n.innerText.replace(/\\s+/g, ' ').trim() : null; },
  type(sel, v) { const i = document.querySelector(sel); i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); return true; }
}; true`;

async function load(t, url) {
  await t.go(url);
  await t.eval(`(() => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://ext.local/content/page.css'; document.head.append(l); return true; })()`);
  for (const f of FILES) await t.eval(fs.readFileSync(path.join(EXT, f), 'utf8') + '\n;true');
  await t.eval(READ);
}
const SELL = 'https://sell.viagogo.com/ww/Secure/Pipeline/Sell';

(async () => {
  const t0 = Date.now();
  const b = await launch();
  try {
    const t = await openTab(b);

    console.log('\n== SeatDetails: the section typed is kept for this tab');
    await load(t, `${SELL}/TicketDetails/SeatDetails?ID=4711`);
    await t.eval(`(() => { const i = document.querySelector('input[name="sectionId"]'); i.value = 'E106'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('input[name="firstSeat"]').value = '12'; return true; })()`);
    const kept = await until(() => t.eval(`sessionStorage.getItem('sk-sell-section:4711')`), 3000);
    expect(kept === 'E106', 'the section is kept under the flow\'s ID', kept);
    expect(await t.eval(`Object.keys(sessionStorage).filter(k => k.startsWith('sk-')).length`) === 1
      && !(await t.eval(`JSON.stringify(Object.assign({}, sessionStorage))`)).includes('12'), 'and nothing else: no seats', await t.eval(`JSON.stringify(Object.assign({}, sessionStorage))`));

    console.log('\n== the price step, the section typed earlier');
    await load(t, `${SELL}/PriceDetails?ID=4711`);
    let line = await until(() => t.eval('__t.line()'), 6000);
    expect(!!line && line.kind === 'below' && line.role === 'alert' && line.under,
      'a red line right under viagogo\'s price box', line);
    expect(!!line && line.text === "Request #7: You're setting $65.00, 53% under $138.63, the lowest price that keeps your 2,400 L/ticket minimum (x1.3 default).",
      'viagogo\'s prefilled $65 checked at once against #7 (2 tickets, like the page), with the % and the x1.3 default', line && line.text);
    const side = await until(() => t.eval(`__t.side('.vg-min')`), 4000);
    expect(!!side && side.includes("You're setting $65.00") && side.includes('#8 E106'), 'the sidebar says the same, with a picker for #8', side);
    const facts = await t.eval(`__t.side('.vg-team .vg-facts')`);
    expect(!!facts && facts.includes('Section E106 (typed earlier)'), 'Listing now shows the section typed on SeatDetails', facts);

    await t.eval(`__t.type('input[name="ticketPrice"]', '140')`);
    line = await until(() => t.eval(`(() => { const l = __t.line(); return l && l.kind === 'ok' ? l : null; })()`), 3000);
    expect(!!line && line.text === 'Request #7: $140.00 keeps your 2,400 L/ticket minimum (x1.3 default) (the lowest is $138.63).',
      'over the floor: the line says it keeps the minimum', line);
    await t.eval(`__t.type('input[name="ticketPrice"]', '138.63')`);
    line = await until(() => t.eval(`(() => { const l = __t.line(); return l && l.text.includes('$138.63 keeps') ? l : null; })()`), 3000);
    expect(!!line && line.kind === 'ok', 'at the floor exactly: kept', line);

    console.log('\n== the picker');
    await t.eval(`(() => { const s = __t.root().querySelector('.vg-min select'); s.value = 'r:r8'; s.dispatchEvent(new Event('change')); return true; })()`);
    line = await until(() => t.eval(`(() => { const l = __t.line(); return l && l.text.startsWith('Request #8') ? l : null; })()`), 3000);
    expect(!!line && line.text === 'Request #8: $138.63 keeps your 1,000 L/ticket minimum (the lowest is $119.97).', 'picking #8 checks its own typed minimum', line);

    const page = await t.eval(`({ price: document.querySelector('input[name="ticketPrice"]').value, face: document.querySelector('input[name="faceValue"]').value, presses: window.__presses, open: document.getElementById('sum').getAttribute('aria-expanded') })`);
    expect(page.price === '138.63' && page.face === '40' && page.presses === 0 && page.open === 'false',
      'nothing on viagogo\'s page was set or pressed: the box holds what was typed, the summary stays closed', page);

    console.log('\n== the price step, no section yet, then the panel opened by hand');
    await load(t, `${SELL}/PriceDetails?ID=999`);
    line = await until(() => t.eval('__t.line()'), 6000);
    expect(!!line && line.text.startsWith('Request #7:'), 'no section: matched by event and the 2 tickets', line);
    const hint = await until(() => t.eval(`__t.side('.vg-min')`), 4000);
    expect(!!hint && hint.includes('Press "2x e-ticket" on viagogo\'s page to show the section, or pick the request here.'), 'and says how to show the section', hint);
    await t.eval(`document.getElementById('sum').click()`);
    const opened = await until(() => t.eval(`(() => { const f = __t.side('.vg-team .vg-facts'); return f && f.includes('Section E106') && !f.includes('typed') ? f : null; })()`), 4000);
    expect(!!opened, 'the panel opened by hand: its section is read', await t.eval(`__t.side('.vg-team .vg-facts')`));

    await load(t, `${SELL}/PriceDetails?ID=998&panel=E105`);
    await t.eval(`document.getElementById('sum').click()`);
    const none = await until(() => t.eval(`(() => { const s = __t.side('.vg-min'); return s && s.includes('No open request or listing of yours in this section') ? s : null; })()`), 5000);
    expect(!!none && !(await t.eval('__t.line()')), 'a section with nothing of yours: no line, and the sidebar says so', await t.eval(`__t.side('.vg-min')`));

    console.log('\n== a price step with no price box');
    await load(t, `${SELL}/PriceDetails?ID=997&mode=nobox`);
    await until(() => t.eval(`__t.side('.vg-min')`), 5000);
    await sleep(400);
    expect(!(await t.eval('__t.line()')), 'no box: no line drawn anywhere', await t.eval('__t.line()'));

    console.log('\n== My listings: the Adjust price dialog');
    await load(t, 'https://my.viagogo.com/listings/?search=13988951528&activeTab=ACTIVE%7CPENDING');
    const chip = await until(() => t.eval(`(() => { const h = [...document.querySelectorAll('[data-sk-line]')].find(x => x.getAttribute('data-sk-line') !== 'min'); const d = h && h.shadowRoot.querySelector('.diff.d-bad'); return d ? d.textContent : null; })()`), 6000);
    expect(chip === 'Below minimum −43%', 'the card\'s line marks it Below minimum ($84 against $146.62)', chip);
    await t.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Adjust price').click()`);
    line = await until(() => t.eval('__t.line()'), 5000);
    expect(!!line && line.kind === 'below' && line.under
      && line.text === "You're setting $52.00, 65% under $146.62, the lowest price that keeps your 3,000 L/ticket minimum.",
      'the dialog opens on the Recommended $52: flagged at once, under the box, for the card that was pressed', line);
    await t.eval(`__t.type('input[name$="PricePerTicket_non_decimal"]', '150')`);
    line = await until(() => t.eval(`(() => { const l = __t.line(); return l && l.kind === 'ok' ? l : null; })()`), 3000);
    expect(!!line && line.text === '$150.00 keeps your 3,000 L/ticket minimum (the lowest is $146.62).', 'typing $150 keeps it', line);
    const dlg = await t.eval(`({ value: document.querySelector('input[name$="PricePerTicket_non_decimal"]').value, twin: document.querySelector('input[name="editPriceInsightsPricePerTicket"]').value, updates: window.__updates })`);
    expect(dlg.value === '150' && dlg.twin === '52' && dlg.updates === 0, 'the dialog is left alone: nothing set, Update never pressed', dlg);

    await t.eval(`document.querySelector('[role=dialog] .close').click(); window.__openDialog(); true`);
    line = await until(() => t.eval(`(() => { const l = __t.line(); return l && l.text.includes('$52.00') ? l : null; })()`), 3000);
    expect(!!line, 'opened again from the same card: still that listing', line);

    await load(t, 'https://my.viagogo.com/listings/?search=13988951528&activeTab=ACTIVE%7CPENDING');
    await until(() => t.eval(`SK.viagogo.readListingCards(document).length === 1`), 5000);
    await t.eval(`window.__openDialog(); true`);
    line = await until(() => t.eval('__t.line()'), 4000);
    expect(!!line && line.kind === 'missing' && /couldn't tell which listing/.test(line.text), 'a dialog no card opened: it says so, no guess', line);

    console.log('  screenshot:', await t.shot('viagogo-minprofit.png'));
    expect(t.errors.length === 0, 'no page errors', t.errors);
  } catch (e) {
    console.log('  ✗ crashed:', e.message);
    failures++;
  } finally { b.close(); }
  console.log(`\n${failures ? '✗ ' + failures + ' FAILED' : '✓ all minimum profit checks passed'} · ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(failures ? 1 : 0);
})();
