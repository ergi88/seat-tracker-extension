/* ------------------------------------------------------------------
 * Seat Tracker - StubHub event pages, inside the page (world MAIN)
 *
 * docs/plans/stubhub.md phase 2, registered by background.js once this PC
 * pressed Turn on StubHub. StubHub's list loads 20 listings at a time from
 * its own address (core/stubhub.js API) and that address refuses anyone but
 * the page, so this looks at the page's own answers as they come: each one
 * is posted to the drawer (content/sites/viagogo-event.js, which reads the
 * first 20 from the page's state). Nothing is asked of StubHub here, and
 * nothing the page sends or gets is changed. It keeps the answers of this
 * page load and posts them all again when the drawer asks (it starts later
 * than this file).
 *
 * Phase 4, on My listings and My sales only (/my/…): the sidebar
 * (content/sites/stubhub.js) asks here for StubHub's own lists of your
 * events, listings and sales, and this asks them with the page's own hand,
 * as the page does: a plain GET of /bfx-mya/api/bfm/seller/… (the three
 * addresses core/stubhub.js myUrls makes, nothing else), with your login.
 * The buyer's name and email in a sale are dropped here, before the answer
 * leaves the page.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';
  if (window.__seatTrackerSh) return;
  window.__seatTrackerSh = true;
  const SOURCE = 'seat-tracker-sh';
  const API = '/bfx/api/search/inventory/v2/listings';
  const pages = [];

  /* only what a row needs (core/stubhub.js rowOf) */
  const KEEP = ['price', 'sectionId', 'sectionName', 'zoneId', 'zoneName', 'splitVector', 'sellerOwnInd', 'faceValue', 'listingType', 'sellerType', 'listingId', 'id'];
  function slim(d) {
    const out = {};
    for (const k of KEEP) if (d && d[k] !== undefined) out[k] = d[k];
    if (d && Array.isArray(d.seats)) out.seats = d.seats.map(s => ({ listingId: s && s.listingId, row: s && s.row }));
    return out;
  }

  function take(url, json) {
    try {
      if (!json || !Array.isArray(json.listing)) return;
      const u = new URL(url, location.href);
      const page = {
        at: Date.now(), event: u.searchParams.get('eventId') || '',
        start: Number(json.start !== undefined ? json.start : u.searchParams.get('start')) || 0,
        rows: Number(json.rows || u.searchParams.get('rows')) || 0,
        totalListings: json.totalListings, currency: json.currency || '',
        listing: json.listing.map(slim)
      };
      pages.push(page);
      if (pages.length > 400) pages.shift();
      window.postMessage({ source: SOURCE, kind: 'page', page }, location.origin);
    } catch (e) { /* not one of ours */ }
  }

  const ours = url => { try { return String(url || '').includes(API); } catch (e) { return false; } };

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      const p = origFetch.apply(this, arguments);
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || String(input);
        if (ours(url)) p.then(r => (r && r.ok ? r.clone().json().then(j => take(url, j)) : null)).catch(() => {});
      } catch (e) { /* leave the page's request alone */ }
      return p;
    };
  }

  const X = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
  if (X) {
    const open = X.open, send = X.send;
    X.open = function (method, url) { this.__stUrl = String(url || ''); return open.apply(this, arguments); };
    X.send = function () {
      if (ours(this.__stUrl)) {
        this.addEventListener('load', () => {
          try { if (this.status >= 200 && this.status < 300) take(this.__stUrl, JSON.parse(this.responseText)); } catch (e) { /* not JSON */ }
        });
      }
      return send.apply(this, arguments);
    };
  }

  /* the drawer started (or came back): everything seen so far, again */
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== SOURCE || e.data.kind !== 'ask') return;
    for (const page of pages) window.postMessage({ source: SOURCE, kind: 'page', page }, location.origin);
  });

  /* ---------------- My listings / My sales: StubHub's own lists ------ */
  const MY = /^\/bfx-mya\/api\/bfm\/seller\/(events\/summary\/v1|listings\/v2|sales)\/[0-9A-F]{32}\?[\w=&%.,:-]*$/;
  const PRIVATE = /buyer|email|phone|attendee|address|contact/i;
  const scrub = v => {
    if (Array.isArray(v)) return v.map(scrub);
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const k of Object.keys(v)) if (!PRIVATE.test(k)) out[k] = scrub(v[k]);
    return out;
  };
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== SOURCE || e.data.kind !== 'get') return;
    const { id, path } = e.data;
    const answer = (status, json, error) => window.postMessage({ source: SOURCE, kind: 'got', id, status, json, error: error || '' }, location.origin);
    if (!/^\/my\//.test(location.pathname) || !MY.test(String(path || ''))) return answer(0, null, 'not asked');
    if (typeof origFetch !== 'function') return answer(0, null, 'no fetch');
    origFetch.call(window, path, { method: 'GET', credentials: 'include', headers: { accept: 'application/json' } })
      .then(r => r.text().then(t => {
        let json = null;
        try { json = scrub(JSON.parse(t)); } catch (x) { /* not JSON */ }
        answer(r.status, json, json ? '' : 'not JSON');
      }))
      .catch(x => answer(0, null, String((x && x.message) || x)));
  });
})();
