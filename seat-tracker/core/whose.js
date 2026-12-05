/* ------------------------------------------------------------------
 * Seat Tracker - whose a ticket's money is (selling for someone else)
 *
 * Teammate A sometimes sells tickets that are not A's: a teammate's (B),
 * or someone's outside the team. They stay with A, on A's listings and in
 * A's sales and deposits, but A marks them as that person's
 * (docs/plans/selling-for-others.md): a lot, a ticket, a listing or a sale
 * carries forUser (a teammate) or forName (someone outside the team).
 * Their money leaves A's statistics; a teammate's part counts in theirs.
 *
 * Whose a ticket's money is, most specific first (schema.sql, the same):
 *   1. the ticket's own mark ("mine" on a ticket beats its lot's mark)
 *   2. else its lot's mark
 *   3. the part of a sale or a listing with no ticket or lot behind it:
 *      the sale's mark
 *   4. else its listing's mark
 *   5. else it is the seller's own
 *
 * A "who" is null (the seller's own), { user } (a teammate) or { name }
 * (someone outside the team). keyOf gives one key per person, the
 * database's mark_key: a teammate's id, or 'n:' and the name in lower case
 * without its spaces, so names are grouped whatever their case and spaces.
 *
 * Which tickets a sale took and what a listing holds come from allocate:
 * the app's own rule (seat-tracker-app lib/lots.js), so a PC and the app
 * split a sale alike. A part ({ total, ownUnits, own, parts }) is the
 * seller's share of a sale or a listing and everyone else's; null when it
 * is all the seller's. core/sales.js counts only the own share.
 *
 * The money owed (itemsOf, owedOf): one item per sale and person, or per
 * sale outside viagogo and person. Its lek is that sale's lek in the bank
 * (final) or its payout at today's rate (an estimate), times their share.
 * A handover is money passed on, covering items; owed = the items' lek
 * less every handover's amount and fee.
 *
 * Uses SK.viagogo.listingStatus, SK.profit.splitLek and SK.stages.label.
 * Pure, no chrome.* and no DOM: the app copies it (src/shared/sk/core-whose.js).
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const NAME_MAX = 60;
  const vals = o => (Array.isArray(o) ? o : Object.values(o || {}));
  const fin = n => typeof n === 'number' && Number.isFinite(n);
  const byId = o => { const out = {}; for (const v of vals(o)) if (v && v.id !== undefined) out[String(v.id)] = v; return out; };
  const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

  /* ---------------- marks -------------------------------------------- */

  /* a name as it is kept: trimmed, one space between words, 60 at most */
  const cleanName = s => String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

  /* a row's own mark: null (none), 'mine' (a ticket that says it is its
   * owner's outright), { user } (a teammate) or { name } (someone outside) */
  function markOf(row) {
    if (!row) return null;
    if (row.forUser) return String(row.forUser) === String(row.userId) ? 'mine' : { user: String(row.forUser) };
    const name = cleanName(row.forName);
    return name ? { name } : null;
  }
  /* whose a row's own mark says it is: null (the owner's), { user } or { name } */
  const whoOf = row => { const m = markOf(row); return m && m !== 'mine' ? m : null; };

  /* whose a ticket is: its own mark ("mine" beats its lot's), else its lot's */
  function whoOfTicket(t, lot) {
    const own = markOf(t);
    if (own === 'mine') return null;
    return own || whoOf(lot);
  }

  /* one key per person ('' = the seller's own): schema.sql mark_key */
  const keyOf = w => (!w ? '' : w.user ? String(w.user) : w.name ? 'n:' + String(w.name).toLowerCase().replace(/\s+/g, '') : '');
  const same = (a, b) => keyOf(a) === keyOf(b);
  /* a key back to a who */
  const whoOfKey = (key, name) => (!key ? null : /^n:/.test(key) ? { name: cleanName(name) || key.slice(2) } : { user: key });

  /* how a person is named: a teammate's name (names: { userId: name }, the
   * current team; one not in it any more is a former teammate), an outsider's as typed */
  function labelOf(w, names) {
    if (!w) return '';
    if (w.user) return (names && names[w.user]) || 'a former teammate';
    return cleanName(w.name);
  }
  /* "for Ana", "for Uncle Tom" ('' for the seller's own) */
  const tagOf = (w, names) => (w ? 'for ' + labelOf(w, names) : '');

  /* the row's columns for a mark (on a ticket, 'mine' = its owner, given as owner) */
  function fieldsOf(w, owner) {
    if (w === 'mine') return { forUser: owner ? String(owner) : null, forName: '' };
    return { forUser: w && w.user ? String(w.user) : null, forName: w && !w.user ? cleanName(w.name) : '' };
  }

  /* the outside names used before, one per person (as first met), for the
   * name field to offer: rows = anything with a mark */
  function namesUsed(rows) {
    const seen = new Map();
    for (const r of rows || []) {
      const w = whoOf(r);
      if (w && w.name && !seen.has(keyOf(w))) seen.set(keyOf(w), w.name);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }

  /* ---------------- which tickets a sale took ------------------------ */

  const ACTIVE = new Set(['active', 'pending']);
  /* oldest lot first: they sell in the order they were bought */
  const byAge = (a, b) => String(a.boughtOn || '').localeCompare(String(b.boughtOn || '')) || (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id));
  /* a lot's tickets in the order of their PDF */
  const pageOf = t => (t.page === null || t.page === undefined ? 1e9 : t.page);
  const byPage = (a, b) => pageOf(a) - pageOf(b) || (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id));
  const bySold = (a, b) => String(a.soldOn || '').localeCompare(String(b.soldOn || '')) || String(a.id).localeCompare(String(b.id));
  const plain = o => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  const assignedOf = p => {
    const a = (p && p.assigned) || {};
    return { listings: plain(a.listings), sales: plain(a.sales), other: Array.isArray(a.other) ? a.other : [] };
  };

  /* the sales a confirmed reservation may have become (schema.sql reservation_sales) */
  function reservationSales(r, sales, named) {
    const since = r.createdAt ? new Date(r.createdAt - 86400000).toISOString().slice(0, 10) : '';
    return sales.filter(s => String(s.listingId || '') === String(r.listingId) && Number(s.tickets) === Number(r.tickets)
      && (!s.soldOn || !since || s.soldOn >= since) && !named.has(String(s.id)));
  }

  /* Which tickets each sale took, which counted lots it came off, and what
   * each listing holds now, by the app's own rule (lib/lots.js):
   *   a sale takes the tickets that name it; one put on counted lots by hand
   *   takes from those; tickets sold outside viagogo are sold; tickets picked
   *   for a reservation are held. Per listing, its sales, oldest first, take
   *   what they named, then (a guess) its unsold tickets in page order, oldest
   *   lot first, then its counted lots oldest first; what is left had no lot
   *   behind it (rest). Its reservations hold the same way. It then lists its
   *   unsold tickets, then its counted lots, up to what it lists.
   * x = { purchases, tickets, links: [{ listingId, ticketId }], listings, sales, reservations, useNamed }
   *   (by id or lists; a listing's status as viagogo writes it).
   *   useNamed: the rows are what a teammate sees of someone's (the held_*
   *   views): a sale's `named` counts the tickets it named, the ones not seen
   *   too, so those fill their places (hidden) and no seen ticket is guessed for them
   * -> { sales: { [id]: { tickets: [ticket], lots: [{ lot, qty }], rest, hidden } },
   *      listings: { [id]: { tickets, lots, rest } },
   *      other: { '<lot id>:<entry id>': [ticket] }: a sale outside viagogo's tickets } */
  function allocate(x) {
    const lots = vals(x.purchases).filter(Boolean).slice().sort(byAge);
    const listings = vals(x.listings).filter(Boolean), sales = vals(x.sales).filter(Boolean), reservations = vals(x.reservations).filter(Boolean);
    const allTickets = vals(x.tickets).filter(Boolean);
    const ticketsOf = {};
    for (const t of allTickets) (ticketsOf[t.purchaseId] = ticketsOf[t.purchaseId] || []).push(t);
    for (const list of Object.values(ticketsOf)) list.sort(byPage);
    const counted = lots.filter(p => !(ticketsOf[p.id] || []).length);
    const rank = Object.fromEntries(lots.map((p, i) => [p.id, i]));
    const state = {}, tById = {};
    for (const p of lots) for (const t of ticketsOf[p.id] || []) { state[t.id] = 'free'; tById[t.id] = t; }
    const saleById = Object.fromEntries(sales.map(s => [String(s.id), s]));
    const out = { sales: {}, listings: {}, other: {} };
    const sOut = id => (out.sales[id] = out.sales[id] || { tickets: [], lots: [], rest: 0, hidden: 0 });

    /* the tickets a sale named */
    const matchedN = {};
    for (const p of lots) {
      for (const t of ticketsOf[p.id] || []) {
        if (!t.saleId) continue;
        state[t.id] = 'sold';
        const s = saleById[String(t.saleId)];
        if (s) { sOut(s.id).tickets.push(t); matchedN[s.id] = (matchedN[s.id] || 0) + 1; }
      }
    }
    /* the tickets a sale named, the ones not seen too (useNamed) */
    const namedN = s => Math.max(matchedN[s.id] || 0, x.useNamed && Number(s.named) > 0 ? Number(s.named) : 0);
    /* sales put on counted lots by hand */
    const handLeft = {}, byHand = new Set();
    for (const p of counted) {
      for (const [sid, q] of Object.entries(assignedOf(p).sales)) {
        const s = saleById[sid];
        if (!s || !(Number(q) > 0)) continue;
        byHand.add(sid);
        if (handLeft[sid] === undefined) handLeft[sid] = Math.max(0, (Number(s.tickets) || 0) - namedN(s));
        const take = Math.min(Number(q), handLeft[sid]);
        handLeft[sid] -= take;
        if (take) sOut(s.id).lots.push({ lot: p, qty: take });
      }
    }
    /* sold outside viagogo: the tickets it names, else the first free ones */
    for (const p of lots) {
      const own = ticketsOf[p.id] || [];
      if (!own.length) continue;
      for (const o of assignedOf(p).other) {
        const q = Math.round(Number(o && o.qty)) || 0;
        if (q <= 0) continue;
        const ids = Array.isArray(o.tickets) ? o.tickets.map(String) : [];
        const took = ids.length
          ? ids.map(id => tById[id]).filter(t => t && String(t.purchaseId) === String(p.id) && state[t.id] === 'free')
          : own.filter(t => state[t.id] === 'free').slice(0, q);
        for (const t of took) state[t.id] = 'sold';
        out.other[`${p.id}:${o.id}`] = took;
      }
    }
    /* reservations: first the tickets picked for them; a confirmed one whose
     * sale is read already holds none (that sale does) */
    const named = new Set(allTickets.filter(t => t.saleId).map(t => String(t.saleId)));
    const holds = {};
    for (const r of reservations) holds[r.id] = !(r.confirmedAt && reservationSales(r, sales, named).length);
    const resById = Object.fromEntries(reservations.map(r => [String(r.id), r]));
    const picked = {};
    for (const p of lots) {
      for (const t of ticketsOf[p.id] || []) {
        const r = t.reservationId ? resById[String(t.reservationId)] : null;
        if (!r || !holds[r.id] || state[t.id] !== 'free') continue;
        state[t.id] = 'reserved';
        picked[r.id] = (picked[r.id] || 0) + 1;
      }
    }

    /* each listing's tickets, oldest lot first, then page order */
    const listingIds = new Set(listings.map(l => String(l.id)));
    const linksOf = {};
    for (const k of vals(x.links)) {
      const t = tById[k.ticketId];
      if (t && listingIds.has(String(k.listingId))) (linksOf[k.listingId] = linksOf[k.listingId] || []).push(t);
    }
    for (const list of Object.values(linksOf)) list.sort((a, b) => rank[a.purchaseId] - rank[b.purchaseId] || byPage(a, b));
    const soldOf = {};
    for (const s of sales) {
      if (!s.listingId || byHand.has(String(s.id)) || !listingIds.has(String(s.listingId))) continue;
      (soldOf[s.listingId] = soldOf[s.listingId] || []).push(s);
    }
    const resOf = {};
    for (const r of reservations) (resOf[r.listingId] = resOf[r.listingId] || []).push(r);
    for (const list of Object.values(resOf)) list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));

    for (const l of listings) {
      const linked = linksOf[l.id] || [];
      const on = counted.map(p => ({ p, a: Number(assignedOf(p).listings[l.id]) || 0, s: 0, r: 0 })).filter(z => z.a > 0);
      for (const s of (soldOf[l.id] || []).slice().sort(bySold)) {
        let left = Math.max(0, (Number(s.tickets) || 0) - namedN(s));
        if (left > 0) {
          const took = linked.filter(t => state[t.id] === 'free').slice(0, left);
          for (const t of took) { state[t.id] = 'sold'; sOut(s.id).tickets.push(t); }
          left -= took.length;
        }
        for (const z of on) {
          const take = Math.min(left, z.a - z.s);
          if (take <= 0) continue;
          z.s += take;
          left -= take;
          sOut(s.id).lots.push({ lot: z.p, qty: take });
        }
      }
      for (const r of resOf[l.id] || []) {
        if (!holds[r.id]) continue;
        let left = Math.max(0, (Number(r.tickets) || 0) - (picked[r.id] || 0));
        const took = left > 0 ? linked.filter(t => state[t.id] === 'free').slice(0, left) : [];
        for (const t of took) state[t.id] = 'reserved';
        left -= took.length;
        for (const z of on) {
          const take = Math.min(left, z.a - z.s - z.r);
          if (take <= 0) continue;
          z.r += take;
          left -= take;
        }
      }
      const active = ACTIVE.has(l.statusKind || SK.viagogo.listingStatus(l.status));
      const known = l.tickets !== null && l.tickets !== undefined;
      let cap = active ? (known ? Number(l.tickets) || 0 : Infinity) : 0;
      const lo = { tickets: [], lots: [], rest: 0 };
      for (const t of linked) {
        if (cap <= 0) break;
        if (state[t.id] !== 'free' && state[t.id] !== 'listed') continue;
        cap--;
        lo.tickets.push(t);
        state[t.id] = 'listed';
      }
      let rest = active && known ? cap : 0;
      for (const z of on) {
        const k = Math.min(rest, z.a - z.s - z.r);
        if (k <= 0) continue;
        rest -= k;
        lo.lots.push({ lot: z.p, qty: k });
      }
      lo.rest = rest;
      out.listings[l.id] = lo;
    }
    /* what no lot covers */
    for (const s of sales) {
      const o = sOut(s.id);
      o.hidden = Math.max(0, namedN(s) - (matchedN[s.id] || 0));
      const n = o.tickets.length + o.lots.reduce((k, z) => k + z.qty, 0) + o.hidden;
      o.rest = Math.max(0, (Number(s.tickets) || 0) - n);
    }
    return out;
  }

  /* ---------------- parts --------------------------------------------- */

  /* units by whose they are. u = { tickets, lots: [{ lot, qty }], rest, hidden };
   * lotOf(id) -> a ticket's lot; fallback: who the rest is (the sale's
   * mark, else its listing's); hidden: tickets it named that are not seen
   * (useNamed), never the one looking's -> a part, or null when it is all the seller's */
  function partOf(u, lotOf, fallback) {
    const by = new Map();
    let ownUnits = 0, total = 0;
    const add = (w, k) => {
      if (!(k > 0)) return;
      total += k;
      if (!w) { ownUnits += k; return; }
      const key = keyOf(w);
      if (!by.has(key)) by.set(key, { who: w, key, units: 0, frac: 0 });
      by.get(key).units += k;
    };
    for (const t of (u && u.tickets) || []) add(whoOfTicket(t, lotOf ? lotOf(t.purchaseId) : null), 1);
    for (const z of (u && u.lots) || []) add(whoOf(z.lot), Number(z.qty) || 0);
    add(null, Number(u && u.hidden) || 0);
    add(fallback || null, Number(u && u.rest) || 0);
    /* nothing to count (a sale that says no number of tickets): its mark has it all */
    if (!total && fallback) add(fallback, 1);
    const parts = [...by.values()];
    if (!parts.length) return null;
    for (const p of parts) p.frac = p.units / total;
    return { total, ownUnits, own: ownUnits / total, parts };
  }

  /* one sale's part: o = { sale, tickets, lots, rest } (allocate's), listing, lotOf */
  const saleParts = o => partOf(o, o.lotOf, whoOf(o.sale) || whoOf(o.listing));
  /* one listing's part, of what it lists now: o = { listing, tickets, lots, rest }, lotOf */
  const listingParts = o => partOf(o, o.lotOf, whoOf(o.listing));

  /* every sale's and listing's part at once, from the rows allocate takes
   * -> { sales: { id: part }, listings: { id: part } } (only the ones not all the seller's) */
  function partsAll(x) {
    const a = allocate(x);
    const lots = byId(x.purchases), listings = byId(x.listings);
    const lotOf = id => lots[String(id)] || null;
    const out = { sales: {}, listings: {} };
    for (const s of vals(x.sales)) {
      const p = saleParts(Object.assign({ sale: s, listing: s.listingId ? listings[String(s.listingId)] : null, lotOf }, a.sales[s.id]));
      if (p) out.sales[s.id] = p;
    }
    for (const l of vals(x.listings)) {
      const p = listingParts(Object.assign({ listing: l, lotOf }, a.listings[l.id]));
      if (p) out.listings[l.id] = p;
    }
    return out;
  }

  /* a sale's money (core/sales.js saleMoney), the share frac of it: its lek totals */
  function saleShare(money, frac) {
    if (!money || frac === 1) return money;
    const out = Object.assign({}, money);
    for (const k of ['payoutL', 'costL', 'profitL']) if (fin(out[k])) out[k] *= frac;
    return out;
  }
  /* a listing's money (SK.profit.profitOf), the seller's share of it: per
   * ticket it stays the same; its tickets and total are the share's */
  function listingShare(money, part) {
    if (!money || !part) return money;
    const out = Object.assign({}, money);
    if (fin(out.tickets)) out.tickets *= part.own;
    if (fin(out.total)) out.total *= part.own;
    return out;
  }

  /* who a part is for, in words: "for Ana", "for Ana and Tom" ('' when none) */
  function partTag(part, names) {
    if (!part || !part.parts.length) return '';
    const list = part.parts.map(p => labelOf(p.who, names));
    return 'for ' + (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0]);
  }

  /* ---------------- the money owed ------------------------------------ */

  /* The money a seller holds for others, item by item, oldest first.
   *   sales: the seller's, each { id, soldOn, money: { payoutL, deposited }, part }
   *   lots: the seller's lots; otherTickets: { '<lot id>:<entry id>': [ticket] }
   *     (allocate's other: which tickets a sale outside viagogo took)
   *   lekOf(entry) -> what such a sale brought in lek at the rate of its day, or null
   * -> [{ ref, key, who, kind: 'sale' | 'other', id, on, units, total, lek, final, sale?, lot?, entry? }] */
  function itemsOf({ sales, lots, otherTickets, lekOf }) {
    const out = [];
    for (const s of vals(sales)) {
      const p = s && s.part;
      if (!p || !p.parts.length) continue;
      const m = s.money || {};
      const pay = fin(m.payoutL) ? m.payoutL : null;
      /* the parts add up to the whole (splitLek), the seller's own included */
      const lek = pay === null ? [] : SK.profit.splitLek(pay, p.parts.map(x => x.units).concat(p.ownUnits > 0 ? [p.ownUnits] : []));
      p.parts.forEach((x, i) => out.push({
        ref: 's:' + s.id, key: x.key, who: x.who, kind: 'sale', id: String(s.id), on: s.soldOn || '',
        units: x.units, total: p.total, lek: pay === null ? null : lek[i], final: !!m.deposited, sale: s
      }));
    }
    const ot = otherTickets || {};
    for (const lot of vals(lots)) {
      for (const e of assignedOf(lot).other) {
        const q = Math.round(Number(e && e.qty)) || 0;
        if (q <= 0 || !e.id) continue;
        const took = ot[`${lot.id}:${e.id}`];
        const by = new Map();
        const add = (w, k) => { if (!w || !(k > 0)) return; const key = keyOf(w); if (!by.has(key)) by.set(key, { who: w, key, units: 0 }); by.get(key).units += k; };
        if (took && took.length) for (const t of took) add(whoOfTicket(t, lot), 1);
        else if (!took) add(whoOf(lot), q);
        if (!by.size) continue;
        const total = took && took.length ? took.length : q;
        const kept = Number(e.lek) > 0;
        const all = kept ? Number(e.lek) : lekOf ? lekOf(e) : null;
        for (const x of by.values()) {
          out.push({
            ref: `o:${lot.id}:${e.id}`, key: x.key, who: x.who, kind: 'other', id: String(e.id), on: String(e.on || ''),
            units: x.units, total, lek: fin(all) ? (all * x.units) / total : null, final: kept, lot, entry: e
          });
        }
      }
    }
    return out.sort((a, b) => String(a.on).localeCompare(String(b.on)) || a.ref.localeCompare(b.ref));
  }

  /* a handover's person: { user } or { name } */
  const whoOfHandover = h => (h && h.toUser ? { user: String(h.toUser) } : { name: cleanName(h && h.toName) });

  /* which items the handovers cover: 'ref|key' -> handover */
  function coverOf(handovers) {
    const out = {};
    for (const h of vals(handovers)) for (const i of h.items || []) out[`${i.ref}|${i.toKey}`] = h;
    return out;
  }

  /* Per person: what their items come to (final and estimated), what was
   * handed over (amount and fee), and what is still owed.
   *   items: itemsOf's; handovers: [{ id, toUser, toName, givenOn, amountAll, feeAll, items: [{ ref, toKey }] }]
   * -> [{ key, who, items, handovers, itemsL, finalL, estimateL, unknown, handedL, feeL, owedL,
   *       final, open, status: 'owed' | 'settled' | 'over' }], most owed first
   *    each item gets handover: the one covering it (null: not handed over yet); open: those not covered */
  function owedOf({ items, handovers }) {
    const rows = new Map();
    const row = (key, w) => {
      if (!rows.has(key)) rows.set(key, { key, who: w, items: [], handovers: [], itemsL: 0, finalL: 0, estimateL: 0, unknown: 0, estimates: 0, handedL: 0, feeL: 0 });
      return rows.get(key);
    };
    const cover = coverOf(handovers);
    for (const h of vals(handovers)) {
      const w = whoOfHandover(h);
      const r = row(keyOf(w), w);
      r.handovers.push(h);
      r.handedL += Number(h.amountAll) || 0;
      r.feeL += Number(h.feeAll) || 0;
    }
    for (const x of vals(items)) {
      const it = Object.assign({}, x, { handover: cover[`${x.ref}|${x.key}`] || null });
      const r = row(it.key, it.who);
      /* a name as an item spells it (the handover's may differ in case) */
      if (it.who && it.who.name && r.who && !r.items.length) r.who = it.who;
      r.items.push(it);
      if (it.lek === null || it.lek === undefined) r.unknown++;
      else {
        r.itemsL += it.lek;
        if (it.final) r.finalL += it.lek; else { r.estimateL += it.lek; r.estimates++; }
      }
    }
    return [...rows.values()].map(r => Object.assign(r, {
      handovers: r.handovers.sort((a, b) => String(a.givenOn).localeCompare(String(b.givenOn))),
      owedL: r.itemsL - r.handedL - r.feeL,
      final: !r.unknown && !r.estimates,
      open: r.items.filter(i => !i.handover)
    })).map(r => Object.assign(r, { status: Math.abs(r.owedL) < 1 ? 'settled' : r.owedL > 0 ? 'owed' : 'over' }))
      .sort((a, b) => b.owedL - a.owedL || a.key.localeCompare(b.key));
  }

  /* a new handover's starting point (2.5): every item not covered yet,
   * oldest first, the amount their lek less the fee
   * -> { refs, lek: { ref: lek }, amountAll } */
  function draftOf(row, fee) {
    const open = (row && row.open) || [];
    const sum = open.reduce((n, i) => n + (Number(i.lek) || 0), 0);
    return {
      refs: open.map(i => i.ref),
      lek: Object.fromEntries(open.filter(i => fin(i.lek)).map(i => [i.ref, round2(i.lek)])),
      amountAll: Math.max(0, round2(sum - (Number(fee) || 0)))
    };
  }

  /* is that item (a sale, or a sale outside viagogo) handed over to that person? */
  const isHanded = (cover, ref, key) => !!(cover && cover[`${ref}|${key}`]);

  /* a status as the one it is held for reads it: To pass on is "With Ana" */
  const stageLabel = (key, seller) => (key === 'to_pass_on' && seller ? 'With ' + seller : SK.stages.label(key));

  SK.whose = {
    NAME_MAX, cleanName, markOf, whoOf, whoOfTicket, keyOf, same, whoOfKey, labelOf, tagOf, fieldsOf, namesUsed,
    allocate, partOf, saleParts, listingParts, partsAll, saleShare, listingShare, partTag,
    itemsOf, whoOfHandover, coverOf, owedOf, draftOf, isHanded, stageLabel
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
