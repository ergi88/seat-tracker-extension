/* ------------------------------------------------------------------
 * Seat Tracker - settings defaults and validation
 * Exposed as SK.settings. No chrome.*, no DOM.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  /* Every kind of notification. Priorities are ntfy's 1-5. locked: always on,
   * for desktop and phone; its switches cannot turn it off. through: it
   * comes through mute and quiet hours (it can still be switched off).
   * inbox: its desktop switch puts it in Inbox only, never a pop-up on a PC. */
  const NOTIFY_TYPES = [
    { key: 'available', title: 'Tickets available now', label: 'Tickets available now', priority: 5, tags: ['tada'], desktop: true, phone: true },
    { key: 'low', title: 'Running low', label: 'Running low', priority: 4, tags: ['warning'], desktop: true, phone: true },
    { key: 'backOk', title: 'Back to OK', label: 'Back to OK (no longer low)', priority: 3, tags: ['white_check_mark'], desktop: true, phone: true },
    { key: 'gone', title: 'No longer fillable', label: 'No longer fillable', priority: 4, tags: ['x'], desktop: true, phone: true },
    { key: 'failing', title: 'Scan failing', label: 'Scan failing', priority: 4, tags: ['rotating_light'], desktop: true, phone: true },
    { key: 'recovered', title: 'Scan working again', label: 'Scan working again', priority: 3, tags: ['white_check_mark'], desktop: true, phone: true },
    { key: 'newEvent', title: 'New event', label: 'New event on a site', priority: 4, tags: ['calendar'], desktop: true, phone: true },
    { key: 'sectorsOpen', title: 'Sectors on sale', label: 'A sector with no seats now has some', priority: 5, tags: ['unlock'], desktop: true, phone: true },
    { key: 'teamNote', title: 'Message from the team', label: 'Message from a teammate', priority: 4, tags: ['speech_balloon'], desktop: true, phone: true },
    /* from the events where you ticked them (Features…, core/features.js) */
    { key: 'lastSale', title: 'Last sale on viagogo', label: 'A ticket sold on viagogo, on an event you ticked', priority: 3, tags: ['moneybag'], desktop: true, phone: true },
    { key: 'vgSales', title: 'Estimated sales', label: 'Tickets gone between two stored viagogo scans', priority: 4, tags: ['chart_with_downwards_trend'], desktop: true, phone: true },
    { key: 'vgPrice', title: 'Cheapest moved', label: 'A section\'s cheapest viagogo price moved', priority: 3, tags: ['chart_with_upwards_trend'], desktop: true, phone: true },
    { key: 'vgStale', title: 'Not scanned lately', label: 'A viagogo event you ticked has no stored scan for 3 h', priority: 2, tags: ['hourglass'], desktop: true, phone: true },
    /* the scan PC picked for an event (docs/plans/scan-devices.md P16-P18): to that PC's owner */
    { key: 'scanTakeover', title: 'Scan PC offline', label: "The PC picked to scan an event couldn't, so the team's PCs scanned it (to the PC's owner, once per outage)", priority: 3, tags: ['computer'], desktop: true, phone: true },
    { key: 'scanFailedPc', title: 'Scheduled scan failed', label: 'A scheduled scan on a PC you picked for an event failed (once until it works again)', priority: 3, tags: ['warning'], desktop: true, phone: true },
    /* price watch (docs/plans/price-watch.md T12): your own listings, to you alone */
    { key: 'priceAhead', title: 'Competitor ahead', label: 'Price watch: a cheaper listing moved ahead of one of yours (with an Update price button)', priority: 4, tags: ['chart_with_downwards_trend'], desktop: true, phone: true, through: true },
    { key: 'priceUpdated', title: 'Price updated', label: 'Price watch: your price was changed on viagogo', priority: 3, tags: ['white_check_mark'], desktop: true, phone: true, through: true },
    { key: 'priceUpdateFailed', title: 'Price update failed', label: 'Price watch: an Update price did not go through, and why', priority: 4, tags: ['x'], desktop: true, phone: true, through: true },
    /* Sync listings pressed in the app (core/listingsync.js): to you alone */
    { key: 'listSyncStarted', title: 'Listing sync started', label: 'Sync listings: your PC started reading your viagogo listings', priority: 3, tags: ['arrows_counterclockwise'], desktop: false, phone: true, through: true, inbox: true },
    { key: 'listSyncDone', title: 'Listing sync done', label: 'Sync listings: done, with what was new or changed', priority: 3, tags: ['white_check_mark'], desktop: true, phone: true, through: true, inbox: true },
    { key: 'listSyncFailed', title: 'Listing sync failed', label: 'Sync listings: it did not go through, and why', priority: 4, tags: ['x'], desktop: true, phone: true, through: true, inbox: true },
    { key: 'pricePcOffline', title: 'Price watch PC offline', label: 'Price watch: your price watch PC has been offline for 15 minutes (once per outage)', priority: 3, tags: ['computer'], desktop: true, phone: true },
    /* about the tickets you bought (core/ticketalerts.js): yours alone */
    { key: 'noTickets', title: 'No tickets yet', label: 'Tickets not here yet, 7 and 2 days before the event', priority: 4, tags: ['tickets'], desktop: true, phone: true },
    { key: 'reservedLong', title: 'Reservation not confirmed', label: 'A reservation not confirmed after 48 hours', priority: 4, tags: ['hourglass'], desktop: true, phone: true },
    /* the double-sale alarm: the highest there is, every minute until it is off
     * (the key is the old once-only "Take it off", so saved switches still read) */
    { key: 'takeOff', title: 'Double sale risk', label: 'Double sale risk: a sold ticket still on another listing (every minute until it is off)', priority: 5, tags: ['rotating_light', 'bangbang'], desktop: true, phone: true, locked: true },
    /* a ticket shared with teammates sold: every one of them hears at once, as loud */
    { key: 'sharedSold', title: 'Shared tickets sold', label: 'Shared tickets sold: whoever sold them, every partner hears at once', priority: 5, tags: ['rotating_light', 'handshake'], desktop: true, phone: true, locked: true },
    { key: 'summary', title: 'Summary', label: 'Summary', priority: 2, tags: ['clipboard'], desktop: false, phone: true }
  ];

  const DEFAULTS = {
    /* appearance */
    theme: 'system',            // system | light | dark
    sidebarMode: 'push',        // push | overlay
    listSort: 'options',        // options | number — how request lists are ordered

    /* on-site panels: master switch, then per site { <pageKey>: bool, badges: bool } */
    panels: { enabled: true, sites: {} },

    /* Letting the extension hold seats on eBileta. Off until you turn it on:
     * until then it only reads the sites, as it always has. This PC only,
     * because it is this PC that would be doing the clicking. */
    selectSeats: false,

    /* Desktop alerts on this PC. A PC starts silent: signing in on a machine
     * should not make it start shouting, least of all a shared one. Turn it on
     * where you are actually sitting.
     *   off     nothing about requests appears here
     *   follow  whatever your account's switches say
     *   custom  this PC's own switches and its own quiet hours
     * Phone pushes are untouched by all of this — a phone is not a PC, and the
     * push goes out once from whichever PC found the change. */
    pcNotify: { mode: 'off', desktop: {}, quiet: { enabled: false, from: '23:00', to: '08:00', allowAvailable: true } },

    /* scanning */
    autoMin: 5,                 // auto-check interval, 0 = off
    together: true,             // default for new requests
    defaultWarn: 2,
    defaultOpts: 3,
    eventCheckMin: 30,          // new-event check for sites with an event list, 0 = off
    /* A full scan of every sector, including the ones nobody has a request in
     * and the ones the site calls sold out. It is how a sector that was empty
     * and is now on sale gets noticed. 0 = off. */
    sweepMin: 30,
    /* viagogo's "just sold" toast for every event, asked of viagogo directly
     * (the request its sell page makes), no tab or window: each event at
     * most this often, 0 = off. Team. */
    lastSaleScanMin: 30,
    /* the team's own list for that scan: events added by hand (research),
     * events left out, and an interval per event.
     * { <vgEventId>: { mode: 'add' | 'off', every, title, when } } */
    lastSaleEvents: {},
    /* this PC takes part in that scan (one signed out of viagogo should not) */
    lastSaleScan: true,
    /* the team's scheduled listing scans (docs/plans/listing-scans.md D9,
     * D25): every upcoming event's viagogo and StubHub pages, in a
     * background tab, this often in minutes: 0 (off), 60, 120, 180, 360, 720
     * or 1440. An event can have its own (events.extra.listScan). Team. */
    listScanMin: 60,
    /* Price watch (docs/plans/price-watch.md T2), each person's: the PC that
     * watches their listings and changes their prices (one of their own,
     * signed in to viagogo; '' = none), how often (10, 15, 20 or 30 min; an
     * event can have its own), the gap to stay below a competitor (in the
     * listing's currency) and the most one update may lower a price (a share,
     * 0.01-0.25: viagogo itself warns from 30 %). */
    priceWatch: { device: '', everyMin: 15, gap: 2, maxDrop: 0.10 },
    /* Sync listings from the app (core/listingsync.js): the PC that runs it; '' = the Price watch PC */
    listingSync: { device: '' },
    /* this PC takes part in the scheduled viagogo scans (one PC at a time
     * for the team, through a lease; D17). Before 7.17.0 it was the scan an
     * opened event page ran by itself. This PC only. */
    vgAutoScan: true,
    /* the same for StubHub's, once this PC pressed Turn on StubHub
     * (docs/plans/stubhub.md E3, E4) */
    shAutoScan: true,

    /* notifications */
    notify: {},                 // { <type>: { desktop, phone } }, filled from NOTIFY_TYPES
    quiet: { enabled: false, from: '23:00', to: '08:00', allowAvailable: true },
    cooldownMin: 10,            // same alert for the same request, 0 = off
    repeatWarnMin: 15,          // a warning comes back every N min until Stop, 0 = off
    confirmGone: true,          // "No longer fillable" only after 2 scans agree
    buttons: true,              // action buttons on notifications
    summaryMode: 'off',         // off | every | daily
    summaryTime: '09:00',

    /* phone */
    ntfyServer: 'https://ntfy.sh',
    phoneTopic: '',
    cmdTopic: '',

    /* money (team): lek per unit typed by hand, over the daily rates, e.g. { USD: 83.36 } */
    fxOverride: {},

    /* the viagogo listing score (team, docs/plans/listing-score.md): the
     * default margin a scan shows under the listed price (a $100 listing
     * shows as $85), viagogo's cut, and the most each adjustment moves a
     * score by */
    vgScore: { margin: 0.25, cut: 0.10, adjProfit: 8, adjDemand: 8, adjCompetition: 6, f: 2 }
  };

  function fxOverrideOf(v) {
    const out = {};
    for (const c of ['USD', 'EUR', 'RSD', 'GBP']) {
      const n = Number(v && v[c]);
      if (Number.isFinite(n) && n > 0) out[c] = Math.round(n * 10000) / 10000;
    }
    return out;
  }

  /* tickets one buying account may get per event: by site ({ ebileta: 4 }, a
   * site left out has no limit) and by event key for one that differs
   * ({ 'ebileta:2182': 2 }); 0 or empty removes one */
  function buyLimitsOf(v, keyRe) {
    const out = {};
    for (const [key, n] of Object.entries(v || {})) {
      const k = Math.round(Number(n));
      if (keyRe.test(key) && Number.isFinite(k) && k >= 1) out[key] = Math.min(k, 999);
    }
    return out;
  }

  function num(v, dflt, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return dflt;
    return Math.min(hi, Math.max(lo, Math.round(n)));
  }

  /* a fraction kept between lo and hi, to 4 places */
  function frac(v, dflt, lo, hi) {
    const n = Number(v);
    if (v === null || v === '' || !Number.isFinite(n)) return dflt;
    return Math.round(Math.min(hi, Math.max(lo, n)) * 10000) / 10000;
  }

  /* the margin is shown × (1 + margin) since 2026-12-13 (f: 2); one saved
     before (no f) was 1 − shown ÷ listed: the same margin now is m ÷ (1 − m) */
  function vgScoreOf(v) {
    const d = DEFAULTS.vgScore, x = v && typeof v === 'object' ? v : {};
    let margin = x.margin;
    const old = Number(margin);
    if (x.f !== 2 && margin !== null && margin !== '' && margin !== undefined && Number.isFinite(old) && old >= 0 && old < 1) margin = old / (1 - old);
    return {
      margin: frac(margin, d.margin, 0, 1),
      cut: frac(x.cut, d.cut, 0, 0.5),
      adjProfit: num(x.adjProfit, d.adjProfit, 0, 20),
      adjDemand: num(x.adjDemand, d.adjDemand, 0, 20),
      adjCompetition: num(x.adjCompetition, d.adjCompetition, 0, 20),
      f: 2
    };
  }

  /* before a change is merged into the team's settings: a vgScore stored
     before × (1 + margin) has its margin brought over (teamUpgraded), and a
     vgScore change is marked as made with it (patchUpgraded) */
  function teamUpgraded(team) {
    const t = team && typeof team === 'object' ? team : {};
    const v = t.vgScore;
    if (!v || typeof v !== 'object' || v.f === 2) return t;
    const margin = v.margin === undefined || v.margin === null || v.margin === '' ? {} : { margin: vgScoreOf(v).margin };
    return Object.assign({}, t, { vgScore: Object.assign({}, v, margin, { f: 2 }) });
  }
  function patchUpgraded(patch) {
    if (!patch || !patch.vgScore || typeof patch.vgScore !== 'object') return patch;
    return Object.assign({}, patch, { vgScore: Object.assign({}, patch.vgScore, { f: 2 }) });
  }

  function pick(v, allowed, dflt) { return allowed.includes(v) ? v : dflt; }
  /* SK.listScan.EVERY_CHOICES, here too so settings needs nothing else */
  const LIST_SCAN_CHOICES = [0, 60, 120, 180, 360, 720, 1440];

  function hm(v, dflt) { return SK.util.parseHM(v) === null ? dflt : String(v).trim().padStart(5, '0'); }

  function lastSaleEventsOf(raw) {
    const out = {};
    for (const [id, x] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
      if (!/^\d{5,}$/.test(id) || !x || typeof x !== 'object') continue;
      const e = {};
      if (x.mode === 'add' || x.mode === 'off') e.mode = x.mode;
      if (Number(x.every) > 0) e.every = Math.min(1440, Math.round(Number(x.every)));
      if (!e.mode && !e.every) continue;
      if (x.title) e.title = String(x.title).slice(0, 200);
      if (x.when) e.when = String(x.when).slice(0, 80);
      out[id] = e;
    }
    return out;
  }

  /* Price watch's settings, kept in range (the database clamps the max drop alike) */
  function priceWatchOf(v) {
    const d = DEFAULTS.priceWatch, x = v && typeof v === 'object' ? v : {};
    const gap = Number(x.gap);
    return {
      device: typeof x.device === 'string' ? x.device.trim().slice(0, 100) : '',
      everyMin: pick(Number(x.everyMin), [10, 15, 20, 30], d.everyMin),
      gap: x.gap === null || x.gap === '' || !Number.isFinite(gap) || gap <= 0 ? d.gap : Math.min(50, Math.round(gap * 100) / 100),
      maxDrop: frac(x.maxDrop, d.maxDrop, 0.01, 0.25)
    };
  }

  function listingSyncOf(v) {
    const x = v && typeof v === 'object' ? v : {};
    return { device: typeof x.device === 'string' ? x.device.trim().slice(0, 100) : '' };
  }

  function normalize(raw) {
    const s = Object.assign({}, DEFAULTS, raw || {});
    const out = {
      theme: pick(s.theme, ['system', 'light', 'dark'], 'system'),
      sidebarMode: pick(s.sidebarMode, ['push', 'overlay'], 'push'),
      listSort: pick(s.listSort, ['options', 'number'], 'options'),
      selectSeats: s.selectSeats === true,
      autoMin: num(s.autoMin, 5, 0, 1440),
      together: s.together !== false,
      defaultWarn: num(s.defaultWarn, 2, 0, 9999),
      defaultOpts: num(s.defaultOpts, 3, 0, 9999),
      eventCheckMin: num(s.eventCheckMin, 30, 0, 1440),
      sweepMin: num(s.sweepMin, 30, 0, 1440),
      lastSaleScanMin: num(s.lastSaleScanMin, 30, 0, 1440),
      lastSaleScan: s.lastSaleScan !== false,
      listScanMin: pick(Number(s.listScanMin), LIST_SCAN_CHOICES, 60),
      vgAutoScan: s.vgAutoScan !== false,
      shAutoScan: s.shAutoScan !== false,
      lastSaleEvents: lastSaleEventsOf(s.lastSaleEvents),
      cooldownMin: num(s.cooldownMin, 10, 0, 1440),
      repeatWarnMin: num(s.repeatWarnMin, 15, 0, 1440),
      confirmGone: s.confirmGone !== false,
      buttons: s.buttons !== false,
      summaryMode: pick(s.summaryMode, ['off', 'every', 'daily'], 'off'),
      summaryTime: hm(s.summaryTime, '09:00'),
      ntfyServer: String(s.ntfyServer || DEFAULTS.ntfyServer).trim().replace(/\/+$/, '') || DEFAULTS.ntfyServer,
      phoneTopic: String(s.phoneTopic || '').trim(),
      cmdTopic: String(s.cmdTopic || '').trim(),
      fxOverride: fxOverrideOf(s.fxOverride),
      buyLimits: buyLimitsOf(s.buyLimits, /^[a-z0-9-]+$/i),
      eventBuyLimits: buyLimitsOf(s.eventBuyLimits, /^[a-z0-9-]+:\S+$/i),
      vgScore: vgScoreOf(s.vgScore),
      priceWatch: priceWatchOf(s.priceWatch),
      listingSync: listingSyncOf(s.listingSync)
    };

    const q = Object.assign({}, DEFAULTS.quiet, s.quiet || {});
    out.quiet = {
      enabled: !!q.enabled,
      from: hm(q.from, '23:00'),
      to: hm(q.to, '08:00'),
      allowAvailable: q.allowAvailable !== false
    };

    out.notify = {};
    for (const t of NOTIFY_TYPES) {
      const cur = (s.notify || {})[t.key] || {};
      out.notify[t.key] = t.locked ? { desktop: true, phone: true } : {
        desktop: cur.desktop === undefined ? t.desktop : !!cur.desktop,
        phone: cur.phone === undefined ? t.phone : !!cur.phone
      };
    }

    const pc = s.pcNotify || {};
    const pq = Object.assign({}, DEFAULTS.pcNotify.quiet, pc.quiet || {});
    out.pcNotify = {
      mode: pick(pc.mode, ['off', 'follow', 'custom'], 'off'),
      desktop: {},
      quiet: { enabled: !!pq.enabled, from: hm(pq.from, '23:00'), to: hm(pq.to, '08:00'), allowAvailable: pq.allowAvailable !== false }
    };
    for (const t of NOTIFY_TYPES) {
      if (pc.desktop && pc.desktop[t.key] !== undefined) out.pcNotify.desktop[t.key] = !!pc.desktop[t.key];
    }

    out.archivedEvents = Array.isArray(s.archivedEvents) ? s.archivedEvents.map(String) : [];
    /* the events you pinned to the top of the app's Now list (yours only, any device) */
    out.pinnedEvents = Array.isArray(s.pinnedEvents) ? s.pinnedEvents.map(String) : [];

    const p = s.panels || {};
    out.panels = { enabled: p.enabled !== false, sites: {} };
    for (const site of Object.values(SK.sites || {}).concat(helperPages())) {
      const cur = (p.sites || {})[site.id] || {};
      const row = {};
      for (const page of site.pages) row[page.key] = cur[page.key] !== false;
      if (site.badges) row.badges = cur.badges !== false;
      out.panels.sites[site.id] = row;
    }
    return out;
  }

  function panelOn(settings, siteId, pageKey) {
    const p = settings && settings.panels;
    if (!p || !p.enabled) return false;
    const row = p.sites[siteId];
    return !row || row[pageKey] !== false;
  }

  function badgesOn(settings, siteId) { return panelOn(settings, siteId, 'badges'); }

  /* pages that show the sidebar but are not ticket sites: nothing is scanned there */
  function helperPages() {
    return [{ id: 'viagogo', label: 'viagogo', pages: [{ key: 'confirmed', label: 'listing confirmed page' }, { key: 'listings', label: 'my listings page' }, { key: 'sales', label: 'my sales page' }, { key: 'price', label: 'setting a price (sell)' }, { key: 'sell', label: 'selling: last sales' }, { key: 'event', label: 'event page drawer' }], badges: null },
      { id: 'stubhub', label: 'StubHub', pages: [{ key: 'event', label: 'event page drawer' }, { key: 'listings', label: 'my listings page' }, { key: 'sales', label: 'my sales page' }], badges: null }];
  }

  function notifyType(key) { return NOTIFY_TYPES.find(t => t.key === key); }

  /* Does this PC put this alert on its own screen? Asked wherever a desktop
   * notification would be shown — both for one this PC found and one another
   * PC found and synced across — so a PC behaves the same either way.
   * -> { show, why } */
  function showsHere(cfg, type, at) {
    /* the double-sale alarm shows on every PC signed in as you, even a silent one */
    const def = notifyType(type);
    if (def && def.locked) return { show: true, why: '' };
    /* Sync listings: in Inbox, never a pop-up on a PC */
    if (def && def.inbox) return { show: false, why: 'shown in Inbox only' };
    const pc = (cfg && cfg.pcNotify) || DEFAULTS.pcNotify;
    const route = ((cfg && cfg.notify) || {})[type] || {};
    if (pc.mode === 'off') return { show: false, why: 'desktop alerts are off on this PC' };
    if (pc.mode !== 'custom') return { show: !!route.desktop, why: route.desktop ? '' : 'switched off for this kind' };

    const on = pc.desktop[type] === undefined ? !!route.desktop : !!pc.desktop[type];
    if (!on) return { show: false, why: 'switched off on this PC' };
    const q = pc.quiet;
    const quiet = q.enabled && SK.util.inDailyWindow(at || new Date(), q.from, q.to)
      && !(type === 'available' && q.allowAvailable) && !(def && def.through);
    return quiet ? { show: false, why: 'quiet hours on this PC' } : { show: true, why: '' };
  }

  /* Where each setting lives:
   *   team   - shared by everyone (how often events are scanned)
   *   device - this PC only (look and on-site panels)
   *   user   - each person (notifications, topics, defaults for new requests) */
  const TEAM_KEYS = ['autoMin', 'eventCheckMin', 'sweepMin', 'lastSaleScanMin', 'lastSaleEvents', 'fxOverride', 'buyLimits', 'eventBuyLimits', 'vgScore', 'listScanMin'];
  const DEVICE_KEYS = ['theme', 'sidebarMode', 'panels', 'listSort', 'selectSeats', 'pcNotify', 'lastSaleScan', 'vgAutoScan', 'shAutoScan'];

  function scopeOf(key) {
    if (TEAM_KEYS.includes(key)) return 'team';
    if (DEVICE_KEYS.includes(key)) return 'device';
    return 'user';
  }

  function partOf(raw, scope) {
    const out = {};
    for (const [k, v] of Object.entries(raw || {})) if (scopeOf(k) === scope) out[k] = v;
    return out;
  }

  function splitChanges(changes) {
    return { team: partOf(changes, 'team'), device: partOf(changes, 'device'), user: partOf(changes, 'user') };
  }

  SK.settings = {
    teamUpgraded, patchUpgraded,
    NOTIFY_TYPES, DEFAULTS, normalize, panelOn, badgesOn, notifyType, showsHere, helperPages,
    TEAM_KEYS, DEVICE_KEYS, LIST_SCAN_CHOICES, scopeOf, splitChanges,
    teamPart: raw => partOf(raw, 'team'),
    devicePart: raw => partOf(raw, 'device'),
    userPart: raw => partOf(raw, 'user')
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
