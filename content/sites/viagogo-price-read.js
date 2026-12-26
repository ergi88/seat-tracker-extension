/* ------------------------------------------------------------------
 * Seat Tracker - price watch's reader on my.viagogo.com
 *
 * docs/plans/price-watch.md PW14, PW25, T11. The service worker opens My
 * listings in a background tab (a price watch round, or a price update) and
 * asks this page, one message at a time:
 *   { type: 'pwRead', ping: true }  -> { ready: true }
 *   { type: 'pwRead', q }           -> { items: [listing], total } | { error }
 *     q: a listing number or a viagogo event number: viagogo's own
 *     getListings (SK.viagogo.listingsApiUrl), the JSON My listings itself
 *     loads, with your cookies, same origin. error: 'signed_out' | the answer.
 *   { type: 'pwRead', all: true, page, size } -> the same, for one page of
 *     every listing of yours (Sync listings from the app, bg/listingsync.js)
 * It only reads: it presses nothing, fills nothing, sends nothing but that
 * one GET (content/sites/viagogo-price-act.js is the one that presses).
 * Answers only the extension's own worker, never a page.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';
  const SK = globalThis.SK;
  if (!SK || !SK.viagogo || !/(^|\.)my\.viagogo\.com$/i.test(location.hostname)) return;
  const VG = SK.viagogo;

  /* the JSON is at /listings/…; should it have moved under the page's locale, a 404 is asked once more there */
  async function get(path) {
    const opts = { credentials: 'include', headers: { Accept: 'application/json' } };
    const res = await fetch(path, opts);
    const loc = VG.localeOf(location.pathname);
    return res.status === 404 && loc ? fetch(loc + path, opts) : res;
  }

  async function read(q, page, size) {
    const res = await get(VG.listingsApiUrl(page || 1, size || 50, q));
    if (res.status === 401 || res.status === 403) return { error: 'signed_out' };
    if (!res.ok) return { error: `viagogo answered ${res.status}` };
    let json;
    try { json = await res.json(); } catch (e) { return { error: 'viagogo answered with no list' }; }
    const items = VG.apiList(json).map(VG.listingFromApi).filter(Boolean);
    return { items, total: VG.apiTotal(json) };
  }

  try {
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (!msg || msg.type !== 'pwRead') return false;
      /* the worker's own message: no tab sent it */
      if (!sender || sender.id !== chrome.runtime.id || sender.tab) return false;
      if (msg.ping) { reply({ ready: true }); return false; }
      if (msg.all) {
        const page = Math.min(200, Math.max(1, Math.round(Number(msg.page)) || 1));
        const size = Math.min(100, Math.max(1, Math.round(Number(msg.size)) || 100));
        read('', page, size).then(reply, e => reply({ error: String((e && e.message) || e) }));
        return true;
      }
      const q = String(msg.q || '').replace(/\D/g, '');
      if (!q) { reply({ error: 'nothing asked' }); return false; }
      read(q).then(reply, e => reply({ error: String((e && e.message) || e) }));
      return true;
    });
  } catch (e) {
    /* extension context gone */
  }
})();
