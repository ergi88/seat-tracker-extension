/* ------------------------------------------------------------------
 * Seat Tracker - Sync listings, pressed in the app (2026-12-22)
 *
 * A listing added or changed on the phone reaches Seat Tracker only when a
 * PC reads My listings on viagogo. The app's Sync listings button asks one
 * PC of yours to do that now:
 *   your Listings sync PC (profiles.settings.listingSync.device), else your
 *   Price watch PC (priceWatch.device): a PC of yours that stays on and is
 *   signed in to viagogo.
 * A press is a job in the database (listing_syncs), made only through
 * request_listing_sync. That refuses a press when there is no PC, the PC
 * has not been seen for 2 minutes (it fails at once, it does not wait), a
 * job is already queued or running, or the last run ended less than
 * 2 minutes ago. The PC takes the job on its 30 s sync tick and reads every
 * listing of yours on My listings in a background tab (viagogo's own
 * getListings, every status). It saves them as one complete read, as the
 * sidebar's "read all your listings" does. It tells you when it starts and
 * how it ended: an ntfy push each time, through mute and quiet hours, and
 * the end also as an Inbox row, never a pop-up on the PC.
 *   status  queued -> running -> done | failed (reason: a word, REASONS)
 *   result  { read, added, changed, unseen, complete }
 *
 * Pure: no chrome.*, no DOM. Shared with the app (sync-core). Uses SK.util.
 * Exposed as SK.listingSync.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const ONLINE_MS = 2 * 60000;      // a PC not seen for this long fails a press at once
  const COOLDOWN_MS = 2 * 60000;    // after each run, before the next press
  const QUEUE_MS = 3 * 60000;       // a job no PC took in this long times out
  const STUCK_MS = 5 * 60000;       // a job left running this long (its PC went away) times out
  const PAGE_SIZE = 100;            // listings per getListings page
  const MAX_PAGES = 200;
  const OPEN = ['queued', 'running'];

  /* why a press cannot go, or why a run failed: a word -> a sentence */
  const REASONS = {
    no_pc: 'no Listings sync PC is set (Settings)',
    pc_gone: 'your Listings sync PC is no longer on the list of PCs',
    pc_offline: 'your Listings sync PC is offline',
    busy: 'a listing sync is already under way',
    cooldown: 'a sync just ended: wait 2 minutes between two',
    signed_out: 'the PC is not signed in to viagogo',
    robot: 'viagogo asked the PC to prove it is not a robot',
    layout: "My listings didn't load on the PC",
    site_error: 'viagogo answered with an error',
    timeout: 'the PC did not answer in time',
    other: 'something went wrong'
  };
  /* the database's refusals (request_listing_sync, set_listing_sync) -> a reason */
  const REFUSALS = {
    lsync_no_pc: 'no_pc', lsync_pc_offline: 'pc_offline', lsync_busy: 'busy', lsync_cooldown: 'cooldown'
  };
  function reasonOf(err) {
    const m = /\b(lsync_[a-z_]+)\b/.exec(String((err && err.message) || err || ''));
    return (m && REFUSALS[m[1]]) || 'other';
  }
  const reasonText = code => REASONS[code] || REASONS.other;

  const time = v => (typeof v === 'number' ? v : Date.parse(v || '') || 0);
  const pcName = d => String((d && d.name) || '').trim() || 'your PC';

  /* the PCs a press may go to, from your normalized settings, in order:
   * your Listings sync PC, then your Price watch PC -> [{ id, from }] */
  function choicesOf(cfg) {
    const own = String((cfg && cfg.listingSync && cfg.listingSync.device) || '').trim();
    const pw = String((cfg && cfg.priceWatch && cfg.priceWatch.device) || '').trim();
    const out = [];
    if (own) out.push({ id: own, from: 'own' });
    if (pw && pw !== own) out.push({ id: pw, from: 'priceWatch' });
    return out;
  }

  /* the PC a press goes to, as the database picks it (listing_sync_pc): the
   * first of choicesOf that is one of your own listed PCs; else the first
   * choice, gone; else none -> { id, from: 'own' | 'priceWatch' | '', listed } */
  function pcOf(cfg, devices, me) {
    const list = choicesOf(cfg);
    const mine = id => (devices || []).find(d => d && d.id === id && (!me || !d.userId || d.userId === me)) || null;
    const hit = devices ? list.find(c => mine(c.id)) : list[0];
    if (hit) return { id: hit.id, from: hit.from, listed: !!devices };
    return list.length ? { id: list[0].id, from: list[0].from, listed: false } : { id: '', from: '', listed: false };
  }

  /* the settings' own part, safe for anything half-filled */
  function settingsOf(v) {
    const x = v && typeof v === 'object' ? v : {};
    return { device: typeof x.device === 'string' ? x.device.trim().slice(0, 100) : '' };
  }

  /* one person's jobs, newest first (rows as the database has them) */
  function jobsOf(jobs, me) {
    return (Array.isArray(jobs) ? jobs : Object.values(jobs || {}))
      .filter(j => j && j.user_id === me)
      .sort((a, b) => Number(b.id) - Number(a.id));
  }

  /* a queued job past QUEUE_MS, or a running one past STUCK_MS: it times out */
  function timedOut(j, now) {
    const t = now === undefined ? Date.now() : now;
    if (!j) return false;
    if (j.status === 'queued') return t - time(j.created_at) > QUEUE_MS;
    if (j.status === 'running') return t - (time(j.started_at) || time(j.created_at)) > STUCK_MS;
    return false;
  }

  /* when the next press may go after a run its PC ended (0: now); a job
   * that timed out is no run (request_listing_sync) */
  function cooldownUntil(list) {
    const ran = (list || []).filter(j => j && !OPEN.includes(j.status) && j.started_at && j.finished_at && j.reason !== 'timeout')
      .reduce((a, j) => Math.max(a, time(j.finished_at)), 0);
    return ran ? ran + COOLDOWN_MS : 0;
  }

  /* Can a press go now, and where?
   *   { cfg: your normalized settings, devices, jobs: the listing_syncs
   *     rows, me, now, here: this PC's id (a PC asking about itself is online) }
   * -> { pc: { id, name, online, since, from } | null, open: the queued or
   *      running job | null, last: the newest finished job | null,
   *      can, why: '' | a REASONS key, waitMs } */
  function stateOf(o) {
    const x = o || {};
    const now = x.now === undefined ? Date.now() : x.now;
    const want = pcOf(x.cfg, x.devices || [], x.me);
    const list = jobsOf(x.jobs, x.me);
    const open = list.find(j => OPEN.includes(j.status) && !timedOut(j, now)) || null;
    const last = list.find(j => !OPEN.includes(j.status)) || null;
    let pc = null;
    if (want.id) {
      const d = want.listed ? (x.devices || []).find(z => z && z.id === want.id) : null;
      const seen = d ? time(d.lastSeen) : 0;
      pc = {
        id: want.id, name: d ? pcName(d) : 'a PC no longer listed', from: want.from, since: seen,
        online: !!d && (want.id === x.here || now - seen < ONLINE_MS), listed: !!d
      };
    }
    const until = cooldownUntil(list);
    let why = '';
    if (!pc) why = 'no_pc';
    else if (!pc.listed) why = 'pc_gone';
    else if (open) why = 'busy';
    else if (until > now) why = 'cooldown';
    else if (!pc.online) why = 'pc_offline';
    return { pc, open, last, can: !why, why, waitMs: why === 'cooldown' ? until - now : 0 };
  }

  /* what the button says: Sync listings · Waiting for Home PC… · Reading on Home PC… · Wait 1:30 */
  function buttonText(state, now) {
    const s = state || {};
    const name = s.pc ? s.pc.name : 'your PC';
    if (s.open) return s.open.status === 'running' ? `Reading on ${name}…` : `Waiting for ${name}…`;
    if (s.why === 'cooldown') {
      const left = Math.max(1, Math.ceil((s.waitMs || 0) / 1000));
      return `Wait ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    }
    return 'Sync listings';
  }

  /* sweepListings' report -> the job's result */
  function resultOf(report) {
    const r = report || {};
    const changes = Array.isArray(r.changes) ? r.changes : [];
    const added = new Set(changes.filter(c => c.kind === 'new').map(c => String(c.id)));
    const changed = new Set(changes.filter(c => c.kind !== 'new').map(c => String(c.id)));
    return {
      read: Number(r.read) || 0, added: added.size, changed: changed.size,
      unseen: Array.isArray(r.unseen) ? r.unseen.length : 0, complete: !!r.complete
    };
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /* one line for a result: "24 listings read: 2 new, 1 changed, 3 not on viagogo" */
  function resultLine(result) {
    const r = result || {};
    const parts = [];
    if (r.added) parts.push(`${r.added} new`);
    if (r.changed) parts.push(`${r.changed} changed`);
    if (r.unseen) parts.push(`${r.unseen} not on viagogo`);
    const head = `${plural(Number(r.read) || 0, 'listing')} read`;
    return `${head}: ${parts.length ? parts.join(', ') : 'nothing changed'}${r.complete === false ? ' (not every page was read)' : ''}`;
  }

  /* the notices: { title, message } */
  function startedText(name) {
    return { title: 'Listing sync started', message: `${name || 'Your PC'} is reading your viagogo listings now.` };
  }
  function doneText(name, result) {
    return { title: 'Listing sync done', message: `${resultLine(result)}, on ${name || 'your PC'}.` };
  }
  function failedText(name, reason) {
    return { title: 'Listing sync failed', message: `${name || 'Your PC'}: ${reasonText(reason)}. Nothing was changed.` };
  }

  /* the last run, for under the button: "Done 14:02 · 24 listings read: …" */
  function lastLine(job) {
    if (!job) return '';
    const at = time(job.finished_at) || time(job.created_at);
    const when = at && SK.util && SK.util.fmtClock ? ` ${SK.util.fmtClock(at)}` : '';
    if (job.status === 'done') return `Done${when} · ${resultLine(job.result || {})}`;
    if (job.status === 'failed') return `Failed${when} · ${reasonText(job.reason)}`;
    return '';
  }

  SK.listingSync = {
    ONLINE_MS, COOLDOWN_MS, QUEUE_MS, STUCK_MS, PAGE_SIZE, MAX_PAGES, REASONS,
    reasonOf, reasonText, choicesOf, pcOf, settingsOf, jobsOf, timedOut, cooldownUntil, stateOf, buttonText,
    resultOf, resultLine, startedText, doneText, failedText, lastLine
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
