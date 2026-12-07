/* ------------------------------------------------------------------
 * Seat Tracker - section names (docs/plans/stubhub.md, phase 1)
 *
 * The marketplaces name a venue's sections their own way: viagogo "E106",
 * "Parkett", "Shortside Lower 016"; StubHub (from phase 2) differently
 * again. Each venue has one list of those names, shared by the team
 * (schema.sql section_names), saying what each name is on our map:
 *   - one sector                       codes ['E106']
 *   - several: a tribune               codes ['Parkett Links', 'Parkett Mitte', 'Parkett Rechts']
 *   - not mapped yet                   codes []
 *   - Not a section (parking, a package) how 'off'
 * An event with no venue has a list of its own, and an event can override a
 * venue's name (a row with its event key).
 *
 * Names keep codes, not sector ids: a ticket site's sectors, a venue's
 * sections and the app's drawing share codes, so one row serves every event
 * at the venue. A code is found on an event's sectors folded (SK.util.normKey).
 *
 * A new name is matched by today's rules (match) and never guessed: one
 * certain sector, else it stays not mapped. A name that looks like several
 * sectors ("210" over "210 RIGHT P" and "210 LEFT K", "Parkett" over its
 * three) or like one by its digits alone is a suggestion a person Accepts.
 *
 * Pure: no chrome.* and no DOM. Shared with the app (sync-core). Exposed
 * as SK.names.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const MARKETS = ['viagogo', 'stubhub'];
  const MARKET_LABELS = { viagogo: 'viagogo', stubhub: 'StubHub' };
  const HOWS = ['auto', 'picked', 'off'];
  const MAX_CODES = 60;
  const N = s => SK.util.normKey(s);
  const listOf = x => (Array.isArray(x) ? x : Object.values(x || {}));
  const marketLabel = m => MARKET_LABELS[m] || String(m || '');

  /* ---------------- the key of a name ------------------------------- *
   * Accents off, letters and digits only, upper case: "Parkett links",
   * "PARKETT-LINKS" and "Parkétt Links" are one name. schema.sql name_key()
   * is the same rule, with the same two strings (tests/names.test.js holds
   * them together): ß is ss first, then each letter of FOLD_FROM is the one
   * of FOLD_TO at its place, then anything not A-Z, a-z or 0-9 goes. */
  const FOLD_FROM = 'ÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜÝàáâãäåçèéêëìíîïñòóôõöøùúûüýÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĴĵĶķĹĺĻļĽľĿŀŁłŃńŅņŇňŌōŎŏŐőŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽžƀƚƠơƯưǍǎǏǐǑǒǓǔǕǖǗǘǙǚǛǜǞǟǠǡǦǧǨǩǪǫǬǭǰǴǵǸǹǺǻȀȁȂȃȄȅȆȇȈȉȊȋȌȍȎȏȐȑȒȓȔȕȖȗȘșȚțȞȟȦȧȨȩȪȫȬȭȮȯȰȱȲȳ';
  const FOLD_TO = 'AAAAAACEEEEIIIINOOOOOOUUUUYaaaaaaceeeeiiiinoooooouuuuyyAaAaAaCcCcCcCcDdDdEeEeEeEeEeGgGgGgGgHhHhIiIiIiIiIiJjKkLlLlLlLlLlNnNnNnOoOoOoRrRrRrSsSsSsSsTtTtTtUuUuUuUuUuUuWwYyYZzZzZzblOoUuAaIiOoUuUuUuUuUuAaAaGgKkOoOojGgNnAaAaAaEeEeIiIiOoOoRrRrUuUuSsTtHhAaEeOoOoOoOoYy';
  const FOLD = new Map([...FOLD_FROM].map((c, i) => [c, FOLD_TO[i]]));

  function keyOf(text) {
    const s = String(text == null ? '' : text).replace(/ß/g, 'ss').replace(/ẞ/g, 'SS');
    let out = '';
    for (const c of s) out += FOLD.get(c) || c;
    return out.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  }

  /* ---------------- rows -------------------------------------------- */

  const time = v => (v ? Date.parse(v) || 0 : 0);
  /* codes as stored: trimmed, no empty ones, each once (folded), 60 at most */
  function cleanCodes(codes) {
    const out = [];
    const seen = new Set();
    for (const c of Array.isArray(codes) ? codes : []) {
      const code = String(c == null ? '' : c).trim();
      if (!code || !N(code) || seen.has(N(code))) continue;
      seen.add(N(code));
      out.push(code);
    }
    return out.slice(0, MAX_CODES);
  }

  /* a section_names row -> the shape both clients use */
  function fromRow(r) {
    r = r || {};
    const how = HOWS.includes(r.how) ? r.how : 'auto';
    return {
      id: r.id === null || r.id === undefined ? '' : String(r.id),
      venueId: r.venue_id || null, eventKey: r.event_key || null,
      market: MARKETS.includes(r.market) ? r.market : 'viagogo',
      key: r.name_key || keyOf(r.label), label: String(r.label || r.name_key || ''),
      platformId: String(r.platform_id || ''),
      codes: how === 'off' ? [] : cleanCodes(r.codes), how,
      firstSeen: time(r.first_seen), lastSeen: time(r.last_seen),
      updatedBy: r.updated_by || null, updatedAt: time(r.updated_at)
    };
  }

  /* ---------------- which list an event reads ---------------------- */

  /* where an event's new names go: its venue's list, else its own */
  const scopeOf = ev => (ev && ev.venueId ? { venueId: ev.venueId, eventKey: null } : { venueId: null, eventKey: ev ? ev.key : null });

  /* the rows that apply to an event: its venue's and its own (overrides) */
  function rowsFor(ev, rows) {
    if (!ev) return [];
    return listOf(rows).filter(r => r && ((r.eventKey && r.eventKey === ev.key) || (!r.eventKey && ev.venueId && r.venueId === ev.venueId)));
  }

  /* Each event gets its names (ev.names: the rows that apply to it), as
   * SK.events.withVenues gives it its venue. Both mirrors call this once they
   * have read events and names. Mutates, and returns the same events. */
  function attach(events, rows) {
    const all = listOf(rows);
    const byVenue = new Map();
    const byEvent = new Map();
    for (const r of all) {
      if (!r) continue;
      if (r.eventKey) (byEvent.get(r.eventKey) || byEvent.set(r.eventKey, []).get(r.eventKey)).push(r);
      else if (r.venueId) (byVenue.get(r.venueId) || byVenue.set(r.venueId, []).get(r.venueId)).push(r);
    }
    for (const ev of listOf(events)) {
      if (!ev) continue;
      ev.names = [].concat((ev.venueId && byVenue.get(ev.venueId)) || [], byEvent.get(ev.key) || []);
    }
    return events;
  }

  /* One market's list for an event -> { [key]: row }: the event's own row
   * over its venue's. rows: the event's (ev.names) or everyone's. */
  function listFor(ev, rows, market) {
    const out = {};
    const mine = rowsFor(ev, rows === undefined ? ev && ev.names : rows).filter(r => r.market === (market || 'viagogo'));
    for (const r of mine) if (!r.eventKey) out[r.key] = r;
    for (const r of mine) if (r.eventKey) out[r.key] = r;
    return out;
  }

  /* the row a name has on an event (its own, else its venue's), or null */
  function find(ev, label, market) {
    const k = keyOf(label);
    return (k && listFor(ev, undefined, market)[k]) || null;
  }

  /* the sectors of an event that codes name, in the codes' order */
  function sectorsIn(codes, sectors) {
    const out = [];
    for (const c of codes || []) {
      const s = (sectors || []).find(x => N(x.code) === N(c));
      if (s && !out.includes(s)) out.push(s);
    }
    return out;
  }

  /* What a name is on an event, from the list alone:
   *   { how: 'off' }                                  Not a section
   *   { how: 'one', codes: [code], row }              one sector of the event
   *   { how: 'zone', codes: [code…], row }            a tribune: several
   * or null: not in the list, not mapped, or its codes are on none of the
   * event's sectors (today's rules decide then). Codes are the event's own
   * spelling of them. */
  function resolve(ev, label, market) {
    const row = find(ev, label, market);
    if (!row) return null;
    if (row.how === 'off') return { how: 'off', codes: [], row };
    const on = sectorsIn(row.codes, ev.sectors || []).map(s => s.code);
    if (!on.length) return null;
    return { how: row.codes.length > 1 ? 'zone' : 'one', codes: on, row };
  }

  /* ---------------- matching a new name (today's rules) ------------- *
   * SK.resolveSector (id, code, name, the site's own aliases, one ending or
   * beginning with it), then Face value's rules (core/face.js match): the
   * name with its stand words taken off, its core (the word with digits, a
   * lone letter in front joined on: "E 101" -> E101) narrowed by its side
   * words (LEFT / LEVO / LIJEVO all read L).
   *   certain    -> { codes: [code], how: 'matched' }
   *   a look-alike -> { codes, how: 'suggest' }: several sectors with its
   *              core, one whose side words do not fit, one by its digits
   *              alone ("103" may be N103 or S103), or a tribune: the
   *              sectors whose words start with the name's ("Parkett")
   *   nothing    -> { codes: [], how: '' } */
  const NOISE = /\b(TRIBINA|TRIBINE|TRIBUNA|TRIBUNE|STAND|SECTOR|SECTION|SEKTOR|SEKTORI|BLOCK|BLOK|ZONE|ZONA|AREA)\b/g;
  const NOISE_WORDS = new Set(['TRIBINA', 'TRIBINE', 'TRIBUNA', 'TRIBUNE', 'STAND', 'SECTOR', 'SECTION', 'SEKTOR', 'SEKTORI', 'BLOCK', 'BLOK', 'ZONE', 'ZONA', 'AREA', 'THE', 'OF']);
  const SIDE = {
    LEFT: 'L', LEVO: 'L', LEVA: 'L', LEVI: 'L', LIJEVO: 'L', LIJEVA: 'L', MAJTAS: 'L', LINKS: 'L',
    RIGHT: 'R', DESNO: 'R', DESNA: 'R', DESNI: 'R', DJATHTAS: 'R', RECHTS: 'R',
    UPPER: 'U', TOP: 'U', GORNJA: 'U', GORNJI: 'U', SIPER: 'U',
    LOWER: 'D', BOTTOM: 'D', DONJA: 'D', DONJI: 'D', POSHTE: 'D',
    NORTH: 'N', SEVER: 'N', VERI: 'N', SOUTH: 'S', JUG: 'S', EAST: 'E', ISTOK: 'E', LINDJE: 'E', WEST: 'W', ZAPAD: 'W', PERENDIM: 'W'
  };
  const words = s => keyWords(s).filter(w => !NOISE_WORDS.has(w));
  const keyWords = s => String(s == null ? '' : s).replace(/ß/g, 'ss').split('').map(c => FOLD.get(c) || c).join('')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const bare = s => keyWords(s).join(' ').replace(NOISE, ' ').replace(/[^A-Z0-9]/g, '');

  function parts(label) {
    const ws = words(label);
    const joined = [];
    for (let i = 0; i < ws.length; i++) {
      if (/^[A-Z]{1,2}$/.test(ws[i]) && /^\d+$/.test(ws[i + 1] || '') && !SIDE[ws[i]]) { joined.push(ws[i] + ws[i + 1]); i++; }
      else joined.push(ws[i]);
    }
    const at = joined.findIndex(w => /\d/.test(w));
    const core = at < 0 ? '' : joined[at].replace(/^([A-Z]*)0+(\d)/, '$1$2');
    const extra = joined.filter((w, i) => i !== at).map(w => SIDE[w] || w);
    return { core, digits: core.replace(/\D/g, ''), extra };
  }

  function match(label, sectors, site) {
    const list = listOf(sectors).filter(s => s && N(s.code));
    const none = { codes: [], how: '' };
    if (!keyOf(label) || !list.length) return none;
    const one = s => ({ codes: [s.code], how: 'matched' });
    const suggest = xs => ({ codes: xs.slice(0, MAX_CODES).map(s => s.code), how: 'suggest' });

    const hit = SK.resolveSector ? SK.resolveSector(site || null, label, list) : {};
    if (hit.sector) return one(hit.sector);
    const b = bare(label);
    if (b) {
      const same = list.filter(s => bare(s.code) === b);
      if (same.length === 1) return one(same[0]);
    }

    const want = parts(label);
    if (want.core) {
      const all = list.map(s => ({ s, p: parts(s.code) }));
      let cand = all.filter(c => c.p.core === want.core);
      if (cand.length) {
        let fits = !want.extra.length;
        if (want.extra.length) {
          const narrow = cand.filter(c => want.extra.every(w => c.p.extra.includes(w)));
          if (narrow.length) { cand = narrow; fits = true; }
        }
        return cand.length === 1 && fits ? one(cand[0].s) : suggest(cand.map(c => c.s));
      }
      const byDigits = all.filter(c => c.p.digits && c.p.digits === want.digits);
      return byDigits.length === 1 ? suggest([byDigits[0].s]) : none;
    }

    /* a tribune: every sector whose words start with the name's words */
    const head = words(label);
    if (!head.length) return none;
    const starts = list.filter(s => {
      const w = words(s.code);
      return w.length > head.length && head.every((x, i) => w[i] === x);
    });
    return starts.length > 1 ? suggest(starts) : none;
  }

  /* ---------------- words -------------------------------------------- */

  /* "Parkett Links, Mitte, Rechts": codes that begin with the same words say
   * them once (D5) */
  function codesText(codes) {
    const list = (codes || []).map(String);
    if (list.length < 2) return list.join('');
    const split = list.map(c => c.trim().split(/\s+/));
    let n = 0;
    while (split.every(w => w.length > n + 1 && w[n].toUpperCase() === split[0][n].toUpperCase())) n++;
    return list.map((c, i) => (i && n ? split[i].slice(n).join(' ') : c)).join(', ');
  }

  /* "Parkett (Parkett Links, Mitte, Rechts)" */
  const zoneText = (label, codes) => `${label} (${codesText(codes)})`;

  /* ---------------- names a scan saw -------------------------------- */

  /* the section names a stored scan's summary (SK.market.scanSummary) or a
   * daily record's (SK.market.dayOf) holds -> [{ label, platformId, listings }] */
  function namesOfSummary(summary) {
    const out = new Map();
    const add = (key, x) => {
      const label = String((x && x.label) || (String(key).startsWith('name:') ? String(key).slice(5) : '')).trim();
      const k = keyOf(label);
      if (!k) return;
      const was = out.get(k);
      const listings = Number(x && (x.listings !== undefined ? x.listings : (x.last || [])[0])) || 0;
      const platformId = /^\d+$/.test(String(key)) ? String(key) : '';
      if (was) { was.listings = Math.max(was.listings, listings); if (!was.platformId) was.platformId = platformId; }
      else out.set(k, { label, platformId, listings });
    };
    if (summary && summary.sections) for (const [key, x] of Object.entries(summary.sections)) add(key, x);
    if (summary && summary.kinds) for (const k of Object.values(summary.kinds)) for (const [key, x] of Object.entries((k && k.sections) || {})) add(key, x);
    return [...out.values()];
  }

  /* The names a stored scan adds to an event's list (D2, D3, D4): each name
   * not in it yet, matched by today's rules or left not mapped, plus each one
   * still not mapped by itself that today's rules now match certainly (its
   * sectors arrived). Nothing is removed, and a name a person mapped is never
   * changed. seen: [{ label, platformId }] -> rows for add_section_names */
  function addSeen(ev, seen, market, now) {
    const list = listFor(ev, undefined, market);
    const sectors = (ev && ev.sectors) || [];
    const out = [];
    const done = new Set();
    for (const x of seen || []) {
      const label = String((x && x.label) || '').trim().slice(0, 120);
      const k = keyOf(label);
      if (!k || done.has(k)) continue;
      done.add(k);
      const was = list[k];
      const m = match(label, sectors, ev && ev.site);
      const codes = m.how === 'matched' ? m.codes : [];
      const stale = was && now && now - (was.lastSeen || 0) > 24 * 3600e3;
      if (was && !(was.how === 'auto' && !was.codes.length && codes.length) && !stale && !(x.platformId && !was.platformId)) continue;
      out.push({ label, platform_id: String((x && x.platformId) || '').slice(0, 40), codes, how: 'auto' });
    }
    return out;
  }

  /* ---------------- the Sections check (D8) ------------------------- *
   * ev: an event with its sectors and names (attach). scans: { viagogo:
   * summary, stubhub: summary } (the newest stored scan of each, or the
   * drawer's live one), for listings counts. ->
   *   sectors   one per map sector: { code, name, names: { viagogo: [{ label,
   *             listings }], stubhub: [] }, listings: { viagogo, stubhub } }
   *   unmapped  names not mapped: { market, key, label, row, suggestion, listings }
   *   zones     tribune names: { market, key, label, codes, text, listings, row }
   *   off       names marked Not a section: { market, key, label, row }
   *   unsold    the map sectors no platform names
   *   counts    { viagogo, stubhub }: names not mapped
   *   noSectors the event has no sectors (no ticket-site list, no venue sections) */
  function checkOf(ev, scans) {
    const sectors = ((ev && ev.sectors) || []).filter(s => s && N(s.code));
    const out = {
      sectors: sectors.map(s => ({ code: s.code, name: s.name || s.code, names: { viagogo: [], stubhub: [] }, listings: { viagogo: 0, stubhub: 0 } })),
      unmapped: [], zones: [], off: [], unsold: [], counts: { viagogo: 0, stubhub: 0 }, noSectors: !sectors.length
    };
    const byCode = new Map(out.sectors.map(s => [N(s.code), s]));
    const covered = new Set();
    for (const market of MARKETS) {
      const seen = new Map();
      for (const x of namesOfSummary(scans && scans[market])) seen.set(keyOf(x.label), x);
      const list = listFor(ev, undefined, market);
      const keys = new Set([...Object.keys(list), ...seen.keys()]);
      for (const key of keys) {
        const row = list[key] || null;
        const label = row ? row.label : seen.get(key).label;
        const listings = seen.has(key) ? seen.get(key).listings : 0;
        const r = resolve(ev, label, market);
        if (r && r.how === 'off') { out.off.push({ market, key, label, row }); continue; }
        let codes = r ? r.codes : null;
        let how = r ? r.how : '';
        if (!r) {
          const m = match(label, sectors, ev && ev.site);
          if (m.how === 'matched') { codes = m.codes; how = 'one'; }
          else {
            out.unmapped.push({ market, key, label, row, listings, suggestion: m.how === 'suggest' ? { codes: m.codes, text: m.codes.length > 1 ? codesText(m.codes) : m.codes[0] } : null });
            out.counts[market]++;
            continue;
          }
        }
        if (how === 'zone') {
          out.zones.push({ market, key, label, codes, text: zoneText(label, codes), listings, row });
          for (const c of codes) covered.add(N(c));
          continue;
        }
        const s = byCode.get(N(codes[0]));
        if (!s) continue;
        s.names[market].push({ label, listings, row });
        s.listings[market] += listings;
        covered.add(N(codes[0]));
      }
    }
    out.unsold = out.sectors.filter(s => !covered.has(N(s.code))).map(s => s.code);
    const byLabel = (a, b) => a.label.localeCompare(b.label, 'en', { numeric: true });
    out.unmapped.sort((a, b) => b.listings - a.listings || byLabel(a, b));
    out.zones.sort(byLabel);
    out.off.sort(byLabel);
    return out;
  }

  /* "3 viagogo names not mapped" ('' when none), from checkOf's counts */
  function warningOf(counts) {
    const parts = MARKETS.filter(m => counts && counts[m] > 0)
      .map(m => `${counts[m]} ${marketLabel(m)} ${counts[m] === 1 ? 'name' : 'names'}`);
    return parts.length ? `${parts.join(' and ')} not mapped` : '';
  }

  /* D9: the venue's sections from the names, when it has none: each name
   * with listings or in the list, not marked Not a section, in a natural
   * order -> [{ code, name }] */
  function sectionsFromNames(check) {
    const out = [];
    const seen = new Set();
    for (const x of [].concat(check.unmapped, check.sectors.flatMap(s => [].concat(s.names.viagogo, s.names.stubhub)))) {
      const code = String(x.label || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!N(code) || seen.has(N(code))) continue;
      seen.add(N(code));
      out.push({ code, name: '' });
    }
    return out.sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
  }

  SK.names = {
    MARKETS, MARKET_LABELS, HOWS, MAX_CODES, FOLD_FROM, FOLD_TO,
    keyOf, cleanCodes, fromRow, marketLabel,
    scopeOf, rowsFor, attach, listFor, find, sectorsIn, resolve,
    parts, match, codesText, zoneText,
    namesOfSummary, addSeen, checkOf, warningOf, sectionsFromNames
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
