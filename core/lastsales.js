/* ------------------------------------------------------------------
 * Seat Tracker - viagogo's "just sold" toast on the sell pages
 *
 * While you list tickets (sell.viagogo.com/…/Secure/Pipeline/Sell/…)
 * viagogo shows the event's last sale in a toast, bottom right:
 *
 *   "Tickets for Albania vs Finland - Nations League were just purchased!"
 *   "S205 • 3 tickets"   "$82.24"   "Just sold!"
 *
 * It has no time and no ID, so a sale is told apart from the one before
 * only by what it shows: the same section, tickets and price as the last
 * one saved for that event is the same sale, and is skipped; anything else
 * is a new sale, saved with the time it was first read. One sale is read
 * by several readers (the scan asking viagogo, any open sell page's toast),
 * each wording it a little differently, so "the same" is not "identical":
 * see compare(). Sales are kept in dollars (see inDollars). The class names
 * are generated, so the toast is read by its text alone.
 *
 * Pure: used by the sell-page watcher, the service worker, the drawers
 * and (copied by sync-core) the phone app.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const HOST = /(^|\.)viagogo\.com$/i;
  const LOCALE = /^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i;

  /* every step of listing tickets except the confirmation at the end */
  function isSellPage(loc) {
    if (!loc || !HOST.test(loc.hostname || '')) return false;
    const path = String(loc.pathname || '').replace(LOCALE, '');
    return /^\/secure\/pipeline\/sell\//i.test(path) && !/^\/secure\/pipeline\/sell\/confirmed/i.test(path);
  }

  /* the sell flow's own ID (…/TicketDetails/Quantity?ID=<guid>): the same across reloads */
  const pipelineIdOf = loc => {
    try { return new URLSearchParams((loc && loc.search) || '').get('ID') || ''; } catch (e) { return ''; }
  };

  /* a viagogo event ID somewhere in the URL (?EventId=161613530) */
  function eventIdIn(loc) {
    let p;
    try { p = new URLSearchParams((loc && loc.search) || ''); } catch (e) { return ''; }
    for (const [k, v] of p) if (/^eventid$/i.test(k) && /^\d{5,}$/.test(v)) return v;
    return '';
  }

  /* ---------------- text --------------------------------------------- */

  const fold = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  /* which viagogo event, by its name: "Albania vs Finland - Nations League" -> "albaniavsfinlandnationsleague".
   * The date is kept on the sale but not in the key: the sell page does not always show it. */
  const vgKeyOf = title => fold(title).replace(/[^a-z0-9]/g, '').slice(0, 120);

  const SOLD = /\bwere just purchased\b|\bwas just purchased\b|\bjust sold\b/i;
  const TITLE = /tickets?\s+for\s+(.+?)\s+(?:were|was)\s+just\s+purchased/i;
  const TICKETS = /^(\d{1,3})\s*(?:e-?)?tickets?$/i;
  const BULLET = /\s*[•·|]\s*/;

  const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg']);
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

  /* the smallest pieces of text inside a box, in page order */
  function blocksOf(rootEl) {
    const out = [];
    const visit = el => {
      if (SKIP.has(el.tagName.toLowerCase())) return;
      const kids = [...el.children].filter(c => textOf(c));
      const own = [...el.childNodes].some(c => c.nodeType === 3 && c.nodeValue.trim());
      if (!kids.length || own) { const t = textOf(el); if (t) out.push(t); return; }
      kids.forEach(visit);
    };
    visit(rootEl);
    return out;
  }

  const moneyOf = t => (SK.profit && SK.profit.parseMoney ? SK.profit.parseMoney(t) : null);
  /* a line that is a price and nothing else: "$82.24", "€ 1,045.00", "84 Lek" */
  const priceOnly = t => /^[^\d\s]{0,4}\s*\d[\d.,\s]*\s*[^\d\s]{0,5}$/.test(t) && !TICKETS.test(t);

  /* What the toast's lines say -> { title, section, row, tickets, price, currency } | null.
   * lines: the toast's text pieces, in order. */
  function parseToast(lines) {
    const all = lines.join(' ');
    const t = TITLE.exec(all);
    let section = '', row = '', tickets = null, price = null, currency = '';
    for (const line of lines) {
      const parts = line.split(BULLET).map(s => s.trim()).filter(Boolean);
      const q = parts.findIndex(p => TICKETS.test(p));
      if (q < 0 || tickets !== null) continue;
      tickets = Number(TICKETS.exec(parts[q])[1]);
      for (const p of parts.slice(0, q)) {
        const r = /^row\s+(.+)$/i.exec(p);
        if (r) row = r[1];
        else if (!section) section = p.replace(/^(?:section|sector|block)\s*:?\s*/i, '');
      }
    }
    for (const line of lines) {
      if (price !== null || !priceOnly(line)) continue;
      const m = moneyOf(line);
      if (m && m.amount > 0) { price = m.amount; currency = m.currency || ''; }
    }
    if (!t || !section || !(tickets > 0) || price === null) return null;
    return { title: t[1].trim(), section, row, tickets, price, currency };
  }

  /* the toast on the page -> { title, section, row, tickets, price, currency, el } | null */
  function readToast(doc) {
    const body = doc && doc.body;
    if (!body) return null;
    const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || !SOLD.test(n.nodeValue) || p.closest('script, style, noscript, template, [data-sk-panel], [data-sk-line]')) continue;
      /* climb to the smallest box holding the title, the tickets and a price */
      for (let e = p, depth = 0; e && e !== body && depth < 8; e = e.parentElement, depth++) {
        const text = textOf(e);
        if ((text.match(/just purchased/gi) || []).length > 1) break;
        if (!TITLE.test(text) || !/\d\s*tickets?\b/i.test(text)) continue;
        const sale = parseToast(blocksOf(e));
        if (sale) return Object.assign(sale, { el: e });
      }
    }
    return null;
  }

  /* The event's date, from the sell page's own heading: the closest box to
   * the event's name (outside the toast) that also shows a date. */
  function whenNear(doc, title, skip) {
    const body = doc && doc.body;
    const want = vgKeyOf(title);
    const parse = SK.viagogo && SK.viagogo.parseWhen;
    if (!body || !want || !parse) return '';
    const walker = doc.createTreeWalker(body, 4);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || (skip && skip.contains(p)) || p.closest('script, style, noscript, template, [data-sk-panel]')) continue;
      if (vgKeyOf(n.nodeValue) !== want) continue;
      for (let e = p, depth = 0; e && e !== body && depth < 5; e = e.parentElement, depth++) {
        if (skip && e.contains(skip)) break;
        const text = textOf(e);
        if (text.length > 400) break;
        if (parse(text).day) {
          const line = blocksOf(e).find(b => parse(b).day && vgKeyOf(b) !== want);
          return line || '';
        }
      }
    }
    return '';
  }

  /* a link to the event on the page: …/E-161613530 */
  function eventIdOnPage(doc) {
    for (const a of (doc && doc.querySelectorAll ? doc.querySelectorAll('a[href*="/E-"]') : [])) {
      const m = /\/E-(\d{5,})(?:[/?#]|$)/.exec(a.getAttribute('href') || '');
      if (m) return m[1];
    }
    return '';
  }

  /* viagogo's "you look like a bot" page: stop everything when it shows */
  const BLOCKED = /access (?:temporarily )?(?:restricted|denied)|automated \(bot\) activity|unusual (?:traffic|activity)|verify (?:that )?you are (?:a )?human|are you a robot|press (?:&|and) hold/i;
  function isBlockPage(doc) {
    if (!doc) return false;
    const t = `${doc.title || ''} ${doc.body ? String(doc.body.innerText || doc.body.textContent || '').slice(0, 4000) : ''}`;
    return BLOCKED.test(t);
  }

  /* ---------------- one sale ---------------------------------------- */

  const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

  /* what a page sends, cleaned -> sale | null */
  function clean(x) {
    if (!x) return null;
    const title = SK.util.to24h(String(x.title || '').trim().slice(0, 200));
    const section = String(x.section || '').trim().slice(0, 40);
    const tickets = num(x.tickets);
    const price = num(x.price);
    if (!title || !section || !(tickets > 0 && tickets < 1000) || !(price > 0)) return null;
    const cur = String(x.currency || '').toUpperCase();
    return {
      vgKey: vgKeyOf(title), title, section, row: String(x.row || '').trim().slice(0, 20),
      tickets: Math.round(tickets), price: Math.round(price * 100) / 100,
      currency: /^[A-Z]{3}$/.test(cur) ? cur : '',
      when: SK.util.to24h(String(x.when || '').trim().slice(0, 80)),
      vgEventId: /^\d{5,}$/.test(String(x.vgEventId || '')) ? String(x.vgEventId) : '',
      /* the listing it sold from: only viagogo's own answer has it, the toast on the page does not */
      listingId: /^\d{4,}$/.test(String(x.listingId || '')) ? String(x.listingId) : ''
    };
  }

  /* what makes two sightings the same sale, to the cent (the sell page uses
   * it to send one toast once; compare() is looser, see there) */
  const fingerprint = s => [s.vgKey || vgKeyOf(s.title), fold(s.section).replace(/[^a-z0-9]/g, ''), fold(s.row).replace(/[^a-z0-9]/g, ''),
    Number(s.tickets) || 0, (Number(s.price) || 0).toFixed(2), s.currency || ''].join('|');

  /* A section the way both readers write it: viagogo's answer says "BLOCK E",
   * the toast's line is read without the word ("E"). -> "e" */
  const SECTION_WORD = /^(?:section|sector|block)\s*:?\s*/;
  function sectionKey(section) {
    const f = fold(section);
    return f.replace(SECTION_WORD, '').replace(/[^a-z0-9]/g, '') || f.replace(/[^a-z0-9]/g, '');
  }

  /* ---------------- kept in dollars --------------------------------- */

  /* Every sale is kept in dollars: nobody in the team sells in anything else
   * (the team's rule, 2026-12-02). viagogo still answers some reads in lek,
   * most likely the ones asked with a sell session the scan started by itself
   * (viagogo gives it the Albanian event's own currency, where a session from
   * your own sell page is in your dollars). So a price in another currency is
   * turned into dollars at the team's rate of its day, before it is compared
   * or saved. */
  const KEEP_CURRENCY = 'USD';

  /* -> (amount, currency, at) -> dollars | null, from the team's rates by day
   * ({ '2026-12-01': { USD: 82, EUR: 95.6 } }: lek per unit) and the manual
   * ones (`override`, today only). null: no rate for that currency. */
  function dollarsWith(fxByDay, override) {
    return (amount, currency, at) => {
      const P = SK.profit;
      const n = Number(amount);
      if (!(n > 0)) return null;
      const cur = currency || KEEP_CURRENCY;
      if (cur === KEEP_CURRENCY) return n;
      if (!P || !P.pickRates) return null;
      const rates = P.pickRates(fxByDay, override, at).rates;
      const from = P.rateOf(rates, cur), usd = P.rateOf(rates, KEEP_CURRENCY);
      return from && usd ? Math.round((n * from / usd) * 100) / 100 : null;
    };
  }

  /* a cleaned sale with its price in dollars -> sale | null (no rate to turn it) */
  function inDollars(sale, toUsd, at) {
    if (!sale) return null;
    const cur = sale.currency || KEEP_CURRENCY;
    if (cur === KEEP_CURRENCY) return Object.assign({}, sale, { currency: KEEP_CURRENCY });
    const usd = toUsd ? toUsd(sale.price, cur, at) : null;
    return usd > 0 ? Object.assign({}, sale, { price: usd, currency: KEEP_CURRENCY }) : null;
  }

  /* viagogo's price is the viewer's converted display price: one sale reads
   * $185.26, then $185.28, then $185.26 again as the rate moves (2026-11-29).
   * Two prices this close (a share of the higher one) are the same price. */
  const PRICE_DRIFT = 0.02;
  const nearPrice = (a, b) => {
    const x = Number(a) || 0, y = Number(b) || 0;
    return Math.abs(x - y) <= PRICE_DRIFT * Math.max(x, y);
  };

  /* The newest sale saved for the same event, and whether `sale` is it.
   * The same event: the same name and, when both carry one, the same viagogo
   * event ID (the name leaves the date out, so two nights of one show would
   * share one "newest sale", 2026-11-28).
   * One sale reaches us through several readers (viagogo's answer to the
   * scan, the toast of any sell page someone has open), each writing it a
   * little differently: "BLOCK E" or "E", $106.35 or 8,722 L, a few cents
   * apart. Any difference saved it again, and with two readers taking turns
   * that was every read (2026-12-02). So the same sale is the same number of
   * tickets, and
   *   - both carry viagogo's listing ID: the same listing, whatever the
   *     section's wording, the currency or the price say (another listing is
   *     always another sale);
   *   - else (a toast has no listing): the same section (sectionKey), the
   *     same row when both show one, and a price within PRICE_DRIFT once both
   *     are in dollars (opts.toUsd turns an older row's lek; with no rate the
   *     prices are not compared).
   * -> { latest, same } */
  function compare(saved, sale, opts) {
    const toUsd = (opts && opts.toUsd) || null;
    const key = sale.vgKey || vgKeyOf(sale.title);
    const id = String(sale.vgEventId || '');
    const mine = s => (s.vgKey || vgKeyOf(s.title)) === key && !(id && s.vgEventId && String(s.vgEventId) !== id);
    const latest = (saved || []).filter(mine)
      .sort((a, b) => (b.firstSeen || 0) - (a.firstSeen || 0))[0] || null;
    if (!latest) return { latest, same: false };
    if ((Number(latest.tickets) || 0) !== (Number(sale.tickets) || 0)) return { latest, same: false };
    if (latest.listingId && sale.listingId) return { latest, same: String(latest.listingId) === String(sale.listingId) };
    if (sectionKey(latest.section) !== sectionKey(sale.section)) return { latest, same: false };
    const rowA = fold(latest.row).replace(/[^a-z0-9]/g, ''), rowB = fold(sale.row).replace(/[^a-z0-9]/g, '');
    if (rowA && rowB && rowA !== rowB) return { latest, same: false };
    const usd = (s, at) => ((s.currency || KEEP_CURRENCY) === KEEP_CURRENCY ? Number(s.price) : toUsd ? toUsd(s.price, s.currency, at) : null);
    const a = usd(latest, latest.firstSeen || Date.now()), b = usd(sale, sale.firstSeen || Date.now());
    return { latest, same: a > 0 && b > 0 ? nearPrice(a, b) : true };
  }

  /* The price split over the tickets: the toast's price is taken to be for
   * all of them. -> { total, each } (each = null without a ticket count) */
  function priceSplit(s) {
    const total = Number(s && s.price);
    const n = Number(s && s.tickets);
    if (!(total > 0)) return { total: null, each: null };
    return { total, each: n > 0 ? Math.round((total / n) * 100) / 100 : null };
  }

  /* "$100 | $25/pc"; one ticket is just "$21.75". fmt: (amount, currency) -> text */
  function priceText(s, fmt) {
    const { total, each } = priceSplit(s);
    if (total === null) return '?';
    const cur = (s && s.currency) || 'USD';
    return Number(s.tickets) > 1 && each !== null ? `${fmt(total, cur)} | ${fmt(each, cur)}/pc` : fmt(total, cur);
  }

  /* Sales by the day they were first read (this computer's days), newest
   * day first, each keeping its sales' order.
   * -> [{ day: 'YYYY-MM-DD', at, sales, tickets }] */
  function byDay(list) {
    const out = [];
    const index = new Map();
    for (const s of list || []) {
      const d = new Date(s.firstSeen || 0);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      let g = index.get(key);
      if (!g) { g = { day: key, at: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), sales: [], tickets: 0 }; index.set(key, g); out.push(g); }
      g.sales.push(s);
      g.tickets += Number(s.tickets) || 0;
    }
    return out.sort((a, b) => b.at - a.at);
  }

  /* The sectors a list of sales was in, for the per-sector filter: one per
   * sectionKey ("BLOCK E" and "E" are one), by name (101 before 105 before E).
   * section: the name its first sale in the list gave.
   * -> [{ key, section, sales, tickets }] */
  function sectorsIn(list) {
    const index = new Map();
    for (const s of list || []) {
      const key = sectionKey(s.section);
      if (!key) continue;
      let g = index.get(key);
      if (!g) { g = { key, section: String(s.section).trim(), sales: 0, tickets: 0 }; index.set(key, g); }
      g.sales++;
      g.tickets += Number(s.tickets) || 0;
    }
    return [...index.values()].sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  }

  /* the sales in any of the picked sectors (keys from sectorsIn); none picked: all of them */
  function inSectors(list, keys) {
    const picked = new Set(keys || []);
    if (!picked.size) return list || [];
    return (list || []).filter(s => picked.has(sectionKey(s.section)));
  }

  /* ---------------- the charts (the app's Sold tab) ------------------
   * One event's sales, counted for its three charts: the price per ticket
   * over time, the tickets sold per day, the price per ticket per sector.
   * Every price is per ticket and in dollars (inDollars, then priceSplit):
   * a sale of four and a sale of one are only alike that way. */

  /* the middle of some numbers (the mean of the two middle ones), null for none */
  function median(nums) {
    const a = (nums || []).filter(n => typeof n === 'number' && isFinite(n)).sort((x, y) => x - y);
    if (!a.length) return null;
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /* the q-quantile (0..1) of sorted numbers, between the two nearest */
  function quantile(sorted, q) {
    if (!sorted || !sorted.length) return null;
    const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }

  /* a time's day on this computer -> { day: 'YYYY-MM-DD', at: its midnight } */
  function dayOf(t) {
    const d = new Date(t || 0);
    return {
      day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      at: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    };
  }

  /* one sale's price per ticket in dollars, null when it has none (or no rate) */
  function eachUsd(s, toUsd) {
    const d = inDollars(s, toUsd, (s && s.firstSeen) || Date.now());
    return d ? priceSplit(d).each : null;
  }

  /* The sectors with the most tickets sold, most first: the ones the charts
   * colour (the rest are "Other"). Give it ALL the event's sales, not the
   * period's, so a sector keeps its colour when the period or the picked
   * sectors change. -> [key] */
  function topSectors(list, n) {
    return sectorsIn(list).sort((a, b) => b.tickets - a.tickets || a.key.localeCompare(b.key, undefined, { numeric: true }))
      .slice(0, Math.max(0, n || 0)).map(s => s.key);
  }

  /* Sales over time, oldest first, for the price chart and the per-day bars.
   * points: one per sale with a price, at the time it was first read.
   * days: every day from the first sale's to the last's (or opts.to's),
   *   empty ones too, so the bars keep the real spacing of time; a day's
   *   median is its sales' price per ticket, null on a day with none.
   * opts: { toUsd, to } (to: a time the days run to, e.g. now)
   * -> { points: [{ at, each, tickets, key, section, sale }],
   *      days: [{ day, at, sales, tickets, median, bySector: { key: tickets } }],
   *      noPrice } (noPrice: sales with no price per ticket, left off the price chart) */
  function overTime(list, opts) {
    const toUsd = (opts && opts.toUsd) || null;
    const sales = (list || []).filter(s => s && s.firstSeen > 0).slice().sort((a, b) => a.firstSeen - b.firstSeen);
    const points = [];
    let noPrice = 0;
    const byDayKey = new Map();
    for (const s of sales) {
      const key = sectionKey(s.section);
      const each = eachUsd(s, toUsd);
      if (each > 0) points.push({ at: s.firstSeen, each, tickets: Number(s.tickets) || 0, key, section: String(s.section || '').trim(), sale: s });
      else noPrice++;
      const d = dayOf(s.firstSeen);
      let g = byDayKey.get(d.day);
      if (!g) { g = { day: d.day, at: d.at, sales: 0, tickets: 0, prices: [], bySector: {} }; byDayKey.set(d.day, g); }
      g.sales++;
      g.tickets += Number(s.tickets) || 0;
      if (key) g.bySector[key] = (g.bySector[key] || 0) + (Number(s.tickets) || 0);
      if (each > 0) g.prices.push(each);
    }
    const days = [];
    if (sales.length) {
      const last = Math.max(sales[sales.length - 1].firstSeen, Number(opts && opts.to) || 0);
      const end = dayOf(last).at;
      const d = new Date(dayOf(sales[0].firstSeen).at);
      /* by the calendar, not by 24 hours: a clock change leaves a day at 23 or 25 */
      for (let i = 0; d.getTime() <= end && i < 3660; i++, d.setDate(d.getDate() + 1)) {
        const k = dayOf(d.getTime());
        const g = byDayKey.get(k.day);
        days.push(g ? { day: g.day, at: g.at, sales: g.sales, tickets: g.tickets, median: median(g.prices), bySector: g.bySector }
          : { day: k.day, at: k.at, sales: 0, tickets: 0, median: null, bySector: {} });
      }
    }
    return { points, days, noPrice };
  }

  /* Each sector's prices per ticket, the best-paying first (by median, then
   * by tickets): its sales' prices, low, high, the middle half (q1..q3).
   * A sector with no priced sale is left out.
   * -> [{ key, section, sales, tickets, prices, median, low, high, q1, q3 }] */
  function sectorPrices(list, opts) {
    const toUsd = (opts && opts.toUsd) || null;
    const index = new Map();
    for (const s of list || []) {
      const key = sectionKey(s && s.section);
      if (!key) continue;
      const each = eachUsd(s, toUsd);
      if (!(each > 0)) continue;
      let g = index.get(key);
      if (!g) { g = { key, section: String(s.section).trim(), sales: 0, tickets: 0, prices: [] }; index.set(key, g); }
      g.sales++;
      g.tickets += Number(s.tickets) || 0;
      g.prices.push(each);
    }
    return [...index.values()].map(g => {
      const p = g.prices.slice().sort((a, b) => a - b);
      return Object.assign(g, { prices: p, median: median(p), low: p[0], high: p[p.length - 1], q1: quantile(p, 0.25), q3: quantile(p, 0.75) });
    }).sort((a, b) => b.median - a.median || b.tickets - a.tickets || a.key.localeCompare(b.key, undefined, { numeric: true }));
  }

  const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  /* "Today · 6 Nov", "Yesterday · 5 Nov", "Tue 3 Nov" (a year only when it is not this one) */
  function dayLabel(at, now) {
    const d = new Date(at);
    const t = new Date(now || Date.now());
    const days = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    const date = `${d.getDate()} ${MONTH_ABBR[d.getMonth()]}${d.getFullYear() !== t.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
    return days === 0 ? `Today · ${date}` : days === 1 ? `Yesterday · ${date}` : `${DAY_ABBR[d.getDay()]} ${date}`;
  }

  /* "Today · 6 Nov · 20 tickets · 5 sales" */
  const dayLine = (g, now) => `${dayLabel(g.at, now)} · ${g.tickets} ticket${g.tickets === 1 ? '' : 's'} · ${g.sales.length} sale${g.sales.length === 1 ? '' : 's'}`;

  /* The day an event is on, short: "Sat 26 Sep" (a year only when it is not
   * this one). ymd: "2026-09-26"; anything else (viagogo's own date text,
   * "Sat, 26 Sep") is kept as it is, without its commas. */
  function eventDay(ymd, now) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
    if (!m) return String(ymd || '').replace(/,/g, '').replace(/\s+/g, ' ').trim();
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    const year = new Date(now || Date.now()).getFullYear();
    return `${DAY_ABBR[d.getUTCDay()]} ${+m[3]} ${MONTH_ABBR[+m[2] - 1]}${+m[1] !== year ? ` ${m[1]}` : ''}`;
  }

  /* A sale's event as the Last sales and Just sold lists name it (owner
   * 2026-12-11): "Max Amini · Sat 26 Sep", its name and day, no #number.
   * The tracked event's (eventTitle, eventDate "YYYY-MM-DD"), else viagogo's
   * own title and date text (title, when). '' with no name. */
  function eventLine(sale, now) {
    const s = sale || {};
    const name = String(s.eventTitle || s.title || '').trim();
    if (!name) return '';
    const day = eventDay(s.eventTitle ? s.eventDate || s.when : s.when, now);
    return day ? `${name} · ${day}` : name;
  }

  /* Is this sale one of `ev`'s? ev: { vgEventId?, eventKey?, title?, when? }.
   * The viagogo event ID first, then the tracked event, then the name (and the
   * date, when both show one). */
  function sameEvent(sale, ev) {
    if (!sale || !ev) return false;
    if (sale.vgEventId && ev.vgEventId) return sale.vgEventId === String(ev.vgEventId);
    if (ev.eventKey && sale.eventKey) return sale.eventKey === ev.eventKey;
    if (!ev.title || (sale.vgKey || vgKeyOf(sale.title)) !== vgKeyOf(ev.title)) return false;
    const parse = SK.viagogo && SK.viagogo.parseWhen;
    if (!parse || !sale.when || !ev.when) return true;
    const a = parse(sale.when), b = parse(ev.when);
    return !(a.day && b.day) || (a.day === b.day && a.month === b.month);
  }

  /* an event's sales, newest first */
  const forEvent = (list, ev) => (list || []).filter(s => sameEvent(s, ev)).sort((a, b) => (b.firstSeen || 0) - (a.firstSeen || 0));

  /* ---------------- refreshing the page ------------------------------ */

  /* minutes between reloads a person can pick; 0 is off */
  const EVERY = [5, 10, 15, 30, 60];
  const DEFAULT_EVERY = 15;
  /* never two reloads of viagogo pages (any tab) closer than this */
  const MIN_GAP_MS = 90 * 1000;
  /* after a block page, nothing reloads for this long */
  const BLOCK_PAUSE_MS = 6 * 3600 * 1000;

  /* the next wait: `minutes` ± 20 %, so reloads never fall on a beat */
  function nextDelay(minutes, rand) {
    const r = typeof rand === 'number' ? rand : Math.random();
    const base = Math.max(EVERY[0], Number(minutes) || DEFAULT_EVERY) * 60000;
    return Math.round(base * (0.8 + 0.4 * r));
  }

  /* ---------------- every event's sell page ------------------------ */

  /* viagogo's own Sell button: it starts a selling session for the event and
   * sends you on to …/Sell/TicketDetails/Quantity?ID=<session> */
  function sellUrl(vgEventId) {
    const id = String(vgEventId || '').replace(/\D/g, '');
    return id.length >= 5 ? `https://www.viagogo.com/ww/Secure/Pipeline/Sell/Initialise?EventID=${id}` : '';
  }

  /* viagogo's sign-in page, where a sell page sends a browser that is signed out */
  function isLoginPage(loc) {
    if (!loc || !HOST.test(loc.hostname || '')) return false;
    return /(^|\/)(login|signin|sign-in|logon)(\/|$|\?)/i.test(String(loc.pathname || '').replace(LOCALE, '') + '/');
  }

  /* An event date with no year ("Sat, 18 Oct · 20:45") is past when it fell
   * 2 to 200 days ago this year: an older one is next year's. Unreadable = not past. */
  function isPastWhen(when, now) {
    const parse = SK.viagogo && SK.viagogo.parseWhen;
    if (!parse || !when) return false;
    const d = parse(when);
    if (!d.day || !d.month) return false;
    const at = new Date(now || Date.now());
    const day = new Date(at.getFullYear(), d.month - 1, d.day).getTime();
    const ago = (at.getTime() - day) / 86400000;
    return ago >= 2 && ago <= 200;
  }

  /* The viagogo events the last-sales scan visits, and the ones set aside.
   *   on its own: every event someone in the team has a listing on, seen in
   *               the last `days` days and not over yet ('yours' / 'team');
   *   by hand:    the team's list (team setting lastSaleEvents):
   *               { <vgEventId>: { mode: 'add' | 'off', every, title, when } }
   *               'add' scans an event nobody lists on (research), 'off'
   *               leaves out one that would be scanned on its own, and
   *               `every` gives one event its own interval.
   *   linked:     every viagogo event an event's links hold (phase 2, plan
   *               2.7), while the event is not cancelled and not over,
   *               whether or not anyone lists on it ('event'); no 14-day
   *               window. 'off' still leaves one out.
   * src: { listings, teamPrices, watch, events }, `listings` being your own,
   *   `events` the mirror's (a list or { key: event })
   * -> { on: [target], off: [target] }, target = { vgEventId, title, when, eventKey, source, every } */
  function scanPlan(src, now, days) {
    const t = now || Date.now();
    const since = t - (days || 14) * 86400000;
    const watch = (src && src.watch) || {};
    const found = new Map();
    const add = (id, title, when, eventKey, at, source) => {
      const key = String(id || '').replace(/\D/g, '');
      if (key.length < 5 || !(at >= since)) return;
      const had = found.get(key) || { vgEventId: key, title: '', when: '', eventKey: null, source };
      found.set(key, {
        vgEventId: key, title: had.title || title || '', when: had.when || when || '', eventKey: had.eventKey || eventKey || null,
        source: had.source === 'yours' || source === 'yours' ? 'yours' : 'team'
      });
    };
    for (const l of (src && src.listings) || []) add(l.vgEventId, l.title, l.when, l.eventKey, l.seenAt, 'yours');
    for (const l of (src && src.teamPrices) || []) add(l.vgEventId, l.title, l.when, l.eventKey, l.seenAt, 'team');
    for (const [k, x] of found) if (isPastWhen(x.when, t)) found.delete(k);
    const E = SK.events;
    const evs = src && src.events ? (Array.isArray(src.events) ? src.events : Object.values(src.events)) : [];
    for (const ev of evs) {
      if (!ev || ev.status === 'cancelled') continue;
      const over = ev.startsOn && E ? E.isOver(ev, ev.venue, t) : isPastWhen(ev.date, t);
      if (over) continue;
      const ids = E ? E.vgIdsOf(ev) : [];
      for (const id of ids) {
        const had = found.get(id);
        if (had) { had.eventKey = ev.key; continue; }
        found.set(id, { vgEventId: id, title: ev.title || '', when: (E && E.whenText(ev)) || ev.date || '', eventKey: ev.key, source: 'event' });
      }
    }
    for (const [id, w] of Object.entries(watch)) {
      if (!w || w.mode !== 'add' || !/^\d{5,}$/.test(id) || found.has(id)) continue;
      found.set(id, { vgEventId: id, title: w.title || '', when: w.when || '', eventKey: null, source: 'added' });
    }
    const on = [], off = [];
    for (const x of found.values()) {
      const w = watch[x.vgEventId] || {};
      const every = Number(w.every) > 0 ? Math.max(SCAN_MIN_EVERY, Number(w.every)) : null;
      const target = Object.assign(x, { every, title: x.title || w.title || '', when: x.when || w.when || '' });
      (w.mode === 'off' ? off : on).push(target);
    }
    const byTitle = (a, b) => (a.title || a.vgEventId).localeCompare(b.title || b.vgEventId);
    return { on: on.sort(byTitle), off: off.sort(byTitle) };
  }
  const scanTargets = (src, now, days) => scanPlan(src, now, days).on;

  /* The event to visit next: not visited for its interval (its own, else
   * `everyMs`), not set aside, the longest-waiting first.
   * history: { <vgEventId>: { at, skipUntil } } */
  function nextTarget(targets, history, everyMs, now) {
    const t = now || Date.now();
    const h = history || {};
    return (targets || [])
      .filter(x => { const y = h[x.vgEventId] || {}; return !(y.skipUntil > t) && t - (y.at || 0) >= (x.every ? x.every * 60000 : everyMs); })
      .sort((a, b) => ((h[a.vgEventId] || {}).at || 0) - ((h[b.vgEventId] || {}).at || 0))[0] || null;
  }

  /* When each event's next turn should come, as the scan would take them:
   * one request every `gapMs` (the middle of scanGap), starting at `startAt`
   * (the next tick, or the end of a block or pause), and a turn of its own to
   * start a sell session for an event that has none yet.
   * -> { <vgEventId>: time } — a guess, the gaps are random. */
  function scanQueue(targets, history, everyMs, opts) {
    const o = opts || {};
    const list = targets || [];
    const gap = o.gapMs || (SCAN_GAP_MS[0] + SCAN_GAP_MS[1]) / 2;
    const h = {};
    for (const [k, v] of Object.entries(history || {})) h[k] = Object.assign({}, v);
    const has = new Set(o.withSession || []);
    const out = {};
    const intervalOf = y => (y.every ? y.every * 60000 : everyMs);
    let t = Math.max(o.now || Date.now(), o.startAt || 0);
    for (let i = 0; i < list.length * 3 + 5 && Object.keys(out).length < list.length; i++) {
      let x = nextTarget(list, h, everyMs, t);
      if (!x) {
        const dues = list.filter(y => !(y.vgEventId in out)).map(y => {
          const z = h[y.vgEventId] || {};
          return Math.max((z.at || 0) + intervalOf(y), z.skipUntil || 0);
        });
        if (!dues.length) break;
        t = Math.max(t, Math.min(...dues));
        x = nextTarget(list, h, everyMs, t);
        if (!x) break;
      }
      if (!has.has(x.vgEventId)) { has.add(x.vgEventId); t += gap; }
      if (!(x.vgEventId in out)) out[x.vgEventId] = t;
      h[x.vgEventId] = Object.assign({}, h[x.vgEventId], { at: t });
      t += gap;
    }
    return out;
  }

  /* about how many requests an hour the scan makes: one per event per
   * interval, never more than one every SCAN_GAP_MS allows */
  function requestsPerHour(targets, everyMin) {
    const n = (targets || []).reduce((a, x) => a + 60 / Math.max(SCAN_MIN_EVERY, x.every || everyMin || 30), 0);
    return Math.round(Math.min(n, 3600000 / ((SCAN_GAP_MS[0] + SCAN_GAP_MS[1]) / 2)));
  }

  /* a viagogo event number from what someone pastes: a link (…/E-161613530,
   * ?EventID=161613530) or the number itself */
  function eventIdFrom(text) {
    const t = String(text || '').trim();
    const m = /\/E-(\d{5,})/i.exec(t) || /[?&]EventID=(\d{5,})/i.exec(t) || /^(\d{5,})$/.exec(t);
    return m ? m[1] : '';
  }

  /* what the scan's last answer for an event was, in words */
  const RESULT_TEXT = {
    sale: 'saved a new sale', same: 'the same sale as before', none: 'no sale to show',
    session: 'started a sell session for it', renew: 'its sell session had expired',
    'no-sell': 'viagogo has no sell page for it (over?)', error: 'no answer', 'signed-out': 'viagogo was signed out',
    blocked: 'viagogo refused (bot check)', recent: 'asked a moment ago already',
    currency: 'not in dollars, and no rate yet to turn it into dollars'
  };
  /* who asked last */
  const BY_TEXT = { scan: 'by the scan', hand: 'by you, with Get last sale now', page: 'by a sell page you opened', app: 'from the app, with Get last sale now' };
  const SOURCE_TEXT = { yours: 'you list on it', team: 'the team lists on it', event: 'an event links it', added: 'added by hand' };

  /* What "Get last sale now" came back with, in words: the drawers, the sell
   * sidebar and the app's event page (its asks, last_sale_asks: a PC asks for
   * it). r: { kind, sale, why, at, result, blockedUntil }; saleText(sale): how
   * the caller shows a sale (its section by its short name, its money). */
  function answerText(r, saleText) {
    const U = SK.util || {};
    const fmtAt = ts => (U.fmtAt ? U.fmtAt(ts) : new Date(ts).toISOString());
    const ago = ts => (U.ago ? U.ago(ts) : '');
    const sale = s => (s ? (saleText ? saleText(s) : `${s.section} · ${U.plural ? U.plural(s.tickets, 'ticket') : `${s.tickets} tickets`} · ${priceText(s, (n, c) => `${n} ${c}`)}`) : '');
    switch ((r = r || {}).kind) {
      case 'sale': return `New sale saved: ${sale(r.sale)}.`;
      case 'same': return `viagogo still shows the last saved sale${r.sale ? ` (${sale(r.sale)})` : ''}: skipped.`;
      case 'none': return 'viagogo has no sale to show for this event.';
      case 'currency': return 'viagogo showed the last sale in another currency, and there is no exchange rate yet to keep it in dollars: not saved.';
      case 'recent': return `Asked ${ago(r.at)} already${r.result ? `: ${RESULT_TEXT[r.result] || r.result}` : ''}.`;
      case 'blocked': return `Not asked: viagogo's bot check is on${r.blockedUntil ? ` until ${fmtAt(r.blockedUntil)}` : ''}.`;
      case 'signed-out': return 'viagogo is signed out in this browser. Sign in there, then try again.';
      case 'no-sell': return 'viagogo has no sell page for this event (over?).';
      case 'timeout': return 'No PC answered. A PC with Seat Tracker open, signed in and taking part in the last-sales scan asks viagogo for the app.';
      default: return `No answer${r.why ? `: ${r.why}` : ''}.`;
    }
  }
  /* the answers that are fine (a sale, or none to show) */
  const answerOk = r => ['sale', 'same', 'none', 'recent'].includes((r || {}).kind);

  /* the intervals one event can have; null = the team's */
  const EVENT_EVERY = [5, 10, 15, 30, 60, 120, 240];

  /* ---------------- asking viagogo, with no page open ---------------- */

  /* What the sell page itself asks for its toast (found 2026-11-06). It needs
   * a sell session ID: the event number alone gets {}. */
  function recentSoldUrl(sessionId) {
    const id = String(sessionId || '').trim();
    return /^[0-9a-f-]{20,}$/i.test(id) ? `https://sell.viagogo.com/Secure/Pipeline/Sell/GetRecentlySoldListingForEvent?ID=${id}` : '';
  }

  /* Its answer -> { title, section, tickets, price, currency, listingId } | null.
   * {"listingId":14514628268,"quantity":1,"section":"N207","price":"$21.75","eventName":"…"}, or {} for none. */
  function parseRecentSold(json) {
    if (!json || typeof json !== 'object' || !json.listingId) return null;
    const m = typeof json.price === 'number' ? { amount: json.price, currency: '' } : moneyOf(String(json.price || ''));
    const out = {
      title: String(json.eventName || '').trim(), section: String(json.section || '').trim(), row: '',
      tickets: Number(json.quantity), price: m ? m.amount : null, currency: (m && m.currency) || '',
      listingId: String(json.listingId)
    };
    return out.title && out.section && out.tickets > 0 && out.price > 0 ? out : null;
  }

  /* The sell sessions viagogo keeps in the browser (localStorage on
   * sell.viagogo.com, PIPELINE_STATES_REF_STORAGE_KEY):
   * {"161613530":{"pipelineStateId":"50e4a792-…","lastUpdated":1793949954985}, …},
   * maybe wrapped in something. -> { <vgEventId>: { id, at } } */
  const SESSION_KEY = 'PIPELINE_STATES_REF_STORAGE_KEY';
  function sessionsFrom(raw) {
    let data = raw;
    if (typeof raw === 'string') { try { data = JSON.parse(raw); } catch (e) { return {}; } }
    const out = {};
    const walk = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 4) return;
      for (const [k, v] of Object.entries(o)) {
        if (/^\d{5,}$/.test(k) && v && typeof v === 'object' && /^[0-9a-f-]{20,}$/i.test(String(v.pipelineStateId || ''))) {
          const at = Number(v.lastUpdated) || 0;
          if (!out[k] || out[k].at < at) out[k] = { id: String(v.pipelineStateId), at };
        } else if (v && typeof v === 'object') walk(v, depth + 1);
      }
    };
    walk(data, 0);
    return out;
  }

  /* viagogo's bot wall (DataDome) answering instead of the data */
  const BOT_TEXT = /captcha-delivery|datadome|automated \(bot\) activity|access temporarily restricted/i;
  const isBotAnswer = (status, text) => status === 403 || status === 429 || BOT_TEXT.test(String(text || '').slice(0, 5000));

  /* between two requests of the scan: 45 to 75 seconds */
  const SCAN_GAP_MS = [45 * 1000, 75 * 1000];
  const scanGap = rand => Math.round(SCAN_GAP_MS[0] + (SCAN_GAP_MS[1] - SCAN_GAP_MS[0]) * (typeof rand === 'number' ? rand : Math.random()));
  /* no event is asked about more often than this, whatever the setting says */
  const SCAN_MIN_EVERY = 5;
  /* a sell session older than this is renewed when it answers {} */
  const SESSION_FRESH_MS = 24 * 3600 * 1000;

  SK.lastSales = {
    isSellPage, pipelineIdOf, eventIdIn, eventIdOnPage, vgKeyOf, parseToast, readToast, whenNear, isBlockPage,
    clean, fingerprint, sectionKey, compare, PRICE_DRIFT, KEEP_CURRENCY, dollarsWith, inDollars, sameEvent, forEvent, priceSplit, priceText, byDay, sectorsIn, inSectors, median, quantile, eachUsd, topSectors, overTime, sectorPrices, dayLabel, dayLine, eventDay, eventLine, nextDelay, EVERY, DEFAULT_EVERY, MIN_GAP_MS, BLOCK_PAUSE_MS,
    sellUrl, isLoginPage, isPastWhen, scanPlan, scanTargets, nextTarget, scanQueue, requestsPerHour, eventIdFrom, EVENT_EVERY, RESULT_TEXT, SOURCE_TEXT, BY_TEXT, answerText, answerOk, scanGap, SCAN_GAP_MS, SCAN_MIN_EVERY,
    recentSoldUrl, parseRecentSold, sessionsFrom, SESSION_KEY, isBotAnswer, SESSION_FRESH_MS
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
