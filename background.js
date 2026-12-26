/* ------------------------------------------------------------------
 * Seat Tracker - service worker entry
 *
 * Every PC signs in to the team's Supabase project. Every 30 s it syncs
 * the team's data, shows its user's desktop alerts and (if it holds the
 * lease) reads everyone's shortcuts topics. Each event with open requests
 * has an auto-check alarm on every PC; a lease decides which PC scans.
 *
 * Read-only towards the ticket sites, with two exceptions the user starts:
 * holding seats on eBileta, which happens in the page (see
 * content/sites/ebileta-act.js), and Update price on a Price watch alert,
 * which changes that one viagogo listing's price in its own page (see
 * content/sites/viagogo-price-act.js, docs/plans/price-watch.md §5). Nothing
 * in this worker ever writes to a ticket site.
 * ------------------------------------------------------------------ */
'use strict';

importScripts(
  'core/util.js', 'core/events.js', 'core/names.js', 'core/features.js', 'core/rules.js', 'core/registry.js', 'core/settings.js', 'core/config.js', 'core/viagogo.js', 'core/stubhub.js', 'core/profit.js', 'core/team.js', 'core/market.js', 'core/sales.js', 'core/stages.js', 'core/whose.js', 'core/ticketalerts.js', 'core/lastsales.js', 'core/face.js', 'core/update.js', 'core/whatsnew.js', 'core/changelog.js', 'core/layouts.js', 'core/listscan.js', 'core/pricewatch.js', 'core/listingsync.js',
  'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js',
  'bg/net.js', 'bg/store.js', 'bg/supabase.js', 'bg/remote.js',
  'bg/events.js', 'bg/alerts.js', 'bg/notify.js', 'bg/commands.js', 'bg/importer.js', 'bg/fx.js', 'bg/lastsalescan.js', 'bg/scandays.js', 'bg/names.js', 'bg/stubhub.js',
  'bg/layouts.js', 'bg/listscan.js', 'bg/pricewatch.js', 'bg/listingsync.js'
);

const ALARM = { sync: 'sync', events: 'event-list', digest: 'daily-summary' };
const AUTO_PREFIX = 'auto:';                               // "auto:<eventKey>"
const SWEEP_PREFIX = 'sweep:';                             // "sweep:<eventKey>"
const OLD_ALARMS = ['auto-check', 'cmd-poll', 'snooze-end'];
const ONLINE_MS = 2 * 60000;

/* ================================================================== */
/* settings and mute                                                   */
/* ================================================================== */

function isPlain(o) { return o && typeof o === 'object' && !Array.isArray(o); }

function deepMerge(base, changes) {
  const out = Object.assign({}, base);
  for (const [k, v] of Object.entries(changes || {})) {
    out[k] = isPlain(v) && isPlain(base[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}

/* team keys go to team_settings, device keys stay on this PC, the rest is the user's */
async function saveSettingsFor(userId, changes) {
  const m = await model();
  const parts = SK.settings.splitChanges(changes);
  if (Object.keys(parts.device).length && userId === m.meId) {
    await withLocal(s => patch({ deviceSettings: deepMerge(s.deviceSettings || {}, parts.device) }), ['deviceSettings']);
  }
  /* a vgScore stored before × (1 + margin) is brought over first (core/settings.js) */
  if (Object.keys(parts.team).length) await Remote.saveTeam(deepMerge(SK.settings.teamUpgraded(m.team || {}), SK.settings.patchUpgraded(parts.team)));
  if (Object.keys(parts.user).length) {
    await Remote.saveProfile(userId, { settings: deepMerge(SK.settings.userPart((m.profiles[userId] || {}).settings || {}), parts.user) });
  }
  await syncAlarms();
  return (await model()).settingsFor(userId);
}

async function setSnooze(userId, minutes) {
  const until = minutes > 0 ? Date.now() + minutes * 60000 : 0;
  await Remote.saveProfile(userId, { snoozeUntil: until || null });
  await updateBadge();
  return until;
}

/* ================================================================== */
/* alarms and badge                                                    */
/* ================================================================== */

/* touch an alarm only when its period changed, so saving never resets a timer */
async function ensureAlarm(name, period, delay) {
  const cur = await chrome.alarms.get(name);
  if (!period) { if (cur) await chrome.alarms.clear(name); return; }
  if (cur && cur.periodInMinutes === period) return;
  await chrome.alarms.create(name, { periodInMinutes: period, delayInMinutes: delay === undefined ? period : delay });
}

/* after a pressed Scan the event's next auto-check comes a full interval later */
async function restartAutoTimer(key) {
  const m = await model();
  const mins = autoMinutesOf(m.events[key], m.team);
  if (!(mins > 0) || !(await chrome.alarms.get(AUTO_PREFIX + key))) return;
  await chrome.alarms.create(AUTO_PREFIX + key, { delayInMinutes: mins, periodInMinutes: mins });
}

/* Every event the team sweeps now (every on-sale sector, on its own slower
 * timer) and how often: the ones with open requests, as before, and the ones
 * someone watches (Features: Watch seats), on any site.
 * -> { <event key>: minutes } */
function sweepMapOf(m, watched) {
  const out = {};
  for (const r of m.requests) {
    const ev = m.events[r.eventKey];
    if (r.done || !ev || out[ev.key]) continue;
    const mins = sweepMinutesOf(ev, m.team, watched.has(ev.key));
    if (mins > 0) out[ev.key] = mins;
  }
  for (const key of watched) {
    if (out[key] || !m.events[key]) continue;
    const mins = sweepMinutesOf(m.events[key], m.team, true);
    if (mins > 0) out[key] = mins;
  }
  return out;
}

async function syncAlarms() {
  const m = await model();
  for (const n of OLD_ALARMS) if (await chrome.alarms.get(n)) await chrome.alarms.clear(n);
  const signedIn = !!m.meId;
  await ensureAlarm(ALARM.sync, signedIn ? 0.5 : 0, 0.1);

  const wanted = new Map();
  const sweeps = new Map();
  if (signedIn) {
    for (const r of m.requests) {
      const ev = m.events[r.eventKey];
      if (r.done || !ev || wanted.has(ev.key)) continue;
      const mins = autoMinutesOf(ev, m.team);
      if (mins > 0) wanted.set(ev.key, mins);
    }
    for (const [key, mins] of Object.entries(sweepMapOf(m, watchedKeys(m)))) sweeps.set(key, mins);
  }
  for (const a of await chrome.alarms.getAll()) {
    if (a.name.startsWith(AUTO_PREFIX) && !wanted.has(a.name.slice(AUTO_PREFIX.length))) await chrome.alarms.clear(a.name);
    if (a.name.startsWith(SWEEP_PREFIX) && !sweeps.has(a.name.slice(SWEEP_PREFIX.length))) await chrome.alarms.clear(a.name);
  }
  for (const [key, mins] of wanted) await ensureAlarm(AUTO_PREFIX + key, mins);
  /* offset so a sweep never lands in the same second as an auto-check */
  for (const [key, mins] of sweeps) await ensureAlarm(SWEEP_PREFIX + key, mins, Math.max(2, Math.round(mins / 2)));

  const team = SK.settings.normalize(m.team || {});
  const hasLists = SK.siteList().some(x => x.can.listEvents);
  await ensureAlarm(ALARM.events, signedIn && hasLists && team.eventCheckMin > 0 ? Math.max(1, team.eventCheckMin) : 0, 1);
  const anyDaily = signedIn && Object.keys(m.profiles).some(uid => m.settingsFor(uid).summaryMode === 'daily');
  await ensureAlarm(ALARM.digest, anyDaily ? 15 : 0, 1);

  /* viagogo's last sales, asked event by event with no page open: a 30 s tick while it is on */
  const vg = await LastSaleScan.settingsOf(m);
  await ensureAlarm(LastSaleScan.ALARM, signedIn && vg.every > 0 && vg.here ? 0.5 : 0, 0.5);
  /* scheduled listing scans (bg/listscan.js): a 30 s tick while this PC takes
   * part, or is someone's price watch PC (its rounds share that queue) */
  const ls = await ListScan.settingsOf(m);
  await ensureAlarm(ListScan.ALARM, signedIn && (ls.on || PriceWatch.isPricePc(m)) ? 0.5 : 0, 0.5);
}

/* THE DOUBLE-SALE ALARM as the badge, the popup and the sidebar show it: a
 * ticket sold (or maybe sold) still on another active listing
 * (core/ticketalerts.js takeOff, the app's very rule). Plain texts, so a
 * page that does not load core/ticketalerts.js can draw it.
 * Shared tickets (teammates who bought together) are watched on everyone's
 * listings: a teammate's is named as theirs ("Ana's viagogo listing"), with
 * no viagogo link (it opens only for them); its Done is anyone's.
 * -> { groups: [{ key, market, listingName, status, where, url, mine, ownerName, shared,
 *      items: [{ key, ticketId, seat, sold, maybe }] }], tickets } */
function vitalState(m, me) {
  const T = SK.ticketAlerts;
  if (!me || !T) return { groups: [], tickets: 0 };
  const items = T.takeOff(Alerts.ticketsX(m, me, Date.now()));
  const groups = T.toFix(items).map(g => ({
    key: String(g.key), market: g.market, listingName: T.listingName(g.listing, g.mine ? '' : g.ownerName), status: g.listing.status || '',
    where: [g.name, g.at ? T.whenText(g.at) : ''].filter(Boolean).join(' · '),
    url: g.mine && g.market === 'viagogo' ? SK.util.viagogoUrl(g.key) : '',
    mine: g.mine, ownerName: g.ownerName || '', shared: g.items.some(a => !!a.share),
    items: g.items.map(a => ({ key: a.key, ticketId: String(a.ticket.id), seat: T.seatText(a), sold: T.soldText(a), maybe: !!a.maybe }))
  }));
  return { groups, tickets: new Set(items.map(a => String(a.ticket.id))).size };
}

async function updateBadge() {
  try {
    const m = await model();
    if (!m.meId || m.authProblem) {
      await chrome.action.setBadgeText({ text: m.authProblem || !m.meId ? '!' : '' });
      await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
      await chrome.action.setTitle({ title: `Seat Tracker · ${m.authProblem ? m.authProblem.message : 'sign in to start'}` });
      return;
    }
    /* a required update: this PC does nothing until it is installed */
    const blocked = m.meta && m.meta.updateRequired;
    if (blocked && blocked.have === SK.update.installed()) {
      await chrome.action.setBadgeText({ text: 'UPD' });
      await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
      await chrome.action.setTitle({ title: `Seat Tracker · update required: the team needs ${blocked.version || 'a newer version'}, this PC runs ${blocked.have}. Nothing runs until it is updated.` });
      return;
    }
    /* the double-sale alarm beats every other badge */
    const vital = vitalState(m, m.meId);
    if (vital.tickets) {
      await chrome.action.setBadgeText({ text: '!!' });
      await chrome.action.setBadgeBackgroundColor({ color: '#d93b30' });
      await chrome.action.setTitle({ title: `Seat Tracker · DOUBLE SALE RISK: ${SK.util.plural(vital.tickets, 'ticket')} still on another listing. Take ${vital.tickets === 1 ? 'it' : 'them'} down now.` });
      return;
    }
    const open = openRequests(m, null, m.meId);
    const statuses = open.map(r => evalOf(m, r).status);
    const low = statuses.filter(x => x === 'LOW').length;
    const gone = statuses.filter(x => x === 'SPLIT' || x === 'SHORT').length;
    const warnings = low + gone;
    const muted = (m.profiles[m.meId] || {}).snoozeUntil > Date.now();
    await chrome.action.setBadgeText({ text: warnings ? String(warnings) : '' });
    if (warnings) await chrome.action.setBadgeBackgroundColor({ color: muted ? '#6b7280' : gone ? '#b3261e' : '#d98324' });
    const parts = [`${open.length} open`];
    if (low) parts.push(`${low} running low`);
    if (gone) parts.push(`${gone} no longer fillable`);
    if (open.length && !warnings) parts.push('no warnings');
    if (muted) parts.push(`muted until ${SK.util.fmtClock(m.profiles[m.meId].snoozeUntil)}`);
    await chrome.action.setTitle({ title: `Seat Tracker · ${parts.join(' · ')}` });
  } catch (e) { /* the badge is cosmetic */ }
}

/* ================================================================== */
/* sync tick (every 30 s)                                              */
/* ================================================================== */

let tickChain = Promise.resolve();
let ticks = 0;

/* syncs never overlap, and a sync asked for now always runs after the one in flight */
function tick() {
  const run = tickChain.then(doTick, doTick);
  tickChain = run.catch(() => {});
  return run;
}

/* A sync that failed. Kept apart from other errors so it clears itself on the
 * next good sync, and says which kind of failure it is. Once it has failed
 * long enough to show the orange box in the popup, every signed-in user on
 * this PC also gets one desktop notification saying so (and one more when it
 * reconnects) — so a PC left running still warns someone not looking at it. */
const OFFLINE_SHOWN_MS = 60000;                             // matches ui/components.js connectionNote

async function noteSyncFailure(e, meta) {
  const was = meta && meta.sync;
  const kind = e.offline ? 'offline' : e.network ? 'unreachable' : e.server ? 'server' : 'error';
  const since = was ? was.since : Date.now();
  const fails = (was ? was.fails : 0) + 1;
  const shown = fails >= 2 || Date.now() - since >= OFFLINE_SHOWN_MS;
  const notified = !!(was && was.notified);
  if (shown && !notified) {
    await Notify.local('Seat Tracker: connection lost',
      kind === 'offline'
        ? 'This PC lost its internet connection. Scanning and syncing are paused until it is back.'
        : 'Seat Tracker can\'t reach its server (Supabase). Scanning and syncing are paused until it answers again.',
      'sync-offline', OFFLINE_SHOWN_MS);
  }
  await setMeta({ sync: { kind, message: e.message, detail: e.detail || '', since, at: Date.now(), fails, notified: shown || notified } });
}

async function doTick() {
  {
    const m = await model();
    if (!m.meId) return;
    const device = await ensureDevice();
    let res;
    try {
      res = await Remote.pull();
    } catch (e) {
      /* the team requires a newer Seat Tracker: nothing else runs here until it is updated */
      if (e.updateRequired) { await noteUpdateRequired(e); await updateBadge(); return; }
      if (e.notMember) await Supa.setProblem(e.message);
      if (!e.auth) await noteSyncFailure(e, m.meta);
      return;
    }
    /* connected: forget the failure, and the never-cleared "Cannot reach Supabase" of earlier versions */
    const wasDown = m.meta && m.meta.sync;
    const connected = { lastSyncAt: Date.now(), sync: null };
    if (m.meta && m.meta.updateRequired) connected.updateRequired = null;
    if (/Cannot reach Supabase/.test((m.meta && m.meta.lastError) || '')) connected.lastError = '';
    await setMeta(connected);
    if (wasDown && wasDown.notified) {
      const mins = Math.max(1, Math.round((Date.now() - wasDown.since) / 60000));
      await Notify.local('Seat Tracker: back online', `Reconnected after ${mins} min.`, 'sync-online', 0);
    }
    try { await Fx.ensureFresh(); } catch (e) { /* rates not read now: tried again in an hour */ }
    /* with what this PC can scan (devices.scan, docs/plans/scan-devices.md P9) */
    try { await Remote.heartbeat(device, m.meId, await ListScan.stateHere(m).catch(() => null)); } catch (e) { /* next time */ }
    /* this version's changelog, into the team's What's new (once per version) */
    try { await publishChangelog(); } catch (e) { /* next tick */ }
    if (ticks++ % 4 === 0) { try { await Remote.fetchDevices(); } catch (e) { /* next time */ } }
    await showNewAlerts(res.alerts);
    await remindUpdate();
    await Commands.poll();
    /* price watch (bg/pricewatch.js): the price watch PC's queued price
     * updates, and on every PC of yours a press that waited too long and the
     * offline alert */
    try { await PriceWatch.jobs(); } catch (e) { /* next tick */ }
    /* Sync listings pressed in the app (bg/listingsync.js): on its PC, the
     * job starts now (not awaited: the sync does not wait on viagogo); on
     * every PC of yours, one that waited too long times out */
    try { await ListingSync.jobs(); } catch (e) { /* next tick */ }
    /* Get last sale now pressed in the app: this PC asks viagogo for it, if
     * it is this PC's turn (bg/lastsalescan.js asks). Not awaited: the sync
     * does not wait on viagogo */
    LastSaleScan.asks().catch(() => {});
    /* the double-sale alarm, every tick: this PC's pop-up and sound, and the
     * minute's phone push from whichever PC claims it (bg/alerts.js vital) */
    try { await Alerts.vital(); } catch (e) { /* next tick */ }
    /* a shared ticket sold: every partner hears of it once, at once (bg/alerts.js sharedSold) */
    try { await Alerts.sharedSold(); } catch (e) { /* next tick */ }
    /* the alerts about your tickets, every 10 minutes (bg/alerts.js tickets) */
    if (ticks % 20 === 3) { try { await Alerts.tickets(); } catch (e) { /* next time */ } }
    /* Features: viagogo events someone's Scan reminder runs on, every 10 minutes (bg/alerts.js staleViagogo) */
    if (ticks % 20 === 13) { try { await Alerts.staleViagogo(); } catch (e) { /* next time */ } }
    if (ticks % 240 === 1) {
      try {
        if (await Remote.claimLease('cleanup', 23 * 3600, device.id)) {
          await Remote.cleanup();
          /* events made before they had days get one, so the database can
           * delete their requests once they are over (bg/events.js) */
          await placeDaylessEvents();
        }
      } catch (e) { /* not important */ }
    }
    /* the team's stored viagogo scans: every day more than 168 hours old into its daily record (bg/scandays.js) */
    if (ticks % 240 === 121) {
      try { if (await Remote.claimLease('vgdays', 3 * 3600, device.id)) await ScanDays.compact(m, Date.now()); } catch (e) { /* next time */ }
    }
    /* section names (docs/plans/stubhub.md D12): the lists built once from
     * the scans already stored, by one PC for the team (bg/names.js) */
    if (ticks % 20 === 7) { try { await Names.buildOnce(await model()); } catch (e) { /* next time */ } }
    await syncAlarms();
    await updateBadge();
  }
}

/* ---------------- a newer Seat Tracker from the Chrome Web Store ----------------
 * Chrome downloads a new version by itself (within hours, or at once when
 * asked by checkStore), then fires onUpdateAvailable and installs it only
 * once this worker goes quiet. With a sync every 30 s it may never be quiet,
 * so it restarts itself at the start of the next sync instead, between two
 * ticks, when nothing is half done. Update now restarts at once. */
let updateReady = '';                 // the version Chrome has downloaded
let restartWhenReady = false;         // Update now was pressed: restart as soon as it is in
let storeCheckAt = 0;
const STORE_CHECK_MS = 10 * 60000;    // Chrome refuses checks that come too often

chrome.runtime.onUpdateAvailable.addListener(details => {
  updateReady = (details && details.version) || 'new';
  if (restartWhenReady) chrome.runtime.reload();
});

const fromStore = () => SK.update.fromStore(chrome.runtime.getManifest());

/* ask the Store for a newer Seat Tracker now -> { status, version }
 * status: update_available | no_update | throttled | waiting (asked a moment
 * ago) | unpacked (loaded from a folder: Chrome can't update it) | failed */
async function checkStore(force) {
  if (!fromStore()) return { status: 'unpacked', version: '' };
  if (updateReady) return { status: 'update_available', version: updateReady };
  if (!force && Date.now() - storeCheckAt < STORE_CHECK_MS) return { status: 'waiting', version: '' };
  storeCheckAt = Date.now();
  try {
    const r = await chrome.runtime.requestUpdateCheck();
    return { status: (r && r.status) || 'no_update', version: (r && r.version) || '' };
  } catch (e) {
    return { status: 'failed', version: '', error: String(e.message || e) };
  }
}

/* a newer version required in the popup's Updates section (core/update.js):
 * a copy from the Store fetches it by itself (and restarts at the next sync).
 * A copy loaded unpacked never can: it is told once a day to install
 * Seat Tracker from the Store; a click opens the Store page. */
async function remindUpdate() {
  const m = await model();
  const u = SK.update.pending((m.team || {}).update, SK.update.installed());
  if (!u) return;
  if ((await checkStore()).status !== 'unpacked') return;
  const from = SK.update.requiredFrom(u);
  await Notify.local(`Seat Tracker ${u.version} is required`,
    `${u.note ? u.note + '\n' : ''}This copy (${SK.update.installed()}) was loaded unpacked, so Chrome can't update it. ${from > Date.now() ? `From ${SK.util.fmtClock(from)}` : 'Now'} it does nothing for the team. Click to install Seat Tracker from the Chrome Web Store, sign in there, then remove this copy at chrome://extensions.`,
    `update:${u.version}:${u.at}`, 24 * 3600000, { click: u.url });
}

/* THE TEAM REQUIRES A NEWER SEAT TRACKER (core/update.js): the database
 * refuses this one, so nothing runs here until it is updated (no scan, no
 * alert, no save, no phone command). Kept in meta.updateRequired for the
 * popup's Update required screen and the sidebars; told once per version. */
async function noteUpdateRequired(e) {
  const u = e.update || {};
  const m = await model();
  const was = m.meta && m.meta.updateRequired;
  const info = {
    version: String(u.version || ''), url: String(u.url || ''), note: String(u.note || ''),
    message: String(e.message || ''), have: SK.update.installed(),
    since: (was && was.version === String(u.version || '') && was.since) || Date.now()
  };
  await setMeta({ updateRequired: info, sync: null });
  /* a copy from the Store fetches it now; it restarts at the next sync */
  const store = await checkStore();
  if (!was || was.version !== info.version) {
    const unpacked = store.status === 'unpacked';
    await Notify.local('Seat Tracker needs an update',
      `The team requires Seat Tracker ${info.version || 'a newer version'}; this PC runs ${info.have}. Until it is updated, this PC does nothing for the team. ` +
      (unpacked ? `This copy was loaded unpacked: ${info.url ? 'click to install' : 'install'} Seat Tracker from the Chrome Web Store and remove this copy.`
        : 'Seat Tracker is fetching it from the Chrome Web Store and restarts by itself. Click if it has not within a few minutes.'),
      `update-required:${info.version}`, 24 * 3600000,
      unpacked ? (info.url ? { click: info.url } : undefined) : { click: chrome.runtime.getURL('popup/popup.html?page=1') });
  }
}

/* stopped by a required update, and still running the version that was stopped */
async function blockedByUpdate() {
  const m = await model();
  const b = m.meta && m.meta.updateRequired;
  return !!(b && b.have === SK.update.installed());
}

/* desktop notifications for the signed-in user, found by any PC */
async function showNewAlerts(serverMax) {
  const m = await model();
  const { lastAlertId } = await readLocal(['lastAlertId']);
  if (lastAlertId < 0) {                                   // just signed in: skip the history
    await withLocal(() => patch({ lastAlertId: serverMax }), ['lastAlertId']);
    return;
  }
  if (serverMax <= lastAlertId) return;
  const rows = await Remote.alertsSince(m.meId, lastAlertId);
  const cfg = m.settings;
  for (const r of rows) {
    /* the double-sale alarm's row is for the Inbox: this PC shows the alarm
     * itself, every minute (bg/alerts.js vital, Notify.vitalHere) */
    if (r.type === 'takeOff') continue;
    /* a shared ticket sold (bg/alerts.js sharedSold, or the app): a pop-up
     * that stays, with the alarm sound, on every PC of yours; it cannot be
     * switched off */
    if (r.type === 'sharedSold') {
      await Notify.soldHere({ id: r.id, title: r.title, message: r.message, click: r.click });
      continue;
    }
    /* the same rule as an alert this PC found itself, so a PC behaves the same
     * whichever one did the scanning — and so a PC set to custom can show a
     * kind your account has switched off, which is the point of custom */
    if (!SK.settings.showsHere(cfg, r.type).show) continue;
    await Notify.showDesktop({ id: r.id, title: r.title, message: r.message, click: r.click, eventKey: r.event_key, buttons: (r.data || {}).buttons || [], notifId: (r.data || {}).notifId || '' });
  }
  if (rows.length) await withLocal(() => patch({ lastAlertId: rows[rows.length - 1].id }), ['lastAlertId']);
}

/* ================================================================== */
/* timers                                                              */
/* ================================================================== */

const skipUntil = new Map();                               // eventKey -> this PC failed; let another PC try

/* Every sector of one event, on its own slow timer. It takes the same lease as
 * a scan, so two PCs never sweep the same event at once and a sweep never runs
 * on top of an auto-check. A sweep that cannot get the lease simply waits for
 * its next turn — there is nothing urgent about it. */
async function sweepEvent(key) {
  const m = await model();
  if (!m.meId) return;
  const ev = m.events[key];
  if (!ev) { await syncAlarms(); return; }
  const mins = sweepMinutesOf(ev, m.team, watchedKeys(m).has(key));
  if (!mins) { await syncAlarms(); return; }

  const health = m.health[key] || {};
  if (Date.now() - (health.sweptAt || 0) < mins * 60000 - 20000) return;   // another PC just did it

  const lease = 'scan:' + key;
  let claimed = false;
  try { claimed = await Remote.claimLease(lease, mins * 60 + 120, m.device.id); } catch (e) { return; }
  if (!claimed) return;
  try {
    await sweepSectors(key);
  } catch (e) { /* the next sweep tries again */ }
  try { await Remote.releaseLease(lease, m.device.id); } catch (e) { /* it expires anyway */ }
  await updateBadge();
}

async function autoCheckEvent(key) {
  const m = await model();
  if (!m.meId) return;
  const ev = m.events[key];
  if (!ev || !openRequests(m, key).length) { await syncAlarms(); return; }
  const every = autoMinutesOf(ev, m.team);
  if (!every) return;

  /* scanned within this round already (a pressed Scan, or another PC): that was the auto-check */
  const metas = [...new Set(openRequests(m, key).map(r => String(r.sec)))].map(id => (m.scanMeta[key] || {})[id]);
  if (metas.length && metas.every(x => x && Date.now() - x.at < every * 60000 - 20000)) return;

  const others = m.devices.some(d => d.id !== m.device.id && Date.now() - d.lastSeen < ONLINE_MS);
  if (others && (skipUntil.get(key) || 0) > Date.now()) return;

  const lease = 'scan:' + key;
  let claimed = false;
  try { claimed = await Remote.claimLease(lease, every * 60 + 90, m.device.id); } catch (e) { return; }
  if (!claimed) return;                                    // another PC scans this event

  let failed = false;
  try {
    const r = await scanEvent(key, 'tracked', { auto: true });
    failed = r.scanned === 0 && r.errors.length > 0;
  } catch (e) {
    failed = true;
  }
  if (failed) {
    skipUntil.set(key, Date.now() + 10 * 60000);
    try { await Remote.releaseLease(lease, m.device.id); } catch (e) { /* it expires anyway */ }
    return;
  }
  skipUntil.delete(key);

  const after = await model();
  const users = [...new Set(openRequests(after, key).map(r => r.userId))];
  for (const uid of users) {
    if (after.settingsFor(uid).summaryMode === 'every') await Alerts.summary('Auto-check', [key], uid);
  }
}

async function eventListCheck() {
  const m = await model();
  if (!m.meId) return;
  const team = SK.settings.normalize(m.team || {});
  if (!team.eventCheckMin) return;
  if (!(await Remote.claimLease('event-list', Math.max(30, team.eventCheckMin * 60 - 20), m.device.id))) return;
  await checkNewEvents();
}

async function dailySummaries() {
  const m = await model();
  if (!m.meId) return;
  const today = SK.util.dayStamp(Date.now());
  const d = new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();
  for (const uid of Object.keys(m.profiles)) {
    const cfg = m.settingsFor(uid);
    if (cfg.summaryMode !== 'daily' || nowMin < SK.util.parseHM(cfg.summaryTime)) continue;
    if (!(await Remote.markHandled(`digest:${uid}:${today}`, uid))) continue;   // once a day, whichever PC
    await scanTrackedAll({ reuse: true }, uid);
    await Alerts.summary('Daily summary', null, uid);
  }
}

chrome.alarms.onAlarm.addListener(alarm => {
  let run;
  if (alarm.name.startsWith(AUTO_PREFIX)) run = () => autoCheckEvent(alarm.name.slice(AUTO_PREFIX.length));
  else if (alarm.name.startsWith(SWEEP_PREFIX)) run = () => sweepEvent(alarm.name.slice(SWEEP_PREFIX.length));
  else run = { [ALARM.sync]: tick, [ALARM.events]: eventListCheck, [ALARM.digest]: dailySummaries, [LastSaleScan.ALARM]: LastSaleScan.tick, [ListScan.ALARM]: ListScan.tick }[alarm.name];
  /* a newer version is downloaded: restart into it now, between two syncs */
  if (alarm.name === ALARM.sync && updateReady) { chrome.runtime.reload(); return; }
  /* stopped by a required update: only the sync runs, to notice the update */
  if (run) Promise.resolve().then(async () => {
    if (alarm.name !== ALARM.sync && await blockedByUpdate()) return;
    return run();
  }).catch(() => {});
});

function boot() {
  ensureDevice().then(syncAlarms).then(updateBadge).then(tick).catch(() => {});
  /* StubHub's drawer scripts, there exactly when this PC turned StubHub on (bg/stubhub.js) */
  StubHub.sync().catch(() => {});
}
if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener(() => { StubHub.sync().catch(() => {}); });
  chrome.permissions.onRemoved.addListener(() => { StubHub.sync().catch(() => {}); });
}
chrome.runtime.onInstalled.addListener(boot);
chrome.runtime.onInstalled.addListener(details => { onFirstInstall(details).catch(() => {}); });
chrome.runtime.onStartup.addListener(boot);
boot();

let alarmTimer = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(changes.mirror || changes.auth || changes.authProblem || changes.scanCache)) return;
  clearTimeout(alarmTimer);
  alarmTimer = setTimeout(() => { syncAlarms().catch(() => {}); updateBadge(); }, 400);
});

/* ================================================================== */
/* the state the popup and sidebars render                             */
/* ================================================================== */

const fetchingScans = new Set();

/* the popup/sidebar needs full scans (price chips, sector cards): fetch the newer ones */
function refreshScansSoon(m, key) {
  const metas = m.scanMeta[key] || {};
  const have = m.scans[key] || {};
  const stale = Object.keys(metas).filter(sec => !have[sec] || have[sec].at < metas[sec].at);
  if (!stale.length || fetchingScans.has(key)) return;
  fetchingScans.add(key);
  Remote.fetchScans(key, stale.length > 40 ? null : stale).catch(() => {}).finally(() => fetchingScans.delete(key));
}

/* What a viagogo listing is to Seat Tracker.
 *   bought     its request is bought: you hold these tickets
 *   ignored    switched off with no request behind it: you hold these tickets
 *   tracked    bound to a request, so it is scanned and alerted like one
 *   linkable   its event is tracked and matched, but no request binds it yet
 *   untracked  no tracked event matches it — shown with a link back to viagogo
 * There is deliberately no "gone": a scan session reports what it did not see
 * and never rewrites a record on the strength of an absence. */
function listingState(l, request, event) {
  if (request && request.bought && !request.done) return 'bought';
  if (l.track === 'off') return 'ignored';
  if (request && !request.done) return 'tracked';
  if (request) return 'done';
  return event ? 'linkable' : 'untracked';
}

/* The tracked event whose seating map is this one. eBileta hands every event
 * its own idSM, and its sectors carry it, so a page that names no idEvento can
 * still be matched to the event you have been tracking all along.
 * -> event key | null */
function eventByIdSM(m, site, idSM) {
  const want = String(idSM || '');
  if (!want || !SK.ebileta.isEbileta(site)) return null;
  for (const ev of Object.values(m.events)) {
    if (ev.site !== site) continue;
    if (SK.ebileta.idSMOf(ev) === want) return ev.key;
  }
  return null;
}

/* Event scans handed between pages: a viagogo event scan made signed in,
 * for the listings page and for the same event signed out (incognito shares
 * this worker). Kept in session storage — never synced, gone when the
 * browser closes — and each one expires on its own after COMPARE_TTL. */
const COMPARES_KEY = 'compares';

async function liveCompares() {
  try {
    const all = (await chrome.storage.session.get(COMPARES_KEY))[COMPARES_KEY] || {};
    const now = Date.now();
    return Object.values(all).filter(c => SK.market.compareLive(c, now)).sort((a, b) => b.at - a.at);
  } catch (e) {
    return [];
  }
}

/* one per event: a newer scan of the same event replaces the older */
async function putCompare(c) {
  const ok = SK.market.unpackCompare(SK.market.packCompare(c));      // the same checks as a paste
  const all = (await chrome.storage.session.get(COMPARES_KEY))[COMPARES_KEY] || {};
  const now = Date.now();
  for (const k of Object.keys(all)) if (!SK.market.compareLive(all[k], now)) delete all[k];
  all[ok.eventId] = ok;
  await chrome.storage.session.set({ [COMPARES_KEY]: all });
  await chrome.storage.local.set({ compareAt: now });                // wakes every open page
  return ok;
}

async function dropCompare(eventId) {
  const all = (await chrome.storage.session.get(COMPARES_KEY))[COMPARES_KEY] || {};
  delete all[String(eventId)];
  await chrome.storage.session.set({ [COMPARES_KEY]: all });
  await chrome.storage.local.set({ compareAt: Date.now() });
  return true;
}

/* the required version and how this PC compares with it */
function updateState(m) {
  const latest = (m.team || {}).update || null;
  const installed = SK.update.installed();
  const store = fromStore();
  /* a required version counts from requiredFrom; `blocked` = the database refuses this PC now */
  const b = m.meta && m.meta.updateRequired;
  return {
    installed, latest, pending: !!SK.update.pending(latest, installed),
    fromStore: store, ready: updateReady,
    storeUrl: SK.update.storeUrl(store ? chrome.runtime.id : '') || (latest && latest.url) || '',
    requiredFrom: SK.update.requiredFrom(latest), blocked: b && b.have === installed ? Object.assign({}, b, { fromStore: store }) : null
  };
}

/* a ticket-site event whose day (its own, or its date text's) is gone by:
 * no more "Is this #31?" on it */
function siteDayPast(ev) {
  const d = SK.events.siteDayOf(ev);
  return !!d && d < new Date(Date.now() - 864e5).toISOString().slice(0, 10);
}

async function buildState(msg) {
  const m = await model();
  const me = m.meId;
  const base = {
    now: Date.now(),
    auth: {
      signedIn: !!me,
      email: m.me ? m.me.email : '',
      userId: me,
      displayName: me && m.profiles[me] ? m.profiles[me].displayName : '',
      problem: m.authProblem ? m.authProblem.message : ''
    },
    device: m.device,
    settings: m.settings,
    sites: SK.siteList().map(x => ({ id: x.id, label: x.label, can: x.can, pages: x.pages, badges: x.badges, pushSelectors: x.pushSelectors })),
    notifyTypes: SK.settings.NOTIFY_TYPES,
    meta: m.meta,
    pushLog: (await readLocal(['pushLog'])).pushLog || [],
    /* every seat this PC clicked on a ticket site, newest first */
    actionLog: (await readLocal(['actionLog'])).actionLog || [],
    /* stadiums read without tracking them: this PC only, an hour at most */
    previews: await readPreviews(),
    legacy: await Backup.hasLegacy()
  };
  if (!me) return Object.assign(base, { events: [], venues: [], requests: [], scans: {}, catalog: [], devices: [], listings: [], teamPrices: [], teamRequests: [], team: [], fx: null, snoozeUntil: 0 });

  const archived = new Set(m.settings.archivedEvents);
  const deviceName = id => ((m.devices.find(d => d.id === id) || {}).name) || 'another PC';
  const ownerName = uid => (m.profiles[uid] || {}).displayName || 'someone';
  /* features per event (core/features.js): the team's ticks, read once */
  const F = SK.features;
  const fctx = featureCtx(m);
  const watched = watchedKeys(m, fctx);

  /* A title with no date in it (eFinity's "Senidah Cair") borrows the day,
   * and the venue if it has none, from a listing or sale of yours linked to
   * the event on viagogo, as the app does. */
  const vgWhen = {};
  for (const x of [...Object.values(m.listings || {}), ...Object.values(m.sales || {})]) {
    if (!x.eventKey || x.userId !== me || vgWhen[x.eventKey] || !x.when) continue;
    const w = SK.util.splitEventTitle(x.when);
    if (w.date) vgWhen[x.eventKey] = Object.assign(w, { venue: String(x.venue || '').trim() });
  }
  const infoOf = ev => {
    const info = SK.util.eventInfo(ev);
    const w = !info.date && vgWhen[ev.key];
    return w ? Object.assign({}, info, { date: w.date, time: info.time || w.time, venue: info.venue || w.venue }) : info;
  };

  const E = SK.events;
  const events = Object.values(m.events).map(ev => {
    const site = SK.site(ev.site);
    const all = m.requests.filter(r => r.eventKey === ev.key);
    const mine = all.filter(r => r.userId === me);
    const metas = Object.values(m.scanMeta[ev.key] || {});
    const newest = metas.reduce((a, b) => (!a || b.at > a.at ? b : a), null);
    const lease = m.leases['scan:' + ev.key];
    const at = E.startsAt(ev);
    return {
      key: ev.key, num: ev.num || 0, site: ev.site, siteLabel: site ? site.label : (ev.site || E.kindLabel(ev.kind)),
      siteId: ev.siteId, title: ev.title || ev.key, date: ev.date || '', url: eventUrlOf(ev),
      info: infoOf(ev),
      /* 2026-12-04 (core/events.js): a hand-made event has no site; both kinds
       * carry type, venue, local day and time, status and links */
      hasSite: !!ev.site, kind: ev.kind || 'other', kindLabel: E.kindLabel(ev.kind), details: ev.details || {}, titleAuto: !!ev.titleAuto,
      status: ev.status || 'scheduled', venueId: ev.venueId || null, venue: ev.venue || null,
      startsOn: ev.startsOn || '', startsTime: ev.startsTime || '', startsAt: at ? at.at : 0, tba: !!(at && at.tba),
      whenText: ev.startsOn ? E.whenText(ev) : '', over: !!(ev.startsOn && E.isOver(ev, undefined, Date.now())),
      links: E.linksOf(ev).map(l => Object.assign({}, l, { href: E.linkUrl(l) })),
      ticketUrl: ev.ticketUrl || '', faceCurrency: ev.faceCurrency || '', notes: ev.notes || '',
      /* the team's Passed pin (listing-score.md 7): the drawer works out the stage from it */
      stagePin: ev.stagePin || null, pinnedOver: ev.pinnedOver || null,
      /* what the form would warn about (no viagogo link…): on hand-made events,
       * where links are typed; not on a ticket-site event (schema.sql fills its viagogo links from what it carries) */
      warnings: ev.site ? [] : E.check(Object.assign(E.formOf(ev), { links: E.linksOf(ev) }), { events: m.events, venues: m.venues, key: ev.key, now: Date.now() }).warnings,
      viagogo: (ev.extra && ev.extra.viagogo) || null,
      /* the section names that apply to it (core/names.js, docs/plans/stubhub.md):
       * its venue's and its own; none on an event that is over */
      names: ev.startsOn && E.isOver(ev, undefined, Date.now()) ? [] : (ev.names || []).map(n => ({
        id: n.id, venueId: n.venueId, eventKey: n.eventKey, market: n.market, key: n.key, label: n.label,
        codes: n.codes, how: n.how, lastSeen: n.lastSeen
      })),
      /* phase 3 (plan 2.8): the hand-made events this ticket-site event looks
       * like, for "Is this #31? Merge / Keep apart", while it is to come */
      twins: ev.site && !siteDayPast(ev) ? E.lookAlikes(ev, m.events).map(x => ({
        key: x.event.key, num: x.event.num || 0, title: x.event.title || x.event.key, why: x.why, text: E.lookAlikeText(ev, x.event, x.why)
      })) : [],
      archived: archived.has(ev.key), currency: currencyOf(ev), cats: ev.cats || {},
      autoMin: ev.autoMin === undefined ? null : ev.autoMin,
      autoEvery: autoMinutesOf(ev, m.team),
      /* every sector, not just the wanted ones: null = the team default */
      sweepMin: ev.extra && ev.extra.sweepMin !== undefined ? ev.extra.sweepMin : null,
      sweepEvery: sweepMinutesOf(ev, m.team, watched.has(ev.key)),
      /* its scheduled listing scans (docs/plans/listing-scans.md): its own
       * setting (SK.listScan.settingOf) and how often, minutes (0: off) */
      listScan: SK.listScan.settingOf(ev), listScanEvery: SK.listScan.minutesOf(ev, m.team),
      /* the PC picked to run them, '' none (docs/plans/scan-devices.md) */
      scanDevice: SK.listScan.deviceOf(ev),
      watched: watched.has(ev.key),
      canSweep: !!(site && site.can.sweep),
      sweptAt: (m.health[ev.key] || {}).sweptAt || 0,
      sectors: (ev.sectors || []).map(sec => {
        const meta = (m.scanMeta[ev.key] || {})[sec.id];
        return {
          id: String(sec.id), code: sec.code, name: sec.name, meta: sec.meta || {},
          url: site && site.sectorUrl ? site.sectorUrl(ev, sec) : null,
          hint: site && site.sectorHint ? site.sectorHint(sec, ev) : '',
          summary: meta ? Object.assign({}, meta.summary, { at: meta.at }) : null,
          price: sectorPriceOf(m, ev, sec, me)
        };
      }),
      /* your boxes, who else has each on, and the event's "Features: …" line */
      features: F.viewOf(m.features || {}, ev, me, fctx, ownerName),
      /* one of your events: an open request of yours, or any box of yours ticked */
      yours: mine.some(r => !r.done) || F.anyTicked(F.rowOf(m.features || {}, me, ev.key)),
      open: mine.filter(r => !r.done).length,
      total: mine.length,
      teamOpen: all.filter(r => !r.done).length,
      teamTotal: all.length,
      otherOwners: [...new Set(all.filter(r => !r.done && r.userId !== me).map(r => ownerName(r.userId)))],
      worst: SK.rules.worst(mine.filter(r => !r.done).map(r => evalOf(m, r).status)),
      lastScanAt: newest ? newest.at : 0,
      lastScanBy: newest ? newest.by : '',
      scanner: lease && lease.expiresAt > Date.now() ? (lease.deviceId === m.device.id ? 'this PC' : deviceName(lease.deviceId)) : '',
      health: m.health[ev.key] || null
    };
  }).sort((a, b) => a.num - b.num);

  /* teammates' sell prices in one sector: a suggestion, never their payout */
  const teamPricesAt = (eventKey, sectorId) => Object.values(m.teamPrices)
    .filter(t => t.userId !== me && t.eventKey === eventKey && String(t.sectorId) === String(sectorId) && ACTIVE_LISTING.test(t.status || 'active'))
    .map(t => ({ owner: ownerName(t.userId), price: t.price, currency: t.currency, tickets: t.tickets, seenAt: t.seenAt, market: t.market || 'viagogo' }));

  const requests = m.requests.filter(r => r.userId === me).map(r => {
    const ev = m.events[r.eventKey];
    const site = ev && SK.site(ev.site);
    const e = evalOf(m, r);
    const sector = sectorOf(ev, r.sec);
    const listing = r.listing ? m.listings[r.listing] : null;
    const buy = buyOf(m, r, ev, r.sec, listing);
    return Object.assign({}, r, {
      buy,
      profit: listing ? moneyOf(m, listing, buy) : null,
      teamPrices: teamPricesAt(r.eventKey, r.sec),
      code: codeOf(m, r),
      sectorName: sector ? sector.name : String(r.sec),
      priceTag: priceTagOf(m, r),
      line: lineFor(m, r),
      eval: { status: e.status, options: e.options },
      free: e.free,
      scanNote: e.note,
      pendingGone: !!(m.state[r.id] || {}).pendingGone,
      /* its listing is switched off or gone from viagogo: shown, never acted on */
      muffled: muffled(m, r),
      listingTrack: listing ? listing.track : null,
      listingUrl: r.listing ? SK.util.viagogoUrl(r.listing) : '',
      sectorUrl: sector && site && site.sectorUrl ? site.sectorUrl(ev, sector) : null
    });
  });

  const want = msg && msg.scansFor;
  const scanKeys = want === 'priced'
    ? Object.values(m.events).filter(ev => (SK.site(ev.site) || { can: {} }).can.prices).map(ev => ev.key)
    : [].concat(want || []);
  const scans = {};
  for (const k of scanKeys) {
    if (!m.events[k]) continue;
    scans[k] = m.scans[k] || {};
    refreshScansSoon(m, k);
  }

  const catalog = [];
  for (const [siteId, list] of Object.entries(m.catalog)) {
    for (const e of Object.values(list)) {
      if (e.gone || m.events[SK.eventKey(siteId, e.siteId)]) continue;
      catalog.push({ site: siteId, siteLabel: (SK.site(siteId) || {}).label || siteId, siteId: e.siteId, title: e.title, date: e.date, venue: e.venue });
    }
  }

  /* scanWhy: why it can't run listing scans now ('' it can, SK.listScan.PC_WHY);
   * assigned: the events it is picked for (docs/plans/scan-devices.md P22) */
  const pickedFor = SK.listScan.assignedCounts(m.events);
  const devices = m.devices.map(d => ({
    id: d.id, name: d.name || 'unnamed PC', owner: ownerName(d.userId), lastSeen: d.lastSeen,
    online: Date.now() - d.lastSeen < ONLINE_MS, thisPc: d.id === m.device.id, version: d.version || '',
    scan: d.scan || {}, scanWhy: SK.listScan.canScan(d, 'viagogo').why, assigned: pickedFor[d.id] || 0
  }));

  /* this person's viagogo listings, joined with their requests */
  const parts = partsOf(m, me);
  const names = teamNames(m);
  const sales = salesOf(m, me, parts);
  /* the tickets on a listing of yours: yours, and teammates' shared with you */
  const TA = SK.ticketAlerts;
  const ticketById = id => (m.tickets || {})[id] || (m.sharedTickets || {})[id] || null;
  const onListing = id => (m.ticketLinks || []).filter(k => k.listingId === id).map(k => ticketById(k.ticketId)).filter(Boolean);
  /* who else is in the shares of a listing's tickets: its Shared pill */
  const sharedWith = id => {
    const who = [];
    for (const t of onListing(id)) for (const u of TA.usersOf((m.shares || {})[t.shareId])) if (u !== me && !who.includes(u)) who.push(u);
    return who.length ? { with: who.map(ownerName) } : null;
  };
  const listings = Object.values(m.listings).filter(l => l.userId === me).map(l => {
    const r = m.requests.find(x => x.userId === me && x.listing === l.id) || null;
    const ev = m.events[r ? r.eventKey : l.eventKey] || null;
    const sectorId = r ? r.sec : l.sectorId;
    /* a price typed on the listing needs no event and no sector behind it */
    const buy = listingBuyOf(m, l, me);
    return {
      id: l.id, title: l.title, when: l.when, section: l.section, row: l.row, status: l.status, history: l.history, vgEventId: l.vgEventId,
      /* 'app': a StubHub one typed there; else the PC that read it. Its StubHub event (phase 4) */
      seenBy: l.seenBy || '', shEventId: l.shEventId || '',
      sectorId: sectorId || null,
      requestId: r ? r.id : null, num: r ? r.num : null, done: r ? r.done : false,
      code: r ? codeOf(m, r) : ((sectorOf(ev, sectorId) || {}).code || l.section),
      reqStatus: r ? evalOf(m, r).status : null,
      reqOptions: r ? evalOf(m, r).options : null,
      eventKey: ev ? ev.key : null, eventNum: ev ? ev.num : null, eventTitle: ev ? SK.util.eventInfo(ev).name : '',
      /* v4: the listing is its own record and says so itself */
      track: l.track, lastSweepAt: l.lastSweepAt, seenAt: l.seenAt, venue: l.venue,
      currency: l.currency, price: l.price, tickets: l.tickets, payout: l.payout,
      buyPrice: l.buyPrice, buyCurrency: l.buyCurrency,
      state: listingState(l, r, ev),
      statusKind: SK.viagogo.listingStatus(l.status),
      options: r && !r.done ? evalOf(m, r).options : null,
      /* buyers viagogo is checking (or said yes to), marked on it by hand, oldest first */
      reservations: Object.values(m.reservations || {}).filter(x => x.listingId === l.id && x.userId === me).sort((a, b) => a.createdAt - b.createdAt),
      /* its sales, and where each one's money stands (core/stages.js) */
      sales: sales.filter(s => s.listingId === l.id).map(s => ({ id: s.id, tickets: s.tickets, soldOn: s.soldOn, stage: s.stage })),
      /* viagogo (read here) or StubHub (typed in the app); a StubHub one's
       * unsold tickets, for Sold on StubHub on its card */
      market: l.market || 'viagogo',
      shTickets: l.market === 'stubhub'
        ? onListing(l.id)
          .filter(t => !t.saleId && (t.userId === me || TA.inShare((m.shares || {})[t.shareId], me)))
          .map(t => ({ id: t.id, label: ([t.row ? 'row ' + t.row : '', t.seat ? 'seat ' + t.seat : ''].filter(Boolean).join(' ') || 'a ticket') + (t.shareId ? ' · shared' : '') }))
        : [],
      /* it holds tickets shared with teammates: a sale of them alerts everyone */
      shared: sharedWith(l.id),
      /* selling for someone (core/whose.js): the part of what it lists that is
       * someone else's (null: all yours), and who for ("for Ana"); the totals
       * count your own share only */
      part: parts.listings[l.id] || null, forTag: SK.whose.partTag(parts.listings[l.id], names),
      buy, money: moneyOf(m, l, buy)
    };
  });
  /* the minimum profit (docs/plans/min-profit.md): a listing's counts its own
   * sales (C2); its request shows the same one; a request alone has no price */
  for (const l of listings) {
    const r = l.requestId ? m.requests.find(x => x.id === l.requestId) : null;
    l.minProfit = minStateOf(m, { l, r, money: l.money, buy: l.buy, sales: sales.filter(s => s.listingId === l.id), ev: m.events[l.eventKey] || null });
  }
  for (const r of requests) {
    const l = r.listing ? listings.find(x => x.id === r.listing) : null;
    r.minProfit = l ? l.minProfit : minStateOf(m, { r, buy: r.buy, ev: m.events[r.eventKey] || null });
  }
  const teamPrices = Object.values(m.teamPrices).filter(t => t.userId !== me).map(t => ({
    listingId: t.id, userId: t.userId, owner: ownerName(t.userId), eventKey: t.eventKey, sectorId: t.sectorId,
    section: t.section, row: t.row, price: t.price, currency: t.currency, tickets: t.tickets, status: t.status, seenAt: t.seenAt,
    /* viagogo, or StubHub's read on My listings (docs/plans/stubhub.md H8) */
    market: t.market || 'viagogo',
    /* the viagogo event it is on, tracked or not: the listing score's margin */
    vgEventId: t.vgEventId || ''
  }));
  /* every live team listing, yours too, as the drawer works out a scan's
   * "Sectors with listings" (SK.listScan.resolve): where only, no price */
  const scopePrices = Object.values(m.teamPrices).filter(t => /^(active|pending|live)/i.test(t.status || 'active')).map(t => ({
    eventKey: t.eventKey, sectorId: t.sectorId, section: t.section, status: t.status, market: t.market || 'viagogo',
    vgEventId: t.vgEventId || '', shEventId: t.shEventId || ''
  }));
  /* teammates' open requests: whose, where and how many — never their client,
   * buy price or payout. Shown on viagogo's price step for the section being listed. */
  const teamRequests = m.requests.filter(r => r.userId !== me && !r.done).map(r => ({
    id: r.id, userId: r.userId, owner: ownerName(r.userId), eventKey: r.eventKey, sec: r.sec,
    code: codeOf(m, r), qty: r.qty, listing: r.listing || ''
  }));
  /* who can be messaged, and who the prices above belong to */
  const team = [...new Set(m.members.map(x => x.userId).concat(Object.keys(m.profiles)))]
    .map(uid => ({ userId: uid, name: ownerName(uid), me: uid === me }))
    .sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name));
  const today = ratesAt(m, Date.now());

  /* the team's venues, by name, each with how many events are at it */
  const venues = Object.values(m.venues || {})
    .map(v => Object.assign({}, v, { events: Object.values(m.events).filter(ev => ev.venueId === v.id).length }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

  /* Features: "Not scanned lately" (your running Scan reminders whose viagogo
   * or StubHub event has no stored scan in 3 hours: meta.vgLatest, keyed by
   * SK.features.latestKey, every 10 minutes and after each store;
   * docs/plans/stubhub.md I3), and what the team's sweeps cost */
  const vgLatest = m.meta && m.meta.vgLatest;
  const stale = [];
  if (vgLatest && vgLatest.at) {
    for (const ev of Object.values(m.events)) {
      if (!F.running(m.features || {}, ev, 'vgStale', fctx).includes(me)) continue;
      for (const row of F.staleOf(ev, vgLatest.list || {}, Date.now())) {
        const link = E.linksOf(ev).find(l => l.market === row.market && String(l.id) === row.vgEventId);
        stale.push(Object.assign({ eventKey: ev.key, num: ev.num || 0, text: F.staleRowText(ev, row, Date.now()),
          url: E.linkUrl(link || { market: row.market, id: row.vgEventId }) }, row));
      }
    }
    stale.sort((a, b) => a.at - b.at || a.num - b.num);
  }
  const sweepLoad = F.loadOf(m.events, sweepMapOf(m, watched));

  return Object.assign(base, {
    events, venues, requests, scans, catalog, devices, listings, teamPrices, scopePrices, teamRequests, team, stale, sweepLoad,
    /* the double-sale alarm: the popup's and the sidebar's red banner */
    vital: vitalState(m, me),
    compares: await liveCompares(),
    sales,
    lastSales: lastSalesOf(m),
    lastSaleScan: await LastSaleScan.status(m).catch(() => null),
    /* StubHub on this PC: turned on, and its bot-page pause (bg/stubhub.js) */
    stubhub: await StubHub.status().catch(() => null),
    update: updateState(m),
    /* the buy tracker, yours alone: the eBileta checkout drawer fills names from these and adds purchases */
    buyAccounts: Object.values(m.accounts || {}).filter(a => a.userId === me).sort((a, b) => a.email.localeCompare(b.email)),
    purchases: Object.values(m.purchases || {}).filter(p => p.userId === me),
    fx: Object.assign({ day: today.day, rates: today.rates, fetched: (today.day && m.fx[today.day]) || {}, manual: today.manual },
      SK.profit.fxSource(today.day && (m.fxAt || {})[today.day])),
    /* the rates of the last 14 days and the team's own: the drawer's one list
     * shows both platforms in dollars at each scan's day (docs/plans/stubhub.md phase 3) */
    fxDays: Object.fromEntries(Object.entries(m.fx || {}).filter(([d]) => d >= SK.util.dayStamp(Date.now() - 14 * 864e5))),
    fxOverride: SK.settings.normalize(m.team || {}).fxOverride || {},
    snoozeUntil: (m.profiles[me] || {}).snoozeUntil || 0,
    /* price watch (bg/pricewatch.js): your settings, PC, watched events and jobs */
    priceWatch: await PriceWatch.status(m).catch(() => null),
    /* Sync listings from the app (bg/listingsync.js): your setting, its PC, the last run */
    listingSync: (() => { try { return ListingSync.status(m); } catch (e) { return null; } })()
  });
}

/* ------------------------------------------------------------------ */
/* money: buy price, viagogo payout and profit, in lek                 */
/* ------------------------------------------------------------------ */

const ACTIVE_LISTING = /^(active|pending|live)/i;

function ratesAt(m, at) {
  return SK.profit.pickRates(m.fx, SK.settings.normalize(m.team || {}).fxOverride, at);
}

function buyOf(m, r, ev, sectorId, listing) {
  if (!ev) return null;
  const summary = ((m.scanMeta[ev.key] || {})[String(sectorId)] || {}).summary;
  const priceList = ((m.sectorPrices || {})[ev.key] || {})[String(sectorId)] || null;
  return SK.profit.buyPriceOf({ site: ev.site, request: r || {}, listing: listing || {}, event: ev, sector: sectorOf(ev, sectorId), summary, priceList });
}

/* A sector's ticket price, as the app's price list shows it: the one the
 * team typed, else the site's (Posttick's categories, eFinity's sector price,
 * the range an eBileta scan read), else what you last paid there.
 * 'learned': a price-list row the app filled from what a lot cost, not a face value.
 * -> { amount, currency, source: 'list' | 'learned' | 'site' | 'paid', range } or null */
function sectorPriceOf(m, ev, sec, me) {
  const typed = ((m.sectorPrices || {})[ev.key] || {})[String(sec.id)];
  const summary = ((m.scanMeta[ev.key] || {})[String(sec.id)] || {}).summary;
  const read = SK.profit.buyPriceOf({ site: ev.site, event: ev, sector: sec, summary });
  const site = read ? { amount: read.amount, currency: read.currency, source: 'site', range: read.range || null } : null;
  /* a learned row is what a lot cost: the site's own price rides beside it, the face value (SK.score.faceOfPrice) */
  if (typed && typed.amount > 0) {
    return typed.source === 'learned'
      ? { amount: typed.amount, currency: typed.currency, source: 'learned', range: null, site }
      : { amount: typed.amount, currency: typed.currency, source: 'list', range: null };
  }
  if (site) return site;
  const paid = Object.values(m.purchases || {})
    .filter(p => p.userId === me && p.eventKey === ev.key && String(p.sectorId) === String(sec.id) && p.price > 0)
    .sort((a, b) => String(b.boughtOn).localeCompare(String(a.boughtOn)))[0];
  return paid ? { amount: paid.price, currency: paid.currency, source: 'paid', range: null } : null;
}

/* Selling for someone (core/whose.js): which part of each sale and listing
 * of yours is someone else's, by the app's own rule (lib/lots.js), from your
 * rows and what teammates share with you, put together as the app puts them
 * (yours first). -> { sales: { id: part }, listings: { id: part } } */
function partsOf(m, me) {
  const own = o => Object.values(o || {}).filter(x => x.userId === me);
  return SK.whose.partsAll({
    purchases: own(m.purchases).concat(Object.values(m.sharedLots || {})),
    tickets: Object.values(m.tickets || {}).concat(Object.values(m.sharedTickets || {})),
    links: (m.ticketLinks || []).concat(m.sharedLinks || []),
    listings: own(m.listings).concat(Object.values(m.sharedListings || {})),
    sales: own(m.sales).concat(Object.values(m.sharedSales || {})),
    reservations: own(m.reservations).concat(Object.values(m.sharedReservations || {}))
  });
}

/* the team's names by user id, for "for Ana" (someone no longer on the team: a former teammate) */
function teamNames(m) {
  const ids = (m.members || []).length ? m.members.map(x => x.userId) : Object.keys(m.profiles || {});
  return Object.fromEntries(ids.map(u => [u, ((m.profiles || {})[u] || {}).displayName || 'someone']));
}

/* the money passed on, each handover with the items it covers */
function handoversOf(m) {
  const items = {};
  for (const i of m.handoverItems || []) (items[i.handoverId] = items[i.handoverId] || []).push(i);
  return Object.values(m.handovers || {}).map(h => Object.assign({}, h, { items: items[h.id] || [] }));
}

/* This person's sales, each with what one ticket cost and the profit in lek.
 * What a sale paid: once it reached the bank, its share of the deposit (as
 * typed in the app, settled); until then, at today's rate (live). The buy
 * price is found as for a listing: typed on the listing, then the request's,
 * then the sector's price — and last, a price typed on the sale's section in
 * the sales sidebar. With no lot behind it, it is an estimate: today's rate too.
 * Each sale's stage (core/stages.js): sold, awaiting payout once its event
 * is over, paid out once viagogo says Complete, done once a deposit pays it;
 * its event's time found as the app finds it. A sale that is all someone
 * else's (part, core/whose.js) is To pass on once in the bank, until it is
 * handed over; its totals count your own share only (core/sales.js). */
function salesOf(m, me, parts) {
  const now = Date.now();
  parts = parts || partsOf(m, me);
  const names = teamNames(m);
  const cover = SK.whose.coverOf(handoversOf(m));
  const live = ratesAt(m, now);
  const mine = Object.values(m.sales || {}).filter(s => s.userId === me);
  const got = SK.sales.depositShares(m.deposits, m.depositSales, mine);
  const times = SK.stages.eventTimes(Object.values(m.events), [...Object.values(m.listings), ...mine], me, now);
  return mine.map(s => {
    const l = s.listingId ? m.listings[s.listingId] : null;
    const r = s.listingId ? m.requests.find(x => x.userId === me && x.listing === s.listingId) : null;
    const ev = m.events[r ? r.eventKey : (l && l.eventKey) || s.eventKey] || null;
    const sectorId = r ? r.sec : (l && l.sectorId) || s.sectorId;
    let buy = ev && sectorId ? buyOf(m, r, ev, sectorId, l) : l ? SK.profit.buyPriceOf({ listing: l }) : null;
    if (!buy && Number(s.buyPrice) > 0) buy = { amount: s.buyPrice, currency: s.buyCurrency || 'ALL', source: 'typed on the section' };
    const g = got[s.id] || null;
    const eventAt = ev && times[ev.key] !== undefined ? times[ev.key] : SK.stages.eventTime(s.when, now);
    const part = parts.sales[s.id] || null;
    /* all of it someone else's: its stage is theirs (To pass on until handed over) */
    const held = part && !(part.own > 0) ? { forOther: true, handed: part.parts.every(p => SK.whose.isHanded(cover, 's:' + s.id, p.key)) } : null;
    return Object.assign({}, s, {
      eventNum: ev ? ev.num : null, eventTitle: ev ? SK.util.eventInfo(ev).name : '', requestNum: r ? r.num : null,
      /* when its event is (ms, or null): the sales drawer dates the event by it when viagogo's text has no date */
      time: Number.isFinite(eventAt) ? eventAt : null,
      stage: SK.stages.saleStage(s, { eventAt, deposited: !!g, now, held }),
      part, forTag: SK.whose.partTag(part, names),
      buy, money: Object.assign(SK.sales.saleMoney(s, buy, live.rates, g), { rateDay: g ? g.on : live.day })
    });
  });
}

/* The team's last sales from viagogo's "just sold" toast, newest first,
 * with the tracked event (its name and day: SK.lastSales.eventLine) and
 * sector they were matched to. */
function lastSalesOf(m) {
  return Object.values(m.lastSales || {}).map(s => {
    const ev = s.eventKey ? m.events[s.eventKey] : null;
    const sec = ev && s.sectorId ? sectorOf(ev, s.sectorId) : null;
    const info = ev ? SK.util.eventInfo(ev) : null;
    return Object.assign({}, s, {
      eventNum: ev ? ev.num : null, eventTitle: info ? info.name : '', eventDate: info ? info.date || '' : '', code: sec ? sec.code : ''
    });
  }).sort((a, b) => b.firstSeen - a.firstSeen).slice(0, 500);
}

/* Auto-refreshing sell pages: one viagogo reload at a time across every tab,
 * never two closer than MIN_GAP_MS, and none at all for hours after viagogo
 * showed its bot page. -> { wait } ms to wait first (0 = go), or { blockedUntil } */
async function lastSaleSlot() {
  const L = SK.lastSales;
  const now = Date.now();
  const { vgBlockedUntil } = await chrome.storage.local.get('vgBlockedUntil');
  if (vgBlockedUntil && vgBlockedUntil > now) return { wait: vgBlockedUntil - now, blockedUntil: vgBlockedUntil };
  const { lastSaleReloadAt } = await chrome.storage.session.get('lastSaleReloadAt');
  const gap = now - (lastSaleReloadAt || 0);
  if (gap < L.MIN_GAP_MS) return { wait: L.MIN_GAP_MS - gap + Math.round(Math.random() * 20000) };
  await chrome.storage.session.set({ lastSaleReloadAt: now });
  return { wait: 0 };
}

/* viagogo's bot check answered instead of the data. Everything that talks to
 * viagogo on this PC stops for BLOCK_PAUSE_MS, and the stop is kept in a short
 * history (vgBlockLog, newest first) so the popup can say when it happened,
 * what was being asked, and when it ends.
 * info: { by: 'scan' | 'hand' | 'page' | 'reload', vgEventId, title, why } */
async function noteVgBlocked(info) {
  const now = Date.now();
  const { vgBlockedUntil, vgBlockLog } = await chrome.storage.local.get(['vgBlockedUntil', 'vgBlockLog']);
  if (vgBlockedUntil > now) return { blockedUntil: vgBlockedUntil };   // already stopped: the first one counts
  const until = now + SK.lastSales.BLOCK_PAUSE_MS;
  const i = info || {};
  const entry = {
    at: now, until, by: String(i.by || ''), vgEventId: String(i.vgEventId || ''),
    title: String(i.title || '').slice(0, 200), why: String(i.why || '').slice(0, 200)
  };
  await chrome.storage.local.set({ vgBlockedUntil: until, vgBlockLog: [entry].concat(vgBlockLog || []).slice(0, 20) });
  await Notify.local('viagogo blocked this browser',
    `viagogo showed its bot check at ${SK.util.fmtClock(now)}${entry.title ? ` (asking about ${entry.title})` : ''}. The last-sales scan and tab refreshing stop on this PC until ${SK.util.fmtClock(until)}. Leave viagogo alone for a while; the popup's viagogo last sales section has the details.`,
    'vg-blocked', 30 * 60000);
  return { blockedUntil: until };
}

/* start again before the stop runs out (you passed viagogo's check in a tab) */
async function vgUnblock() {
  const { vgBlockedUntil, vgBlockLog } = await chrome.storage.local.get(['vgBlockedUntil', 'vgBlockLog']);
  const log = (vgBlockLog || []).slice();
  if (vgBlockedUntil > Date.now() && log[0] && !log[0].endedAt) log[0] = Object.assign({}, log[0], { endedAt: Date.now(), ended: 'hand' });
  await chrome.storage.local.set({ vgBlockLog: log });
  await chrome.storage.local.remove('vgBlockedUntil');
  return true;
}

/* one listing's profit against a buy price, at today's rate: nothing of it
 * is settled yet (live) */
/* What a listing of yours cost: typed on it, else its request's or its
 * sector's price (the listings card's rule; price watch's profit, PW12) */
function listingBuyOf(m, l, me) {
  const r = m.requests.find(x => x.userId === me && x.listing === l.id) || null;
  const ev = m.events[r ? r.eventKey : l.eventKey] || null;
  const sectorId = r ? r.sec : l.sectorId;
  return Number(l.buyPrice) > 0 ? SK.profit.buyPriceOf({ listing: l }) : (ev && sectorId ? buyOf(m, r, ev, sectorId, l) : null);
}
const listingMoneyOf = (m, l) => moneyOf(m, l, listingBuyOf(m, l, m.meId));

/* One request's or listing's minimum profit (SK.profit.minState): what was
 * typed on each (yours alone, m.minProfits), the cost the deal already uses,
 * and for a listing its price, the tickets left, its sales so far and its
 * share; locked once all of it sold or the event is over.
 * x = { l, r, buy, money, sales, ev } */
function minStateOf(m, x) {
  const P = SK.profit;
  const mins = m.minProfits || {};
  const { l, r, buy, money } = x;
  const at = ratesAt(m, Date.now());
  const has = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
  let costL = money && Number.isFinite(money.costL) ? money.costL : null;
  if (costL === null && buy && Number(buy.amount) > 0) {
    const rate = P.rateOf(at.rates, buy.currency || P.BASE);
    if (rate) costL = Number(buy.amount) * rate;
  }
  const sold = (x.sales || []).filter(s => Number(s.tickets) > 0 && s.money && Number.isFinite(s.money.payoutL))
    .map(s => ({ tickets: Number(s.tickets), payoutL: s.money.payoutL }));
  return P.minState({
    listing: l ? has(mins.listing, String(l.id)) : null,
    request: r ? has(mins.request, String(r.id)) : null,
    costL,
    price: l ? l.price : null, currency: l ? l.currency : '', market: l ? l.market : 'viagogo',
    left: l ? l.tickets : (r ? r.qty : 0), sold,
    ratio: money && money.ratio, sellRate: l ? P.rateOf(at.rates, l.currency) : null,
    status: l ? l.status : '',
    over: SK.stages.eventOver(x.ev, l ? l.when : '', Date.now())
  });
}

function moneyOf(m, listing, buy) {
  const at = ratesAt(m, Date.now());
  return Object.assign(SK.profit.profitOf(listing, buy, at.rates), {
    rateDay: at.day, manualRates: at.manual,
    listing: {
      id: listing.id, price: listing.price, payout: listing.payout, tickets: listing.tickets, currency: listing.currency,
      status: listing.status, performance: listing.performance, seenAt: listing.seenAt
    }
  });
}

/* ================================================================== */
/* messages                                                            */
/* ================================================================== */

/* scans started by a UI action run in the background; the screens update when they finish */
function scanSoon(key, scope) { scanEvent(key, scope, { reuse: true }).catch(() => {}); }

/* Features, after this PC stored a viagogo or StubHub scan (market): "Not
 * scanned lately" knows at once, and the Estimated sales / Cheapest moved
 * pushes go out, against the stored scan its delta was taken from (in the
 * list save_vg_scan gave back; docs/plans/stubhub.md phase 5) */
async function afterVgStore(m, ev, scan, row, list, market) {
  const mk = market === 'stubhub' ? 'stubhub' : 'viagogo';
  const at = Date.parse(row.scanned_at) || Date.now();
  const latest = Object.assign({}, ((m.meta && m.meta.vgLatest) || {}).list);
  const key = SK.features.latestKey(mk, row.vg_event_id);
  const had = latest[key];
  if (!had || had.at < at) latest[key] = { at, by: row.saved_by, userId: m.meId };
  await setMeta({ vgLatest: Object.assign({}, m.meta && m.meta.vgLatest, { list: latest }) });
  if (!ev) return;
  const d = scan && scan.summary && scan.summary.delta;
  const from = d && d.fromId ? (list || []).find(x => String(x.dbId) === String(d.fromId)) : null;
  await Alerts.market(ev.key,
    Object.assign({}, scan, { market: mk, eventId: row.vg_event_id, signedIn: row.signed_in, currency: row.currency, userId: m.meId }),
    from ? { market: mk, signedIn: from.signedIn, userId: from.userId, currency: from.currency } : null);
}

/* D23: does a scan by hand restart its event's scheduled-scan timer? A scan
 * of Everything does; a scoped one when it covered the whole of the scope
 * the event's scheduled scans read now (its layout from this PC's copy, or
 * the team's) */
async function coversEventScope(m, ev, scan, market) {
  if (!SK.market.isScoped(scan)) return true;
  if (!ev) return false;
  const layout = await Layouts.forEvent(market, scan.eventId).catch(() => null);
  const own = SK.listScan.resolve({ ev, venue: ev.venue, teamPrices: Object.values(m.teamPrices || {}), market, layout });
  if (own.why) return false;
  return SK.listScan.covers(scan.scope, SK.listScan.scopeRecord(own));
}

/* Any stored scan can go (docs/plans/listing-scans.md D36, T14): the scan
 * whose changes were measured against it has them measured again, against
 * the scan before it, in the same step. If the list changed meanwhile, read
 * it again and try once more. msg: { id, vgEventId, market }
 * -> { answer, list } (Remote.deleteVgScan) */
async function deleteStoredScan(msg) {
  const market = msg.market === 'stubhub' ? 'stubhub' : 'viagogo';
  if (!msg.vgEventId) return Remote.deleteVgScan(msg.id, null, market, null, null);
  let list = await Remote.listVgScans(msg.vgEventId, market);
  for (let tries = 0; ; tries++) {
    const { next, before } = SK.market.afterDelete(list, msg.id);
    let delta = null;
    if (next && before) {
      const full = await Remote.vgScanRows([next.dbId, before.dbId]);
      const byId = id => full.find(x => String(x.dbId) === String(id)) || null;
      delta = SK.market.redelta(byId(next.dbId), byId(before.dbId));
    }
    const res = await Remote.deleteVgScan(msg.id, msg.vgEventId, market, next ? next.dbId : null, delta);
    const a = res && res.answer;
    if (tries >= 1 || !a || a.deleted || !['changed', 'not_newest'].includes(a.reason)) return res;
    list = res.list || await Remote.listVgScans(msg.vgEventId, market);
  }
}

async function me() {
  const m = await model();
  if (!m.meId) throw new Error('Sign in first — open the extension popup.');
  return m;
}

async function ownRequest(id) {
  const m = await me();
  const r = m.requests.find(x => x.id === id);
  if (!r) throw new Error('request not found');
  if (r.userId !== m.meId) throw new Error('That request belongs to someone else.');
  return r;
}

/* ---------------- What's new (docs/plans/whats-new-and-notes.md §4, §5) */

/* Send this version's changelog to the team's database once: the first PC on
 * a new version adds it, every later one adds nothing (changelog_add). A
 * failed send is not marked, so the next tick tries again. */
async function publishChangelog() {
  const installed = SK.update.installed();
  const { changelogSent } = await chrome.storage.local.get('changelogSent');
  if (changelogSent === installed) return { sent: false };
  await Supa.rpc('changelog_add', { p_product: 'extension', p_entries: SK.changelog.entries });
  await chrome.storage.local.set({ changelogSent: installed });
  return { sent: true };
}

/* the whole list: the team's (both products) and this copy's own, with the
 * shared notes fixed in each version and their writer's name */
function whatsNewList(m) {
  const notes = Object.values(m.notes || {}).map(n => ({
    kind: n.kind, text: n.text, status: n.status, fixedIn: n.fixedIn, by: ((m.profiles || {})[n.userId] || {}).displayName || ''
  }));
  return SK.whatsnew.listOf({ rows: Object.values(m.changelog || {}), bundled: [SK.changelog], notes });
}

async function setSeenVersion(version) {
  const { ui } = await chrome.storage.local.get('ui');
  await chrome.storage.local.set({ ui: Object.assign({}, ui, { seenVersion: version }) });
}

/* a first install shows no "Updated to …": what it runs counts as seen */
async function onFirstInstall(details) {
  if (!details || details.reason !== 'install') return;
  await setSeenVersion(SK.update.installed());
}

const HANDLERS = {
  state: msg => buildState(msg),
  whatsNew: async () => {
    const [m, { ui }] = await Promise.all([model(), chrome.storage.local.get('ui')]);
    return { list: whatsNewList(m), installed: SK.update.installed(), seen: (ui && ui.seenVersion) || null };
  },
  seenWhatsNew: () => setSeenVersion(SK.update.installed()),

  /* the popup's Updates section: require the version this PC runs on every PC,
   * or take it back. Only from a copy installed from the Chrome Web Store: then
   * the Store has that version, so no PC is stopped by one it can't get. */
  async shareUpdate(msg) {
    const m = await me();
    if (!fromStore()) throw new Error('Only a PC that runs Seat Tracker from the Chrome Web Store can require a version (so the Store is known to have it). This copy was loaded unpacked.');
    const now = (m.team || {}).update;
    if (SK.update.pending(now, SK.update.installed())) throw new Error(`${now.version} is already required and this PC runs ${SK.update.installed()}: press Update now first.`);
    const update = SK.update.clean({ version: SK.update.installed(), url: SK.update.storeUrl(chrome.runtime.id), note: msg && msg.note },
      (m.profiles[m.meId] || {}).displayName || (m.me && m.me.email) || '');
    await Remote.saveTeam(Object.assign({}, m.team || {}, { update }));
    return update;
  },
  async clearUpdate() {
    const m = await me();
    const team = Object.assign({}, m.team || {});
    delete team.update;
    await Remote.saveTeam(team);
    return true;
  },
  /* Update now: fetch a newer version from the Store and restart into it */
  async updateNow() {
    if (updateReady) { setTimeout(() => chrome.runtime.reload(), 200); return { status: 'restarting', version: updateReady }; }
    const r = await checkStore(true);
    if (r.status === 'update_available') restartWhenReady = true;
    return r;
  },

  async signIn(msg) {
    const user = await Supa.signIn(msg.email, msg.password);
    const name = String(msg.deviceName || '').trim();
    await ensureDevice();
    await withLocal(s => patch({
      device: Object.assign({}, s.device, name ? { name } : {}),
      mirror: null, scanCache: {}, lastAlertId: -1
    }), ['device', 'mirror', 'scanCache', 'lastAlertId']);
    try {
      await Remote.pull({ full: true });
    } catch (e) {
      if (e.notMember) { await Supa.signOut(); }
      /* signed in, but this Seat Tracker is too old: the popup shows Update required */
      if (e.updateRequired) {
        await noteUpdateRequired(e);
        await syncAlarms();
        await updateBadge();
        return { email: user.email, updateRequired: true };
      }
      throw e;
    }
    await Remote.ensureProfile(user);
    try { await Remote.heartbeat(await ensureDevice(), user.id); await Remote.fetchDevices(); } catch (e) { /* next tick */ }
    await syncAlarms();
    await updateBadge();
    tick().catch(() => {});
    return { email: user.email };
  },

  async signOut() {
    await Supa.signOut();
    await withLocal(() => patch({ mirror: null, scanCache: {}, lastAlertId: -1 }), ['mirror', 'scanCache', 'lastAlertId']);
    await syncAlarms();
    await updateBadge();
    return true;
  },

  async setDeviceName(msg) {
    const m = await me();
    await withLocal(s => patch({ device: Object.assign({}, s.device, { name: String(msg.name || '').trim() }) }), ['device']);
    try { await Remote.heartbeat(await ensureDevice(), m.meId); await Remote.fetchDevices(); } catch (e) { /* next tick */ }
    return true;
  },

  /* Take PCs off the team's list. Never this PC, never one online now: a
   * PC still in use would only come back at its next heartbeat anyway. */
  async deleteDevices(msg) {
    const m = await model();
    const me = (await ensureDevice()).id;
    const now = Date.now();
    const ids = (msg.ids || []).map(String).filter(id => {
      const d = (m.devices || []).find(x => x.id === id);
      return d && id !== me && now - d.lastSeen >= ONLINE_MS;
    });
    if (!ids.length) throw new Error('Nothing to remove: this PC and PCs online now stay on the list.');
    const n = await Remote.deleteDevices(ids);
    return { removed: n };
  },

  async setDisplayName(msg) {
    const m = await me();
    await Remote.saveProfile(m.meId, { displayName: String(msg.name || '').trim() });
    return true;
  },

  syncNow: () => tick().then(async () => {
    const m = await model();
    return { ok: !(m.meta && m.meta.sync), sync: (m.meta && m.meta.sync) || null };
  }),

  /* which event is this page, and is it tracked? Never adds anything. */
  async lookupPage(msg) {
    const hit = SK.eventForUrl(msg.url);
    const m = await model();
    if (m.meId) {
      if (hit && m.events[hit.key]) return { key: hit.key, candidate: hit.key };
      /* The page may name no event at all: with one event on sale eBileta puts
       * its sectors on the event list page. An event tracked by its number is
       * still that event, and its seating map says so. */
      const bySM = eventByIdSM(m, msg.site, msg.idSM);
      if (bySM) return { key: bySM, candidate: bySM };
    }
    if (!hit) return null;
    if (!m.meId) return { key: null, candidate: hit.key, signedOut: true };
    return { key: null, candidate: hit.key };
  },

  /* only after the user pressed "Track this event" */
  async registerPage(msg) {
    const m0 = await me();
    /* never add a second record for an event already tracked under its number */
    const known = eventByIdSM(m0, msg.site, msg.idSM);
    if (known) return { key: known };
    const hit = SK.eventForUrl(msg.url);
    if (!hit) return null;
    const hint = { title: msg.title, titleWins: !!msg.titleWins };
    if (msg.sections && SK.ebileta.isEbileta(hit.site)) hint.sectors = msg.sections.map(x => SK.ebileta.toSector(x));
    const ev = await registerFromUrl(msg.url, hint);
    if (!ev.sectors || !ev.sectors.length) ensureEvent(ev.key).catch(() => {});
    return { key: ev.key };
  },

  /* a teammate pressed send: their message, to whoever they picked */
  async notifyTeam(msg) {
    const m = await me();
    return Alerts.teamMessage(m.meId, {
      text: msg.text, to: Array.isArray(msg.to) ? msg.to : null,
      eventKey: msg.eventKey || null, section: msg.section || '', click: msg.click || ''
    });
  },

  async trackUrl(msg) {
    await me();
    const ev = await registerFromUrl(String(msg.url || '').trim());
    await ensureEvent(ev.key);
    return { key: ev.key };
  },

  async trackCatalog(msg) {
    const m = await me();
    const c = (m.catalog[msg.site] || {})[msg.siteId] || {};
    const ev = await registerEvent(msg.site, msg.siteId, { title: c.title, date: c.date, venue: c.venue });
    await ensureEvent(ev.key);
    return { key: ev.key };
  },

  ensureEvent: msg => me().then(() => ensureEvent(msg.key, { force: !!msg.force })).then(ev => ({ key: ev.key })),
  archiveEvent: msg => me().then(m => setArchived(m.meId, msg.key, msg.archived)),
  forgetEvent: msg => me().then(() => forgetEvent(msg.key)),
  /* hand-made events and venues (bg/events.js, core/events.js) */
  /* { confirm, text } back: viagogo links would move things (plan 2.7); the
   * same message again with confirmed: true links and saves */
  createEvent: msg => me().then(m => createEvent(msg.fields, m.meId, { confirmed: !!msg.confirmed, purchases: msg.purchases })),
  updateEventInfo: msg => me().then(m => updateEventInfo(msg.key, msg.fields, m.meId, { confirmed: !!msg.confirmed, purchases: msg.purchases })),
  saveVenue: msg => me().then(m => saveVenue(msg.fields, m.meId)),
  /* Shorten names (docs/plans/sector-short-names.md): the preview unless
   * dry: false, which needs the preview's sig */
  venueShorten: msg => me().then(() => shortenVenue(msg.venueId, msg.dry !== false, msg.sig)),
  /* a ticket site on a hand-made event (phase 3): the question, then Merge,
   * Back or Keep apart (bg/events.js) */
  mergePreview: msg => me().then(() => mergePreview(msg.from, { url: msg.url, into: msg.into })),
  mergeEvents: msg => me().then(() => mergeEvents(msg.from, msg.into)),
  mergeBack: msg => me().then(() => mergeBack(msg.into, !!msg.created)),
  keepApart: msg => me().then(() => keepApart(msg.into, msg.from)),
  deleteVenue: msg => me().then(() => deleteVenue(msg.id)),
  learnViagogo: msg => me().then(() => learnViagogo(msg)),

  /* Features per event (core/features.js): your ticks and numbers on one event */
  saveFeatures: msg => me().then(async m => {
    const r = await saveFeatures(msg, m.meId);
    await syncAlarms();
    /* a Scan reminder just ticked: "Not scanned lately" (and its push) know now */
    if (msg.features && msg.features.vgStale) Alerts.staleViagogo().catch(() => {});
    return r;
  }),
  /* Watch seats' "Sweep: Default": the event's own Sector sweep back to the team default */
  async sweepDefault(msg) {
    await me();
    await setEventSweepMin(msg.key, null);
    await syncAlarms();
    return null;
  },
  /* Last sale's "Put it back": each of the event's viagogo events the team
   * left out of the last-sales scan goes back on it */
  async lastSalePutBack(msg) {
    const m = await me();
    const ev = m.events[msg.key];
    if (!ev) throw new Error('That event is gone.');
    const out = new Set(SK.features.leftOutOf(m.team));
    for (const id of SK.features.vgIds(ev)) if (out.has(id)) await LastSaleScan.setEvent(id, { on: true });
    await syncAlarms();
    return true;
  },

  async setEventSweep(msg) {
    await me();
    const v = msg.minutes === null || msg.minutes === undefined || msg.minutes === '' ? null : SK.util.clampInt(msg.minutes, 0, 0, 1440);
    await setEventSweepMin(msg.key, v);
    await syncAlarms();
    return v;
  },

  async setEventAuto(msg) {
    await me();
    const v = msg.minutes === null || msg.minutes === undefined || msg.minutes === '' ? null : SK.util.clampInt(msg.minutes, 0, 0, 1440);
    await setEventAutoMin(msg.key, v);
    await syncAlarms();
    return v;
  },

  async addRequest(msg) {
    const m = await me();
    const req = await addRequest(msg.req, m.meId);
    scanSoon(req.eventKey, [req.sec]);
    return req;
  },

  async updateRequest(msg) {
    await ownRequest(msg.id);
    const r = await updateRequest(msg.id, msg.changes || {});
    if (!r.done) scanSoon(r.eventKey, [r.sec]);
    return r;
  },

  async deleteRequest(msg) {
    await ownRequest(msg.id);
    await deleteRequest(msg.id);
    return true;
  },

  /* only your own: one that is not stops the whole delete before anything goes */
  async deleteRequests(msg) {
    const ids = [...new Set((msg.ids || []).map(String))];
    for (const id of ids) await ownRequest(id);
    return deleteRequests(ids);
  },

  async bumpSector(msg) {
    const m = await me();
    const r = await bumpSector(msg.eventKey, msg.sec, msg.delta, m.meId);
    if (r && !r.done) scanSoon(msg.eventKey, [String(msg.sec)]);
    return true;
  },

  /* a scan someone pressed always reads the site and counts as the event's auto-check */
  async scan(msg) {
    const m = await me();
    if (msg.eventKey) {
      const res = await scanEvent(msg.eventKey, msg.scope || 'tracked', { reuse: false });
      if (res.scanned) await restartAutoTimer(msg.eventKey);
      return res;
    }
    const res = await scanTrackedAll({ reuse: false }, m.meId);
    for (const key of res.keys) await restartAutoTimer(key);
    return res;
  },

  pageScan: msg => me().then(() => savePageScan(msg.site, String(msg.sectorId), msg.seats, { idSM: msg.idSM, price: msg.price, name: msg.name, tipoM: msg.tipoM })),
  saveListings: msg => me().then(m => saveListings(msg.items, m.meId)),
  setListingTrack: msg => me().then(m => setListingTrack(msg.id, msg.track, m.meId)),
  reserveListing: msg => me().then(m => reserveListing(msg.id, msg.tickets, msg.seats, m.meId)),
  confirmReservation: msg => me().then(m => confirmReservation(msg.id, m.meId)),
  cancelReservation: msg => me().then(m => cancelReservation(msg.id, m.meId)),
  /* the double-sale alarm's Done, and a StubHub sale (bg/events.js) */
  takenOff: msg => me().then(m => takenOff(msg.listingId, msg.ticketIds, m.meId)),
  soldOnStubhub: msg => me().then(m => soldOnStubhub(msg.id, msg.order, msg.ticketIds, m.meId)),
  savePurchases: msg => me().then(m => savePurchases(msg.items, m.meId)),
  saveBuyAccount: msg => me().then(m => saveBuyAccount(msg.account, m.meId)),
  setListingBuy: msg => me().then(m => setListingBuy(msg.id, msg.price, msg.currency, m.meId)),
  /* your minimum profit on a request or listing (docs/plans/min-profit.md); null clears it */
  setMinProfit: msg => me().then(m => setMinProfit(msg.kind, msg.id, msg.lek, m.meId)),
  resetListings: () => me().then(m => resetListings(m.meId)),
  sweepNow: msg => me().then(() => sweepSectors(msg.eventKey, { force: true })),
  previewScan: msg => me().then(() => previewScan(msg.url)),
  faceFor: msg => me().then(() => faceFor(msg)),
  setSectorPrice: msg => me().then(() => setSectorPrice(msg)),
  keepViagogoSector: msg => me().then(() => keepViagogoSector(msg)),
  savePricesForTeam: msg => me().then(m => savePricesForTeam(msg, m.meId)),
  saveViagogoFaces: msg => me().then(m => saveViagogoFaces(msg, m.meId)),
  setStagePin: msg => me().then(() => setStagePin(msg)),
  cartHold: msg => noteCartHold(msg),
  sweepListings: msg => me().then(m => sweepListings(msg, m.meId)),
  putCompare: msg => putCompare(msg.compare),
  /* the team's stored scans of a viagogo event (bg/scandays.js, docs/plans/team-scans.md),
   * or a StubHub one (market 'stubhub', docs/plans/stubhub.md phase 2):
   * may this PC scan and store it by itself now (once an hour for the team),
   * and holding or letting go of the event after the scan */
  vgScanGate: msg => model().then(m => ScanDays.gate(m, msg.vgEventId, null, msg.market)),
  vgScanHold: msg => me().then(m => ScanDays.hold(m, msg.vgEventId, msg.until || null, null, msg.market)),
  /* { scan (with summary, currency, market, and since 7.17.0 its scope), auto }
   * -> { answer, list }. Since 7.17.0 a store never replaces another
   * (replaceId is not sent), its rows go compact with their labels, and a
   * scan by hand says whether it restarts the event's timer (D23). */
  saveVgScan: msg => model().then(async m => {
    if (!m.meId) return { answer: { stored: false, reason: 'signed-out' }, list: null };
    const market = SK.market.marketOf(msg.scan);
    /* the event that links this viagogo (StubHub) event first (exact); else
     * the drawer's pick. save_vg_scan does the same on the database's side. */
    const ev = SK.viagogo.eventOfVg(m.events, msg.scan && msg.scan.eventId, market) || (msg.eventKey ? m.events[msg.eventKey] : null);
    const resets = !!msg.auto || await coversEventScope(m, ev, msg.scan || {}, market).catch(() => false);
    /* viagogo's discount on this event (r = shown ÷ real of this PC's own
     * listings in the scan), kept with the summary for the lot review
     * (docs/plans/lot-review.md T3). One number, no listing of anyone's. */
    const r = SK.market.shownRatio(msg.scan, m.listings);
    const scan = r && msg.scan && msg.scan.summary ? Object.assign({}, msg.scan, { summary: Object.assign({}, msg.scan.summary, { r }) }) : msg.scan;
    const row = SK.market.scanToRow(Object.assign({}, scan, { resets }), { eventKey: ev ? ev.key : null, by: m.device.name || m.device.id });
    return Remote.saveVgScan(row, null, !!msg.auto).then(async res => {
      if (res && res.answer && res.answer.stored) {
        /* the schedule knows at once (bg/listscan.js): the timer, the page enrolled (D23, D35) */
        await ListScan.stored(market, row.vg_event_id, Date.parse(row.scanned_at) || Date.now(),
          { resets: row.resets, enrolled: !!res.answer.enrolled }).catch(() => {});
        /* Features: Not scanned lately and the market pushes, both platforms (phase 5) */
        await afterVgStore(m, ev, msg.scan, row, res.list, market).catch(() => {});
        /* the names it saw join the event's list (bg/names.js, docs/plans/stubhub.md D2, D3) */
        await Names.afterStore(m, ev, msg.scan && msg.scan.summary, msg.mapNames, market).catch(e => console.warn('[seat-tracker] section names:', e.message));
      }
      return res;
    });
  }),
  /* StubHub on this PC (bg/stubhub.js): the drawer saw StubHub's bot page,
   * and the popup's Turn on (the permission is asked by the popup) / off */
  shBlocked: () => StubHub.blocked(),
  shUnblock: () => StubHub.unblock(),
  shStatus: () => StubHub.status(),
  shSync: () => StubHub.sync(),
  shTurnOff: () => StubHub.turnOff(),
  /* section names (bg/names.js): map one on an event { eventKey, market,
   * label, codes, how, only }, delete one { id }, and an event's names as its
   * venue's sections { eventKey, sections } */
  mapName: msg => me().then(m => Names.map(m, msg)),
  dropName: msg => me().then(m => Names.drop(m, msg.id)),
  useAsVenueSections: msg => me().then(m => Names.useAsVenueSections(m, msg.eventKey, msg.sections, m.meId)),
  /* null when signed out: "Supabase has none" would make the drawer drop its copies */
  vgScans: msg => me().then(m => (m.meId ? Remote.listVgScans(msg.vgEventId, msg.market) : null)),
  /* the rows of the saved scans picked to compare (the list comes without them) */
  vgScanRows: msg => me().then(m => (m.meId ? Remote.vgScanRows(msg.ids) : null)),
  /* any stored scan (D36): { id, vgEventId, market } -> { answer, list } */
  deleteVgScan: msg => me().then(() => deleteStoredScan(msg)),
  /* scheduled listing scans (bg/listscan.js, docs/plans/listing-scans.md):
   * the drawer in a scheduled tab asks its job and says when it is done;
   * the popup and the drawer ask how it stands (eventKey: one event's) */
  listScanJob: (msg, sender) => ListScan.job(msg, sender),
  listScanDone: (msg, sender) => ListScan.done(msg, sender),
  listScanStatus: msg => model().then(m => ListScan.status(m, msg.eventKey || null)),
  /* price watch (docs/plans/price-watch.md): the switch per event (the 9th
   * Features box) and its interval; Update price; where it stands */
  setPriceWatch: msg => me().then(async m => { const r = await PriceWatch.setWatch(m, msg.eventKey, !!msg.on, msg.every); await syncAlarms(); return r; }),
  requestPriceUpdate: msg => me().then(() => PriceWatch.press(msg.comparisonId, 'desktop')),
  pricePcStatus: msg => model().then(m => PriceWatch.status(m)),
  /* an event's scheduled scans: { key, change: { scope, codes, every } } */
  async setEventListScan(msg) {
    await me();
    const v = await setEventListScan(msg.key, msg.change || {});
    await syncAlarms();
    return v;
  },
  /* the PC that runs an event's scheduled scans: { key, deviceId } ('' none) */
  async setEventScanDevice(msg) {
    await me();
    return setEventScanDevice(msg.key, msg.deviceId || '');
  },
  /* the marketplaces' layouts (bg/layouts.js): a page read its layout
   * { market, eventId, layout, eventKey }; the layout an event uses
   * { market, eventId }; a venue's, for the venue form's Fill { venueId } */
  putLayout: msg => model().then(m => Layouts.put(m, msg)),
  layoutFor: msg => me().then(() => Layouts.forEvent(msg.market, msg.eventId)),
  venueLayouts: msg => me().then(() => Layouts.forVenue(msg.venueId)),
  saveSales: msg => me().then(m => saveSales(msg.items, m.meId)),
  setSalesBuy: msg => me().then(m => setSalesBuy(msg.ids, msg.price, msg.currency, m.meId)),
  /* a "just sold" toast read on a sell page: saved, and it counts as that event's turn of the scan */
  saveLastSale: msg => me().then(async m => {
    const r = await saveLastSale(msg.item, m.meId);
    const id = msg.item && msg.item.vgEventId;
    if (id) await LastSaleScan.seen(id, r && r.isNew ? 'sale' : (r && r.skipped) || 'same', 'page').catch(() => {});
    return r;
  }),
  /* ask viagogo for one event's last sale now, outside the schedule */
  lastSaleCheckNow: msg => me().then(() => LastSaleScan.checkNow(msg.vgEventId, msg)),
  /* the sell sessions viagogo keeps in the browser, handed over by any sell page */
  vgSellSessions: msg => LastSaleScan.learn(msg.sessions),
  /* the team's list of events for that scan: add, leave out, own interval */
  setLastSaleEvent: msg => me().then(async () => { const r = await LastSaleScan.setEvent(msg.vgEventId, msg.change || {}); await syncAlarms(); return r; }),
  lastSaleScanResume: () => LastSaleScan.resume(),
  lastSaleSlot: () => lastSaleSlot(),
  vgBlocked: msg => noteVgBlocked(Object.assign({ by: 'reload' }, msg.info || {})),
  vgUnblock: () => vgUnblock(),
  dropCompare: msg => dropCompare(msg.eventId),
  checkEvents: () => me().then(() => checkNewEvents()),

  saveSettings: msg => me().then(m => saveSettingsFor(m.meId, msg.changes || {})),
  snooze: msg => me().then(m => setSnooze(m.meId, SK.util.clampInt(msg.minutes, 60, 0, 7 * 24 * 60))),
  testPhone: () => me().then(() => Notify.testPhone()),
  testDesktop: () => Notify.testDesktop(),

  async runCommand(msg) {
    const m = await me();
    const answer = await Commands.run(msg.text || '', m.meId);
    if (msg.push) await Notify.reply(answer, m.meId);
    return answer;
  },

  export: () => me().then(m => Backup.exportAll(m.meId)),
  import: msg => me().then(m => Backup.importData(msg.data, m.meId)),
  importLegacy: () => me().then(m => Backup.importLegacy(m.meId)),

  openPage: msg => chrome.tabs.create({ url: chrome.runtime.getURL(msg.path || 'popup/popup.html?page=1') }).then(() => true)
};

/* stopped by a required update: only what the Update required screen needs still answers */
const WHILE_OUTDATED = new Set(['state', 'syncNow', 'updateNow', 'openPage', 'signIn', 'signOut', 'testDesktop']);

/* one message from the popup or a page, answered by its handler */
async function answer(msg, sender) {
  if (!WHILE_OUTDATED.has(msg.type) && await blockedByUpdate()) {
    throw new Error('Seat Tracker needs an update first: the team requires a newer version, and this PC does nothing until it has it. Open the Seat Tracker popup.');
  }
  return HANDLERS[msg.type](msg, sender);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const h = HANDLERS[msg && msg.type];
  if (!h) { sendResponse({ ok: false, error: 'unknown message ' + (msg && msg.type) }); return false; }
  Promise.resolve()
    .then(() => answer(msg, sender))
    .then(data => sendResponse({ ok: true, data }), err => sendResponse({ ok: false, error: String((err && err.message) || err) }));
  return true;
});
