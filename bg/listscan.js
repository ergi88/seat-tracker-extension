/* ------------------------------------------------------------------
 * Seat Tracker - scheduled listing scans (service worker)
 *
 * docs/plans/listing-scans.md D1, D3, D12, D17-D19, D23, D27, D28, T8, T12.
 * Every upcoming event with a viagogo or StubHub link is scanned on a
 * schedule (SK.listScan.plan): the team's listScanMin, or the event's own
 * interval. A PC whose switch is on (vgAutoScan, shAutoScan with StubHub
 * turned on) runs the schedule while it holds the site's team lease:
 *   "listscan:viagogo", "listscan:stubhub" - one PC per site at a time, so
 *   each site sees one event at a time from the team (owner, 2026-12-10:
 *   one lease per site, so StubHub is scanned even when the PC doing
 *   viagogo has StubHub off). A PC runs one scan at a time.
 *
 * A 30 s tick ("listscan" alarm) takes the most overdue event, resolves its
 * scope against its layout (Layouts.forEvent, SK.listScan.resolve) and:
 *   - nothing in scope (D12): logged as skipped, the event waits a turn;
 *   - else opens the event page in an inactive tab of the last window used
 *     (D18; no window: waits), filtered on the scope's section IDs (D28),
 *     or unfiltered when T8 says so. The event's own lease
 *     ("vgscan:<id>" / "shscan:<id>") is held while it runs, so a scan by
 *     hand on another PC never collides.
 * The drawer in that tab asks for its job (listScanJob), says when it is
 * ready to load the list (ready), and this worker paces the loading (T12):
 * one listScanStep at a time, 600 ms plus up to 0.3 s after the tab answers;
 *   step { act }   act: load the next part (viagogo: Show more; StubHub:
 *                  scroll to the end and dispatch the scroll events, T11);
 *                  marker: StubHub's second try, the loading marker too
 *   answer         { rows, done } - done: the list is whole, the tab
 *                  finishes by itself
 *   step { end }   nothing grew for 8 s (StubHub: 8 s, then 6 s after a
 *                  second try): the tab finishes with what it has
 * The tab stores the scan (saveVgScan, auto) and reports listScanDone; the
 * tab is closed, the result logged, the event's lease let go, and the next
 * scan on that site waits 60-120 s (D19). A bot page stops the site on this
 * PC for 6 hours (noteVgBlocked, StubHub.blocked).
 *
 * Only pages someone scanned by hand are opened (vg_scan_enrolled, D35):
 * per platform page, so an event's StubHub page waits for its own first
 * scan. When a page is due comes from the team: its newest stored scan
 * that restarted its timer (vg_scan_resets: scheduled ones, scans of
 * Everything, scans by hand covering its whole scope, D23), and this PC's
 * own last try (so a skipped or failed event waits a turn too). Both are
 * read every 5 minutes; a store on this PC counts at once (stored()).
 *
 * Kept: chrome.storage.session "listScanJob" (the running job) and
 * "listScanPace" ({ viagogo, stubhub }: no new scan before), and
 * chrome.storage.local "listScan" ({ events: { "<market>:<id>": the last
 * try }, last, marks: { <market>: { at, asked, ids: { <id>: the timer
 * mark }, enrolled: [ids] } }, read every 5 minutes }).
 *
 * Uses background.js (model, noteVgBlocked), bg/remote.js, bg/layouts.js,
 * bg/scandays.js (leaseOf), bg/stubhub.js and core/listscan.js.
 * ------------------------------------------------------------------ */
'use strict';

const ListScan = (() => {
  const LS = () => SK.listScan;
  const MARKETS = ['viagogo', 'stubhub'];
  const ALARM_NAME = 'listscan';
  const leaseName = market => 'listscan:' + market;
  const LEASE_S = 10 * 60;            // renewed every tick while this PC works for the site
  const EVENT_LEASE_S = 26 * 60;      // the event's own, for one scan
  const JOB_CAP_MS = 25 * 60e3;       // a scan that takes longer has failed (plan risk 21)
  const BOOT_MS = 3 * 60e3;           // the page asks for its job within this
  const GAP_MS = [60e3, 120e3];       // between two scans on a site (D19)
  const STEP_MS = [600, 300];         // T12: 600 ms plus up to 0.3 s
  const GROW_MS = { viagogo: [8000], stubhub: [8000, 6000] };
  const ANSWER_MS = 10e3;             // a step not answered in this long is no answer
  const QUIET_MS = 60e3;              // no answer at all this long: the page stopped
  const MARKS_MS = 5 * 60e3;          // the team's timer marks are read again after this
  const BUSY_MS = 10 * 60e3;          // an event someone else is scanning: tried again after this
  const KEEP_MS = 30 * 86400e3;       // a try older than this is forgotten
  const TRIES_PER_TICK = 20;          // events skipped (nothing in scope) in one tick at most
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const between = ([lo, span]) => lo + Math.round(Math.random() * span);
  const mk = market => (market === 'stubhub' ? 'stubhub' : 'viagogo');
  const keyOf = (market, id) => `${mk(market)}:${id}`;

  let chain = Promise.resolve();
  const serial = fn => (chain = chain.then(fn, fn));
  let pacing = '';                    // the job this worker is pacing now

  const getJob = async () => (await chrome.storage.session.get('listScanJob')).listScanJob || null;
  const setJob = job => (job ? chrome.storage.session.set({ listScanJob: job }) : chrome.storage.session.remove('listScanJob'));
  const getPace = async () => (await chrome.storage.session.get('listScanPace')).listScanPace || {};
  const setPace = p => chrome.storage.session.set({ listScanPace: p });
  const getLog = async () => {
    const log = (await chrome.storage.local.get('listScan')).listScan || {};
    return { events: log.events || {}, last: log.last || null, marks: log.marks || {} };
  };
  const setLog = log => chrome.storage.local.set({ listScan: log });

  /* ---------------- who scans what --------------------------------------- */

  /* -> { team, every, here: { viagogo, stubhub }, on, stubhub: StubHub.status() } */
  async function settingsOf(m) {
    const team = SK.settings.normalize(m.team || {});
    const sh = await StubHub.status().catch(() => ({ on: false, blockedUntil: 0 }));
    const s = m.settings || {};
    const here = { viagogo: s.vgAutoScan !== false, stubhub: s.shAutoScan !== false && !!sh.on };
    const any = team.listScanMin > 0 || Object.values(m.events || {}).some(ev => (LS().settingOf(ev).every || 0) > 0);
    return { team, every: team.listScanMin, here, on: !!m.meId && any && (here.viagogo || here.stubhub), stubhub: sh };
  }

  /* events every member archived: the team left them (archiving is per person) */
  function leftOutOf(m) {
    const uids = Object.keys(m.profiles || {});
    if (!uids.length || !m.settingsFor) return new Set();
    const sets = uids.map(uid => new Set((m.settingsFor(uid) || {}).archivedEvents || []));
    return new Set([...sets[0]].filter(k => sets.every(s => s.has(k))));
  }

  /* the site's lease is another PC's now (the mirror says so) -> its name, or '' */
  function holderOf(m, market) {
    const l = (m.leases || {})[leaseName(market)];
    if (!l || !(l.expiresAt > Date.now()) || l.deviceId === (m.device && m.device.id)) return '';
    return ((m.devices || []).find(d => d.id === l.deviceId) || {}).name || 'another PC';
  }

  async function blockedUntil(market, cfg) {
    if (market === 'stubhub') return (cfg.stubhub && cfg.stubhub.blockedUntil) || 0;
    const { vgBlockedUntil } = await chrome.storage.local.get('vgBlockedUntil');
    return Number(vgBlockedUntil) > Date.now() ? Number(vgBlockedUntil) : 0;
  }

  /* ---------------- when each event is due -------------------------------- */

  /* the site's pages of the tracked events that may be scanned (not
   * cancelled, an interval on) */
  function pagesOf(m, market, team) {
    const ids = new Set();
    for (const ev of Object.values(m.events || {})) {
      if (!ev || ev.status === 'cancelled' || !LS().minutesOf(ev, team)) continue;
      for (const id of market === 'stubhub' ? SK.events.shIdsOf(ev) : SK.events.vgIdsOf(ev)) ids.add(id);
    }
    return [...ids];
  }

  /* What the team knows of a site's pages, read again every 5 minutes or
   * when a page is new to it -> { ids: { <id>: timer mark }, enrolled: Set } */
  async function teamOf(market, log, ids) {
    const had = log.marks[market] || { at: 0, ids: {}, asked: [], enrolled: [] };
    const asked = new Set(had.asked || []);
    const kept = () => ({ ids: had.ids || {}, enrolled: new Set(had.enrolled || []) });
    if (Date.now() - (had.at || 0) < MARKS_MS && ids.every(id => asked.has(id))) return kept();
    let got, enrolled;
    try {
      [got, enrolled] = await Promise.all([Remote.vgScanResets(ids, market), Remote.enrolledPages(ids, market)]);
    } catch (e) {
      return kept();
    }
    const out = {};
    for (const [id, x] of Object.entries(got || {})) out[id] = x.at;
    /* what this PC stored a moment ago may not be in the answers yet */
    const recent = Date.now() - MARKS_MS;
    for (const [id, at] of Object.entries(had.ids || {})) if (ids.includes(id) && at > (out[id] || 0) && at > recent) out[id] = at;
    for (const id of had.enrolled || []) if (ids.includes(id) && (had.enrolledAt || {})[id] > recent) enrolled.add(id);
    log.marks[market] = { at: Date.now(), ids: out, asked: ids, enrolled: [...enrolled], enrolledAt: had.enrolledAt || {} };
    return { ids: out, enrolled };
  }

  /* the schedule for one site: due items, most overdue first */
  async function queueOf(m, market, log, cfg, now) {
    const ids = pagesOf(m, market, cfg.team);
    if (!ids.length) return [];
    const team = await teamOf(market, log, ids);
    const last = {};
    for (const id of ids) {
      const k = keyOf(market, id);
      last[k] = Math.max(team.ids[id] || 0, (log.events[k] || {}).at || 0);
    }
    const opts = { stubhub: market === 'stubhub', leftOut: leftOutOf(m), enrolled: [...team.enrolled].map(id => keyOf(market, id)) };
    return LS().plan(m.events, m.venues, last, cfg.team, now, opts)
      .filter(i => i.market === market && !((log.events[keyOf(market, i.platformId)] || {}).busyUntil > now));
  }

  /* ---------------- the tick ---------------------------------------------- */

  async function tick() {
    const m = await model();
    if (!m.meId) return;
    const job = await getJob();
    if (job) return watch(m, job);
    const cfg = await settingsOf(m);
    if (!cfg.on) return;
    const now = Date.now();
    const pace = await getPace();
    const log = await getLog();
    prune(log, now);
    /* the site that waited longest first */
    const sites = MARKETS.filter(x => cfg.here[x]).sort((a, b) => (pace[a] || 0) - (pace[b] || 0));
    try {
      for (const market of sites) {
        if ((pace[market] || 0) > now || (await blockedUntil(market, cfg)) > now || holderOf(m, market)) continue;
        const queue = await queueOf(m, market, log, cfg, now);
        if (!queue.length) continue;
        let claimed = false;
        try { claimed = await Remote.claimLease(leaseName(market), LEASE_S, m.device.id); } catch (e) { claimed = false; }
        if (!claimed) continue;
        for (const item of queue.slice(0, TRIES_PER_TICK)) {
          const r = await start(m, item, log, pace);
          if (r === 'started' || r === 'no-window') return;
        }
      }
    } finally {
      await setLog(log);
    }
  }

  function note(log, item, result, extra) {
    const k = keyOf(item.market, item.platformId);
    const ev = item.eventKey;
    const x = Object.assign({ at: Date.now(), result, eventKey: ev, market: item.market, id: item.platformId }, extra || {});
    if (result === 'busy') {
      log.events[k] = Object.assign({}, log.events[k] || {}, { busyUntil: Date.now() + BUSY_MS, busyBy: (extra && extra.by) || '' });
      return;
    }
    log.events[k] = x;
    log.last = x;
  }

  function prune(log, now) {
    for (const [k, x] of Object.entries(log.events)) if (now - (x.at || 0) > KEEP_MS && !(x.busyUntil > now)) delete log.events[k];
  }

  /* One due event: its scope, then its tab.
   * -> 'started' | 'skipped' | 'busy' | 'no-window' | 'failed' */
  async function start(m, item, log, pace) {
    const ev = m.events[item.eventKey];
    if (!ev) return 'skipped';
    const market = item.market;
    const title = ev.title || '';
    let layout = null;
    try { layout = await Layouts.forEvent(market, item.platformId); } catch (e) { layout = null; }
    const scope = LS().resolve({ ev, venue: ev.venue, teamPrices: Object.values(m.teamPrices || {}), market, layout });
    if (scope.why) {
      note(log, item, 'skipped', { why: scope.why, title, kind: scope.kind });
      return 'skipped';
    }
    const lease = ScanDays.leaseOf(item.platformId, market);
    let mine = false;
    try { mine = await Remote.claimLease(lease, EVENT_LEASE_S, m.device.id); } catch (e) { mine = false; }
    if (!mine) {
      note(log, item, 'busy', { title });
      return 'busy';
    }
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
    if (!win || win.id === undefined) {
      await Remote.releaseLease(lease, m.device.id).catch(() => {});
      log.waiting = { at: Date.now(), why: 'no Chrome window is open' };
      return 'no-window';
    }
    delete log.waiting;
    /* T10: the last filtered try got a page with no list: this one loads everything */
    const noList = !!(log.events[keyOf(market, item.platformId)] || {}).noList;
    const filterOn = !!scope.filter && !noList;
    const url = SK.layouts.filterUrl(market, item.platformId, filterOn ? scope.ids : []);
    let tab;
    try {
      tab = await chrome.tabs.create({ windowId: win.id, url, active: false });
    } catch (e) {
      await Remote.releaseLease(lease, m.device.id).catch(() => {});
      note(log, item, 'failed', { why: `the tab did not open (${e.message})`, title });
      return 'failed';
    }
    chrome.tabs.update(tab.id, { muted: true }).catch(() => {});
    const now = Date.now();
    await setJob({
      jobId: SK.util.newId('ls'), market, platformId: item.platformId, eventKey: ev.key, title,
      tabId: tab.id, url, startedAt: now, state: 'opening', lastStepAt: 0, every: item.every, overdueBy: item.overdueBy,
      scope: { kind: scope.kind, codes: scope.codes, ids: scope.ids, labels: scope.labels, missing: scope.missing },
      filtered: !!(filterOn && scope.codes), problem: scope.codes ? (scope.filter && noList ? 'no-list' : scope.problem) : '',
      layoutId: layout ? layout.layoutId : '', reloads: 0
    });
    pace[market] = now + JOB_CAP_MS;
    await setPace(pace);
    return 'started';
  }

  /* the tab still shows the job's event (any filter, any address of it) */
  function onEvent(job, url) {
    let u;
    try { u = new URL(url); } catch (e) { return false; }
    if (job.market === 'stubhub') return SK.stubhub.isEventPage(u) && SK.stubhub.eventIdOf(u) === job.platformId;
    return SK.viagogo.isEventPage(u) && SK.viagogo.eventIdOf(u) === job.platformId;
  }

  /* every tick while a scan runs: its limits, the tab, the leases, the pacing */
  async function watch(m, job) {
    const now = Date.now();
    if (now - job.startedAt > JOB_CAP_MS) return finish(m, job, { ok: false, why: 'it took over 25 minutes' });
    let tab = null;
    try { tab = await chrome.tabs.get(job.tabId); } catch (e) { tab = null; }
    if (!tab) return finish(m, job, { ok: false, why: 'the tab was closed', gone: true });
    if (tab.url && tab.status === 'complete' && !onEvent(job, tab.url)) return finish(m, job, { ok: false, why: 'the tab went to another page', left: true });
    if (job.state === 'opening' && now - job.startedAt > BOOT_MS && !job.bootedAt) return finish(m, job, { ok: false, why: "the page didn't load" });
    /* the leases are renewed once half their time is gone */
    const renew = (name, secs) => {
      const l = (m.leases || {})[name];
      if (!l || l.deviceId !== m.device.id || l.expiresAt - now < secs * 500) Remote.claimLease(name, secs, m.device.id).catch(() => {});
    };
    renew(leaseName(job.market), LEASE_S);
    renew(ScanDays.leaseOf(job.platformId, job.market), EVENT_LEASE_S);
    /* the worker was stopped while it paced: pick it up again */
    if (job.state === 'loading' && pacing !== job.jobId && now - (job.lastStepAt || 0) > 20e3) pace(job.jobId);
    return null;
  }

  /* ---------------- the drawer in the tab --------------------------------- */

  /* What the drawer in a tab asks (listScanJob):
   *   {}                       its job, or null when the tab is not a scheduled scan
   *   { jobId, ready: true }   it starts loading the list: the pacing starts
   *   { jobId, reload: { url, ids, filtered, problem } }
   *                            the page's layout is not the job's: it reloads
   *                            once on these sections (or unfiltered) */
  async function jobFor(msg, sender) {
    const job = await getJob();
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (!job || tabId !== job.tabId) return null;
    if (msg && msg.jobId && msg.jobId !== job.jobId) return null;
    if (msg && msg.reload) {
      if (job.reloads >= 1) return { ok: false, why: 'reloaded once already' };
      const r = msg.reload;
      Object.assign(job, {
        reloads: job.reloads + 1, url: String(r.url || job.url), state: 'opening', bootedAt: 0,
        filtered: !!r.filtered, problem: String(r.problem || ''),
        scope: Object.assign({}, job.scope, { ids: Array.isArray(r.ids) ? r.ids.map(String) : job.scope.ids })
      });
      await setJob(job);
      return { ok: true };
    }
    if (msg && msg.ready) {
      job.state = 'loading';
      job.lastStepAt = Date.now();
      await setJob(job);
      pace(job.jobId);
      return { ok: true };
    }
    if (!job.bootedAt) { job.bootedAt = Date.now(); await setJob(job); }
    return {
      jobId: job.jobId, market: job.market, eventId: job.platformId, eventKey: job.eventKey, title: job.title,
      scope: job.scope, filtered: job.filtered, problem: job.problem, layoutId: job.layoutId, url: job.url, reloads: job.reloads
    };
  }

  /* one step to the tab -> its answer, or null */
  async function ask(tabId, msg) {
    try {
      return await Promise.race([chrome.tabs.sendMessage(tabId, msg), sleep(ANSWER_MS).then(() => null)]);
    } catch (e) {
      return null;
    }
  }

  /* T12: the worker sets the pace of the list's loading, not the hidden
   * page's timers. Not serialised with the tick: it runs while ticks come. */
  async function pace(jobId) {
    if (pacing === jobId) return;
    pacing = jobId;
    try {
      let job = await getJob();
      if (!job || job.jobId !== jobId) return;
      const waits = GROW_MS[job.market] || GROW_MS.viagogo;
      let base = null, grewAt = Date.now(), answeredAt = Date.now(), tries = 0, act = true, marker = false, savedAt = 0;
      for (;;) {
        job = await getJob();
        if (!job || job.jobId !== jobId || job.state !== 'loading') return;
        const r = await ask(job.tabId, { type: 'listScanStep', jobId, act, marker });
        const now = Date.now();
        act = false;
        marker = false;
        if (r && r.done) return;                              // the list is whole: the tab finishes
        if (r) {
          answeredAt = now;
          const rows = Number(r.rows) || 0;
          if (base === null) { base = rows; grewAt = now; }
          else if (rows > base) { base = rows; grewAt = now; tries = 0; act = true; }
          else if (now - grewAt > waits[Math.min(tries, waits.length - 1)]) {
            tries++;
            if (tries >= waits.length) { await ask(job.tabId, { type: 'listScanStep', jobId, end: true }); return; }
            grewAt = now;
            act = true;
            marker = true;
          }
        } else if (now - answeredAt > QUIET_MS) {
          await serial(async () => { const j = await getJob(); if (j && j.jobId === jobId) await finish(await model(), j, { ok: false, why: 'the page stopped answering' }); });
          return;
        }
        if (now - savedAt > 5000) {
          savedAt = now;
          const j = await getJob();
          if (j && j.jobId === jobId) { j.lastStepAt = now; j.rows = base; await setJob(j); }
        }
        await sleep(between(STEP_MS));
      }
    } finally {
      if (pacing === jobId) pacing = '';
    }
  }

  /* The scan ended, well or not (listScanDone, or this worker saw it fail).
   * r: { ok, stored, reason (save_vg_scan's when not stored), listings,
   *      kept, loaded, filtered, why, bot, noList (T10), gone, left } */
  async function finish(m, job, r) {
    r = r || {};
    await setJob(null);
    if (!r.gone && !r.left) chrome.tabs.remove(job.tabId).catch(() => {});
    if (m && m.device) await Remote.releaseLease(ScanDays.leaseOf(job.platformId, job.market), m.device.id).catch(() => {});
    if (r.bot) {
      const info = { by: 'listscan', vgEventId: job.platformId, title: job.title, why: 'a bot check on the scheduled listing scan' };
      if (job.market === 'stubhub') await StubHub.blocked().catch(() => {});
      else await noteVgBlocked(info).catch(() => {});
    }
    const log = await getLog();
    const item = { market: job.market, platformId: job.platformId, eventKey: job.eventKey };
    const result = r.ok ? (r.stored ? 'stored' : 'not-stored') : 'failed';
    note(log, item, result, {
      title: job.title, why: r.why || (r.reason ? String(r.reason) : ''), listings: Number(r.listings) || 0,
      kept: r.kept === undefined ? null : Number(r.kept), loaded: r.loaded === undefined ? null : Number(r.loaded),
      filtered: r.filtered === undefined ? !!job.filtered : !!r.filtered, problem: job.problem || '', kind: job.scope && job.scope.kind,
      startedAt: job.startedAt, took: Date.now() - job.startedAt, bot: !!r.bot,
      /* T10: a filtered page with no list; the next try loads everything */
      noList: !!(r.noList && job.filtered)
    });
    if (r.stored) markStored(log, job.market, job.platformId, Date.now(), { resets: true });
    await setLog(log);
    const pace = await getPace();
    pace[job.market] = Date.now() + between([GAP_MS[0], GAP_MS[1] - GAP_MS[0]]);
    await setPace(pace);
    return log.last;
  }

  /* a store on this PC: resets its page's timer (resets) and/or enrols it */
  function markStored(log, market, id, at, how) {
    const h = how || { resets: true };
    const marks = log.marks[mk(market)] || { at: 0, ids: {}, asked: [], enrolled: [] };
    if (h.resets) marks.ids = Object.assign({}, marks.ids, { [id]: Math.max(at, (marks.ids || {})[id] || 0) });
    if (h.enrolled && !(marks.enrolled || []).includes(id)) {
      marks.enrolled = (marks.enrolled || []).concat(id);
      marks.enrolledAt = Object.assign({}, marks.enrolledAt, { [id]: at });
    }
    log.marks[mk(market)] = marks;
  }

  /* listScanDone from the tab -> the logged result, or null for a tab that is not the job's */
  async function done(msg, sender) {
    const job = await getJob();
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (!job || tabId !== job.tabId || (msg && msg.jobId && msg.jobId !== job.jobId)) return null;
    return finish(await model(), job, msg || {});
  }

  /* A scan stored on this PC (saveVgScan): when it restarted its page's
   * timer (D23) or enrolled the page (D35), the schedule knows at once,
   * before the team's answers are read again. how: { resets, enrolled } */
  async function stored(market, id, at, how) {
    const h = how || {};
    if (!h.resets && !h.enrolled) return false;
    const log = await getLog();
    markStored(log, market, String(id), at || Date.now(), h);
    await setLog(log);
    return true;
  }

  /* ---------------- for the popup and the drawer -------------------------- */

  /* -> { on, every, here, sites: { viagogo: { here, holder, blockedUntil,
   *      nextAt, due, behindMs, next } }, job, last, waiting, recent, events,
   *      event }
   *   recent: this PC's last tries, newest first (8 at most)
   *   events: { <eventKey>: { every, own, scope, pages, state (off | first |
   *      due | later: the event's pages together), nextAt } } for every
   *      event with a viagogo or StubHub page, not cancelled (the popup)
   *   event (eventKey given): { key, every, own, setting, markets: [{ market,
   *      id, lastAt, state (SK.listScan.scheduleOf: off | first | due |
   *      later), nextAt, last: this PC's last try }] } */
  async function status(m, eventKey) {
    const cfg = await settingsOf(m);
    const log = await getLog();
    const job = await getJob();
    const pace = await getPace();
    const now = Date.now();
    const sites = {};
    for (const market of MARKETS) {
      const holder = holderOf(m, market);
      const queue = m.meId && cfg.on && cfg.here[market] ? await queueOf(m, market, log, cfg, now).catch(() => []) : [];
      const late = queue.filter(i => !i.never);
      sites[market] = {
        here: cfg.here[market], holder, blockedUntil: await blockedUntil(market, cfg),
        nextAt: Math.max(pace[market] || 0, now), due: queue.length,
        behindMs: late.length ? Math.max(...late.map(i => i.overdueBy)) : 0,
        next: queue[0] ? { eventKey: queue[0].eventKey, id: queue[0].platformId, title: ((m.events || {})[queue[0].eventKey] || {}).title || '' } : null
      };
    }
    const out = {
      on: cfg.on, every: cfg.every, here: cfg.here, sites, last: log.last, waiting: log.waiting || null,
      job: job ? { market: job.market, id: job.platformId, eventKey: job.eventKey, title: job.title, startedAt: job.startedAt, state: job.state, rows: job.rows || 0, filtered: job.filtered } : null,
      recent: Object.values(log.events).filter(x => x && x.result && x.at).sort((a, b) => b.at - a.at).slice(0, 8),
      events: m.meId ? await eventsOf(m, log, cfg, now) : {}
    };
    const ev = eventKey ? (m.events || {})[eventKey] : null;
    if (ev) {
      const every = LS().minutesOf(ev, cfg.team);
      const pairs = SK.events.vgIdsOf(ev).map(id => ['viagogo', id]).concat(SK.events.shIdsOf(ev).map(id => ['stubhub', id]));
      out.event = {
        key: ev.key, every, own: LS().settingOf(ev).every !== null, setting: LS().settingOf(ev),
        markets: []
      };
      for (const [market, id] of pairs) {
        const k = keyOf(market, id);
        const team = await teamOf(market, log, [...new Set(pagesOf(m, market, cfg.team).concat(id))]);
        const mark = team.ids[id] || 0;
        const sched = LS().scheduleOf(ev, market, id, { [k]: mark }, cfg.team, [...team.enrolled].map(x => keyOf(market, x)), now);
        out.event.markets.push({ market, id, lastAt: mark, state: sched.state, nextAt: sched.at, last: log.events[k] || null });
      }
    }
    await setLog(log);
    return out;
  }

  /* every event with a viagogo or StubHub page: where its scheduled scans
   * stand, from the team's marks (read again every 5 min at most) */
  async function eventsOf(m, log, cfg, now) {
    const teams = {};
    for (const market of MARKETS) {
      const ids = pagesOf(m, market, cfg.team);
      teams[market] = ids.length ? await teamOf(market, log, ids) : { ids: {}, enrolled: new Set() };
    }
    const out = {};
    for (const ev of Object.values(m.events || {})) {
      if (!ev || ev.status === 'cancelled') continue;
      const pairs = SK.events.vgIdsOf(ev).map(id => ['viagogo', id]).concat(SK.events.shIdsOf(ev).map(id => ['stubhub', id]));
      if (!pairs.length) continue;
      const setting = LS().settingOf(ev);
      const every = LS().minutesOf(ev, cfg.team);
      const states = pairs.map(([market, id]) => {
        const k = keyOf(market, id);
        const mark = Math.max(teams[market].ids[id] || 0, (log.events[k] || {}).at || 0);
        return LS().scheduleOf(ev, market, id, { [k]: mark }, cfg.team, [...teams[market].enrolled].map(x => keyOf(market, x)), now);
      });
      const later = states.filter(s => s.state === 'later').map(s => s.at);
      const state = !every ? 'off'
        : states.every(s => s.state === 'first') ? 'first'
        : states.some(s => s.state === 'due') ? 'due' : 'later';
      out[ev.key] = { every, own: setting.every !== null, scope: setting.scope, pages: pairs.length, state, nextAt: state === 'later' && later.length ? Math.min(...later) : null };
    }
    return out;
  }

  return {
    ALARM: ALARM_NAME, MARKETS, leaseName, GROW_MS, STEP_MS, GAP_MS, JOB_CAP_MS,
    settingsOf,
    tick: () => serial(tick),
    job: (msg, sender) => serial(() => jobFor(msg, sender)),
    done: (msg, sender) => serial(() => done(msg, sender)),
    stored: (market, id, at, how) => serial(() => stored(market, id, at, how)),
    status: (m, eventKey) => serial(() => status(m, eventKey))
  };
})();
