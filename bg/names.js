/* ------------------------------------------------------------------
 * Seat Tracker - section names (service worker)
 *
 * docs/plans/stubhub.md, phase 1. core/names.js holds the rules; this file
 * writes the team's lists (schema.sql section_names, through bg/remote.js):
 *   afterStore      a scan this PC just stored adds the names it saw (D2,
 *                   D3): the sections with listings, plus viagogo's own map
 *                   list (SK.viagogo.readSections, sent by the drawer); new
 *                   names are matched by today's rules or left not mapped
 *   buildOnce       once after the update, the PC holding the lease "names"
 *                   builds every list from the stored scans and daily
 *                   records (D12); the lease is then kept for good, as the
 *                   team's "built" mark (cleanup_old drops only expired ones)
 *   map / drop      anyone maps a name (one sector, several, not mapped, Not
 *                   a section) or deletes it (D7); the database reads again
 *                   what the name covers, everyone's (D11)
 *   learn           picking a sector for a listing (learnViagogo) is a picked name
 *   useAsVenueSections  D9: an event with no sectors anywhere takes its
 *                   names as its venue's sections (the drawer asks first)
 * A database without the table (schema.sql not run yet) is left alone.
 * ------------------------------------------------------------------ */
'use strict';

const Names = (() => {
  const LEASE = 'names';
  const BUILD_S = 30 * 60;
  const BUILT_S = 10 * 365 * 24 * 3600;
  const YEAR = 365 * 24 * 3600e3;

  /* the database has section_names: sync_status counted them */
  const hasTable = m => !!(m && m.fingerprints && m.fingerprints.sectionNames !== undefined);
  const NM = () => SK.names;

  /* what a stored scan saw: its sections with listings, and the map's own
   * list (sections nobody sells now too), each once */
  function seenOf(summary, mapNames) {
    const seen = NM().namesOfSummary(summary);
    const byKey = new Map(seen.map(x => [NM().keyOf(x.label), x]));
    for (const s of mapNames || []) {
      const label = String((s && s.label) || '').trim();
      const k = NM().keyOf(label);
      if (!k) continue;
      const id = /^\d+$/.test(String(s.sprite || '')) ? String(s.sprite) : '';
      const was = byKey.get(k);
      if (was) { if (!was.platformId) was.platformId = id; continue; }
      const x = { label, platformId: id, listings: 0 };
      byKey.set(k, x);
      seen.push(x);
    }
    return seen;
  }

  /* market: whose names they are ('viagogo', or 'stubhub' from phase 2) */
  async function afterStore(m, ev, summary, mapNames, market) {
    if (!ev || !hasTable(m)) return null;
    const mk = market === 'stubhub' ? 'stubhub' : 'viagogo';
    const rows = NM().addSeen(ev, seenOf(summary, mapNames), mk, Date.now());
    if (!rows.length) return null;
    return Remote.addSectionNames(NM().scopeOf(ev), mk, rows);
  }

  /* D12: every list from the scans already stored, once for the team */
  async function buildOnce(m) {
    if (!m || !m.meId || !hasTable(m)) return null;
    if (m.meta && m.meta.namesBuilt) return null;
    const lease = (m.leases || {})[LEASE];
    if (lease && lease.expiresAt > Date.now() + YEAR) { await setMeta({ namesBuilt: Date.now() }); return null; }
    if (!(await Remote.claimLease(LEASE, BUILD_S, m.device.id))) return null;
    const all = await Remote.allScanSummaries();
    const byEvent = new Map();
    for (const x of all) {
      const mk = x.market === 'stubhub' ? 'stubhub' : 'viagogo';
      const ev = (x.eventKey && m.events[x.eventKey]) || SK.viagogo.eventOfVg(m.events, x.vgEventId, mk);
      if (!ev) continue;
      const id = mk + '|' + ev.key;
      const list = byEvent.get(id) || byEvent.set(id, []).get(id);
      list.push(...NM().namesOfSummary(x.summary));
    }
    const out = { events: 0, added: 0 };
    for (const [id, seen] of byEvent) {
      const [mk, key] = [id.slice(0, id.indexOf('|')), id.slice(id.indexOf('|') + 1)];
      const ev = m.events[key];
      const rows = NM().addSeen(ev, seen, mk, 0);
      if (!rows.length) continue;
      const r = await Remote.addSectionNames(NM().scopeOf(ev), mk, rows);
      out.events++;
      out.added += r.added;
    }
    await Remote.claimLease(LEASE, BUILT_S, m.device.id);
    await setMeta({ namesBuilt: Date.now() });
    return out;
  }

  /* the event, with its sectors and names (store.js model) */
  function eventOf(m, key) {
    const ev = m.events[key];
    if (!ev) throw new Error('That event no longer exists.');
    return ev;
  }

  /* Map one name on an event: codes (one sector, or a tribune's), how
   * 'picked' | 'off' | 'auto' (codes [] = not mapped). only: this event's
   * own name, not its venue's. -> { row, rematched } */
  async function map(m, msg) {
    if (!hasTable(m)) throw new Error('Run supabase/schema.sql in Supabase first: the section names list is not there yet.');
    const ev = eventOf(m, msg.eventKey);
    const label = String(msg.label || '').trim();
    if (!NM().keyOf(label)) throw new Error('That name has no letters or digits.');
    const how = ['picked', 'off', 'auto'].includes(msg.how) ? msg.how : 'picked';
    const sectors = ev.sectors || [];
    /* each code as the event writes it; one it does not have is refused */
    const codes = [];
    for (const c of how === 'off' ? [] : (msg.codes || [])) {
      const s = sectors.find(x => SK.util.normKey(x.code) === SK.util.normKey(c));
      if (!s) throw new Error(`${c} is not a sector of this event.`);
      if (!codes.includes(s.code)) codes.push(s.code);
    }
    if (how === 'picked' && !codes.length) throw new Error('Pick at least one sector, or mark it Not a section.');
    if (codes.length > NM().MAX_CODES) throw new Error(`A name covers ${NM().MAX_CODES} sectors at most.`);
    const scope = msg.only || !ev.venueId ? { venueId: null, eventKey: ev.key } : NM().scopeOf(ev);
    const was = NM().find(ev, label, msg.market || 'viagogo');
    const out = await Remote.mapSectionName(scope, msg.market || 'viagogo', label, codes, how, msg.platformId || (was && was.platformId) || '');
    try { await Remote.pull(); } catch (e) { /* the next sync brings the listings read again */ }
    return out;
  }

  async function drop(m, id) {
    if (!(m.sectionNames || {})[String(id)]) throw new Error('That name is no longer in the list.');
    const out = await Remote.dropSectionName(id);
    try { await Remote.pull(); } catch (e) { /* as above */ }
    return out;
  }

  /* learnViagogo: the sector picked for a listing's section is a picked name
   * (only where the event has that sector; a name a person mapped otherwise
   * is left alone) */
  async function learn(m, eventKey, section, sectorId) {
    if (!hasTable(m) || !section || !sectorId) return null;
    const ev = m.events[eventKey];
    const sec = ev && (ev.sectors || []).find(s => String(s.id) === String(sectorId));
    if (!sec) return null;
    const was = NM().find(ev, section, 'viagogo');
    if (was && (was.how === 'off' || (was.how === 'picked' && was.codes.length))) return null;
    return Remote.mapSectionName(NM().scopeOf(ev), 'viagogo', section, [sec.code], 'picked', (was && was.platformId) || '');
  }

  /* D9: the names become the venue's sections, for an event with no sectors
   * anywhere (no ticket-site list, a venue with no sections); then each name
   * not mapped that is now one of them is filled (and what it covers read
   * again). sections: [{ code, name }] as the drawer showed them. */
  async function useAsVenueSections(m, eventKey, sections, userId) {
    const ev = eventOf(m, eventKey);
    if (ev.site) throw new Error('This event takes its sectors from its ticket site.');
    const venue = ev.venueId && m.venues[ev.venueId];
    if (!venue) throw new Error('Give the event its venue first.');
    if ((venue.sections || []).length) throw new Error(`${venue.name} has its sections already.`);
    const list = (sections || []).map(s => ({ code: String(s.code || '').trim(), name: String(s.name || '').trim() })).filter(s => s.code);
    if (!list.length) throw new Error('No names to use yet: scan the event first.');
    await saveVenue(Object.assign({}, venue, { sections: list }), userId);
    const now = await model();
    const fresh = now.events[eventKey];
    const rows = Object.values(NM().listFor(fresh, undefined, 'viagogo'))
      .filter(r => r.how === 'auto' && !r.codes.length)
      .map(r => ({ r, hit: NM().match(r.label, fresh.sectors, fresh.site) }))
      .filter(x => x.hit.how === 'matched')
      .map(x => ({ label: x.r.label, platform_id: x.r.platformId, codes: x.hit.codes }));
    const filled = rows.length ? await Remote.addSectionNames(NM().scopeOf(fresh), 'viagogo', rows) : { filled: 0 };
    try { await Remote.pull(); } catch (e) { /* as above */ }
    return { sections: list.length, filled: filled.filled || 0 };
  }

  return { hasTable, seenOf, afterStore, buildOnce, map, drop, learn, useAsVenueSections };
})();
