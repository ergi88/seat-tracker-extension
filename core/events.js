/* ------------------------------------------------------------------
 * Seat Tracker - events and venues (docs/plans/events-venues.md)
 *
 * An event no longer needs a ticket site. A hand-made event (key 'ev:…',
 * site null) has a type, a venue, a local day and time, a status and the
 * links where it is sold on (viagogo, StubHub); a ticket-site event
 * ('ebileta:2153') has the same fields besides what the site gives it.
 * A venue has its time zone, other spellings and its own section list,
 * which is a hand-made event's sector list.
 *
 * The forms (popup, viagogo drawer, the app) check here first; the
 * database (schema.sql check_event, check_venue) has the last word and
 * says the same things.
 *
 * Pure: no chrome.* and no DOM. Shared with the app (sync-core). Exposed
 * as SK.events.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const DEFAULT_TZ = 'Europe/Tirane';

  /* ---------------- the lists ---------------------------------------- */

  const SPORT = ['home', 'away', 'competition'];
  const KINDS = [
    { key: 'football', label: 'Football', fields: SPORT, builds: true },
    { key: 'basketball', label: 'Basketball', fields: SPORT, builds: true },
    { key: 'sport', label: 'Other sport', fields: SPORT, builds: true },
    { key: 'concert', label: 'Concert', fields: ['artist', 'tour'], builds: true },
    { key: 'festival', label: 'Festival', fields: ['lineup'], builds: false },
    { key: 'theatre', label: 'Theatre / comedy', fields: [], builds: false },
    { key: 'other', label: 'Other', fields: [], builds: false }
  ];
  const FIELD_LABELS = { home: 'Home team', away: 'Away team', competition: 'Competition', artist: 'Artist', tour: 'Tour', lineup: 'Lineup' };
  const STATUSES = [
    { key: 'scheduled', label: 'Scheduled' },
    { key: 'postponed', label: 'Postponed' },
    { key: 'cancelled', label: 'Cancelled' }
  ];
  /* "Bought on": where a lot was bought. 'other' is typed (its text is stored) */
  const SELLERS = [
    { key: 'ticketmaster', label: 'Ticketmaster' },
    { key: 'eventim', label: 'Eventim' },
    { key: 'axs', label: 'AXS' },
    { key: 'seetickets', label: 'See Tickets' },
    { key: 'ebileta', label: 'eBileta' },
    { key: 'efinity', label: 'eFinity' },
    { key: 'posttick', label: 'Posttick' },
    { key: 'official', label: 'Official site (club, artist or venue)' },
    { key: 'other', label: 'Other' }
  ];
  const VENUE_KINDS = [
    { key: 'stadium', label: 'Stadium' },
    { key: 'arena', label: 'Arena' },
    { key: 'theatre', label: 'Theatre' },
    { key: 'club', label: 'Club' },
    { key: 'other', label: 'Other' }
  ];
  const MARKETS = { viagogo: 'viagogo', stubhub: 'StubHub' };
  /* a code's label, or the key itself */
  const labelIn = (list, key) => (list.find(x => x.key === key) || {}).label || '';

  const kindOf = key => KINDS.find(k => k.key === key) || KINDS[KINDS.length - 1];
  const kindLabel = key => kindOf(key).label;
  const statusLabel = key => labelIn(STATUSES, key) || 'Scheduled';
  const venueKindLabel = key => labelIn(VENUE_KINDS, key) || 'Other';
  const fieldLabel = f => FIELD_LABELS[f] || f;

  /* a seller code's label, or the name typed for Other; '' = not said */
  function sellerLabel(value) {
    const v = String(value || '').trim();
    if (!v) return '';
    const known = SELLERS.find(s => s.key === v && s.key !== 'other');
    return known ? (v === 'official' ? 'Official site' : known.label) : v;
  }
  /* what the Bought on select and its Other box store */
  function sellerValue(choice, typed) {
    if (choice === 'other') return String(typed || '').trim().slice(0, 60);
    return SELLERS.some(s => s.key === choice) ? choice : '';
  }
  /* a stored value back into the select and its box */
  function sellerChoice(value) {
    const v = String(value || '').trim();
    if (!v) return { choice: '', typed: '' };
    return SELLERS.some(s => s.key === v && s.key !== 'other') ? { choice: v, typed: '' } : { choice: 'other', typed: v };
  }
  /* the default seller of a new lot: the event's ticket site, else the last one used */
  function sellerDefault(ev, last) {
    const site = String((ev && ev.site) || '').replace(/-.*$/, '');      // ebileta-ks -> ebileta
    if (SELLERS.some(s => s.key === site)) return site;
    return String(last || '');
  }

  const hasSite = ev => !!(ev && ev.site);
  const newKey = () => 'ev:' + SK.util.newId('e');

  /* the kind's own fields, trimmed, empty ones left out (as check_event keeps them) */
  function cleanDetails(kind, details) {
    const out = {};
    const d = details && typeof details === 'object' ? details : {};
    for (const f of kindOf(kind).fields) {
      const v = String(d[f] === null || d[f] === undefined ? '' : d[f]).trim();
      if (v) out[f] = v;
    }
    return out;
  }

  /* The title built from the type's fields: "Albania vs Serbia", "Dua Lipa ·
   * Radical Optimism"; '' when the type builds none or its fields are empty */
  function titleOf(kind, details) {
    const k = kindOf(kind);
    const d = cleanDetails(k.key, details);
    if (!k.builds) return '';
    if (k.fields === SPORT) return d.home && d.away ? `${d.home} vs ${d.away}` : (d.home || d.away || '');
    if (k.key === 'concert') return d.artist ? (d.tour ? `${d.artist} · ${d.tour}` : d.artist) : '';
    return '';
  }

  /* ---------------- links (viagogo, StubHub) ------------------------- */

  const onHost = (host, name) => new RegExp(`(^|\\.)${name}\\.[a-z]{2,3}(\\.[a-z]{2})?$`).test(host);
  /* viagogo's event number: …/E-123456789, ?EventID=123456789 or the number (SK.lastSales.eventIdFrom) */
  function vgIdFrom(text) {
    if (SK.lastSales && SK.lastSales.eventIdFrom) return SK.lastSales.eventIdFrom(text);
    const t = String(text || '').trim();
    const m = /\/E-(\d{5,})/i.exec(t) || /[?&]EventID=(\d{5,})/i.exec(t) || /^(\d{5,})$/.exec(t);
    return m ? m[1] : '';
  }

  /* A pasted link (or a bare event number, when the list says which market)
   * -> { market, id, url } | { error }. The same rules as check_event. */
  function parseLink(text, market) {
    const raw = String(text === null || text === undefined ? '' : text).trim();
    const want = market === 'viagogo' || market === 'stubhub' ? market : '';
    if (!raw) return { error: 'Paste the event page\'s link.' };
    if (/^\d+$/.test(raw)) {
      if (want === 'viagogo') return raw.length >= 5 ? { market: 'viagogo', id: raw, url: '' } : { error: 'A viagogo event number has 5 digits or more.' };
      if (want === 'stubhub') return { market: 'stubhub', id: raw, url: '' };
      return { error: 'Paste the event page\'s link.' };
    }
    if (raw.length > 500) return { error: 'That link is too long.' };
    let u;
    try { u = new URL(raw); } catch (e) { return { error: 'That is not a link.' }; }
    if (u.protocol !== 'https:' || u.username || u.password) return { error: 'Use the https:// link of the event page.' };
    const host = u.hostname.toLowerCase();
    const found = onHost(host, 'viagogo') ? 'viagogo' : onHost(host, 'stubhub') ? 'stubhub' : '';
    if (!found) return { error: 'Only viagogo and StubHub event pages.' };
    if (want && want !== found) return { error: `That is a ${MARKETS[found]} link, not ${MARKETS[want]}.` };
    if (found === 'viagogo') {
      const id = vgIdFrom(raw);
      return id ? { market: 'viagogo', id, url: raw } : { error: 'That viagogo link has no event number (…/E-123456789).' };
    }
    const m = /\/event\/(\d+)/i.exec(u.pathname);
    return { market: 'stubhub', id: m ? m[1] : '', url: raw };
  }

  /* the address to open for a link (one saved by its number alone has none) */
  function linkUrl(link) {
    if (!link) return '';
    if (link.url) return link.url;
    if (!link.id) return '';
    return link.market === 'stubhub' ? `https://www.stubhub.ie/event/${link.id}/` : `https://www.viagogo.com/E-${link.id}`;
  }
  const linksOf = (ev, market) => ((ev && Array.isArray(ev.links)) ? ev.links : []).filter(l => !market || l.market === market);
  const sameLink = (a, b) => a.market === b.market && (a.id ? a.id === b.id : (!b.id && a.url === b.url));

  /* Phase 2 (plan 2.7, 5.2): a viagogo event belongs to the one event whose
   * links hold its number. Whatever carries that number pairs with it, with
   * no guessing. */
  /* the viagogo event numbers an event's links hold */
  const vgIdsOf = ev => [...new Set(linksOf(ev, 'viagogo').map(l => String(l.id || '')).filter(id => /^\d{5,}$/.test(id)))];
  /* the viagogo numbers the form's links name (the ones that read) */
  const formVgIds = form => [...new Set(((form && form.viagogo) || []).map(t => parseLink(t, 'viagogo')).filter(l => !l.error && l.id).map(l => l.id))];
  /* the same for StubHub (docs/plans/stubhub.md phase 2: its scans move with them) */
  const shIdsOf = ev => [...new Set(linksOf(ev, 'stubhub').map(l => String(l.id || '')).filter(id => /^\d{5,}$/.test(id)))];
  const formShIds = form => [...new Set(((form && form.stubhub) || []).map(t => parseLink(t, 'stubhub')).filter(l => !l.error && /^\d{5,}$/.test(String(l.id || ''))).map(l => l.id))];
  /* the numbers of next that prev did not have: what a save links anew
   * (a link taken away moves nothing back) */
  const newVgIds = (prev, next) => { const had = new Set(prev || []); return [...new Set(next || [])].filter(id => !had.has(id)); };

  /* ---------------- days and times ----------------------------------- */

  const pad2 = n => String(n).padStart(2, '0');
  const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const TIME_RE = /^(\d{2}):(\d{2})/;
  const validDay = s => {
    const m = DAY_RE.exec(String(s || ''));
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  };
  const validTime = s => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(s || ''));
    return !!m && +m[1] <= 23 && +m[2] <= 59;
  };

  /* is this a time zone this browser knows? */
  const zoneOk = new Map();
  function validZone(tz) {
    const z = String(tz || '');
    if (!z) return false;
    if (!zoneOk.has(z)) {
      try { new Intl.DateTimeFormat('en-US', { timeZone: z }); zoneOk.set(z, true); } catch (e) { zoneOk.set(z, false); }
    }
    return zoneOk.get(z);
  }

  const formats = new Map();
  /* how far a time zone is ahead of UTC at a moment, in ms */
  function offsetAt(ms, tz) {
    if (!formats.has(tz)) {
      formats.set(tz, new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
      }));
    }
    const p = {};
    for (const x of formats.get(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return asUtc - Math.floor(ms / 1000) * 1000;
  }
  /* a local wall-clock time in a time zone -> ms */
  function zoned(y, mo, d, h, mi, tz) {
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    const first = offsetAt(guess, tz);
    const t = guess - first;
    const second = offsetAt(t, tz);
    return second === first ? t : guess - second;
  }
  const tzOf = venue => (venue && validZone(venue.tz) ? venue.tz : DEFAULT_TZ);
  const venueOfEv = (ev, venue) => (venue !== undefined ? venue : (ev && ev.venue) || null);

  /* When the event starts, as a moment, from its local day and time in the
   * venue's time zone (none: Europe/Tirane). With no time (TBA): the local
   * midnight that starts its day. -> { at, tba } | null (no day) */
  function startsAt(ev, venue) {
    const m = DAY_RE.exec(String((ev && ev.startsOn) || ''));
    if (!m) return null;
    const t = TIME_RE.exec(String((ev && ev.startsTime) || ''));
    const tz = tzOf(venueOfEv(ev, venue));
    return { at: zoned(+m[1], +m[2], +m[3], t ? +t[1] : 0, t ? +t[2] : 0, tz), tba: !t };
  }

  /* over once its local day has ended at the venue */
  function isOver(ev, venue, now) {
    const m = DAY_RE.exec(String((ev && ev.startsOn) || ''));
    if (!m) return false;
    const end = zoned(+m[1], +m[2], +m[3] + 1, 0, 0, tzOf(venueOfEv(ev, venue)));
    return (now === undefined ? Date.now() : now) >= end;
  }

  /* The `date` text written on a hand-made event, so every reader of
   * events.date keeps working (SK.viagogo.parseWhen, SK.util.splitEventTitle,
   * SK.stages.eventTime): "25.03.2027 20:45", or "25.03.2027" with no time. */
  function dateText(ev) {
    const m = DAY_RE.exec(String((ev && ev.startsOn) || ''));
    if (!m) return '';
    const t = TIME_RE.exec(String((ev && ev.startsTime) || ''));
    return `${m[3]}.${m[2]}.${m[1]}${t ? ` ${t[1]}:${t[2]}` : ''}`;
  }

  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* "Thu 25 Mar 2027 · 20:45", "Thu 25 Mar 2027 · time TBA": the venue's local day and time */
  function whenText(ev) {
    const m = DAY_RE.exec(String((ev && ev.startsOn) || ''));
    if (!m) return '';
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    const t = TIME_RE.exec(String((ev && ev.startsTime) || ''));
    return `${WEEKDAYS[d.getUTCDay()]} ${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]} · ${t ? `${t[1]}:${t[2]}` : 'time TBA'}`;
  }

  /* a ticket-site event's day and time, from the site's date text and its
   * title (SK.util.splitEventTitle) -> { startsOn, startsTime } | null */
  function whenFromSite(dateTextIn, title) {
    const info = SK.util.splitEventTitle(title || '', { date: dateTextIn || '' });
    if (!validDay(info.date)) return null;
    return { startsOn: info.date, startsTime: validTime(info.time) ? info.time : '' };
  }

  /* ---------------- venues -------------------------------------------- */

  const N = s => SK.util.normKey(s);
  const listOf = x => (Array.isArray(x) ? x : Object.values(x || {}));

  /* A venue's sections, the way a ticket site's sectors look, so the same
   * code reads them (SK.resolveSector, SK.viagogo.sectorFor): the code is
   * the id. -> [{ id, code, name }] */
  function sectionsOf(venue) {
    return ((venue && Array.isArray(venue.sections)) ? venue.sections : [])
      .filter(s => s && String(s.code || '').trim())
      .map(s => ({ id: String(s.code).trim(), code: String(s.code).trim(), name: String(s.name || '').trim() || String(s.code).trim() }));
  }

  /* The sections editor: one per line, "N101" or "N101 · North lower"; a
   * range "N101-N107" (or "A-F") is every section in it; a line of codes
   * with commas is one section each. -> { sections: [{ code, name }], errors } */
  function parseSections(text) {
    const out = [];
    const errors = [];
    const seen = new Set();
    const add = (code, name) => {
      const c = String(code || '').trim().replace(/\s+/g, ' ');
      const nm = String(name || '').trim().replace(/\s+/g, ' ');
      if (!c || !N(c)) return;
      if (c.length > 40 || nm.length > 80) { errors.push(`${c.slice(0, 40)}: too long`); return; }
      if (seen.has(N(c))) { errors.push(`${c} is there twice`); return; }
      seen.add(N(c));
      out.push({ code: c, name: nm });
    };
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const cut = /\s*(?:·|\||\t|\s-\s)\s*/.exec(line);
      const head = cut ? line.slice(0, cut.index) : line;
      const name = cut ? line.slice(cut.index + cut[0].length) : '';
      const range = /^([A-Za-z]*[ ]?)(\d+)\s*[-–]\s*\1?(\d+)$/.exec(head);
      const letters = /^([A-Z])\s*[-–]\s*([A-Z])$/i.exec(head);
      if (range && !name) {
        const from = +range[2], to = +range[3], width = range[2].length;
        if (to < from || to - from > 499) { errors.push(`${head}: not a range of 500 or fewer`); continue; }
        for (let n = from; n <= to; n++) add(range[1] + String(n).padStart(width, '0'), '');
      } else if (letters && !name) {
        const a = letters[1].toUpperCase().charCodeAt(0), b = letters[2].toUpperCase().charCodeAt(0);
        if (b < a) { errors.push(`${head}: not a range`); continue; }
        for (let c = a; c <= b; c++) add(String.fromCharCode(c), '');
      } else if (!name && head.includes(',')) {
        head.split(',').forEach(c => add(c, ''));
      } else add(head, name);
    }
    if (out.length > 2000) errors.push('2000 sections at most');
    return { sections: out, errors };
  }
  /* and back: one line each */
  function sectionsText(list) {
    return (list || []).map(s => (s.name && s.name !== s.code ? `${s.code} · ${s.name}` : s.code)).join('\n');
  }

  /* The venue a site's text names, by its name or another spelling, folded:
   * equal first, then one the text contains (4 letters or more, the longest
   * wins). schema.sql match_venue is the same rule. -> venue | null */
  function matchVenue(text, venues) {
    const k = N(text);
    if (!k) return null;
    let best = null, bestLen = 0, exact = false;
    for (const v of listOf(venues)) {
      for (const n of [v.name].concat(v.aliases || [])) {
        const nk = N(n);
        if (!nk) continue;
        if (nk === k) {
          if (!exact || nk.length > bestLen || (nk.length === bestLen && String(v.id) < String(best.id))) { best = v; bestLen = nk.length; exact = true; }
        } else if (!exact && nk.length >= 4 && k.includes(nk)) {
          if (nk.length > bestLen || (nk.length === bestLen && String(v.id) < String(best.id))) { best = v; bestLen = nk.length; }
        }
      }
    }
    return best;
  }

  /* "Air Albania Stadium · Tirana" */
  const venueLabel = v => (v ? [v.name, v.city].filter(Boolean).join(' · ') : '');

  /* venues a search box finds: by name, city or another spelling */
  function findVenues(query, venues) {
    const q = N(query);
    const all = listOf(venues).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
    if (!q) return all;
    return all.filter(v => [v.name, v.city, v.country].concat(v.aliases || []).some(x => N(x).includes(q)));
  }

  /* Each event gets its venue (ev.venue: the row, or null), and a hand-made
   * one its venue's sections as its sectors. Both mirrors call this once
   * they have read events and venues. Mutates, and returns the same events. */
  function withVenues(events, venues) {
    const byId = {};
    for (const v of listOf(venues)) byId[v.id] = v;
    for (const ev of listOf(events)) {
      if (!ev) continue;
      ev.venue = (ev.venueId && byId[ev.venueId]) || null;
      if (!hasSite(ev)) ev.sectors = sectionsOf(ev.venue);
    }
    return events;
  }

  /* ---------------- checks before saving ----------------------------- */

  const evTag = ev => `#${ev.num || '?'} ${ev.title || ev.key}`;

  /* The New event / Edit event form, checked as the database will check it.
   * fields: { site?, kind, details, title, titleAuto, venueId, startsOn,
   *   startsTime, status, links: [{ market, text } | { market, id, url }],
   *   ticketUrl, faceCurrency, notes, imageUrl }
   * ctx: { events, venues, key (the event being edited), now }
   * -> { errors: [text], warnings: [text], links: [{ market, id, url }], title } */
  function check(fields, ctx) {
    const f = fields || {};
    ctx = ctx || {};
    const errors = [], warnings = [];
    const site = !!f.site;
    const kind = KINDS.some(k => k.key === f.kind) ? f.kind : '';
    if (!kind) errors.push('Pick the type.');
    const details = cleanDetails(kind || 'other', f.details);
    for (const [k, v] of Object.entries(details)) if (v.length > 120) errors.push(`${fieldLabel(k)} is too long (120 at most).`);
    const built = titleOf(kind, details);
    const title = SK.util.to24h(String((f.titleAuto && built) ? built : (f.title || '')).trim());   // a time in it on the 24-hour clock
    const venues = listOf(ctx.venues);
    const venue = f.venueId ? venues.find(v => v.id === f.venueId) || null : null;
    if (!site) {
      if (!title) errors.push('Type the title.');
      if (!f.startsOn) errors.push('Pick the date.');
      if (!f.venueId) errors.push('Pick the venue (+ New venue if it is not there).');
    }
    if (f.venueId && !venue && venues.length) errors.push('That venue is gone: pick it again.');
    if (f.startsOn && !validDay(f.startsOn)) errors.push('That date is not a day.');
    if (f.startsTime && !validTime(f.startsTime)) errors.push('Type the time as 20:45, or leave it empty (TBA).');
    const status = f.status || 'scheduled';
    if (!STATUSES.some(s => s.key === status)) errors.push('Pick the status.');
    const ticketUrl = String(f.ticketUrl || '').trim();
    if (ticketUrl && !/^https?:\/\/[^\s/]+\.[^\s]*$/i.test(ticketUrl)) errors.push('The original ticket link must be a web address (https://…).');
    const cur = String(f.faceCurrency || '').trim().toUpperCase();
    if (cur && !/^[A-Z]{3}$/.test(cur)) errors.push('The face-value currency is a three-letter code (EUR, ALL…).');
    if (String(f.notes || '').length > 2000) errors.push('The notes are too long (2000 at most).');
    const img = imageCheck(f.imageUrl);
    errors.push(...img.errors);
    warnings.push(...img.warnings);
    const imageUrl = img.imageUrl;

    /* links: parsed, the same one once */
    const links = [];
    for (const l of f.links || []) {
      if (!l) continue;
      const p = l.text !== undefined
        ? (String(l.text).trim() ? parseLink(l.text, l.market) : null)
        : (l.id || l.url ? (l.url ? parseLink(l.url, l.market) : parseLink(l.id, l.market)) : null);
      if (!p) continue;
      if (p.error) { errors.push(`${MARKETS[l.market] || 'Link'}: ${p.error}`); continue; }
      if (!links.some(x => sameLink(x, p))) links.push(p);
    }
    if (links.length > 20) errors.push('20 links at most.');

    /* what other events already hold */
    const others = listOf(ctx.events).filter(e => e && e.key !== ctx.key);
    for (const l of links) {
      if (!l.id) continue;
      const on = others.find(e => linksOf(e, l.market).some(x => x.id === l.id));
      if (on) errors.push(`${MARKETS[l.market]} event ${l.id} is already on ${evTag(on)}.`);
    }
    if (f.venueId && validDay(f.startsOn) && status !== 'cancelled') {
      const slot = x => x || 'tba';
      const clash = others.find(e => e.venueId === f.venueId && e.startsOn === f.startsOn && e.status !== 'cancelled'
        && slot(String(e.startsTime || '').slice(0, 5)) === slot(f.startsTime));
      if (clash) {
        errors.push(f.startsTime
          ? `${evTag(clash)} is already at this venue on that day and time.`
          : `${evTag(clash)} is already at this venue on that day with no time set: give one of them a time.`);
      }
    }

    if (!links.some(l => l.market === 'viagogo')) warnings.push('No viagogo link: listings, sales and scans of this event won\'t be matched to it.');
    if (!links.some(l => l.market === 'stubhub')) warnings.push('No StubHub link.');
    if (validDay(f.startsOn) && isOver({ startsOn: f.startsOn }, venue, ctx.now)) warnings.push('This event is over.');
    return { errors, warnings, links, title, details, status, ticketUrl, faceCurrency: cur, imageUrl };
  }
  /* The event's picture (2026-12-23): any picture's address on the web, shown
   * as it is (never copied), checked as schema.sql check_event checks it.
   * One that does not load is the app's to warn of (it tries it); empty: the
   * type's own art. -> { errors, warnings, imageUrl } */
  const IMAGE_URL_MAX = 2000;
  function imageCheck(value) {
    const imageUrl = String(value || '').trim();
    const errors = [], warnings = [];
    if (imageUrl && !/^https?:\/\/[^\s/]+\.[^\s]*$/i.test(imageUrl)) errors.push('The image link must be a web address (https://…).');
    else if (imageUrl.length > IMAGE_URL_MAX) errors.push(`The image link is too long (${IMAGE_URL_MAX} at most).`);
    else if (/^http:/i.test(imageUrl)) warnings.push('The image link is http://: it may not show. Use its https:// address if it has one.');
    return { errors, warnings, imageUrl };
  }

  /* The venue form, checked as check_venue will. -> { errors, warnings, sections } */
  function venueCheck(fields, venues) {
    const f = fields || {};
    const errors = [], warnings = [];
    const name = String(f.name || '').trim();
    const city = String(f.city || '').trim();
    if (!name) errors.push('Type the venue\'s name.');
    if (name.length > 120) errors.push('The name is too long (120 at most).');
    const tz = String(f.tz || '').trim();
    if (!tz) errors.push('Pick the time zone.');
    else if (!validZone(tz)) errors.push(`${tz} is not a time zone (Europe/Tirane, Europe/Berlin…).`);
    if (f.kind && !VENUE_KINDS.some(k => k.key === f.kind)) errors.push('Pick the venue type.');
    const cap = f.capacity === null || f.capacity === undefined || f.capacity === '' ? null : Number(f.capacity);
    if (cap !== null && !(Number.isInteger(cap) && cap > 0)) errors.push('The capacity is a whole number above 0, or empty.');
    const country = String(f.country || '').trim().toUpperCase();
    if (country && !/^[A-Z]{2}$/.test(country)) errors.push('The country is a two-letter code (AL, XK, DE…).');
    let sections = Array.isArray(f.sections) ? f.sections : [];
    if (typeof f.sectionsText === 'string') {
      const p = parseSections(f.sectionsText);
      sections = p.sections;
      errors.push(...p.errors.map(e => `Sections: ${e}.`));
    }
    const others = listOf(venues).filter(v => v && v.id !== f.id);
    const twin = others.find(v => String(v.name || '').trim().toLowerCase() === name.toLowerCase() && String(v.city || '').trim().toLowerCase() === city.toLowerCase());
    if (name && twin) errors.push(`${twin.name}${twin.city ? ' in ' + twin.city : ''} is already a venue.`);
    if (name && !twin) {
      const k = N(name);
      const like = others.find(v => { const o = N(v.name); return o && k && o !== k && (o.includes(k) || k.includes(o)); });
      if (like) warnings.push(`Looks like ${venueLabel(like)}: is it the same venue?`);
    }
    if (!city) warnings.push('No city: the duplicate check reads the city.');
    if (!country) warnings.push('No country.');
    return { errors, warnings, sections, name, city, country, tz };
  }

  /* ---------------- rows (both mirrors map the same way) --------------- */

  const dayOf = v => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v).slice(0, 10) : '');
  /* the event columns added on 2026-12-04, row -> mirror shape (camelCase) */
  function eventFromRow(r) {
    r = r || {};
    return {
      venueId: r.venue_id || null, kind: r.kind || 'other',
      details: r.details && typeof r.details === 'object' && !Array.isArray(r.details) ? r.details : {},
      titleAuto: r.title_auto === true, startsOn: dayOf(r.starts_on), startsTime: r.starts_time ? String(r.starts_time).slice(0, 5) : '',
      status: r.status || 'scheduled', links: Array.isArray(r.links) ? r.links : [],
      ticketUrl: r.ticket_url || '', faceCurrency: r.face_currency || '', notes: r.notes || '',
      stagePin: r.stage_pin || null, pinnedOver: r.pinned_over || null, imageUrl: r.image_url || ''
    };
  }
  /* and back, for the fields given (camelCase -> columns) */
  function eventRow(f) {
    const out = {};
    const has = k => f[k] !== undefined;
    if (has('venueId')) out.venue_id = f.venueId || null;
    if (has('kind')) out.kind = f.kind || 'other';
    if (has('details')) out.details = cleanDetails(f.kind || 'other', f.details);
    if (has('titleAuto')) out.title_auto = !!f.titleAuto;
    if (has('startsOn')) out.starts_on = f.startsOn || null;
    if (has('startsTime')) out.starts_time = f.startsTime || null;
    if (has('status')) out.status = f.status || 'scheduled';
    if (has('links')) out.links = (f.links || []).map(l => ({ market: l.market, id: String(l.id || ''), url: String(l.url || '') }));
    if (has('ticketUrl')) out.ticket_url = String(f.ticketUrl || '').trim();
    if (has('faceCurrency')) out.face_currency = String(f.faceCurrency || '').trim().toUpperCase();
    if (has('notes')) out.notes = String(f.notes || '').trim();
    if (has('stagePin')) out.stage_pin = f.stagePin || null;
    if (has('pinnedOver')) out.pinned_over = f.pinnedOver || null;
    if (has('imageUrl')) out.image_url = String(f.imageUrl || '').trim();
    return out;
  }
  function venueFromRow(r) {
    r = r || {};
    return {
      id: r.id, name: r.name || '', city: r.city || '', country: r.country || '', tz: r.tz || DEFAULT_TZ,
      kind: r.kind || 'other', capacity: r.capacity === null || r.capacity === undefined ? null : Number(r.capacity),
      aliases: Array.isArray(r.aliases) ? r.aliases : [], mapId: r.map_id || '',
      sections: Array.isArray(r.sections) ? r.sections : [], notes: r.notes || '',
      createdBy: r.created_by || null, updatedAt: r.updated_at ? Date.parse(r.updated_at) || 0 : 0
    };
  }
  function venueRow(f) {
    const out = {};
    const has = k => f[k] !== undefined;
    if (has('name')) out.name = String(f.name || '').trim();
    if (has('city')) out.city = String(f.city || '').trim();
    if (has('country')) out.country = String(f.country || '').trim().toUpperCase();
    if (has('tz')) out.tz = String(f.tz || '').trim() || DEFAULT_TZ;
    if (has('kind')) out.kind = f.kind || 'other';
    if (has('capacity')) out.capacity = f.capacity === '' || f.capacity === null ? null : Number(f.capacity);
    if (has('aliases')) {
      const list = Array.isArray(f.aliases) ? f.aliases : String(f.aliases || '').split(/[\n,]/);
      out.aliases = list.map(a => String(a).trim()).filter(Boolean);
    }
    if (has('mapId')) out.map_id = String(f.mapId || '');
    /* a section's stand goes with it (docs/plans/listing-scans.md D6; check_venue keeps it) */
    if (has('sections')) {
      out.sections = (f.sections || []).map(s => {
        const stand = String((s && s.stand) || '').trim();
        return Object.assign({ code: String(s.code).trim(), name: String(s.name || '').trim() }, stand ? { stand } : {});
      });
    }
    if (has('notes')) out.notes = String(f.notes || '').trim();
    return out;
  }

  /* An event as the form edits it (New event: none) */
  function formOf(ev) {
    ev = ev || {};
    const links = linksOf(ev);
    const texts = market => links.filter(l => l.market === market).map(l => l.url || l.id);
    return {
      site: ev.site || null, kind: ev.kind || (ev.site ? 'other' : 'football'), details: Object.assign({}, ev.details || {}),
      title: ev.title || '', titleAuto: ev.key ? !!ev.titleAuto : true,
      venueId: ev.venueId || '', startsOn: ev.startsOn || '', startsTime: ev.startsTime || '',
      status: ev.status || 'scheduled', viagogo: texts('viagogo'), stubhub: texts('stubhub'),
      ticketUrl: ev.ticketUrl || '', faceCurrency: ev.faceCurrency || '', notes: ev.notes || '', imageUrl: ev.imageUrl || ''
    };
  }
  /* what Save sends from the form (formOf's shape): empty links left out */
  const formFields = d => ({
    kind: d.kind, details: cleanDetails(d.kind, d.details), title: d.title || '', titleAuto: !!d.titleAuto,
    venueId: d.venueId || null, startsOn: d.startsOn || '', startsTime: d.startsTime || '', status: d.status || 'scheduled',
    viagogo: (d.viagogo || []).filter(x => String(x).trim()), stubhub: (d.stubhub || []).filter(x => String(x).trim()),
    ticketUrl: d.ticketUrl || '', faceCurrency: d.faceCurrency || '', notes: d.notes || '', imageUrl: d.imageUrl || ''
  });
  /* the form's two link lists as check() takes them */
  const formLinks = form => [].concat(
    (form.viagogo || []).map(text => ({ market: 'viagogo', text })),
    (form.stubhub || []).map(text => ({ market: 'stubhub', text })));

  /* New event filled from a viagogo event (plan 2.7: the drawer's "Create
   * event from this page", Make this an event on a group with no event):
   *   the name     to the title, or to home and away when it reads "A vs B"
   *                (what follows " - " is the competition);
   *   the start    to the day and time, as the page states them (the
   *                venue's local time); viagogo's "06 Oct Tue 20:45" (no
   *                year) is the next such day from now, unless the text names one;
   *   the venue    matched by name or another spelling, else venueName and
   *                venueCity for a new one;
   *   the page     (or the viagogo number) as the viagogo link.
   * info: { name, start, when, venue, vgEventId, url }
   * -> formOf(null) filled, plus { venueName, venueCity } */
  function draftFromViagogo(info, venues, now) {
    const x = info || {};
    const d = formOf(null);
    const name = String(x.name || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const vs = /^(.+?)\s+vs\.?\s+(.+?)(?:\s+[-–|]\s+(.+))?$/i.exec(name);
    if (vs) {
      d.kind = 'football';
      d.details = cleanDetails('football', { home: vs[1], away: vs[2], competition: vs[3] || '' });
      d.titleAuto = true;
      d.title = titleOf('football', d.details);
    } else {
      d.kind = 'other';
      d.details = {};
      d.title = name;
      d.titleAuto = false;
    }
    const iso = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(String(x.start || '').trim());
    if (iso && validDay(iso[1])) {
      d.startsOn = iso[1];
      d.startsTime = iso[2] && validTime(iso[2]) ? iso[2] : '';
    } else if (x.when && SK.viagogo && SK.viagogo.parseWhen) {
      const w = SK.viagogo.parseWhen(x.when);
      if (w.day) {
        const t = new Date(now === undefined ? Date.now() : now);
        const said = /(?:^|\D)(20\d\d)(?!\d)/.exec(String(x.when));
        let y = said ? +said[1] : t.getUTCFullYear();
        if (!said && Date.UTC(y, w.month - 1, w.day) < t.getTime() - 2 * 86400000) y += 1;
        d.startsOn = `${y}-${pad2(w.month)}-${pad2(w.day)}`;
        d.startsTime = w.minutes === null ? '' : `${pad2(Math.floor(w.minutes / 60))}:${pad2(w.minutes % 60)}`;
      }
    }
    const v = matchVenue(x.venue, venues);
    const parts = String(x.venue || '').split(',').map(s => s.trim()).filter(Boolean);
    d.venueId = v ? v.id : '';
    /* the page's own platform: viagogo, or StubHub (its drawer, phase 2) */
    const mk = x.market === 'stubhub' ? 'stubhub' : 'viagogo';
    const page = x.url && !parseLink(x.url, mk).error ? String(x.url) : '';
    const id = String(x.vgEventId || '').replace(/\D/g, '');
    d[mk] = page ? [page] : id.length >= 5 ? [id] : [];
    return Object.assign(d, { venueName: v ? '' : (parts[0] || '').slice(0, 120), venueCity: v ? '' : (parts[1] || '').slice(0, 80) });
  }

  /* ---------------- the database's words ----------------------------- */

  /* "Supabase: link_taken: viagogo event 1 is already on #12 …" -> "viagogo event 1 is already on #12 …" */
  const CODES = /(?:^|[\s:])(link_taken|slot_taken|no_site|bad_event|bad_link|bad_venue|venue_taken|bad_name|not_member):\s*([\s\S]+)$/;
  function readable(message) {
    const text = String(message || '');
    const m = CODES.exec(text);
    if (m) {
      const rest = m[2].trim();
      return rest.charAt(0).toUpperCase() + rest.slice(1) + (/[.!?]$/.test(rest) ? '' : '.');
    }
    if (/events_venue_id_fkey/.test(text)) return 'Events are still at this venue: move them first.';
    if (/purchases_event_key_fkey/.test(text)) return 'Lots are still on this event.';
    return text;
  }

  /* delete_event's in_use answer, in words: "Can't delete: 2 lots, 3 listings
   * and 1 open request are on it (Ardit, Ergi)." */
  function inUseText(answer) {
    const c = (answer && answer.counts) || {};
    const U = SK.util;
    const parts = [];
    if (c.lots) parts.push(U.plural(c.lots, 'lot'));
    if (c.listings) parts.push(U.plural(c.listings, 'listing'));
    if (c.sales) parts.push(U.plural(c.sales, 'sale'));
    if (c.requests) parts.push(U.plural(c.requests, 'open request'));
    const what = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || 'something';
    const n = (c.lots || 0) + (c.listings || 0) + (c.sales || 0) + (c.requests || 0);
    const who = (answer && answer.by && answer.by.length) ? ` (${answer.by.join(', ')})` : '';
    return `Can't delete: ${what} ${n === 1 ? 'is' : 'are'} on it${who}. Archive it instead: that hides it for you only.`;
  }

  /* link_event_items' answer in words, the question before Save (2.7):
   * "Moving onto #31 Albania vs Serbia: your 2 lots, 3 listings and 1 sale;
   * 4 lots and listings of teammates; 12 last sales and 3 saved scans.
   * 2 of them were on #12 Albania - Serbia."
   * ev: { num, title } of the event, or { title } of one not saved yet */
  function linkText(counts, ev) {
    const c = counts || {};
    const mine = c.mine || {}, team = c.team || {}, market = c.market || {};
    const U = SK.util;
    const and = list => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0] || '');
    const KINDS3 = [['lots', 'lot'], ['listings', 'listing'], ['sales', 'sale']];
    const parts = [];
    const own = KINDS3.filter(([k]) => mine[k] > 0).map(([k, w]) => U.plural(mine[k], w));
    if (own.length) parts.push('your ' + and(own));
    const theirs = KINDS3.filter(([k]) => team[k] > 0);
    const nTeam = theirs.reduce((s, [k]) => s + team[k], 0);
    if (nTeam === 1) parts.push(`1 ${theirs[0][1]} of a teammate`);
    else if (nTeam) parts.push(`${nTeam} ${and(theirs.map(([k]) => k))} of teammates`);
    const mkt = [];
    if (market.lastSales > 0) mkt.push(U.plural(market.lastSales, 'last sale'));
    if (market.scans > 0) mkt.push(U.plural(market.scans, 'saved scan'));
    if (market.days > 0) mkt.push(market.days === 1 ? '1 day of scans' : `${market.days} days of scans`);
    if (mkt.length) parts.push(and(mkt));
    const onto = ev && ev.num ? evTag(ev) : ('the new event ' + ((ev && ev.title) || '')).trim();
    const from = (c.from || []).filter(f => f && f.n > 0).map((f, i) => {
      const where = f.num ? `#${f.num} ${f.title || f.key}` : f.key;
      if (i) return `${f.n} on ${where}`;
      return `${f.n === 1 ? '1 of them was' : `${f.n} of them were`} on ${where}`;
    });
    return `Moving onto ${onto}: ${parts.join('; ') || 'nothing'}.${from.length ? ' ' + and(from) + '.' : ''}`;
  }

  /* ---------------- a ticket site on a hand-made event (phase 3) ----- */

  /* the hand-made events someone said are not this ticket-site event
   * (Keep apart): the site event's extra.apart, team-wide */
  function apartOf(ev) {
    const list = (ev && ((ev.extra && ev.extra.apart) || ev.apart)) || [];
    return Array.isArray(list) ? list.map(String) : [];
  }

  /* a ticket-site event's local day: its own, else the one its date text
   * says (the day of one whose slot a hand-made event holds stays empty) */
  const siteDayOf = ev => (ev && ev.startsOn) || ((whenFromSite(ev && ev.date, ev && ev.title) || {}).startsOn) || '';

  const siteLabelOf = ev => {
    const site = ev && ev.site && SK.site ? SK.site(ev.site) : null;
    return (site && site.label) || (ev && ev.siteLabel) || (ev && ev.site) || 'ticket-site';
  };

  /* Plan 2.8: the hand-made events a ticket-site event looks like: one
   * linking a viagogo event the site event is on (its links, or the one its
   * listings point to: ev.vgEventIds, ev.vgEventId), or one at the same
   * venue on the same local day. Ones kept apart are left out.
   * events: a list or a map. -> [{ event, why: 'viagogo' | 'day' }],
   * the viagogo ones first, then by number */
  function lookAlikes(ev, events) {
    if (!hasSite(ev)) return [];
    const apart = new Set(apartOf(ev));
    const ids = new Set([].concat(vgIdsOf(ev), ev.vgEventIds || [], ev.vgEventId || [])
      .map(x => String(x || '')).filter(x => /^\d{5,}$/.test(x)));
    const sh = new Set(shIdsOf(ev));
    const day = siteDayOf(ev);
    const out = [];
    for (const e of listOf(events)) {
      if (!e || hasSite(e) || e.key === ev.key || apart.has(String(e.key))) continue;
      if (ids.size && vgIdsOf(e).some(id => ids.has(id))) out.push({ event: e, why: 'viagogo' });
      else if (sh.size && shIdsOf(e).some(id => sh.has(id))) out.push({ event: e, why: 'stubhub' });
      else if (ev.venueId && day && e.venueId === ev.venueId && e.startsOn === day) out.push({ event: e, why: 'day' });
    }
    const rank = { viagogo: 0, stubhub: 1, day: 2 };
    return out.sort((a, b) => rank[a.why] - rank[b.why] || (a.event.num || 0) - (b.event.num || 0));
  }

  /* the question on a site event that looks like a hand-made one:
   * "Is #12 SHQIPERI - ITALI (eBileta) the same event as #31 Albania vs
   * Italy? Same venue and day." */
  function lookAlikeText(siteEv, hand, why) {
    const reason = why === 'viagogo' ? `#${hand.num || '?'} links a viagogo event it is on.`
      : why === 'stubhub' ? `#${hand.num || '?'} links a StubHub event it is on.` : 'Same venue and day.';
    return `Is ${evTag(siteEv)} (${siteLabelOf(siteEv)}) the same event as ${evTag(hand)}? ${reason}`;
  }

  /* merge_into_site_event's dry run, in words (the question before Merge):
   * "Make #31 Albania vs Italy the eBileta event SHQIPERI - ITALI? Everything
   * on it stays with it: 3 lots, 1 listing and 1 sale (the whole team's). It
   * keeps #31. Then it can have requests and seat scans."
   * from: the hand-made event, into: the site event, both { num, title, site } */
  function mergeText(dry, from, into) {
    const U = SK.util;
    const c = (dry && dry.counts) || {};
    const parts = [['lots', 'lot'], ['listings', 'listing'], ['sales', 'sale']].filter(([k]) => c[k] > 0).map(([k, w]) => U.plural(c[k], w));
    const what = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || '';
    const site = siteLabelOf(into);
    const num = dry && dry.num;
    const keeps = !num ? '' : num === from.num ? ` It keeps #${num}.`
      : ` It becomes #${num}, the ${site} event's number: that one has requests, lots, listings or sales already.`;
    return `Make ${evTag(from)} the ${site} event ${into.title || into.key}? `
      + (what ? `Everything on it stays with it: ${what} (the whole team's).` : 'Nothing is on it yet.')
      + `${keeps} Then it can have requests and seat scans.`;
  }

  const MERGE_REFUSED = {
    gone: 'One of the two events no longer exists.',
    same: 'That is the same event.',
    not_hand_made: 'Only an event with no ticket site can be merged into a ticket-site event.',
    no_site: 'Pick an event that has a ticket site.'
  };
  /* a refused merge in words; a merge done: "#31 is now the eBileta event SHQIPERI - ITALI." */
  const mergeRefused = answer => MERGE_REFUSED[answer && answer.reason] || 'The events were not merged: try again.';
  const mergedText = (answer, into) => `#${(answer && answer.num) || (into && into.num) || '?'} is now the ${siteLabelOf(into)} event ${(into && (into.title || into.key)) || ''}: requests and seat scans work on it.`;

  /* what a search box matches an event by: title, type, venue, status */
  function searchText(ev, laneLabel) {
    const v = (ev && ev.venue) || {};
    return [ev && ev.title, ev && kindLabel(ev.kind), v.name, v.city].concat(v.aliases || [], [ev && ev.status !== 'scheduled' ? statusLabel(ev.status) : '', laneLabel || ''])
      .filter(Boolean).join(' ');
  }

  /* ---------------- the Stage (docs/plans/listing-score.md, 7) -------
   * Where the team stands on an event, worked out, never stored: Tracked
   * (it has a ticket site), Listed (a team viagogo listing on it, still on
   * sale), Holding (you have lots or tickets on it: private, so each
   * person's own), Under review (none of these). Passed is set by hand for
   * the whole team and kept as a pin over the stage the team saw then
   * (never Holding, which differs per person); it drops when that moves.
   * Called "lane" in code: "stage" and "pipeline" already mean ticket
   * statuses (core/stages.js) and sales. */
  const LANES = [
    { key: 'tracked', label: 'Tracked' },
    { key: 'listed', label: 'Listed' },
    { key: 'holding', label: 'Holding' },
    { key: 'review', label: 'Under review' },
    { key: 'passed', label: 'Passed' }
  ];
  const laneLabel = key => (LANES.find(l => l.key === key) || {}).label || '';

  /* what every member of the team sees: no Holding, none of your own
   * listings off viagogo, no pin. facts: stageFactsOf's answer */
  function teamLaneOf(ev, facts) {
    if (hasSite(ev)) return 'tracked';
    return facts && facts.listed ? 'listed' : 'review';
  }

  /* Passed holds: pinned over the stage the whole team still sees */
  function pinnedOf(ev, facts) {
    if (!ev || ev.stagePin !== 'passed') return false;
    const team = teamLaneOf(ev, facts);
    return team !== 'tracked' && ev.pinnedOver === team;
  }

  /* what you see: your own facts (Holding, a listing of yours the team does
   * not see, StubHub's) show over a Passed pin */
  function laneOf(ev, facts) {
    const team = teamLaneOf(ev, facts);
    if (team === 'tracked') return team;
    const holding = !!(facts && facts.holding);
    const mine = !!(facts && facts.listedMine);
    if (!holding && !mine && pinnedOf(ev, facts)) return 'passed';
    if (team === 'listed' || mine) return 'listed';
    return holding ? 'holding' : 'review';
  }

  /* The facts a stage is worked out from, the same in the drawer and the app:
   *   listed      a live team viagogo listing on it (team_prices: everyone's,
   *               yours too) — what the whole team sees, and Passed is set over
   *   listedMine  a live listing of yours on it that the team does not see:
   *               off viagogo (StubHub's); your viagogo ones are in listed
   *   holding     a lot of yours on it, or kept only by one of its viagogo events
   * teamPrices: [{ eventKey, vgEventId, status }]; listings: the same with
   * market; purchases:
   * [{ eventKey, vgEventId }] */
  function stageFactsOf(ev, src) {
    const s = src || {};
    if (!ev) return { listed: false, listedMine: false, holding: false };
    const ids = new Set(vgIdsOf(ev).concat((ev.vgEventIds || []).map(String)));
    return {
      listed: listedOf(ev, s.teamPrices),
      listedMine: listedOf(ev, (s.listings || []).filter(l => !!l && (l.market || 'viagogo') !== 'viagogo')),
      holding: (s.purchases || []).some(p => !!p && (p.eventKey === ev.key || (!p.eventKey && !!p.vgEventId && ids.has(String(p.vgEventId)))))
    };
  }

  /* the columns to write for Passed; null on a tracked event */
  function pinFor(ev, facts) {
    const team = teamLaneOf(ev, facts);
    return team === 'tracked' ? null : { stage_pin: 'passed', pinned_over: team };
  }

  /* Passed (passed true) or Undo passed: the columns both mirrors write */
  function pinRow(ev, facts, passed) {
    if (!passed) return { stage_pin: null, pinned_over: null };
    const pin = pinFor(ev, facts);
    if (!pin) throw new Error("A tracked event can't be passed.");
    return pin;
  }

  /* Listed: the team has a viagogo listing on the event that is not gone or
   * sold out, on the event itself or on one of its viagogo events.
   * teamPrices: [{ eventKey, vgEventId, status }] (team_prices; no status
   * read yet counts as live, as the team's prices do) */
  const LIVE_LISTING = /^(active|pending|live)/i;
  function listedOf(ev, teamPrices) {
    if (!ev) return false;
    const ids = new Set(vgIdsOf(ev));
    return (teamPrices || []).some(t => !!t && LIVE_LISTING.test(t.status || 'active')
      && (t.eventKey === ev.key || (!!t.vgEventId && ids.has(String(t.vgEventId)))));
  }

  SK.events = {
    LANES, laneLabel, teamLaneOf, laneOf, pinFor, pinRow, listedOf, pinnedOf, stageFactsOf,
    DEFAULT_TZ, KINDS, STATUSES, SELLERS, VENUE_KINDS, FIELD_LABELS, MARKETS,
    kindOf, kindLabel, statusLabel, venueKindLabel, fieldLabel,
    sellerLabel, sellerValue, sellerChoice, sellerDefault,
    hasSite, newKey, cleanDetails, titleOf,
    parseLink, linkUrl, linksOf, vgIdsOf, formVgIds, newVgIds, shIdsOf, formShIds, linkText,
    validDay, validTime, validZone, startsAt, isOver, dateText, whenText, whenFromSite,
    sectionsOf, parseSections, sectionsText, matchVenue, venueLabel, findVenues, withVenues,
    check, venueCheck, imageCheck, IMAGE_URL_MAX,
    eventFromRow, eventRow, venueFromRow, venueRow, formOf, formFields, formLinks, draftFromViagogo, draftFromPage: draftFromViagogo,
    readable, inUseText, searchText,
    apartOf, siteDayOf, lookAlikes, lookAlikeText, mergeText, mergeRefused, mergedText
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
