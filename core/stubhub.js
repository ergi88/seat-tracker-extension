/* ------------------------------------------------------------------
 * Seat Tracker - reading a StubHub event page (stubhub.ie)
 *
 * docs/plans/stubhub.md phase 2. Pure functions over what a stubhub.ie event
 * page holds, shared with the app (scripts/sync-core.mjs). As the owner's
 * signed-in page showed on 2026-12-06:
 *   - the address: https://www.stubhub.ie/<slug>/event/<id>/ (/event/<id>
 *     redirects there); ?priceWithFees=false is the fees switch off; ?sid=
 *     <section id> a section picked on the map, and other keys are filters;
 *   - window.__INITIAL_STATE__ = {…} in a script: event (name,
 *     eventDateLocal, venue, currencyCode), listings (the first 20 rows in
 *     data[], totalListings, sectionStats[] = every section with listings),
 *     query.data.priceWithFees (the fees switch as loaded);
 *   - no "Show more": the list (div.RoyalTicketList__container, rows
 *     li.RoyalTicketListPanel) loads 20 more each time it is scrolled to its
 *     end, from /bfx/api/search/inventory/v2/listings?start=<n>&rows=20…,
 *     which answers { start, rows, totalListings, currency, listing: [] }.
 *     That address refuses a request made outside the page (401), so the
 *     page itself is scrolled and its own answers are read
 *     (content/sites/stubhub-page.js hands them over);
 *   - a listing: price { amount, currency } in the event's currency (fees
 *     off or on as the switch says), sectionId, sectionName, zoneId,
 *     zoneName, splitVector (the quantities it sells), sellerOwnInd (1 on
 *     your own listing: the red "My Listing" on its row), seats[] with the
 *     listing number (listingId) and the row, faceValue;
 *   - signed in, the header has "Sign Out"; signed out, "Sign In".
 * Rows come out in the shape of SK.viagogo.readRows, so the drawer and
 * SK.market take them as they are: sprite = StubHub's section id, zone = its
 * zone id, section = its name.
 *
 * Phase 4: your own listings and sales, on https://www.stubhub.ie/my/listings
 * and /my/sales (content/sites/stubhub.js). As the owner's account showed on
 * 2026-12-06 (Claude in Chrome), both pages load them from StubHub's own
 * addresses under /bfx-mya/api/bfm/seller/, with your login, a plain GET:
 *   - events/summary/v1/<seller>?filter=&page=<0..>&perPage=…&sort=…
 *     { content: [{ eventId, eventName, venueDescription, eventDate,
 *     soldTickets, totalQuantityTickets }], last, totalElements };
 *   - listings/v2/<seller>?eventId=…&page=<0..>&perPage=…&filter=
 *     { content: [{ listingId, section, row, seats, quantity, quantityRemain,
 *     pricePerTicket {amount, currency}, payoutPerTicket, status (ACTIVE…),
 *     venueConfig { section { id, name }, zone { id, name } }, endDate }] };
 *   - sales/<seller>?…&start=<n>&rows=<n> { sales: { numFound, sale: [{
 *     saleId, eventId, listingId, quantity, pricePerTicket, payoutPerTicket,
 *     totalPayout, section, row, seats, saleDate (event local), status
 *     (DELIVERED…), eventDescription, eventDate, venueDescription, …, and the
 *     buyer's name and email, which are never read }] } }.
 * <seller> is the session_userGUID cookie; with none, you are signed out.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const HOST = /(^|\.)stubhub\.ie$/i;
  /* what content/sites/stubhub-page.js posts, and asks to be posted again */
  const SOURCE = 'seat-tracker-sh';
  const API = '/bfx/api/search/inventory/v2/listings';

  const isHost = loc => !!loc && HOST.test(String(loc.hostname || ''));
  function isEventPage(loc) {
    return isHost(loc) && /\/event\/\d{5,}(?:[/?#]|$)/.test(String((loc && loc.pathname) || ''));
  }
  const eventIdOf = loc => ((/\/event\/(\d{5,})/.exec(String((loc && loc.pathname) || '')) || [])[1] || '');

  /* ---------------- the page's own data --------------------------- */

  /* the JSON object starting at text[at] ('{'), or null */
  function objectAt(text, at) {
    let depth = 0, inStr = false, esc = false;
    for (let i = at; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { return JSON.parse(text.slice(at, i + 1)); } catch (e) { return null; }
      }
    }
    return null;
  }

  /* window.__INITIAL_STATE__ from its script tag (a content script cannot
   * read the page's window) -> the object, or null */
  function stateOf(doc) {
    for (const s of (doc && doc.scripts) || []) {
      const t = s.textContent || '';
      const k = t.indexOf('__INITIAL_STATE__');
      if (k < 0) continue;
      const at = t.indexOf('{', k);
      if (at < 0) continue;
      const st = objectAt(t, at);
      if (st && typeof st === 'object') return st;
    }
    return null;
  }

  /* name, start (the venue's local time, "2026-12-26T20:00:00-08:00") and venue */
  function readEventInfo(doc, st) {
    st = st || stateOf(doc);
    const ev = (st && st.event) || {};
    let name = String(ev.name || '').replace(/\s+tickets\s*$/i, '').trim();
    if (!name && doc) {
      const h1 = doc.querySelector('h1');
      name = h1 ? h1.textContent.replace(/\s+/g, ' ').trim() : '';
    }
    const venue = ev.venue || {};
    return {
      name, start: String(ev.eventDateLocal || ''), venue: String(venue.name || ''),
      city: String(venue.city || ''), currency: String(ev.currencyCode || ''), venueId: venue.id ? String(venue.id) : ''
    };
  }

  /* One StubHub listing -> a row like SK.viagogo.readRows gives. index: its
   * place in the list. With no listing number (never seen so far) the row
   * is a stand-in, unique in this scan only. */
  function rowOf(d, index) {
    const seats = Array.isArray(d && d.seats) ? d.seats : [];
    const num = String((d && (d.listingId || d.id)) || (seats[0] && seats[0].listingId) || '').replace(/\D/g, '');
    const qty = (Array.isArray(d && d.splitVector) ? d.splitVector : []).map(Number).filter(n => n > 0);
    const price = d && d.price && Number(d.price.amount) > 0 ? Number(d.price.amount) : null;
    const face = d && d.faceValue && Number(d.faceValue.amount) > 0 ? { amount: Number(d.faceValue.amount), currency: String(d.faceValue.currency || '') } : null;
    const rowText = seats.map(s => String((s && s.row) || '').trim()).find(Boolean) || '';
    return {
      id: num || `x${index}`, index, sprite: d && d.sectionId ? String(d.sectionId) : '', zone: d && d.zoneId ? String(d.zoneId) : '',
      section: String((d && d.sectionName) || (d && d.zoneName) || '').trim(), zoneName: String((d && d.zoneName) || '').trim(),
      row: /^to be defined$/i.test(rowText) ? '' : rowText,
      price, currency: price === null ? '' : String(d.price.currency || ''),
      was: null,
      qtyMin: qty.length ? Math.min(...qty) : (seats.length || null),
      qtyMax: qty.length ? Math.max(...qty) : (seats.length || null),
      features: [], tags: [], left: null,
      mine: Number(d && d.sellerOwnInd) === 1 || (d && d.sellerOwnInd) === true,
      anon: !num, sold: false,
      ...(face ? { face } : {})
    };
  }

  /* A page of listings as the page got it (the first, from the state; the
   * others from the address above) -> { start, total, currency, list }, or
   * null when it is not one */
  function pageOf(json, start) {
    if (!json || typeof json !== 'object') return null;
    const list = Array.isArray(json.listing) ? json.listing : Array.isArray(json.data) ? json.data : null;
    if (!list) return null;
    const total = Number(json.totalListings);
    return {
      start: Number.isFinite(Number(json.start)) ? Number(json.start) : Number(start) || 0,
      total: Number.isFinite(total) ? total : null,
      currency: String(json.currency || ''), list
    };
  }
  /* the state's first page. Its listings.offset is where the NEXT page
   * starts (20 with 20 listings, stubhub.ie 2026-12-09), not where this one
   * does: filed at the offset, the first page was overwritten by the second
   * (its 20 rows lost) and a list of 21-40 looked whole after 20. */
  function firstPage(st) {
    const p = st && st.listings ? pageOf(Object.assign({}, st.listings, { start: 0 }), 0) : null;
    if (!p) return null;
    const offset = Number(st.listings.offset);
    p.start = Number.isFinite(offset) ? Math.max(0, offset - p.list.length) : 0;
    return p;
  }

  /* pages: { <start>: page } -> every listing read, in list order, each once */
  function readRows(pages) {
    const out = [];
    const seen = new Set();
    const list = Object.values(pages || {}).filter(Boolean).sort((a, b) => a.start - b.start);
    for (const p of list) {
      p.list.forEach((d, i) => {
        const r = rowOf(d, p.start + i);
        if (seen.has(r.id)) return;
        seen.add(r.id);
        out.push(r);
      });
    }
    return out;
  }

  /* how far the pages reach -> { shown (listings read), total, covered (the
   * pages reach the end: nothing left to load) } */
  function listFooter(pages) {
    const list = Object.values(pages || {}).filter(Boolean);
    if (!list.length) return null;
    const total = list.reduce((t, p) => (p.total !== null && p.total !== undefined ? p.total : t), null);
    const reach = list.reduce((n, p) => Math.max(n, p.start + p.list.length), 0);
    const last = list.reduce((a, b) => (b.start >= a.start ? b : a));
    const covered = total !== null ? reach >= total : last.list.length === 0;
    return { shown: readRows(pages).length, total, covered };
  }

  /* every section with listings, StubHub's own list (D2) -> [{ sprite, zone, label, zoneName }] */
  function readSections(st, pages) {
    const out = [];
    const seen = new Set();
    const add = (id, zone, label, zoneName) => {
      const sprite = String(id || '');
      label = String(label || '').trim();
      if (!sprite || !label || seen.has(sprite)) return;
      seen.add(sprite);
      out.push({ sprite, zone: String(zone || ''), label, zoneName: String(zoneName || '').trim() });
    };
    for (const s of (st && st.listings && st.listings.sectionStats) || []) add(s.sectionId, s.zoneId, s.sectionName, s.zoneName);
    for (const z of (st && st.event && st.event.venueConfig && st.event.venueConfig.seatingZones) || []) {
      for (const s of z.seatingSections || []) add(s.id, z.id, s.name, z.name);
    }
    for (const r of readRows(pages)) add(r.sprite, r.zone, r.section, r.zoneName);
    return out;
  }

  /* The event's layout (docs/plans/listing-scans.md D30, section 2.5):
   * StubHub's venue configuration, with every section, listings or not.
   * -> { market, layoutId, label, sections: [[id, name, zone name]] }, or
   * null when the state has none. SK.layouts.clean makes it the stored
   * shape. */
  function readLayout(st) {
    const vc = st && st.event && st.event.venueConfig;
    if (!vc || typeof vc !== 'object') return null;
    const sections = [];
    for (const z of Array.isArray(vc.seatingZones) ? vc.seatingZones : []) {
      for (const s of (z && Array.isArray(z.seatingSections)) ? z.seatingSections : []) {
        if (s && s.id !== undefined && s.id !== null) sections.push([String(s.id), String(s.name || '').trim(), String((z && z.name) || '').trim()]);
      }
    }
    if (!sections.length) return null;
    return { market: 'stubhub', layoutId: vc.id === undefined || vc.id === null ? '' : String(vc.id), label: String(vc.description || '').trim(), sections };
  }

  /* StubHub's own figures for each section with listings (D33):
   * listings.sectionStats lists every such section, filtered or not, with
   * the fees as the page shows them (spike 1d: they follow priceWithFees).
   * -> { <section id>: [listings, tickets, min, median, max, name] }, or
   * null when the state has none (T10: a filtered page that loaded no
   * list has none) */
  function sectionStatsOf(st) {
    const list = st && st.listings && st.listings.sectionStats;
    if (!Array.isArray(list)) return null;
    const amount = (o, plain) => {
      const a = o && Number(o.amount);
      if (Number.isFinite(a) && a > 0) return Math.round(a * 100) / 100;
      const p = Number(plain);
      return Number.isFinite(p) && p > 0 ? Math.round(p * 100) / 100 : null;
    };
    const out = {};
    for (const s of list) {
      const id = String((s && s.sectionId) || '').replace(/\D/g, '');
      if (!id) continue;
      out[id] = [
        Number(s.totalListings) || 0, Number(s.totalTickets) || 0,
        amount(s.minTicketPriceWithCurrency, s.minTicketPrice),
        amount(s.medianTicketPriceWithCurrency, s.medianTicketPrice),
        amount(s.maxTicketPriceWithCurrency, s.maxTicketPrice),
        String(s.sectionName || '').trim().slice(0, 120)
      ];
    }
    return out;
  }

  /* ---------------- the list on the page --------------------------- */

  const listBox = doc => doc.querySelector('div.RoyalTicketList__container') || null;
  const loader = doc => doc.querySelector('.RoyalInfiniteScroll__Loader');
  const domRows = doc => [...doc.querySelectorAll('li.RoyalTicketListPanel')];
  const rowCount = doc => domRows(doc).length;
  const firstRowSig = doc => { const a = domRows(doc)[0]; return a ? a.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : ''; };
  /* "My Listing", the red word on your own rows */
  const isMineLabel = t => /^my\s+listings?$/i.test(String(t || '').trim());
  const mineOnPage = doc => domRows(doc).filter(li => [...li.querySelectorAll('[class*="mylisting"]')].some(e => isMineLabel(e.textContent))).length;

  /* ---------------- filters and the fees switch -------------------- */

  /* keys that are not filters: the fees switch (asked apart) and what the
   * address carries from adverts and links */
  const NOT_FILTERS = /^(?:pricewithfees|utm_\w*|gclid|gbraid|wbraid|fbclid|msclkid|_gl|ref|referrer|irgwc|clickid|aid|pcid|bid|tlcid|lang|locale|currency|sort|sortby|backurl|camefrom|gcid|mcid|rcid)$/i;
  const queryOf = loc => {
    const s = typeof loc === 'string' ? loc : String((loc && loc.search) || '');
    return (s.includes('?') ? s.slice(s.indexOf('?') + 1) : s).split('#')[0];
  };
  const decodePart = p => { try { return decodeURIComponent(p.replace(/\+/g, ' ')); } catch (e) { return p; } };

  /* StubHub's filters on in this address -> [{ key, value }], [] when none:
   * a section picked (sid), a quantity, prices, ticket types… An empty
   * value, 0 or false is no filter. */
  function listFilters(loc) {
    const out = [];
    for (const part of queryOf(loc).split('&')) {
      if (!part) continue;
      const at = part.indexOf('=');
      const key = decodePart(at < 0 ? part : part.slice(0, at)).trim();
      const value = decodePart(at < 0 ? '' : part.slice(at + 1)).trim();
      if (!key || NOT_FILTERS.test(key) || !value || /^(?:false|0)$/i.test(value)) continue;
      out.push({ key, value });
    }
    return out;
  }

  /* Prices with estimated fees on? The switch on the page first (it is
   * what the list shows now), then the address, then the state as loaded.
   * -> true | false | null (unknown) */
  function feesOn(doc, loc, st) {
    const sw = doc && doc.getElementById && doc.getElementById('price-with-fees');
    if (sw && typeof sw.checked === 'boolean') return sw.checked;
    const q = new URLSearchParams(queryOf(loc)).get('priceWithFees');
    if (q !== null) return !/^(?:false|0)$/i.test(q);
    const qd = st && st.query;
    if (qd && qd.data && typeof qd.data.priceWithFees === 'boolean') return qd.data.priceWithFees;
    if (qd && qd.defaults && typeof qd.defaults.priceWithFees === 'boolean') return qd.defaults.priceWithFees;
    return null;
  }

  /* this page's address with the fees off (what every stored StubHub scan reads) */
  function noFeesUrl(loc) {
    const u = new URL(loc.href);
    u.searchParams.set('priceWithFees', 'false');
    return u.toString();
  }

  /* ---------------- who is looking, and StubHub's checks ----------- */

  const texts = doc => [...doc.querySelectorAll('a, button')].map(e => e.textContent.replace(/\s+/g, ' ').trim());
  /* -> true (signed in to StubHub), false (signed out), null (can't tell) */
  function signedIn(doc) {
    const t = texts(doc);
    if (t.some(x => /^(?:sign|log)\s*out$/i.test(x))) return true;
    if (t.some(x => /^(?:sign|log)\s*in$/i.test(x))) return false;
    return null;
  }

  /* StubHub's "are you human" page (never seen by the owner; the usual
   * signs): a captcha, or a block page with no listing data */
  const BOT_WORDS = /pardon our interruption|are you a (?:human|robot)|verify (?:you are|that you are) (?:a )?human|access (?:to this page has been )?denied|unusual (?:activity|traffic)|press (?:&|and) hold|request (?:was )?blocked/i;
  function isBotPage(doc) {
    if (!doc || !doc.body) return false;
    if (doc.querySelector('#px-captcha, iframe[src*="captcha" i], iframe[src*="challenge" i], [class*="captcha" i], #challenge-form')) return true;
    if (stateOf(doc)) return false;
    return BOT_WORDS.test(`${doc.title || ''} ${(doc.body.textContent || '').slice(0, 4000)}`);
  }

  /* ---------------- your listings and sales (phase 4) ---------------- */

  const MY_API = '/bfx-mya/api/bfm/seller/';
  /* 'listings' | 'sales' | '' for the page at loc */
  function myPageOf(loc) {
    if (!isHost(loc)) return '';
    const m = /^\/my\/(listings|sales)(?:\/|$)/i.exec(String(loc.pathname || ''));
    return m ? m[1].toLowerCase() : '';
  }
  /* who you are on StubHub: the session_userGUID cookie (document.cookie) */
  function sellerIdOf(cookie) {
    const m = /(?:^|;\s*)session_userGUID=([0-9A-Fa-f]{32})(?:;|$)/.exec(String(cookie || ''));
    return m ? m[1].toUpperCase() : '';
  }
  const PER = 20;
  const myUrls = {
    events: (seller, page) => `${MY_API}events/summary/v1/${seller}?filter=&page=${page}&perPage=${PER}&sort=eventDate%2CASC`,
    listings: (seller, eventId, page) => `${MY_API}listings/v2/${seller}?eventId=${encodeURIComponent(eventId)}&page=${page}&perPage=${PER}&filter=`,
    sales: (seller, start) => `${MY_API}sales/${seller}?isMock=false&includeSeatDetail=true&sort=SALEDATE%20desc&start=${start}&rows=${PER}`
  };
  /* only these may be asked, by the page's own hand (content/sites/stubhub-page.js) */
  const isMyApi = path => new RegExp('^' + MY_API.replace(/\//g, '\\/') + '(events\\/summary\\/v1|listings\\/v2|sales)\\/[0-9A-F]{32}\\?').test(String(path || ''));

  const str = (v, n) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 200);
  const amountOf = o => (o && Number(o.amount) >= 0 && o.amount !== null && o.amount !== '' ? Math.round(Number(o.amount) * 100) / 100 : null);
  const curOf = (...os) => { for (const o of os) if (o && /^[A-Z]{3}$/.test(String(o.currency || ''))) return String(o.currency); return ''; };
  const titleCase = s => str(s, 40).toLowerCase().replace(/(^|[\s_-])([a-z])/g, (m, a, b) => (a === '_' ? ' ' : a) + b.toUpperCase());
  /* StubHub's words, in the ones the listings and the double-sale alarm know
   * (SK.viagogo.listingStatus): ACTIVE -> Active, INACTIVE -> Deactivated… */
  const LISTING_WORDS = { ACTIVE: 'Active', INACTIVE: 'Deactivated', DEACTIVATED: 'Deactivated', EXPIRED: 'Expired', DELETED: 'Deleted', SOLD: 'Sold', SOLDOUT: 'Sold', SOLD_OUT: 'Sold', PENDING: 'Pending', INCOMPLETE: 'Pending', HIDDEN: 'Paused', PAUSED: 'Paused' };
  const listingWord = s => LISTING_WORDS[String(s || '').toUpperCase().replace(/\s+/g, '_')] || titleCase(s);
  /* a sale: a payout that came is "Complete" (SK.sales.isPaid); anything else as StubHub says it */
  const saleWord = s => (/^(paid|payment_?(sent|made|completed)|complete[d]?)$/i.test(String(s || '').trim()) ? 'Complete' : titleCase(s));

  /* the events with your listings: [{ eventId, title, when, venue, sold, total }] and whether that was the last page */
  function myEventsOf(json) {
    const list = (json && (json.content || json.events)) || [];
    return {
      events: list.map(e => ({
        eventId: str(e && e.eventId, 20).replace(/\D/g, ''), title: str(e && e.eventName).replace(/\s+tickets\s*$/i, ''),
        when: str(e && e.eventDate, 40), venue: str(e && e.venueDescription, 120),
        sold: Number(e && e.soldTickets) || 0, total: Number(e && e.totalQuantityTickets) || 0
      })).filter(e => e.eventId),
      last: !list.length || (json && json.last === true)
    };
  }

  /* one of your listings, as the listings save takes it (bg/events.js
   * saveListings): id = StubHub's listing number; ev = its event (myEventsOf) */
  function myListingOf(x, ev) {
    const id = str(x && x.listingId, 20).replace(/\D/g, '');
    if (!id) return null;
    const vc = (x && x.venueConfig) || {};
    const left = x && x.quantityRemain !== undefined && x.quantityRemain !== null ? x.quantityRemain : x && x.quantity;
    return {
      id, market: 'stubhub', status: listingWord(x && x.status),
      title: (ev && ev.title) || '', when: (ev && ev.when) || '', venue: (ev && ev.venue) || '', shEventId: (ev && ev.eventId) || '',
      section: str(x.section || (vc.section && vc.section.name), 60), sectionId: vc.section && vc.section.id ? String(vc.section.id) : '',
      zone: vc.zone && vc.zone.name ? str(vc.zone.name, 60) : '', row: str(x.row, 20),
      currency: curOf(x.pricePerTicket, x.payoutPerTicket), price: amountOf(x.pricePerTicket),
      /* the whole listing's payout, as viagogo's is: per ticket × the tickets on it */
      payout: amountOf(x.payoutPerTicket) === null ? null : Math.round(amountOf(x.payoutPerTicket) * (Number(left) || 0) * 100) / 100,
      tickets: left === undefined || left === null ? null : Math.max(0, Math.round(Number(left)) || 0),
      endsAt: str(x.endDate, 30)
    };
  }
  function myListingsOf(json, ev) {
    const list = (json && (json.content || json.listings)) || [];
    return { listings: list.map(x => myListingOf(x, ev)).filter(Boolean), last: !list.length || (json && json.last === true) };
  }

  /* one of your sales, as the sales save takes it (bg/events.js saveSales):
   * id = StubHub's order number; amount = its total payout. Nothing of the
   * buyer is read. */
  function mySaleOf(x) {
    const id = str(x && x.saleId, 20).replace(/\D/g, '');
    if (!id) return null;
    const listing = str(x.listingId, 20).replace(/\D/g, '');
    return {
      id, market: 'stubhub', listingId: listing, shEventId: str(x.eventId, 20).replace(/\D/g, ''),
      title: str(x.eventDescription), when: str(x.eventDate, 40), venue: str(x.venueDescription, 120),
      section: str(x.section, 60), row: str(x.row || x.rows, 20), seats: str(x.seats, 80).replace(/^general admission$/i, ''),
      tickets: Math.max(0, Math.round(Number(x.quantity)) || 0),
      currency: curOf(x.totalPayout, x.payoutPerTicket, x.pricePerTicket), amount: amountOf(x.totalPayout),
      status: saleWord(x.status), soldAt: str(x.saleDate, 30)
    };
  }
  function mySalesOf(json) {
    const s = (json && json.sales) || {};
    const list = Array.isArray(s.sale) ? s.sale : [];
    return { sales: list.map(mySaleOf).filter(Boolean), total: Number.isFinite(Number(s.numFound)) ? Number(s.numFound) : null, count: list.length };
  }

  /* StubHub's own sell page for an event */
  const sellUrl = id => (/^\d{5,}$/.test(String(id || '')) ? `https://www.stubhub.ie/sell/sellTicket?eventIds=${id}` : '');
  /* an event page by its number */
  const eventUrl = id => (/^\d{5,}$/.test(String(id || '')) ? `https://www.stubhub.ie/event/${id}/` : '');

  SK.stubhub = {
    HOST, SOURCE, API, isHost, isEventPage, eventIdOf, stateOf, readEventInfo, rowOf, pageOf, firstPage, readRows, listFooter,
    readSections, readLayout, sectionStatsOf, listBox, loader, rowCount, firstRowSig, isMineLabel, mineOnPage, listFilters, feesOn, noFeesUrl, signedIn,
    isBotPage, sellUrl, eventUrl,
    MY_API, myPageOf, sellerIdOf, myUrls, isMyApi, listingWord, saleWord, myEventsOf, myListingOf, myListingsOf, mySaleOf, mySalesOf
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
