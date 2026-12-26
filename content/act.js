/* ------------------------------------------------------------------
 * Seat Tracker - the one file that presses anything on a ticket site
 *
 * Everywhere else the extension reads. Every synthetic event in the whole
 * extension is dispatched from here, so the boundary is one file and a test
 * fails the moment a second one grows a MouseEvent. The site-specific parts
 * — which element is a seat, how to tell a chosen one, what is held — live
 * in content/sites/<site>-act.js and come back here to press.
 *
 * Three things keep it honest, whatever the site:
 *   - a press needs a real click: the one happening now, or a ticket that
 *     click left behind, readable once, by that tab, for a minute. The
 *     service worker cannot write sessionStorage, so nothing in the
 *     background can start one;
 *   - never more presses than the tickets asked for, and never more than
 *     TICKETS_PER_MIN in a minute, whatever asks;
 *   - every press is written to a log you can read in Settings.
 *
 * One exception you start yourself, somewhere else (docs/plans/price-watch.md
 * §5): Update price on a Price watch alert. The press happened on a phone,
 * in the app or on another PC and became a job in the database
 * (request_price_update), so the service worker hands this tab a price
 * ticket instead of a click: { jobId, listingId, from, to, currency, maxDrop }.
 *   - only from the extension's own worker, only on my.viagogo.com's My
 *     listings searched for that listing number;
 *   - one ticket per tab, good for 2 minutes; to below from, whole, and the
 *     drop within the max drop (never over 25%);
 *   - under it: a press to open that listing's price box, the price typed in
 *     its field, and ONE press of its save button. 6 saves an hour on this
 *     PC at most, whatever asks;
 *   - each written to the same log.
 * content/sites/viagogo-price-act.js decides what those are on the page.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';
  const SK = globalThis.SK;
  if (!SK) return;

  const TICKETS_PER_MIN = 12;
  const TICKET_KEY = 'seat-tracker:reserve';
  const TICKET_MS = 60000;
  const LOG_KEY = 'actionLog';

  const recent = [];                       // when each press happened, this page

  const PRICE_MS = 120000;                 // a price ticket's life
  const PRICE_OPENS = 3;                   // presses to open the price box, per ticket
  const SAVES_PER_HOUR = 6;                // price saves on this PC, any tab
  const SAVES_KEY = 'priceSaves';
  const PRICE_MAX_DROP = 0.25;
  let price = null;                        // this tab's price ticket
  let priceSpent = false;                  // a tab gets one, ever

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------------- a real click, or a ticket from one --------------- */

  /* A Reserve press often has to open another page first, so the click that
   * asked for it happened before this page existed. It leaves this behind
   * instead: spent the moment it is read, and stale after a minute. */
  function leaveTicket(data) {
    try { sessionStorage.setItem(TICKET_KEY, JSON.stringify(Object.assign({ at: Date.now() }, data))); } catch (e) { /* blocked */ }
  }

  function takeTicket() {
    let raw = null;
    try { raw = sessionStorage.getItem(TICKET_KEY); sessionStorage.removeItem(TICKET_KEY); } catch (e) { return null; }
    if (!raw) return null;
    let t = null;
    try { t = JSON.parse(raw); } catch (e) { return null; }
    return t && Date.now() - (t.at || 0) < TICKET_MS ? t : null;
  }

  /* ---------------- the audit trail --------------------------------- */

  async function note(entry) {
    try {
      const { [LOG_KEY]: log } = await chrome.storage.local.get(LOG_KEY);
      const next = [Object.assign({ at: Date.now(), host: location.hostname }, entry), ...(log || [])].slice(0, 50);
      await chrome.storage.local.set({ [LOG_KEY]: next });
    } catch (e) { /* the press already happened; the note is a convenience */ }
  }

  /* ---------------- the press --------------------------------------- */

  function budgetLeft() {
    const now = Date.now();
    while (recent.length && now - recent[0] > 60000) recent.shift();
    return recent.length < TICKETS_PER_MIN;
  }

  /* One press on one element.
   *
   * The whole sequence a mouse makes, at one place and with no movement
   * between the steps: sites differ on which of them they listen for — eBileta
   * binds click, and a map that pans watches pointerdown — and a sequence that
   * never moves cannot be read as a drag. Dispatching straight at the element
   * also skips hit-testing, so a map scrolled half off screen is pressed just
   * as reliably as one in view. */
  function press(el) {
    if (!el) return false;
    if (!budgetLeft()) return false;
    recent.push(Date.now());
    const box = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    const at = box ? { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 } : {};
    const opts = Object.assign({ bubbles: true, cancelable: true, view: window, button: 0, buttons: 1 }, at);
    for (const [Kind, type] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown'],
      [PointerEvent, 'pointerup'], [MouseEvent, 'mouseup'], [MouseEvent, 'click']]) {
      try { el.dispatchEvent(new Kind(type, type === 'click' ? Object.assign({}, opts, { buttons: 0 }) : opts)); } catch (e) { /* the next one may land */ }
    }
    return true;
  }

  /* press, then wait for the site to agree it happened. -> { ok, reason } */
  async function pressAndCheck(el, isDone, opts) {
    const o = opts || {};
    if (!el) return { ok: false, reason: 'that is not on this page' };
    if (isDone()) return { ok: true, reason: 'already' };
    if (!press(el)) return { ok: false, reason: `that is ${TICKETS_PER_MIN} in a minute — stopping here` };

    const until = Date.now() + (o.settleMs || 1400);
    while (Date.now() < until) {
      await sleep(60);
      if (isDone()) break;
    }
    const ok = isDone();
    await note({ what: o.what || 'press', seat: o.label || '', ok, why: o.why || '' });
    return ok ? { ok: true } : { ok: false, reason: o.failed || 'the site did not take it — it may have just gone' };
  }

  /* ---------------- a price ticket (Price watch, §5) ------------------ */

  const isWhole = n => Number.isFinite(n) && n > 0 && n === Math.floor(n);

  /* the worker's ticket, checked -> '' (held) or why not, as a reason word */
  function holdPriceTicket(t, sender) {
    let ownWorker = false;
    try { ownWorker = !!sender && sender.id === chrome.runtime.id && !sender.tab; } catch (e) { ownWorker = false; }
    if (!ownWorker) return 'other';
    if (priceSpent) return 'other';
    if (!/(^|\.)my\.viagogo\.com$/i.test(location.hostname)) return 'other';
    const listingId = String((t && t.listingId) || '');
    if (!/^\d{5,}$/.test(listingId)) return 'other';
    if (new URLSearchParams(location.search).get('search') !== listingId) return 'other';
    const from = Number(t.from), to = Number(t.to);
    const maxDrop = Math.min(Number(t.maxDrop) > 0 ? Number(t.maxDrop) : 0.10, PRICE_MAX_DROP);
    if (!(from > 0) || !isWhole(to) || to >= from) return 'other';
    if ((from - to) / from > maxDrop + 1e-9) return 'max_drop';
    priceSpent = true;
    price = { jobId: t.jobId, listingId, from, to, currency: String(t.currency || ''), maxDrop, at: Date.now(), opens: 0, saved: false };
    return '';
  }

  const priceLive = () => !!price && Date.now() - price.at < PRICE_MS;
  const priceTicket = () => (priceLive() ? Object.assign({}, price) : null);

  /* the press that opens the listing's price box */
  function pressPriceOpen(el) {
    if (!priceLive() || price.saved || price.opens >= PRICE_OPENS) return false;
    price.opens++;
    const ok = press(el);
    note({ what: 'price: open', seat: price.listingId, ok, why: `job ${price.jobId}` });
    return ok;
  }

  /* the ticket's price typed into its field, the way React needs it: the
   * native value setter, then input and change. Only that one number. */
  function typePrice(input) {
    if (!priceLive() || price.saved || !input || input.tagName !== 'INPUT') return false;
    const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    try { input.focus(); } catch (e) { /* a hidden tab */ }
    proto.set.call(input, String(price.to));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value === String(price.to);
  }

  /* saves in the last hour on this PC -> [times] */
  async function savesThisHour() {
    try {
      const { [SAVES_KEY]: list } = await chrome.storage.local.get(SAVES_KEY);
      return (Array.isArray(list) ? list : []).filter(at => Date.now() - Number(at) < 3600000);
    } catch (e) { return null; }
  }

  /* The one save. Counted before the press, so a page that dies on it still
   * counts. -> { ok, reason } (reason a word, for the job) */
  async function pressPriceSave(el, isDone, opts) {
    const o = opts || {};
    if (!priceLive()) return { ok: false, reason: 'timeout' };
    if (price.saved) return { ok: false, reason: 'other' };
    if (!el) return { ok: false, reason: 'layout' };
    const saves = await savesThisHour();
    if (!saves) return { ok: false, reason: 'other' };
    if (saves.length >= SAVES_PER_HOUR) return { ok: false, reason: 'limit' };
    price.saved = true;
    try { await chrome.storage.local.set({ [SAVES_KEY]: saves.concat(Date.now()) }); } catch (e) { return { ok: false, reason: 'other' }; }
    if (!press(el)) return { ok: false, reason: 'limit' };
    const until = Date.now() + (o.settleMs || 8000);
    while (Date.now() < until) {
      await sleep(100);
      if (isDone()) break;
    }
    const ok = !!isDone();
    await note({ what: 'price: save', seat: `${price.listingId} ${price.from} → ${price.to} ${price.currency}`.trim(), ok, why: `job ${price.jobId}` });
    return ok ? { ok: true } : { ok: false, reason: o.failed || 'site_error' };
  }

  SK.act = {
    TICKETS_PER_MIN, leaveTicket, takeTicket, note, press, pressAndCheck, sleep,
    SAVES_PER_HOUR, PRICE_MS, holdPriceTicket, priceTicket, pressPriceOpen, typePrice, pressPriceSave
  };
})();
