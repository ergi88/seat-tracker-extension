/* ------------------------------------------------------------------
 * Seat Tracker - which listings a scan reads, and when
 * (docs/plans/listing-scans.md D3-D14, D23, D27-D29, T5-T8)
 *
 * Every upcoming event with a viagogo or StubHub link is scanned on a
 * schedule, one at a time for the whole team. Each event says what a scan
 * of it covers (its scope) and how often it runs:
 *   ev.extra.listScan = { scope, codes, every }
 *     scope  'all'     Everything (the default, D8)
 *            'listed'  the sectors the team has a live listing in (D5)
 *            'stands'  the whole tribune of each of those sectors (D6)
 *            'picked'  the sectors in codes (D7)
 *     codes  the picked sector codes
 *     every  null: the team's listScanMin; 0: off; else minutes (60 at least)
 *
 * A scope becomes the platform section IDs the page is filtered on through
 * the event's layout (SK.layouts, T5). A stored scan keeps
 * { kind, codes, ids } (T7): kind the scope, codes its sectors, ids the
 * section IDs it covered.
 *
 * Pure: no chrome.* and no DOM. Shared with the app (sync-core). Uses
 * SK.events, SK.names, SK.layouts, SK.util. Exposed as SK.listScan.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const SCOPES = ['all', 'listed', 'stands', 'picked'];
  const SCOPE_LABELS = { all: 'Everything', listed: 'Sectors with listings', stands: 'Tribunes with listings', picked: 'Picked sectors' };
  /* D9: off, 1, 2, 3, 6, 12, 24 h; D25: the team's default is every hour */
  const EVERY_CHOICES = [0, 60, 120, 180, 360, 720, 1440];
  const DEFAULT_MIN = 60;
  const MIN_EVERY = 60;
  const MAX_EVERY = 1440;
  const MAX_CODES = 3000;
  const WHY = {
    'no-listings': 'the team has no live listing on it',
    'no-stands': 'its venue has no stands set',
    'nothing-picked': 'no sector is picked'
  };
  /* T8, why a scan loads everything instead of filtering */
  const NO_FILTER = {
    'no-layout': "the event's sections aren't known yet",
    unmapped: 'some sectors have no section on the site',
    'too-many': 'more sections than the site takes at once',
    most: 'nearly every section is in scope',
    /* T10: the site answered the filter with no list last time */
    'no-list': 'the filtered page showed no list last time'
  };
  const LIVE = /^(active|pending|live)/i;

  const N = s => SK.util.normKey(s);
  const listOf = x => (Array.isArray(x) ? x : Object.values(x || {}));

  /* ---------------- the setting -------------------------------------- */

  /* minutes as stored: null (the team's), 0 (off), or 60..1440 */
  function everyOf(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    if (n <= 0) return 0;
    return Math.min(MAX_EVERY, Math.max(MIN_EVERY, Math.round(n)));
  }

  /* an event's own setting, as every reader takes it */
  function settingOf(ev) {
    const raw = (ev && ev.extra && ev.extra.listScan) || {};
    const scope = SCOPES.includes(raw.scope) ? raw.scope : 'all';
    const codes = [];
    const seen = new Set();
    for (const c of Array.isArray(raw.codes) ? raw.codes : []) {
      const code = String(c === null || c === undefined ? '' : c).trim().slice(0, 40);
      if (!N(code) || seen.has(N(code))) continue;
      seen.add(N(code));
      codes.push(code);
    }
    return { scope, codes: codes.slice(0, MAX_CODES), every: everyOf(raw.every) };
  }

  /* what to write into events.extra.listScan; null clears it (the defaults) */
  function settingValue(setting) {
    const s = settingOf({ extra: { listScan: setting || {} } });
    if (s.scope === 'all' && s.every === null) return null;
    return Object.assign({ scope: s.scope }, s.scope === 'picked' ? { codes: s.codes } : {}, s.every !== null ? { every: s.every } : {});
  }

  /* the team's default, minutes (0: off) */
  function teamMinutes(team) {
    const v = team && team.listScanMin;
    if (v === null || v === undefined || v === '') return DEFAULT_MIN;
    const n = Number(v);
    return EVERY_CHOICES.includes(n) ? n : DEFAULT_MIN;
  }

  /* how often an event is scanned, minutes (0: never) */
  function minutesOf(ev, team) {
    const own = settingOf(ev).every;
    return own === null ? teamMinutes(team) : own;
  }

  /* "every 2 h", "off", "every hour (team)" */
  function everyText(minutes, team) {
    const m = Number(minutes) || 0;
    if (!m) return 'off';
    const h = m / 60;
    const t = h === 1 ? 'every hour' : Number.isInteger(h) ? `every ${h} h` : `every ${m} min`;
    return team ? `${t} (team)` : t;
  }

  /* ---------------- stands (D6, D26) ------------------------------------ */

  /* section code -> stand name, from the venue's sections, on the event's
   * own spelling of its sectors (folded). Sections with the same stand
   * form one tribune. */
  function standsOf(ev, venue) {
    const out = {};
    const sectors = ((ev && ev.sectors) || []).filter(s => s && N(s.code));
    const bySec = new Map(sectors.map(s => [N(s.code), s.code]));
    for (const s of (venue && Array.isArray(venue.sections)) ? venue.sections : []) {
      const stand = String((s && s.stand) || '').trim();
      if (!stand || !N(s.code)) continue;
      const code = bySec.size ? bySec.get(N(s.code)) : String(s.code).trim();
      if (code) out[code] = stand;
    }
    return out;
  }

  /* ---------------- the team's listings (D5) --------------------------- */

  /* The team's live listings on an event, on one market: on the event
   * itself or on one of its ids there. teamPrices: the team_prices mirror
   * ([{ eventKey, market, vgEventId, shEventId, sectorId, section, status }]) */
  function listingsOn(ev, teamPrices, market) {
    if (!ev) return [];
    const mk = market === 'stubhub' ? 'stubhub' : 'viagogo';
    const ids = new Set(mk === 'stubhub' ? SK.events.shIdsOf(ev) : SK.events.vgIdsOf(ev));
    return listOf(teamPrices).filter(t => !!t && (t.market || 'viagogo') === mk && LIVE.test(t.status || 'active')
      && (t.eventKey === ev.key || ids.has(String((mk === 'stubhub' ? t.shEventId : t.vgEventId) || ''))));
  }

  /* The sectors those listings are in: by the listing's sector, else its
   * section name through the event's names; names that map to nothing are
   * kept apart (their section in the layout, by name, plan risk 8).
   * -> { codes, labels } */
  function listedSectors(ev, teamPrices, market) {
    const codes = [];
    const labels = [];
    const seen = new Set();
    const add = c => { if (N(c) && !seen.has(N(c))) { seen.add(N(c)); codes.push(c); } };
    const sectors = (ev && ev.sectors) || [];
    for (const t of listingsOn(ev, teamPrices, market)) {
      const sec = t.sectorId ? sectors.find(s => String(s.id) === String(t.sectorId)) : null;
      if (sec) { add(sec.code); continue; }
      const label = String(t.section || '').trim();
      if (!label) continue;
      const got = SK.layouts.codesOfName(ev, label, market);
      if (got && got.length) got.forEach(add);
      else if (got && !labels.some(l => SK.names.keyOf(l) === SK.names.keyOf(label))) labels.push(label);
    }
    return { codes, labels };
  }

  /* ---------------- a scope ------------------------------------------- */

  /* What a scan of one event on one market covers, now.
   * ctx = { ev (with sectors and names), venue, teamPrices, market, layout,
   *         setting (to resolve another than the event's own: the drawer's
   *         pick) }
   * -> { kind, codes (null: Everything), ids, missing, labels, why, filter,
   *      problem }
   *   why      'no-listings' | 'no-stands' | 'nothing-picked': nothing is in
   *            scope, the scan is skipped (D12); '' otherwise
   *   filter   true: open the page filtered on ids; false: load everything
   *            (and keep only the scope's rows, D28's fallback) for problem
   *   problem  SK.layouts.filterProblem's reason, '' when it filters */
  function resolve(ctx) {
    const c = ctx || {};
    const ev = c.ev || null;
    const market = c.market === 'stubhub' ? 'stubhub' : 'viagogo';
    const setting = c.setting ? settingOf({ extra: { listScan: c.setting } }) : settingOf(ev);
    const kind = setting.scope;
    const out = { kind, codes: null, ids: [], missing: [], labels: [], why: '', filter: false, problem: '' };
    if (kind === 'all') return out;
    let codes = [];
    let labels = [];
    if (kind === 'picked') {
      const sectors = (ev && ev.sectors) || [];
      codes = sectors.length ? setting.codes.map(x => (sectors.find(s => N(s.code) === N(x)) || {}).code).filter(Boolean) : setting.codes.slice();
      if (!codes.length) return Object.assign(out, { codes: [], why: 'nothing-picked' });
    } else {
      const listed = listedSectors(ev, c.teamPrices, market);
      codes = listed.codes;
      labels = listed.labels;
      if (!codes.length && !labels.length) return Object.assign(out, { codes: [], why: 'no-listings' });
      if (kind === 'stands') {
        const stands = standsOf(ev, c.venue);
        if (!Object.keys(stands).length) return Object.assign(out, { codes: [], why: 'no-stands' });
        const want = new Set(codes.map(x => stands[x] || stands[Object.keys(stands).find(k => N(k) === N(x))]).filter(Boolean));
        const whole = Object.keys(stands).filter(k => want.has(stands[k]));
        const seen = new Set(whole.map(N));
        codes = whole.concat(codes.filter(x => !seen.has(N(x))));
      }
    }
    const layout = c.layout || null;
    const got = SK.layouts.idsFor(layout, codes, ev, market);
    const byLabel = SK.layouts.idsForLabels(layout, labels);
    const ids = layout ? layout.sections.map(s => s[0]).filter(id => got.ids.includes(id) || byLabel.includes(id)) : [];
    const problem = SK.layouts.filterProblem(market, ids, layout, got.missing);
    return Object.assign(out, { codes, ids, missing: got.missing, labels, filter: !problem, problem });
  }

  /* what a stored scan keeps of its scope (T7), null for Everything */
  function scopeRecord(resolved) {
    if (!resolved || resolved.kind === 'all' || !resolved.codes) return null;
    return { kind: resolved.kind, codes: resolved.codes.slice(0, MAX_CODES), ids: (resolved.ids || []).map(String).slice(0, MAX_CODES) };
  }

  /* "Sectors with listings: E106, E107", "Everything" */
  function scopeText(resolved) {
    const r = resolved || { kind: 'all' };
    if (r.kind === 'all' || !r.codes) return SCOPE_LABELS.all;
    const list = r.codes.length > 6 ? `${r.codes.slice(0, 6).join(', ')} +${r.codes.length - 6}` : r.codes.join(', ');
    return `${SCOPE_LABELS[r.kind] || r.kind}${list ? ': ' + list : ''}`;
  }

  /* Is a read row in the scope? By its section ID (k) against the scope's
   * ids; otherwise (no ID: viagogo's card without one, k 'name:<label>';
   * or an ID the scope doesn't hold, as on a page loaded whole because the
   * layout isn't known, T8) by its section name, only when that name maps
   * to a scope sector (plan risk 18). scope: { ids, codes } or null
   * (Everything). */
  function inScope(row, scope, ev, market) {
    if (!scope || !scope.codes) return true;
    const k = String((row && row.k) || '');
    if (/^\d+$/.test(k) && (scope.ids || []).map(String).includes(k)) return true;
    const label = (row && (row.label || row.section)) || (k.startsWith('name:') ? k.slice(5) : '');
    const codes = ev ? SK.layouts.codesOfName(ev, label, market) : null;
    const want = new Set((scope.codes || []).map(N));
    return !!codes && codes.some(x => want.has(N(x)));
  }

  /* D23: does a scan with this scope cover the whole of the event's? A
   * scan of Everything covers any; a scoped one only a scope it holds
   * every section of (by ids; by codes when the event's has no ids). */
  function covers(scanScope, eventScope) {
    if (!scanScope || !scanScope.codes) return true;
    if (!eventScope || !eventScope.codes) return false;
    const ids = new Set((scanScope.ids || []).map(String));
    if ((eventScope.ids || []).length) return eventScope.ids.every(id => ids.has(String(id)));
    const codes = new Set((scanScope.codes || []).map(N));
    return eventScope.codes.length > 0 && eventScope.codes.every(x => codes.has(N(x)));
  }

  /* ---------------- the schedule (D3, D27) ----------------------------- */

  const keyOf = (market, id) => `${market}:${id}`;

  const setOf = v => (v instanceof Set ? v : new Set(v || []));

  /* The scans that are due, most overdue first (never scanned first of
   * all). Upcoming events only: not cancelled, not over at their venue,
   * not left out, scanned at all (minutesOf > 0), with a viagogo id or,
   * on a PC with StubHub on, a StubHub one. Each (market, id) is an item,
   * and only one someone has scanned by hand (D35: in opts.enrolled; no
   * set, nothing is due).
   *   events     the mirror's events (a list or { key: event })
   *   venues     { id: venue } (an event's venue for "over", unless it has
   *              its own ev.venue)
   *   lastStored { 'viagogo:<id>': time }: the newest stored scan that
   *              resets the timer (scheduled, or by hand covering the
   *              whole scope, D23)
   *   team       the team settings (listScanMin)
   *   opts       { stubhub: this PC reads StubHub, leftOut: Set of event
   *              keys, enrolled: Set of 'market:id' (vg_scan_enrolled) }
   * -> [{ eventKey, market, platformId, every, dueAt, overdueBy, never }] */
  function plan(events, venues, lastStored, team, now, opts) {
    const t = now === undefined ? Date.now() : now;
    const o = opts || {};
    const left = setOf(o.leftOut);
    const enrolled = setOf(o.enrolled);
    const last = lastStored || {};
    const vs = venues || {};
    const out = [];
    const taken = new Set();
    for (const ev of listOf(events)) {
      if (!ev || !ev.key || ev.status === 'cancelled' || left.has(ev.key)) continue;
      const venue = ev.venue || (ev.venueId ? (Array.isArray(vs) ? vs.find(v => v && v.id === ev.venueId) : vs[ev.venueId]) : null) || null;
      if (SK.events.isOver(ev, venue, t)) continue;
      const every = minutesOf(ev, team);
      if (!every) continue;
      const pairs = SK.events.vgIdsOf(ev).map(id => ['viagogo', id])
        .concat(o.stubhub ? SK.events.shIdsOf(ev).map(id => ['stubhub', id]) : []);
      for (const [market, platformId] of pairs) {
        const k = keyOf(market, platformId);
        if (taken.has(k) || !enrolled.has(k)) continue;
        taken.add(k);
        const at = Number(last[k]) || 0;
        const dueAt = at ? at + every * 60000 : t;
        if (dueAt > t) continue;
        out.push({ eventKey: ev.key, market, platformId, every, dueAt, overdueBy: t - dueAt, never: !at });
      }
    }
    return out.sort((a, b) => (b.never - a.never) || (b.overdueBy - a.overdueBy) || a.eventKey.localeCompare(b.eventKey) || a.platformId.localeCompare(b.platformId));
  }

  /* When an event's next scan is due on a market (for the status and the
   * drawer): its last stored scan plus its interval; 0 when never scanned
   * (due now), null when it is not scanned at all */
  function nextDue(ev, market, platformId, lastStored, team) {
    const every = minutesOf(ev, team);
    if (!every) return null;
    const at = Number((lastStored || {})[keyOf(market, platformId)]) || 0;
    return at ? at + every * 60000 : 0;
  }

  /* An event page's place in the schedule, for the status, popup, drawer
   * and app -> { state, at }
   *   off    the event is not scanned at all (its interval, or the team's)
   *   first  waiting for its first scan by hand (D35)
   *   due    due now (at: since when; 0: no scan resets its timer yet)
   *   later  next due at `at`
   *   enrolled  a Set (or list) of 'market:id' */
  function scheduleOf(ev, market, platformId, lastStored, team, enrolled, now) {
    const t = now === undefined ? Date.now() : now;
    const at = nextDue(ev, market, platformId, lastStored, team);
    if (at === null) return { state: 'off', at: null };
    if (!setOf(enrolled).has(keyOf(market, platformId))) return { state: 'first', at: null };
    return at > t ? { state: 'later', at } : { state: 'due', at };
  }

  SK.listScan = {
    SCOPES, SCOPE_LABELS, EVERY_CHOICES, DEFAULT_MIN, MIN_EVERY, MAX_EVERY, WHY, NO_FILTER,
    everyOf, settingOf, settingValue, teamMinutes, minutesOf, everyText,
    standsOf, listingsOn, listedSectors,
    resolve, scopeRecord, scopeText, inScope, covers,
    keyOf, plan, nextDue, scheduleOf
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
