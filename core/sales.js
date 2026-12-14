/* ------------------------------------------------------------------
 * Seat Tracker - viagogo sales (my.viagogo.com/sales)
 *
 * My Sales loads its list from its own JSON endpoint, /sales/getSales,
 * page by page; the page then draws five cards at a time. Reading that
 * endpoint (same site, same cookies, exactly what the page itself asks for)
 * gives every sale with its listing ID and exact sale date, without clicking
 * through pages or opening every card.
 *
 * As captured on 2026-10-04:
 *   GET /sales/getSales?filters=STATUS%3AOPEN%7CCOMPLETED&sort=SALEDATE%20desc&page=N&pageSize=5
 *   -> { NumFound, Sale: [{ SaleId, ListingId, EventId, EventDescription, Section, Seats,
 *        Quantity, TotalPayout, TotalTicketPrice, SaleDate, Status, SubStatus, Buyer… }] }
 *   TotalPayout is what the card shows as "Total price": the seller's payout for
 *   the whole sale, not per ticket. Status "Complete" is paid, "Get Paid" is not
 *   paid yet — every card says "Completed" either way.
 *   The response also carries the buyer's name, email and phone: saleFromApi
 *   copies only the fields below, so none of it is ever kept. Seats is kept
 *   so the app can tell which of a listing's tickets a sale took.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  function isSalesPage(loc) {
    return !!loc && /^my\.viagogo\.com$/i.test(loc.hostname || '')
      && /^(?:\/[a-z]{2}(?:-[a-z]{2})?(?=\/))?\/sales/i.test(loc.pathname || '');   // after a locale: /ww/sales
  }

  /* newest sale first: what lets a scan stop at the sales it already has */
  function apiUrl(page, size) {
    return `/sales/getSales?filters=STATUS%3AOPEN%7CCOMPLETED&sort=SALEDATE%20desc&page=${page}&pageSize=${size}`;
  }

  const listOf = json => (json && (json.Sale || json.Sales || json.sales || json.Items)) || [];
  const totalOf = json => Number(json && (json.NumFound !== undefined ? json.NumFound : json.numFound));

  const num = v => {
    if (v && typeof v === 'object') v = v.Amount !== undefined ? v.Amount : v.amount;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const str = (v, n) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 200);
  const digits = v => str(v, 30).replace(/\D/g, '');
  const currencyOf = x => {
    const c = (x.TotalPayout && x.TotalPayout.Currency) || x.Currency || x.CurrencyCode || x.PayoutCurrency || '';
    return /^[A-Z]{3}$/.test(String(c)) ? String(c) : 'USD';
  };

  /* "Section L34 • Row 16" may come as one string or as fields */
  function sectionParts(x) {
    const raw = str(x.Section || x.SectionName, 60);
    const m = /^(?:section\s+)?(.*?)(?:\s*[•·,]\s*row\s+(.+))?$/i.exec(raw) || [];
    return { section: str(m[1] || raw, 40), row: str(x.Row || x.RowName || m[2] || '', 20) };
  }

  /* viagogo's Seats ("1-4", "1, 2, 3"), as given: a list is joined, nothing is "" */
  function seatsOf(v) {
    if (Array.isArray(v)) return str(v.map(s => str(s, 20)).filter(Boolean).join(', '), 80);
    return v && typeof v === 'object' ? '' : str(v, 80);
  }

  /* one sale from the endpoint -> only what Seat Tracker keeps, or null */
  function saleFromApi(x) {
    if (!x) return null;
    const id = digits(x.SaleId || x.saleId || x.Id);
    if (id.length < 4) return null;
    const { section, row } = sectionParts(x);
    const when = SK.util.to24h(str(x.EventDate || x.EventDateLocal || x.EventDateUTC || '', 40));
    const sold = str(x.SaleDate || x.saleDate || '', 40);
    const status = str(x.Status || '', 30);
    return {
      id,
      listingId: digits(x.ListingId || x.listingId) || null,
      vgEventId: digits(x.EventId || x.eventId),
      title: SK.util.to24h(str(x.EventDescription || x.EventName || '', 200)),
      when,
      venue: str(x.VenueDescription || x.VenueName || x.Venue || '', 120).replace(/\bnull\b,?\s*/g, '').replace(/,\s*,/g, ','),
      section, row,
      seats: seatsOf(x.Seats),
      tickets: num(x.Quantity),
      currency: currencyOf(x),
      amount: num(x.TotalPayout),
      status,
      soldOn: /^\d{4}-\d{2}-\d{2}/.test(sold) ? sold.slice(0, 10) : '',
      soldAt: sold
    };
  }

  const isPaid = s => /^complete/i.test(String((s && s.status) || ''));

  /* One sale's money in lek.
   * buy = { amount, currency, lek? } per ticket, or null. lek is what one
   *   ticket really cost in lek (its lot's Spent): taken as it is. Without
   *   it, the amount converts at `rates`.
   * got = { lek, rate, on, depositId } once its payout is in the bank (its
   *   share of a deposit): that lek, settled. Without it, the payout converts
   *   at `rates`: pass the live (today's) rates, since it is not settled yet.
   * -> { missing: null | 'sale' | 'rate' | 'buy', payoutL, costL, profitL, winRate,
   *      deposited, payoutRate } */
  function saleMoney(sale, buy, rates, got) {
    const P = SK.profit;
    const tickets = Number(sale && sale.tickets) || 0;
    if (!(Number(sale && sale.amount) > 0) || !tickets) return { missing: 'sale' };
    const deposited = !!(got && Number(got.lek) > 0);
    let payoutL;
    if (deposited) payoutL = Number(got.lek);
    else {
      const sellRate = P.rateOf(rates, sale.currency || 'USD');
      if (!sellRate) return { missing: 'rate', currency: sale.currency };
      payoutL = sale.amount * sellRate;
    }
    const paid = { payoutL, deposited, payoutRate: deposited && Number(got.rate) > 0 ? Number(got.rate) : payoutL / sale.amount };
    const kept = buy && Number(buy.lek) > 0;
    if (!buy || !(kept || Number(buy.amount) > 0)) return Object.assign({ missing: 'buy' }, paid);
    let costL;
    if (kept) costL = Number(buy.lek) * tickets;
    else {
      const buyRate = P.rateOf(rates, buy.currency || P.BASE);
      if (!buyRate) return Object.assign({ missing: 'rate', currency: buy.currency }, paid);
      costL = buy.amount * buyRate * tickets;
    }
    return Object.assign({ missing: null, costL, profitL: payoutL - costL, winRate: costL > 0 ? payoutL / costL : null }, paid);
  }

  /* What each deposited sale brought in lek: its share of its deposit, in
   * proportion to the sales' payouts, so a fee comes off each in proportion.
   * deposits: [{ id, currency, amount, amountAll, receivedOn, bank }] (or by id);
   * links: [{ depositId, saleId }]; sales: [sale] (or by id).
   * -> { [saleId]: { lek, rate, on, depositId, bank } }; rate is the bank's own */
  function depositShares(deposits, links, sales) {
    const list = x => (Array.isArray(x) ? x : Object.values(x || {}));
    const saleById = {};
    for (const s of list(sales)) if (s && s.id) saleById[s.id] = s;
    const of = {};
    for (const k of links || []) if (saleById[k.saleId]) (of[k.depositId] = of[k.depositId] || []).push(saleById[k.saleId]);
    const out = {};
    for (const d of list(deposits)) {
      const paid = of[d.id] || [];
      if (!paid.length || !(Number(d.amountAll) > 0)) continue;
      const parts = SK.profit.splitLek(Number(d.amountAll), paid.map(s => Number(s.amount) || 0));
      const rate = Number(d.amount) > 0 ? Number(d.amountAll) / Number(d.amount) : null;
      paid.forEach((s, i) => { out[s.id] = { lek: parts[i], rate, on: d.receivedOn || '', depositId: d.id, bank: d.bank || '' }; });
    }
    return out;
  }

  function emptySum() {
    /* sold: what the sales paid, in the currency viagogo paid it in — { USD: 162 }
     * banked: sales whose payout is in the bank (a deposit), bankedL its lek
     * others: the part of the sales that is someone else's (sold for them,
     *   core/whose.js), left out of everything above */
    return { sales: 0, tickets: 0, payoutL: 0, costL: 0, profitL: 0, counted: 0, noBuy: 0, noRate: 0, unpaid: 0, unpaidL: 0, banked: 0, bankedL: 0, sold: {},
      others: { sales: 0, tickets: 0, payoutL: 0 } };
  }
  /* A sale added in. s.part (core/whose.js, null or none: all the seller's):
   * only its own share counts, its money and tickets alike; a sale that is
   * all someone else's counts in others alone. */
  function addTo(sum, s) {
    const m = s.money || {};
    const p = s.part && s.part.parts && s.part.parts.length ? s.part : null;
    const f = p ? p.own : 1;
    const pay = Number.isFinite(m.payoutL) ? m.payoutL : null;
    if (p) {
      sum.others.sales++;
      sum.others.tickets += p.total - p.ownUnits;
      if (pay !== null) sum.others.payoutL += pay * (1 - f);
    }
    if (!(f > 0)) return;
    sum.sales++;
    sum.tickets += p ? p.ownUnits : Number(s.tickets) || 0;
    if (Number(s.amount) > 0) { const c = s.currency || 'USD'; sum.sold[c] = Math.round(((sum.sold[c] || 0) + Number(s.amount) * f) * 100) / 100; }
    if (pay !== null) sum.payoutL += pay * f;
    if (m.deposited) { sum.banked++; sum.bankedL += pay * f; }
    if (!isPaid(s)) { sum.unpaid++; if (pay !== null) sum.unpaidL += pay * f; }
    if (m.missing === null) { sum.counted++; sum.costL += m.costL * f; sum.profitL += m.profitL * f; }
    else if (m.missing === 'buy') sum.noBuy++;
    else if (m.missing === 'rate') sum.noRate++;
  }

  /* Sales grouped by event, then by section, with totals at every level.
   * Each sale carries .money from saleMoney, and .part when some of it is
   * someone else's (core/whose.js): the totals count the seller's own share.
   * -> { total, events: [{ key, title, when, venue, lastSold, total, sections: [{ section, total, sales }] }] } */
  function groupSales(sales) {
    const events = new Map();
    const total = emptySum();
    for (const s of sales || []) {
      const key = s.vgEventId || 'title:' + String(s.title || '').toLowerCase();
      if (!events.has(key)) events.set(key, { key, title: s.title, when: s.when, venue: s.venue, lastSold: '', total: emptySum(), byLabel: new Map() });
      const ev = events.get(key);
      const label = s.section || '?';
      if (!ev.byLabel.has(label)) ev.byLabel.set(label, { section: label, total: emptySum(), sales: [] });
      const sec = ev.byLabel.get(label);
      sec.sales.push(s);
      addTo(sec.total, s);
      addTo(ev.total, s);
      addTo(total, s);
      if (String(s.soldOn || '') > ev.lastSold) ev.lastSold = String(s.soldOn || '');
    }
    const byDate = (a, b) => String(b.soldAt || b.soldOn || '').localeCompare(String(a.soldAt || a.soldOn || ''));
    const list = [...events.values()].map(ev => {
      const sections = [...ev.byLabel.values()]
        .map(x => Object.assign(x, { total: rate(x.total), sales: x.sales.sort(byDate) }))
        .sort((a, b) => a.section.localeCompare(b.section, 'en', { numeric: true }));
      delete ev.byLabel;
      return Object.assign(ev, { total: rate(ev.total), sections });
    }).sort((a, b) => b.lastSold.localeCompare(a.lastSold) || String(a.title).localeCompare(String(b.title)));
    return { total: rate(total), events: list };
  }
  /* win rate over the sales that have a cost: what they paid ÷ what they cost */
  function rate(sum) {
    const paidOfCounted = sum.costL + sum.profitL;
    sum.winRate = sum.costL > 0 ? paidOfCounted / sum.costL : null;
    return sum;
  }

  /* Where a scan of newest-first sales may stop: at the first sale already
   * saved — unless a saved sale was still unpaid, in which case it reads on
   * until it is past the oldest unpaid one, so a payout that came in since is
   * picked up too. -> (sale) => true when the scan can stop here */
  function stopRule(saved) {
    const list = Object.values(saved || {});
    const unpaid = list.filter(s => !isPaid(s) && s.soldOn).map(s => s.soldOn).sort();
    const oldestUnpaid = unpaid.length ? unpaid[0] : '';
    return sale => {
      const had = saved && saved[sale.id];
      if (!had) return false;
      if (!oldestUnpaid) return true;
      return !!sale.soldOn && sale.soldOn < oldestUnpaid;
    };
  }

  SK.sales = { isSalesPage, apiUrl, listOf, totalOf, saleFromApi, isPaid, saleMoney, depositShares, groupSales, stopRule };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
