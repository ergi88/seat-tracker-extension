/* Browser test: the viagogo event page drawer.
 *
 * A stand-in viagogo event page built from the capture of 2026-09-17: real
 * listing-row markup (tests/browser/fixtures/viagogo-event-row.html) inside the
 * wrapper div viagogo added in October 2026 (it repeats data-listing-id), pages of
 * up to 10 rows with "Show more" that appends and then disappears, and a
 * section chosen with ?sections=<sprite>&ticketClasses=<zone> that narrows the
 * same list to that section.
 * The extension's page scripts run as they do in Chrome, with a stand-in for
 * the service worker.
 *
 *   node tests/browser/viagogo-event.mjs
 *   CHROME=/path/to/chrome node tests/browser/viagogo-event.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(HERE, '../..');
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

const ROW = fs.readFileSync(path.join(HERE, 'fixtures/viagogo-event-row.html'), 'utf8').trim();
const EVENT_PATH = '/ww/Sports-Tickets/Soccer/Albania-National-Football-Team-Tickets/E-161613516';
const url = (spa, extra) => `https://www.viagogo.com${EVENT_PATH}?lt=41.3214274&lg=19.8165576&quantity=0&sections=${extra || ''}&ticketClasses=${extra ? '26127' : ''}&rows=&seats=&seatTypes=&listingQty=&spa=${spa}`;

const SECTIONS = [['E101', '1844496', '26127'], ['N102', '1844491', '26129'], ['E106', '1844501', '26127'], ['S202', '1844533', '26130'], ['E210', '1844530', '26127']];

/* the stand-in viagogo page */
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Albania vs Belarus - Nations League Air Albania Stadium (Arena Kombëtare) Tirana Tickets | Sat 26 Sep 2026 - viagogo</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"SportsEvent","name":"Albania vs Belarus - Nations League","startDate":"2026-09-26T20:45:00","location":{"@type":"Place","name":"Air Albania Stadium (Arena Kombëtare)"}}</script>
<style>body{margin:0;font-family:Helvetica,Arial,sans-serif}#layout{display:grid;grid-template-columns:1fr 520px;height:100vh}#map{background:#e8efe3}[data-testid=ExpandableScrollContainer]{overflow-y:auto;height:100vh}.ensemble_listingCard__root{display:flex;gap:12px;padding:10px;border-bottom:1px solid #eee}img{display:none}</style></head>
<body><div id="app">
<svg id="section-map-base" width="0" height="0" style="position:absolute"><defs>
<g id="map-def">${SECTIONS.map(([, s, z]) => `<g sprite-identifier="s${s}"><path d="…" eid="${z}" t="tc"></path></g>`).join('')}</g>
<g id="map-def-with-text">${SECTIONS.map(([l, s, z]) => `<g sprite-identifier="s${s}"><path d="…" eid="${z}" t="tc"></path><text eid="${z}" t="tc">${l}</text></g>`).join('')}</g>
</defs></svg>
<div id="event-detail-header"><h1>Albania vs Belarus - Nations League</h1></div>
<div id="layout"><div id="map" data-testid="map-container"><canvas class="maplibregl-canvas"></canvas></div>
<div data-testid="ExpandableScrollContainer"><div id="listings-container" data-testid="listings-container"></div></div></div>
</div>
<template id="row-tpl">${ROW}</template>
<script>
(function () {
  const SPA = new URLSearchParams(location.search).get('spa') === '1';
  /* signed out: no listing IDs, no "Your listing", other display prices, and
     E106's listing of yours is not shown to a buyer at all */
  const OUT = new URLSearchParams(location.search).get('signedout') === '1';
  const TPL = document.getElementById('row-tpl').innerHTML;
  const OWN = [['13981313702', '1844496', '26127', 'E101', 'B', 18], ['14048806484', '1844491', '26129', 'N102', '', 20], ['13988951528', '1844501', '26127', 'E106', 'ALB', 67]]
    .map(([id, sprite, zone, section, row, price]) => ({ id, sprite, zone, section, row, price, mine: true }));
  const OTHERS = [
    ['900001', '1844496', '26127', 'E101', 'C', 16], ['900002', '1844496', '26127', 'E101', 'D', 16],
    ['900010', '1844491', '26129', 'N102', '', 23], ['900011', '1844491', '26129', 'N102', '', 25],
    ...[55, 58, 60, 63, 66, 70, 72, 75, 80, 85, 90].map((p, i) => [String(900020 + i), '1844501', '26127', 'E106', '', p]),
    ['900040', '1844533', '26130', 'S202', '', 16], ['900041', '1844533', '26130', 'S202', '', 16],
    ['900050', '1844530', '26127', 'E210', '', 16], ['13977957138', '1844530', '26127', 'E210', '', 16]
  ].map(([id, sprite, zone, section, row, price, hidden]) => ({ id, sprite, zone, section, row, price, hidden: !!hidden,
    /* four of E106's sellers deliver at once: "Instant Download" where the others say "Aisle seat" */
    instant: ['900020', '900023', '900026', '900029'].includes(id) }));

  function rowHtml(r, i) {
    let h = TPL.split('13981313702').join(r.id).split('26127_1844496').join(r.zone + '_' + r.sprite)
      .split('Section E101').join('Section ' + r.section).split('$18').join('$' + r.price)
      .replace('data-index="0"', 'data-index="' + i + '"')
      .split(', Row B,').join(r.row ? ', Row ' + r.row + ',' : ',').replace('>Row B</p>', '>' + (r.row ? 'Row ' + r.row : '') + '</p>');
    /* the struck-through $30 and the "-41%" badge stay on two of E101's rows only */
    if (r.id !== '900001' && r.id !== '900002') h = h.replace(/<s>\\$30<\\/s>/, '').replace('-41%', '');
    if (!r.mine || OUT) h = h.replace(/Your listing - \\d+/, '');
    /* viagogo's label since 2026-11: "Your tickets - <id>"; two of the three own rows use it */
    else if (r.id !== '13981313702') h = h.replace('Your listing - ', 'Your tickets - ');
    if (r.instant) h = h.split('Aisle seat').join('Instant Download');
    if (OUT) h = h.replace(/ data-listing-id="\\d+"/, '').split('listing-' + r.id).join('listing-').split('$' + r.price).join('$' + (r.price + 3));
    return h;
  }

  let pages = 1;
  /* the sections picked: one from the map, or several (a scan's own address, docs/plans/listing-scans.md D28) */
  const selected = () => (new URLSearchParams(location.search).get('sections') || '').split(',').filter(Boolean);
  function renderList(reset) {
    const c = document.getElementById('listings-container');
    const sel = selected();
    const others = sel.length ? OTHERS.filter(r => sel.includes(r.sprite)) : OTHERS;
    const all = (OUT ? OWN.filter(r => r.id !== '13988951528') : OWN).concat(others);
    const total = all.length;
    const show = Math.min(all.length, pages * 10);
    if (reset) c.innerHTML = '';
    const old = c.querySelector('.footer');
    if (old) old.remove();
    const have = c.querySelectorAll('.ensemble_listingCard__root').length;
    let html = '';
    /* since 2026-10: each card sits in a wrapper div that repeats its listing ID */
    for (let i = have; i < show; i++) html += '<div data-image-container="true"' + (OUT ? '' : ' data-listing-id="' + all[i].id + '"') + '><div><div class="sc-iCoGMa">' + rowHtml(all[i], i) + '</div></div><hr></div>';
    c.insertAdjacentHTML('beforeend', html);
    const more = show < all.length;
    c.insertAdjacentHTML('beforeend', '<div class="footer"><p>Showing ' + show + ' of ' + total + '</p>' + (more ? '<button type="button"><span>Show more</span></button>' : '') + '</div>');
    if (more) c.querySelector('.footer button').addEventListener('click', () => setTimeout(() => { pages++; renderList(false); }, 400));
  }
  /* a click on the map: the page rewrites the address and redraws */
  window.__pickSection = sprite => {
    const u = new URL(location.href);
    const zone = { 1844496: '26127', 1844491: '26129', 1844501: '26127', 1844533: '26130', 1844530: '26127' }[sprite] || '';
    u.searchParams.set('sections', sprite || '');
    u.searchParams.set('ticketClasses', sprite ? zone : '');
    history.pushState({}, '', u);
    pages = 1;
    renderList(true);
  };
  /* the market moves on: E101's 900001 comes down $16 -> $14, S202's 900041 sells, a new N102 listing at $30 */
  window.__marketMoves = () => {
    OTHERS.find(r => r.id === '900001').price = 14;
    OTHERS.splice(OTHERS.findIndex(r => r.id === '900041'), 1);
    OTHERS.push({ id: '900099', sprite: '1844491', zone: '26129', section: 'N102', row: '', price: 30 });
    pages = 1;
    renderList(true);
    return true;
  };
  /* and again: three E106 listings sell */
  window.__marketMovesAgain = () => {
    for (let i = 0; i < 3; i++) OTHERS.splice(OTHERS.findIndex(r => r.sprite === '1844501'), 1);
    pages = 1;
    renderList(true);
    return true;
  };
  if (SPA) window.addEventListener('popstate', () => { pages = 1; renderList(true); });
  renderList(true);
})();
</script></body></html>`;

/* the service worker's answers: a tracked event with eBileta summaries, and the
   profit of listing 13981313702 read on the listings page */
const STUB = `(() => {
  /* storage that really stores, and starts from a drawer left open on an
     earlier visit — the state that used to reopen it on every page */
  const kept = { ui: { vgDrawer: { open: true, height: 300, sort: 'gap', onlyMine: false } } };
  const copy = v => JSON.parse(JSON.stringify(v));
  /* saved scans outlive a refresh, as in chrome.storage */
  const LASTING = k => k.startsWith('cache:vgscans:');
  try { Object.assign(kept, JSON.parse(localStorage.getItem('__lasting') || '{}')); } catch (e) { /* none yet */ }
  const keepLasting = () => localStorage.setItem('__lasting', JSON.stringify(Object.fromEntries(Object.entries(kept).filter(([k]) => LASTING(k)))));
  const area = {
    get: async k => {
      if (!k) return copy(kept);
      const out = {};
      for (const key of (Array.isArray(k) ? k : [k])) if (key in kept) out[key] = copy(kept[key]);
      return out;
    },
    set: async obj => { Object.assign(kept, copy(obj)); keepLasting(); },
    remove: async k => { for (const key of [].concat(k)) delete kept[key]; keepLasting(); }
  };
  window.__kept = () => copy(kept);
  /* the service worker's listScanStep to the drawer (bg/listscan.js pace) */
  window.__step = m => { let out = null; if (window.__onMsg) window.__onMsg(m, {}, r => { out = r; }); return out; };
  window.chrome = {
    runtime: {
      id: 'seat-tracker-test', lastError: null,
      getURL: p => 'https://ext.local/' + p,
      onMessage: { addListener(f) { window.__onMsg = f; } },
      sendMessage(msg, cb) {
        /* listing scans (docs/plans/listing-scans.md): the layout sent; a
           scheduled scan's job (__job), as bg/listscan.js answers the tab */
        if (msg.type === 'putLayout') {
          (window.__layouts = window.__layouts || []).push(JSON.parse(JSON.stringify(msg)));
          return setTimeout(() => cb({ ok: true, data: { sent: true } }), 10);
        }
        if (msg.type === 'listScanJob' || msg.type === 'listScanDone') {
          const job = JSON.parse(localStorage.getItem('__job') || 'null');
          const ok = data => setTimeout(() => cb({ ok: true, data }), 10);
          if (msg.type === 'listScanDone') { localStorage.removeItem('__job'); localStorage.setItem('__jobDone', JSON.stringify(msg)); return ok({ result: msg.ok ? 'stored' : 'failed' }); }
          if (!job || (msg.jobId && msg.jobId !== job.jobId)) return ok(null);
          if (msg.reload) {
            if (job.reloads) return ok({ ok: false, why: 'reloaded once already' });
            Object.assign(job, { reloads: 1, url: msg.reload.url, filtered: msg.reload.filtered, problem: msg.reload.problem, scope: Object.assign({}, job.scope, { ids: msg.reload.ids }) });
            localStorage.setItem('__job', JSON.stringify(job));
            localStorage.setItem('__jobReload', JSON.stringify(msg.reload));
            return ok({ ok: true });
          }
          if (msg.ready) { localStorage.setItem('__jobReady', String(Date.now())); return ok({ ok: true }); }
          return ok(job);
        }
        if (msg.type === 'listScanStatus')
          return setTimeout(() => cb({ ok: true, data: { on: true, every: 60, here: { viagogo: true, stubhub: false }, sites: {}, last: null, waiting: null, job: null,
            event: { key: msg.eventKey, every: 60, own: false, setting: { scope: 'all', codes: [], every: null },
              device: localStorage.getItem('__pc') || '',
              pcs: [{ id: 'home', label: 'Home laptop · Ana · online', thisPc: false, can: true }, { id: 'pc1', label: 'PC 1 · Sam · online · ⚠ listing scans off', thisPc: true, can: false }],
              markets: [{ market: 'viagogo', id: '161613516', lastAt: 0, state: localStorage.getItem('__enrolled') ? 'later' : 'first', nextAt: Date.now() + 3600e3, last: null }] } } }), 10);
        /* the scan PC of an event (docs/plans/scan-devices.md P11) */
        if (msg.type === 'setEventScanDevice') {
          (window.__pcSet = window.__pcSet || []).push(JSON.parse(JSON.stringify(msg)));
          localStorage.setItem('__pc', msg.deviceId || '');
          return setTimeout(() => cb({ ok: true, data: { device: msg.deviceId || '' } }), 10);
        }
        if (msg.type === 'setEventListScan') {
          (window.__lsSet = window.__lsSet || []).push(JSON.parse(JSON.stringify(msg)));
          const s = Object.assign({ scope: 'all', codes: [], every: null }, JSON.parse(localStorage.getItem('__evListScan') || '{}'), msg.change);
          localStorage.setItem('__evListScan', JSON.stringify(s));
          return setTimeout(() => cb({ ok: true, data: s }), 10);
        }
        if (msg.type === 'faceFor') {
          const face = { site: 'posttick', siteId: 'maxamini2027/show', title: 'Max Amini', url: 'https://posttick.com/c/maxamini2027/show/en/', currency: 'EUR', at: Date.now(),
            sectors: [{ code: 'E101', cat: 'CAT 2', price: 145, available: 4, longest: 2, total: 20, perTable: 0, unmapped: false },
                      { code: 'E101', cat: 'CAT 3', price: 119, available: 0, longest: 0, total: 10, perTable: 0, unmapped: false }] };
          return setTimeout(() => cb({ ok: true, data: { face, code: SK.face.pack(face) } }), 10);
        }
        if (msg.type === 'setSectorPrice' || msg.type === 'keepViagogoSector') {
          (window.__prices = window.__prices || []).push(msg);
          const extra = JSON.parse(localStorage.getItem('__extraSectors') || '[]');
          const code = msg.type === 'keepViagogoSector' ? SK.ebileta.stadiumCode(msg.label) : null;
          if (code) extra.push({ id: '16' + extra.length + '9', code, name: 'TRIBUNA ' + code, meta: { gone: Date.now(), status: 'soldout', saved: 'viagogo' }, hint: '', url: null, summary: null,
            price: Number(msg.amount) > 0 ? { amount: Number(msg.amount), currency: msg.currency, source: 'list', range: null } : null });
          localStorage.setItem('__extraSectors', JSON.stringify(extra));
          const data = code ? { sectorId: extra[extra.length - 1].id, code, how: 'twin', price: Number(msg.amount) > 0 ? { amount: Number(msg.amount), currency: msg.currency } : null } : { amount: msg.amount, currency: msg.currency };
          return setTimeout(() => cb({ ok: true, data }), 10);
        }
        /* Passed / Undo passed (bg/events.js setStagePin): the pin the next state shows */
        if (msg.type === 'setStagePin') {
          (window.__pins = window.__pins || []).push(JSON.parse(JSON.stringify(msg)));
          /* your listing 13981313702 is on this viagogo event: the team sees it Listed */
          if (msg.passed) localStorage.setItem('__pin', 'listed'); else localStorage.removeItem('__pin');
          return setTimeout(() => cb({ ok: true, data: { stagePin: msg.passed ? 'passed' : null, pinnedOver: msg.passed ? 'listed' : null } }), 10);
        }
        /* the prices panel's Save for team (bg/events.js savePricesForTeam): recorded, nothing stored */
        if (msg.type === 'savePricesForTeam') {
          (window.__teamPrices = window.__teamPrices || []).push(JSON.parse(JSON.stringify(msg)));
          return setTimeout(() => cb({ ok: true, data: { eventKey: msg.eventKey || 'ev:new', created: !msg.eventKey, added: [], saved: msg.prices.length, unmatched: [] } }), 10);
        }
        /* Save for team per section, on an event with a ticket site (bg/events.js saveViagogoFaces): kept, so the next state carries it */
        if (msg.type === 'saveViagogoFaces') {
          (window.__teamFaces = window.__teamFaces || []).push(JSON.parse(JSON.stringify(msg)));
          const faces = JSON.parse(localStorage.getItem('__vgFaces') || '{}');
          for (const f of msg.faces) {
            const k = SK.viagogo.sectionKey(f.label);
            if (f.amount > 0) faces[k] = { amount: f.amount, currency: msg.currency, label: f.label, by: 'u1', at: Date.now() };
            else delete faces[k];
          }
          if (Object.keys(faces).length) localStorage.setItem('__vgFaces', JSON.stringify(faces)); else localStorage.removeItem('__vgFaces');
          return setTimeout(() => cb({ ok: true, data: { changed: true, faces } }), 10);
        }
        /* phase 2: New event / Edit event from the drawer (plan 2.7) */
        if (msg.type === 'updateEventInfo' || msg.type === 'createEvent') {
          (window.__evSent = window.__evSent || []).push(JSON.parse(JSON.stringify(msg)));
          const ask = msg.type === 'updateEventInfo' && !msg.confirmed && localStorage.getItem('__askLink');
          const data = ask ? { confirm: { total: 3 }, text: 'Moving onto #1 Shqiperi - Bjellorusi: your 2 listings; 1 last sale.' }
            : { event: { key: msg.key || 'ev:new', num: msg.key ? 1 : 9, title: msg.key ? 'Shqiperi - Bjellorusi' : 'Albania vs Belarus' }, warnings: [], moved: msg.confirmed ? { total: 3 } : null };
          return setTimeout(() => cb({ ok: true, data }), 10);
        }
        if (msg.type === 'notifyTeam') { (window.__sent = window.__sent || []).push(msg); return setTimeout(() => cb({ ok: true, data: { sent: [{ userId: 'u2', name: 'Ana Krasniqi' }] } }), 10); }
        /* Price watch on the event (docs/plans/price-watch.md PW30): stored like a Features box */
        if (msg.type === 'setPriceWatch') {
          (window.__pwSet = window.__pwSet || []).push(JSON.parse(JSON.stringify(msg)));
          localStorage.setItem('__ticks', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('__ticks') || '{}'), { priceWatch: !!msg.on })));
          localStorage.setItem('__pwMin', msg.every === null || msg.every === undefined ? '' : String(msg.every));
          return setTimeout(() => cb({ ok: true, data: {} }), 10);
        }
        /* Features per event: what the worker stores, so the next state shows it */
        if (msg.type === 'saveFeatures') {
          (window.__feat = window.__feat || []).push(msg);
          localStorage.setItem('__ticks', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('__ticks') || '{}'), msg.features || {})));
          return setTimeout(() => cb({ ok: true, data: { saved: true } }), 10);
        }
        /* the team's section names (bg/names.js): kept in __names, so the next state shows them */
        if (msg.type === 'mapName' || msg.type === 'dropName' || msg.type === 'useAsVenueSections') {
          (window.__namesSent = window.__namesSent || []).push(JSON.parse(JSON.stringify(msg)));
          let list = JSON.parse(localStorage.getItem('__names') || '[]');
          let data;
          if (msg.type === 'mapName') {
            const key = SK.names.keyOf(msg.label);
            const old = list.find(n => n.key === key);
            const row = Object.assign(old || { id: String(list.length + 1), venueId: null, eventKey: msg.eventKey, market: 'viagogo', key, label: msg.label },
              { codes: msg.how === 'off' ? [] : msg.codes, how: msg.how });
            if (!old) list.push(row);
            data = { row, rematched: { listings: 2, sales: 0, lastSales: 1 } };
          } else if (msg.type === 'dropName') {
            list = list.filter(n => n.id !== msg.id);
            data = { deleted: true, rematched: { listings: 0, sales: 0, lastSales: 0 } };
          } else data = { sections: msg.sections.length, filled: 0 };
          localStorage.setItem('__names', JSON.stringify(list));
          return setTimeout(() => cb({ ok: true, data }), 10);
        }
        const cmp =() => { try { return JSON.parse(localStorage.getItem('__compares') || '{}'); } catch (e) { return {}; } };
        /* the last-sales scan: this event is not in it until Scan is pressed */
        if (msg.type === 'setLastSaleEvent') {
          const list = JSON.parse(localStorage.getItem('__lsw') || '[]').filter(e => e.vgEventId !== msg.vgEventId);
          if (msg.change.on !== false) list.push({ vgEventId: msg.vgEventId, title: msg.change.title, when: msg.change.when, source: 'added', on: true, every: 30, ownEvery: null, lastAt: 0, lastResult: '', nextAt: Date.now(), skipUntil: 0, session: false, sales: 0 });
          localStorage.setItem('__lsw', JSON.stringify(list));
          (window.__lswSent = window.__lswSent || []).push(msg);
          return setTimeout(() => cb({ ok: true, data: null }), 10);
        }
        if (msg.type === 'lastSaleCheckNow') {
          (window.__checkNow = window.__checkNow || []).push(msg);
          return setTimeout(() => cb({ ok: true, data: { kind: 'sale', sale: { section: 'S118', tickets: 2, price: 90, currency: 'USD' } } }), 10);
        }
        /* Supabase's vg_scans, the team's (bg/scandays.js, save_vg_scan,
           delete_vg_scan): kept across a refresh; listed without their rows
           (as listVgScans), the rows asked by id (vgScanRows). The gate
           answers as __gate says (go, recent, held); holds are recorded. */
        if (/^(saveVgScan|vgScans|deleteVgScan|vgScanRows|vgScanGate|vgScanHold)$/.test(msg.type)) {
          const all = JSON.parse(localStorage.getItem('__vgRemote') || '[]');
          const put = list => localStorage.setItem('__vgRemote', JSON.stringify(list));
          const id = msg.vgEventId || (msg.scan && msg.scan.eventId);
          const bare = x => Object.assign({}, x, { rows: null, summary: undefined, listings: x.rows.filter(r => !r.sold && r.price > 0).length });
          const listOf = list => list.filter(x => x.eventId === id).slice().sort((a, b) => b.at - a.at).map(bare);
          const reply = data => setTimeout(() => cb({ ok: true, data }), 10);
          if (msg.type === 'vgScanRows') {
            (window.__rowsAsked = window.__rowsAsked || []).push(...msg.ids);
            return setTimeout(() => cb({ ok: true, data: all.filter(x => msg.ids.includes(x.dbId)) }), 30);
          }
          if (msg.type === 'vgScans') return reply(listOf(all));
          if (msg.type === 'vgScanHold') { (window.__holds = window.__holds || []).push({ until: msg.until }); return reply({ held: !!msg.until }); }
          if (msg.type === 'vgScanGate') {
            (window.__gates = window.__gates || []).push(msg.vgEventId);
            const g = localStorage.getItem('__gate') || 'go';
            if (g === 'recent') return reply({ go: false, why: 'recent', at: Date.now() - 23 * 60000, by: "Ana's PC", list: listOf(all) });
            if (g === 'held') return reply({ go: false, why: 'held', until: Date.now() + 30 * 60000, device: "Ana's PC", list: listOf(all) });
            return reply({ go: true, list: listOf(all) });
          }
          const mine = all.filter(x => x.eventId === id).sort((a, b) => a.at - b.at);
          const newest = mine[mine.length - 1] || null;
          /* any stored scan can go (D36); __deleteAnswer: the list changed meanwhile */
          if (msg.type === 'deleteVgScan') {
            (window.__deletes = window.__deletes || []).push({ id: msg.id, market: msg.market });
            const forcedDel = localStorage.getItem('__deleteAnswer');
            if (forcedDel) { localStorage.removeItem('__deleteAnswer'); return reply({ answer: { deleted: false, reason: forcedDel }, list: listOf(all) }); }
            if (!all.some(x => x.dbId === msg.id)) return reply({ answer: { deleted: false, reason: 'gone' }, list: listOf(all) });
            const left = all.filter(x => x.dbId !== msg.id);
            put(left);
            return reply({ answer: { deleted: true }, list: listOf(left) });
          }
          /* saveVgScan: as save_vg_scan answers */
          (window.__vgSaved = window.__vgSaved || []).push({ at: msg.scan.at, eventKey: msg.eventKey, replaceId: msg.replaceId || null, auto: !!msg.auto, summary: msg.scan.summary || null,
            scope: msg.scan.scope || null, rows: msg.scan.rows.length, keys: [...new Set(msg.scan.rows.map(r => r.k))].sort() });
          const said = r => reply({ answer: Object.assign({ at: newest && new Date(newest.at).toISOString(), by: newest && newest.by }, r), list: listOf(all) });
          const forced = localStorage.getItem('__saveAnswer');
          if (forced) { localStorage.removeItem('__saveAnswer'); return said({ stored: false, reason: forced }); }
          if (msg.auto && newest && newest.at > msg.scan.at - 50 * 60000) return said({ stored: false, reason: 'recent' });
          if (msg.replaceId && (!newest || newest.dbId !== msg.replaceId)) return said({ stored: false, reason: 'stale' });
          if (newest && msg.scan.at <= newest.at) return said({ stored: false, reason: msg.scan.at === newest.at ? 'duplicate' : 'older' });
          const next = all.filter(x => x.dbId !== msg.replaceId).concat(Object.assign({}, msg.scan, { dbId: 'db' + msg.scan.at, by: 'Office PC' }));
          put(next);
          /* D35: the first scan by hand enrols the page */
          const enrolled = !msg.auto && !localStorage.getItem('__enrolled');
          if (enrolled) localStorage.setItem('__enrolled', '1');
          return reply({ answer: { stored: true, id: 'db' + msg.scan.at, replaced: msg.replaceId || null, enrolled }, list: listOf(next) });
        }
        if (msg.type === 'putCompare') { const all = cmp(); all[msg.compare.eventId] = msg.compare; localStorage.setItem('__compares', JSON.stringify(all)); return setTimeout(() => cb({ ok: true, data: msg.compare }), 10); }
        if (msg.type === 'dropCompare') { const all = cmp(); delete all[msg.eventId]; localStorage.setItem('__compares', JSON.stringify(all)); return setTimeout(() => cb({ ok: true, data: true }), 10); }
        setTimeout(() => {
          if (msg.type !== 'state') return cb({ ok: true, data: null });
          const sec = (id, code, free, price) => ({ id, code, name: 'TRIBUNA ' + code, meta: {}, hint: '', url: null, summary: { available: free, total: 600, longest: 20, at: Date.now() },
            price: price ? { amount: price, currency: 'ALL', source: 'list', range: null } : null });
          const ev = { key: 'ebileta:2153', num: 1, site: 'ebileta', siteLabel: 'eBileta', siteId: '2153', title: 'Shqiperi - Bjellorusi',
            date: 'Sht 26 sht 2026 20:45', archived: false, open: 1, total: 1, teamOpen: 1, teamTotal: 1, otherOwners: [], worst: 'OK',
            cats: {}, currency: '', autoMin: null, autoEvery: 5, lastScanAt: 0, lastScanBy: '', scanner: '', health: null, url: 'https://www.ebileta.al/event/2153',
            viagogo: localStorage.getItem('__vgFaces') ? { events: [], sectors: {}, faces: JSON.parse(localStorage.getItem('__vgFaces')) } : null,
            links: JSON.parse(localStorage.getItem('__links') || '[]'), kind: 'football', status: 'scheduled',
            sectors: [sec('1601', 'E101', 58, 1045), sec('1602', 'N102', 440, 545), sec('1603', 'E106', 331, 1045)].concat(JSON.parse(localStorage.getItem('__extraSectors') || '[]')),
            /* the section names that apply to it (none until the Sections checks set __names) */
            names: localStorage.getItem('__names') ? JSON.parse(localStorage.getItem('__names')) : undefined,
            /* its scheduled scans (docs/plans/listing-scans.md): the setting, and how often (__lsEvery; 0 = off) */
            listScan: Object.assign({ scope: 'all', codes: [], every: null }, JSON.parse(localStorage.getItem('__evListScan') || '{}')),
            listScanEvery: Number(localStorage.getItem('__lsEvery') || 0) };
          /* a hand-made event at a venue with no sections (D9) */
          if (localStorage.getItem('__noSectors'))
            Object.assign(ev, { site: null, hasSite: false, siteLabel: 'Football', sectors: [], venueId: 'air-albania', venue: { id: 'air-albania', name: 'Air Albania Stadium', sections: [] } });
          /* your Features on it, in the shape the worker's viewOf sends (core/features.js) */
          const F = SK.features, ticks = JSON.parse(localStorage.getItem('__ticks') || '{}');
          const mine = {};
          for (const f of F.FEATURES) mine[f.key] = Object.assign({ ticked: !!ticks[f.key] },
            F.stateOf(f.key, { ev: { key: ev.key, site: 'ebileta', status: 'scheduled', links: ev.links, extra: {} }, team: {}, scanned: true, summaryDaily: true, now: Date.now() }));
          ev.features = { mine, numbers: { vgSalesMin: 4, vgPricePct: 10, priceWatchMin: Number(localStorage.getItem('__pwMin')) || null }, others: {}, scanned: true,
            who: F.whoLine([{ userId: 'me', eventKey: ev.key, features: ticks }], ev, null, 'me'), any: Object.values(ticks).some(Boolean) };
          const listing ={ price: 50, payout: 270, tickets: 6, currency: 'USD', recommended: null, seenAt: Date.now() };
          const money = Object.assign(SK.profit.profitOf(listing, { amount: 1500, currency: 'ALL' }, { USD: 83.36 }), { rateDay: '2026-09-17', manualRates: [], listing });
          cb({ ok: true, data: {
            auth: { signedIn: !localStorage.getItem('__signedOut'), email: 'you@example.com', userId: 'me' }, settings: SK.settings.normalize({
              /* scanning and storing by themselves: off for the checks that press the buttons, on in their own section */
              vgAutoScan: !!localStorage.getItem('__auto') }),
            venues: [{ id: 'air-albania', name: 'Air Albania Stadium', city: 'Tirana', country: 'AL', tz: 'Europe/Tirane', kind: 'stadium', aliases: ['Air Albania'], sections: [] }],
            sites: [], events: [ev, { key: 'posttick:maxamini2027/show', num: 2, site: 'posttick', siteId: 'maxamini2027/show', title: 'Max Amini', date: '27.11.2026', archived: false, sectors: [], cats: {} }]
              /* __hand: a hand-made event this page is linked to, with its Passed pin (__pin: what it was set over) */
              .concat(localStorage.getItem('__hand') ? [{ key: 'ev:e7', num: 7, site: null, hasSite: false, siteLabel: 'Football', title: 'Albania vs Belarus', date: '', archived: false,
                sectors: [], cats: {}, kind: 'football', status: 'scheduled', links: [{ market: 'viagogo', id: '161613516', url: 'https://www.viagogo.com' + location.pathname }],
                stagePin: localStorage.getItem('__pin') ? 'passed' : null, pinnedOver: localStorage.getItem('__pin') || null }] : []),
            requests: [], scans: {}, catalog: [], devices: [], snoozeUntil: 0, meta: {},
            /* Price watch (bg/pricewatch.js status): no PC picked, so a ticked event waits */
            priceWatch: { settings: { device: '', everyMin: 15, gap: 2, maxDrop: 0.1 }, device: null, pcs: [], here: false, jobs: [], recent: [],
              events: ticks.priceWatch ? { [ev.key]: { ticked: true, every: Number(localStorage.getItem('__pwMin')) || 15, own: !!localStorage.getItem('__pwMin'), state: 'waiting',
                text: 'waiting: no price watch PC set (Settings → Price watch)', line: 'Price watch · waiting: no price watch PC set (Settings → Price watch)', listings: [], nextAt: null, last: null } } : {} },
            team: [{ userId: 'me', name: 'Sam Rivers', me: true }, { userId: 'u2', name: 'Ana Krasniqi', me: false }],
            /* every live team listing, for "Sectors with listings": Ana's in S202 (no sector of the event) and E106 */
            scopePrices: [{ eventKey: ev.key, sectorId: null, section: 'S202', status: 'active', market: 'viagogo', vgEventId: '161613516', shEventId: '' },
              { eventKey: ev.key, sectorId: null, section: 'E106', status: 'active', market: 'viagogo', vgEventId: '161613516', shEventId: '' }],
            teamPrices: [
              /* Ana's listing is the page's 900040 */
              { listingId: '900040', userId: 'u2', owner: 'Ana Krasniqi', eventKey: ev.key, sectorId: null, section: 'S202', row: '', price: 88, currency: 'USD', tickets: 6, status: 'active', seenAt: Date.now() },
              { listingId: 'a2', userId: 'u2', owner: 'Ana Krasniqi', eventKey: ev.key, sectorId: null, section: 'S202', row: '', price: 92, currency: 'USD', tickets: 6, status: 'active', seenAt: Date.now() },
              { listingId: 'a3', userId: 'u2', owner: 'Ana Krasniqi', eventKey: ev.key, sectorId: null, section: 'E106', row: '', price: 95, currency: 'USD', tickets: 6, status: 'active', seenAt: Date.now() }
            ],
            listings: [{ id: '13981313702', userId: 'me', vgEventId: '161613516', eventKey: ev.key, money },
              /* N102's listing: its request is Bought, so it counts as instant whatever viagogo says */
              { id: '14048806484', userId: 'me', vgEventId: '161613516', eventKey: ev.key, state: 'bought', reqStatus: 'BOUGHT' }],
            compares: Object.values(cmp()),
            lastSaleScan: { every: 30, here: true, holder: '', blockedUntil: Number(localStorage.getItem('__blocked') || 0), pausedUntil: 0, events: 0, list: JSON.parse(localStorage.getItem('__lsw') || '[]') },
            /* the "just sold" toasts: by viagogo ID, by tracked event, by name — and one of another event */
            lastSales: [
              { id: '3', vgKey: 'albaniavsbelarusnationsleague', vgEventId: '161613516', eventKey: null, title: 'Albania vs Belarus - Nations League', when: '', section: 'S205', row: '', tickets: 4, price: 100, currency: 'USD', firstSeen: Date.now() - 5 * 60000, lastSeen: Date.now() - 5 * 60000, seenCount: 1, seenBy: 'PC 1', code: '' },
              { id: '2', vgKey: 'albaniavsbelarusnationsleague', vgEventId: '', eventKey: ev.key, eventNum: 1, eventTitle: 'Shqiperi - Bjellorusi', title: 'Albania vs Belarus - Nations League', when: '', section: '106', row: '', tickets: 2, price: 60, currency: 'USD', firstSeen: Date.now() - 60 * 60000, lastSeen: Date.now() - 60 * 60000, seenCount: 1, seenBy: 'PC 1', code: 'E106' },
              { id: '1', vgKey: 'albaniavsbelarusnationsleague', vgEventId: '', eventKey: null, title: 'Albania vs Belarus - Nations League', when: 'Sat, 26 Sep', section: 'N102', row: '', tickets: 1, price: 45, currency: 'USD', firstSeen: Date.now() - 3 * 3600e3, lastSeen: Date.now() - 3 * 3600e3, seenCount: 1, seenBy: 'PC 2', code: '' },
              { id: '0', vgKey: 'albaniavsfinlandnationsleague', vgEventId: '', eventKey: null, title: 'Albania vs Finland - Nations League', when: '', section: 'S1', row: '', tickets: 1, price: 10, currency: 'USD', firstSeen: Date.now(), lastSeen: Date.now(), seenCount: 1, seenBy: 'PC 2', code: '' }
            ],
            fx: { day: '2026-09-17', rates: { USD: 83.36, RSD: 0.85 }, fetched: {}, manual: [] }
          } });
        }, 15);
      }
    },
    storage: { local: area, session: area, onChanged: { addListener() {} } }
  };
})();`;

const FILES = ['core/util.js', 'core/events.js', 'core/features.js', 'core/rules.js', 'core/registry.js', 'core/settings.js', 'core/profit.js', 'core/help.js',
  'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js', 'core/names.js', 'core/viagogo.js', 'core/layouts.js', 'core/listscan.js', 'core/pricewatch.js', 'core/market.js', 'core/team.js', 'core/face.js', 'core/score.js', 'core/lastsales.js', 'ui/components.js',
  'ui/lastsalewatch.js', 'content/sites/viagogo-event.js'];
/* like a content script at document_idle: after the page's own scripts, on every load */
const INJECT = STUB + '\nwindow.addEventListener("load", function () {\n' + FILES.map(f => fs.readFileSync(path.join(EXT, f), 'utf8')).join('\n;\n') + '\n});';

let failures = 0;
function expect(cond, label, extra) {
  console.log(cond ? '  ✓' : '  ✗', label, cond || extra === undefined ? '' : JSON.stringify(extra).slice(0, 700));
  if (!cond) failures++;
}
async function until(fn, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch (e) { /* the page is loading */ }
    await sleep(150);
  }
  return null;
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-event-'));
  const proc = spawn(findChrome(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--window-size=1440,900', '--lang=en-US'], { stdio: ['ignore', 'ignore', 'pipe'] });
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
  const tab = { errors: [], loads: 0 };
  b.on(msg => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      tab.errors.push((d.exception && d.exception.description) || d.text);
    } else if (msg.method === 'Page.loadEventFired') {
      tab.loads++;
    } else if (msg.method === 'Fetch.requestPaused') {
      const { requestId, request } = msg.params;
      const u = new URL(request.url);
      let body = null, type = 'text/plain';
      if (u.host === 'www.viagogo.com') { body = PAGE; type = 'text/html; charset=utf-8'; }
      else {
        const f = path.join(EXT, decodeURIComponent(u.pathname));
        if (f.startsWith(EXT) && fs.existsSync(f) && fs.statSync(f).isFile()) { body = fs.readFileSync(f); type = f.endsWith('.css') ? 'text/css' : f.endsWith('.png') ? 'image/png' : 'text/plain'; }
      }
      const done = body === null
        ? b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }, sessionId)
        : b.cmd('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body: Buffer.from(body).toString('base64') }, sessionId);
      done.catch(() => {});
    }
  });
  await b.cmd('Page.enable', {}, sessionId);
  await b.cmd('Runtime.enable', {}, sessionId);
  await b.cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await b.cmd('Page.addScriptToEvaluateOnNewDocument', { source: INJECT }, sessionId);
  await b.cmd('Fetch.enable', { patterns: [{ urlPattern: 'https://www.viagogo.com/*' }, { urlPattern: 'https://ext.local/*' }] }, sessionId);
  tab.eval = async expression => {
    const r = await b.cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };
  tab.go = async target => {
    await b.cmd('Page.navigate', { url: target }, sessionId);
    await until(() => tab.eval(`document.readyState === 'complete' && !!document.getElementById('sk-vg-drawer')`), 10000);
  };
  tab.reload = async () => {
    await b.cmd('Page.reload', {}, sessionId);
    await sleep(500);
    await until(() => tab.eval(`document.readyState === 'complete' && !!document.getElementById('sk-vg-drawer')`), 10000);
  };
  tab.shot = async name => {
    const r = await b.cmd('Page.captureScreenshot', { format: 'png' }, sessionId);
    const f = path.join(SHOTS, name);
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    return f;
  };
  return tab;
}

/* reading the drawer */
const D = `(() => { const h = document.getElementById('sk-vg-drawer'); return h && h.shadowRoot; })()`;
const sub = t => t.eval(`(${D} || { querySelector: () => null }).querySelector('.dr-sub')?.textContent || ''`);
const noticeText = t => t.eval(`(${D} || { querySelector: () => null }).querySelector('.dr-notice')?.textContent || ''`);
const clickButton = (t, re) => t.eval(`(() => { const b = [...${D}.querySelectorAll('button')].find(x => ${re}.test(x.textContent)); if (!b || b.disabled) return false; b.click(); return true; })()`);
const buttonState = (t, re) => t.eval(`(() => { const b = [...${D}.querySelectorAll('button')].find(x => ${re}.test(x.textContent)); return b ? { text: b.textContent, disabled: b.disabled } : null; })()`);
/* the drawer opens collapsed: every load has to open it before its body exists */
const openDrawer = async t => {
  await until(() => t.eval(`!!${D}`), 8000);
  await t.eval(`(() => { const b = [...${D}.querySelectorAll('button')].find(x => x.textContent === '\u25b4'); if (b) b.click(); return true; })()`);
  return until(() => t.eval(`!!${D}.querySelector('.dr-body')`), 5000);
};
const stored = t => t.eval(`JSON.parse(sessionStorage.getItem('seat-tracker:vg-event:161613516') || 'null')`);
const tableRows = t => t.eval(`[...${D}.querySelectorAll('.dr-table tr.sec')].map(tr => [...tr.children].filter(td => !td.classList.contains('dr-sec-score')).map(td => td.textContent.trim()))`);
/* the listing score's cells, by section */
const secScores = t => t.eval(`Object.fromEntries([...${D}.querySelectorAll('.dr-table tr.sec')].map(tr => [tr.children[0].querySelector('b').textContent, (tr.querySelector('.dr-sec-score') || {}).textContent]))`);

(async () => {
  const t0 = Date.now();
  const b = await launch();
  try {
    const t = await openTab(b);

    console.log('\n== one scan of the whole list');
    await t.go(url(1));
    const shut = await t.eval(`!${D}.querySelector('.dr-body') && !!${D}.querySelector('.dr-bar')`);
    expect(shut === true, 'the drawer is closed on a fresh page, even though an earlier visit left it open', shut);
    const closedButtons = await t.eval(`[...${D}.querySelectorAll('.dr-bar button')].map(b => b.textContent)`);
    expect(JSON.stringify(closedButtons) === JSON.stringify(['Scan', 'Sell', '\u25b4']), 'closed, the header has only Scan, Sell and the arrow', closedButtons);
    const opened = await t.eval(`(() => { const o = []; const real = window.open; window.open = (u, w) => { o.push([u, w]); return null; }; [...${D}.querySelectorAll('.dr-bar button')].find(b => b.textContent === 'Sell').click(); window.open = real; return o; })()`);
    expect(opened.length === 1 && opened[0][0] === 'https://www.viagogo.com/ww/Secure/Pipeline/Sell/Initialise?EventID=161613516' && opened[0][1] === '_blank',
      'Sell opens viagogo\'s sell page for this event in a new tab', opened);
    const remembered = await t.eval(`${D}.querySelector('#sk-vg-sort') ? 'open' : 'closed'`);
    expect(remembered === 'closed', 'nothing of the body is drawn while it is closed');
    expect(await openDrawer(t), 'the drawer starts collapsed and opens when its arrow is pressed');
    const saved = await t.eval(`(async () => JSON.stringify((await chrome.storage.local.get('ui')).ui.vgDrawer))()`);
    expect(!/\"open\"/.test(saved), 'and being open is never written down, so the next page starts closed again', saved);
    const kept = await t.eval(`(() => { const b = [...${D}.querySelectorAll('button')].find(x => x.textContent === '\u25be'); if (b) b.click(); return !${D}.querySelector('.dr-body'); })()`);
    expect(kept === true, 'and closes again');
    await openDrawer(t);
    expect(/Nothing scanned yet/.test(await sub(t)), 'the drawer opens on the event page, empty');
    expect(!(await buttonState(t, /^Scan (section|whole event|[A-Z]\d)/)), 'no section or whole-event buttons any more');

    /* the scope next to Scan (docs/plans/listing-scans.md 5.4) */
    const scopeSel = () => t.eval(`(() => { const s = ${D}.querySelector('.dr-bar select.dr-scope'); return s ? { value: s.value, disabled: s.disabled, options: [...s.options].map(o => o.textContent) } : null; })()`);
    const tracked0 = await until(async () => { const s = await scopeSel(); return s && s.value === 'event' ? s : null; }, 4000);
    expect(!!tracked0 && tracked0.options.join('|') === 'Event default: Everything|Everything|Sectors with listings|Tribunes with listings|Pick sectors…',
      'a tracked event: the scope says the event\'s default, and offers the others', tracked0);
    await t.eval(`__pickSection('1844533'); true`);
    const onPage = await until(async () => { const s = await scopeSel(); return s && s.value === 'page' ? s : null; }, 4000);
    expect(!!onPage && onPage.options.includes('This page\'s 1 section') && !(await buttonState(t, /^Scan$/)).disabled,
      'a section picked on the map: Scan stays on, and scans this page\'s section (D32)', onPage);
    await t.eval(`__pickSection(''); true`);
    expect(!!(await until(async () => { const s = await scopeSel(); return s && s.value === 'event' && !s.options.some(o => /This page/.test(o)); }, 4000)), 'none picked: back to the event\'s default');

    const loadsBefore = t.loads;
    const started = Date.now();
    await clickButton(t, /^Scan$/);
    expect(await until(async () => /Scanning · "Show more" pressed/.test(await sub(t)), 5000), 'progress shows how many times "Show more" was pressed');
    expect(!!(await until(async () => /Scanned: 22 listings in 5 sections/.test(await noticeText(t)), 60000)), 'Scan loads the whole list: 22 listings in 5 sections', await noticeText(t));
    console.log(`   scan took ${Math.round((Date.now() - started) / 100) / 10} s`);
    expect(t.loads === loadsBefore, 'no page reloads during the scan', t.loads - loadsBefore);
    expect(!(await t.eval(`[...document.querySelectorAll('#listings-container button')].some(b => /show more/i.test(b.textContent))`)), '"Show more" is gone at the end');
    expect((await t.eval('location.search')).includes('sections=&'), 'the address is untouched');

    let st = await stored(t);
    expect(!!st && Object.keys(st.sections).length === 5 && st.scan.complete, 'all 5 sections are kept, marked complete', st && Object.keys(st.sections));
    expect(!!st && st.sections['1844533'].rows.map(r => r.id).join(',') === '900040,900041', 'S202 has only its own 2 listings', st && st.sections['1844533']);
    expect(!!st && st.sections['1844501'].rows.length === 12 && st.sections['1844530'].rows.length === 2, 'E106 has 12 (11 others + yours), E210 has 2', st && Object.fromEntries(Object.values(st.sections).map(s => [s.label, s.rows.length])));
    expect(!!st && Object.keys(st.own).sort().join(',') === '13981313702,13988951528,14048806484', 'your 3 listings are recognised from "Your listing"', st && Object.keys(st.own));

    const firstStored = await until(async () => /Stored for the team/.test(await noticeText(t)) ? await noticeText(t) : null, 6000);
    expect(firstStored === 'Scanned: 22 listings in 5 sections. Stored for the team.' && (await t.eval('window.__gates || []')).join() === '161613516',
      'a complete scan pressed by hand is stored for the team (D11), the event held for the team while it ran', firstStored || await noticeText(t));
    expect(!!(await until(async () => { const h = await t.eval('window.__holds || []'); return h.length === 1 && h[0].until === null; }, 3000)), 'and let go once stored');
    const sentLayout = await t.eval('(window.__layouts || [])[0] || null');
    expect(!!sentLayout && sentLayout.market === 'viagogo' && sentLayout.eventId === '161613516' && sentLayout.eventKey === 'ebileta:2153' && sentLayout.layout.sections.length === 5
      && /^h:/.test(sentLayout.layout.layoutId) && (await t.eval('(window.__layouts || []).length')) === 1,
      'the page\'s map was sent once as the event\'s layout, keyed by its sections (no map number on the page, T3)', sentLayout);

    const rows = await tableRows(t);
    const row = label => rows.find(r => r[0].startsWith(label)) || [];
    const e101 = row('E101');
    expect(e101[1] === '1/3' && e101[2] === '$16.00' && e101[3] === '18 (6)' && e101[4] === '3rd of 3' && e101[5] === '+$2.00' && e101[6] === '58' && /L/.test(e101[7]) && e101[8] === 'You$50.00',
      'E101: 1 of 3 listings, cheapest shown $16, 18 tickets (6 yours), 3rd of 3, +$2.00, 58 free on eBileta, profit, and the $50 you really set', e101);
    const n102 = row('N102');
    expect(n102[4] === '1st of 3' && n102[5] === '−$3.00' && n102[8] === '—',
      'N102: yours $20 is the cheapest of 3 and $3 under the next seller, no real price read for it', n102);
    const green = await t.eval(`(() => { const tr = [...${D}.querySelectorAll('.dr-table tr.sec')].find(x => x.textContent.startsWith('N102')); return tr && tr.querySelector('td.gap') ? tr.querySelector('td.gap').className : null; })()`);
    expect(green === 'n gap g-ok', 'being under the next seller is shown in green', green);
    const s202 = row('S202');
    expect(s202[1] === '2' && s202[3] === '12' && s202[4] === '—' && s202[5] === '—' && /only us/.test(s202[0]) && s202[8] === 'Ana Krasniqi$88.00Ana Krasniqi$92.00',
      'S202: both listings are Ana\'s, so it is "only us", with the prices she really set', s202);
    const gapClass = await t.eval(`(() => { const tr = [...${D}.querySelectorAll('.dr-table tr.sec')].find(x => x.textContent.startsWith('E101')); return tr && tr.querySelector('td.gap') ? tr.querySelector('td.gap').className : null; })()`);
    expect(gapClass === 'n gap g-bad', 'the gap is coloured red: $2 above a $16 cheapest is 12% above it', gapClass);
    const teamOnly = await t.eval(`${D}.querySelectorAll('.dr-table tr.k-teamonly').length`);
    expect(teamOnly === 1, 'one section is marked as the team\'s alone', teamOnly);
    expect(await t.eval(`${D}.querySelector('#sk-vg-sort').value`) === 'gap', 'the sorting from the earlier visit is kept, only the open state is not');
    const tiles = await t.eval(`${D}.querySelector('.dr-tiles').innerText`);
    expect(/^5\s/.test(tiles) && /1 \/ 3/.test(tiles), 'totals: 5 sections with listings, cheapest in 1 of the 3 sections you list in', tiles);
    const labels = await t.eval(`[...${D}.querySelectorAll('.dr-stats .dr-chart text.lab')].map(x => x.textContent)`);
    expect(labels.length === 5, 'the overview graph has a row for each of the 5 sections', labels);

    /* the listing score (docs/plans/listing-score.md): the tracked event's price list is the face value */
    const scoreLine = await t.eval(`(${D}.querySelector('.dr-score-line') || {}).textContent || ''`);
    expect(/^Score \d+/.test(scoreLine) && /best E1\d\d|best N102/.test(scoreLine) && /3 of 5 sections priced/.test(scoreLine),
      'the Listings tab starts with the event\'s score, its best sections and how many are priced', scoreLine);
    const marginLineOf = () => t.eval(`(() => { const l = ${D}.querySelector('.dr-margin-line'); return l ? { text: l.textContent, box: (l.querySelector('input') || {}).value, auto: [...l.querySelectorAll('button')].some(b => b.textContent === 'Auto') } : null; })()`);
    const marginLine = await marginLineOf();
    expect(!!marginLine && marginLine.text === 'Margin % (default) · viagogo cut 10%' && marginLine.box === '25' && !marginLine.auto,
      'none of your listings in the scan fits (gaps of 178% and 456% are noise): the default margin, 25%, in a box, said so', marginLine);
    const marginBoxWidth = await t.eval(`${D}.querySelector('.dr-margin-input').getBoundingClientRect().width`);
    expect(marginBoxWidth > 0 && marginBoxWidth <= 56, 'the margin box is no wider than 56px', marginBoxWidth);
    const secs = await secScores(t);
    /* E101 at the default 25% margin: $16 at the 25th percentile is listed at $16 × 1.25 = $20 and sells for $18.00; face 1,045 L is $12.54:
       x1.435 → base 62, profit $5.46 −6, 18 tickets no war +5: 61 */
    expect(secs.E101 === '61' && secs.S202 === '—' && secs.E210 === '—' && /^\d+/.test(secs.N102) && /^\d+/.test(secs.E106),
      'each section shows its score: E101 61; S202 and E210 have no price, so none', secs);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    const mults = await until(() => t.eval(`(() => { const d = ${D}.querySelector('.dr-detail'); return d && [...d.querySelectorAll('.dr-list li .dr-mult')].map(x => x.textContent); })()`), 3000);
    expect(!!mults && mults.length === 3 && mults.every(x => /^x1\.\d \(\$\d+\.\d\d\)$/.test(x)) && mults[0] === 'x1.4 ($20.00)',
      'each listing of E101 shows its multiplier, then what it is listed at: $16 + 25% margin = ($20.00)', mults);
    const multTip = await t.eval(`(() => { const d = ${D}.querySelector('.dr-detail .dr-list li .dr-mult'); return d && d.title; })()`);
    expect(!!multTip && multTip.split('\n')[0] === '$16.00 shown + 25% margin = $20.00 listed' && multTip.split('\n')[1] === 'less viagogo\'s 10% cut = $18.00 to the seller'
      && /^÷ face 1,045 L \(\$12\.54\) = x1\.4$/.test(multTip.split('\n')[2]) && /Score 61/.test(multTip) && /Margin 25% \(default\)/.test(multTip),
      'its tooltip says how the multiplier is made: shown + margin = listed, less the cut, ÷ the face value; then the score and the margin', multTip);
    const why = await t.eval(`(() => { const w = ${D}.querySelector('.dr-detail .dr-score-why'); return w && w.innerText.replace(/\\s+/g, ' '); })()`);
    expect(!!why && /Score 61/.test(why) && /x1\.4/.test(why) && /base 62/.test(why) && /profit −6/.test(why) && /demand 0/.test(why) && /competition \+5/.test(why) && /face 1,045 L/.test(why)
      && /Price 1,045 L/.test(why), 'and how its score is made: the multiplier, its base, each adjustment, the face value and the section\'s known price as a label', why);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);
    /* the margin box: 30% kept on this PC beats the default, and Auto lets it go */
    await t.eval(`(() => { const i = ${D}.querySelector('.dr-margin-input'); i.value = '30'; i.dispatchEvent(new Event('change')); return true; })()`);
    const setLine = await until(async () => { const l = await marginLineOf(); return l && /set on this PC/.test(l.text) ? l : null; }, 3000);
    expect(!!setLine && setLine.box === '30' && setLine.auto && setLine.text === 'Margin % · set on this PC · viagogo cut 10% Auto', 'a margin typed in the box is kept on this PC and said so, with Auto beside it', setLine);
    const keptMargin = await t.eval('window.__kept().ui.vgMargin');
    expect(keptMargin === 0.3, 'kept in chrome.storage for every event', keptMargin);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    const mults30 = await until(() => t.eval(`(() => { const d = ${D}.querySelector('.dr-detail'); return d && [...d.querySelectorAll('.dr-list li .dr-mult')].map(x => x.textContent); })()`), 3000);
    expect(!!mults30 && mults30[0] === 'x1.5 ($20.80)', 'the listings follow it: $16 + 30% = $20.80, x1.5', mults30);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);
    await clickButton(t, /^Auto$/);
    const autoLine = await until(async () => { const l = await marginLineOf(); return l && /\(default\)/.test(l.text) ? l : null; }, 3000);
    expect(!!autoLine && autoLine.box === '25' && !autoLine.auto && (await t.eval('window.__kept().ui.vgMargin')) === undefined, 'Auto lets it go: the default again, nothing kept', autoLine);
    await t.eval(`(() => { const i = ${D}.querySelector('.dr-margin-input'); i.value = '25'; i.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(300);
    expect((await t.eval('window.__kept().ui.vgMargin')) === undefined && !(await marginLineOf()).auto, 'typing the margin already in use keeps nothing either');
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('S202')).click(); return true; })()`);
    const noFace = await until(() => t.eval(`(() => { const d = ${D}.querySelector('.dr-detail'); return d && [...d.querySelectorAll('.dr-list li .dr-mult')].map(x => x.textContent); })()`), 3000);
    expect(!!noFace && noFace.length === 2 && noFace.every(x => /^— \(\$\d+\.\d\d\)$/.test(x)), 'a section with no face value shows — for its listings, and what each is listed at', noFace);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('S202')).click(); return true; })()`);
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);

    /* the Score filter and the Best score sort */
    const scoreChip = n => t.eval(`(() => { const b = [...${D}.querySelectorAll('.dr-scorechips button')].find(x => x.textContent === '${n}'); if (!b) return false; b.click(); return true; })()`);
    const scoreLabels = await t.eval(`(() => { const g = ${D}.querySelector('.dr-scorechips'); return g && [...g.children].map(x => x.textContent); })()`);
    expect(JSON.stringify(scoreLabels) === '["Score","Any","50+","80+","90+"]', 'Score chips: Any, 50+, 80+, 90+', scoreLabels);
    await scoreChip('80+');
    const at80 = await until(async () => { const s = await secScores(t); return Object.keys(s).length && !('E101' in s) ? s : null; }, 3000);
    expect(!!at80 && Object.values(at80).length > 0 && Object.values(at80).every(v => parseInt(v, 10) >= 80), '80+ leaves only the sections scoring 80 or more: E101 (56) goes', at80);
    await scoreChip('Any');
    expect(await until(async () => (await tableRows(t)).length === 5, 3000), 'Any brings every section back, those with no score too');
    const sortTo = v => t.eval(`(() => { const s = ${D}.querySelector('#sk-vg-sort'); s.value = '${v}'; s.dispatchEvent(new Event('change')); return true; })()`);
    await sortTo('score');
    const byScore = await until(async () => { const s = await secScores(t); const v = Object.values(s); return v.length === 5 && v[3] === '—' ? Object.entries(s) : null; }, 3000);
    const nums = (byScore || []).slice(0, 3).map(([, v]) => parseInt(v, 10));
    expect(!!byScore && nums.every((n, i) => !i || n <= nums[i - 1]) && byScore[3][1] === '—' && byScore[4][1] === '—',
      'Sort: best score puts the best section first and the unscored last', byScore);
    await sortTo('gap');
    await until(async () => (await tableRows(t)).length === 5, 3000);

    /* the prices panel (docs/plans/listing-score.md 6, 15.3): every section with listings, the price in use in
       its box, its known prices as labels; Use here keeps what differs; Save for team, on an event with a ticket
       site, keeps the team's price per viagogo section, and a box put back to the automatic price drops it */
    const ppPriceLine = () => t.eval(`(${D}.querySelector('.dr-score-line') || {}).textContent || ''`);
    const ppBoxes = () => t.eval(`[...${D}.querySelectorAll('.dr-prices-row input')].map(i => i.value)`);
    const ppWhy = () => t.eval(`[...${D}.querySelectorAll('.dr-prices-why')].map(x => x.textContent.split(' · ')[1])`);
    const ppType = (label, v) => t.eval(`(() => { const i = ${D}.querySelector('.dr-prices-row input[aria-label="Face value of ${label}"]'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); return true; })()`);
    expect(await clickButton(t, /^Add prices$/), 'the score line offers Add prices while sections have no face value');
    const ppPRows = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-prices-panel'); return p && [...p.querySelectorAll('.dr-prices-row b')].map(x => x.textContent); })()`), 3000);
    expect(JSON.stringify(ppPRows) === '["E101","E106","E210","N102","S202"]', 'the panel has a row for every section with listings, priced or not', ppPRows);
    expect(JSON.stringify(await ppBoxes()) === '["1045","1045","","545",""]', 'each box holds the price the score uses: the price list\'s; none for E210 and S202', await ppBoxes());
    const ppLabels = await t.eval(`[...${D}.querySelectorAll('.dr-prices-row')].map(li => [...li.querySelectorAll('.dr-price-label')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')).join(','))`);
    expect(JSON.stringify(ppLabels) === '["1,045 L*","1,045 L*","","545 L*",""]', 'a section\'s known prices are labels, the one in its box marked', ppLabels);
    expect(JSON.stringify(await ppWhy()) === '["automatic","automatic","no price","automatic","no price"]', 'and each row says where its price comes from', await ppWhy());
    expect(await t.eval(`${D}.querySelector('.dr-prices-panel select').value`) === 'ALL', 'in the currency of the event\'s price list');
    await t.eval(`(() => { const a = ${D}.querySelector('.dr-prices-paste'); a.value = 'S202 4500, E210: 3.000, ZZZ 9'; a.dispatchEvent(new Event('input')); return true; })()`);
    await clickButton(t, /^Fill$/);
    const ppFilled = await until(async () => { const v = await ppBoxes(); return v[2] && v[4] ? v : null; }, 3000);
    expect(JSON.stringify(ppFilled) === '["1045","1045","3000","545","4500"]', 'Fill puts each pasted price in its section\'s box', ppFilled);
    const ppUnknownLine = await t.eval(`(${D}.querySelector('.dr-prices-unknown') || {}).textContent || ''`);
    expect(/Not on this page: ZZZ/.test(ppUnknownLine), 'and says which pasted names it did not use', ppUnknownLine);
    await clickButton(t, /^Use here$/);
    const ppHere = await until(async () => { const k = await t.eval('window.__kept()'); return (k.ui && k.ui.vgPrices && k.ui.vgPrices['161613516']) || null; }, 3000);
    expect(!!ppHere && ppHere.currency === 'ALL' && JSON.stringify(ppHere.prices) === '{"E210":3000,"S202":4500}' && ppHere.until > Date.now(),
      'Use here keeps on this PC, for this viagogo event, only the prices that differ from the automatic ones', ppHere);
    const ppHereScores = await until(async () => { const s = await secScores(t); return /^\d/.test(s.S202 || '') && /^\d/.test(s.E210 || '') ? s : null; }, 3000);
    expect(!!ppHereScores, 'and the score uses them at once: S202 and E210 are scored', ppHereScores || await secScores(t));
    expect(/5 of 5 sections priced/.test(await ppPriceLine()), 'every section is priced now', await ppPriceLine());
    expect(JSON.stringify(await ppWhy()) === '["automatic","automatic","kept on this PC","automatic","kept on this PC"]', 'the rows say which prices are kept on this PC', await ppWhy());
    /* E101's price changed, then Save for team */
    await ppType('E101', '1200');
    await clickButton(t, /^Save for team$/);
    const ppPair = await until(() => t.eval(`(() => { const a = ${D}.querySelector('.dr-prices-ask'); return a && a.innerText.replace(/\\s+/g, ' '); })()`), 3000);
    expect(!!ppPair && /Yes, it's #1 Shqiperi - Bjellorusi/.test(ppPair) && /No, a new event/.test(ppPair), 'the event is only guessed: Save for team asks the pairing question first', ppPair);
    expect(!(await t.eval('window.__teamFaces || window.__teamPrices || null')), 'and saves nothing before the answer');
    const ppEvSentBefore = (await t.eval('window.__evSent || []')).length;
    await clickButton(t, /^Yes, it's #1/);
    const ppTeamSent = await until(() => t.eval('(window.__teamFaces || [])[0] || null'), 4000);
    const ppLinkSent = (await t.eval('window.__evSent || []')).slice(ppEvSentBefore);
    expect(ppLinkSent.length === 1 && ppLinkSent[0].type === 'updateEventInfo' && ppLinkSent[0].key === 'ebileta:2153' && ppLinkSent[0].fields.viagogo.some(x => /161613516/.test(x)),
      'Yes links this page to the event…', ppLinkSent);
    expect(!!ppTeamSent && ppTeamSent.eventKey === 'ebileta:2153' && ppTeamSent.vgEventId === '161613516' && ppTeamSent.currency === 'ALL'
      && JSON.stringify(ppTeamSent.faces) === '[{"label":"E101","amount":1200},{"label":"E210","amount":3000},{"label":"S202","amount":4500}]',
      '…then keeps the team\'s price per viagogo section: the one changed, and the two kept on this PC', ppTeamSent);
    expect(!(await t.eval('window.__teamPrices || null')), 'an event with a ticket site: the price list is left alone');
    const ppTeamNote = await until(async () => /^3 prices saved for the team\./.test(await noticeText(t)) ? await noticeText(t) : null, 4000);
    expect(!!ppTeamNote, 'and says so', await noticeText(t));
    const ppHereGone = await until(async () => { const k = await t.eval('window.__kept()'); return k.ui && k.ui.vgPrices && k.ui.vgPrices['161613516'] ? null : true; }, 3000);
    expect(!!ppHereGone && !(await t.eval(`!!${D}.querySelector('.dr-prices-panel')`)), 'the prices kept on this PC go once the team has them, and the panel closes');
    expect(await until(async () => /5 of 5 sections priced/.test(await ppPriceLine()), 3000), 'the team\'s prices score every section', await ppPriceLine());
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    const ppE101 = await until(() => t.eval(`(() => { const w = ${D}.querySelector('.dr-detail .dr-score-why'); return w && w.innerText.replace(/\\s+/g, ' '); })()`), 3000);
    expect(!!ppE101 && /face 1,200 L \(the team's\)/.test(ppE101) && /Price 1,045 L/.test(ppE101), 'E101 is scored with the team\'s price, its known price beside it as a label', ppE101);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);
    /* every section priced: the button says Prices; a box put back to the automatic price drops the team's */
    expect(await clickButton(t, /^Prices$/), 'with every section priced the score line offers Prices');
    const ppTeamBoxes = await until(async () => { const v = await ppBoxes(); return v.length === 5 ? v : null; }, 3000);
    expect(JSON.stringify(ppTeamBoxes) === '["1200","1045","3000","545","4500"]', 'the boxes hold the team\'s prices', ppTeamBoxes);
    expect(JSON.stringify(await ppWhy()) === '["the team\'s","automatic","the team\'s","automatic","the team\'s"]', 'and say so', await ppWhy());
    await t.eval(`(() => { const li = [...${D}.querySelectorAll('.dr-prices-row')].find(x => x.querySelector('b').textContent === 'E101'); li.querySelector('.dr-price-label').click(); return true; })()`);
    expect(await until(async () => (await ppBoxes())[0] === '1045', 3000), 'clicking E101\'s known price puts it in the box', await ppBoxes());
    await ppType('E210', '');
    await ppType('S202', '');
    await clickButton(t, /^Save for team$/);
    await until(() => t.eval(`!!${D}.querySelector('.dr-prices-ask')`), 3000);
    await clickButton(t, /^Yes, it's #1/);
    const ppBack = await until(() => t.eval('(window.__teamFaces || [])[1] || null'), 4000);
    expect(!!ppBack && JSON.stringify(ppBack.faces) === '[{"label":"E101","amount":null},{"label":"E210","amount":null},{"label":"S202","amount":null}]',
      'a box back at the automatic price, or emptied, drops the team\'s price for that section', ppBack);
    expect(!!(await until(async () => /3 sections back to the automatic price/.test(await noticeText(t)), 3000)), 'and says so', await noticeText(t));
    expect(await until(async () => /3 of 5 sections priced/.test(await ppPriceLine()), 3000), 'back to 3 of 5 priced', await ppPriceLine());
    await t.eval('window.__evSent = []; window.__teamFaces = []; true');

    /* the search box over the table: sections by name, and by listing ID */
    const search = v => t.eval(`(() => { const i = ${D}.querySelector('.dr-search'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); return true; })()`);
    await search('E1');
    let found = await tableRows(t);
    expect(found.length === 2 && found.every(r => r[0].startsWith('E1')), 'typing "E1" leaves only E101 and E106', found.map(r => r[0]));
    const graphed = await t.eval(`[...${D}.querySelectorAll('.dr-stats .dr-chart text.lab')].map(x => x.textContent)`);
    expect(graphed.length === 2, 'and the overview graph follows the search', graphed);
    await search('14048806484');
    found = await tableRows(t);
    expect(found.length === 1 && found[0][0].startsWith('N102'), 'a listing ID finds the section it is in', found.map(r => r[0]));
    await search('zzz');
    const none = await t.eval(`(() => { const p = ${D}.querySelector('.dr-empty'); return p && p.textContent; })()`);
    expect(/No scanned section matches "zzz"/.test(none || ''), 'and nothing matching says so', none);
    await search('');
    expect((await tableRows(t)).length === 5, 'clearing it brings all 5 sections back');

    /* only instant download: E106's four, and N102's listing of yours whose request is Bought */
    const instant = on => t.eval(`(() => { const l = [...${D}.querySelectorAll('.dr-controls label')].find(x => /Only instant download/.test(x.textContent)); const i = l.querySelector('input'); if (i.checked !== ${on}) i.click(); return true; })()`);
    await instant(true);
    const count = await until(() => t.eval(`(() => { const c = ${D}.querySelector('.dr-instant'); return c && c.textContent; })()`), 3000);
    const instantRows = await tableRows(t);
    const instantTiles = await t.eval(`${D}.querySelector('.dr-tiles').innerText`);
    const instantNames = instantRows.map(r => (/^[A-Z]\d+/.exec(r[0]) || [''])[0]).sort().join(',');
    expect(instantNames === 'E106,N102' && /^5 listings · 30 tickets instant download or bought, of \d+ · \d+$/.test(count || '')
      && /^2\s/.test(instantTiles), '"Only instant download" leaves E106\'s four and your Bought one in N102: 5 listings · 30 tickets', { rows: instantNames, count });
    console.log('   screenshot:', await t.shot('viagogo-event-instant.png'));
    await instant(false);
    await until(() => t.eval(`!${D}.querySelector('.dr-instant')`), 3000);
    expect((await tableRows(t)).length === 5, 'and switching it off brings every section back, without the count');

    /* by price: every listing of every section in one list, cheapest first, by tickets wanted */
    const layout = name => t.eval(`(() => { [...${D}.querySelectorAll('.dr-layout button')].find(b => b.textContent === '${name}').click(); return true; })()`);
    const priceRows = () => t.eval(`[...${D}.querySelectorAll('.dr-prices tbody tr')].map(tr => [...tr.children].filter(td => !td.classList.contains('dr-mult')).map(td => td.textContent))`);
    await layout('By price');
    const pr = await until(async () => { const r = await priceRows(); return r.length ? r : null; }, 3000);
    const prices = (pr || []).map(r => Number(r[1].replace(/[^0-9.]/g, '')));
    expect(pr && pr.length === 22 && prices.every((p, i) => !i || p >= prices[i - 1]) && pr[0][1] === '$16.00'
      && !(await t.eval(`!!${D}.querySelector('#sk-vg-sort')`)),
      'By price: all 22 listings of the 5 sections in one list, cheapest first, no section sort', pr && pr.slice(0, 3));
    expect(pr && pr.some(r => r[2] === 'E101' && /yours/.test(r[5])), 'your listings are marked in it');
    const multCol = await t.eval(`[...${D}.querySelectorAll('.dr-prices tbody tr')].map(tr => [tr.children[3].textContent, (tr.querySelector('.dr-mult') || {}).textContent])`);
    expect(multCol.length === 22 && multCol.every(([sec, m]) => (['S202', 'E210'].includes(sec) ? /^— \(/.test(m) : /^x\d.* \(\$\d/.test(m))),
      'By price: every listing shows its multiplier, — where its section has no face value', multCol.slice(0, 6));
    const qty = n => t.eval(`(() => { [...${D}.querySelectorAll('.dr-qty button')].find(b => b.textContent === '${n}').click(); return true; })()`);
    await qty('2');
    const two = await until(() => t.eval(`(() => { const c = ${D}.querySelector('.dr-qty-count'); return c && c.textContent; })()`), 3000);
    expect(/^22 listings sell 2 tickets · from \$16\.00$/.test(two || ''), '2 tickets: every "1 - 6 together" listing sells 2', two);
    console.log('   screenshot:', await t.shot('viagogo-event-byprice.png'));
    await qty('7');
    const seven = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-empty'); return p && p.textContent; })()`), 3000);
    expect(/No listing sells 7 tickets/.test(seven || ''), '7 tickets: none of them goes above 6', seven);
    const order = await t.eval(`[...${D}.querySelectorAll('.dr-qty:not(.dr-stands):not(.dr-groups):not(.dr-diff-kinds):not(.dr-scorechips) button')].map(b => b.textContent)`);
    expect(JSON.stringify(order) === '["Any","Single","1","2","3","4","5","6","7","8","9","10","10+"]', 'the chips: Any, Single, 1 to 10, then 10+', order);
    await qty('Single');
    const single = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-empty'); return p && /single/.test(p.textContent) ? p.textContent : null; })()`), 3000);
    expect(/No listing is a single ticket/.test(single || ''), 'Single: a "1 - 6 together" listing is not a single ticket', single);
    await qty('10+');
    const over = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-empty'); return p && /more than 10/.test(p.textContent) ? p.textContent : null; })()`), 3000);
    expect(/No listing sells more than 10 tickets/.test(over || ''), '10+: none of them sells more than 6', over);
    await qty('Any');

    /* the tracked event's sector prices, as chips under the ticket chips */
    const chips = await until(() => t.eval(`(() => { const g = ${D}.querySelector('.dr-groups'); return g && [...g.children].map(x => x.textContent); })()`), 3000);
    expect(JSON.stringify(chips) === '["Sector price · L","All","545","1,045","No price"]',
      'sector prices from the tracked event: All, then cheapest first, then the sections with none', chips);
    const chip = n => t.eval(`(() => { [...${D}.querySelectorAll('.dr-groups button')].find(b => b.textContent === '${n}').click(); return true; })()`);
    await chip('1,045');
    const at = await until(async () => { const r = await priceRows(); return r.length && r.length < 22 ? r : null; }, 3000);
    expect(!!at && at.every(r => ['E101', 'E106'].includes(r[2])) && at.some(r => r[2] === 'E101') && at.some(r => r[2] === 'E106'),
      '1,045: only the listings of E101 and E106, the two sectors at that price', at && at.map(r => r[2]));
    console.log('   screenshot:', await t.shot('viagogo-event-sectorprice.png'));
    await chip('All');
    expect(await until(async () => (await priceRows()).length === 22, 3000), 'All brings every listing back');
    await layout('By section');
    expect((await tableRows(t)).length === 5, 'and By section brings the section table back');

    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E106')).click(); return true; })()`);
    const detail = await until(() => t.eval(`(() => { const d = ${D}.querySelector('.dr-detail'); return d && d.innerText; })()`), 3000);
    const dots = await t.eval(`${D}.querySelectorAll('.dr-detail .dr-chart circle').length`);
    expect(!!detail && detail.includes('Your listing 13988951528') && dots === 12, 'clicking E106 shows its graph (12 dots) and every listing, yours marked', { dots });
    console.log('   screenshot:', await t.shot('viagogo-event-drawer.png'));

    await t.eval(`(() => { const rows = [...${D}.querySelectorAll('.dr-table tr.sec')]; rows.find(tr => tr.textContent.startsWith('E106')).click(); return true; })()`);
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('S202')).click(); return true; })()`);
    const mate = await until(() => t.eval(`(() => { const d = ${D}.querySelector('.dr-detail'); return d && d.innerText; })()`), 3000);
    expect(!!mate && /Ana Krasniqi's listing · \$88\.00 set/.test(mate) && /Ana Krasniqi's listing · \$92\.00 set/.test(mate),
      'both S202 rows are named as Ana\'s, matched by the tickets left', mate && mate.slice(0, 200));
    const told = await buttonState(t, /tell the team/i);
    expect(!!told && !told.disabled && /only us here/i.test(told.text), 'and it offers to tell the team, since only the team is here', told);
    await clickButton(t, /tell the team/i);
    const composer = await until(() => t.eval(`(() => { const box = ${D}.querySelector('.msg-box textarea'); return box && box.value; })()`), 3000);
    expect(!!composer && /S202: only our listings/.test(composer) && /Ana Krasniqi \$88\.00/.test(composer),
      'the message is written for you, with the section and what the team set', composer);
    const sent = await t.eval(`(() => { const b = [...${D}.querySelectorAll('.msg-box button')].find(x => /send/i.test(x.textContent)); if (!b) return 'no button'; b.click(); return 'clicked'; })()`);
    const msg = await until(() => t.eval(`(window.__sent || [])[0] || null`), 4000);
    expect(!!msg && msg.type === 'notifyTeam' && /S202/.test(msg.text) && msg.eventKey === 'ebileta:2153' && msg.to.join() === 'u2',
      'pressing send asks the service worker to tell Ana, and nothing is sent before that', { sent, msg });

    /* E101 opened: beside the graph, your price — the gap taken off your real price, and the calculator */
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('S202')).click(); return true; })()`);
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    const side = await until(() => t.eval(`(() => { const m = ${D}.querySelector('.dr-detail .dr-detail-grid > .dr-money'); return m ? { text: m.innerText.replace(/\\s+/g, ' '), calc: m.querySelector('.calc input') && m.querySelector('.calc input').value } : null; })()`), 3000);
    expect(!!side && /Your real price \$50\.00 − \$2\.00 = \$48\.00/.test(side.text) && side.calc === '50',
      'E101 shows its money beside the graph: $2 above the cheapest other, so $50 − $2 = $48, and the calculator starts at the $50 you set', side);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-money button')].find(b => /^Try /.test(b.textContent)).click(); return true; })()`);
    const tried = await t.eval(`(() => { const m = ${D}.querySelector('.dr-money'); return { v: m.querySelector('.calc input').value, out: m.querySelector('.calc-out').innerText }; })()`);
    expect(tried.v === '48' && /L/.test(tried.out), '"Try $48.00" puts it in the calculator, which works out what $48 would earn', tried);
    const side2 = await t.eval(`(() => { const g = ${D}.querySelector('.dr-detail-grid'); const a = g.children[0].getBoundingClientRect(), b = g.children[1].getBoundingClientRect(); return { beside: b.left >= a.right - 1 && Math.abs(b.top - a.top) < 4 }; })()`);
    expect(side2.beside, 'side by side with the graph and the listings', side2);
    console.log('   screenshot:', await t.shot('viagogo-event-money.png'));

    console.log('\n== stands (eBileta at Air Albania)');
    const standChip = n => t.eval(`(() => { const b = [...${D}.querySelectorAll('.dr-stands button')].find(x => x.textContent === '${n}'); if (!b) return false; b.click(); return true; })()`);
    const standLabels = await until(() => t.eval(`(() => { const g = ${D}.querySelector('.dr-stands'); return g && [...g.children].map(x => x.textContent); })()`), 3000);
    expect(JSON.stringify(standLabels) === '["Stand","All","N","E","S","V","W","Corners"]', 'a tracked eBileta event gets stand chips: N, E, S, V, W and the corners', standLabels);
    await standChip('Corners');
    let standRows = await until(async () => { const r = await tableRows(t); return r.length === 3 ? r : null; }, 3000);
    expect(!!standRows && standRows.map(r => r[0].slice(0, 4)).sort().join() === 'E101,E210,S202', 'Corners: E101, E210 and S202 — the corners among the 5', standRows && standRows.map(r => r[0]));
    await standChip('N');
    standRows = await until(async () => { const r = await tableRows(t); return r.length === 4 ? r : null; }, 3000);
    expect(!!standRows && standRows.some(r => r[0].startsWith('N102')), 'N on as well adds N102: several stands at once', standRows && standRows.map(r => r[0]));
    await layout('By price');
    const standPrices = await until(async () => { const r = await priceRows(); return r.length ? r : null; }, 3000);
    expect(!!standPrices && standPrices.every(r => ['E101', 'E210', 'S202', 'N102'].includes(r[2])), 'and By price follows the same stands', standPrices && [...new Set(standPrices.map(r => r[2]))]);
    await standChip('All');
    expect(await until(async () => (await priceRows()).length === 22, 3000), 'All brings every stand back');

    console.log('\n== prices for the sections with none');
    await chip('No price');
    const panel = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-noprice'); return p && [...p.querySelectorAll('li')].map(li => li.innerText.replace(/\\s+/g, ' ')); })()`), 3000);
    expect(!!panel && panel.length === 2 && /^E210 not on the event — eBileta removed it/.test(panel[0]) && /^S202 not on the event/.test(panel[1]),
      '"No price" lists E210 and S202, which the tracked event has no sector for', panel);
    expect(/price list, shared with the team/.test(await t.eval(`${D}.querySelector('.dr-noprice-head').innerText`)), 'and says where a price goes');
    expect(await t.eval(`[...${D}.querySelectorAll('.dr-noprice-head button')].some(b => b.textContent === 'Add prices')`), 'and opens the prices panel too (Add prices)');
    await t.eval(`(() => { const li = [...${D}.querySelectorAll('.dr-noprice li')].find(x => x.textContent.startsWith('S202')); const i = li.querySelector('input'); i.value = '4500'; i.dispatchEvent(new Event('input')); li.querySelector('button').click(); return true; })()`);
    const keptNote = await until(async () => /S202 is back on \[1\] as a removed sector/.test(await noticeText(t)) ? await noticeText(t) : null, 4000);
    const asked = await t.eval(`(window.__prices || [])[0] || null`);
    expect(!!asked && asked.type === 'keepViagogoSector' && asked.eventKey === 'ebileta:2153' && asked.label === 'S202' && asked.amount === 4500 && asked.currency === 'ALL',
      '"Save section" asks the service worker to put S202 back on the event, at 4,500 L', asked);
    expect(!!keptNote && /4,500/.test(keptNote), 'and says so', keptNote);
    const chipsAfter = await until(() => t.eval(`(() => { const g = ${D}.querySelector('.dr-groups'); const c = g && [...g.children].map(x => x.textContent); return c && c.includes('4,500') ? c : null; })()`), 4000);
    expect(!!chipsAfter, 'S202 now has its sector price: a 4,500 chip', chipsAfter);
    await chip('All');
    await layout('By section');

    console.log('\n== stored scans: every complete scan, the team\'s');
    const savedKey = 'cache:vgscans:161613516';
    const savedNow = () => t.eval(`(async () => ((await chrome.storage.local.get('${savedKey}'))['${savedKey}'] || []).map(x => ({ at: x.at, rows: x.rows ? x.rows.length : null, signedIn: x.signedIn, by: x.by || '' })))()`);
    const changesTab = () => t.eval(`(() => { const b = [...${D}.querySelectorAll('.dr-tabs button')].find(x => /^Changes/.test(x.textContent)); b.click(); return b.textContent; })()`);
    const sentNow = () => t.eval('window.__vgSaved || []');
    const remoteNow = () => t.eval(`JSON.parse(localStorage.getItem('__vgRemote') || '[]')`);
    const noteIs = re => until(async () => re.test(await noticeText(t)) ? await noticeText(t) : null, 6000);
    let list = await savedNow();
    let vgSent = await sentNow();
    expect(list.length === 1 && list[0].rows === 22 && list[0].signedIn === true && list[0].by === 'Office PC',
      'the first scan is stored for the team, its 22 listings kept here, with who stored it', list);
    expect(vgSent.length === 1 && vgSent[0].eventKey === 'ebileta:2153' && !vgSent[0].auto && !vgSent[0].replaceId && !vgSent[0].scope && vgSent[0].summary && vgSent[0].summary.kind === 'in|USD' && vgSent[0].summary.delta === null,
      'sent by hand (not a scheduled scan), of everything, with the tracked event and its summary (nothing to compare with yet)', vgSent);
    const snapScore = vgSent[0] && vgSent[0].summary && vgSent[0].summary.score;
    expect(!!snapScore && snapScore.v === 2 && snapScore.state === 'scored' && snapScore.priced === 3 && snapScore.of === 5 && snapScore.margin.from === 'default'
      && snapScore.sections['1844496'] && snapScore.sections['1844496'].score > 55 && snapScore.sections['1844496'].faceCur === 'ALL',
      'and the score as it stood when it was scanned (3 of 5 sections priced then), for the app and the margin later', snapScore);
    expect(await t.eval(`(${D}.querySelector('.dr-bar .dr-stored') || {}).textContent || ''`) === 'Stored ✓' && !(await buttonState(t, /^Save scan$/)),
      'the bar says Stored; there is no Save scan button any more (D11)');
    expect(await changesTab() === 'Changes · 1', 'the Changes tab counts the stored scans');
    const oneNote = await until(() => t.eval(`(() => { const v = ${D}.querySelector('.dr-diff-view'); return v && v.innerText; })()`), 3000);
    expect(/One scan stored/.test(oneNote || '') && /Older days are kept as daily records/.test(oneNote || '') && !(await buttonState(t, /^Reset/)),
      'with one stored scan it asks for another; older days are daily records; there is no Reset', oneNote);

    await t.eval(`__marketMoves()`);
    await clickButton(t, /^Scan again$/);
    expect(!!(await until(async () => /^Scanned: 22 listings in 5 sections\. Stored for the team\.$/.test(await noticeText(t)), 60000)), 'the market moved, was scanned again, and that scan is stored too', await noticeText(t));
    const diffTiles = await until(() => t.eval(`(() => { const x = ${D}.querySelector('.dr-diff-tiles'); return x && x.innerText.replace(/\\s+/g, ' '); })()`), 4000);
    expect(!!diffTiles && /22 → 22 listings/.test(diffTiles) && /1 new · 6 tickets/.test(diffTiles) && /1 removed · 6 tickets/.test(diffTiles) && /↓1 ↑0 prices moved/.test(diffTiles),
      'the two stored scans compared: 1 new, 1 removed, 1 cheaper', diffTiles);
    const picks = () => t.eval(`[...${D}.querySelectorAll('.dr-saved-chip.dr-pick')].map(x => ({ on: x.querySelector('input').checked, text: x.textContent, del: !!x.querySelector('button') }))`);
    const pick = await until(async () => { const p = await picks(); return p.length === 2 ? p : null; }, 3000);
    expect(!!pick && pick.every(x => x.on && x.del && /Office PC/.test(x.text)),
      'every stored scan is listed with a box, who stored it and its ×: by default the newest two, both picked', pick);
    const diffRows = () => t.eval(`[...${D}.querySelectorAll('.dr-diff tr.sec')].map(tr => [...tr.children].map(td => td.textContent.trim()))`);
    const dr = await diffRows();
    const dRow = l => dr.find(r => r[0].startsWith(l)) || [];
    expect(dr.length === 3 && /\$16\.00 → \$14\.00/.test(dRow('E101')[3]) && dRow('E101')[6] === '↓1' && dRow('N102')[4] === '1' && /3 → 4/.test(dRow('N102')[1]) && dRow('S202')[5] === '1',
      'only the 3 sections that changed: E101 cheaper ($16 → $14), N102 one new (3 → 4), S202 one removed', dr);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-diff tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    const items = await until(() => t.eval(`(() => { const u = ${D}.querySelector('.dr-changes'); return u && [...u.children].map(li => li.innerText.replace(/\\s+/g, ' ')); })()`), 3000);
    expect(!!items && items.length === 1 && /^Cheaper \$16\.00 → \$14\.00 −\$2\.00/i.test(items[0]), 'opening E101 lists the change: $16 → $14, −$2', items);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-diff-kinds button')].find(b => /^New/.test(b.textContent)).click(); return true; })()`);
    const onlyNew = await until(async () => { const r = await diffRows(); return r.length === 1 ? r : null; }, 3000);
    expect(!!onlyNew && onlyNew[0][0].startsWith('N102'), '"New" keeps only N102', onlyNew);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-diff-kinds button')].find(b => /^All changes/.test(b.textContent)).click(); return true; })()`);
    console.log('   screenshot:', await t.shot('viagogo-event-changes.png'));
    list = await savedNow();
    vgSent = await sentNow();
    const d2 = (vgSent[1] && vgSent[1].summary && vgSent[1].summary.delta) || {};
    expect(list.length === 2 && list[0].at < list[1].at && !vgSent[1].replaceId, 'both kept, oldest first', { list, vgSent: vgSent[1] });
    expect(d2.gone && d2.gone.listings === 1 && d2.added.listings === 1 && d2.down === 1 && d2.fromId === 'db' + list[0].at,
      'its summary says what changed since the stored one: 1 gone, 1 new, 1 cheaper', d2);
    expect(/^Changes · 2$/.test(await t.eval(`[...${D}.querySelectorAll('.dr-tabs button')].find(x => /^Changes/.test(x.textContent)).textContent`)), 'and the tab says 2');

    await t.reload();
    await openDrawer(t);
    expect(/Nothing scanned yet/.test(await sub(t)), 'a refresh clears the scan on screen…');
    expect(await changesTab() === 'Changes · 2', 'the tab still counts 2');
    const afterReload = await until(() => t.eval(`(() => { const x = ${D}.querySelector('.dr-diff-tiles'); return x && x.innerText.replace(/\\s+/g, ' '); })()`), 5000);
    expect(!!afterReload && /1 new/.test(afterReload) && /1 removed/.test(afterReload), '…but not the stored scans: Changes still compares the two', afterReload);
    const firstAt = (await savedNow())[0].at;
    await t.eval(`__marketMoves() && __marketMovesAgain()`);
    await clickButton(t, /^Scan$/);
    await until(async () => /^Scanned: 19 listings.*Stored for the team\.$/.test(await noticeText(t)), 60000);
    list = await savedNow();
    const remoteAts = (await remoteNow()).map(x => x.at);
    expect(list.length === 3 && list[0].at === firstAt && remoteAts.length === 3, 'a third scan stored: all three kept, here and in the app', { list, remoteAts });
    expect(list[0].rows === null && list[1].rows === 22 && list[2].rows === 19,
      'this PC keeps the listings of the newest two only; the older ones stay in Supabase', list);

    /* three scans picked: the timeline; after a refresh the oldest's listings are not on this PC, so they come from Supabase */
    await t.reload();
    await openDrawer(t);
    expect(await changesTab() === 'Changes · 3', 'the tab counts all three');
    await until(async () => (await picks()).length === 3, 3000);
    expect((await picks()).filter(x => x.on).length === 2, 'by default the newest two are picked');
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-saved-chip.dr-pick input')][2].click(); return true; })()`);
    const heads = await until(() => t.eval(`(() => { const x = ${D}.querySelector('.dr-timeline'); return x && [...x.querySelectorAll('thead th')].map(th => th.textContent); })()`), 5000);
    const rowsAsked = await t.eval('window.__rowsAsked || []');
    expect(!!heads && heads.length === 4 && heads[0] === 'Section' && rowsAsked.length === 1 && rowsAsked[0] === 'db' + firstAt,
      'ticking the oldest too: a timeline of the three, its listings asked of Supabase once', { heads, rowsAsked });
    const tlRows = await t.eval(`[...${D}.querySelectorAll('.dr-timeline > tbody > tr')].filter(tr => !tr.classList.contains('dr-detail')).map(tr => [...tr.children].map(td => td.textContent.trim()))`);
    const tl = l => tlRows.find(r => r[0].startsWith(l)) || [];
    expect(tl('Whole event').length === 4 && /^\$16\.00 · 22$/.test(tl('Whole event')[1]) && /^\$14\.00/.test(tl('E101')[2]) && /^\$16\.00 · 3$/.test(tl('E101')[1]) && tl('S202')[1] === '$16.00 · 2' && tl('S202')[2] === '$16.00 · 1',
      'per section, the cheapest and how many listings in each scan: E101 $16 → $14, S202 2 → 1 listings', tlRows);
    expect(/^\+1 −1 ↓1 ↑0$/.test(tl('Since the scan before')[2]), 'and what changed since the scan before: 1 new, 1 removed, 1 cheaper', tl('Since the scan before'));
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-timeline tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    const tracks = await until(() => t.eval(`(() => { const x = ${D}.querySelector('.dr-tl-tracks'); return x && [...x.querySelectorAll('tr')].map(tr => [...tr.children].map(td => td.textContent.trim())); })()`), 3000);
    expect(!!tracks && tracks.length === 3 && tracks.some(r => r[1] === '$16.00' && r[2] === '$14.00' && r[3] === '$14.00') && tracks.some(r => /^yours/.test(r[0])),
      'opening E101: each listing with its price in every scan, yours marked', tracks);
    console.log('   screenshot:', await t.shot('viagogo-event-timeline.png'));
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-saved-chip.dr-pick input')][0].click(); return true; })()`);
    const twoAgain = await until(() => t.eval(`(() => { const x = ${D}.querySelector('.dr-diff-tiles'); return !${D}.querySelector('.dr-timeline') && x ? x.innerText.replace(/\\s+/g, ' ') : null; })()`), 3000);
    expect(!!twoAgain && /1 new/.test(twoAgain), 'unticking one leaves two: compared listing by listing again, the oldest with the middle one', twoAgain);

    /* another PC's scan shows up here, with who stored it */
    await t.eval(`(() => { const all = JSON.parse(localStorage.getItem('__vgRemote')); const last = all[all.length - 1]; const x = Object.assign({}, last, { at: last.at + 60000, id: String(last.at + 60000), dbId: 'db' + (last.at + 60000), by: 'Ana\\'s PC' }); localStorage.setItem('__vgRemote', JSON.stringify(all.concat(x))); return true; })()`);
    await t.reload();
    await openDrawer(t);
    const merged = await until(async () => { const l = await savedNow(); return l.length === 4 && l[3].at === remoteAts[2] + 60000 ? l : null; }, 5000);
    expect(!!merged && merged[0].at === firstAt && merged[3].by === 'Ana\'s PC', 'a scan stored on another PC is added here, with its PC; nothing is dropped', merged);

    /* gone from Supabase (deleted elsewhere, or rolled up into a day): it goes from this PC too */
    const all4 = await t.eval(`localStorage.getItem('__vgRemote')`);
    await t.eval(`(() => { const all = JSON.parse(localStorage.getItem('__vgRemote')); localStorage.setItem('__vgRemote', JSON.stringify([all[0]])); return true; })()`);
    await t.reload();
    await openDrawer(t);
    const dropped = await until(async () => { const l = await savedNow(); return l.length === 1 ? l : null; }, 5000);
    expect(!!dropped && dropped[0].at === firstAt && (await remoteNow()).length === 1, 'a scan gone from Supabase is dropped here, and never sent back', dropped);
    await t.eval(`localStorage.setItem('__vgRemote', ${JSON.stringify(all4)}); true`);
    await t.reload();
    await openDrawer(t);
    await until(async () => (await savedNow()).length === 4, 5000);

    /* × on every stored scan, for the whole team (D36) */
    await changesTab();
    const vgChips = await until(async () => { const p = await picks(); return p.length === 4 ? p : null; }, 3000);
    expect(!!vgChips && vgChips.every(x => x.del) && /Ana's PC/.test(vgChips[0].text), '× is on every stored scan, newest first', vgChips);
    await t.eval(`window.confirm = m => { window.__confirmed = m; return true; }; true`);
    const chipX = i => t.eval(`(() => { [...${D}.querySelectorAll('.dr-saved-chip.dr-pick')][${i}].querySelector('button').click(); return true; })()`);
    await t.eval(`localStorage.setItem('__deleteAnswer', 'changed'); true`);
    await chipX(1);
    const raced = await noteIs(/^The stored scans changed meanwhile/);
    let vgAsked = await t.eval('window.__confirmed || ""');
    expect(!!raced && /^Delete the stored scan of .+ \(Office PC\) for the whole team\? The next scan's changes are worked out again, against the scan before this one\.$/.test(vgAsked) && (await remoteNow()).length === 4,
      'an older scan: it asks first, saying the next scan\'s changes are worked out again; when the list changed meanwhile nothing goes', { raced, vgAsked });
    const middle = (await remoteNow()).sort((a, b) => a.at - b.at)[2].dbId;
    await chipX(1);
    list = await until(async () => { const l = await savedNow(); return l.length === 3 ? l : null; }, 4000);
    const dels = await t.eval('window.__deletes || []');
    expect(!!list && (await remoteNow()).length === 3 && dels.length === 2 && dels[1].id === middle && dels[1].market === 'viagogo' && /^Deleted for the whole team\.$/.test(await noticeText(t)),
      'then it goes, here and in the app', { list, dels });
    await chipX(0);
    list = await until(async () => { const l = await savedNow(); return l.length === 2 ? l : null; }, 4000);
    vgAsked = await t.eval('window.__confirmed || ""');
    expect(!!list && (await remoteNow()).length === 2 && /^Delete the stored scan of .+ \(Ana's PC\) for the whole team\?$/.test(vgAsked),
      'the newest goes the same way, asked without the sentence on the next scan', vgAsked);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-tabs button')].find(x => x.textContent === 'Listings').click(); return true; })()`);

    /* nothing changed since the stored scan: stored all the same, no question (D11) */
    await t.eval(`localStorage.removeItem('__lasting'); localStorage.removeItem('__vgRemote'); true`);
    await t.reload();
    await openDrawer(t);
    await clickButton(t, /^Scan$/);
    await noteIs(/Stored for the team\.$/);
    await clickButton(t, /^Scan again$/);
    const same = await until(async () => (await remoteNow()).length === 2 ? await noticeText(t) : null, 60000);
    expect(same === 'Scanned: 22 listings in 5 sections. Stored for the team.', 'a scan that changed nothing is stored too: no question asked', same || await noticeText(t));

    /* stored elsewhere meanwhile */
    await t.eval(`__marketMoves()`);
    await t.eval(`localStorage.setItem('__saveAnswer', 'older'); true`);
    await clickButton(t, /^Scan again$/);
    const olderNote = await until(async () => /A newer scan was stored meanwhile \(.+, Office PC\)\. Scan again to store a newer one\.$/.test(await noticeText(t)) ? await noticeText(t) : null, 60000);
    expect(!!olderNote, 'older (or stale): a newer scan was stored meanwhile, scan again', olderNote || await noticeText(t));
    await t.eval(`localStorage.removeItem('__lasting'); localStorage.removeItem('__vgRemote'); true`);

    console.log('\n== stop, and refresh');
    await t.reload();
    await openDrawer(t);
    expect(/Nothing scanned yet/.test(await sub(t)) && !(await stored(t)), 'refreshing the page clears everything');
    await clickButton(t, /^Scan$/);
    await until(async () => /pressed 1 time/.test(await sub(t)), 15000);
    await clickButton(t, /^Stop$/);
    const stopped = await until(async () => /Stopped — partly read: (\d+) listings/.exec(await noticeText(t)), 20000);
    st = await stored(t);
    expect(!!stopped && !!st && st.scan.complete === false && st.scan.listings < 22, 'Stop ends the scan and keeps what was loaded, marked partly read', { notice: await noticeText(t), listings: st && st.scan.listings });
    expect(/partly read/.test(await sub(t)), 'the header says partly read');
    await sleep(500);
    expect(!(await t.eval('window.__vgSaved || []')).length && /Not stored: only a complete scan is\.$/.test(await noticeText(t)), 'a partial scan is not stored, and the note says so', await noticeText(t));

    console.log('\n== not stored with viagogo\'s filters on, nor signed out of Seat Tracker');
    await t.go(url(1).replace('quantity=0', 'quantity=2'));
    await openDrawer(t);
    const loadsFilt = t.loads;
    expect(/filters are on, and a scan with them is not stored/.test(await sub(t)), 'quantity=2 in the address: the bar says a scan of it is not stored', await sub(t));
    await clickButton(t, /^Scan$/);
    const filtNote = await until(async () => /Not stored/.test(await noticeText(t)) ? await noticeText(t) : null, 60000);
    expect(filtNote === 'Scanned: 22 listings in 5 sections. Not stored: viagogo\'s filters were on. Clear them and scan again.' && !(await t.eval('window.__vgSaved || []')).length && t.loads === loadsFilt,
      'the page is scanned as it is (no reload), not stored, and the note says why (D20)', filtNote || await noticeText(t));
    await t.eval(`localStorage.setItem('__signedOut', '1'); true`);
    await t.go(url(1));
    await openDrawer(t);
    const outSel = await scopeSel();
    await clickButton(t, /^Scan$/);
    const outNote = await until(async () => /Sign in to Seat Tracker/.test(await noticeText(t)) ? await noticeText(t) : null, 60000);
    expect(outNote === 'Scanned: 22 listings in 5 sections. Sign in to Seat Tracker to store scans for the team.' && !(await t.eval('window.__vgSaved || []')).length && !(await t.eval('window.__gates || []')).length,
      'signed out of Seat Tracker: nothing stored, no gate asked, and the note says why', outNote || await noticeText(t));
    expect(!!outSel && outSel.disabled && outSel.options.join() === 'Everything', 'and the scope offers only Everything: the page is on no event of yours (D20)', outSel);
    expect(!(await buttonState(t, /^Features/)), 'and no Features in the bar: the page belongs to no event of yours', await buttonState(t, /^Features/));
    await t.eval(`localStorage.removeItem('__signedOut'); true`);

    console.log('\n== Features on the event this page belongs to (core/features.js)');
    await t.eval(`localStorage.setItem('__links', ${JSON.stringify(JSON.stringify([{ market: 'viagogo', id: '161613516', url: 'https://www.viagogo.com' + EVENT_PATH }]))}); true`);
    await t.go(url(1));
    await openDrawer(t);
    const featBtn = await until(() => buttonState(t, /^Features/), 4000);
    expect(!!featBtn && featBtn.text === 'Features' && !featBtn.disabled, 'the page belongs to #1: Features sits in the bar', featBtn);
    await clickButton(t, /^Features$/);
    const drForm = () => t.eval(`(() => { const f = ${D}.querySelector('.dr-features .features-form'); if (!f) return null;
      return { head: f.querySelector('.ff-head strong').textContent, rows: [...f.querySelectorAll('.ff-row')].map(r => ({ label: r.querySelector('label').textContent.trim(),
        on: r.querySelector('input[type=checkbox]').checked, disabled: r.querySelector('input[type=checkbox]').disabled })) }; })()`);
    const featForm = await until(drForm, 3000);
    expect(!!featForm && featForm.head === 'Your features on [1] Shqiperi - Bjellorusi' && featForm.rows.length === 9 && featForm.rows.every(r => !r.disabled && !r.on),
      'Features opens your checklist for the event, every box free to tick', featForm);
    expect(!!(await buttonState(t, /^Features ✓$/)), 'and the button shows it is open');
    await t.eval(`(() => { const r = [...${D}.querySelectorAll('.dr-features .ff-row')].find(x => x.querySelector('label').textContent.trim() === 'Scan reminder'); r.querySelector('input[type=checkbox]').click(); return true; })()`);
    const featSent = await until(() => t.eval('(window.__feat || []).slice(-1)[0] || null'), 3000);
    expect(!!featSent && featSent.eventKey === 'ebileta:2153' && featSent.features && featSent.features.vgStale === true, 'ticking Scan reminder saves it for that event', featSent);
    const featTicked = await until(async () => { const f = await drForm(); const r = f && f.rows.find(x => x.label === 'Scan reminder'); return r && r.on ? f : null; }, 4000);
    expect(!!featTicked, 'the checklist redraws with the tick, still open');
    await clickButton(t, /^Features ✓$/);
    expect(!!(await until(async () => !(await drForm()), 2000)), 'Features ✓ closes it');
    await t.eval(`localStorage.removeItem('__links'); localStorage.removeItem('__ticks'); true`);

    console.log('\n== scopes: some sectors, on the page filtered on them (docs/plans/listing-scans.md)');
    const extraKept = await t.eval(`localStorage.getItem('__extraSectors')`);
    await t.eval(`localStorage.removeItem('__extraSectors'); localStorage.removeItem('__lasting'); localStorage.removeItem('__vgRemote'); localStorage.removeItem('__enrolled'); localStorage.setItem('__lsEvery', '60'); true`);
    await t.go(url(1));
    await openDrawer(t);
    /* the event's Automatic scans (D16): what they cover, how often, when */
    await clickButton(t, /^Auto scans$/);
    const autoText = () => t.eval(`(() => { const a = ${D}.querySelector('.dr-auto'); return a && a.innerText.replace(/\\s+/g, ' '); })()`);
    const autoFirst = await until(async () => { const a = await autoText(); return a && /viagogo:/.test(a) ? a : null; }, 4000);
    expect(!!autoFirst && /Automatic scans/.test(autoFirst) && /Everything · every hour \(team\)/.test(autoFirst) && /viagogo: Scan it once by hand to start automatic scans/.test(autoFirst),
      'Auto scans: the event\'s scope and interval, and its page waits for a first scan by hand (D35)', autoFirst);
    await t.eval(`(() => { const s = ${D}.querySelector('.dr-auto-every'); s.value = '120'; s.dispatchEvent(new Event('change')); return true; })()`);
    const lsSet = await until(() => t.eval('(window.__lsSet || [])[0] || null'), 3000);
    expect(!!lsSet && lsSet.key === 'ebileta:2153' && lsSet.change.every === 120 && !!(await noteIs(/^Automatic scans of this event: Everything, every 2 h\.$/)),
      'a new interval is saved on the event, and said', lsSet);
    /* the PC that runs them (docs/plans/scan-devices.md P11) */
    const pcSel = () => t.eval(`(() => { const s = ${D}.querySelector('.dr-auto-pc'); return s && !s.disabled ? { value: s.value, options: [...s.options].map(o => o.textContent) } : null; })()`);
    const pc0 = await until(pcSel, 3000);
    expect(!!pc0 && pc0.value === '' && pc0.options.join('|') === "Team's PCs (none picked)|Home laptop · Ana · online|PC 1 · Sam · online · ⚠ listing scans off (this PC)",
      'Auto scans: which PC runs them, none picked yet; the team\'s PCs with what they can do', pc0);
    await t.eval(`(() => { const s = ${D}.querySelector('.dr-auto-pc'); s.value = 'pc1'; s.dispatchEvent(new Event('change')); return true; })()`);
    const pcSet = await until(() => t.eval('(window.__pcSet || [])[0] || null'), 3000);
    expect(!!pcSet && pcSet.key === 'ebileta:2153' && pcSet.deviceId === 'pc1'
      && !!(await noteIs(/^Automatic scans of this event now run on PC 1\. It can't scan now, so the team's PCs do until it can\.$/)),
      'picking this PC (its switch off) saves it and says the team\'s PCs scan until it can (P6)', pcSet);
    const pc1 = await until(async () => { const x = await pcSel(); return x && x.value === 'pc1' ? x : null; }, 3000);
    expect(!!pc1, 'the select shows the pick once the schedule is read again', await pcSel());
    await t.eval(`(() => { const s = ${D}.querySelector('.dr-auto-pc'); s.value = ''; s.dispatchEvent(new Event('change')); return true; })()`);
    expect(!!(await noteIs(/^Automatic scans of this event are back with the team's PCs\.$/)) && (await t.eval('(window.__pcSet || [])[1].deviceId')) === '',
      'none: back to the team\'s PCs');
    /* Price watch (docs/plans/price-watch.md PW30): yours, in the same box */
    const pwSel = () => t.eval(`(() => { const s = ${D}.querySelector('.dr-auto-pw select'); return s && !s.disabled ? { value: s.value, options: [...s.options].map(o => o.textContent) } : null; })()`);
    const pw0 = await until(pwSel, 3000);
    expect(!!pw0 && pw0.value === 'off' && pw0.options.join('|') === 'Price watch: off|Price watch: on · every 15 min (your setting)|Price watch: on · every 10 min|Price watch: on · every 15 min|Price watch: on · every 20 min|Price watch: on · every 30 min',
      'Auto scans: Price watch, off, or on at your setting or every 10–30 min', pw0);
    await t.eval(`(() => { const s = ${D}.querySelector('.dr-auto-pw select'); s.value = '10'; s.dispatchEvent(new Event('change')); return true; })()`);
    const pwSet = await until(() => t.eval('(window.__pwSet || [])[0] || null'), 3000);
    expect(!!pwSet && pwSet.eventKey === 'ebileta:2153' && pwSet.on === true && pwSet.every === 10
      && !!(await noteIs(/^Price watch on\. Pick your price watch PC in the popup → Settings → Price watch to start it\.$/)),
      'on every 10 min: saved for the event, and with no price watch PC it says where to pick one', pwSet);
    const pwLine = await until(() => t.eval(`(() => { const r = ${D}.querySelector('.dr-auto-pw'); const s = r && r.querySelector('select'); return s && s.value === '10' && /waiting/.test(r.innerText) ? r.innerText.replace(/\\s+/g, ' ') : null; })()`), 4000);
    expect(!!pwLine && /Price watch · waiting: no price watch PC set/.test(pwLine), 'its line says why it waits', pwLine);
    await t.eval(`(() => { const s = ${D}.querySelector('.dr-auto-pw select'); s.value = 'off'; s.dispatchEvent(new Event('change')); return true; })()`);
    const pwOff = await until(() => t.eval('(window.__pwSet || [])[1] || null'), 3000);
    expect(!!pwOff && pwOff.on === false && pwOff.every === 10 && !!(await noteIs(/^Price watch off for this event\.$/)), 'off: its own minutes kept for next time', pwOff);
    await clickButton(t, /^Auto scans ✓$/);
    /* Pick sectors…: the checklist starts from the sectors the team lists in */
    await t.eval(`(() => { const s = ${D}.querySelector('.dr-bar select.dr-scope'); s.value = 'picked'; s.dispatchEvent(new Event('change')); return true; })()`);
    const checklist = () => t.eval(`(() => { const p = ${D}.querySelector('.dr-scope-pick'); return p && [...p.querySelectorAll('.dr-pick-list label')].map(l => (l.querySelector('input').checked ? '+' : '-') + l.querySelector('span').textContent); })()`);
    const firstPicks = await until(checklist, 3000);
    expect(!!firstPicks && firstPicks.join() === '-E101,-N102,+E106', 'Pick sectors… lists the event\'s sectors, E106 ticked: the team lists there (Ana\'s S202 is on no sector)', firstPicks);
    await t.eval(`(() => { const l = [...${D}.querySelectorAll('.dr-scope-pick .dr-pick-list label')].find(x => x.textContent.startsWith('E101')); l.querySelector('input').click(); return true; })()`);
    const loadsPick = t.loads;
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-scope-pick button')].find(b => b.textContent === 'Scan these').click(); return true; })()`);
    const pickedNote = await until(async () => /Stored for the team/.test(await noticeText(t)) ? await noticeText(t) : null, 60000);
    const here = await t.eval('location.pathname + location.search');
    expect(here === '/E-161613516?quantity=0&sections=1844496,1844501' && t.loads === loadsPick + 1,
      'Scan these opens the event\'s page on the picked sectors\' sections (D28, D29)', { here, loads: t.loads - loadsPick });
    expect(pickedNote === 'Scanned (Picked sectors: E106, E101): 15 listings in 2 sections. Stored for the team. Automatic scans start from now.',
      'the scan starts there by itself and is stored; the first scan by hand starts the event\'s automatic scans (D35)', pickedNote || await noticeText(t));
    const pickedSent = (await t.eval('window.__vgSaved || []'))[0] || {};
    expect(!!pickedSent.scope && pickedSent.scope.kind === 'picked' && pickedSent.scope.ids.join() === '1844496,1844501' && pickedSent.scope.codes.join() === 'E106,E101'
      && pickedSent.keys.join() === '1844496,1844501' && !pickedSent.auto,
      'stored with its scope; your N102 listing that viagogo pins into the list is not kept', pickedSent);
    await openDrawer(t);
    const scopeLine1 = await until(() => t.eval(`(${D}.querySelector('.dr-scope-line') || {}).textContent || ''`), 3000);
    expect(scopeLine1 === 'Scope: Picked sectors: E106, E101 · filtered · 15 listings', 'the Listings tab says what it covered', scopeLine1);
    const onFiltered = await scopeSel();
    expect(!!onFiltered && onFiltered.value === 'page' && onFiltered.options.includes('This page\'s 2 sections'), 'on the filtered page, the scope is that page\'s sections', onFiltered);
    await changesTab();
    const chipScope = await until(() => t.eval(`(() => { const c = ${D}.querySelector('.dr-saved-chip .dr-scope-chip'); return c && c.textContent; })()`), 3000);
    expect(chipScope === 'Picked sectors', 'its stored scan carries its scope in Changes', chipScope);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-tabs button')].find(x => x.textContent === 'Listings').click(); return true; })()`);

    /* Everything on a filtered page opens the whole list first */
    await t.eval(`(() => { const s = ${D}.querySelector('.dr-bar select.dr-scope'); s.value = 'all'; s.dispatchEvent(new Event('change')); return true; })()`);
    const loadsAll = t.loads;
    await clickButton(t, /^Scan( again)?$/);
    const allNote = await until(async () => /^Scanned: 22 listings in 5 sections\. Stored for the team\.$/.test(await noticeText(t)) ? await noticeText(t) : null, 60000);
    expect(!!allNote && (await t.eval('location.search')) === '?quantity=0' && t.loads === loadsAll + 1, 'Everything on a filtered page: the whole list is opened, scanned and stored', { allNote, search: await t.eval('location.search') });
    await openDrawer(t);
    await changesTab();
    const overlap = await until(() => t.eval(`(() => { const p = [...${D}.querySelectorAll('.dr-diff-view p.note')].find(x => /scopes differ/.test(x.textContent)); return p && p.textContent; })()`), 4000);
    expect(/^Their scopes differ: compared only on the 2 sections all of them covered \((E101, E106|E106, E101)\)\.$/.test(overlap || ''),
      'Changes compares the picked scan with Everything on the sections both covered, and says which', overlap);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-tabs button')].find(x => x.textContent === 'Listings').click(); return true; })()`);

    /* D32: a section picked on the map is scanned where it is */
    await t.eval(`__pickSection('1844533'); true`);
    await until(async () => { const s = await scopeSel(); return s && s.value === 'page'; }, 4000);
    const loadsPage = t.loads;
    await clickButton(t, /^Scan again$/);
    const pageNote = await until(async () => /S202\).*Stored for the team/.test(await noticeText(t)) ? await noticeText(t) : null, 60000);
    const pageSent = (await t.eval('window.__vgSaved || []')).slice(-1)[0] || {};
    expect(pageNote === 'Scanned (Picked sectors: S202): 2 listings in 1 section. Stored for the team.' && t.loads === loadsPage,
      'a section picked on the map: scanned where it is, as a scan of that section, and stored (D32)', pageNote || await noticeText(t));
    expect(!!pageSent.scope && pageSent.scope.ids.join() === '1844533' && pageSent.keys.join() === '1844533', 'its scope is the address\'s section; your listings pinned from other sections are left out', pageSent);
    await t.eval(`__pickSection(''); true`);

    console.log('\n== a scheduled scan\'s tab: the service worker paces it (bg/listscan.js, T12)');
    const lastLayout = await until(() => t.eval('(window.__layouts || []).slice(-1)[0] || null'), 4000);
    const layoutId = lastLayout ? lastLayout.layout.layoutId : '';
    const runSteps = async jobId => {
      let answer = null, steps = 0;
      for (; steps < 12; steps++) {
        answer = await t.eval(`__step({ type: 'listScanStep', jobId: '${jobId}', act: true, marker: false })`);
        if (!answer || answer.done) break;
        await sleep(700);
      }
      return { answer, steps };
    };
    const job1 = { jobId: 'j1', market: 'viagogo', eventId: '161613516', eventKey: 'ebileta:2153', title: 'Albania vs Belarus', scope: { kind: 'all', codes: null, ids: [] },
      filtered: false, problem: '', layoutId, url: 'https://www.viagogo.com/E-161613516?quantity=0', reloads: 0 };
    await t.eval(`localStorage.removeItem('__lasting'); localStorage.removeItem('__vgRemote'); localStorage.setItem('__job', ${JSON.stringify(JSON.stringify(job1))}); localStorage.removeItem('__jobDone'); localStorage.removeItem('__jobReady'); true`);
    await t.go(job1.url);
    expect(!!(await until(() => t.eval(`localStorage.getItem('__jobReady')`), 15000)), 'the drawer in the tab takes its job, waits for the list and says it is ready');
    const paced1 = await runSteps('j1');
    expect(!!paced1.answer && paced1.answer.done && paced1.steps <= 4, 'each step presses "Show more" once; the drawer says when the list is whole', paced1);
    const done1 = await until(() => t.eval(`JSON.parse(localStorage.getItem('__jobDone') || 'null')`), 10000);
    const auto1 = (await t.eval('window.__vgSaved || []'))[0] || {};
    expect(!!done1 && done1.jobId === 'j1' && done1.ok === true && done1.stored === true && done1.listings === 22 && done1.loaded === 22 && auto1.auto === true && auto1.rows === 22
      && !(await t.eval('window.__gates || []')).length,
      'it is read, stored as a scheduled scan (no gate asked: the worker holds the event), and listScanDone says so', { done1, auto1 });

    const job2 = Object.assign({}, job1, { jobId: 'j2', scope: { kind: 'picked', codes: ['E106'], ids: [], labels: [], missing: [] }, filtered: false, problem: 'no-layout', layoutId: '' });
    await t.eval(`localStorage.setItem('__evListScan', JSON.stringify({ scope: 'picked', codes: ['E106'] })); localStorage.setItem('__job', ${JSON.stringify(JSON.stringify(job2))}); localStorage.removeItem('__jobDone'); localStorage.removeItem('__jobReady'); localStorage.removeItem('__jobReload'); true`);
    await t.go(job2.url);
    const reloaded = await until(() => t.eval(`JSON.parse(localStorage.getItem('__jobReload') || 'null')`), 15000);
    expect(!!reloaded && reloaded.ids.join() === '1844501' && reloaded.filtered === true && reloaded.url === 'https://www.viagogo.com/E-161613516?quantity=0&sections=1844501',
      'worked out with no layout known (T8): the page has one, so the scope is worked out again and the tab reloads once on its section', reloaded);
    expect(!!(await until(() => t.eval(`localStorage.getItem('__jobReady')`), 15000)) && (await t.eval('location.search')) === '?quantity=0&sections=1844501', 'ready on the filtered page');
    await runSteps('j2');
    const done2 = await until(() => t.eval(`JSON.parse(localStorage.getItem('__jobDone') || 'null')`), 10000);
    expect(!!done2 && done2.ok === true && done2.filtered === true && done2.kept === 12 && done2.loaded === 14 && done2.stored === false && done2.reason === 'recent',
      'kept to the scope (your listings pinned from other sections left out); a scheduled scan stored minutes ago means this one is not, and the worker is told why', done2);
    await t.eval(`['__evListScan', '__job', '__jobDone', '__jobReady', '__jobReload', '__lsEvery', '__lasting', '__vgRemote'].forEach(k => localStorage.removeItem(k)); true`);
    if (extraKept) await t.eval(`localStorage.setItem('__extraSectors', ${JSON.stringify(extraKept)}); true`);

    console.log('\n== your listings, signed out');
    /* the signed-in scan above handed itself on; scan again so it is fresh */
    await t.go(url(1));
    await openDrawer(t);
    await clickButton(t, /^Scan$/);
    await until(async () => /Scanned: 22 listings/.test(await noticeText(t)), 60000);
    const handed = await until(() => t.eval(`(() => { const c = JSON.parse(localStorage.getItem('__compares') || '{}')['161613516']; return c ? { sections: c.sections.map(s => s.label).sort().join(','), mine: c.sections.flatMap(s => s.rows).filter(r => r.mine).length, others: c.sections.flatMap(s => s.rows).filter(r => !r.mine && r.id).length, ttl: c.expiresAt - c.at } : null; })()`), 4000);
    expect(!!handed && handed.sections === 'E101,E106,N102' && handed.mine === 3 && handed.others === 0 && handed.ttl === 30 * 60000,
      'a signed-in scan hands on your 3 sections by itself, other sellers without IDs, for 30 minutes', handed);
    expect(!!(await buttonState(t, /^Copy for compare$/)), 'and offers Copy for compare');

    await t.go(url(1) + '&signedout=1');
    await openDrawer(t);
    const waiting = await until(() => t.eval(`(() => { const c = ${D}.querySelector('.dr-compare'); return c && c.innerText; })()`), 5000);
    expect(!!waiting && /Your listings, signed out/.test(waiting) && /Press Scan to look for your 3 listings/.test(waiting) && /expires/.test(waiting),
      'signed out, the drawer already has the scan and asks for a Scan', waiting);
    expect(!(await buttonState(t, /^Copy for compare$/)) && !!(await buttonState(t, /^Paste another scan$/)), 'nothing to copy here; a scan can be pasted instead');
    await clickButton(t, /^Scan$/);
    await until(async () => /Scanned: 21 listings/.test(await noticeText(t)), 60000);
    const sum = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-compare-sum'); return p && p.innerText; })()`), 4000);
    expect(sum === '1 mine · 1 possibly mine · 1 hidden', 'E101 is mine (row B is unique), N102 only possibly (3 look the same), E106 hidden', sum);
    const mineLine = await t.eval(`(() => { const li = ${D}.querySelector('.dr-mine-list li.st-mine'); return li && li.innerText.replace(/\\s+/g, ' '); })()`);
    expect(/E101 · Row B/.test(mineLine) && /\$21\.00/.test(mineLine) && /#1 of 21 in the list/.test(mineLine) && /3rd cheapest of 3 here/.test(mineLine) && /\$2\.00 above the cheapest other/.test(mineLine),
      'for the one that is mine: its price signed out, place in the list, rank and gap', mineLine);
    const options = await t.eval(`${D}.querySelectorAll('.dr-mine-list li.st-possible .d').length`);
    expect(options === 3, 'N102 lists its 3 lookalikes, each with Mine / Not mine', options);

    /* you know which one is yours: say so, and everything after counts it */
    await t.eval(`(() => { const li = ${D}.querySelector('.dr-mine-list li.st-possible'); [...li.querySelectorAll('.d')][0].querySelector('button').click(); return true; })()`);
    const after = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-compare-sum'); return p && p.innerText === '2 mine · 1 hidden' ? p.innerText : null; })()`), 4000);
    expect(!!after, 'confirming one N102 row makes it mine, and the other two are someone else\'s', after);
    const n102out = (await tableRows(t)).find(r => r[0].startsWith('N102')) || [];
    expect(n102out[1] === '1/3' && /of 3/.test(n102out[4]), 'the table now ranks N102 with your listing in it', n102out);
    await t.eval(`(() => { const b = ${D}.querySelector('.dr-body'); if (b) b.scrollTop = 0; [...${D}.querySelectorAll('.dr-table tr.sec')].find(tr => tr.textContent.startsWith('N102')).click(); return true; })()`);
    await sleep(400);
    console.log('   screenshot:', await t.shot('viagogo-event-signedout.png'));
    const keptYes = await t.eval(`JSON.stringify(JSON.parse(sessionStorage.getItem('seat-tracker:vg-confirm:161613516') || '{}'))`);
    await t.reload();
    await openDrawer(t);
    const kept2 = await t.eval(`JSON.stringify(JSON.parse(sessionStorage.getItem('seat-tracker:vg-confirm:161613516') || '{}'))`);
    expect(/"yes"/.test(keptYes) && keptYes === kept2, 'what you confirmed survives a refresh of the tab', { keptYes, kept2 });

    /* a scan pasted by hand, and one that has run out */
    await t.eval(`localStorage.removeItem('__compares'); true`);
    await t.reload();
    await openDrawer(t);
    expect(!(await t.eval(`!!${D}.querySelector('.dr-compare')`)), 'with no scan handed over there is nothing to compare');
    await clickButton(t, /^Paste scan$/);
    const pasted = await t.eval(`(() => {
      const c = ${JSON.stringify({ v: 1, eventId: '161613516', name: 'Albania vs Belarus', start: '', at: 0, expiresAt: 0, complete: true, sections: [] })};
      c.at = Date.now(); c.expiresAt = c.at + 60000;
      c.sections = [{ key: '1844496', label: 'E101', rows: [{ id: '13981313702', i: 0, sprite: '1844496', section: 'E101', row: 'B', price: 18, currency: 'USD', qtyMin: 1, qtyMax: 6, features: ['Aisle seat', 'Event Organiser'], mine: true, sold: false }] }];
      const area = ${D}.querySelector('.dr-paste textarea');
      const dt = new DataTransfer(); dt.setData('text/plain', SK.market.packCompare(c));
      area.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return true;
    })()`);
    const pastedNote = await until(async () => /Pasted: 1 listing of yours/.test(await noticeText(t)) ? await noticeText(t) : null, 4000);
    expect(pasted && !!pastedNote, 'a pasted scan is taken and handed on like an automatic one', pastedNote);
    const expired = await t.eval(`(() => { try { SK.market.unpackCompare(SK.market.packCompare({ v: 1, eventId: '1', sections: [], at: 0, expiresAt: Date.now() - 1 })); return 'taken'; } catch (e) { return e.message; } })()`);
    expect(/expired/.test(expired), 'an expired scan is refused with a reason', expired);

    console.log('\n== face values, in a tab of their own');
    const faceRows = () => t.eval(`[...${D}.querySelectorAll('.dr-face-table tr.sec')].map(tr => [...tr.children].map(td => td.textContent.trim()))`);
    const faceRow = async label => (await faceRows()).find(r => r[0].startsWith(label)) || [];
    const clickFaceRow = label => t.eval(`(() => { [...${D}.querySelectorAll('.dr-face-table tr.sec')].find(tr => tr.textContent.startsWith(${JSON.stringify(label)})).click(); return true; })()`);
    /* S202 was saved onto the event earlier (Save section, at 4,500 L): the event's price would come before the
       face code's split S202, so it is set aside for this part and put back after the several-prices checks */
    const keptExtra = await t.eval("localStorage.getItem('__extraSectors')");
    await t.eval("localStorage.removeItem('__extraSectors'); true");
    await t.go(url(1));
    await openDrawer(t);
    await clickButton(t, /^Scan$/);
    await until(async () => /Scanned: 22 listings/.test(await noticeText(t)), 60000);
    const listHeads = async () => t.eval(`[...${D}.querySelectorAll('.dr-results .dr-table th')].map(th => th.textContent).join('|')`);
    expect(await listHeads() === 'Section|Score|Listings|Cheapest|Tickets|Rank|Gap|eBileta free|Profit|Real prices', 'the listings table: its columns, with the listing score (the owner, 2026-12-06: face value shows there now)', await listHeads());
    expect(!(await buttonState(t, /^Face values/)), 'and no face-value button in the bar either');
    await clickButton(t, /^Face value$/);
    await sleep(200);
    expect(await t.eval(`!!${D}.querySelector('.dr-face-view .dr-face-box textarea') && !${D}.querySelector('.dr-results')`), 'the Face value tab replaces the listings, and starts by asking which event to compare with');
    await t.eval(`(() => {
      const face = { site: 'efinity', siteId: '32286', title: 'Senidah', url: 'https://efinity.rs/event-map/senidah_32286', currency: 'RSD', at: Date.now(),
        sectors: [
          { code: 'E101', price: 3500, available: 12, longest: 4, total: 300, perTable: 0, unmapped: false },
          { code: 'TRIBUNA E106', price: 2000, available: 0, longest: 0, total: 300, perTable: 0, unmapped: false },
          { code: 'W105', price: 1500, available: 40, longest: 10, total: 300, perTable: 0, unmapped: false },
          { code: 'S202 LEFT K', price: 2500, available: 6, longest: 3, total: 200, perTable: 0, unmapped: false },
          { code: 'S202 RIGHT P', price: 3000, available: 0, longest: 0, total: 200, perTable: 0, unmapped: false },
          { code: 'PARTER', price: 1000, available: null, longest: 0, total: 0, perTable: 0, unmapped: true }
        ] };
      const area = ${D}.querySelector('.dr-face-box textarea');
      const dt = new DataTransfer(); dt.setData('text/plain', SK.face.pack(face));
      area.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return true;
    })()`);
    const linked = await until(async () => /Linked 6 sectors of Senidah/.test(await noticeText(t)) ? await noticeText(t) : null, 4000);
    expect(!!linked, 'a pasted face-value code links the stadium to this event', linked || await noticeText(t));
    expect(!!(await buttonState(t, /^Face value ✓$/)), 'the tab says it is linked');
    const fheads = await t.eval(`[...${D}.querySelectorAll('.dr-face-table th')].map(th => th.textContent).join('|')`);
    expect(fheads === 'Section|Face value|Listings|Below face|Above face|Cheapest|Median', 'per section: face value, listings, how many are below and above it, the cheapest and the median against it', fheads);
    const fe101 = await faceRow('E101');
    expect(/^3,500 RSD\$35\.69/.test(fe101[1]) && fe101[2] === '3' && /^3−\$19\.69 · x0\.45$/.test(fe101[3]) && fe101[4] === '0' && /−\$19\.69 · x0\.45/.test(fe101[5]),
      'E101: face value in dinars and dollars, all 3 listings below it, the furthest $19.69 under (x0.45)', fe101);
    expect(/^2,000 RSD/.test((await faceRow('E106'))[1]), '"TRIBUNA E106" on the ticket site is matched to E106 by name');
    const totals = await t.eval(`${D}.querySelector('.dr-face-totals')?.textContent || ''`);
    expect(/listings against face value/.test(totals) && /below/.test(totals) && /above/.test(totals), 'a line above sums it up for the event', totals);
    const groups = await t.eval(`[...${D}.querySelectorAll('.dr-face-table tr.dr-tier-row b')].map(b => b.textContent).join('|')`);
    expect(groups === '3,500 RSD|2,500–3,000 RSD|2,000 RSD|No face value', 'sections are grouped by face price, dearest first, a split section under its range, unmatched last', groups);
    const foldOne = async (where, label) => t.eval(`(() => { const h = [...${D}.querySelectorAll('${where} .dr-tier')].find(x => x.querySelector('b').textContent === ${JSON.stringify(label)}); h.click(); return true; })()`);
    await foldOne('.dr-face-table', 'No face value');
    await sleep(200);
    const afterFold = (await faceRows()).map(r => r[0]);
    expect(!afterFold.some(x => /^(N102|E210)/.test(x)) && afterFold.some(x => x.startsWith('E101')), 'folding a price group hides just its sections', afterFold);
    await foldOne('.dr-face-table', 'No face value');
    await sleep(200);

    const seats = await t.eval(`(() => { const box = ${D}.querySelector('.dr-face-seats'); return box ? [...box.querySelectorAll('tbody tr.sec')].map(tr => [...tr.children].map(td => td.textContent.trim())) : null; })()`);
    expect(!!seats && seats.length === 4 && seats[3][0] === 'PARTER' && seats[3][3] === 'standing' && seats[0][0] === 'E101' && seats[0][3] === '12' && /E101 · \$16\.00/.test(seats[0][5]) && /x0\.45/.test(seats[0][6]) && seats[1][0] === 'S202 LEFT K' && /^S202/.test(seats[1][5]) && seats[2][0] === 'W105' && seats[2][5] === 'not listed',
      'below it, the ticket site\'s seats: every sector but the sold-out ones, dearest first, against the cheapest viagogo price', seats);
    await foldOne('.dr-face-seats', '2,500 RSD');
    await sleep(200);
    const seatsFolded = await t.eval(`[...${D}.querySelectorAll('.dr-face-seats tr.sec')].map(tr => tr.children[0].textContent)`);
    expect(seatsFolded.length === 3 && !seatsFolded.includes('S202 LEFT K'), 'a price group of the seats list folds on its own', seatsFolded);
    await foldOne('.dr-face-seats', '2,500 RSD');
    await t.eval(`(() => { ${D}.querySelector('.dr-face-seats > .dr-tier').click(); return true; })()`);
    await sleep(200);
    expect(await t.eval(`!${D}.querySelector('.dr-face-seats table') && /Seats on eFinity/.test(${D}.querySelector('.dr-face-seats').textContent)`), 'and the whole seats list folds to one line');
    const keptFold = await t.eval(`JSON.stringify(__kept().ui.vgDrawer.closed)`);
    expect(keptFold === '["seats"]', 'what is folded is remembered with the drawer', keptFold);
    await t.eval(`(() => { ${D}.querySelector('.dr-face-seats > .dr-tier').click(); return true; })()`);
    await sleep(200);

    const fs202 = await faceRow('S202');
    expect(/^2,500–3,000 RSD/.test(fs202[1]) && /split · 2 sectors · 6 free/.test(fs202[1]),
      'viagogo\'s S202 is guessed to be both "S202 LEFT K" and "S202 RIGHT P": a price range, split over 2 sectors', fs202);
    await clickFaceRow('S202');
    await sleep(300);
    const split = await t.eval(`[...${D}.querySelectorAll('.dr-face-split li')].map(li => li.textContent)`);
    expect(split.length === 2 && /^S202 RIGHT P3,000 RSD/.test(split[0]) && /sold out/.test(split[0]) && /^S202 LEFT K2,500 RSD/.test(split[1]) && /6 free/.test(split[1]) && /x\d/.test(split[1]),
      'opening it lists each sector with its price, its seats and the cheapest listing against it', split);
    console.log('   screenshot:', await t.shot('viagogo-event-split.png'));
    await clickFaceRow('S202');
    await sleep(200);
    await clickFaceRow('E101');
    await sleep(300);
    const faceSum = await t.eval(`${D}.querySelector('.dr-face-table .dr-face-sum')?.textContent || ''`);
    expect(/Face value 3,500 RSD · \$35\.69/.test(faceSum) && /cheapest −\$19\.69 · x0\.45/.test(faceSum), 'an opened section says its face value and how far the cheapest is from it', faceSum);
    const fvs = await t.eval(`[...${D}.querySelectorAll('.dr-face-table .dr-list .fv')].map(x => x.textContent)`);
    expect(fvs.length === 3 && fvs.every(x => /\$.* · x\d/.test(x)), 'and every listing in it, by how much in $ and as a multiple', fvs);
    console.log('   screenshot:', await t.shot('viagogo-event-face.png'));

    /* several prices (listing-score.md 15.2): S202 is 2,500 and 3,000 RSD on the face code — the multipliers a range,
       the score on the dearest until a price is picked; picking the cheaper one is kept on this PC */
    await clickButton(t, /^Listings$/);
    const openSec = label => t.eval(`(() => { const tr = [...${D}.querySelectorAll('.dr-table tr.sec')].find(x => x.textContent.startsWith(${JSON.stringify(label)})); if (!tr) return false; tr.click(); return true; })()`);
    const detailWhy = () => t.eval(`(() => { const w = ${D}.querySelector('.dr-detail .dr-score-why'); return w && w.innerText.replace(/\\s+/g, ' '); })()`);
    await until(() => openSec('S202'), 3000);
    const msMults = await until(() => t.eval(`(() => { const d = ${D}.querySelector('.dr-detail'); return d && [...d.querySelectorAll('.dr-list li .dr-mult')].map(x => x.textContent); })()`), 3000);
    expect(!!msMults && msMults.length === 2 && msMults.every(x => /^x\d[\d.]*–\d/.test(x)), 'each listing of S202 shows its multiplier as a range, against the dearest and the cheapest price', msMults);
    const msWhy = await until(detailWhy, 3000);
    expect(!!msWhy && /face 3,000 RSD \(the dearest of the section's prices\)/.test(msWhy) && /across the section's prices/.test(msWhy) && /Prices 3,000 RSD 2,500 RSD/.test(msWhy),
      'until a price is picked, the score is on the dearest; both prices are labels', msWhy);
    const msLabelOn = await t.eval(`[...${D}.querySelectorAll('.dr-detail .dr-face-label')].map(x => x.textContent + (x.classList.contains('on') ? '*' : '')).join(',')`);
    expect(msLabelOn === '3,000 RSD*,2,500 RSD', 'the one in use marked', msLabelOn);
    await openSec('S202');
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);
    await clickButton(t, /^Add prices$/);
    const msRow = () => t.eval(`(() => { const li = [...${D}.querySelectorAll('.dr-prices-row')].find(x => x.querySelector('b').textContent === 'S202'); return li && { box: li.querySelector('input').value, labels: [...li.querySelectorAll('.dr-price-label')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')).join(','), why: li.querySelector('.dr-prices-why').textContent }; })()`);
    const msPanel = await until(msRow, 3000);
    expect(!!msPanel && msPanel.labels === '3,000 RSD*,2,500 RSD' && /the dearest/.test(msPanel.why) && Number(msPanel.box) > 0,
      'the panel\'s S202 row: its box at the dearest, in the panel\'s currency; both prices as labels', msPanel);
    const msPick = label => t.eval(`(() => { const li = [...${D}.querySelectorAll('.dr-prices-row')].find(x => x.querySelector('b').textContent === 'S202'); const b = [...li.querySelectorAll('.dr-price-label')].find(x => x.textContent === ${JSON.stringify(label)}); b.click(); return true; })()`);
    await msPick('2,500 RSD');
    const msPicked = await until(async () => { const r = await msRow(); return r && r.labels === '3,000 RSD,2,500 RSD*' ? r : null; }, 3000);
    expect(!!msPicked && Number(msPicked.box) > 0 && Number(msPicked.box) < Number(msPanel.box), 'clicking 2,500 RSD puts it in the box, converted at the day\'s rate', msPicked);
    await clickButton(t, /^Use here$/);
    await until(() => openSec('S202'), 3000);
    const msHere = await until(async () => { const w = await detailWhy(); return w && /\(yours, kept on this PC\)/.test(w) ? w : null; }, 3000);
    expect(!!msHere && /across the section's prices/.test(msHere), 'the score uses the price picked, said so; the range stays', msHere || await detailWhy());
    const msHereOn = await t.eval(`[...${D}.querySelectorAll('.dr-detail .dr-face-label')].map(x => x.textContent + (x.classList.contains('on') ? '*' : '')).join(',')`);
    expect(msHereOn === '3,000 RSD,2,500 RSD*', 'and the label of the price picked is the one marked', msHereOn);
    await openSec('S202');
    await until(() => t.eval(`!${D}.querySelector('.dr-detail')`), 3000);
    /* back to the dearest: nothing is kept on this PC any more */
    if (!(await t.eval(`!!${D}.querySelector('.dr-prices-panel')`))) await clickButton(t, /^(Add prices|Prices)$/);
    await until(msRow, 3000);
    await msPick('3,000 RSD');
    await until(async () => { const r = await msRow(); return r && r.labels === '3,000 RSD*,2,500 RSD' ? r : null; }, 3000);
    await clickButton(t, /^Use here$/);
    const msGone = await until(async () => { const k = await t.eval('window.__kept()'); const x = k.ui && k.ui.vgPrices && k.ui.vgPrices['161613516']; return !x || !x.prices || !('S202' in x.prices) ? true : null; }, 3000);
    expect(!!msGone, 'a box put back to the automatic price keeps nothing on this PC', await t.eval('window.__kept().ui.vgPrices'));
    await clickButton(t, /^Close prices$/);
    if (keptExtra) await t.eval(`localStorage.setItem('__extraSectors', ${JSON.stringify(keptExtra)}); true`);
    await clickButton(t, /^Face value ✓$/);
    await sleep(200);
    await t.eval(`(() => { const tr = [...${D}.querySelectorAll('.dr-face-table tr.sec')].find(tr => tr.textContent.startsWith('N102')); const sel = tr.querySelector('select.fv-pick'); sel.value = 'W105'; sel.dispatchEvent(new Event('change')); return true; })()`);
    const picked = await until(() => t.eval(`(() => { const m = __kept().ui.vgFace && __kept().ui.vgFace['161613516']; return m && m.map.N102 === 'W105'; })()`), 3000);
    /* kept in chrome.storage, not the tab's session: a refresh keeps it (the
       stub's storage itself starts over on a reload, so it is checked here) */
    expect(!!picked, 'the link and a sector picked by hand for N102 are kept in chrome.storage for this event');

    await clickButton(t, /^Listings$/);
    await sleep(200);
    await t.eval(`(() => { [...${D}.querySelectorAll('.dr-results .dr-table tr.sec')].find(tr => tr.textContent.startsWith('E101')).click(); return true; })()`);
    await sleep(300);
    expect(await t.eval(`!!${D}.querySelector('.dr-results .dr-list') && !${D}.querySelector('.dr-results .fv') && !${D}.querySelector('.dr-results .dr-tier-row')`),
      'back on Listings, an opened section shows its listings as before — no face value, no price groups');

    /* a tracked event is picked from a list: no code, no reading */
    await clickButton(t, /^Face value ✓$/);
    await clickButton(t, /^Change$/);
    await sleep(200);
    const picked2 = await t.eval(`(() => { const sel = ${D}.querySelector('.dr-face-events'); if (!sel) return null; sel.value = 'posttick:maxamini2027/show'; sel.dispatchEvent(new Event('change')); return [...sel.options].map(o => o.textContent); })()`);
    const linked2 = await until(async () => /Linked 2 sectors of Max Amini \(Posttick/.test(await noticeText(t)) ? await noticeText(t) : null, 4000);
    expect(!!picked2 && picked2.some(x => /\[2\] Max Amini · Posttick/.test(x)) && !!linked2, 'a tracked Posttick event can be picked from a list', { picked2, note: linked2 || await noticeText(t) });
    const pe101 = await faceRow('E101');
    expect(/^€119\.00–€145\.00/.test(pe101[1]) && /split · 2 sectors · 4 free/.test(pe101[1]), 'a Posttick block priced by category shows each category: E101 at €119–€145', pe101);

    console.log('\n== the Last sales tab');
    const openButtons = await t.eval(`[...${D}.querySelectorAll('.dr-bar button')].map(b => b.textContent)`);
    expect(openButtons.includes('Sell') && openButtons.includes('Clear') && openButtons.includes('Auto scans') && !openButtons.some(x => /Save/.test(x)), 'open, the header has every button, Sell and Auto scans too (no Save scan)', openButtons);
    const salesTab = await t.eval(`(() => { const b = [...${D}.querySelectorAll('.dr-tabs button')].find(x => /^Last sales/.test(x.textContent)); if (!b) return null; b.click(); return b.textContent; })()`);
    expect(salesTab === 'Last sales · 3', 'the tab counts this event\'s sales: by viagogo ID, by tracked event and by name, not another event\'s', salesTab);
    const notScanned = await until(async () => { const x = await t.eval(`(${D}.querySelector('.dr-last-view .sk-lsw') || {}).innerText || ''`); return /not scanned/.test(x) ? x : null; }, 3000);
    expect(!!notScanned, 'it says this event\'s last sales are not scanned, with a button to start', notScanned);
    await t.eval(`[...${D}.querySelectorAll('.dr-last-view .sk-lsw button')].find(b => /Scan this event/.test(b.textContent)).click()`);
    const nowScanned = await until(async () => { const x = await t.eval(`(${D}.querySelector('.dr-last-view .sk-lsw') || {}).innerText || ''`); return /scanned every 30 min \(added by hand\)/.test(x) ? x : null; }, 3000);
    const sentWatch = await t.eval('window.__lswSent || []');
    expect(!!nowScanned && sentWatch.length === 1 && sentWatch[0].vgEventId === '161613516' && sentWatch[0].change.on === true && /Albania vs Belarus/.test(sentWatch[0].change.title),
      'pressing it adds the event, with its name, and the tab shows its schedule and an interval to pick', { nowScanned, sentWatch });
    await t.eval(`[...${D}.querySelectorAll('.dr-last-view .sk-lsw button')].find(b => b.textContent === 'Get last sale now').click()`);
    const gotNow = await until(async () => { const x = await t.eval(`(${D}.querySelector('.dr-last-view .sk-lsw') || {}).innerText || ''`); return /New sale saved: S118 · 2 tickets · \$90\.00 \| \$45\.00\/pc/.test(x) ? x : null; }, 3000);
    const checkNow = await t.eval('window.__checkNow || []');
    expect(!!gotNow && checkNow.length === 1 && checkNow[0].vgEventId === '161613516' && checkNow[0].by === 'hand',
      'Get last sale now asks about this event at once and says what came back', { gotNow, checkNow });
    const lastRows = await until(() => t.eval(`(() => { const rows = [...${D}.querySelectorAll('.dr-last-view tbody tr:not(.dr-day)')]; return rows.length ? rows.map(r => [...r.cells].map(c => c.innerText.replace(/\\s+/g, ' ').trim())) : null; })()`), 3000);
    const dayRows = await t.eval(`[...${D}.querySelectorAll('.dr-last-view tbody tr.dr-day')].map(r => r.innerText.trim())`);
    const sameDay = new Date(Date.now() - 3 * 3600e3).toDateString() === new Date().toDateString();
    expect(sameDay ? dayRows.length === 1 && /^Today · \d+ \w{3} · 7 tickets · 3 sales$/.test(dayRows[0]) : dayRows.length >= 1,
      'a heading per day: "Today · 6 Nov · 7 tickets · 3 sales"', dayRows);
    expect(!!lastRows && lastRows.length === 3 && /S205/.test(lastRows[0][1]) && lastRows[0][2] === '4' && /^\$100(\.00)? \| \$25(\.00)?\/pc$/.test(lastRows[0][3]),
      'newest first: S205, 4 tickets, price split "$100 | $25/pc"', lastRows);
    expect(!!lastRows && lastRows[0].length === 4 && !/\/pc/.test(lastRows[2][3]), 'no "Seen" column; one ticket shows just its price', lastRows);
    /* owner 2026-12-11: the section by its short name, no sector after it; the event by name (and day), no #number */
    const lastTip = await t.eval(`(${D}.querySelectorAll('.dr-last-view tbody tr:not(.dr-day)')[1] || {}).title || ''`);
    expect(!!lastRows && lastRows[1][1] === '106' && lastRows[2][2] === '1' && /Shqiperi - Bjellorusi/.test(lastTip) && !/\[1\]/.test(lastTip),
      'a matched sale shows its section alone, its event by name in the tooltip; tickets per sale', { lastRows, lastTip });
    expect(await t.eval(`!${D}.querySelector('.dr-results')`), 'the tab replaces the listings, which stay untouched');
    console.log('  screenshot:', await t.shot('vg-event-last-sales.png'));
    await clickButton(t, /^Listings$/);

    console.log('\n== the Sections tab: the team\'s section names (docs/plans/stubhub.md phase 1)');
    await t.eval("localStorage.setItem('__names', '[]'); true");
    await t.reload();
    await openDrawer(t);
    /* the names come from the scan on screen */
    await clickButton(t, /^Scan( again)?$/);
    await until(async () => /Scanned: \d+ listings/.test(await noticeText(t)), 60000);
    const namesView = () => t.eval(`(${D}.querySelector('.dr-names') || {}).innerText || ''`);
    const secTab = await until(() => t.eval(`(() => { const b = [...${D}.querySelectorAll('.dr-tabs button')].find(x => /^Sections · /.test(x.textContent)); return b ? b.textContent : null; })()`), 4000);
    expect(secTab === 'Sections · 1 to map', 'the tab counts the viagogo names no sector is known for: E210', secTab);
    const nmChip = await buttonState(t, /^1 viagogo name not mapped$/);
    expect(!!nmChip, 'and the bar warns "1 viagogo name not mapped"', await t.eval(`[...${D}.querySelectorAll('.dr-bar button')].map(b => b.textContent)`));
    await clickButton(t, /^1 viagogo name not mapped$/);
    const secText = await until(async () => { const x = await namesView(); return /Not mapped · 1/.test(x) ? x : null; }, 3000);
    expect(!!secText && /E210/.test(secText) && /Map sectors/.test(secText) && /E101/.test(secText) && /This event's own section names/.test(secText),
      'the chip opens the tab: E210 not mapped, then each map sector with its names', secText);
    const secRows = await t.eval(`[...${D}.querySelectorAll('.dr-names-table tr')].slice(1).map(r => [...r.cells].map(c => c.innerText.trim()))`);
    expect(secRows.length >= 3 && secRows[0][0] === 'E101' && secRows[0][1] === 'E101', 'E101 is matched by its own name', secRows);
    await clickButton(t, /^Map…$/);
    const picker = await until(() => t.eval(`(() => { const p = ${D}.querySelector('.dr-pick'); return p ? [...p.querySelectorAll('.dr-pick-list label')].map(l => l.textContent) : null; })()`), 3000);
    expect(!!picker && picker.length >= 3 && /^E106/.test(picker[2]), 'Map… opens the picker with every sector of the event', picker);
    await t.eval(`(() => { for (const l of ${D}.querySelectorAll('.dr-pick-list label')) if (/^(E106|S202)/.test(l.textContent)) l.querySelector('input').click(); return true; })()`);
    await clickButton(t, /^Save$/);
    const mapped = await until(async () => { const x = await namesView(); return /Tribunes · 1/.test(x) ? x : null; }, 4000);
    const nmSent = await t.eval('window.__namesSent || []');
    expect(!!nmSent[0] && nmSent[0].type === 'mapName' && nmSent[0].label === 'E210' && JSON.stringify(nmSent[0].codes) === '["E106","S202"]' && nmSent[0].how === 'picked' && nmSent[0].eventKey === 'ebileta:2153',
      'Save sends the name with its two sectors', nmSent);
    expect(!!mapped && /E210/.test(mapped) && /→ E106, S202/.test(mapped) && !/Not mapped ·/.test(mapped), 'two sectors make it a tribune; nothing is left to map', mapped);
    expect(/E210 → E106, S202 · 3 saved items read again\./.test(await noticeText(t)), 'and it says how many saved items were read again', await noticeText(t));
    expect(!(await buttonState(t, /not mapped$/)), 'the bar\'s warning is gone');
    console.log('  screenshot:', await t.shot('vg-event-sections.png'));
    await clickButton(t, /^Change…$/);
    await until(() => t.eval(`!!${D}.querySelector('.dr-pick')`), 3000);
    await clickButton(t, /^Not a section$/);
    const offText = await until(async () => { const x = await namesView(); return /Not a section · 1/.test(x) ? x : null; }, 4000);
    expect(!!offText && (await t.eval('window.__namesSent.length')) === 2 && (await t.eval('window.__namesSent[1].how')) === 'off', 'Not a section moves it to its own list', offText);
    await clickButton(t, /^Undo$/);
    const undone = await until(async () => { const x = await namesView(); return /Not mapped · 1/.test(x) ? x : null; }, 4000);
    expect(!!undone && (await t.eval('window.__namesSent[2].how')) === 'auto', 'Undo makes it not mapped again', undone);
    await clickButton(t, /^Delete$/);
    const nmDropped = await until(async () => (await t.eval('(window.__namesSent || []).slice(-1)[0]')).type === 'dropName', 3000);
    expect(!!nmDropped && (await t.eval('window.__namesSent.slice(-1)[0].id')) === '1', 'Delete takes the row off the list');
    console.log('  short names (docs/plans/sector-short-names.md S7, Q1)');
    await t.eval(`localStorage.setItem('__names', JSON.stringify(['Floor General Admission', 'General Admission'].map((label, i) =>
      ({ id: String(7 + i), venueId: null, eventKey: 'ebileta:2153', market: 'viagogo', key: SK.names.keyOf(label), label, codes: ['E106'], how: 'picked' })))); true`);
    await t.reload();
    await openDrawer(t);
    await clickButton(t, /^Scan( again)?$/);
    await until(async () => /Scanned: \d+ listings/.test(await noticeText(t)), 60000);
    await clickButton(t, /^Sections/);
    const gaCell = await until(() => t.eval(`(() => { const r = [...${D}.querySelectorAll('.dr-names-table tr')].find(x => x.cells[0] && x.cells[0].innerText.trim() === 'E106');
      const b = r ? [...r.cells[1].querySelectorAll('button')].map(x => [x.textContent, x.title]) : [];
      return b.some(x => /^GA/.test(x[0])) ? b : null; })()`), 4000);
    const ga = (gaCell || []).filter(x => /^GA/.test(x[0]));
    expect(ga.length === 2 && ga.some(x => x[0] === 'GA (Floor General Admission)' && /^Floor General Admission: mapped by hand/.test(x[1]))
      && ga.some(x => x[0] === 'GA (General Admission)' && /^General Admission: mapped by hand/.test(x[1])),
      'two names with one short name each say which, the full name in the tooltip', gaCell);
    console.log('  (D9) an event with no sectors anywhere');
    await t.eval("localStorage.setItem('__noSectors', '1'); localStorage.setItem('__names', '[]'); window.__namesSent = []; true");
    await t.reload();
    await openDrawer(t);
    await clickButton(t, /^Scan( again)?$/);
    await until(async () => /Scanned: \d+ listings/.test(await noticeText(t)), 60000);
    await clickButton(t, /^Sections/);
    const noSec = await until(async () => { const x = await namesView(); return /has no sections/.test(x) ? x : null; }, 4000);
    expect(!!noSec && /Air Albania Stadium's section names/.test(noSec), 'a venue with no sections says so, and offers its names as sections', noSec);
    await clickButton(t, /^Use these as the venue's sections$/);
    const nmAsked = await until(async () => { const x = await namesView(); return /Air Albania Stadium gets \d+ sections: E101/.test(x) ? x : null; }, 3000);
    expect(!!nmAsked && (await t.eval('(window.__namesSent || []).length')) === 0, 'it asks first, listing the sections', nmAsked);
    await clickButton(t, /^Yes, use them$/);
    const used = await until(async () => { const s = await t.eval('window.__namesSent || []'); return s.length ? s : null; }, 3000);
    expect(!!used && used[0].type === 'useAsVenueSections' && used[0].eventKey === 'ebileta:2153' && used[0].sections.some(s => s.code === 'E210') && used[0].sections.every(s => s.code),
      'Yes sends the names as sections', used);
    expect(!!(await until(async () => /Air Albania Stadium now has \d+ sections\./.test(await noticeText(t)), 3000)), 'and says so', await noticeText(t));
    await t.eval("localStorage.removeItem('__noSectors'); localStorage.removeItem('__names'); true");
    await t.reload();
    await openDrawer(t);
    await clickButton(t, /^Listings$/);

    console.log('\n== a page no event has (phase 2: plan 2.7)');
    const PAGE_LINK = 'https://www.viagogo.com' + EVENT_PATH;
    const linkBar = () => t.eval(`(${D}.querySelector('.dr-link') || {}).textContent || ''`);
    const barText = await until(async () => { const x = await linkBar(); return /No event has this viagogo event yet/.test(x) ? x : null; }, 4000);
    expect(!!barText && /Add to #1 Shqiperi - Bjellorusi\?/.test(barText) && /Create event from this page/.test(barText),
      'the bar offers Create event from this page, and Add to the event the page is guessed to be', barText);
    await clickButton(t, /^Create event from this page$/);
    const evForm = await until(() => t.eval(`(() => { const f = ${D}.querySelector('.dr-create .ev-form'); if (!f) return null;
      const inputs = [...f.querySelectorAll('input')];
      return { title: (inputs.find(i => i.placeholder === 'built from the fields above') || {}).value,
        day: (f.querySelector('input[type=date]') || {}).value, time: (f.querySelector('input[type=time]') || {}).value,
        venue: (f.querySelector('.ev-venue b') || {}).textContent || '', link: (inputs.find(i => /E-123456789/.test(i.placeholder)) || {}).value }; })()`), 4000);
    expect(!!evForm && evForm.title === 'Albania vs Belarus' && evForm.day === '2026-09-26' && evForm.time === '20:45' && /Air Albania Stadium/.test(evForm.venue) && evForm.link === PAGE_LINK,
      'Create: the form is filled from the page: home and away, the date and time, the venue matched, this page as the viagogo link', evForm);
    console.log('  screenshot:', await t.shot('vg-event-create.png'));
    await t.eval(`[...${D}.querySelectorAll('.dr-create button')].find(b => b.textContent === 'Cancel').click()`);
    expect(!!(await until(async () => /No event has this viagogo event yet/.test(await linkBar()), 2000)), 'Cancel brings the bar back');
    await t.eval("localStorage.setItem('__askLink', '1')");
    await clickButton(t, /^Add to #1 Shqiperi - Bjellorusi\?$/);
    const linkAsked = await until(async () => { const x = await linkBar(); return /Moving onto #1/.test(x) ? x : null; }, 3000);
    const sent1 = await t.eval('window.__evSent || []');
    expect(!!linkAsked && /Link and save/.test(linkAsked) && /Back/.test(linkAsked) && sent1.length === 1 && sent1[0].type === 'updateEventInfo' && sent1[0].key === 'ebileta:2153'
      && sent1[0].confirmed === false && sent1[0].fields.viagogo.includes(PAGE_LINK),
      'Add to: this page\'s link onto that event; what would move is asked first', { linkAsked, sent1 });
    await clickButton(t, /^Link and save$/);
    const added = await until(async () => { const x = await noticeText(t); return /This page is now on #1 Shqiperi - Bjellorusi\. 3 items moved onto it\./.test(x) ? x : null; }, 3000);
    const sent2 = await t.eval('window.__evSent || []');
    expect(!!added && sent2.length === 2 && sent2[1].confirmed === true, 'Link and save: sent again, confirmed, and it says what moved', { added, sent2 });
    await t.eval("localStorage.removeItem('__askLink')");
    /* now linked by its number alone (schema.sql filled it in): the page's address fills in, nothing asked */
    await t.eval(`localStorage.setItem('__links', ${JSON.stringify(JSON.stringify([{ market: 'viagogo', id: '161613516', url: '' }]))})`);
    await t.eval('window.__evSent = []');
    await t.reload();
    await openDrawer(t);
    const filled = await until(async () => { const s = await t.eval('window.__evSent || []'); return s.length ? s : null; }, 4000);
    expect(!!filled && filled.length === 1 && filled[0].key === 'ebileta:2153' && !filled[0].confirmed && JSON.stringify(filled[0].fields.viagogo) === JSON.stringify([PAGE_LINK]),
      'an event linked by the number alone gets this page\'s address, once', filled);
    expect(await linkBar() === '', 'a page an event links has no bar');
    const stageLine = () => t.eval(`(() => { const s = ${D}.querySelector('.dr-stage-line'); return s ? { text: s.textContent, buttons: s.querySelectorAll('button').length } : null; })()`);
    await t.eval(`(() => { const b = [...${D}.querySelectorAll('.dr-tabs button')].find(x => x.textContent === 'Listings'); if (b) b.click(); return true; })()`);
    const trackedStage = await until(stageLine, 3000);
    expect(!!trackedStage && trackedStage.text === 'Stage: TrackedBuy on eBileta ↗' && trackedStage.buttons === 0, 'a tracked event this page is on is Tracked, never Passed', trackedStage);
    const buy = await t.eval(`(() => { const a = ${D}.querySelector('.dr-stage-line a.dr-buy'); return a && { href: a.href, target: a.target }; })()`);
    expect(!!buy && buy.href === 'https://www.ebileta.al/event/2153' && buy.target === '_blank', 'the event is known: a link to its buy page on eBileta, in a new tab', buy);
    await t.eval("localStorage.removeItem('__links')");

    console.log('\n== the stage of a hand-made event this page is on (listing-score.md 7)');
    await t.eval(`localStorage.setItem('__hand', '1'); true`);
    await t.reload();
    await openDrawer(t);
    const handStage = await until(async () => { const s = await stageLine(); return s && /Listed/.test(s.text) ? s : null; }, 4000);
    expect(!!handStage && handStage.text === 'Stage: ListedPassed' && handStage.buttons === 1, 'on #7, made by hand, with your listing on its viagogo event: Listed, and Passed', handStage || await stageLine());
    await clickButton(t, /^Passed$/);
    const pinSent = await until(() => t.eval('(window.__pins || [])[0] || null'), 3000);
    expect(!!pinSent && pinSent.eventKey === 'ev:e7' && pinSent.passed === true, 'Passed asks the worker to pin it, for the team', pinSent);
    const passedStage = await until(async () => { const s = await stageLine(); return s && /^Stage: Passed/.test(s.text) ? s : null; }, 4000);
    expect(!!passedStage && /Undo passed$/.test(passedStage.text), 'then it is Passed, with Undo passed', passedStage || await stageLine());
    expect(/is Passed, for the whole team/.test(await noticeText(t)), 'and says so', await noticeText(t));
    await clickButton(t, /^Undo passed$/);
    const unpin = await until(() => t.eval('(window.__pins || [])[1] || null'), 3000);
    expect(!!unpin && unpin.eventKey === 'ev:e7' && unpin.passed === false, 'Undo passed clears it', unpin);
    expect(!!(await until(async () => { const s = await stageLine(); return s && s.text === 'Stage: ListedPassed'; }, 4000)), 'and it is Listed again');
    await t.eval(`localStorage.removeItem('__hand'); localStorage.removeItem('__pin'); true`);
    expect(t.errors.length === 0, 'no errors on the page', t.errors);
  } catch (e) {
    console.log('  ✗ crashed:', e.message);
    failures++;
  } finally { b.close(); }
  console.log(`\n${failures ? '✗ ' + failures + ' FAILED' : '✓ all event-page checks passed'} · ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(failures ? 1 : 0);
})();
