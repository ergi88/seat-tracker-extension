/* ------------------------------------------------------------------
 * Seat Tracker - the team's stored viagogo scans (service worker)
 *
 * docs/plans/team-scans.md. An event page is scanned and stored by itself at
 * most once an hour for the whole team, whoever and whatever PC: the drawer
 * asks gate() first. The answer is no when a scan of the event was stored in
 * the last 60 minutes, or a PC holds the event (the team lease
 * "vgscan:<vgEventId>": one is scanning it now, or one found nothing new in
 * the last hour). Yes takes that lease for 25 minutes (a scan stops at 20).
 * StubHub's event pages (docs/plans/stubhub.md phase 2) the same, by their
 * own scans and lease "shscan:<id>": market 'stubhub' everywhere here.
 *
 * After the scan the drawer stores it (save_vg_scan) and lets go of the lease
 * (hold(…, null)), or, when the scan adds almost nothing, keeps the lease
 * until an hour after the scan (hold(…, until)) so nobody rescans this hour.
 *
 * compact(): a PC holding the "vgdays" lease (background.js, on the clean-up
 * timer) turns every event's UTC day that ended more than 168 hours ago into
 * one daily record (vg_scan_days, through compact_vg_day), built from the
 * summaries stored with the day's scans (SK.market.dayOf); the day's scans go
 * in the same step. Scans stored before summaries get theirs from their rows.
 *
 * Uses bg/remote.js (listVgScans, readLease, claimLease, releaseLease,
 * dueVgScans, vgScanRows, compactVgDay) and core/market.js.
 * ------------------------------------------------------------------ */
'use strict';

const ScanDays = (() => {
  const HOUR = 3600e3;
  const LEASE_S = 25 * 60;          // the scan's own cap is 20 minutes
  const DUE_MS = 168 * HOUR;        // a day older than this becomes its record
  const PAGE = 1000;                // scans read per run
  const GROUPS = 30;                // days rolled up per run
  const ROWS_AT_ONCE = 50;          // Remote.vgScanRows takes 50 ids at most

  const mk = market => (market === 'stubhub' ? 'stubhub' : 'viagogo');
  const leaseOf = (id, market) => (mk(market) === 'stubhub' ? 'shscan:' : 'vgscan:') + id;
  const deviceName = (m, id) => (id === (m.device && m.device.id) ? 'this PC'
    : (((m.devices || []).find(d => d.id === id) || {}).name || 'another PC'));

  /* May this PC scan (and store) the event by itself now?
   * -> { go: true, list }
   *  | { go: false, why: 'signed-out' }
   *  | { go: false, why: 'recent', at, by, list }       (a scan stored < 60 min ago)
   *  | { go: false, why: 'held', until, device, list }  (a PC holds the event)
   * list: the event's stored scans, newest first (without rows) */
  async function gate(m, vgEventId, now, market) {
    now = now || Date.now();
    const id = String(vgEventId || '');
    if (!m || !m.meId) return { go: false, why: 'signed-out' };
    const list = (await Remote.listVgScans(id, mk(market))) || [];
    const newest = list.reduce((a, b) => (!a || b.at > a.at ? b : a), null);
    if (newest && now - newest.at < HOUR) return { go: false, why: 'recent', at: newest.at, by: newest.by || '', list };
    const lease = await Remote.readLease(leaseOf(id, market));
    if (lease && lease.expiresAt > now) {
      return { go: false, why: 'held', until: lease.expiresAt, device: deviceName(m, lease.deviceId), list };
    }
    if (!(await Remote.claimLease(leaseOf(id, market), LEASE_S, m.device.id))) return { go: false, why: 'held', until: null, device: 'another PC', list };
    return { go: true, list };
  }

  /* until null: let go of the event; a time: keep it until then (this PC
   * holds the lease already, so claiming extends it) */
  async function hold(m, vgEventId, until, now, market) {
    now = now || Date.now();
    const name = leaseOf(String(vgEventId || ''), market);
    if (!until || until <= now) {
      await Remote.releaseLease(name, m.device.id);
      return { held: false };
    }
    return { held: await Remote.claimLease(name, Math.round((until - now) / 1000), m.device.id) };
  }

  const startOfUtcDay = ms => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

  /* scans with no summary (stored before summaries): theirs from their rows,
   * in time order per kind, each against the one before it in the day */
  async function fillSummaries(scans) {
    const M = SK.market;
    if (scans.every(s => s.summary)) return scans;
    /* rows for each scan without a summary, and for the scan of its kind just
     * before it (its base), summary or not */
    const want = new Set();
    const lastOf = {};
    for (const s of scans) {
      const kind = M.kindOf(s);
      if (!s.summary) {
        want.add(String(s.dbId));
        if (lastOf[kind]) want.add(String(lastOf[kind].dbId));
      }
      lastOf[kind] = s;
    }
    const ids = [...want];
    const full = new Map();
    for (let i = 0; i < ids.length; i += ROWS_AT_ONCE) {
      for (const r of (await Remote.vgScanRows(ids.slice(i, i + ROWS_AT_ONCE))) || []) full.set(String(r.dbId), r.rows);
    }
    const before = {};
    return scans.map(s => {
      const kind = M.kindOf(s);
      const rows = full.get(String(s.dbId));
      const out = s.summary ? s
        : Object.assign({}, s, { summary: M.scanSummary(Object.assign({}, s, { rows: rows || [] }), before[kind] || null) });
      before[kind] = Array.isArray(rows) ? Object.assign({}, s, { rows }) : null;
      return out;
    });
  }

  /* Every event's day that is due becomes its daily record, 30 days a run.
   * A day whose scans came or went since they were read (changed), that
   * already has its record (exists, logged) or that failed waits for the
   * next run. -> { done, skipped, groups } */
  async function compact(m, now) {
    now = now || Date.now();
    const cutoff = startOfUtcDay(now - DUE_MS);
    const scans = (await Remote.dueVgScans(new Date(cutoff).toISOString(), PAGE)) || [];
    const groups = [];
    for (const s of scans) {
      const day = SK.market.dayKey(s.at);
      const last = groups[groups.length - 1];
      const market = mk(s.market);
      if (last && last.market === market && last.event === s.eventId && last.day === day) last.scans.push(s);
      else groups.push({ market, event: s.eventId, day, scans: [s] });
    }
    /* a full page may have cut its last day short */
    if (scans.length >= PAGE) groups.pop();
    let done = 0, skipped = 0;
    for (const g of groups.slice(0, GROUPS)) {
      try {
        const list = await fillSummaries(g.scans.slice().sort((a, b) => a.at - b.at));
        const answer = await Remote.compactVgDay(g.event, g.day, list.map(s => s.dbId), SK.market.dayOf(list), g.market);
        if (answer && answer.done) { done++; continue; }
        if (answer && answer.reason === 'exists') console.warn(`Seat Tracker: ${g.market} ${g.event} ${g.day} already has its daily record (exists); its scans stay`);
        skipped++;
      } catch (e) {
        skipped++;
      }
    }
    return { done, skipped, groups: groups.length };
  }

  return { gate, hold, compact, leaseOf, HOUR, LEASE_S, DUE_MS, PAGE, GROUPS };
})();
