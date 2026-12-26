/* ------------------------------------------------------------------
 * Site adapter: posttick.com (seats.io charts)
 *
 * The event page carries the chart config inline:
 *   new seatsio.SeatingChart({ publicKey: "<workspace>", event: "<event>",
 *                              pricing: { prices: [{ category, price }] } })
 * From there three public seats.io endpoints give everything:
 *   rendering-info    chartKey, drawingVersion, format, categories, channels, for-sale config
 *   published/<drawingVersion>/format/<n>
 *                     sections -> rows -> seats with x, y, label, category
 *                     (on a chart drawn on floors: floors -> sections -> ...)
 *   object-statuses/format/<n>   booked / held / free
 * Those two are served as application/vnd.seatsio: JSON obfuscated with the
 * chartKey as the key. <n> is rendering-info's `format`; the URLs without
 * the /format/<n> suffix return 404 since seats.io's October 2026 change.
 *
 * Buyable = not booked/held, not excluded by the for-sale config and not
 * fenced inside a private sales channel (seats.io's own `selectable`), and
 * of a category posttick sells a ticket for (one priced on the event page).
 * A seat's price is its category for this event (rendering-info's
 * objectCategories) over the one it was drawn with.
 * On posttick taken seats are grey; CAT 1 is drawn crimson but is free.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const REGIONS = ['eu', 'na', 'sa', 'oc'];
  const cdn = region => `https://cdn-${region}.seatsio.net`;

  /* posttick serves event pages on two paths, each a 404 on the other's:
   *   /c/<organiser>/<show>/<lang>/          the events before December 2026
   *   /events/c/<organiser>/<show>/<lang>    the newer ones (Max Amini, Istanbul)
   * The event is "<organiser>/<show>" on either, so its key never changes;
   * the path it lives on is kept in extra.path, taken from the link it was
   * tracked with and corrected by loadEvent if posttick ever moves it. */
  const PATHS = ['c', 'events/c'];
  const PAGE_URL = /^https?:\/\/(?:www\.)?posttick\.com\/((?:events\/)?c)\/([^/?#]+)\/([^/?#]+)/;
  const SIGN = { USD: '$', EUR: '€', GBP: '£' };

  /* Events that were tracked before the merge. Their price table was
   * checked by hand and wins over the page's own list; the keys are a
   * fallback if the event page ever cannot be read. */
  const KNOWN = {
    'maxamini2027/2026_11_27_max_amini_pallati_i_kongreseve_albania_930pm': {
      title: 'Max Amini - 27.11.2026 - 9:30 PM - Pallati i Kongreseve, Tirana',
      workspaceKey: 'cafb000b-bff5-4bf9-a7eb-d512c5a0f067',
      eventKey: '09f5be25-8592-4859-a572-b8cbf099687b',
      region: 'eu',
      currency: '€',
      prices: { cat1: 182, cat2: 145, cat3: 119, cat4: 95, cat5: 85, cat6: 75, cat7: 65, cat8: 55, cat9: 35, roastfree: 245 }
    }
  };

  /* seats.io's deobfuscators, by format, as in their chart renderer */
  const FORMATS = {
    /* every byte shifted by a 0-63 hash of the key */
    0(src, key) {
      let h = 0;
      for (let i = 0; i < key.length; i++) h = (29 * h % 10007 + key.charCodeAt(i)) % 10007;
      const n = h & 63;
      return src.map(b => (b - n) & 0xff);
    },
    /* xor with a 256-byte table seeded by FNV-1a of the key, chained on the previous plain byte */
    1(src, key) {
      let seed = 0x811c9dc5;
      for (const b of new TextEncoder().encode(key)) { seed ^= b; seed = Math.imul(seed, 0x1000193); }
      const table = new Uint8Array(256);
      for (let x = 0; x < 256; x++) {
        let i = Math.imul(x ^ seed ^ 0x811c9dc5, 0x1000193);
        i ^= i >>> 13; i ^= i << 7; i ^= i >>> 11;
        table[x] = i & 0xff;
      }
      const out = new Uint8Array(src.length);
      let prev = 0;
      for (let i = 0; i < src.length; i++) { out[i] = src[i] ^ table[prev]; prev = out[i]; }
      return out;
    }
  };

  function formatOf(info) {
    const f = Number((info && info.format) || 0);
    if (!FORMATS[f]) throw new Error(`seats.io switched to data format ${f}, which the tracker cannot read yet`);
    return f;
  }

  function decodeSeatsio(buffer, key, format = 0) {
    const out = FORMATS[format](new Uint8Array(buffer), String(key));
    return JSON.parse(new TextDecoder('utf-8').decode(out));
  }

  async function fetchSeatsio(ctx, path, x, format) {
    const [base, query] = path.split('?');
    const url = `${cdn(x.region)}/system/public/${x.workspaceKey}/${base}/format/${format}${query ? '?' + query : ''}`;
    return decodeSeatsio(await ctx.net.buffer(url), x.chartKey, format);
  }

  /* "CAT 7", "cat 7", "c7" and "cat7" are the same category */
  function catSlug(label) {
    return String(label == null ? '' : label).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^c(?=\d)/, 'cat');
  }

  function shortSec(full) { return String(full || '').replace(/^Block\s+/i, '').trim(); }

  /* ---------------- the event page ---------------------------------- */

  function parsePrices(html) {
    const m = String(html).match(/prices\s*:\s*(\[[\s\S]*?\])\s*[,}]/);
    if (!m) return null;
    let list;
    try { list = JSON.parse(m[1]); } catch (e) { return null; }
    const out = {};
    for (const row of Array.isArray(list) ? list : []) {
      if (row && row.category != null && Number.isFinite(Number(row.price))) out[String(row.category)] = Number(row.price);
    }
    return Object.keys(out).length ? out : null;
  }

  /* the currency the page sells in, from its schema.org offer
   * ("priceCurrency":"USD"), as the sign prices are written with; null when
   * the page does not say */
  function parseCurrency(html) {
    const code = ((/"priceCurrency"\s*:\s*"([A-Z]{3})"/.exec(String(html)) || [])[1]) || null;
    return code ? SIGN[code] || code : null;
  }

  /* When the show starts, from its schema.org event ("startDate":
   * "2026-12-15T19:30:00+03:00") -> "2026-12-15 19:30": the venue's own clock,
   * as the title and viagogo write it. The newer pages' titles say only
   * "12/15/2026", month first and no time, so this is what tells the shows of
   * one day apart. '' when the page does not say (the older /c/ pages, whose
   * titles carry "11.12.2026 - 7:00 PM"). */
  function parseStart(html) {
    const m = /"startDate"\s*:\s*"(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(String(html));
    return m ? (m[2] ? `${m[1]} ${m[2]}` : m[1]) : '';
  }

  /* The hall the show is in, from its schema.org event ("location":
   * {"@type":"Place","name":"Tonhalle Düsseldorf", ...}). The newer pages'
   * titles end in the city and country alone ("... - Düsseldorf - Germany"),
   * which both Düsseldorf shows share (Mitsubishi Electric Halle on 4 January,
   * Tonhalle on 5 January 2027), so the hall is what tells them apart.
   * '' when the page does not say. */
  function parseVenue(html) {
    const m = /"location"\s*:\s*\{[^{}]*?"name"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(String(html));
    if (!m) return '';
    let name = m[1];
    try { name = JSON.parse(`"${m[1]}"`); } catch (e) { /* as written */ }
    return SK.util.decodeHtml(name).replace(/\s+/g, ' ').trim();
  }

  function parsePage(html) {
    const uuid = key => (new RegExp(`\\b${key}\\s*:\\s*["']([0-9a-f-]{36})["']`, 'i').exec(html) || [])[1] || null;
    const title = ((/<title>([^<]*)<\/title>/i.exec(html) || [])[1] || '')
      .replace(/\s*-\s*posttick\.com\s*$/i, '').replace(/\s+/g, ' ').trim();
    return {
      workspaceKey: uuid('publicKey') || uuid('workspaceKey'), eventKey: uuid('event'),
      prices: parsePrices(html), currency: parseCurrency(html), date: parseStart(html), venue: parseVenue(html),
      title: SK.util.decodeHtml(title)
    };
  }

  /* The event page on the path the event is known to live on, else on the
   * other one: the first that carries a chart wins, else the first that
   * answered at all (its title is still worth having). -> { page, path } */
  async function readPage(ev, ctx) {
    const known = pathOf(ev);
    let answered = null;
    let lastErr = null;
    for (const path of [known, ...PATHS.filter(p => p !== known)]) {
      try {
        const page = parsePage(await ctx.net.text(eventUrl({ siteId: ev.siteId, extra: { path } })));
        if (page.eventKey) return { page, path };
        answered = answered || { page, path };
      } catch (e) {
        lastErr = e;
        if (!/HTTP 404/.test(e.message)) throw e;   // only a page that is not there moves on
      }
    }
    if (answered) return answered;
    throw lastErr || new Error('the event page cannot be read');
  }

  /* ---------------- seats.io ---------------------------------------- */

  async function renderingInfo(ctx, workspaceKey, eventKey, preferred) {
    const order = [preferred, ...REGIONS.filter(r => r !== preferred)].filter(Boolean);
    let lastErr = null;
    for (const region of order) {
      try {
        const info = await ctx.net.json(`${cdn(region)}/system/public/${workspaceKey}/rendering-info?event_key=${eventKey}`);
        return { info, region };
      } catch (e) {
        lastErr = e;
        if (!/HTTP 40[034]/.test(e.message)) throw e;   // only a wrong region moves on
      }
    }
    throw lastErr || new Error('seats.io chart not found');
  }

  /* The sections of the drawing, floor by floor. Most charts are one floor
   * (subChart.sections). A hall with a balcony can be drawn on floors
   * instead (subChartFloors, each with its own sections): CCH Hamburg has
   * "Parkett" (Parkett and Hochparkett) and "Rang" (Rang and Seitenrang).
   * Each floor is measured from its own corner, but seat ids and sector names
   * are the section's label on every floor, so the sectors are simply all of
   * them, the lower floor first. */
  function sectionsOf(drawing) {
    if (!drawing) return [];
    const floors = Array.isArray(drawing.subChartFloors) ? drawing.subChartFloors : [];
    if (!floors.length) return (drawing.subChart && drawing.subChart.sections) || [];
    return floors.flatMap(f => (f && (f.sections || (f.subChart && f.subChart.sections))) || []);
  }

  /* [{ label, rows: [{ label, seats: [{ label, x, y, cat, id }] }] }]
   * A seat's x/y in the drawing is measured from its own section's corner
   * (topLeft); it is placed on the whole chart (or its floor) here.
   * One section can be drawn in more than one piece under one name: in
   * Düsseldorf each side bench ("Sperrsitz links", "Sperrsitz rechts") is two
   * pieces, seats 91-116 above the aisle and 1-90 below. seats.io names the
   * seats by the section's name alone ("Sperrsitz links-Sperrsitz links-80"),
   * so the pieces are one sector: they are merged in the order drawn, and on
   * the whole chart the bench still runs end to end. */
  function buildLayout(drawing) {
    const byLabel = new Map();
    for (const sec of sectionsOf(drawing)) {
      const ox = Number(sec.topLeft && sec.topLeft.x) || 0;
      const oy = Number(sec.topLeft && sec.topLeft.y) || 0;
      const rows = [];
      for (const row of (sec.subChart && sec.subChart.rows) || []) {
        const seats = (row.seats || []).map(s => ({
          label: String(s.label), x: Number(s.x) + ox, y: Number(s.y) + oy,
          cat: s.categoryKey === null || s.categoryKey === undefined ? sec.categoryKey : s.categoryKey,
          id: `${sec.label}-${row.label}-${s.label}`
        }));
        if (seats.length) rows.push({ label: String(row.label), seats });
      }
      if (!rows.length) continue;
      const had = byLabel.get(sec.label);
      if (had) had.rows.push(...rows);
      else byLabel.set(sec.label, { label: sec.label, rows });
    }
    return [...byLabel.values()];
  }

  /* what buildLayout returns; a layout cached in an older shape is built
   * again: 2 merged the pieces of one section, 3 reads charts drawn on floors
   * (cached before as no sectors at all) */
  const LAYOUT_SHAPE = 3;

  /* the drawing only changes when seats.io publishes a new version */
  async function layoutFor(ctx, x, info) {
    const drawingVersion = info.drawingVersion;
    const cached = await ctx.cacheGet('layout');
    if (cached && cached.shape === LAYOUT_SHAPE && cached.version === drawingVersion && cached.chartKey === x.chartKey && cached.sectors) return cached.sectors;
    const drawing = await fetchSeatsio(ctx, `charts/${x.chartKey}/published/${drawingVersion}`, x, formatOf(info));
    const sectors = buildLayout(drawing);
    await ctx.cacheSet('layout', { shape: LAYOUT_SHAPE, version: drawingVersion, chartKey: x.chartKey, sectors });
    return sectors;
  }

  function unavailableSet(info, statuses, eventKey) {
    const bad = new Set();
    let onlyForSale = null;
    for (const k of Object.keys(statuses || {})) {
      const e = statuses[k];
      if (e && e.objectLabelOrUuid && e.status !== 'free') bad.add(e.objectLabelOrUuid);
    }
    const cfg = ((info && info.forSaleConfigsPerEvent) || {})[eventKey];
    if (cfg && Array.isArray(cfg.objects)) {
      if (cfg.forSale === false) cfg.objects.forEach(o => bad.add(o));
      else if (cfg.forSale === true) onlyForSale = new Set(cfg.objects);
    }
    for (const ch of (info && info.channels) || []) (ch.objects || []).forEach(o => bad.add(o));
    return id => !bad.has(id) && (!onlyForSale || onlyForSale.has(id));
  }

  /* posttick can re-price seats for one event without touching the drawing:
   * rendering-info's objectCategories maps a seat's label to its category for
   * this event ({ "Block D-3-7": "4" }), and the chart colours and prices the
   * seat by it. Düsseldorf moved 738 seats one price down that way (D, C and
   * blocks 2, 3, 22, 23 from CAT 4 to CAT 5; J, 15 and 35 from CAT 9 to
   * CAT 10). It changes whenever posttick edits the event, so it is read on
   * every scan and never cached with the drawing. The key keeps the drawing's
   * type, a number, as the stored scans have it.
   * -> (id, drawnCat) => the seat's category for this event */
  function eventCategories(info) {
    const raw = info && info.objectCategories;
    const map = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return (id, drawn) => {
      if (!Object.prototype.hasOwnProperty.call(map, id)) return drawn;
      const k = map[id];
      if (k === null || k === undefined || k === '') return drawn;
      return /^\d+$/.test(String(k)) ? Number(k) : k;
    };
  }

  /* { <key>: { key, label, color, price } }: the known table wins, then the page.
   * rendering-info sends categories as a plain array, the drawing wraps it in { list }. */
  function buildCategories(info, pagePrices, table) {
    const out = {};
    const raw = info && info.categories;
    const list = Array.isArray(raw) ? raw : (raw && raw.list) || [];
    for (const c of list) {
      let price = table ? table[catSlug(c.label)] : undefined;
      if (price === undefined && pagePrices && pagePrices[c.label] !== undefined) price = pagePrices[c.label];
      out[String(c.key)] = { key: String(c.key), label: c.label, color: c.color || null, price: price === undefined ? null : Number(price) };
    }
    return out;
  }

  /* posttick's cart takes a seat only when its category has a ticket on the
   * event page, the same list as the chart's prices: a seat of any other
   * category ("NO FOR SALE", "FOH", "D") is turned away with an error and
   * deselected, even though seats.io calls it selectable. In Tonhalle
   * Düsseldorf 15 "NO FOR SALE" seats of 2. Parkett B links were left open
   * that way, while their twins in 2. Parkett F rechts are booked. With no
   * price known at all (the page has never been read), seats.io's word stands.
   * -> cat => whether posttick sells a seat of it */
  function onSale(cats) {
    const priced = new Set(Object.values(cats || {})
      .filter(c => c && c.price !== null && c.price !== undefined).map(c => String(c.key)));
    return cat => !priced.size || priced.has(String(cat));
  }

  /* an event tracked before both paths existed has no extra.path: it is on /c/ */
  function pathOf(ev) {
    const p = ev && ev.extra && ev.extra.path;
    return PATHS.includes(p) ? p : 'c';
  }

  function eventUrl(ev) { return `https://posttick.com/${pathOf(ev)}/${ev.siteId}/en/`; }

  SK.registerSite({
    id: 'posttick',
    label: 'Posttick',
    origin: 'https://posttick.com',
    rowOrder: 'axis',
    can: { prices: true, listEvents: false },
    pages: [{ key: 'map', label: 'seat map page' }],
    badges: 'badge strip under the map',
    sectorMaxAgeMs: 12 * 3600 * 1000,
    /* the venue is the hall the page names (extra.hall), not the title's city */
    venueOnPage: true,

    /* https://posttick.com/c/<organiser>/<show>/<lang>/ and
     * https://posttick.com/events/c/<organiser>/<show>/<lang> -> "<organiser>/<show>" */
    eventFromUrl(url) {
      const m = PAGE_URL.exec(String(url || ''));
      if (!m || /^[a-z]{2}$/i.test(m[3])) return null;
      return `${m[2]}/${m[3]}`;
    },

    /* the path the link was on, so the event page is asked for where it is */
    extraFromUrl(url) {
      const m = PAGE_URL.exec(String(url || ''));
      return m ? { path: m[1] } : {};
    },

    eventUrl,
    sectorUrl() { return null; },
    currency(ev) { return (ev.extra && ev.extra.currency) || '€'; },

    aliasSector(input) { return shortSec(input); },

    async loadEvent(ev, ctx) {
      const known = KNOWN[ev.siteId] || {};
      const had = ev.extra || {};
      let page = {};
      let path = pathOf(ev);
      try { ({ page, path } = await readPage(ev, ctx)); }
      catch (e) { if (!known.workspaceKey && !had.eventKey) throw e; }   // the chart keys from the last load still work

      const workspaceKey = page.workspaceKey || known.workspaceKey || had.workspaceKey;
      const eventKey = page.eventKey || known.eventKey || had.eventKey;
      if (!workspaceKey || !eventKey) throw new Error('no seats.io chart on the event page');

      const { info, region } = await renderingInfo(ctx, workspaceKey, eventKey, had.region || known.region);
      const extra = {
        workspaceKey, eventKey, region, chartKey: info.chartKey, path,
        currency: known.currency || page.currency || had.currency || '€',
        pagePrices: page.prices || had.pagePrices || null,
        /* always set once loaded, '' when the page names no hall: the venue waits for it */
        hall: page.venue || had.hall || ''
      };
      const layout = await layoutFor(ctx, extra, info);
      return {
        title: page.title || known.title || ev.title,
        date: page.date || '',
        sectors: layout.map(s => ({ id: s.label, code: shortSec(s.label), name: s.label, meta: { seats: s.rows.reduce((n, r) => n + r.seats.length, 0) } })),
        extra,
        cats: buildCategories(info, extra.pagePrices, known.prices)
      };
    },

    async scan(ev, ids, ctx) {
      const x = ev.extra || {};
      if (!x.workspaceKey || !x.eventKey) throw new Error('event not loaded yet');
      const { info, region } = await renderingInfo(ctx, x.workspaceKey, x.eventKey, x.region);
      const keys = Object.assign({}, x, { region, chartKey: info.chartKey });
      const layout = await layoutFor(ctx, keys, info);
      const statuses = await fetchSeatsio(ctx, `events/object-statuses?event_key=${x.eventKey}`, keys, formatOf(info));
      const isFree = unavailableSet(info, statuses, x.eventKey);
      const catOf = eventCategories(info);
      const known = KNOWN[ev.siteId] || {};
      const cats = buildCategories(info, x.pagePrices, known.prices);
      const sells = onSale(cats);

      const bySec = new Map(layout.map(s => [s.label, s]));
      const results = {};
      const errors = [];
      for (const id of ids) {
        const sec = bySec.get(id);
        if (!sec) { errors.push(`${shortSec(id)}: no longer on the chart`); continue; }
        const seats = [];
        for (const row of sec.rows) {
          for (const s of row.seats) {
            const cat = catOf(s.id, s.cat);
            seats.push({ row: row.label, label: s.label, x: s.x, y: s.y, free: isFree(s.id) && sells(cat), cat, id: s.id });
          }
        }
        results[id] = { seats };
      }
      return { results, errors, cats, extra: { region, chartKey: info.chartKey } };
    }
  });

  SK.posttick = { decodeSeatsio, parsePage, parsePrices, parseCurrency, parseStart, parseVenue, buildLayout, eventCategories, onSale, shortSec, catSlug, pathOf };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
