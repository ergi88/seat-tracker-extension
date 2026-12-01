/* ------------------------------------------------------------------
 * Seat Tracker - viagogo market scans, stored for the team's analysis
 *
 * The event drawer hands over every complete Scan it makes (built by
 * SK.market.marketScanOf in content/sites/viagogo-event.js), unless this PC's
 * switch is off (popup → Settings → On-site panels) or viagogo's filters are
 * on. This stamps which PC and version made it and sends it to Supabase's
 * save_market_scan, which keeps at most one per event every 15 minutes for
 * the whole team (signed in and signed out of viagogo counted apart). Who
 * scanned is whoever is signed in to Seat Tracker when it is sent: the
 * database takes it from the sign-in, never from here.
 *
 * Not signed in to Seat Tracker, offline, or Supabase not answering (or its
 * function not there yet): the scan waits on this PC — local storage
 * marketQueue, the newest 20, oldest first, never the same scan twice — and
 * goes up at the next sync tick (flush, from background.js doTick). A scan
 * the database refuses (bad_scan, not_member) is dropped: sending it again
 * would only be refused again.
 *
 * Nothing is mirrored or read back: nothing shows these yet.
 * Uses bg/store.js (withLocal, patch) and bg/remote.js (saveMarketScan).
 * ------------------------------------------------------------------ */
'use strict';

const MarketScans = (() => {
  const CAP = 20;

  const scanKey = p => `${p.scan.vg_event_id}|${!!p.scan.signed_in}|${p.scan.scanned_at}`;
  const valid = p => !!p && !!p.scan && typeof p.scan === 'object' && !!p.scan.vg_event_id && !!p.scan.scanned_at
    && Array.isArray(p.rows) && p.rows.length > 0;

  /* which PC and which versions, at the moment of the scan */
  function stamp(payload, m) {
    const device = (m && m.device) || {};
    const scan = Object.assign({}, payload.scan, {
      device_name: String(device.name || device.id || ''),
      ext_version: String(SK.update.installed() || ''),
      core_version: String((SK.config && SK.config.version) || '')
    });
    delete scan.user_id;
    return { scan, rows: payload.rows };
  }

  /* The database said no (it raised, or the data is not what it takes):
   * the same scan would be refused again. Offline, signed out, Supabase down,
   * or the function missing until schema.sql is run: it waits instead. */
  const refusal = e => !!e && !e.network && !e.auth && !e.server && [400, 409, 422].includes(e.status);
  const whyOf = e => String((e && e.message) || e || 'refused')
    .replace(/^Supabase:\s*/, '').replace(/^(?:bad_scan|not_member):\s*/, '');

  const nameOf = (uid, m) => (!uid ? 'a teammate'
    : uid === m.meId ? 'you'
      : (((m.profiles || {})[uid] || {}).displayName || 'a teammate'));

  /* the function's answer, for the drawer's note */
  function answerOf(r, m) {
    if (r && r.stored) return { status: 'stored', listings: Number(r.listings) || 0 };
    if (r && r.reason === 'recent') return { status: 'recent', by: nameOf(r.by, m), at: r.at || null };
    return { status: 'refused', why: 'Supabase gave no answer it knows' };
  }

  /* ---------------- the queue on this PC ------------------------------ */

  async function queue() {
    const { marketQueue } = await readLocal(['marketQueue']);
    return Array.isArray(marketQueue) ? marketQueue : [];
  }

  /* -> how many wait now */
  function enqueue(p) {
    return withLocal(s => {
      const list = Array.isArray(s.marketQueue) ? s.marketQueue : [];
      if (list.some(x => scanKey(x) === scanKey(p))) return list.length;
      const next = list.concat([p])
        .sort((a, b) => String(a.scan.scanned_at).localeCompare(String(b.scan.scanned_at)))
        .slice(-CAP);
      return patch({ marketQueue: next }, next.length);
    }, ['marketQueue']);
  }

  function drop(p) {
    return withLocal(s => {
      const list = Array.isArray(s.marketQueue) ? s.marketQueue : [];
      const next = list.filter(x => scanKey(x) !== scanKey(p));
      return next.length === list.length ? list.length : patch({ marketQueue: next }, next.length);
    }, ['marketQueue']);
  }

  /* ---------------- what the drawer and the sync tick call ----------- */

  /* a complete scan from the drawer
   * -> { status: 'stored', listings } | { status: 'recent', by, at }
   *  | { status: 'queued', why } | { status: 'refused', why } */
  async function store(payload, m) {
    if (!valid(payload)) return { status: 'refused', why: 'the scan read nothing to store' };
    const p = stamp(payload, m);
    if (!m || !m.meId) {
      await enqueue(p);
      return { status: 'queued', why: 'signed out' };
    }
    try {
      return answerOf(await Remote.saveMarketScan(p.scan, p.rows), m);
    } catch (e) {
      if (refusal(e)) return { status: 'refused', why: whyOf(e) };
      await enqueue(p);
      return { status: 'queued', why: whyOf(e) };
    }
  }

  /* Every tick, signed in: what waits goes up, oldest first. Stored, already
   * stored by someone (recent) or refused, it leaves the queue; offline or
   * Supabase down, the rest waits for the next tick.
   * -> { sent, left } */
  async function flush(m) {
    const list = await queue();
    if (!m || !m.meId || !list.length) return { sent: 0, left: list.length };
    let sent = 0;
    for (const p of list) {
      try {
        await Remote.saveMarketScan(p.scan, p.rows);
      } catch (e) {
        if (!refusal(e)) break;
      }
      await drop(p);
      sent++;
    }
    return { sent, left: (await queue()).length };
  }

  return { store, flush, queue, CAP };
})();
