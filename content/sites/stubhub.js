/* ------------------------------------------------------------------
 * Seat Tracker - StubHub My listings and My sales (stubhub.ie/my/…)
 *
 * docs/plans/stubhub.md phase 4 (H1, H3, H6, L1, L2). The sidebar only:
 * nothing on StubHub's page is clicked, typed into or changed. When the page
 * opens (once per load) or Scan is pressed, it asks StubHub's own lists of
 * your events, listings and sales — the addresses the page itself uses, with
 * your login, a plain GET each, a moment apart (core/stubhub.js myUrls) —
 * through content/sites/stubhub-page.js, which asks them with the page's own
 * hand and drops the buyer's details before the answer leaves the page.
 *   - Listings: every event's listings, saved as "sh:<listing number>"
 *     (bg/events.js sweepListings, market stubhub): one typed in the app with
 *     the same number is updated and keeps its tickets. What StubHub's list
 *     no longer has is reported, never changed.
 *   - Sales: every sale, saved as "sh:<order number>" (saveSales): one typed
 *     with Sold on StubHub… is updated; Paid set in the app stays.
 * Registered by bg/stubhub.js once this PC turned StubHub on.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';
  const SK = globalThis.SK;
  if (!SK || !SK.ui || !SK.shell || !SK.stubhub) return;
  const ui = SK.ui;
  const SH = SK.stubhub;
  const GAP = 450;        // between two asks, plus up to 300 ms: never a burst

  let sidebar = null, mode = null, scan = null, autoDone = false;

  /* ---------------- asking through the page ------------------------- */
  const waiting = new Map();
  let seq = 0;
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== SH.SOURCE || e.data.kind !== 'got') return;
    const w = waiting.get(e.data.id);
    if (w) { waiting.delete(e.data.id); w(e.data); }
  });
  function ask(path) {
    return new Promise((resolve, reject) => {
      const id = `g${++seq}-${Date.now()}`;
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('StubHub\'s page did not answer: reload it and Scan again.')); }, 25000);
      waiting.set(id, d => {
        clearTimeout(timer);
        if (d.status === 401 || d.status === 403) return reject(new Error('StubHub says you are signed out: sign in to StubHub, then Scan again.'));
        if (!(d.status >= 200 && d.status < 300) || !d.json) return reject(new Error(`StubHub answered ${d.status || 'nothing'}${d.error ? ` (${d.error})` : ''}.`));
        resolve(d.json);
      });
      window.postMessage({ source: SH.SOURCE, kind: 'get', id, path }, location.origin);
    });
  }
  const pause = () => new Promise(r => setTimeout(r, GAP + Math.round(Math.random() * 300)));
  const seller = () => SH.sellerIdOf(document.cookie);
  const redraw = () => { if (sidebar) sidebar.render(); };

  /* ---------------- reading ----------------------------------------- */

  async function scanListings(ctx) {
    if (scan && !scan.done) return;
    const who = seller();
    scan = { kind: 'listings', events: 0, of: 0, read: 0, done: false, error: '', result: null };
    redraw();
    const items = [];
    let complete = false;
    try {
      if (!who) throw new Error('Signed out of StubHub: sign in, then Scan listings.');
      const events = [];
      for (let page = 0; page < 50; page++) {
        const r = SH.myEventsOf(await ask(SH.myUrls.events(who, page)));
        events.push(...r.events.filter(e => !events.some(x => x.eventId === e.eventId)));
        if (r.last || !r.events.length) break;
        await pause();
      }
      scan.of = events.length;
      for (const ev of events) {
        await pause();
        for (let page = 0; page < 50; page++) {
          const r = SH.myListingsOf(await ask(SH.myUrls.listings(who, ev.eventId, page)), ev);
          items.push(...r.listings.filter(l => !items.some(x => x.id === l.id)));
          if (r.last || !r.listings.length) break;
          await pause();
        }
        scan.events++;
        scan.read = items.length;
        redraw();
      }
      complete = true;
    } catch (e) {
      scan.error = e.message;
    }
    try {
      /* a whole read compares (what is no longer there is reported); a read
       * cut short only saves what it saw */
      if (complete) scan.result = await ui.send('sweepListings', { market: 'stubhub', items, complete: true });
      else if (items.length) scan.result = await ui.send('saveListings', { items });
    } catch (e) {
      scan.error = scan.error || e.message;
    }
    scan.done = true;
    scan.at = Date.now();
    if (ctx) ctx.notice(scan.error || `${items.length} StubHub listing${items.length === 1 ? '' : 's'} read in ${scan.events} event${scan.events === 1 ? '' : 's'}.`, !!scan.error);
    if (sidebar) { sidebar.render(); sidebar.refresh(true); }
  }

  async function scanSales(ctx) {
    if (scan && !scan.done) return;
    const who = seller();
    scan = { kind: 'sales', read: 0, total: null, done: false, error: '', saved: 0 };
    redraw();
    const items = [];
    try {
      if (!who) throw new Error('Signed out of StubHub: sign in, then Scan sales.');
      for (let start = 0; start < 2000; start += 20) {
        const r = SH.mySalesOf(await ask(SH.myUrls.sales(who, start)));
        items.push(...r.sales.filter(s => !items.some(x => x.id === s.id)));
        scan.read = items.length;
        scan.total = r.total;
        redraw();
        if (!r.count || (r.total !== null && items.length >= r.total)) break;
        await pause();
      }
    } catch (e) {
      scan.error = e.message;
    }
    try {
      for (let i = 0; i < items.length; i += 100) {
        const res = await ui.send('saveSales', { items: items.slice(i, i + 100) });
        scan.saved += (res && res.saved) || 0;
      }
    } catch (e) {
      scan.error = scan.error || e.message;
    }
    scan.done = true;
    scan.at = Date.now();
    if (ctx) ctx.notice(scan.error || `${items.length} StubHub sale${items.length === 1 ? '' : 's'} read · ${scan.saved} new or changed.`, !!scan.error);
    if (sidebar) { sidebar.render(); sidebar.refresh(true); }
  }

  /* ---------------- drawing ----------------------------------------- */

  const money = (n, cur) => (n === null || n === undefined ? '—' : `${SK.profit && SK.profit.formatMoney ? SK.profit.formatMoney(n, cur) : `${n} ${cur || ''}`}`);
  const readWord = x => (x.seenBy === 'app' ? 'typed in the app' : `read on StubHub ${SK.util.ago(x.seenAt)}`);
  const myListings = st => ((st && st.listings) || []).filter(l => l.market === 'stubhub' && !l.readOnly);
  const mySales = st => ((st && st.sales) || []).filter(s => s.market === 'stubhub' && !s.readOnly);

  function groupBy(list, key) {
    const out = new Map();
    for (const x of list) {
      const k = key(x) || 'No event';
      if (!out.has(k)) out.set(k, []);
      out.get(k).push(x);
    }
    return [...out.entries()];
  }

  function scanLine(slot) {
    if (!scan) return;
    if (!scan.done) {
      slot.append(ui.el('p', 'note', scan.kind === 'listings'
        ? `Reading StubHub's list · ${scan.events} of ${scan.of || '?'} events · ${scan.read} listings…`
        : `Reading StubHub's list · ${scan.read}${scan.total !== null ? ` of ${scan.total}` : ''} sales…`));
      return;
    }
    if (scan.error) slot.append(ui.el('p', 'vg-why warn', scan.error));
    const r = scan.result;
    if (scan.kind === 'listings' && r && Array.isArray(r.unseen) && r.unseen.length) {
      const box = ui.el('div', 'note sh-unseen');
      box.append(ui.el('b', null, `Not on StubHub's list now (${r.unseen.length}): `),
        document.createTextNode(r.unseen.map(u => `${u.section ? ui.secText(u.section) : '?'} · ${String(u.id).replace(/^sh:/, '')}${u.typed ? ' (typed in the app)' : ''}`).join(', ')),
        ui.el('span', null, '. Nothing was changed: end them in the app if they are gone.'));
      slot.append(box);
    }
  }

  function renderListings(slot, ctx) {
    const st = ctx.state;
    const list = myListings(st);
    const busy = scan && !scan.done;
    const bar = ui.el('div', 'row-acts');
    const b = ui.button('Scan listings', 'primary mini', () => scanListings(ctx), 'Read every event\'s listings from StubHub\'s own list');
    b.disabled = !!busy;
    bar.append(b);
    slot.append(bar);
    scanLine(slot);
    if (!list.length) { slot.append(ui.el('p', 'note', busy ? 'Saving as it reads…' : 'No StubHub listing saved yet. Scan listings reads them all.')); return; }
    const head = ui.el('div', 'sk-section-title', `StubHub listings · ${list.length}`);
    const host = ui.el('ul', 'reqs sh-mine');
    for (const [title, rows] of groupBy(list, l => l.title)) {
      host.append(ui.el('li', 'sh-ev', title));
      for (const l of rows) {
        const li = ui.el('li', 'sh-row');
        li.dataset.id = l.id;
        li.append(
          ui.el('b', null, `${l.section ? ui.secText(l.section) : '?'}${l.row ? ` · row ${l.row}` : ''}`),
          ui.el('span', null, ` ${l.tickets ?? '?'} × ${money(l.price, l.currency)} · ${l.status || '—'}`),
          ui.el('small', null, ` · ${String(l.id).replace(/^sh:/, '')} · ${readWord(l)}`)
        );
        host.append(li);
      }
    }
    slot.append(head, host);
  }

  function renderSales(slot, ctx) {
    const st = ctx.state;
    const list = mySales(st);
    const busy = scan && !scan.done;
    const bar = ui.el('div', 'row-acts');
    const b = ui.button('Scan sales', 'primary mini', () => scanSales(ctx), 'Read every sale from StubHub\'s own list');
    b.disabled = !!busy;
    bar.append(b);
    slot.append(bar);
    scanLine(slot);
    if (!list.length) { slot.append(ui.el('p', 'note', busy ? 'Saving as it reads…' : 'No StubHub sale saved yet. Scan sales reads them all.')); return; }
    const head = ui.el('div', 'sk-section-title', `StubHub sales · ${list.length}`);
    const host = ui.el('ul', 'reqs sh-mine');
    const sorted = list.slice().sort((a, b) => String(b.soldAt || b.soldOn).localeCompare(String(a.soldAt || a.soldOn)));
    for (const [title, rows] of groupBy(sorted, s => s.title)) {
      host.append(ui.el('li', 'sh-ev', title));
      for (const s of rows) {
        const li = ui.el('li', 'sh-row');
        li.dataset.id = s.id;
        li.append(
          ui.el('b', null, `Order ${String(s.id).replace(/^sh:/, '')}`),
          ui.el('span', null, ` ${s.section ? ui.secText(s.section) : '?'}${s.row ? ` · row ${s.row}` : ''} · ${s.tickets ?? '?'} tkt · ${money(s.amount, s.currency)} · ${s.status || 'not paid yet'}`),
          ui.el('small', null, ` · sold ${String(s.soldAt || s.soldOn || '').slice(0, 10) || '—'} · ${readWord(s)}`)
        );
        host.append(li);
      }
    }
    slot.append(head, host);
  }

  /* ---------------- following the page ------------------------------ */

  function start(next) {
    mode = next;
    scan = null;
    autoDone = false;
    sidebar = SK.shell.create({
      site: 'stubhub',
      pageKey: mode,
      slotFirst: true,
      side: 'right',
      title: () => (mode === 'sales' ? 'StubHub sales' : 'StubHub listings'),
      subtitle: st => {
        if (!seller()) return 'Signed out of StubHub';
        const n = mode === 'sales' ? mySales(st).length : myListings(st).length;
        return `${n} saved${scan && scan.at ? ` · read ${SK.util.ago(scan.at)}` : ''}`;
      },
      renderSlot: (slot, ctx) => (mode === 'sales' ? renderSales(slot, ctx) : renderListings(slot, ctx)),
      /* once per page load, when the sidebar has its state: read them by itself */
      onState: st => {
        if (autoDone || !st || !st.auth || !st.auth.signedIn || !sidebar || !seller()) return;
        if (!SK.settings.panelOn(st.settings, 'stubhub', mode)) return;
        autoDone = true;
        setTimeout(() => (mode === 'sales' ? scanSales(sidebar && sidebar.ctx) : scanListings(sidebar && sidebar.ctx)), 800);
      }
    });
  }

  function stop() {
    if (!sidebar) return;
    sidebar.destroy();
    sidebar = null;
    mode = null;
  }

  let lastHref = '';
  function follow() {
    if (!ui.alive()) { stop(); clearInterval(timer); return; }
    if (location.href === lastHref) return;
    lastHref = location.href;
    const next = SH.myPageOf(location) || null;
    if (next === mode) return;
    stop();
    if (next) start(next);
  }
  const timer = setInterval(follow, 1000);
  follow();
})();
