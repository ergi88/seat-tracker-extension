/* Browser test: Price watch's Update price on my.viagogo.com.
 *
 * My listings with the real listing card (tests/browser/fixtures/
 * viagogo-listing-card.html, $84.00, listing 13988951528) and a stand-in for
 * viagogo's "Edit your price" dialog as the spike of 2026-12-17 found it:
 * role="dialog" labelled by #repricing-map-modal-header, a "$84 / Current
 * price" tile, the price box opening with the Recommended price, its hidden
 * twin, presets, and one "Update price to US$<n>" button in a footer that
 * repeats the box and turns disabled on the current price. Pressing it closes
 * the dialog and the card shows the new price.
 * content/act.js and content/sites/viagogo-price-act.js run as in Chrome,
 * with a stand-in for the service worker handing them a price ticket.
 * The happy path, every refusal, a page with no price box, an error after
 * the press and a second dialog.
 *
 *   node tests/browser/viagogo-price.mjs
 *   CHROME=/path/to/chrome node tests/browser/viagogo-price.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
const ID = '13988951528';
const box = html => `<div style="background:#fff;border:1px solid #dde1e6;border-radius:12px;padding:20px 24px">${html}</div>`;

/* the stand-in page; ?mode= picks how viagogo behaves:
 *   ok · current85 (the price moved to $85) · nofield · error (a red line
 *   after the press) · second (a confirmation after the press) · robot */
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>My listings</title>
<style>body{margin:0;font-family:Helvetica,Arial,sans-serif;background:#f5f6f8}main{padding:20px 40px;display:grid;gap:16px;max-width:900px}
[role=dialog]{position:fixed;inset:60px 25%;background:#fff;border:1px solid #ccc;padding:20px}button[disabled]{opacity:.4}</style></head>
<body><header style="padding:16px 40px;font-weight:700">My listings</header><main id="list"></main>
<script>
(() => {
  const mode = new URLSearchParams(location.search).get('mode') || 'ok';
  if (mode === 'robot') { document.title = 'Pardon Our Interruption'; return; }
  const current = mode === 'current85' ? 85 : 84;
  window.__presses = { adjust: 0, update: 0 };
  setTimeout(() => {
    document.getElementById('list').innerHTML = ${JSON.stringify(box(CARD))};
    const adjust = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Adjust price');
    adjust.addEventListener('click', () => { window.__presses.adjust++; setTimeout(openDialog, 300); });
  }, 500);
  function openDialog() {
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-labelledby', 'repricing-map-modal-header');
    d.innerHTML = '<h2 id="repricing-map-modal-header">Edit your price</h2>'
      + '<div class="tiles"><div><div>$' + current + '</div><div>Current price</div></div><div><div>$52</div><div>Recommended price</div></div></div>'
      + '<div class="presets"><button>Quick sell</button><button>Balanced</button><button>Max earnings</button></div>'
      + '<div class="form"><div><div><label>Price per ticket'
      + (mode === 'nofield' ? '' : '<input type="number" name="editPriceInsightsPricePerTicket_non_decimal" value="52">')
      + '<input type="hidden" name="editPriceInsightsPricePerTicket" value="52"></label></div><p class="earn">You\\'ll get $280.80</p></div></div>'
      + '<div class="footer"><div><div><button class="upd">Update price to US$52</button></div></div></div>';
    document.body.append(d);
    const input = d.querySelector('input[type=number]');
    const twin = d.querySelector('input[type=hidden]');
    const upd = d.querySelector('.upd');
    const sync = () => {
      const v = Number(input ? input.value : 52);
      twin.value = String(v);
      upd.textContent = 'Update price to US$' + v;
      upd.disabled = v === current;
      upd.setAttribute('aria-disabled', String(v === current));
      d.querySelector('.earn').textContent = "You'll get $" + (v * 6 * 0.9).toFixed(2);
    };
    if (input) input.addEventListener('input', sync);
    sync();
    upd.addEventListener('click', () => {
      window.__presses.update++;
      window.__typed = input ? input.value : null;
      setTimeout(() => {
        if (mode === 'error') { const e = document.createElement('div'); e.setAttribute('role', 'alert'); e.textContent = 'Something went wrong. Try again.'; d.append(e); return; }
        d.remove();
        const price = [...document.querySelectorAll('div')].find(x => x.firstChild && /^\\$\\d+\\.00/.test(x.firstChild.textContent || ''));
        if (price) price.firstChild.textContent = '$' + Number(window.__typed).toFixed(2) + '\\u00a0';
        if (mode === 'second') { const c = document.createElement('div'); c.setAttribute('role', 'dialog'); c.textContent = 'Are you sure? This is a big drop.'; document.body.append(c); }
      }, 400);
    });
  }
})();
</script></body></html>`;

/* the extension's side: the worker's messages arrive through __deliver */
const STUB = `(() => {
  const mode = new URLSearchParams(location.search).get('mode') || 'ok';
  const store = mode === 'limit' ? { priceSaves: [1, 2, 3, 4, 5, 6].map(i => Date.now() - i * 60000) } : {};
  window.__store = store;
  const listeners = [];
  window.__deliver = (msg, sender) => new Promise(resolve => {
    let async = false;
    for (const f of listeners) if (f(msg, sender || { id: 'seat-tracker-test' }, resolve) === true) async = true;
    if (!async) setTimeout(() => resolve('no answer'), 50);
  });
  window.chrome = {
    runtime: { id: 'seat-tracker-test', getURL: p => 'https://ext.local/' + p, onMessage: { addListener: f => listeners.push(f) }, sendMessage() {} },
    storage: { local: {
      get: async k => ({ [k]: store[k] }),
      set: async v => { Object.assign(store, JSON.parse(JSON.stringify(v))); },
      remove: async k => { delete store[k]; }
    } }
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
  proc.stderr.resume();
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
    const body = u.host === 'my.viagogo.com' && u.pathname === '/listings/' ? PAGE : null;
    if (body === null) { b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }, sessionId).catch(() => {}); return; }
    b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }], body: Buffer.from(body).toString('base64') }, sessionId).catch(() => {});
  });
  await b.cmd('Page.enable', {}, sessionId);
  await b.cmd('Runtime.enable', {}, sessionId);
  await b.cmd('Page.addScriptToEvaluateOnNewDocument', { source: STUB }, sessionId);
  await b.cmd('Fetch.enable', { patterns: [{ urlPattern: 'https://my.viagogo.com/*' }] }, sessionId);
  tab.eval = async expression => {
    const r = await b.cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  tab.go = async url => {
    await b.cmd('Page.navigate', { url }, sessionId);
    await until(() => tab.eval(`document.readyState === 'complete' && location.href === ${JSON.stringify(url)}`), 8000);
  };
  return tab;
}

/* the my.viagogo.com content scripts that matter here, in the manifest's order */
const FILES = ['core/util.js', 'core/profit.js', 'core/viagogo.js', 'core/pricewatch.js', 'content/act.js', 'content/sites/viagogo-price-act.js'];
const pageUrl = (mode, id) => `https://my.viagogo.com/listings/?search=${id || ID}&activeTab=ACTIVE%7CPENDING&mode=${mode}`;
const TICKET = o => Object.assign({ jobId: 3, listingId: ID, from: 84, to: 80, currency: 'USD', maxDrop: 0.1 }, o);

async function load(t, mode, id) {
  await t.go(pageUrl(mode, id));
  for (const f of FILES) await t.eval(fs.readFileSync(path.join(EXT, f), 'utf8') + '\n;true');
}
const send = (t, ticket, sender) => t.eval(`__deliver(${JSON.stringify({ type: 'pwPrice', ticket })}, ${JSON.stringify(sender || null) === 'null' ? 'undefined' : JSON.stringify(sender)})`);
const state = t => t.eval(`(() => ({
  presses: window.__presses || null, typed: window.__typed || null,
  dialogs: document.querySelectorAll('[role=dialog]').length,
  card: (SK.viagogo.readListingCards(document)[0] || { data: {} }).data.price,
  saves: (window.__store.priceSaves || []).length,
  log: (window.__store.actionLog || []).map(x => x.what + ' ' + x.seat + ' ' + x.ok)
}))()`);

(async () => {
  const t0 = Date.now();
  const b = await launch();
  try {
    const t = await openTab(b);

    console.log('\n== the happy path: $84 → $80');
    await load(t, 'ok');
    const r = await send(t, TICKET());
    expect(r && r.ok === true, 'the worker hears it worked', r);
    const s = await state(t);
    expect(s.presses.adjust === 1 && s.presses.update === 1, 'Adjust price pressed once, Update price pressed once', s.presses);
    expect(s.typed === '80', 'the box held the new price when Update was pressed (not the Recommended $52)', s.typed);
    expect(s.dialogs === 0 && s.card === 80, 'the dialog closed and the card shows $80.00', s);
    expect(s.saves === 1, 'one save counted on this PC', s.saves);
    expect(s.log.join(' | ') === `price: save ${ID} 84 → 80 USD true | price: open ${ID} true`, 'both presses in the action log', s.log);
    const again = await send(t, TICKET({ jobId: 4, from: 80, to: 78 }));
    expect(again && again.ok === false && again.reason === 'other', 'a second ticket in the same tab is refused', again);
    expect((await state(t)).presses.update === 1, 'and presses nothing');

    console.log('\n== refused before anything is pressed');
    await load(t, 'ok');
    const fromTab = await send(t, TICKET(), { id: 'seat-tracker-test', tab: { id: 9 } });
    expect(fromTab === 'no answer', 'a message from a tab (a page) gets no answer at all', fromTab);
    const over = await send(t, TICKET({ to: 70 }));
    expect(over && over.reason === 'max_drop', 'a drop over the max drop', over);
    expect((await state(t)).presses.adjust === 0, 'nothing pressed');

    await load(t, 'ok', '15000000001');
    const other = await send(t, TICKET({ listingId: '15000000001' }));
    expect(other && other.reason === 'not_found', 'a listing that is not on the page: not found', other);

    await load(t, 'ok');
    const wrong = await send(t, TICKET({ listingId: '15000000001' }));
    expect(wrong && wrong.reason === 'other', 'a ticket for another listing than the page searched for', wrong);

    console.log('\n== the price moved since the alert');
    await load(t, 'current85');
    const moved = await send(t, TICKET());
    expect(moved && moved.reason === 'changed' && moved.live === 85, 'the Current price tile says $85: changed, with the live price', moved);
    const sm = await state(t);
    expect(sm.presses.update === 0 && sm.saves === 0, 'Update never pressed, nothing counted', sm);

    console.log('\n== the page looks different');
    await load(t, 'nofield');
    const nofield = await send(t, TICKET());
    expect(nofield && nofield.reason === 'layout', 'no price box: layout', nofield);
    expect((await state(t)).presses.update === 0, 'Update never pressed');

    console.log('\n== after the press');
    await load(t, 'error');
    const err = await send(t, TICKET());
    expect(err && err.reason === 'site_error', 'a red line in the dialog: site_error', err);
    expect((await state(t)).saves === 1, 'the save still counts');

    await load(t, 'second');
    const second = await send(t, TICKET());
    expect(second && second.reason === 'layout', 'a second dialog after the press: layout, never pressed through', second);
    expect((await state(t)).presses.update === 1, 'one press only');

    console.log('\n== the ceilings');
    await load(t, 'limit');
    const limit = await send(t, TICKET());
    expect(limit && limit.reason === 'limit', '6 saves in the last hour on this PC: limit', limit);
    expect((await state(t)).presses.update === 0, 'Update never pressed');

    await load(t, 'robot');
    const robot = await send(t, TICKET());
    expect(robot && robot.reason === 'robot', 'a robot check instead of My listings: robot', robot);

    expect(t.errors.length === 0, 'no page errors', t.errors);
  } catch (e) {
    console.log('  ✗ crashed:', e.message);
    failures++;
  } finally { b.close(); }
  console.log(`\n${failures ? '✗ ' + failures + ' FAILED' : '✓ all price-update checks passed'} · ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(failures ? 1 : 0);
})();
