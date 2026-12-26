/* ------------------------------------------------------------------
 * Seat Tracker - viagogo listing pages
 *
 * viagogo is where the tickets are sold, not a ticket site: nothing is
 * scanned there. On the "Listing confirmed" page the sidebar reads the
 * listing (event, tickets, section, listing ID) and fills Add a request.
 *
 * viagogo's class names are generated and change with every release, so
 * the page is read by its visible text only, never by class.
 *
 * Matching a listing to a tracked event: the event whose viagogo links hold
 * its viagogo event first (exact), then a remembered pairing, then
 * the date (+ time) and the words of the title. Titles differ between
 * sites ("Albania vs San Marino - Nations League" / "Shqiperi - San
 * Marino"), so a few Albanian names are folded to English.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const HOST = /(^|\.)viagogo\.com$/i;
  const PAGE = /^\/secure\/pipeline\/sell\/confirmed/i;

  /* viagogo may put a locale in front of every path: /ww/Secure/…,
   * /ww/listings, /en-gb/sales. Pages are matched on what follows it. */
  const LOCALE = /^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i;
  const localeOf = path => (LOCALE.exec(path || '') || [''])[0];
  const pagePath = path => String(path || '').replace(LOCALE, '');

  /* the step of selling where the price is set: Secure/Pipeline/Sell/PriceDetails… */
  function isPricePage(loc) {
    return !!loc && HOST.test(loc.hostname || '') && /^\/secure\/pipeline\/sell\/pricedetails/i.test(pagePath(loc.pathname));
  }

  function isConfirmedPage(loc) {
    return !!loc && HOST.test(loc.hostname || '') && PAGE.test(pagePath(loc.pathname));
  }

  /* ---------------- text ------------------------------------------ */

  /* lower case without accents: "Nëntor" -> "nentor" */
  function fold(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  /* the first three letters of a month: English (viagogo), Albanian (eBileta), Serbian (eFinity) */
  const MONTHS = {
    jan: 1, feb: 2, shk: 2, mar: 3, apr: 4, pri: 4, may: 5, maj: 5, jun: 6, qer: 6,
    jul: 7, kor: 7, aug: 8, avg: 8, gus: 8, sep: 9, sht: 9, oct: 10, okt: 10, tet: 10,
    nov: 11, nen: 11, dec: 12, dhj: 12
  };

  /* Day, month and time of day in a text. The month is the word right after
   * the day number: eBileta's "Mar 06 tet 2026" starts with a weekday (Mar =
   * Tuesday) and "Sht 26 sht" uses the same letters for Saturday and September. */
  function parseWhen(text) {
    const t = fold(text);
    let day = null, month = null, minutes = null, m;
    if ((m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) {
      month = +m[2]; day = +m[3];
    } else if ((m = /(?:^|\D)(\d{1,2})[./](\d{1,2})[./](\d{2,4})(?!\d)/.exec(t))) {
      day = +m[1]; month = +m[2];
      if (month > 12 && day <= 12) { month = day; day = +m[2]; }   // 12/15/2026: month first (posttick's newer pages)
    } else {
      const re = /(?:^|\D)(\d{1,2})\.?\s*([a-z]{3})/g;
      while ((m = re.exec(t))) {
        if (MONTHS[m[2]]) { day = +m[1]; month = MONTHS[m[2]]; break; }
        re.lastIndex = m.index + 1;
      }
    }
    if (!(day >= 1 && day <= 31 && month >= 1 && month <= 12)) { day = null; month = null; }
    if ((m = /(?:^|\D)(\d{1,2}):(\d{2})(?!\d)\s*(am|pm)?/.exec(t))) {
      let h = +m[1];
      if (m[3] === 'pm' && h < 12) h += 12;
      if (m[3] === 'am' && h === 12) h = 0;
      if (h <= 23 && +m[2] <= 59) minutes = h * 60 + +m[2];
    }
    return { day, month, minutes };
  }

  const STOP = new Set(['vs', 'the', 'and', 'of', 'fc', 'nations', 'league', 'uefa', 'fifa', 'cup', 'world',
    'qualifier', 'qualifiers', 'friendly', 'tickets', 'ticket', 'tour', 'live']);
  const SYNONYMS = {
    shqiperi: 'albania', shqiperia: 'albania', shqiperise: 'albania',
    kosova: 'kosovo', srbija: 'serbia', bjellorusi: 'belarus', bjellorusia: 'belarus'
  };

  function titleWords(text) {
    const out = new Set();
    for (const w of fold(text).split(/[^a-z0-9]+/)) {
      if (w.length < 3 || /^\d+$/.test(w) || STOP.has(w)) continue;
      out.add(SYNONYMS[w] || w);
    }
    return out;
  }

  /* stable name of a viagogo event, used to remember which tracked event it is */
  function listingKey(listing) {
    const w = parseWhen(listing.when);
    const name = fold(listing.title).replace(/[^a-z0-9]/g, '').slice(0, 120);
    return w.day ? `${name}|${w.day}.${w.month}` : name;
  }

  /* how a section is remembered: "S103", "s 103" -> "s103" */
  function sectionKey(section) {
    return fold(section).replace(/[^a-z0-9]/g, '');
  }

  /* ---------------- which tracked event ---------------------------- */

  function scoreEvent(listing, ev) {
    const a = parseWhen(listing.when);
    const b = parseWhen(`${ev.date || ''} ${ev.title || ''}`);
    const mine = titleWords(ev.title);
    const words = [...titleWords(listing.title)].filter(w => mine.has(w));
    let score = words.length * 2;
    let dated = false;
    if (a.day && b.day) {
      if (a.day !== b.day || a.month !== b.month) return { score: -1, words, dated: false, rejected: true };
      dated = true;
      score += 4;
      if (a.minutes !== null && b.minutes !== null) score += Math.abs(a.minutes - b.minutes) <= 30 ? 1 : -3;
    }
    return { score, words, dated, rejected: false };
  }

  /* the viagogo (or StubHub) event numbers an event's links hold
   * (SK.events.vgIdsOf; here too, for the pages that load this file alone) */
  const linkedIds = (ev, market) => ((ev && Array.isArray(ev.links)) ? ev.links : [])
    .filter(l => l && l.market === (market || 'viagogo') && /^\d{5,}$/.test(String(l.id || ''))).map(l => String(l.id));
  const isLinked = (ev, market) => linkedIds(ev, market).length > 0;

  /* The event whose viagogo links hold this viagogo event, or null (plan
   * 2.7: a viagogo event belongs to one event; the database keeps it so).
   * market 'stubhub': by the StubHub links (docs/plans/stubhub.md C1).
   * events: a list or { key: event } */
  function eventOfVg(events, vgEventId, market) {
    const id = String(vgEventId || '').replace(/\D/g, '');
    if (id.length < 5) return null;
    const list = Array.isArray(events) ? events : Object.values(events || {});
    return list.find(ev => linkedIds(ev, market).includes(id)) || null;
  }

  /* Which tracked event a viagogo listing (sale, last sale, page) is on.
   * Its viagogo event's link first, exact; then the guess, among the events
   * with no viagogo link only (one that has links is found by them). A
   * listing with no viagogo number is guessed among all of them.
   * -> { key, how } or null when it is not clear */
  function pickEvent(listing, events) {
    const market = (listing && listing.market) || 'viagogo';
    const exact = listing && listing.vgEventId ? eventOfVg(events, listing.vgEventId, market) : null;
    if (exact) return { key: exact.key, how: 'linked' };
    if (listing && listing.vgEventId) events = events.filter(ev => !isLinked(ev, market));
    const key = listingKey(listing);
    const remembered = events.filter(e => e.viagogo && Array.isArray(e.viagogo.events) && e.viagogo.events.includes(key));
    if (remembered.length === 1) return { key: remembered[0].key, how: 'remembered' };

    const pool = remembered.length > 1 ? remembered : events;
    const ranked = pool
      .map(ev => Object.assign({ ev }, scoreEvent(listing, ev)))
      .filter(r => !r.rejected && (r.dated ? r.words.length >= 1 : r.words.length >= 2))
      .sort((x, y) => y.score - x.score);
    if (!ranked.length) return null;
    if (ranked.length > 1 && ranked[1].score === ranked[0].score) return null;
    return { key: ranked[0].ev.key, how: ranked[0].dated ? 'date and title' : 'title' };
  }

  /* ---------------- which sector ---------------------------------- */

  /* -> { code, how }: how is remembered | matched | pick (filter the list) |
   *    waiting (sectors not loaded yet) | no event, and from the section
   *    names list (SK.names, docs/plans/stubhub.md):
   *      zone  a tribune: { code: '', codes: [its sectors' codes] }, no one sector
   *      off   marked Not a section (parking, a package): { code: '' }
   * The list comes first (the event's own name, then its venue's: ev.names,
   * SK.names.attach): one code is matched. Then today's rules. */
  function sectorFor(ev, section, market) {
    const raw = String(section || '').trim();
    if (!raw) return { code: '', how: '' };
    if (!ev) return { code: raw, how: 'no event' };
    const sectors = ev.sectors || [];
    if (!sectors.length) return { code: raw, how: 'waiting' };

    /* market: whose name it is (StubHub's drawer, docs/plans/stubhub.md phase 2) */
    const named = SK.names && ev.names ? SK.names.resolve(ev, raw, market || 'viagogo') : null;
    if (named && named.how === 'off') return { code: '', how: 'off' };
    if (named && named.how === 'zone') return { code: '', codes: named.codes, how: 'zone' };
    if (named) return { code: named.codes[0], how: 'matched' };

    const learned = (!market || market === 'viagogo') && ev.viagogo && ev.viagogo.sectors && ev.viagogo.sectors[sectionKey(raw)];
    const known = learned && sectors.find(s => String(s.id) === String(learned));
    if (known) return { code: known.code, how: 'remembered' };

    const hit = SK.resolveSector ? SK.resolveSector(ev.site, raw, sectors) : {};
    if (hit.sector) return { code: hit.sector.code, how: 'matched' };

    /* never guess from the digits alone ("103" may be N103 or S103): filter the list instead */
    const digits = raw.replace(/\D/g, '');
    return { code: digits || raw, how: 'pick' };
  }

  /* ---------------- reading the page ------------------------------ */

  const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg']);
  const LISTING = /listing\s*id\s*:?\s*(\d{5,})/i;
  const SECTION = /^(?:section|sector|block)\s*:?\s+(.+)$/i;
  const QTY = /(\d{1,3})\s*[x×]\s*(?:e-?tickets?|mobile|paper|tickets?)\b/i;
  const QTY_WORDS = /^(?:\d{1,3}\s*[x×]?|e-?tickets?|mobile(?: tickets?)?|paper(?: tickets?)?|tickets?)$/i;

  /* the visible text of a node; separate text nodes are separate words
   * ("06 Oct<span></span>Tue" reads "06 Oct Tue", not "06 OctTue") */
  function textOf(node) {
    const parts = [];
    const walk = n => {
      if (n.nodeType === 3) { parts.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || SKIP.has(n.tagName.toLowerCase())) return;
      for (const c of n.childNodes) walk(c);
    };
    walk(node);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  /* the smallest pieces of text, in page order */
  function blocksOf(rootEl) {
    const out = [];
    const visit = el => {
      if (SKIP.has(el.tagName.toLowerCase())) return;
      const kids = [...el.children].filter(c => textOf(c));
      const ownText = [...el.childNodes].some(c => c.nodeType === 3 && c.nodeValue.trim());
      if (!kids.length || ownText) {
        const t = textOf(el);
        if (t) out.push({ el, text: t });
        return;
      }
      kids.forEach(visit);
    };
    visit(rootEl);
    return out;
  }

  /* climb from the "Listing ID" label to the whole card: the smallest box that
   * also holds the date and the tickets, never one holding a second listing */
  function cardOf(label) {
    let best = label;
    for (let e = label, depth = 0; e && e.tagName && e.tagName.toLowerCase() !== 'body' && depth < 12; e = e.parentElement, depth++) {
      const t = textOf(e);
      if ((t.match(/listing\s*id/gi) || []).length > 1) break;
      best = e;
      if (parseWhen(t).day && (QTY.test(t) || /\bsection\b/i.test(t))) return e;
    }
    return best;
  }

  /* a date line with no real words: "06 Oct Tue 20:45", "Mar 06 tet 2026 20:45" */
  const dateOnly = t => !!parseWhen(t).day && (fold(t).match(/[a-z]{4,}/g) || []).length <= 1;

  function parseCard(card) {
    const texts = cardTexts(card);
    let listing = '', m;
    for (const t of texts) if (!listing && (m = LISTING.exec(t))) listing = m[1];
    if (!listing && (m = LISTING.exec(texts.join(' ')))) listing = m[1];
    if (!listing) return null;
    return Object.assign({ listing }, parseDetails(card, texts));
  }

  const cardTexts = card => blocksOf(card)
    .filter(b => !b.el.closest('button, a[role="button"], [role="button"]'))
    .map(b => b.text);

  /* what a listing's box shows besides its ID: tickets, section, event, venue, date */
  function parseDetails(card, texts) {
    texts = texts || cardTexts(card);
    const joined = texts.join(' ');
    let section = '', m;
    for (const t of texts) if (!section && !LISTING.test(t) && (m = SECTION.exec(t))) section = m[1].trim();

    const q = QTY.exec(joined) || /(\d{1,3})\s+tickets?\b/i.exec(joined);
    const qty = q ? parseInt(q[1], 10) : 0;

    const rest = texts.filter(t => !/listing\s*id/i.test(t) && !SECTION.test(t) && !QTY_WORDS.test(t) && !/^\d+$/.test(t));
    const when = rest.find(dateOnly) || '';
    const words = rest.filter(t => t !== when && /[a-z]{3}/i.test(fold(t)));
    const title = words[0] || '';
    return {
      qty, section, title,
      venue: words[1] || '',
      when: when || (parseWhen(title).day ? title : '')
    };
  }

  /* The price step of selling (…/Sell/PriceDetails): the listing has no ID
   * yet, but the same box shows the event, the date, "4x e-ticket" and
   * "Section E102". Found from the section line, climbing to the smallest
   * box that also holds the date and the tickets. -> details | null */
  function readSellDetails(doc) {
    const body = doc && doc.body;
    if (!body) return null;
    const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || !SECTION.test(n.nodeValue.trim()) || p.closest('script, style, noscript, template, [data-sk-panel], [data-sk-line]')) continue;
      for (let e = p, depth = 0; e && e !== body && depth < 8; e = e.parentElement, depth++) {
        const t = textOf(e);
        if ((t.match(/\bsection\b/gi) || []).length > 1) break;
        if (parseWhen(t).day && QTY.test(t)) {
          const d = parseDetails(e);
          if (d.section) return d;
          break;
        }
      }
    }
    return null;
  }

  /* The price step as viagogo draws it since 2026-12 (docs/plans/min-profit.md
   * §6): the per-ticket box input[name="ticketPrice"] with its "US$" beside
   * it, the "2x e-ticket" summary button under the event, the section only in
   * the panel that button opens (not in the page until pressed by hand), and
   * "If all of your tickets sell, you'll earn US$ 135.00". Nothing is pressed.
   * -> { title, venue, when, qty, section, price, currency, share, box } | null */
  function readPriceStep(doc) {
    const body = doc && doc.body;
    if (!body) return null;
    const ours = e => !!e.closest('[data-sk-panel], [data-sk-line], script, style, noscript, template');
    const box = [...doc.querySelectorAll('input[name="ticketPrice"]')].find(e => !ours(e)) || null;
    const summary = [...doc.querySelectorAll('button, [role="button"]')]
      .find(b => !ours(b) && textOf(b).length < 60 && QTY.test(textOf(b))) || null;
    if (!box && !summary) return null;
    const P = SK.profit;
    const out = { title: '', venue: '', when: '', qty: 0, section: '', price: null, currency: null, share: null, box };
    if (summary) {
      out.qty = parseInt(QTY.exec(textOf(summary))[1], 10) || 0;
      /* the event box: up from the summary to the smallest box with a date */
      for (let e = summary.parentElement, depth = 0; e && e !== body && depth < 8; e = e.parentElement, depth++) {
        if (!parseWhen(textOf(e)).day) continue;
        const d = parseDetails(e);
        Object.assign(out, { title: d.title, venue: d.venue, when: d.when });
        break;
      }
      /* the open panel: a "Section 2" line next to the summary (its box, or the box around it) */
      for (let e = summary.parentElement, depth = 0; e && e !== body && depth < 3 && !out.section; e = e.parentElement, depth++) {
        for (const b of blocksOf(e)) {
          if (ours(b.el) || b.el.closest('button, [role="button"]')) continue;
          const m = SECTION.exec(b.text);
          if (m) { out.section = m[1].trim(); break; }
        }
      }
    }
    if (box && P) {
      out.price = P.parseNumber(box.value);
      const wrap = box.closest('[data-testid="input-wrapper"]') || box.parentElement;
      const sign = wrap ? [...wrap.querySelectorAll('[aria-hidden="true"]')].map(textOf).find(t => P.currencyOf(t)) : null;
      out.currency = sign ? P.currencyOf(sign) : null;
    }
    /* the share viagogo hands over, from what it says you will earn */
    const earn = /if all of your tickets sell,?\s*you(?:'|’)?ll earn\s*(.+)/i;
    if (P && out.price > 0 && out.qty > 0) {
      for (const b of blocksOf(body)) {
        if (ours(b.el)) continue;
        const m = earn.exec(b.text);
        const got = m ? P.parseMoney(m[1]) : null;
        if (!got || !(got.amount > 0)) continue;
        const r = got.amount / (out.price * out.qty);
        if (r > 0.5 && r <= 1) out.share = Math.round(r * 10000) / 10000;
        if (!out.currency && got.currency) out.currency = got.currency;
        break;
      }
    }
    return out;
  }

  /* the sell flow's own number, on every step's address (?ID=…): what the
   * section typed on SeatDetails is kept under, for this tab */
  function sellFlowId(loc) {
    try { return new URLSearchParams((loc && loc.search) || '').get('ID') || ''; } catch (e) { return ''; }
  }

  function readListings(doc) {
    const body = doc && doc.body;
    if (!body) return [];
    const labels = [];
    const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (p && /listing\s*id/i.test(n.nodeValue) && !p.closest('script, style, noscript, template')) labels.push(p);
    }
    const seen = new Set();
    const out = [];
    for (const label of labels) {
      const card = cardOf(label);
      if (seen.has(card)) continue;
      seen.add(card);
      const l = parseCard(card);
      if (l && !out.some(x => x.listing === l.listing)) out.push(l);
    }
    return out;
  }

  /* ---------------- my.viagogo.com/listings ------------------------- */

  function isListingsPage(loc) {
    return !!loc && /^my\.viagogo\.com$/i.test(loc.hostname || '') && /^\/listings/i.test(pagePath(loc.pathname));
  }

  /* Every listing, in every state, with no search narrowing it: what a sweep
   * has to be looking at before it can say anything about what is missing.
   * `search` filters the list, so a sweep run under one would call every
   * listing it hides "gone". */
  const SWEEP_TABS = 'ACTIVE|PENDING|DEACTIVATED|EXPIRED';

  function sweepUrl(loc) {
    const u = new URL((loc && loc.href) || 'https://my.viagogo.com/listings/');
    u.pathname = localeOf(u.pathname) + '/listings/';
    u.searchParams.delete('search');
    u.searchParams.set('activeTab', SWEEP_TABS);
    u.hash = '';
    return u.toString();
  }

  /* is this address already the one a sweep needs? */
  const sweepReady = loc => !!loc && !new URLSearchParams(loc.search || '').get('search');

  const LISTING_NO = /listing\s*no\.?\s*:?\s*(\d{5,})/i;
  const STATUS = /^(active|pending|inactive|deactivated|expired|sold(?: out)?|paused|draft|unavailable|live|on hold)$/i;

  /* viagogo writes a listing's state as the first line of its card ("Active").
   * It uses more words than it has states, so they are folded to the four the
   * listings page itself filters by, and anything new lands in "other" rather
   * than being dropped. */
  const LISTING_STATUSES = [
    { key: 'active', label: 'Active', re: /^(active|live)\b/i },
    { key: 'pending', label: 'Pending', re: /^(pending|draft|paused|on hold)\b/i },
    { key: 'deactivated', label: 'Deactivated', re: /^(deactivated|inactive|expired|unavailable)\b/i },
    { key: 'sold', label: 'Sold', re: /^sold\b/i },
    { key: 'other', label: 'Other', re: /(?:)/ }
  ];

  function listingStatus(status) {
    const s = String(status || '').trim();
    if (!s) return 'other';
    return (LISTING_STATUSES.find(x => x.key !== 'other' && x.re.test(s)) || { key: 'other' }).key;
  }

  /* from "Listing No." up to the card: the first box that also has the price,
   * and one more level (status, "Listing performance") while it still holds only this listing */
  function listingCardOf(label) {
    let withPrice = null;
    for (let e = label, depth = 0; e && e.tagName && e.tagName.toLowerCase() !== 'body' && depth < 14; e = e.parentElement, depth++) {
      const t = textOf(e);
      if ((t.match(/listing\s*no\.?/gi) || []).length > 1) break;
      if (/price\s+per\s+ticket|tickets?\s+available|you.ll\s+get/i.test(t)) { withPrice = e; break; }
    }
    if (!withPrice) return null;
    const up = withPrice.parentElement;
    if (up && up.tagName.toLowerCase() !== 'body' && (textOf(up).match(/listing\s*no\.?/gi) || []).length === 1) return up;
    return withPrice;
  }

  /* "$28.00", "€1.234,50", "Lekë2,800" — an amount and its sign, nothing else */
  const AMOUNT_ONLY = /^\s*(?:US\$|[$€£]|Lekë|Leke|Lek|RSD|USD|EUR|GBP|ALL)?\s*\d[\d.,\s ]*\s*(?:US\$|[$€£]|Lekë|Leke|Lek|L|RSD|USD|EUR|GBP|ALL|дин\.?)?\s*$/i;

  /* one listing card -> { id, status, title, venue, when, currency, price, payout, tickets,
   *                        section, row, performance, vgEventId } */
  function parseListingCard(card) {
    const money = t => (SK.profit ? SK.profit.parseMoney(t) : null);
    /* buttons are skipped, except one holding just an amount: viagogo puts the
     * price in an edit button ("$28.00 ✎") on listings whose price can be changed */
    const texts = blocksOf(card)
      .filter(b => !b.el.closest('[data-sk-line]')
        && (!b.el.closest('button, [role="button"]') || AMOUNT_ONLY.test(b.text)))
      .map(b => b.text);
    const joined = texts.join(' | ');
    const idm = LISTING_NO.exec(joined);
    if (!idm) return null;
    const at = texts.findIndex(t => LISTING_NO.test(t));
    const indexOf = re => texts.findIndex(t => re.test(t));
    const before = re => { const i = indexOf(re); return i > 0 ? texts[i - 1] : ''; };
    const after = re => { const i = indexOf(re); return i >= 0 && i + 1 < texts.length ? texts[i + 1] : ''; };

    /* Above "Listing No." sit the status and the event's name. viagogo leaves
     * the status line out altogether on a deactivated listing, so nothing
     * there means Deactivated — but only when nothing is there. A word we do
     * not recognise is kept as it is and counted as Other, because a status
     * viagogo invents later must not silently read as deactivated. */
    const head = texts.slice(0, Math.max(at, 0));
    const known = head.find(t => STATUS.test(t)) || '';
    const title = head.filter(t => t !== known).pop() || '';
    const spare = head.filter(t => t !== known && t !== title);
    const status = known || spare[0] || 'Deactivated';
    const rest = texts.slice(at + 1);
    const when = rest.find(t => parseWhen(t).day && t.length < 40) || '';
    const venue = rest.find(t => t !== when && /[a-z]{3}/i.test(fold(t)) && !/^[$€£]|price|section|tickets?\s+available/i.test(t)) || '';
    /* only a bare amount: never a number out of the date or the seats */
    const priceText = before(/^price\s+per\s+ticket$/i);
    const price = AMOUNT_ONLY.test(priceText) ? money(priceText) : null;
    const payout = money(after(/^you.ll\s+get$/i)) || money((/you.ll\s+get\s*\|?\s*([^|]+)/i.exec(joined) || [])[1]);
    const sec = texts.map(t => /^section\s+(.+?)(?:\s*[•·|,]\s*row\s+(.+))?$/i.exec(t)).find(Boolean);
    const tickets = /(\d+)\s+tickets?\s+available/i.exec(joined);
    const perf = indexOf(/^listing\s+performance$/i);
    const link = card.querySelector('a[href*="/E-"]');
    const vg = link ? /\/E-(\d+)/.exec(link.getAttribute('href') || '') : null;
    return {
      id: idm[1], status, title, venue, when,
      currency: (price && price.currency) || (payout && payout.currency) || '',
      price: price ? price.amount : null,
      payout: payout ? payout.amount : null,
      tickets: tickets ? Number(tickets[1]) : null,
      section: sec ? sec[1].trim() : '',
      row: sec && sec[2] ? sec[2].trim() : '',
      performance: perf >= 0 && texts[perf + 1] && texts[perf + 1].length <= 40 ? texts[perf + 1] : '',
      vgEventId: vg ? vg[1] : ''
    };
  }

  /* every listing card on the page -> [{ data, el }], in page order */
  function readListingCards(doc) {
    const body = doc && doc.body;
    if (!body) return [];
    const labels = [];
    const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (p && LISTING_NO.test(n.nodeValue) && !p.closest('script, style, noscript, template, [data-sk-line]')) labels.push(p);
    }
    const out = [];
    const seen = new Set();
    for (const label of labels) {
      const card = listingCardOf(label);
      if (!card || seen.has(card)) continue;
      seen.add(card);
      const data = parseListingCard(card);
      if (data && !out.some(x => x.data.id === data.id)) out.push({ data, el: card });
    }
    return out;
  }

  /* A listing card's Adjust price: up from the card while the box holds this
   * listing alone, exactly one such button (Price watch's link, used backwards
   * by the minimum profit's line: docs/plans/min-profit.md S8) -> button | null */
  function adjustOf(card) {
    const body = card && card.ownerDocument && card.ownerDocument.body;
    for (let e = card, depth = 0; e && e !== body && depth < 6; e = e.parentElement, depth++) {
      if ((textOf(e).match(/listing\s*no\.?/gi) || []).length > 1) break;
      const found = [...e.querySelectorAll('button, [role="button"]')].filter(b => /^adjust\s+price$/i.test(textOf(b).trim()));
      if (found.length === 1) return found[0];
      if (found.length > 1) return null;
    }
    return null;
  }

  /* ---------------- my.viagogo.com/listings: the pages ---------------- */
  /* The listings page paginates in the browser — the address never changes —
   * and labels none of it: the arrows are <span>s with no aria, no rel, no
   * href, no disabled and pointer-events left on in both states, and every
   * class is a build hash that rotates. The one thing that is structural is
   * the row of numbered buttons, so everything is found from those. */

  const pageNo = el => (/^\d{1,4}$/.test(textOf(el)) ? Number(textOf(el)) : null);

  /* -> { row, pages, last, prev, next } or null when the list has one page */
  function paginationOf(doc) {
    const byParent = new Map();
    for (const b of (doc || document).querySelectorAll('button')) {
      if (pageNo(b) === null || !b.parentElement) continue;
      const list = byParent.get(b.parentElement) || [];
      list.push(b);
      byParent.set(b.parentElement, list);
    }
    let row = null, pages = [];
    for (const [parent, list] of byParent) {
      /* page numbers only ever rise, left to right, even when elided as 1 2 … 7 8 */
      const nums = list.map(pageNo);
      if (list.length < 2 || nums.some((n, i) => i && n <= nums[i - 1])) continue;
      if (list.length > pages.length) { row = parent; pages = list; }
    }
    if (!row) return null;

    const kids = [...row.children];
    const at = n => kids.indexOf(n);
    const firstPage = Math.min(...pages.map(at));
    const lastPage = Math.max(...pages.map(at));
    /* the arrows are the row's non-numeric bookends, and the only ones with an icon */
    const arrows = kids.filter(k => !pages.includes(k) && k.querySelector('svg'));
    return {
      row, pages,
      last: Math.max(...pages.map(pageNo)),
      prev: arrows.find(a => at(a) < firstPage) || null,
      next: arrows.filter(a => at(a) > lastPage).pop() || null
    };
  }

  const TRANSPARENT = /^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i;

  /* Which page is open. viagogo fills the current button and leaves the others
   * clear, so the filled one wins; without a window to ask, the button holding
   * a class no other page button has is the same button. -> number or null */
  function currentPage(pag, win) {
    if (!pag || !pag.pages.length) return null;
    const style = win && win.getComputedStyle ? win.getComputedStyle.bind(win) : null;
    if (style) {
      const filled = pag.pages.filter(b => !TRANSPARENT.test(style(b).backgroundColor || 'transparent'));
      if (filled.length === 1) return pageNo(filled[0]);
    }
    const seen = new Map();
    const tokens = pag.pages.map(b => String(b.className || '').split(/\s+/).filter(Boolean));
    for (const list of tokens) for (const t of new Set(list)) seen.set(t, (seen.get(t) || 0) + 1);
    const odd = tokens.map(list => list.some(t => seen.get(t) === 1));
    return odd.filter(Boolean).length === 1 ? pageNo(pag.pages[odd.indexOf(true)]) : null;
  }

  /* A dead arrow keeps its classes and its pointer events; only the icon inside
   * fades, from opacity 1 to 0.25. Without a window to ask, an arrow that is
   * not there is dead too. */
  function arrowDead(arrow, win) {
    if (!arrow) return true;
    const icon = arrow.querySelector('svg') || arrow;
    const style = win && win.getComputedStyle ? win.getComputedStyle.bind(win) : null;
    if (!style) return false;
    const o = Number(style(icon).opacity);
    return Number.isFinite(o) && o < 0.5;
  }

  /* ---------------- www.viagogo.com event pages ---------------------- */
  /* The map is WebGL: nothing on it is readable. Everything comes from the
   * listing rows (data-listing-id, data-feature-id = "<zone>_<sprite>",
   * data-price, data-is-sold) and the map's hidden sprite sheet of sections. */

  function isEventPage(loc) {
    return !!loc && /^www\.viagogo\.com$/i.test(loc.hostname || '') && /\/E-\d+(?:[/?#]|$)/.test(loc.pathname || '');
  }

  const eventIdOf = loc => ((/\/E-(\d+)/.exec((loc && loc.pathname) || '') || [])[1] || '');

  /* the section picked on the map, from the URL: ?sections=<sprite>&ticketClasses=<zone> */
  function selectedSectionOf(loc) {
    const p = new URLSearchParams((loc && loc.search) || '');
    const sprite = (p.get('sections') || '').split(',')[0].trim();
    return /^\d+$/.test(sprite) ? { sprite, zone: (p.get('ticketClasses') || '').split(',')[0].trim() } : null;
  }

  /* every section picked, from the URL: viagogo takes several at once
   * (docs/plans/listing-scans.md section 2.5) -> [sprite] */
  function selectedSectionsOf(loc) {
    const p = new URLSearchParams((loc && loc.search) || '');
    const out = [];
    for (const x of (p.get('sections') || '').split(',')) {
      const sprite = x.trim();
      if (/^\d+$/.test(sprite) && !out.includes(sprite)) out.push(sprite);
    }
    return out;
  }

  /* the event page URL with a section selected, several (a list), or none.
   * The commas stay as they are, as the map writes them. */
  function sectionUrl(loc, section) {
    const list = (Array.isArray(section) ? section : section ? [section] : []).filter(s => s && /^\d+$/.test(String(s.sprite || '')));
    const zones = [];
    for (const s of list) if (s.zone && !zones.includes(String(s.zone))) zones.push(String(s.zone));
    const u = new URL(loc.href);
    u.searchParams.set('sections', list.map(s => s.sprite).join(','));
    u.searchParams.set('ticketClasses', zones.join(','));
    return u.toString().replace(/([?&](?:sections|ticketClasses)=[^&#]*)/g, m => m.replace(/%2C/gi, ','));
  }

  /* name, start and venue from the page's SportsEvent ld+json, else the header */
  function readEventInfo(doc) {
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try { data = JSON.parse(s.textContent); } catch (e) { continue; }
      for (const d of [].concat(data, (data && data['@graph']) || [])) {
        if (d && /Event$/.test(String(d['@type'] || '')) && d.name) {
          return { name: String(d.name), start: String(d.startDate || ''), venue: String((d.location && d.location.name) || '') };
        }
      }
    }
    const h1 = doc.querySelector('#event-detail-header h1') || doc.querySelector('h1');
    return { name: h1 ? textOf(h1) : '', start: '', venue: '' };
  }

  /* every section of the venue map -> [{ sprite, zone, label }] */
  function readSections(doc) {
    const out = [];
    const seen = new Set();
    for (const g of doc.querySelectorAll('g[sprite-identifier]')) {
      const sprite = String(g.getAttribute('sprite-identifier') || '').replace(/^s/, '');
      const text = g.querySelector('text');
      const label = text ? text.textContent.trim() : '';
      if (!/^\d+$/.test(sprite) || !label || seen.has(sprite)) continue;
      seen.add(sprite);
      const shape = g.querySelector('[eid]');
      out.push({ sprite, zone: shape ? shape.getAttribute('eid') : '', label });
    }
    return out;
  }

  /* The map's number, and the event's layout (docs/plans/listing-scans.md
   * D30, T3): every section
   * of the map, keyed by the map's number. The page carries the number in
   * its preload links (.../geojson/e1/887225.geojson) and its inline data
   * ("svgMapUrl": ".../SvgV2/887225.svg"); with neither, SK.layouts.clean
   * keys it by a hash of its section IDs. The zone stays '': viagogo's zone
   * IDs are not stable (plan section 2.5).
   * -> { market, layoutId, label: '', sections: [[id, name, '']] } or null */
  function mapNumberOf(doc) {
    for (const l of doc.querySelectorAll('link[href*="/geojson/"], link[href*="SvgV2"], img[src*="SvgV2"]')) {
      const m = /\/(?:geojson\/[^/]*\/|SvgV2\/)(\d+)\.(?:geojson|svg)/i.exec(l.getAttribute('href') || l.getAttribute('src') || '');
      if (m) return m[1];
    }
    for (const s of doc.querySelectorAll('script:not([src])')) {
      const t = s.textContent || '';
      if (t.indexOf('SvgV2') < 0) continue;
      const m = /SvgV2\\?\/(\d+)\.svg/.exec(t);
      if (m) return m[1];
    }
    return '';
  }
  /* -> the layout as above, or null when the page has no map */
  function readLayout(doc) {
    const sections = readSections(doc).map(s => [s.sprite, s.label, '']);
    if (!sections.length) return null;
    return { market: 'viagogo', layoutId: mapNumberOf(doc), label: '', sections };
  }

  /* Signed out, a row carries no listing ID: the card itself is the row then */
  const ROWS = ['#listings-container', '[data-testid="listings-container"]']
    .map(c => `${c} [data-listing-id], ${c} a.ensemble_listingCard__root`).join(', ');

  /* The card is the innermost match: viagogo now also puts data-listing-id
   * on a wrapper div (data-image-container) that has no price, feature or
   * aria-label, so a match holding another match is a wrapper, not a row. */
  const ROW_INSIDE = '[data-listing-id], a.ensemble_listingCard__root';
  const rowsOf = doc => [...doc.querySelectorAll(ROWS)].filter(el => !el.querySelector(ROW_INSIDE));

  const rowCount = doc => rowsOf(doc).length;
  /* cheap "has the top of the list changed" for waiting on the page */
  const firstRowSig = doc => { const a = rowsOf(doc)[0]; return a ? (a.getAttribute('data-listing-id') || textOf(a).slice(0, 80)) : ''; };

  /* The red label on your own cards: "Your listing - 13981313702" until
   * 2026-11, "Your tickets - 14625523298" since. */
  const isMineLabel = t => /^your\s+(?:listings?|tickets?)\b/i.test(String(t || '').trim());

  /* the listing rows loaded so far, in list order */
  function readRows(doc) {
    const money = t => (SK.profit ? SK.profit.parseMoney(t) : null);
    const out = [];
    const seen = new Set();
    for (const a of rowsOf(doc)) {
      if (seen.has(a)) continue;
      seen.add(a);
      /* no ID shown (signed out): a stand-in, unique on this page only */
      const id = String(a.getAttribute('data-listing-id') || '').replace(/\D/g, '') || `x${a.getAttribute('data-index') || out.length}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const aria = a.getAttribute('aria-label') || '';
      const feature = String(a.getAttribute('data-feature-id') || '');
      const [zone, sprite] = /^\d+_\d+$/.test(feature) ? feature.split('_') : ['', ''];
      const h3 = a.querySelector('h3[data-listing-cta-id]');
      const section = (h3 ? textOf(h3) : ((/Section\s+([^,]+)/i.exec(aria) || [])[1] || '')).replace(/^Section\s+/i, '').trim();
      const next = h3 && h3.nextElementSibling;
      const rowText = next && next.tagName === 'P' ? textOf(next) : '';
      const row = rowText ? rowText.replace(/^Row\s+/i, '') : ((/Row\s+([^,]+)/i.exec(aria) || [])[1] || '').trim();
      const price = money(a.getAttribute('data-price')) || money((/,\s*([^,]*\d[^,]*)$/.exec(aria) || [])[1]);
      const struck = a.querySelector('s');
      const was = struck ? money(textOf(struck)) : null;
      const details = [...a.querySelectorAll('.ensemble_listingCardTicketDetails__label')].map(textOf).filter(Boolean);
      const qtyText = details.find(t => /ticket/i.test(t)) || '';
      const range = /(\d+)\s*(?:-|–|to)\s*(\d+)/.exec(qtyText);
      const single = /(\d+)\s+tickets?/i.exec(qtyText);
      const kind = a.querySelector('.ensemble_listingCard__kindLabel');
      const all = textOf(a);
      const left = /only\s+(\d+)\s+left/i.exec(all);
      out.push({
        id, index: Number(a.getAttribute('data-index')) || 0, sprite, zone, section, row,
        price: price ? price.amount : null, currency: price ? price.currency || '' : '',
        was: was ? was.amount : null,
        qtyMin: range ? Number(range[1]) : single ? Number(single[1]) : null,
        qtyMax: range ? Number(range[2]) : single ? Number(single[1]) : null,
        features: details.filter(t => t !== qtyText),
        tags: [...a.querySelectorAll('.ensemble_listingCardTags__tagLabel')].map(textOf).filter(t => t && !/^only\s+\d+\s+left$/i.test(t)),
        left: left ? Number(left[1]) : null,
        mine: !!kind && isMineLabel(textOf(kind)),
        anon: !a.hasAttribute('data-listing-id'),
        sold: a.getAttribute('data-is-sold') === '1'
      });
    }
    return out;
  }

  /* ---------------- viagogo's filters, from the page's address --------
   * As the owner checked them on 2026-11-30: ?quantity=2, a section
   * picked (sections, ticketClasses), rows, estimatedFees=true (prices with fees: other numbers), instantDelivery=true
   * and listingNotes=<feature ids>; seats, seatTypes and listingQty from the
   * capture of 2026-09-17. The clean page is quantity=0 with the rest empty.
   * lt and lg are the viewer's location: never kept anywhere. */
  /* a list of picks: any value is a filter */
  const LIST_FILTERS = ['sections', 'ticketClasses', 'rows', 'seats', 'seatTypes', 'listingQty', 'listingNotes'];
  /* a switch: on unless false or 0 (quantity: 0 is "any") */
  const FILTER_KEYS = ['quantity', 'estimatedFees', 'instantDelivery'].concat(LIST_FILTERS);
  const FILTER_LIKE = /price|instant|feature/i;
  const VIEWER_KEYS = /^(?:lt|lg)$/i;
  const queryOf = loc => {
    const s = typeof loc === 'string' ? loc : String((loc && loc.search) || '');
    const q = s.includes('?') ? s.slice(s.indexOf('?') + 1) : s;
    return q.split('#')[0];
  };
  const decodePart = p => { try { return decodeURIComponent(p.replace(/\+/g, ' ')); } catch (e) { return p; } };

  /* the viagogo filters on in this address -> [{ key, value }], [] when none */
  function listFilters(loc) {
    const out = [];
    for (const part of queryOf(loc).split('&')) {
      if (!part) continue;
      const at = part.indexOf('=');
      const key = decodePart(at < 0 ? part : part.slice(0, at)).trim();
      const value = decodePart(at < 0 ? '' : part.slice(at + 1)).trim();
      if (!value || VIEWER_KEYS.test(key)) continue;
      if (!FILTER_KEYS.includes(key) && !FILTER_LIKE.test(key)) continue;
      if (!LIST_FILTERS.includes(key) && /^(?:false|0)$/i.test(value)) continue;
      out.push({ key, value });
    }
    return out;
  }

  /* "Show more": the only pagination; it leaves the page when everything is loaded */
  function showMoreButton(doc) {
    return [...doc.querySelectorAll('#listings-container button, [data-testid="listings-container"] button, [data-testid="ExpandableScrollContainer"] button')]
      .find(b => /^(show|load)\s+more$/i.test(textOf(b))) || null;
  }

  /* "Showing 20 of 39" */
  function listFooter(doc) {
    const c = doc.querySelector('#listings-container, [data-testid="listings-container"]');
    const m = c ? /showing\s+(\d+)\s+of\s+(\d+)/i.exec(textOf(c)) : null;
    return m ? { shown: Number(m[1]), total: Number(m[2]) } : null;
  }

  /* ---------------- a listing next to its request ------------------ */

  const DIFF_RANK = { bad: 0, warn: 1, info: 2 };
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const sameCode = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

  /* Where a listing, as its card shows it now, says something its Seat
   * Tracker request does not. Never guesses why: a listing with fewer
   * tickets may have sold some or been edited, so it only says it differs.
   * card: { tickets, section, title, when, status }
   * req:  { num, qty, code, eventKey, done }
   * -> [{ key, level: bad|warn|info, short, text, fixQty? }], most serious first */
  function listingDiffs(card, req, events) {
    const out = [];
    if (!card || !req) return out;
    const evs = events || [];
    const label = ev => (ev ? `[${ev.num}] ${ev.title}` : 'another event');

    const t = Number(card.tickets), q = Number(req.qty);
    if (card.tickets !== null && card.tickets !== undefined && Number.isFinite(t) && Number.isFinite(q) && t !== q) {
      const n = Math.abs(t - q);
      out.push(t < q
        ? { key: 'tickets', level: 'warn', short: `${t} vs ${q} tickets`, fixQty: t,
            text: `The listing has ${plural(n, 'ticket')} fewer than request #${req.num}: ${t} listed, the request is for ${q}.` }
        : { key: 'tickets', level: 'bad', short: `${t} vs ${q} tickets`, fixQty: t,
            text: `The listing has ${plural(n, 'ticket')} more than request #${req.num} covers: ${t} listed, the request is for ${q}.` });
    }

    const ev = evs.find(e => e.key === req.eventKey) || null;
    const sf = sectorFor(ev, card.section);
    if ((sf.how === 'matched' || sf.how === 'remembered') && req.code && !sameCode(sf.code, req.code)) {
      out.push({ key: 'section', level: 'bad', short: 'other section',
        text: `The listing's section ${card.section} is ${sf.code} here; request #${req.num} is for ${req.code}.` });
    }

    const pick = pickEvent(card, evs);
    if (pick && req.eventKey && pick.key !== req.eventKey) {
      out.push({ key: 'event', level: 'bad', short: 'other event',
        text: `The listing looks like ${label(evs.find(e => e.key === pick.key))}; request #${req.num} is on ${label(ev)}.` });
    }

    const kind = listingStatus(card.status);
    if (!req.done && (kind === 'sold' || kind === 'deactivated')) {
      out.push({ key: 'status', level: 'warn', short: 'listing not active',
        text: `The listing is "${card.status}" on viagogo, but request #${req.num} is still open and scanned.` });
    } else if (req.done && kind === 'active') {
      out.push({ key: 'status', level: 'info', short: 'request done',
        text: `Request #${req.num} is marked done, but the listing is still active on viagogo.` });
    }

    return out.sort((a, b) => DIFF_RANK[a.level] - DIFF_RANK[b.level]);
  }

  /* the most serious level in a list of differences, or '' */
  const worstDiff = diffs => (diffs && diffs.length ? diffs[0].level : '');

  /* The last time a field changed in a listing's saved history.
   * -> { from, to, at } | null */
  function lastChange(history, key) {
    const h = Array.isArray(history) ? history : [];
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1][key], b = h[i][key];
      if (a !== undefined && b !== undefined && a !== null && b !== null && String(a) !== String(b)) return { from: a, to: b, at: h[i].at };
    }
    return null;
  }

  /* ---------------- My listings, from viagogo's own JSON ------------ *
   * The listings page loads its list from /listings/getListings, page by
   * page, with the seller's cookies only — the same way My Sales uses
   * /sales/getSales. Reading it gives every listing in every status in a few
   * requests, without turning a single page.
   *
   * As captured on 2026-10-08:
   *   GET /listings/getListings?filters=STATUS:ACTIVE|PENDING|DEACTIVATED|EXPIRED
   *       &sort=action_date asc&page=N&pageSize=N&isMLBLinked=false
   *   -> { NumFound, Listing: [{ Id, Status, EventId, EventDescription,
   *        EventDateSimplifiedStr, VenueDescription, City, Country, Section,
   *        Rows, Quantity, QuantityRemain, PricePerTicket{Amount,Currency},
   *        PayoutPerTicket{Amount,Currency}, PriceDetails{TotalProceeds},
   *        PreDelivered … }] }
   *   PreDelivered is false while the card says "Instant download pending",
   *   true once the tickets are uploaded (the app's inventory asks for a lot
   *   for an uploaded listing no lot covers).
   *   Pages start at 1; a page past the end is empty. The "Sold" choice on
   *   the page sends EXPIRED. Unknown filter values are ignored, not refused —
   *   a typo would quietly return everything. PricePerTicket is the price the
   *   seller set; DisplayPricePerTicket and PricingRecommendation hold
   *   placeholders and are never read. viagogo's recommended price is
   *   never read at all (not worth a request per listing). "Listing
   *   performance" is not in it either — the page works it out itself — so
   *   a listing read here keeps the one its card showed. ------------------------------------------------------------- */

  const API_STATUSES = 'ACTIVE|PENDING|DEACTIVATED|EXPIRED';

  /* every status, page N; q narrows to one listing number (or an event name) */
  function listingsApiUrl(page, size, q) {
    const filters = `STATUS:${API_STATUSES}` + (q ? `,Q:${String(q).replace(/[,|]/g, ' ').trim()}` : '');
    return `/listings/getListings?filters=${encodeURIComponent(filters)}&sort=${encodeURIComponent('action_date asc')}&page=${page}&pageSize=${size}&isMLBLinked=false`;
  }

  const apiList = json => (json && Array.isArray(json.Listing) ? json.Listing : []);
  const apiTotal = json => {
    const n = Number(json && json.NumFound);
    return Number.isFinite(n) ? n : null;
  };

  /* one item of getListings -> the same shape parseListingCard gives */
  function listingFromApi(x) {
    if (!x) return null;
    const id = String(x.Id === null || x.Id === undefined ? '' : x.Id).replace(/\D/g, '');
    if (id.length < 5) return null;
    const str = (v, n) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 200);
    const amount = m => {
      const n = Number(m && typeof m === 'object' ? (m.Amount !== undefined ? m.Amount : m.amount) : m);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };
    const money = x.PricePerTicket || {};
    const currency = /^[A-Z]{3}$/.test(String(money.Currency || '')) ? String(money.Currency)
      : /^[A-Z]{3}$/.test(String((x.PayoutPerTicket || {}).Currency || '')) ? String(x.PayoutPerTicket.Currency) : '';
    const left = x.QuantityRemain !== null && x.QuantityRemain !== undefined ? Number(x.QuantityRemain) : Number(x.Quantity);
    const tickets = Number.isFinite(left) ? Math.max(0, Math.round(left)) : null;
    /* the card's "You'll get" is for the tickets still listed */
    const per = amount(x.PayoutPerTicket);
    const proceeds = amount(x.PriceDetails && x.PriceDetails.TotalProceeds);
    const payout = per !== null && tickets !== null ? Math.round(per * tickets * 100) / 100 : proceeds;
    return {
      id,
      status: str(x.Status, 30),
      title: SK.util.to24h(str(x.EventDescription, 200)),
      venue: [x.VenueDescription, x.City, x.Country].map(v => str(v, 80)).filter(v => v && v !== 'null').join(', '),
      when: SK.util.to24h(str(x.EventDateSimplifiedStr || x.EventDateStr, 60)),   // "Thu, 15 Oct • 18:45"
      currency,
      price: amount(x.PricePerTicket),
      payout,
      tickets,
      section: str(x.Section, 40),
      row: str(x.Rows, 20),
      performance: '',
      vgEventId: String(x.EventId === null || x.EventId === undefined ? '' : x.EventId).replace(/\D/g, ''),
      /* PreDelivered: the tickets are uploaded (the card says "Instant
       * download pending" while they are not); null when the JSON leaves it out */
      uploaded: x.PreDelivered === true ? true : x.PreDelivered === false ? false : null
    };
  }

  SK.viagogo = {
    listingDiffs, worstDiff, lastChange,
    isEventPage, eventIdOf, selectedSectionOf, selectedSectionsOf, sectionUrl, readEventInfo, readSections, mapNumberOf, readLayout, readRows, isMineLabel, rowCount, firstRowSig, showMoreButton, listFooter,
    listFilters,
    isListingsPage, isPricePage, readListingCards, parseListingCard, listingStatus, LISTING_STATUSES,
    paginationOf, currentPage, arrowDead, sweepUrl, sweepReady, SWEEP_TABS,
    isConfirmedPage, readListings, parseCard, parseDetails, readSellDetails, readPriceStep, sellFlowId, adjustOf, parseWhen, titleWords,
    listingKey, sectionKey, scoreEvent, eventOfVg, pickEvent, sectorFor,
    listingsApiUrl, apiList, apiTotal, listingFromApi, API_STATUSES, localeOf, pagePath
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
