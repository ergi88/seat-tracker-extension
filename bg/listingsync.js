/* ------------------------------------------------------------------
 * Seat Tracker - Sync listings, pressed in the app (service worker)
 *
 * core/listingsync.js has the rules. A press in the app is a job in
 * listing_syncs (request_listing_sync, the only way in), for one PC of the
 * person's. On every sync tick, on every PC of theirs:
 *   1. a job no PC took in 3 minutes, or left running for 5 (its PC went
 *      away), is failed as timeout, and they are told once (whichever PC of
 *      theirs moves it first);
 *   2. the job's own PC runs its oldest queued job, one at a time:
 *      - it starts it, and pushes "Listing sync started";
 *      - opens My listings on my.viagogo.com in a background tab (the
 *        extension has no host right there, so only the page can ask
 *        viagogo, through content/sites/viagogo-price-read.js, read only);
 *      - reads every listing page by page (viagogo's own getListings, every
 *        status, 100 a page, half a second apart);
 *      - saves them as one complete read with sweepListings (bg/events.js,
 *        the sidebar's own "read all your listings" write);
 *      - ends the job with what it read, and pushes "Listing sync done".
 *   A PC signed out of viagogo (401/403, or My listings sent to the sign-in
 *   page), a robot-check pause, a page that never loads or an error ends it
 *   as failed, with the reason, and "Listing sync failed".
 * The pushes come through mute and quiet hours. The end is also an Inbox
 * row, never a pop-up on a PC (SK.settings NOTIFY_TYPES inbox).
 *
 * Uses background.js (model), bg/events.js (sweepListings), bg/remote.js,
 * bg/notify.js and core/listingsync.js. Exposed as ListingSync.
 * ------------------------------------------------------------------ */
'use strict';

const ListingSync = (() => {
  const LS = () => SK.listingSync;
  const MY_LISTINGS = 'https://my.viagogo.com/listings/';
  const READY_MS = 45e3;                  // the tab's reader answers within this
  const PAGE_GAP = 500;                   // between two pages, plus up to 0.3 s
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  let runningJob = 0;                     // the job this worker runs now

  const deviceOf = (m, id) => (m.devices || []).find(d => d && d.id === id) || null;
  const nameOf = (m, id) => {
    const d = deviceOf(m, id) || (m.device && m.device.id === id ? m.device : null);
    return String((d && d.name) || '').trim() || 'Your PC';
  };

  /* one notice to you: the push, and (done, failed) the Inbox row */
  function tell(m, type, text, job) {
    return Notify.send(type, {
      userId: m.meId, title: text.title, message: text.message, click: MY_LISTINGS, clickLabel: 'My listings',
      noScan: true, always: true, data: { listingSync: job.id }
    });
  }

  /* one question to the tab's reader -> its answer, or null */
  async function ask(tabId, msg, ms) {
    try {
      return await Promise.race([chrome.tabs.sendMessage(tabId, msg), sleep(ms || 20e3).then(() => null)]);
    } catch (e) {
      return null;
    }
  }

  /* the tab's reader is there (its page loaded, its script answers) */
  async function readerReady(tabId) {
    const until = Date.now() + READY_MS;
    while (Date.now() < until) {
      const r = await ask(tabId, { type: 'pwRead', ping: true }, 3000);
      if (r && r.ready) return true;
      await sleep(1500);
    }
    return false;
  }

  /* the tab ended up on viagogo's sign-in page (signed out) */
  async function onLoginPage(tabId) {
    try {
      const t = await chrome.tabs.get(tabId);
      return !!(t && t.url && SK.lastSales && SK.lastSales.isLoginPage(new URL(t.url)));
    } catch (e) {
      return false;
    }
  }

  /* opens a tab for a job: inactive in the last window, or a minimized
   * window of its own -> { tabId, windowId } | null */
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

  /* every listing of yours, page by page -> { items, complete, error } */
  async function readAll(tabId) {
    const { PAGE_SIZE, MAX_PAGES } = LS();
    const items = new Map();
    let total = null;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await ask(tabId, { type: 'pwRead', all: true, page, size: PAGE_SIZE });
      if (!r) return { items: [], complete: false, error: 'timeout' };
      if (r.error) return { items: [], complete: false, error: r.error === 'signed_out' ? 'signed_out' : 'site_error' };
      const list = Array.isArray(r.items) ? r.items : [];
      for (const it of list) if (it && it.id) items.set(String(it.id), it);
      if (total === null && Number.isFinite(Number(r.total)) && r.total !== null) total = Number(r.total);
      if (!list.length || list.length < PAGE_SIZE || (total !== null && items.size >= total)) break;
      await sleep(PAGE_GAP + Math.round(Math.random() * 300));
    }
    return { items: [...items.values()], complete: total === null || items.size >= total, error: '' };
  }

  /* One job, start to end. Its own failures fail it with a reason, once. */
  async function run(job) {
    runningJob = job.id;
    const m = await model();
    const name = nameOf(m, job.device_id);
    let tab = null;
    const end = async (status, reason, result) => {
      const ok = await Remote.setListingSync(job.id, status, status === 'failed' ? reason : null, result || null).catch(() => false);
      if (ok && status === 'done') await tell(m, 'listSyncDone', LS().doneText(name, result), job).catch(() => null);
      if (ok && status === 'failed') await tell(m, 'listSyncFailed', LS().failedText(name, reason), job).catch(() => null);
      return status;
    };
    try {
      if (!(await Remote.setListingSync(job.id, 'running', null, null, m.device.id).catch(() => false))) return 'gone';
      await tell(m, 'listSyncStarted', LS().startedText(name), job).catch(() => null);
      const { vgBlockedUntil } = await chrome.storage.local.get('vgBlockedUntil');
      if (Number(vgBlockedUntil) > Date.now()) return await end('failed', 'robot');
      tab = await openTab(MY_LISTINGS);
      if (!tab) return await end('failed', 'other');
      if (!(await readerReady(tab.tabId))) return await end('failed', (await onLoginPage(tab.tabId)) ? 'signed_out' : 'layout');
      const read = await readAll(tab.tabId);
      if (read.error) return await end('failed', read.error);
      const report = await sweepListings({ items: read.items, complete: read.complete, partial: true }, m.meId);
      return await end('done', '', LS().resultOf(report));
    } catch (e) {
      return end('failed', 'other');
    } finally {
      await closeTab(tab);
      runningJob = 0;
    }
  }

  /* Every sync tick, on every PC of the person: time out what waited too
   * long, and on a job's own PC run its oldest queued job */
  async function jobs() {
    const m = await model();
    if (!m.meId || !m.device) return null;
    const now = Date.now();
    const list = LS().jobsOf(m.listSyncs, m.meId);
    for (const j of list) {
      if (!LS().timedOut(j, now) || runningJob === j.id) continue;
      if (await Remote.setListingSync(j.id, 'failed', 'timeout').catch(() => false)) {
        await tell(m, 'listSyncFailed', LS().failedText(nameOf(m, j.device_id), 'timeout'), j).catch(() => null);
      }
    }
    if (!runningJob) {
      const next = list.filter(j => j.status === 'queued' && j.device_id === m.device.id && !LS().timedOut(j, now))
        .sort((a, b) => Number(a.id) - Number(b.id))[0];
      if (next) run(next).catch(() => {});
    }
    return true;
  }

  /* for the popup: your setting, the PC it goes to, and the last run */
  function status(m) {
    if (!m || !m.meId) return null;
    const cfg = m.settingsFor(m.meId);
    const state = LS().stateOf({ cfg, devices: m.devices || [], jobs: m.listSyncs, me: m.meId, here: m.device && m.device.id });
    return {
      settings: LS().settingsOf(cfg.listingSync), pc: state.pc, here: !!(state.pc && m.device && state.pc.id === m.device.id),
      open: state.open, last: LS().lastLine(state.last), running: runningJob
    };
  }

  return { jobs, run, status, readAll };
})();
