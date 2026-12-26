/* ------------------------------------------------------------------
 * Seat Tracker - Price watch's Update price on my.viagogo.com
 *
 * docs/plans/price-watch.md §5 and T10. The service worker opened My
 * listings searched for one listing number in a background tab, checked
 * the live price, and hands this page a price ticket:
 *   { type: 'pwPrice', ticket: { jobId, listingId, from, to, currency, maxDrop } }
 *   -> { ok: true } | { ok: false, reason, live }
 * This file only decides WHAT is pressed; content/act.js holds the ticket
 * and does the pressing, the typing, the ceilings and the log. The flow, as
 * the spike found it (2026-12-17):
 *   1. exactly one listing card with that number, and its Adjust price;
 *   2. the "Edit your price" dialog: its Current price tile must equal
 *      `from` (the box opens with viagogo's Recommended price: never trust
 *      the box) and its currency the listing's;
 *   3. `to` typed into the price box (whole units);
 *   4. exactly one enabled "Update price to US$<to>" button in the dialog,
 *      its amount = `to`; pressed once;
 *   5. the dialog closes: done (the worker reads the price back). An error
 *      in it, or a second dialog, fails the job.
 * reason: other | max_drop | changed | currency | layout | not_found |
 * site_error | robot | limit | timeout (SK.pricewatch.REASONS).
 * Nothing here fetches or submits: the page's own button does the saving.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';
  const SK = globalThis.SK;
  if (!SK || !SK.act || !SK.viagogo || !/(^|\.)my\.viagogo\.com$/i.test(location.hostname)) return;
  const A = SK.act;
  const VG = SK.viagogo;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const textOf = el => (el ? (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const LISTING_NO = /listing\s*no\.?/gi;
  const money = t => (SK.profit ? SK.profit.parseMoney(t) : null);

  async function waitFor(fn, ms) {
    const until = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v || Date.now() >= until) return v;
      await sleep(150);
    }
  }

  /* a robot check, not My listings */
  const robot = () => /captcha|are you a robot|verify you are human|access denied|pardon our interruption/i.test(`${document.title} ${textOf(document.body).slice(0, 2000)}`)
    || !!document.querySelector('iframe[src*="captcha"], iframe[src*="challenge"], #px-captcha');

  /* the card of that listing: the cards whose "Listing No." is this number
   * -> { card } | { why } */
  function cardOf(id) {
    const cards = VG.readListingCards(document);
    if (!cards.length) return null;
    const mine = cards.filter(c => c.data && String(c.data.id) === id);
    if (mine.length > 1) return { why: 'layout' };
    if (!mine.length) return { why: 'not_found' };
    return { card: mine[0].el };
  }

  /* its Adjust price: up from the card while the box holds this listing alone */
  function adjustOf(card) {
    for (let e = card, depth = 0; e && e !== document.body && depth < 6; e = e.parentElement, depth++) {
      if ((textOf(e).match(LISTING_NO) || []).length > 1) break;
      const found = [...e.querySelectorAll('button, [role="button"]')].filter(b => /^adjust\s+price$/i.test(textOf(b)));
      if (found.length === 1) return found[0];
      if (found.length > 1) return null;
    }
    return null;
  }

  const visible = el => !!el && el.isConnected && !el.hidden && el.getAttribute('aria-hidden') !== 'true'
    && (el.getClientRects ? el.getClientRects().length > 0 : true);
  const dialogs = () => [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].filter(visible);
  const priceDialog = () => dialogs().find(d => d.getAttribute('aria-labelledby') === 'repricing-map-modal-header' || /edit your price/i.test(textOf(d))) || null;

  /* "$75 Current price": the amount in the smallest box that says Current price */
  function currentOf(dialog) {
    const boxes = [...dialog.querySelectorAll('*')].filter(e => /current\s+price/i.test(textOf(e)));
    boxes.sort((a, b) => textOf(a).length - textOf(b).length);
    for (const b of boxes) {
      const m = money(textOf(b).replace(/current\s+price/i, ' '));
      if (m && m.amount > 0) return m;
    }
    return null;
  }

  /* "Update price to US$74" buttons in the dialog */
  const saveButtons = dialog => [...dialog.querySelectorAll('button, [role="button"]')].filter(b => /^update\s+price\s+to\b/i.test(textOf(b)));
  const enabled = b => !b.disabled && b.getAttribute('aria-disabled') !== 'true';

  /* a red line in the dialog after the press */
  const errorIn = dialog => [...dialog.querySelectorAll('[role="alert"], [aria-live="assertive"], [class*="error" i]')].map(textOf).find(Boolean) || '';

  async function update(t, sender) {
    const why = A.holdPriceTicket(t, sender);
    if (why) return { ok: false, reason: why };
    const job = A.priceTicket();
    if (robot()) return { ok: false, reason: 'robot' };

    /* 1. the card, once My listings has drawn it */
    const found = await waitFor(() => (robot() ? { why: 'robot' } : cardOf(job.listingId)), 25000);
    if (!found) return { ok: false, reason: 'layout' };
    if (found.why) return { ok: false, reason: found.why };
    const adjust = adjustOf(found.card);
    if (!adjust) return { ok: false, reason: 'layout' };
    if (!A.pressPriceOpen(adjust)) return { ok: false, reason: 'limit' };

    /* 2. the dialog, its Current price and currency */
    const dialog = await waitFor(priceDialog, 10000);
    if (!dialog) return { ok: false, reason: 'layout' };
    const current = await waitFor(() => currentOf(dialog), 5000);
    if (!current) return { ok: false, reason: 'layout' };
    if (job.currency && current.currency && current.currency !== job.currency) return { ok: false, reason: 'currency' };
    if (current.amount !== job.from) return { ok: false, reason: 'changed', live: current.amount };

    /* 3. the price box (one; its hidden twin follows on its own) */
    const inputs = [...dialog.querySelectorAll('input[name$="PricePerTicket_non_decimal"]')];
    if (inputs.length !== 1) return { ok: false, reason: 'layout' };
    if (!A.typePrice(inputs[0])) return { ok: false, reason: 'layout' };

    /* 4. one enabled button that repeats the new price */
    const button = await waitFor(() => {
      const list = saveButtons(dialog);
      if (list.length !== 1 || !enabled(list[0])) return null;
      const m = money(textOf(list[0]));
      return m && m.amount === job.to && (!job.currency || !m.currency || m.currency === job.currency) ? list[0] : null;
    }, 5000);
    if (!button) return { ok: false, reason: 'layout' };
    if (dialogs().length > 1) return { ok: false, reason: 'layout' };

    /* 5. pressed once; done when the dialog closes and no other opens */
    const shown = errorIn(dialog);
    const r = await A.pressPriceSave(button, () => !visible(dialog) || errorIn(dialog) !== shown, { settleMs: 10000 });
    if (!r.ok) return { ok: false, reason: r.reason };
    if (visible(dialog)) return { ok: false, reason: 'site_error' };
    await sleep(600);
    if (dialogs().length) return { ok: false, reason: 'layout' };
    return { ok: true };
  }

  try {
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (!msg || msg.type !== 'pwPrice') return false;
      if (!sender || sender.id !== chrome.runtime.id || sender.tab) return false;
      update(msg.ticket || {}, sender).then(reply, () => reply({ ok: false, reason: 'other' }));
      return true;
    });
  } catch (e) {
    /* extension context gone */
  }
})();
