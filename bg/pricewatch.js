/* ------------------------------------------------------------------
 * Seat Tracker - price watch (service worker)
 *
 * docs/plans/price-watch.md (7.18.0). On a person's price watch PC (their
 * profiles.settings.priceWatch.device), every event where their Price watch
 * box runs is watched every 10-30 minutes (T4):
 *   1. a watch round is a scheduled scan of its own kind in bg/listscan.js
 *      (the same queue, the same politeness: one scan at a time on this PC,
 *      60-120 s apart, the robot-check pause), with no site lease, never
 *      stored as the team's scan and never moving the team's schedule;
 *   2. its tab first opens My listings on my.viagogo.com and reads the
 *      prices of this person's listings there (PW14), through
 *      content/sites/viagogo-price-read.js (viagogo's own getListings, read
 *      only, same origin: the extension has no host right on my.viagogo.com,
 *      so the worker cannot ask it itself), saved like any listings read;
 *   3. then the same tab goes to the event's page, filtered on the sections
 *      of those listings (D28), and the drawer hands the rows back;
 *   4. each listing is compared (SK.pricewatch.compare), the round is saved
 *      (save_price_comparisons) and the alerts go out (T12).
 *
 * A press on Update price (desktop button, phone command "price cmp=<id>",
 * the app) becomes a job through request_price_update, the only way in.
 * The price watch PC takes its queued jobs on the 30 s sync tick (T9) and
 * runs one at a time: My listings for that listing number in a background
 * tab, the live price read (PW25), a price ticket handed to
 * content/sites/viagogo-price-act.js (the one file that presses, through
 * content/act.js, §5), then the price read back up to 3 times over 30 s
 * (T11). Every PC of the person fails a press that waited past its button's
 * life for an offline PC, and tells them once per outage that their price
 * watch PC is offline (PW23).
 *
 * Kept: chrome.storage.local "priceWatch" ({ rounds: { <vg event id>: the
 * last round }, recent: the last 8 rounds and jobs }).
 *
 * Uses background.js (model, saveListings, saveFeatures, listingMoneyOf,
 * noteVgBlocked), bg/remote.js, bg/notify.js, bg/layouts.js and
 * core/pricewatch.js.
 * ------------------------------------------------------------------ */
'use strict';

const PriceWatch = (() => {
  const PW = () => SK.pricewatch;
  const KEY = 'priceWatch';
  const OFFLINE_MS = 15 * 60000;          // PW23
  const ONLINE_MS = 2 * 60000;            // a PC seen this recently is on
  const READY_MS = 45e3;                  // a tab's reader answers within this
  const READ_BACK = [5e3, 10e3, 15e3];    // T11: 3 tries over 30 s
  const STUCK_MS = 3 * 60000;             // a running job nobody here runs
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  let runningJob = 0;                     // the job this worker runs now

  const getLog = async () => {
    const x = (await chrome.storage.local.get(KEY))[KEY] || {};
    return { rounds: x.rounds || {}, recent: x.recent || [] };
  };
  const setLog = log => chrome.storage.local.set({ [KEY]: log });
  function remember(log, entry) {
    log.recent = [Object.assign({ at: Date.now() }, entry)].concat(log.recent || []).slice(0, 8);
  }

  /* ---------------- whose, what ------------------------------------------ */

  const settingsOf = m => PW().settingsOf(m.meId ? m.settingsFor(m.meId) : {});
  const isPricePc = m => !!(m.meId && m.device && settingsOf(m).device === m.device.id);
  const deviceOf = (m, id) => (m.devices || []).find(d => d && d.id === id) || null;
  const online = (d, now) => !!d && (now || Date.now()) - (Number(d.lastSeen) || 0) < ONLINE_MS;

  /* this person's active viagogo listings on an event, with tickets left */
  function listingsOn(m, ev, uid) {
    if (!ev) return [];
    const ids = new Set(SK.events.vgIdsOf(ev));
    return Object.values(m.listings || {}).filter(l => l && l.userId === uid && (l.market || 'viagogo') === 'viagogo'
      && SK.viagogo.listingStatus(l.status) === 'active' && Number(l.tickets) > 0 && Number(l.price) > 0
      && (l.eventKey === ev.key || (l.vgEventId && ids.has(String(l.vgEventId)))));
  }

  /* one person's Price watch boxes, with what each box needs to know */
  function ctxFor(m, uid) {
    const cfg = m.settingsFor(uid);
    const archived = new Set(cfg.archivedEvents || []);
    return {
      team: m.team, now: Date.now(),
      archivedOf: (u, key) => u === uid && archived.has(key),
      pricePcOf: u => (u === uid ? PW().settingsOf(cfg).device : ''),
      vgListingsOf: (u, key) => (u === uid ? listingsOn(m, m.events[key], uid).length : 0)
    };
  }

  /* the events this person watches: [{ ev, row, state, every, listings }] */
  function watchedOf(m, uid) {
    if (!uid) return [];
    const ctx = ctxFor(m, uid);
    const cfg = m.settingsFor(uid);
    const out = [];
    for (const row of Object.values(m.features || {})) {
      if (!row || row.userId !== uid || !row.features || !row.features.priceWatch) continue;
      const ev = m.events[row.eventKey];
      if (!ev) continue;
      const view = SK.features.viewOf(m.features, ev, uid, ctx);
      out.push({ ev, row, state: view.mine.priceWatch, every: PW().everyOf(row.numbers, cfg), listings: listingsOn(m, ev, uid) });
    }
    return out;
  }

  /* ---------------- the rounds (T4) -------------------------------------- */

  /* The watch rounds due on this PC, for bg/listscan.js's queue:
   * [{ kind: 'watch', eventKey, market, platformId, every, dueAt, overdueBy, never }] */
  async function due(m, now) {
    if (!isPricePc(m)) return [];
    const t = now || Date.now();
    const log = await getLog();
    const out = [];
    for (const w of watchedOf(m, m.meId)) {
      if (w.state.state !== 'running') continue;
      const vg = new Set(SK.events.vgIdsOf(w.ev));
      const ids = [...new Set(w.listings.map(l => String(l.vgEventId || '')).filter(id => vg.has(id)))];
      /* a listing read before its viagogo event was known: the event's own */
      if (!ids.length && vg.size === 1) ids.push([...vg][0]);
      for (const id of ids) {
        const last = (log.rounds[id] || {}).at || 0;
        const dueAt = last + w.every * 60000;
        if (last && dueAt > t) continue;
        out.push({ kind: 'watch', eventKey: w.ev.key, market: 'viagogo', platformId: id, every: w.every, dueAt, overdueBy: t - dueAt, never: !last });
      }
    }
    return out;
  }

  /* what one round covers: the listings on that viagogo event and the
   * page's address, filtered on their sections when the layout knows them */
  async function planOf(m, item) {
    const ev = m.events[item.eventKey];
    const listings = listingsOn(m, ev, m.meId).filter(l => !l.vgEventId || String(l.vgEventId) === String(item.platformId));
    let layout = null;
    try { layout = await Layouts.forEvent('viagogo', item.platformId); } catch (e) { layout = null; }
    const labels = [...new Set(listings.map(l => l.section).filter(Boolean))];
    const ids = layout ? SK.layouts.idsForLabels(layout, labels) : [];
    const problem = SK.layouts.filterProblem('viagogo', ids, layout, []);
    return {
      ev, listings, labels, ids: problem ? [] : ids, problem, layoutId: layout ? layout.layoutId : '',
      url: SK.layouts.filterUrl('viagogo', item.platformId, problem ? [] : ids)
    };
  }

  /* one question to a tab's reader or presser -> its answer, or null */
  async function ask(tabId, msg, ms) {
    try {
      return await Promise.race([chrome.tabs.sendMessage(tabId, msg), sleep(ms || 15e3).then(() => null)]);
    } catch (e) {
      return null;
    }
  }

  /* the tab's reader is there (its page loaded, its script answers) */
  async function readerReady(tabId) {
    const until = Date.now() + READY_MS;
    while (Date.now() < until) {
      const r = await ask(tabId, { type: 'pwRead', ping: true }, 3000);
      if (r && r.ready) return r;
      await sleep(1500);
    }
    return null;
  }

  /* My listings read for these listing numbers (and, first, their viagogo
   * event: one request when viagogo's search knows it) -> { items, error } */
  async function readListings(tabId, ids, vgEventId) {
    const want = new Set(ids.map(String));
    const items = new Map();
    if (vgEventId) {
      const r = await ask(tabId, { type: 'pwRead', q: String(vgEventId) });
      if (r && r.error) return { items: [], error: r.error };
      for (const it of (r && r.items) || []) if (want.has(it.id)) items.set(it.id, it);
    }
    for (const id of want) {
      if (items.has(id)) continue;
      await sleep(500 + Math.round(Math.random() * 300));
      const r = await ask(tabId, { type: 'pwRead', q: id });
      if (r && r.error) return { items: [...items.values()], error: r.error };
      const it = ((r && r.items) || []).find(x => x.id === id);
      if (it) items.set(id, it);
    }
    return { items: [...items.values()], error: '' };
  }

  /* bg/listscan.js opened the round's tab on My listings: the fresh prices
   * (PW14), saved like any listings read, then the address of the event
   * page -> { ok, url, plan, why, bot } */
  async function prepare(m, item, tabId) {
    const plan = await planOf(m, item);
    if (!plan.listings.length) return { ok: false, why: 'no active viagogo listing of yours on it' };
    if (!(await readerReady(tabId))) return { ok: false, why: "My listings didn't load" };
    const r = await readListings(tabId, plan.listings.map(l => l.id), item.platformId);
    if (r.error) return { ok: false, why: r.error === 'signed_out' ? 'not signed in to viagogo' : `My listings: ${r.error}`, signedOut: r.error === 'signed_out' };
    if (r.items.length) await saveListings(r.items, m.meId, { partial: true }).catch(() => null);
    return { ok: true, url: plan.url, plan: { ids: plan.ids, labels: plan.labels, problem: plan.problem, layoutId: plan.layoutId, listings: plan.listings.map(l => l.id) }, fresh: r.items };
  }

  /* the URL the round's tab opens first */
  function readUrl(m, item) {
    const ev = m.events[item.eventKey];
    const first = listingsOn(m, ev, m.meId)[0];
    return first ? SK.util.viagogoUrl(first.id) : 'https://my.viagogo.com/listings/';
  }

  /* the teammates' viagogo listings by number -> their names (PW5) */
  function teamNames(m) {
    const out = {};
    for (const t of Object.values(m.teamPrices || {})) {
      if (!t || !t.userId || t.userId === m.meId || (t.market && t.market !== 'viagogo')) continue;
      out[String(t.id)] = ((m.profiles || {})[t.userId] || {}).displayName || 'a teammate';
    }
    return out;
  }

  /* The round's rows came back (bg/listscan.js finish): compare, save,
   * alert. job: the listscan job (kind 'watch'); r: { ok, rows, why, bot }
   * -> { result, why, compared } */
  async function afterScan(job, r) {
    const m = await model();
    const log = await getLog();
    const id = String(job.platformId);
    const round = { at: Date.now(), eventKey: job.eventKey, vgEventId: id, title: job.title };
    if (!r || !r.ok || !Array.isArray(r.rows)) {
      Object.assign(round, { result: 'failed', why: (r && r.why) || 'the scan did not finish' });
      log.rounds[id] = round;
      remember(log, Object.assign({ kind: 'round' }, round));
      await setLog(log);
      return round;
    }
    const cfg = m.settingsFor(m.meId);
    const pw = PW().settingsOf(cfg);
    const ev = m.events[job.eventKey];
    const row = Object.values(m.features || {}).find(f => f && f.userId === m.meId && f.eventKey === job.eventKey);
    const every = PW().everyOf(row && row.numbers, cfg);
    const fresh = new Map(((job.watch && job.watch.fresh) || []).map(x => [String(x.id), x]));
    const mine = listingsOn(m, ev, m.meId).filter(l => !l.vgEventId || String(l.vgEventId) === id);
    const names = teamNames(m);
    const prevOf = lid => ((m.priceCmp || {})[lid]) || null;
    const out = [];
    for (const l of mine) {
      const f = fresh.get(l.id);
      const own = {
        id: l.id, price: f && f.price > 0 ? f.price : l.price, currency: (f && f.currency) || l.currency, tickets: f ? f.tickets : l.tickets,
        section: (f && f.section) || l.section, eventKey: job.eventKey, vgEventId: id
      };
      const money = listingMoneyOf(m, Object.assign({}, l, { price: own.price, payout: f && f.payout !== null ? f.payout : l.payout, tickets: own.tickets }));
      const cmp = PW().compare(own, r.rows, prevOf(l.id), names, { gap: pw.gap, maxDrop: pw.maxDrop, money, deviceId: m.device.id });
      if (cmp) out.push(cmp);
    }
    let ids = {};
    if (out.length) {
      try {
        ids = await Remote.savePriceComparisons(out, PW().keepMin(every));
      } catch (e) {
        Object.assign(round, { result: 'failed', why: `not saved (${e.message || e})` });
        log.rounds[id] = round;
        remember(log, Object.assign({ kind: 'round' }, round));
        await setLog(log);
        return round;
      }
    }
    const behind = out.filter(c => c.ahead_n > 0).length;
    Object.assign(round, { result: 'compared', compared: out.length, skipped: mine.length - out.length, behind });
    log.rounds[id] = round;
    remember(log, Object.assign({ kind: 'round' }, round));
    await setLog(log);
    for (const c of out) {
      c.id = ids[c.listing_id] || null;
      c.at = new Date().toISOString();
      if (c.alert && c.id) await alertAhead(m, ev, c, pw).catch(() => false);
    }
    return round;
  }

  /* ---------------- alerts (T12) ------------------------------------------ */

  const notifId = listingId => `pw:${listingId}`;
  const cmdUrl = cfg => (cfg.cmdTopic ? `${cfg.ntfyServer}/${encodeURIComponent(cfg.cmdTopic)}` : '');

  /* Competitor ahead: one per listing, replaced in place by its refresh (PW26) */
  async function alertAhead(m, ev, cmp, pw) {
    const cfg = m.settingsFor(m.meId);
    const t = PW().alertText(cmp, ev, { maxDrop: pw.maxDrop });
    const open = SK.util.viagogoUrl(cmp.listing_id);
    const buttons = (t.button ? [{ title: PW().buttonLabel(cmp), priceCmp: cmp.id }] : []).concat([{ title: 'Open listing', url: open }]);
    const url = cmdUrl(cfg);
    const actions = (t.button && url ? [{ action: 'http', label: PW().buttonLabel(cmp), url, method: 'POST', body: PW().command(cmp.id), clear: true }] : [])
      .concat([{ action: 'view', label: 'Open listing', url: open, clear: false }]);
    return Notify.send('priceAhead', {
      userId: m.meId, eventKey: ev ? ev.key : null, title: t.title, message: t.message, click: open, noScan: true,
      always: true, notifId: notifId(cmp.listing_id), sequenceId: `pw-${cmp.listing_id}`,
      priority: cmp.alert === 'refresh' ? 2 : undefined, buttonsOverride: buttons, actionsOverride: actions,
      data: { comparisonId: cmp.id, listingId: cmp.listing_id, suggest: cmp.suggest }
    });
  }

  async function alertUpdated(m, job, cmp) {
    const ev = m.events[job.event_key] || null;
    const t = PW().updatedText(job, ev, cmp);
    const open = SK.util.viagogoUrl(job.listing_id);
    return Notify.send('priceUpdated', {
      userId: m.meId, eventKey: job.event_key || null, title: t.title, message: t.message, click: open, clickLabel: 'My listings', noScan: true,
      always: true, notifId: notifId(job.listing_id), sequenceId: `pw-${job.listing_id}`,
      buttonsOverride: [{ title: 'My listings', url: open }], actionsOverride: [{ action: 'view', label: 'My listings', url: open, clear: true }],
      data: { jobId: job.id, listingId: job.listing_id }
    });
  }

  async function alertFailed(m, job, reason, live, cmp) {
    const ev = m.events[job.event_key] || null;
    const t = PW().failedText(job, ev, reason, live, cmp);
    const open = SK.util.viagogoUrl(job.listing_id);
    return Notify.send('priceUpdateFailed', {
      userId: m.meId, eventKey: job.event_key || null, title: t.title, message: t.message, click: open, noScan: true,
      always: true, notifId: notifId(job.listing_id), sequenceId: `pw-${job.listing_id}`,
      buttonsOverride: [{ title: 'Open listing', url: open }], actionsOverride: [{ action: 'view', label: 'Open listing', url: open, clear: true }],
      data: { jobId: job.id || null, listingId: job.listing_id, reason }
    });
  }

  /* ---------------- a press (T9) ------------------------------------------ */

  /* the comparison of a press, from the mirror (any listing's latest) */
  function cmpById(m, id) {
    return Object.values(m.priceCmp || {}).find(c => c && String(c.id) === String(id)) || null;
  }

  /* Update price pressed here (a desktop button, the popup), or on the phone
   * (the "price" command) -> { ok, jobId } | { ok: false, reason, text } */
  async function press(cmpId, via) {
    const m = await model();
    if (!m.meId) return { ok: false, reason: 'other', text: 'Not signed in on this PC.' };
    const id = Number(cmpId);
    if (!(id > 0)) return { ok: false, reason: 'other', text: 'Which comparison? price cmp=<number>' };
    try {
      const jobId = await Remote.requestPriceUpdate(id, via || 'desktop');
      await Remote.pull().catch(() => null);
      /* on the price watch PC itself: at once, not at the next tick */
      if (isPricePc(m)) setTimeout(() => { jobs().catch(() => {}); }, 500);
      return { ok: true, jobId };
    } catch (e) {
      const reason = PW().reasonOf(e);
      const cmp = cmpById(m, id);
      const text = PW().reasonText(reason);
      if (cmp && via !== 'phone') {
        const job = { listing_id: cmp.listing_id, from_price: cmp.own_real, to_price: cmp.suggest, currency: cmp.currency, event_key: cmp.event_key, section: cmp.section };
        await alertFailed(m, job, reason, null, cmp).catch(() => false);
      }
      return { ok: false, reason, text };
    }
  }

  /* ---------------- the jobs (T9-T11) ------------------------------------- */

  /* Every sync tick, on every PC of the person:
   *   the price watch PC runs its oldest queued job (one at a time), and
   *   fails one left running by a worker that stopped;
   *   any PC fails a press that waited past its button's life (the PC
   *   offline, T9), and says once per outage that the PC is offline (PW23). */
  async function jobs() {
    const m = await model();
    if (!m.meId) return null;
    const now = Date.now();
    const list = Object.values(m.priceJobs || {}).filter(j => j && j.user_id === m.meId).sort((a, b) => a.id - b.id);
    const cfg = m.settingsFor(m.meId);
    const pw = PW().settingsOf(cfg);
    const here = isPricePc(m);
    for (const j of list) {
      if (j.status === 'queued' && now > expiryOf(m, j)) {
        if (await Remote.setPriceUpdate(j.id, 'failed', 'pc_offline').catch(() => false)) await alertFailed(m, j, 'pc_offline', null, (m.priceCmp || {})[j.listing_id]).catch(() => false);
        continue;
      }
      if (here && j.status === 'running' && j.device_id === m.device.id && runningJob !== j.id
        && now - (Date.parse(j.started_at) || now) > STUCK_MS) {
        if (await Remote.setPriceUpdate(j.id, 'failed', 'timeout').catch(() => false)) await alertFailed(m, j, 'timeout', null, null).catch(() => false);
      }
    }
    if (here && !runningJob) {
      const next = list.find(j => j.status === 'queued' && j.device_id === m.device.id);
      if (next) run(next, pw).catch(() => {});
    }
    await offline(m, pw, now).catch(() => false);
    return true;
  }

  /* when a queued press stops waiting: its comparison's next one + 5 min */
  function expiryOf(m, j) {
    const cmp = (m.priceCmp || {})[j.listing_id];
    const row = Object.values(m.features || {}).find(f => f && f.userId === m.meId && f.eventKey === j.event_key);
    const every = PW().everyOf(row && row.numbers, m.settingsFor(m.meId));
    const base = cmp && String(cmp.id) === String(j.comparison_id) ? cmp : { at: j.created_at };
    return PW().expiresAt(base, every) || (Date.parse(j.created_at) || Date.now()) + (every * 60000 + PW().GRACE_MS);
  }

  /* PW23: the price watch PC has not been seen for 15 minutes while
   * something is watched: once per outage, from any PC of the person */
  async function offline(m, pw, now) {
    if (!pw.device || isPricePc(m)) return false;
    if (!watchedOf(m, m.meId).some(w => w.state.state === 'running' || w.state.state === 'waiting')) return false;
    const d = deviceOf(m, pw.device);
    const seen = d ? Number(d.lastSeen) || 0 : 0;
    if (d && now - seen < OFFLINE_MS) return false;
    if (!(await Remote.markHandled(`once:pwoffline:${pw.device}:${seen}`, m.meId))) return false;
    const t = PW().offlineText(d ? d.name || d.id : pw.device, seen);
    await Notify.send('pricePcOffline', { userId: m.meId, title: t.title, message: t.message, noScan: true, click: chrome.runtime.getURL('popup/popup.html?page=1') });
    return true;
  }

  /* opens a tab for a job: inactive in the last window, or a minimized
   * window of its own (P14) -> { tabId, windowId } | null */
  async function openTab(url) {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
    if (win && win.id !== undefined) {
      const tab = await chrome.tabs.create({ windowId: win.id, url, active: false });
      chrome.tabs.update(tab.id, { muted: true }).catch(() => {});
      return { tabId: tab.id, windowId: 0 };
    }
    const made = await chrome.windows.create({ url, state: 'minimized', focused: false }).catch(() => null);
    if (!made || !made.tabs || !made.tabs.length) return null;
    return { tabId: made.tabs[0].id, windowId: made.id };
  }
  const closeTab = t => (t ? (t.windowId ? chrome.windows.remove(t.windowId) : chrome.tabs.remove(t.tabId)).catch(() => {}) : null);

  /* One job, start to end. Its own failures fail it with a reason, once. */
  async function run(job, pw) {
    runningJob = job.id;
    const m = await model();
    const cmp = (m.priceCmp || {})[job.listing_id] || null;
    let tab = null;
    const end = async (status, reason, live, readBack) => {
      const ok = await Remote.setPriceUpdate(job.id, status, status === 'failed' ? reason : null, status === 'done' ? readBack : null).catch(() => false);
      const log = await getLog();
      remember(log, { kind: 'job', jobId: job.id, listingId: job.listing_id, from: Number(job.from_price), to: Number(job.to_price), result: status, reason: reason || '' });
      await setLog(log);
      if (ok && status === 'done') await alertUpdated(m, job, cmp).catch(() => false);
      if (ok && status === 'failed') await alertFailed(m, job, reason, live, cmp).catch(() => false);
      return status;
    };
    try {
      /* out of date before it starts: a newer comparison exists (T9) */
      if (cmp && job.comparison_id && String(cmp.id) !== String(job.comparison_id)) return await end('failed', 'stale');
      if (!(await Remote.setPriceUpdate(job.id, 'running').catch(() => false))) return 'gone';
      const from = Number(job.from_price), to = Number(job.to_price);
      const pre = PW().checks({ from, to }, undefined, { maxDrop: pw.maxDrop });
      if (pre) return await end('failed', pre);
      const { vgBlockedUntil } = await chrome.storage.local.get('vgBlockedUntil');
      if (Number(vgBlockedUntil) > Date.now()) return await end('failed', 'robot');
      tab = await openTab(SK.util.viagogoUrl(job.listing_id));
      if (!tab) return await end('failed', 'pc_offline');
      if (!(await readerReady(tab.tabId))) return await end('failed', 'layout');
      /* PW25: the price on viagogo now is still the one the alert was based on */
      const before = await readListings(tab.tabId, [job.listing_id], '');
      if (before.error) return await end('failed', before.error === 'signed_out' ? 'signed_out' : 'site_error');
      const live = before.items[0];
      if (!live) return await end('failed', 'not_found');
      const why = PW().checks({ from, to }, live.price, { maxDrop: pw.maxDrop });
      if (why) return await end('failed', why, live.price);
      /* the price ticket: one save, this listing, these two prices (§5) */
      const said = await ask(tab.tabId, {
        type: 'pwPrice', ticket: { jobId: job.id, listingId: String(job.listing_id), from, to, currency: job.currency || live.currency, maxDrop: pw.maxDrop }
      }, PW().JOB_TIMEOUT_MS);
      if (!said) return await end('failed', 'timeout');
      if (!said.ok) {
        if (said.reason === 'robot') await noteVgBlocked({ by: 'pricewatch', why: 'a bot check on a price update' }).catch(() => {});
        return await end('failed', said.reason || 'layout', said.live);
      }
      /* T11: read back, up to 3 times over 30 s; only an exact match is done */
      let back = null;
      for (const wait of READ_BACK) {
        await sleep(wait);
        const r = await readListings(tab.tabId, [job.listing_id], '');
        back = r.items[0] || back;
        if (back && Number(back.price) === to) break;
      }
      if (back) await saveListings([back], m.meId, { partial: true }).catch(() => null);
      if (!back || Number(back.price) !== to) return await end('failed', 'read_back', back ? back.price : null);
      return await end('done', '', null, to);
    } catch (e) {
      return end('failed', 'other');
    } finally {
      await closeTab(tab);
      runningJob = 0;
    }
  }

  /* ---------------- for the popup, the drawer, the app's twin ------------- */

  /* -> { settings, device: { id, name, online, since } | null, pcs: [{ id,
   *      label, online, thisPc }], here, events: { <key>: { ticked, every,
   *      own, state, text, line, listings: [{ id, section, price, currency,
   *      cmp }], nextAt, last } }, jobs: [the newest 10], recent } */
  async function status(m) {
    const now = Date.now();
    if (!m.meId) return null;
    const cfg = m.settingsFor(m.meId);
    const pw = PW().settingsOf(cfg);
    const log = await getLog();
    const d = pw.device ? deviceOf(m, pw.device) : null;
    const here = !!(m.device && pw.device === m.device.id);
    const device = pw.device ? {
      id: pw.device, name: d ? d.name || d.id : 'a PC no longer listed', online: here || online(d, now),
      since: d ? Number(d.lastSeen) || 0 : 0, version: d ? d.version || '' : ''
    } : null;
    const pcs = (m.devices || []).filter(x => x && x.userId === m.meId).map(x => ({
      id: x.id, label: `${x.name || x.id}${m.device && x.id === m.device.id ? ' (this PC)' : ''}${online(x, now) || (m.device && x.id === m.device.id) ? '' : ' · offline'}`,
      online: online(x, now) || !!(m.device && x.id === m.device.id), thisPc: !!(m.device && x.id === m.device.id)
    }));
    const events = {};
    for (const w of watchedOf(m, m.meId)) {
      const vg = SK.events.vgIdsOf(w.ev);
      const rounds = vg.map(id => log.rounds[id]).filter(Boolean);
      const last = rounds.sort((a, b) => b.at - a.at)[0] || null;
      const nextAt = w.state.state === 'running' ? (last ? last.at + w.every * 60000 : now) : null;
      const why = w.state.state !== 'running' ? '' : last && last.result === 'failed' ? `last round failed: ${last.why}` : '';
      events[w.ev.key] = {
        ticked: true, every: w.every, own: !!(w.row.numbers && w.row.numbers.priceWatchMin), state: w.state.state, text: w.state.text,
        line: w.state.state === 'running' || w.state.state === 'waiting'
          ? PW().statusLine({ listings: w.listings, device: device ? Object.assign({}, device) : null, next: nextAt, why })
          : `Price watch · ${w.state.text}`,
        listings: w.listings.map(l => ({ id: l.id, section: l.section, price: l.price, currency: l.currency, cmp: (m.priceCmp || {})[l.id] || null })),
        nextAt, last
      };
    }
    const jobsList = Object.values(m.priceJobs || {}).filter(j => j && j.user_id === m.meId).sort((a, b) => b.id - a.id).slice(0, 10);
    return { settings: pw, device, pcs, here, events, jobs: jobsList, recent: log.recent };
  }

  /* Price watch on or off for an event, and its own interval (the 9th
   * Features box, T1; null = your setting) */
  async function setWatch(m, eventKey, on, every) {
    const fields = { eventKey, features: { priceWatch: !!on }, numbers: {} };
    if (every !== undefined) fields.numbers.priceWatchMin = every === null || every === '' ? null : Number(every);
    return saveFeatures(fields, m.meId);
  }

  return {
    due, readUrl, prepare, afterScan, press, jobs, status, setWatch, isPricePc, watchedOf, listingsOn,
    /* for tests */
    _run: run, _expiryOf: expiryOf, _offline: offline
  };
})();
