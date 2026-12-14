/* ------------------------------------------------------------------
 * Seat Tracker - the marketplaces' section layouts
 * (docs/plans/listing-scans.md D28-D31, T1-T8)
 *
 * A layout is the set of sections a marketplace draws for an event:
 * StubHub's venue configuration, viagogo's map. Every section has an ID
 * there, and the ID belongs to the layout, not to the event or the venue
 * (plan section 2.5): StubHub gives every section new IDs in another
 * configuration of the same hall, viagogo mostly keeps them. The team keeps
 * them in platform_layouts (schema.sql, written through put_layout only).
 *
 * The chain from a sector to the IDs a page is filtered on (T5):
 *   sector code -> (section_names, per venue: SK.names) -> section names
 *   -> (the layout) -> platform section IDs
 * Names are the same across layouts ("Section 104" in both Sphere
 * layouts), so one venue's name list serves all its layouts.
 *
 * layout = { market, layoutId, label, sections: [[id, name, zone, short]] }
 *   sorted by id (shorter first, as numbers), zone: StubHub's zone name,
 *   '' on viagogo (its zone IDs are not stable, plan section 2.5); short:
 *   the name's short name ("Section 104" -> "104", SK.names.shortOf,
 *   docs/plans/sector-short-names.md): the database's when it has it, else
 *   worked out here. What is shown is the short name (display), the name
 *   itself is what matching reads.
 *
 * Pure: no chrome.* and no DOM. Shared with the app (sync-core). Uses
 * SK.names and SK.util. Exposed as SK.layouts.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const MARKETS = ['viagogo', 'stubhub'];
  /* The most section IDs one filtered address takes (spike 1c, T8):
   * viagogo 300 worked (2,515 characters); StubHub 100 worked, 125 gave an
   * empty page. Over that a scan loads everything. */
  const MAX_IDS = { viagogo: 300, stubhub: 100 };
  /* a filter on more than this share of the layout gains nothing (T8) */
  const MOST = 0.7;
  /* what schema.sql put_layout and check_venue take */
  const LIMITS = { sections: 3000, id: 20, name: 120, zone: 60, label: 120, layoutId: 40, code: 40, stand: 40, venueSections: 2000 };

  const N = s => SK.util.normKey(s);
  const K = s => SK.names.keyOf(s);
  const str = (v, n) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const byId = (a, b) => a[0].length - b[0].length || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const marketOf = m => (MARKETS.includes(m) ? m : 'viagogo');
  const shortOf = s => SK.names.shortOf(s);
  /* a section's short name: the one stored with it, else the rule's */
  const shortIn = s => (s[3] !== undefined && s[3] !== null && String(s[3]).trim() ? String(s[3]) : shortOf(s[1]));

  /* ---------------- a layout as stored ------------------------------ */

  /* A short, stable hash of a text (53 bits, cyrb53), as base 36. Not for
   * secrets: it names a viagogo map that shows no number (T3) and tells a
   * PC whether a layout changed since it last sent it. */
  function hashOf(text) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  /* the key of a viagogo map with no number on the page: its section IDs */
  const hashKey = sections => 'h:' + hashOf((sections || []).map(s => s[0]).join(','));

  /* what a layout is, for "did it change": its label and sections, without
   * their short names (sector-short-names.md T3: a PC does not send every
   * layout again because short names came) */
  const sigOf = (sections, label) => hashOf(str(label, LIMITS.label) + '|' + JSON.stringify((sections || []).map(s => [s[0], s[1], s[2]])));

  /* A layout as a page reads it -> the stored shape, or null when it has no
   * section. raw: { market, layoutId, label, sections: [[id, name, zone]] or
   * [{ id | sprite, name | label, zone | zoneName }] }. IDs are digits; a
   * section without one, or there twice, is left out; names and zones are
   * trimmed and cut to what put_layout takes. A viagogo map with no number
   * gets its hash key (T3). */
  function clean(raw) {
    if (!raw) return null;
    const market = marketOf(raw.market);
    const seen = new Set();
    const sections = [];
    for (const s of Array.isArray(raw.sections) ? raw.sections : []) {
      const x = Array.isArray(s) ? { id: s[0], name: s[1], zone: s[2] } : (s || {});
      const id = str(x.id !== undefined ? x.id : x.sprite, 40);
      if (!/^\d{1,20}$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      const name = str(x.name !== undefined ? x.name : x.label, LIMITS.name);
      sections.push([id, name, str(x.zone !== undefined ? x.zone : x.zoneName, LIMITS.zone), shortOf(name)]);
    }
    if (!sections.length) return null;
    sections.sort(byId);
    const cut = sections.slice(0, LIMITS.sections);
    let layoutId = str(raw.layoutId, 80);
    if (!/^[A-Za-z0-9:_-]{1,40}$/.test(layoutId)) layoutId = hashKey(cut);
    const label = str(raw.label, LIMITS.label);
    return { market, layoutId, label, sections: cut, sig: sigOf(cut, label) };
  }

  /* a platform_layouts row -> a layout */
  function fromRow(r) {
    if (!r) return null;
    const sections = Array.isArray(r.sections) ? r.sections.filter(s => Array.isArray(s) && s[0] !== undefined).map(s => [String(s[0]), String(s[1] || ''), String(s[2] || ''), shortIn(s)]) : [];
    return {
      market: marketOf(r.market), layoutId: String(r.layout_id || ''), venueId: r.venue_id || null,
      label: String(r.label || ''), sections, sig: sigOf(sections, r.label), updatedAt: Date.parse(r.updated_at) || 0
    };
  }

  /* what put_layout takes (p_layout): the short names are the database's own */
  const toArg = layout => ({ id: layout.layoutId, label: layout.label || '', sections: layout.sections.map(s => [s[0], s[1], s[2]]) });

  /* ---------------- sectors -> section IDs (T5) --------------------- */

  /* What a platform's section name is on an event: its sector codes, the
   * event's own spelling, [] when it is not mapped, null when it is marked
   * Not a section. The Sections check's rule (SK.names.checkOf): the
   * name's row in the event's list, else today's rules when certain. */
  function codesOfName(ev, label, market) {
    const r = SK.names.resolve(ev, label, market);
    if (r && r.how === 'off') return null;
    if (r) return r.codes;
    const m = SK.names.match(label, (ev && ev.sectors) || [], ev && ev.site);
    return m.how === 'matched' ? m.codes : [];
  }

  /* The layout's sections for some of an event's sectors.
   * codes: sector codes; ev: the event with its sectors and names
   * (SK.names.attach); market: the layout's, unless given.
   * -> { ids (sorted as the layout), missing: the codes no section is for,
   *      byCode: { code: [id] } }
   * A tribune name (one that maps to several sectors) counts for each of
   * them: its listings are in the scope whenever one of its sectors is. */
  function idsFor(layout, codes, ev, market) {
    const want = new Map();
    for (const c of codes || []) if (N(c) && !want.has(N(c))) want.set(N(c), String(c));
    const byCode = {};
    const ids = new Set();
    if (layout && want.size) {
      const mk = market || layout.market;
      const named = new Map();
      for (const [id, name] of layout.sections) {
        const key = K(name);
        if (!key) continue;
        if (!named.has(key)) named.set(key, codesOfName(ev, name, mk));
        for (const code of named.get(key) || []) {
          const w = want.get(N(code));
          if (w === undefined) continue;
          (byCode[w] = byCode[w] || []).push(id);
          ids.add(id);
        }
      }
    }
    const order = layout ? layout.sections.map(s => s[0]).filter(id => ids.has(id)) : [];
    return { ids: order, missing: [...want.values()].filter(c => !byCode[c]), byCode };
  }

  /* The layout's sections named like these labels (a team listing whose
   * section name is not mapped yet, plan section 7 risk 8): by the name or
   * by its short name ("Block A" and "Tribune A" are both A,
   * sector-short-names.md T5) -> [id] */
  function idsForLabels(layout, labels) {
    const keys = new Set();
    for (const l of labels || []) for (const k of [K(l), K(shortOf(l))]) if (k) keys.add(k);
    if (!layout || !keys.size) return [];
    return layout.sections.filter(s => keys.has(K(s[1])) || keys.has(K(shortIn(s)))).map(s => s[0]);
  }

  /* The ID's section name in the layout, '' when it has none */
  function nameOf(layout, id) {
    const s = layout && layout.sections.find(x => x[0] === String(id));
    return s ? s[1] : '';
  }

  /* ---------------- filling a venue from a layout (D31) ------------- */

  /* The sections a venue lacks, from a layout: one per short name the venue
   * does not have yet (by its code, folded: "Section 104" -> "104", "Floor
   * General Admission" and "General Admission" are one GA, S4), with the
   * zone as its stand (StubHub's "Level 100", never shortened, Q3; none on
   * viagogo), in a natural order. A renamed one (GA, FS, US) has the
   * platform's name as its description (Q2). Existing sections are never
   * changed. -> [{ code, name, stand? }] */
  function fillVenue(venue, layout) {
    const have = new Set(((venue && venue.sections) || []).map(s => N(s && s.code)).filter(Boolean));
    const out = [];
    if (!layout) return out;
    const room = LIMITS.venueSections - have.size;
    const made = new Map();
    for (const s of layout.sections) {
      const code = shortIn(s);
      const name = SK.names.renamedOf(s[1]) ? str(s[1], 80) : '';
      const stand = str(s[2], LIMITS.stand);
      const was = made.get(N(code));
      if (was) { if (!was.name && name) was.name = name; if (!was.stand && stand) was.stand = stand; continue; }
      if (!N(code) || have.has(N(code))) continue;
      have.add(N(code));
      const row = Object.assign({ code, name }, stand ? { stand } : {});
      made.set(N(code), row);
      out.push(row);
    }
    out.sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
    return out.slice(0, Math.max(0, room));
  }

  /* ---------------- Shorten names (sector-short-names.md S9, T8) ----- */

  /* A venue's codes the rule would change, from this PC's copy, with no
   * call: whether to offer Shorten names. The database's preview
   * (rename_venue_sections) says what merges and what moves.
   * -> [{ from, to }] */
  function toShorten(venue) {
    return ((venue && venue.sections) || []).map(s => String((s && s.code) || '').trim()).filter(Boolean)
      .map(from => ({ from, to: shortOf(from) })).filter(p => N(p.to) && p.to !== p.from);
  }

  const MOVES = [['lots', 'lot'], ['tickets', 'ticket'], ['listings', 'listing'], ['sales', 'sale'], ['lastSales', 'last sale'],
    ['prices', 'price'], ['scans', 'sector scan'], ['requests', 'request'], ['scopes', 'picked scan scope'],
    ['remembered', 'remembered listing pick'], ['names', 'section name']];

  /* The preview in words, for the popup and the app alike.
   * answer: rename_venue_sections' -> { lines: ['Section 101 → 101',
   *   'General Admission → GA (merges)'], moves, note } */
  function shortenText(answer) {
    const a = answer || {};
    const c = a.counts || {};
    const moved = MOVES.filter(([k]) => Number(c[k]) > 0).map(([k, w]) => SK.util.plural(Number(c[k]), w));
    const on = Number(c.events) > 0 ? ` on ${SK.util.plural(Number(c.events), 'hand-made event')} at it` : '';
    return {
      lines: (Array.isArray(a.pairs) ? a.pairs : []).map(p => `${p.from} → ${p.to}${p.merge ? ' (merges)' : ''}`),
      moves: moved.length ? `Moves with them${on}: ${moved.join(', ')}.` : 'Nothing on the venue\'s events uses these codes yet.',
      note: 'Lots, listings, sales, prices and requests of this venue\'s hand-made events move with their sector. ' +
        'Where codes merge, the one that stays keeps its description, stand and price.'
    };
  }

  /* ---------------- addresses ----------------------------------------- */

  const ADDRESS = {
    viagogo: {
      clean: id => `https://www.viagogo.com/E-${id}?quantity=0`,
      key: 'sections',
      filters: loc => (SK.viagogo ? SK.viagogo.listFilters(loc) : []),
      /* the map's own pick of a zone goes with its sections */
      partOf: key => key === 'sections' || key === 'ticketClasses'
    },
    stubhub: {
      clean: id => `https://www.stubhub.ie/event/${id}/?priceWithFees=false`,
      key: 'sid',
      filters: loc => (SK.stubhub ? SK.stubhub.listFilters(loc) : []),
      partOf: key => key === 'sid'
    }
  };

  /* The address that opens an event's page filtered on these sections
   * (D28): viagogo ?quantity=0&sections=a,b, StubHub
   * ?priceWithFees=false&sid=a,b; no ids, the clean page. '' for an event
   * id that is not one. The commas stay as they are: the sites take them
   * so, and the address stays short (T8). */
  function filterUrl(market, eventId, ids) {
    const a = ADDRESS[marketOf(market)];
    const id = String(eventId || '');
    if (!/^\d{5,}$/.test(id)) return '';
    const list = (ids || []).map(String).filter(x => /^\d{1,20}$/.test(x));
    return a.clean(id) + (list.length ? `&${a.key}=${list.join(',')}` : '');
  }

  /* The section IDs an address filters on, and whether any other filter is
   * on (price, quantity, ticket type: D32 stores only a filter on map
   * sectors alone) -> { ids, other } */
  function filterOf(market, loc) {
    const a = ADDRESS[marketOf(market)];
    const ids = [];
    let other = false;
    for (const f of a.filters(loc)) {
      if (f.key === a.key) {
        for (const x of String(f.value).split(',')) {
          const id = x.trim();
          if (/^\d{1,20}$/.test(id) && !ids.includes(id)) ids.push(id);
        }
      } else if (!a.partOf(f.key)) other = true;
    }
    return { ids, other };
  }

  /* T8: why a filter on these ids would not work, '' when it would.
   * 'no-layout' (the event's layout isn't known yet), 'unmapped' (a sector
   * has no section: missing), 'too-many' (more than the site takes),
   * 'most' (more than 70 % of the layout: no gain), 'none' (no id at all) */
  function filterProblem(market, ids, layout, missing) {
    if (!layout) return 'no-layout';
    if (missing && missing.length) return 'unmapped';
    const n = (ids || []).length;
    if (!n) return 'none';
    if (n > MAX_IDS[marketOf(market)]) return 'too-many';
    if (n > MOST * layout.sections.length) return 'most';
    return '';
  }

  SK.layouts = {
    MARKETS, MAX_IDS, MOST, LIMITS,
    hashOf, hashKey, sigOf, clean, fromRow, toArg,
    codesOfName, idsFor, idsForLabels, nameOf,
    /* short names (core/names.js holds the rule) */
    shortOf, display: n => SK.names.display(n), displayAll: ns => SK.names.displayAll(ns),
    fillVenue, toShorten, shortenText,
    filterUrl, filterOf, filterProblem
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
