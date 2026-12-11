/* ------------------------------------------------------------------
 * Seat Tracker - alerts about the tickets you bought
 *
 * Three alerts about your tickets (bg/alerts.js sends them;
 * NOTIFICATIONS.md says what each one says):
 *
 *   noTickets     tickets still not here (no PDF yet, or a mobile transfer
 *                 not received) 7 days before their event, and again 2 days
 *                 before: worse when some of them are already listed,
 *                 reserved or sold
 *   reservedLong  a reservation still not confirmed 48 hours after it was
 *                 marked
 *   takeOff       THE DOUBLE-SALE ALARM, the highest there is: a ticket sold
 *                 (on viagogo, on StubHub or elsewhere), or maybe sold, that
 *                 is still on another active listing: it could sell twice.
 *                 It comes every minute until it is off (bg/alerts.js vital),
 *                 and the app shows the very same list (it copies this file)
 *   sharedSold    a ticket shared with teammates sold (or maybe sold): every
 *                 one of them hears of it at once, top priority, so whoever
 *                 has it on a listing too takes it down
 *
 * Shared tickets: teammates who bought together (a share: the buyer and the
 * others, each with a number of the lot's tickets). Each sees the shared
 * tickets, everyone's listings of them and the sales that took them
 * (withShared merges those in), and the rules treat them as their own: a
 * shared ticket sold by anyone must come off everyone's listings. Each one's
 * alarm names whose listing it is ("Ana's viagogo listing"); so a PC can
 * work out a teammate's alarm from what it holds, and push it to them too.
 *
 * Worked out from what is recorded: a ticket counts as sold, reserved or
 * listed only when its sale, its reservation or a listing's link says so.
 * The one guess is the alarm's "maybe": a sale that has not said which of
 * its listing's tickets it took puts every unsold one of them at risk.
 * A lot with no tickets yet (counted) goes by the numbers typed on it; a
 * frozen one (from before PDFs were kept) is never "not here".
 *
 * A listing or a sale is on viagogo or on StubHub (market; StubHub's IDs
 * start "sh:", typed by hand in the app: nothing reads StubHub).
 *
 * Each alert has a key: noTickets and reservedLong go out once per key,
 * whichever PC finds them. Uses SK.util, SK.viagogo and SK.stages. Pure, no
 * chrome.* and no DOM.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const H = 3600000, DAY = 24 * H;
  /* days before the event: one alert at each */
  const STEPS = [7, 2];
  const RESERVED_AFTER = 48 * H;

  const vals = o => (Array.isArray(o) ? o : Object.values(o || {}));
  const digits = v => String(v || '').replace(/\D/g, '');
  /* a platform's section by its short name (docs/plans/sector-short-names.md), '' for none */
  const shortSec = v => (v ? (SK.names && SK.names.shortOf ? SK.names.shortOf(v) : '') || String(v) : '');
  const num = v => Math.max(0, Math.round(Number(v)) || 0);
  const live = l => !!l && ['active', 'pending'].includes(SK.viagogo.listingStatus(l.status));
  const nowOf = x => (x.now === undefined ? Date.now() : x.now);
  /* a lot's tickets in the order of their PDF */
  const pageOf = t => (t.page === null || t.page === undefined ? 1e9 : t.page);
  const byPage = (a, b) => pageOf(a) - pageOf(b) || (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id));

  /* which market a listing or a sale is on */
  const marketOf = o => (o && (o.market === 'stubhub' || /^sh:/i.test(String(o.id || ''))) ? 'stubhub' : 'viagogo');
  const MARKETS = { viagogo: 'viagogo', stubhub: 'StubHub' };
  const bare = id => String(id || '').replace(/^sh:/i, '');
  /* "StubHub listing 123456", "viagogo listing 14000000001"; a teammate's:
   * "Ana's viagogo listing 14000000001" */
  const listingName = (l, owner) => `${owner ? owner + '\'s ' : ''}${MARKETS[marketOf(l)]} listing ${bare(l.id)}`;
  /* "sale 7001" (viagogo's), "order 98765" (StubHub's) */
  const saleName = s => (marketOf(s) === 'stubhub' ? `order ${bare(s.id)}` : `sale ${s.id}`);

  /* by their own id, however the mirror keys them: the sale a ticket names must be
   * found, or the listing it sold from would be asked to come down too */
  const byId = o => { const out = {}; for (const v of vals(o)) if (v && v.id !== undefined) out[String(v.id)] = v; return out; };

  /* ---------------- shared tickets ----------------------------------- */

  /* a share's members in their order, the buyer first: [{ user, qty }] */
  const membersOf = sh => (sh && Array.isArray(sh.members) ? sh.members.filter(m => m && m.user) : []);
  /* is this person in that share (the buyer, or a member)? */
  const inShare = (sh, uid) => !!sh && !!uid && (sh.userId === uid || membersOf(sh).some(m => m.user === uid));
  /* everyone in a share: the buyer, then the others */
  const usersOf = sh => [...new Set([sh && sh.userId, ...membersOf(sh).map(m => m.user)].filter(Boolean))];

  /* x with what teammates share with you merged in: x.shared = { lots,
   * tickets, links, listings, sales, reservations }, the others' part (the
   * database's shared_* views, as a mirror holds them), goes with your own,
   * so every rule here sees one lot whoever's part it is. Yours win where
   * an id is in both. -> a new x */
  function withShared(x) {
    const s = (x && x.shared) || {};
    const keyed = o => (Array.isArray(o) ? byId(o) : Object.assign({}, o));
    const merge = (own, theirs) => (vals(theirs).length ? Object.assign(byId(theirs), keyed(own)) : own || {});
    const seen = new Set();
    const links = [];
    for (const k of [...vals(x.links), ...vals(s.links)]) {
      const key = `${k.listingId}|${k.ticketId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push(k);
    }
    return Object.assign({}, x, {
      purchases: merge(x.purchases, s.lots), tickets: merge(x.tickets, s.tickets), links,
      listings: merge(x.listings, s.listings), sales: merge(x.sales, s.sales), reservations: merge(x.reservations, s.reservations)
    });
  }

  /* x = { purchases, tickets, links, listings, sales, reservations, events, shares, names, me, now }
   *   as a PC's mirror holds them (withShared, for what teammates share with
   *   you): listings, sales, reservations, events and shares by id;
   *   links: [{ listingId, ticketId }]; names: { userId: name }
   * -> your lots, and the ones teammates share tickets of with you:
   *    { p, key, name, code, at, counted, frozen, mine, tickets: [entry] }
   *    entry = { t, state: 'sold' | 'elsewhere' | 'reserved' | 'listed' | 'free', sale, reservation, links: [listing], share }
   *    key: the event (a tracked one, else viagogo's: 'vg:<id>'); at: when it starts (null: not known)
   *    mine: the lot is yours (a teammate's: only its tickets shared with you are in it) */
  function lotsOf(x) {
    const me = x.me;
    const now = nowOf(x);
    const listings = x.listings || {}, events = x.events || {};
    const sales = byId(x.sales), reservations = byId(x.reservations), shares = byId(x.shares);
    const dated = [...vals(listings), ...vals(sales)].filter(o => o.userId === me);
    const times = SK.stages.eventTimes(vals(events), dated, me, now);
    /* a viagogo event nobody tracks: its name, time (and any tracked event) from your listings and sales on it */
    const onVg = {};
    for (const o of dated) {
      const id = digits(o.vgEventId);
      if (id) (onVg[id] = onVg[id] || []).push(o);
    }
    /* your tickets, and a teammate's shared with you */
    const shareOf = t => (t.shareId && shares[String(t.shareId)]) || null;
    const ticketsOf = {};
    for (const t of vals(x.tickets)) {
      if (t.userId !== me && !inShare(shareOf(t), me)) continue;
      (ticketsOf[t.purchaseId] = ticketsOf[t.purchaseId] || []).push(t);
    }
    const linksOf = {};
    for (const k of vals(x.links)) {
      const l = listings[k.listingId];
      if (l) (linksOf[k.ticketId] = linksOf[k.ticketId] || []).push(l);
    }

    return vals(x.purchases).filter(p => p.userId === me || ticketsOf[p.id]).map(p => {
      const vg = digits(p.vgEventId);
      const on = vg ? onVg[vg] || [] : [];
      const tracked = p.eventKey || (on.find(o => o.eventKey) || {}).eventKey || null;
      const ev = tracked ? events[tracked] || null : null;
      let at = tracked && times[tracked] !== undefined ? times[tracked] : null;
      for (const o of on) if (at === null) at = SK.stages.eventTime(o.when, now);
      if (at === null && p.eventTitle) at = SK.stages.eventTime(p.eventTitle, now);
      const name = (ev && (SK.util.eventInfo(ev).name || ev.title)) || (on[0] && on[0].title) || p.eventTitle || 'An event';
      const sec = ev && p.sectorId ? (ev.sectors || []).find(s => String(s.id) === String(p.sectorId)) : null;
      const own = (ticketsOf[p.id] || []).slice().sort(byPage);
      const a = p.assigned || {};
      const tickets = own.map(t => ({ t, state: 'free', sale: null, reservation: null, other: null, links: linksOf[t.id] || [], share: shareOf(t) }));
      /* the app's order: a sale took it; then sold outside viagogo (the
       * tickets it names, else the first free ones); then picked for a
       * reservation; then on an active listing */
      for (const e of tickets) if (e.t.saleId) { e.state = 'sold'; e.sale = sales[String(e.t.saleId)] || null; }
      for (const o of Array.isArray(a.other) ? a.other : []) {
        const q = num(o && o.qty);
        if (!q) continue;
        const ids = Array.isArray(o.tickets) ? o.tickets.map(String) : [];
        const free = tickets.filter(e => e.state === 'free');
        for (const e of ids.length ? free.filter(e => ids.includes(String(e.t.id))) : free.slice(0, q)) { e.state = 'elsewhere'; e.other = o; }
      }
      for (const e of tickets) {
        if (e.state !== 'free') continue;
        if (e.t.reservationId && reservations[String(e.t.reservationId)]) { e.state = 'reserved'; e.reservation = reservations[String(e.t.reservationId)]; }
        else if (e.links.some(live)) e.state = 'listed';
      }
      return {
        p, key: tracked || 'vg:' + vg, name, code: (sec && sec.code) || shortSec(p.section), at,
        counted: !own.length, frozen: !!p.frozen, mine: p.userId === me, tickets
      };
    });
  }

  /* Tickets still not here 7 days, then 2 days, before their event: one
   * alert per event and step (the nearest step reached, so a lot bought 3
   * days before gets only the 2-day one).
   * -> [{ type, key, group, name, at, left, step, missing, mobile, sold, listed,
   *       lots: [{ code, missing, mobile, sold, listed, exact }] }], soonest first
   *    sold: also reserved. exact: a lot of tickets (counted lots: sold and
   *    listed say only that some may be, from the listings their tickets are on)
   *    Your own lots only: the PDFs of shared tickets are their buyer's to get. */
  function noTickets(x) {
    const now = nowOf(x);
    const listings = x.listings || {};
    const busy = {};                           // listingId -> it sold, or a buyer reserved on it
    for (const s of vals(x.sales)) if (s.listingId) busy[s.listingId] = true;
    for (const r of vals(x.reservations)) if (r.listingId) busy[r.listingId] = true;
    const groups = new Map();
    for (const lot of lotsOf(x)) {
      if (!lot.mine) continue;
      const row = { code: lot.code, missing: 0, mobile: 0, sold: 0, listed: 0, exact: !lot.counted };
      let at = lot.at;
      if (lot.counted) {
        if (lot.frozen) continue;
        const a = lot.p.assigned || {};
        const other = (Array.isArray(a.other) ? a.other : []).reduce((n, o) => n + num(o && o.qty), 0);
        row.missing = Math.max(0, num(lot.p.qty) - other);
        let sold = vals(a.sales).reduce((n, q) => n + num(q), 0), listed = 0;
        for (const [id, q] of Object.entries(a.listings || {})) {
          const l = listings[id];
          if (!l) continue;
          if (busy[id]) sold += num(q);
          else if (live(l)) listed += num(q);
        }
        row.sold = sold > 0 && row.missing > 0 ? 1 : 0;
        row.listed = listed > 0 && row.missing > 0 ? 1 : 0;
      } else {
        for (const e of lot.tickets) {
          if (e.state === 'elsewhere' || SK.stages.isReceived(e.t)) continue;
          row.missing += 1;
          if (e.t.delivery === 'mobile') row.mobile += 1;
          if (e.state === 'sold' || e.state === 'reserved') row.sold += 1;
          else if (e.state === 'listed') row.listed += 1;
          /* the time printed on the ticket beats the title's */
          if (e.t.eventAt && (at === null || e.t.eventAt < at)) at = e.t.eventAt;
        }
      }
      if (!row.missing) continue;
      if (!groups.has(lot.key)) groups.set(lot.key, { group: lot.key, name: lot.name, at: null, missing: 0, mobile: 0, sold: 0, listed: 0, lots: [] });
      const g = groups.get(lot.key);
      if (at !== null && (g.at === null || at < g.at)) g.at = at;
      for (const k of ['missing', 'mobile', 'sold', 'listed']) g[k] += row[k];
      g.lots.push(row);
    }
    const out = [];
    for (const g of groups.values()) {
      if (g.at === null) continue;                     // no time known: nothing to count down to
      const left = g.at - now;
      if (left <= 0) continue;                         // it has started
      const steps = STEPS.filter(d => left <= d * DAY);
      if (!steps.length) continue;
      const step = Math.min(...steps);
      out.push(Object.assign({ type: 'noTickets', key: `notix:${g.group}:${step}`, left, step }, g));
    }
    return out.sort((a, b) => a.at - b.at);
  }

  /* A reservation still not confirmed 48 hours after it was marked: viagogo
   * has decided by then (its email, My Sales), so Confirm or Cancel it.
   * -> [{ type, key, reservation, listing }], oldest first */
  function reservedLong(x) {
    const now = nowOf(x);
    const listings = x.listings || {};
    return vals(x.reservations)
      .filter(r => r.userId === x.me && !r.confirmedAt && r.createdAt > 0 && now - r.createdAt >= RESERVED_AFTER && listings[r.listingId])
      .sort((a, b) => a.createdAt - b.createdAt)
      .map(r => ({ type: 'reservedLong', key: `reserved48:${r.id}`, reservation: r, listing: listings[r.listingId] }));
  }

  /* how many tickets each sale names: the ones here (yours, and those shared
   * with you), or the count the database gives a teammate's sale (named: it
   * can name tickets of theirs you do not see), whichever is more -> { saleId: n } */
  function namedBy(x) {
    const out = {};
    for (const t of vals(x.tickets)) if (t && t.saleId) out[t.saleId] = (out[t.saleId] || 0) + 1;
    for (const s of vals(x.sales)) if (s && Number(s.named) > (out[s.id] || 0)) out[s.id] = Number(s.named);
    return out;
  }

  /* per listing: its sales that have not said which tickets they took, and
   * how many are still unnamed, after the confirmed reservations on it (which
   * are those sales). Anyone's: a teammate's sale on their listing of shared
   * tickets counts as yours would. -> { listingId: { left, sales } } */
  function openSales(x, named) {
    const open = {};
    for (const s of vals(x.sales)) {
      if (!s || !s.listingId) continue;
      const left = num(s.tickets) - (named[s.id] || 0);
      if (left <= 0) continue;
      const o = open[s.listingId] = open[s.listingId] || { left: 0, sales: [] };
      o.left += left;
      o.sales.push(s);
    }
    for (const r of vals(x.reservations)) {
      if (r && r.confirmedAt && open[r.listingId]) open[r.listingId].left -= num(r.tickets);
    }
    return open;
  }

  /* whose listing: yours, or a teammate's (by name) */
  const ownerOf = (x, l) => {
    const mine = !l.userId || l.userId === x.me;
    return { owner: l.userId || null, mine, ownerName: mine ? '' : (x.names || {})[l.userId] || 'A teammate' };
  };

  /* THE DOUBLE-SALE ALARM. A ticket of a lot of tickets, before its event,
   * still on an active listing it did not sell from, when it is
   *   sold       a sale took it (viagogo's, or a StubHub one recorded by
   *              hand), or a confirmed reservation holds it (viagogo said
   *              yes), or it sold outside viagogo (elsewhere)
   *   maybe      one of its listings sold more tickets than name that sale
   *              (after the confirmed reservations on that listing, which are
   *              those sales): any unsold ticket of that listing may be one.
   *              Once it is known which sold (the seats matched, or picked by
   *              hand), the others drop out.
   * An open reservation is not sold yet; a counted lot names no tickets.
   * A shared ticket is watched on every member's listings, whoever sold it:
   * each item says whose listing it is (mine, or a teammate's by name).
   * -> [{ type, key, group, name, at, code, ticket, share, listing, market,
   *       owner, mine, ownerName, sale, sales, reservation, elsewhere, maybe }]:
   *    one per ticket and listing to take it off (listing, on market);
   *    sales: the sales it may be, for a maybe */
  function takeOff(x) {
    const now = nowOf(x);
    const open = openSales(x, namedBy(x));
    const out = [];
    const seen = new Set();
    const add = (lot, e, l, o) => {
      const key = `takeoff:${e.t.id}:${l.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(Object.assign({
        type: 'takeOff', key, group: lot.key, name: lot.name, at: lot.at, code: lot.code, ticket: e.t, share: e.share || null,
        listing: l, market: marketOf(l), sale: null, sales: [], reservation: null, elsewhere: false, maybe: false
      }, ownerOf(x, l), o));
    };
    /* H5 (docs/plans/stubhub.md phase 4): a StubHub listing whose count went
     * down to no more than its linked tickets still unsold (a read of My
     * listings, or lowered in the app) no longer lists a sold one: nothing to
     * take off it. Ended, it is not live at all. */
    const lots = lotsOf(x);
    const unsoldOn = {};
    for (const lot of lots) {
      for (const e of lot.tickets) {
        const gone = e.state === 'sold' || e.state === 'elsewhere' || (e.state === 'reserved' && !!(e.reservation && e.reservation.confirmedAt));
        if (gone) continue;
        for (const l of e.links) unsoldOn[l.id] = (unsoldOn[l.id] || 0) + 1;
      }
    }
    const lowered = l => marketOf(l) === 'stubhub' && l.tickets !== null && l.tickets !== undefined && l.tickets !== ''
      && Number.isFinite(Number(l.tickets)) && Number(l.tickets) <= (unsoldOn[l.id] || 0);
    for (const lot of lots) {
      if (lot.counted || SK.stages.isOver(lot.at, now)) continue;
      for (const e of lot.tickets) {
        const confirmed = e.state === 'reserved' && !!e.reservation.confirmedAt;
        if (e.state === 'sold' || e.state === 'elsewhere' || confirmed) {
          const from = e.sale ? e.sale.listingId : confirmed ? e.reservation.listingId : null;
          for (const l of e.links) {
            if (!live(l) || (from && String(from) === String(l.id)) || lowered(l)) continue;
            add(lot, e, l, { sale: e.sale, sales: e.sale ? [e.sale] : [], reservation: confirmed ? e.reservation : null, elsewhere: e.state === 'elsewhere' });
          }
          continue;
        }
        if (e.state === 'reserved') continue;
        for (const k of e.links) {
          const o = open[k.id];
          if (!o || o.left <= 0) continue;
          for (const l of e.links) {
            if (String(l.id) === String(k.id) || !live(l)) continue;
            add(lot, e, l, { sale: o.sales[0], sales: o.sales, maybe: true });
          }
        }
      }
    }
    return out;
  }

  /* the alarm's items, one group per listing to take them off (one push
   * each): [{ key, listing, market, mine, ownerName, group, name, at, items }],
   * soonest event first, then by listing */
  function toFix(items) {
    const by = new Map();
    for (const a of items || []) {
      const k = String(a.listing.id);
      if (!by.has(k)) {
        by.set(k, {
          key: k, listing: a.listing, market: marketOf(a.listing), mine: a.mine !== false, owner: a.owner || null, ownerName: a.ownerName || '',
          group: a.group, name: a.name, at: a.at, items: []
        });
      }
      by.get(k).items.push(a);
    }
    const t = g => (g.at === null || g.at === undefined ? Infinity : g.at);
    return [...by.values()].sort((a, b) => t(a) - t(b) || a.key.localeCompare(b.key));
  }

  /* everyone in the shares of these alarm items (or sale alerts): the people
   * who must hear of them, the buyer first -> [userId] */
  function peopleOf(items) {
    const out = [];
    for (const a of items || []) for (const u of usersOf(a.share)) if (!out.includes(u)) out.push(u);
    return out;
  }

  /* A SHARED TICKET SOLD. Once per sale that took tickets of a share you are
   * in (whoever's sale), or may have taken them (a sale on a listing holding
   * them that has not said which it took: the same key once it says), per
   * confirmed reservation holding them, and per sale of them outside viagogo.
   * Every member hears of it at once, at the top priority, so whoever has
   * them on a listing too takes them down. Before the event only; a sale on
   * a day before the share was made is not one of them.
   * -> [{ type, key, group, name, at, code, share, seller, sellerName, market
   *       ('viagogo' | 'stubhub' | 'elsewhere'), sale, reservation, other, maybe,
   *       tickets: [ticket], still: [{ listing, mine, ownerName }] }]
   *    still: the active listings that hold them, other than the one they sold from */
  function sharedSold(x) {
    const now = nowOf(x);
    const names = x.names || {};
    const open = openSales(x, namedBy(x));
    const dayOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const earlier = (sh, day) => !!(sh && sh.createdAt && day && String(day).slice(0, 10) < dayOf(sh.createdAt));
    const by = new Map();
    const add = (lot, e, key, o) => {
      if (!by.has(key)) {
        by.set(key, Object.assign({
          type: 'sharedSold', key, group: lot.key, name: lot.name, at: lot.at, code: lot.code, share: e.share,
          sale: null, reservation: null, other: null, maybe: false, from: null, entries: []
        }, o));
      }
      const it = by.get(key);
      if (!it.entries.some(z => z.t.id === e.t.id)) it.entries.push(e);
    };
    for (const lot of lotsOf(x)) {
      if (lot.counted || SK.stages.isOver(lot.at, now)) continue;
      for (const e of lot.tickets) {
        if (!e.share) continue;
        if (e.state === 'sold' && e.sale) {
          add(lot, e, `sharedsold:${e.sale.id}`, { sale: e.sale, seller: e.sale.userId, market: marketOf(e.sale), from: e.sale.listingId || null });
        } else if (e.state === 'elsewhere' && e.other) {
          add(lot, e, `sharedsold:other:${e.other.id}`, { other: e.other, seller: e.other.by || lot.p.userId, market: 'elsewhere' });
        } else if (e.state === 'reserved' && e.reservation && e.reservation.confirmedAt) {
          add(lot, e, `sharedsold:res:${e.reservation.id}`, { reservation: e.reservation, seller: e.reservation.userId, market: 'viagogo', from: e.reservation.listingId });
        } else if (e.state === 'free' || e.state === 'listed') {
          for (const k of e.links) {
            const o = open[k.id];
            if (!o || o.left <= 0) continue;
            for (const s of o.sales) {
              if (earlier(e.share, s.soldOn)) continue;
              add(lot, e, `sharedsold:${s.id}`, { sale: s, seller: s.userId, market: marketOf(s), from: s.listingId, maybe: true });
            }
          }
        }
      }
    }
    const t = a => (a.at === null || a.at === undefined ? Infinity : a.at);
    return [...by.values()].map(it => {
      const still = new Map();
      for (const e of it.entries) {
        for (const l of e.links) {
          if (!live(l) || (it.from && String(it.from) === String(l.id))) continue;
          if (!still.has(String(l.id))) { const w = ownerOf(x, l); still.set(String(l.id), { listing: l, mine: w.mine, ownerName: w.ownerName }); }
        }
      }
      const sellerName = it.seller && it.seller === x.me ? 'You' : (it.seller && names[it.seller]) || 'A teammate';
      const out = Object.assign({}, it, { tickets: it.entries.map(e => e.t), still: [...still.values()], sellerName });
      delete out.entries;
      return out;
    }).sort((a, b) => t(a) - t(b) || a.key.localeCompare(b.key));
  }

  /* The sales a PC can match to their tickets by seats (SK.stages.autoSellPlan):
   * each sale of a listing of yours that no ticket names yet, with that
   * listing's unsold tickets (not sold, not sold elsewhere, not held for a
   * reservation; shared ones too, whoever's: the caller marks those through
   * the database's share_sell) to pick from -> [{ sale, matched: 0, candidates: [{ ticket }] }] */
  function salePicks(x) {
    const named = namedBy(x);
    const onListing = {};
    for (const lot of lotsOf(x)) {
      for (const e of lot.tickets) {
        if (e.state !== 'free' && e.state !== 'listed') continue;
        for (const l of e.links) (onListing[l.id] = onListing[l.id] || []).push(e);
      }
    }
    const out = [];
    for (const s of vals(x.sales)) {
      if (s.userId !== x.me || !s.listingId || named[s.id]) continue;
      const candidates = (onListing[s.listingId] || []).map(e => ({ ticket: e.t }));
      if (candidates.length) out.push({ sale: s, matched: 0, candidates });
    }
    return out;
  }

  /* ---------------- what they say ------------------------------------ */

  const two = n => String(n).padStart(2, '0');
  /* "Sat 14 Nov 20:45"; the day alone when only the day is known (midnight) */
  function whenText(at) {
    const d = new Date(at);
    const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
    return d.getHours() || d.getMinutes() ? `${day} ${two(d.getHours())}:${two(d.getMinutes())}` : day;
  }
  /* "in 7 days", "in 5 hours" */
  function leftText(ms) {
    if (ms < DAY) {
      const h = Math.max(1, Math.round(ms / H));
      return `in ${h} hour${h === 1 ? '' : 's'}`;
    }
    const d = Math.round(ms / DAY);
    return `in ${d} day${d === 1 ? '' : 's'}`;
  }

  /* a ticket of the alarm: "W105 row 5 seat 1" */
  const seatText = a => {
    const t = a.ticket;
    return [a.code || t.sectorText, t.row ? 'row ' + t.row : '', t.seat ? 'seat ' + t.seat : ''].filter(Boolean).join(' ') || 'A ticket';
  };
  /* how it sold: "sold on viagogo (sale 7001)", "maybe sold on viagogo (sale 7002 did not say which tickets)" */
  function soldText(a) {
    if (a.maybe) {
      const list = a.sales.length ? a.sales : [a.sale];
      const names = list.map(saleName);
      return `maybe sold on ${MARKETS[marketOf(list[0])]} (${names.join(', ')} did not say which tickets)`;
    }
    if (a.elsewhere) return 'sold elsewhere';
    if (a.reservation && !a.sale) return 'sold on viagogo (reservation confirmed)';
    if (a.sale) return `sold on ${MARKETS[marketOf(a.sale)]} (${saleName(a.sale)})`;
    return 'sold';
  }

  const MY_LISTINGS = 'https://my.viagogo.com/listings';

  /* one notification: noTickets and reservedLong take one item, takeOff the
   * ones of one listing to fix (toFix; more are fine too)
   * -> { title, message, click, clickLabel, priority } */
  function message(type, items) {
    const U = SK.util;
    const it = items[0];
    if (type === 'noTickets') {
      const what = it.sold ? 'Sold, no tickets yet' : it.listed ? 'Listed, no tickets yet' : 'No tickets yet';
      const lines = [`${it.name} · ${whenText(it.at)}`];
      for (const l of it.lots) {
        const parts = [];
        if (l.missing > l.mobile) parts.push(`${l.missing - l.mobile} no PDF yet`);
        if (l.mobile) parts.push(`${l.mobile} not received`);
        const out = l.exact
          ? [l.sold ? `${l.sold} sold or reserved` : '', l.listed ? `${l.listed} listed` : '']
          : [l.sold ? 'its listing sold' : '', l.listed ? 'listed' : ''];
        const said = out.filter(Boolean).join(', ');
        lines.push(`${l.code || 'No section'} · ${parts.join(', ')}${said ? ` (${said})` : ''}`);
      }
      lines.push('Attach the PDF, or tap Received for a mobile transfer, on the lot in the app.');
      /* the top priority (5) is the double-sale alarm's alone */
      return { title: `${what} · ${leftText(it.left)}`, message: lines.join('\n'), click: '', clickLabel: '', priority: 4 };
    }
    if (type === 'reservedLong') {
      const r = it.reservation, l = it.listing;
      const where = [l.section, l.row ? 'row ' + l.row : ''].filter(Boolean).join(' · ');
      const lines = [
        [l.title || 'A listing', l.when].filter(Boolean).join(' · '),
        `${where ? where + ' · ' : ''}listing ${l.id} · ${U.plural(r.tickets, 'ticket')}${r.seats ? ' · seats ' + r.seats : ''}`,
        `Reserved ${U.since(r.createdAt)} ago, still not confirmed. Check viagogo's email or My Sales, then Confirm or Cancel it on the listing (the popup or the app).`
      ];
      return { title: `Reservation not confirmed · ${l.section ? shortSec(l.section) : 'listing ' + l.id}`, message: lines.join('\n'), click: U.viagogoUrl(l.id), clickLabel: 'Viagogo listing', priority: 4 };
    }
    if (type === 'sharedSold') {
      const n = it.tickets.length;
      const how = it.maybe
        ? `maybe sold on ${MARKETS[it.market] || it.market} (${saleName(it.sale)} did not say which tickets)`
        : it.market === 'elsewhere' ? 'sold elsewhere'
          : it.reservation && !it.sale ? 'sold on viagogo (reservation confirmed)'
            : `sold on ${MARKETS[it.market] || it.market} (${saleName(it.sale)})`;
      const lines = [[it.name, it.at ? whenText(it.at) : ''].filter(Boolean).join(' · ')];
      for (const t of it.tickets) lines.push(seatText({ ticket: t, code: it.code }));
      lines.push(`${it.sellerName}: ${how}`);
      const mine = it.still.filter(s => s.mine), theirs = it.still.filter(s => !s.mine);
      if (it.still.length) {
        lines.push('Still on:');
        for (const s of it.still) lines.push(`${listingName(s.listing, s.mine ? '' : s.ownerName)}${s.mine ? ' (yours)' : ''}${s.listing.status ? ` (${s.listing.status})` : ''}`);
        const who = [...new Set(theirs.map(s => s.ownerName))].join(' and ');
        lines.push(mine.length && theirs.length ? `Take yours down now, and call ${who} to take theirs down.`
          : mine.length ? 'Take them down now.' : `Call ${who} to take them down now.`);
      } else {
        lines.push('No other listing holds them.');
      }
      const vg = mine.filter(s => marketOf(s.listing) === 'viagogo');
      const click = vg.length === 1 ? U.viagogoUrl(String(vg[0].listing.id)) : '';
      const by = it.sellerName === 'You' ? 'you' : it.sellerName;
      const on = it.market === 'elsewhere' ? 'elsewhere' : `on ${MARKETS[it.market] || it.market}`;
      return {
        title: `${it.maybe ? 'MAYBE SOLD' : 'SOLD'} · ${U.plural(n, 'shared ticket')} · by ${by} ${on}`, message: lines.join('\n'),
        click, clickLabel: click ? 'Viagogo listing' : '', priority: 5
      };
    }
    /* takeOff: the double-sale alarm; a teammate's listing (shared tickets)
     * is named as theirs, with no link (it opens only for them) */
    const groups = toFix(items);
    const markets = [...new Set(groups.map(g => g.market))];
    const where = markets.length === 1 ? MARKETS[markets[0]] : 'the other listings';
    const n = items.length;
    const them = n === 1 ? 'it' : 'them';
    const theirs = [...new Set(groups.filter(g => !g.mine).map(g => g.ownerName))];
    const who = theirs.join(' and ');
    const lines = [[it.name, it.at ? whenText(it.at) : ''].filter(Boolean).join(' · ')];
    for (const g of groups) {
      lines.push(`${listingName(g.listing, g.mine ? '' : g.ownerName)}${g.listing.status ? ` (${g.listing.status})` : ''} still has:`);
      for (const a of g.items) lines.push(`${seatText(a)}: ${soldText(a)}`);
    }
    if (!theirs.length) lines.push(`Take ${them} off ${where} now, then Done in the app or the popup (or Taken off here). This comes every minute until then.`);
    else if (theirs.length && groups.every(g => !g.mine)) lines.push(`Call ${who}: ${them} must come off ${where} now. Done in the app or the popup (or Taken off here) once ${n === 1 ? 'it is' : 'they are'} off. This comes every minute until then.`);
    else lines.push(`Take yours off ${where} now, and call ${who} to take theirs off. Then Done in the app or the popup (or Taken off here). This comes every minute until then.`);
    const vg = groups.filter(g => g.market === 'viagogo' && g.mine).map(g => String(g.listing.id));
    const click = vg.length !== groups.length ? '' : vg.length === 1 ? U.viagogoUrl(vg[0]) : MY_LISTINGS;
    const title = groups.every(g => !g.mine)
      ? `DOUBLE SALE RISK · ${who} must take ${n === 1 ? 'it' : U.plural(n, 'ticket')} off ${where}`
      : `DOUBLE SALE RISK · take ${n === 1 ? 'it' : U.plural(n, 'ticket')} off ${where}`;
    return {
      title, message: lines.join('\n'),
      click, clickLabel: !click ? '' : vg.length === 1 ? 'Viagogo listing' : 'Viagogo listings', priority: 5
    };
  }

  SK.ticketAlerts = {
    STEPS, RESERVED_AFTER, MARKETS, lotsOf, noTickets, reservedLong, takeOff, toFix, salePicks, sharedSold, message,
    withShared, membersOf, inShare, usersOf, peopleOf,
    whenText, leftText, marketOf, listingName, saleName, soldText, seatText
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
