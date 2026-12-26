/* ------------------------------------------------------------------
 * Seat Tracker - the team's shared data in Supabase (service worker)
 *
 * pull() asks sync_status() which tables changed and only fetches those
 * (only rows newer than last time where possible, a full reload every ~10
 * minutes). Every write updates the local mirror straight away, so this
 * PC's screens do not wait for the next pull.
 * ------------------------------------------------------------------ */
'use strict';

const Remote = (() => {
  const iso = ts => (ts ? new Date(ts).toISOString() : null);
  const enc = v => encodeURIComponent(String(v));
  const eq = (col, v) => `${col}=eq.${enc(v)}`;
  const inList = (col, values) => `${col}=in.(${values.map(v => enc('"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"')).join(',')})`;
  const time = v => (v ? Date.parse(v) : 0);
  const first = rows => (Array.isArray(rows) ? rows[0] : rows) || null;

  /* ---------------- rows -> local shapes ----------------------------- */

  /* site null: a hand-made event (core/events.js); its type, venue, day and
   * time, status, links… come with every event (SK.events.eventFromRow) */
  const toEvent = r => Object.assign({
    key: r.key, num: r.num, site: r.site || null, siteId: r.site_id || null, title: r.title || '', date: r.date || '',
    sectors: r.sectors || [], extra: r.extra || {}, cats: r.cats || {},
    autoMin: r.auto_min === undefined ? null : r.auto_min, createdBy: r.created_by, createdAt: time(r.created_at)
  }, SK.events.eventFromRow(r));

  /* the team's venue (2026-12-04) */
  const toVenue = r => SK.events.venueFromRow(r);

  /* the database's refusals (link_taken:, slot_taken:, no_site:, bad_venue:…) in words */
  const said = e => {
    if (e && e.message && !e.server && !e.updateRequired) e.message = SK.events.readable(e.message);
    throw e;
  };

  const toRequest = r => ({
    id: r.id, userId: r.user_id, eventKey: r.event_key, num: r.num, sec: r.sec, qty: r.qty,
    cats: (r.cats || []).map(String), client: r.client || '', listing: r.listing || '',
    warn: r.warn, opts: r.opts, together: r.together !== false, done: !!r.done, bought: !!r.bought, createdAt: time(r.created_at),
    buyPrice: r.buy_price === null || r.buy_price === undefined ? null : Number(r.buy_price), buyCurrency: r.buy_currency || 'ALL'
  });

  const numOr = v => (v === null || v === undefined || v === '' ? null : Number(v));
  /* selling for someone (2026-12-05, core/whose.js): whose it is, when not its
   * owner's: a teammate (forUser) or someone outside the team (forName). The
   * PC never writes them (the app does): saved with merge-duplicates, they stay */
  const forOf = r => ({ forUser: r.for_user || null, forName: r.for_name || '' });
  /* a listing or sale is StubHub's when it says so (or, before the schema re-run, by its "sh:" ID) */
  const marketOf = (market, id) => (market === 'stubhub' || /^sh:/i.test(String(id || '')) ? 'stubhub' : 'viagogo');
  /* the team's prices: viagogo's, and StubHub's read on My listings (schema.sql
   * team_prices, docs/plans/stubhub.md H8); one typed in the app is not a price */
  const teamPrice = (m, r) => {
    if (marketOf(r.market, r.listing_id) === 'viagogo' || (r.seen_by && r.seen_by !== 'app')) m.teamPrices[r.listing_id] = toTeamPrice(r);
  };

  const toListing = r => ({
    id: r.listing_id, userId: r.user_id, eventKey: r.event_key || null, sectorId: r.sector_id || null, vgEventId: r.vg_event_id || '',
    title: r.title || '', when: r.event_when || '', section: r.section || '', row: r.row_label || '', status: r.status || '',
    currency: r.currency || '', price: numOr(r.price), payout: numOr(r.payout), tickets: numOr(r.tickets),
    performance: r.performance || '', history: r.history || [],
    seenAt: time(r.seen_at), seenBy: r.seen_by || '', venue: r.venue || '',
    /* v4: 'auto' | 'off' — a listing you already hold the tickets for is 'off' */
    track: r.track === 'off' ? 'off' : 'auto',
    lastSweepAt: time(r.last_sweep_at),
    /* what these tickets cost you, typed on the listing: beats the site's price */
    buyPrice: numOr(r.buy_price), buyCurrency: r.buy_currency || 'ALL',
    /* viagogo's PreDelivered: tickets uploaded (null: not read yet, or a database without the column) */
    uploaded: r.uploaded === true ? true : r.uploaded === false ? false : null,
    /* viagogo (read here), or StubHub ("sh:<number>": typed in the app, or
     * read on My listings since phase 4, sh_event_id its StubHub event) */
    market: marketOf(r.market, r.listing_id), shEventId: r.sh_event_id || '',
    ...forOf(r)
  });

  /* one sale from My Sales (owner-only rows), or a StubHub one typed in the app */
  const toSale = r => ({
    id: r.sale_id, userId: r.user_id, eventKey: r.event_key || null, sectorId: r.sector_id || null,
    vgEventId: r.vg_event_id || '', listingId: r.listing_id || null, title: r.title || '', when: r.event_when || '',
    venue: r.venue || '', section: r.section || '', row: r.row_label || '', seats: r.seats || '', tickets: numOr(r.tickets),
    currency: r.currency || 'USD', amount: numOr(r.amount), status: r.status || '',
    soldOn: r.sold_on ? String(r.sold_on).slice(0, 10) : '',
    /* viagogo's SaleDate with its time, as viagogo wrote it; '' when not kept */
    soldAt: r.sold_at ? String(r.sold_at) : '',
    buyPrice: numOr(r.buy_price), buyCurrency: r.buy_currency || 'ALL', seenAt: time(r.seen_at),
    /* 'app': typed there; else the PC that read it (a StubHub one since phase 4) */
    seenBy: r.seen_by || '',
    market: marketOf(r.market, r.sale_id), shEventId: r.sh_event_id || '',
    /* a teammate's sale of shared tickets (shared_sales): how many tickets it
     * names, theirs you do not see too, so it is never a false "maybe"; and
     * its lek from their deposit, once the money is in their bank */
    ...(r.named === undefined ? {} : { named: Number(r.named) || 0, bankedAll: numOr(r.banked_all), bankedOn: r.banked_on ? String(r.banked_on).slice(0, 10) : '' }),
    ...forOf(r)
  });

  /* viagogo's "just sold" toast, as a sell page showed it (the team's) */
  const toLastSale = r => ({
    id: String(r.id), vgKey: r.vg_key || '', vgEventId: r.vg_event_id || '', eventKey: r.event_key || null, sectorId: r.sector_id || null,
    title: r.title || '', when: r.event_when || '', section: r.section || '', row: r.row_label || '',
    tickets: numOr(r.tickets), price: numOr(r.price), currency: r.currency || '',
    firstSeen: time(r.first_seen), lastSeen: time(r.last_seen), seenCount: Number(r.seen_count) || 1,
    seenBy: r.seen_by || '', userId: r.user_id || null, listingId: r.listing_id || ''
  });

  /* what the team sees of a listing: no payout */
  const toTeamPrice = r => ({
    id: r.listing_id, userId: r.user_id, eventKey: r.event_key || null, sectorId: r.sector_id || null, section: r.section || '',
    row: r.row_label || '', status: r.status || '', currency: r.currency || '', price: numOr(r.price), tickets: numOr(r.tickets),
    seenAt: time(r.seen_at),
    /* not there before the schema re-run: '' */
    vgEventId: r.vg_event_id || '', title: r.title || '', when: r.event_when || '',
    /* phase 4: StubHub's listings join the team's prices, flagged */
    market: marketOf(r.market, r.listing_id), shEventId: r.sh_event_id || ''
  });

  const toState = r => ({
    status: r.status, options: r.options, free: r.free, pendingGone: !!r.pending_gone,
    alertLog: r.alert_log || {}, scanAt: time(r.scan_at), version: r.version
  });

  /* the buy tracker: your ticket-site logins and what each bought (owner-only rows) */
  const toAccount = r => ({
    id: r.id, userId: r.user_id, email: r.email || '', firstName: r.first_name || '', lastName: r.last_name || '',
    birthday: r.birthday ? String(r.birthday).slice(0, 10) : '', notes: r.notes || ''
  });
  /* price: the lot's face value, a ticket; fees: the order's fees, the whole
   * lot (both in its currency: SK.profit.paidOf adds them up);
   * spentAll: what the bank charged for the lot, in lek (null: not known);
   * spentAuto: filled at the rate of the day it was bought, not typed */
  /* assigned: where a lot with no tickets yet put them, typed in the app
   * ({ listings: { id: qty }, sales: { id: qty }, other: [{ qty, tickets }] });
   * frozen: one from before PDFs were kept. vgEventId / eventTitle / section:
   * a lot for a viagogo event nobody tracks. */
  const toPurchase = r => ({
    id: r.id, userId: r.user_id, accountId: r.account_id, eventKey: r.event_key, requestId: r.request_id || null,
    sectorId: r.sector_id || null, qty: Number(r.qty) || 1, price: numOr(r.price), currency: r.currency || 'ALL',
    fees: Number(r.fees) || 0,
    boughtOn: r.bought_on ? String(r.bought_on).slice(0, 10) : '', orderRef: r.order_ref || '', notes: r.notes || '',
    spentAll: numOr(r.spent_all), spentAuto: r.spent_auto !== false,
    /* where the tickets were bought (Ticketmaster, eBileta, Official site… SK.events.SELLERS) */
    boughtFrom: r.bought_from || '',
    /* what the owner expects the whole lot to pay out, in its currency, and
     * when it was typed (docs/plans/lot-review.md; typed in the app) */
    expectPayout: numOr(r.expect_payout), expectAt: r.expect_at ? time(r.expect_at) : null,
    vgEventId: r.vg_event_id || '', eventTitle: r.event_title || '', section: r.section || '',
    assigned: r.assigned && typeof r.assigned === 'object' ? r.assigned : {}, frozen: r.frozen === true,
    /* when it was saved: lots sell oldest first, as the app orders them (core/whose.js allocate) */
    createdAt: time(r.created_at),
    ...forOf(r)
  });

  /* a ticket you bought, one per seat (owner-only rows, made in the app or
   * by the checkout drawer): what the alerts about your tickets read. Has it
   * come (its PDF, or a mobile transfer said received), the sale that took
   * it, the reservation it is picked for. */
  const toTicket = r => ({
    id: String(r.id), userId: r.user_id, purchaseId: String(r.purchase_id), page: numOr(r.page),
    sectorText: r.sector_text || '', row: r.row_label || '', seat: r.seat || '', eventAt: time(r.event_at),
    saleId: r.sale_id ? String(r.sale_id) : null, reservationId: r.reservation_id ? String(r.reservation_id) : null,
    delivery: r.delivery === 'mobile' ? 'mobile' : 'pdf', receivedAt: time(r.received_at),
    filePath: r.file_path || '', fileGoneAt: time(r.file_gone_at), createdAt: time(r.created_at),
    /* the share it is in (teammates who bought together), and when a sale took it */
    shareId: r.share_id ? String(r.share_id) : null, soldAt: time(r.sold_at),
    ...forOf(r)
  });
  /* a ticket on a listing (it stays once the listing ends, as history) */
  const toTicketLink = r => ({ listingId: String(r.listing_id), ticketId: String(r.ticket_id) });

  /* a share: the buyer (userId) and the members, the buyer first, each with
   * how many of the shared tickets are theirs (the round-robin's order) */
  const toShare = r => ({
    id: String(r.id), userId: r.user_id, purchaseId: String(r.purchase_id),
    members: (Array.isArray(r.members) ? r.members : []).filter(x => x && x.user)
      .map(x => ({ user: String(x.user), qty: Math.max(0, Math.round(Number(x.qty)) || 0) })),
    createdAt: time(r.created_at)
  });

  /* a payout that reached the bank, in both currencies, and the sales it paid
   * (owner-only rows, typed in the app) */
  const toDeposit = r => ({
    id: r.id, userId: r.user_id, receivedOn: r.received_on ? String(r.received_on).slice(0, 10) : '', currency: r.currency || 'USD',
    amount: numOr(r.amount), amountAll: numOr(r.amount_all), allAuto: r.all_auto === true, rate: numOr(r.rate),
    bank: r.bank || '', notes: r.notes || ''
  });
  const toDepositSale = r => ({ depositId: String(r.deposit_id), saleId: String(r.sale_id) });

  /* a buyer viagogo is still checking, marked by hand on a listing (owner-only
   * rows): how many tickets, their seats, and when you confirmed it (0: not yet) */
  const toReservation = r => ({
    id: String(r.id), userId: r.user_id, listingId: String(r.listing_id), tickets: Number(r.tickets) || 0,
    seats: r.seats || '', confirmedAt: time(r.confirmed_at), createdAt: time(r.created_at)
  });

  /* money passed on (selling for someone, 2026-12-05): yours, and the ones to
   * you; items: what each covers ('s:<sale id>' or 'o:<lot id>:<entry id>',
   * for the person toKey), merged in from handover_items */
  const toHandover = r => ({
    id: String(r.id), userId: r.user_id, toUser: r.to_user || null, toName: r.to_name || '',
    givenOn: r.given_on ? String(r.given_on).slice(0, 10) : '', amountAll: Number(r.amount_all) || 0, feeAll: Number(r.fee_all) || 0,
    notes: r.notes || '', createdBy: r.created_by || null, createdAt: time(r.created_at)
  });
  const toHandoverItem = r => ({ handoverId: String(r.handover_id), userId: r.user_id, ref: String(r.ref), toKey: String(r.to_key), lek: numOr(r.lek) });

  /* the team's price list: what a ticket costs in one sector, typed in the app */
  const toSectorPrice = r => ({ amount: Number(r.amount), currency: r.currency || 'ALL', source: r.source || 'typed', updatedAt: time(r.updated_at) });

  /* one person's Features on one event, keyed "<user>|<event key>" */
  const putFeature = (m, r) => {
    const x = SK.features.normalize(r);
    if (x.userId && x.eventKey) (m.features = m.features || {})[SK.features.rowKey(x.userId, x.eventKey)] = x;
  };

  /* one section name (core/names.js), keyed by its id */
  const putName = (m, r) => { const x = SK.names.fromRow(r); if (x.id) (m.sectionNames = m.sectionNames || {})[x.id] = x; };

  /* one minimum profit: m.minProfits.request[<id>] / .listing[<id>] = lek per ticket */
  const putMin = (m, r) => {
    if (r.kind !== 'request' && r.kind !== 'listing') return;
    const all = m.minProfits = m.minProfits || { request: {}, listing: {} };
    (all[r.kind] = all[r.kind] || {})[String(r.ref)] = Number(r.lek);
  };

  const toScanMeta = r => ({ at: time(r.scanned_at), summary: r.summary || {}, by: r.scanned_by || '' });
  const toLease = r => ({ deviceId: r.device_id, userId: r.user_id, expiresAt: time(r.expires_at) });

  const SPECS = [
    { name: 'team', table: 'team_settings', select: 'data', replace: (m, rows) => { m.team = (first(rows) || {}).data || {}; } },
    { name: 'profiles', table: 'profiles', ts: 'updated_at', clear: m => { m.profiles = {}; },
      put: (m, r) => { m.profiles[r.user_id] = { displayName: r.display_name || '', settings: r.settings || {}, snoozeUntil: time(r.snooze_until) }; } },
    /* optional: the team's venues (a database before the 2026-12-04 schema has none; a deleted one goes: idCol) */
    { name: 'venues', table: 'venues', ts: 'updated_at', optional: true, clear: m => { m.venues = {}; },
      put: (m, r) => { (m.venues = m.venues || {})[r.id] = toVenue(r); },
      idCol: 'id', keep: (m, ids) => { for (const k of Object.keys(m.venues || {})) if (!ids.has(k)) delete m.venues[k]; } },
    { name: 'events', table: 'events', ts: 'updated_at', clear: m => { m.events = {}; },
      put: (m, r) => { m.events[r.key] = toEvent(r); },
      idCol: 'key', keep: (m, ids) => { for (const k of Object.keys(m.events)) if (!ids.has(k)) delete m.events[k]; } },
    { name: 'requests', table: 'requests', ts: 'updated_at', clear: m => { m.requests = []; },
      put: (m, r) => {
        const v = toRequest(r);
        const i = m.requests.findIndex(x => x.id === v.id);
        if (i >= 0) m.requests[i] = v; else m.requests.push(v);
      },
      idCol: 'id', keep: (m, ids) => { m.requests = m.requests.filter(r => ids.has(String(r.id))); } },
    { name: 'state', table: 'request_state', ts: 'updated_at', clear: m => { m.state = {}; },
      put: (m, r) => { m.state[r.request_id] = toState(r); } },
    { name: 'scans', table: 'scans', select: 'event_key,sector_id,summary,scanned_at,scanned_by', ts: 'scanned_at', clear: m => { m.scanMeta = {}; },
      put: (m, r) => { (m.scanMeta[r.event_key] = m.scanMeta[r.event_key] || {})[r.sector_id] = toScanMeta(r); } },
    { name: 'health', table: 'event_health', ts: 'updated_at', clear: m => { m.health = {}; },
      put: (m, r) => { m.health[r.event_key] = r.data || {}; } },
    { name: 'catalog', table: 'catalog', ts: 'updated_at', clear: m => { m.catalog = {}; },
      put: (m, r) => {
        (m.catalog[r.site] = m.catalog[r.site] || {})[r.site_id] =
          Object.assign({}, r.data || {}, { siteId: r.site_id, firstSeen: time(r.first_seen), gone: !!r.gone });
      } },
    { name: 'leases', table: 'leases', ts: 'updated_at', clear: m => { m.leases = {}; },
      put: (m, r) => { m.leases[r.name] = toLease(r); } },
    { name: 'listings', table: 'listings', ts: 'updated_at', clear: m => { m.listings = {}; },
      put: (m, r) => { m.listings[r.listing_id] = toListing(r); },
      idCol: 'listing_id', keep: (m, ids) => { for (const k of Object.keys(m.listings)) if (!ids.has(k)) delete m.listings[k]; } },
    /* optional: a database that has not run the schema with sales yet says nothing about them */
    { name: 'sales', table: 'sales', ts: 'updated_at', optional: true, clear: m => { m.sales = {}; },
      put: (m, r) => { m.sales[r.sale_id] = toSale(r); } },
    { name: 'teamPrices', table: 'team_prices', ts: 'seen_at', clear: m => { m.teamPrices = {}; },
      put: (m, r) => { m.teamPrices[r.listing_id] = toTeamPrice(r); } },
    { name: 'fx', table: 'fx_rates', ts: 'updated_at', clear: m => { m.fx = {}; m.fxAt = {}; },
      put: (m, r) => {
        const day = String(r.day).slice(0, 10);
        m.fx[day] = r.lek_per || {};
        (m.fxAt = m.fxAt || {})[day] = { source: r.source || '', ratesAt: time(r.rates_at), fetchedAt: time(r.updated_at) };
      } },
    /* optional, like sales: a database without the buy tracker syncs everything else */
    { name: 'accounts', table: 'buy_accounts', ts: 'updated_at', optional: true, clear: m => { m.accounts = {}; },
      put: (m, r) => { m.accounts[r.id] = toAccount(r); } },
    /* a lot handed to a teammate (transfer, 2026-12-05) stops being yours: it goes (idCol) */
    { name: 'purchases', table: 'purchases', ts: 'updated_at', optional: true, clear: m => { m.purchases = {}; },
      put: (m, r) => { m.purchases[r.id] = toPurchase(r); },
      idCol: 'id', keep: (m, ids) => { for (const k of Object.keys(m.purchases || {})) if (!ids.has(k)) delete m.purchases[k]; } },
    { name: 'prices', table: 'sector_prices', ts: 'updated_at', optional: true, clear: m => { m.sectorPrices = {}; },
      put: (m, r) => { (m.sectorPrices[r.event_key] = m.sectorPrices[r.event_key] || {})[r.sector_id] = toSectorPrice(r); } },
    /* optional too: a database without the last-sales table syncs everything else */
    { name: 'lastSales', table: 'vg_last_sales', ts: 'updated_at', optional: true, clear: m => { m.lastSales = {}; },
      put: (m, r) => { (m.lastSales = m.lastSales || {})[String(r.id)] = toLastSale(r); } },
    /* optional: payouts that reached the bank (recorded in the app), so a
     * sale's money is what really came; a deleted one goes (idCol) */
    { name: 'deposits', table: 'deposits', ts: 'updated_at', optional: true, clear: m => { m.deposits = {}; },
      put: (m, r) => { (m.deposits = m.deposits || {})[r.id] = toDeposit(r); },
      idCol: 'id', keep: (m, ids) => { for (const k of Object.keys(m.deposits || {})) if (!ids.has(k)) delete m.deposits[k]; } },
    { name: 'depositSales', table: 'deposit_sales', select: 'deposit_id,sale_id', optional: true,
      replace: (m, rows) => { m.depositSales = (rows || []).map(toDepositSale); } },
    /* optional: reservations (a cancelled one is deleted: idCol) */
    { name: 'reservations', table: 'reservations', ts: 'updated_at', optional: true, clear: m => { m.reservations = {}; },
      put: (m, r) => { (m.reservations = m.reservations || {})[String(r.id)] = toReservation(r); },
      idCol: 'id', keep: (m, ids) => { for (const k of Object.keys(m.reservations || {})) if (!ids.has(k)) delete m.reservations[k]; } },
    /* optional: your tickets and the listings they are on, for the alerts
     * about them (a deleted ticket goes: idCol; the links come whole) */
    { name: 'tickets', table: 'tickets', ts: 'updated_at', optional: true, clear: m => { m.tickets = {}; },
      put: (m, r) => { (m.tickets = m.tickets || {})[String(r.id)] = toTicket(r); },
      idCol: 'id', keep: (m, ids) => { for (const k of Object.keys(m.tickets || {})) if (!ids.has(k)) delete m.tickets[k]; } },
    { name: 'ticketLinks', table: 'listing_tickets', select: 'listing_id,ticket_id', optional: true,
      replace: (m, rows) => { m.ticketLinks = (rows || []).map(toTicketLink); } },
    /* optional: shared tickets (teammates who bought together). The shares
     * you are in, and the others' part of them through the read-only shared_*
     * views, each in a map of its own: never mixed into your own rows, which
     * every screen here takes as yours. Always fetched whole (replace): a
     * row leaves a view when it stops being shared, which no "newer than"
     * would tell. */
    { name: 'shares', table: 'shares', optional: true,
      replace: (m, rows) => { m.shares = {}; for (const r of rows || []) m.shares[String(r.id)] = toShare(r); } },
    { name: 'sharedLots', table: 'shared_lots', optional: true,
      replace: (m, rows) => { m.sharedLots = {}; for (const r of rows || []) m.sharedLots[String(r.id)] = toPurchase(r); } },
    { name: 'sharedTickets', table: 'shared_tickets', optional: true,
      replace: (m, rows) => { m.sharedTickets = {}; for (const r of rows || []) m.sharedTickets[String(r.id)] = toTicket(r); } },
    { name: 'sharedLinks', table: 'shared_links', select: 'listing_id,ticket_id', optional: true,
      replace: (m, rows) => { m.sharedLinks = (rows || []).map(toTicketLink); } },
    { name: 'sharedListings', table: 'shared_listings', optional: true,
      replace: (m, rows) => { m.sharedListings = {}; for (const r of rows || []) m.sharedListings[String(r.listing_id)] = toListing(r); } },
    { name: 'sharedSales', table: 'shared_sales', optional: true,
      replace: (m, rows) => { m.sharedSales = {}; for (const r of rows || []) m.sharedSales[String(r.sale_id)] = toSale(r); } },
    { name: 'sharedReservations', table: 'shared_reservations', optional: true,
      replace: (m, rows) => { m.sharedReservations = {}; for (const r of rows || []) m.sharedReservations[String(r.id)] = toReservation(r); } },
    /* optional: selling for someone (2026-12-05). The money passed on (yours,
     * and to you) and what each covers, so a sale for someone reads "To pass
     * on" until it is handed over; and what a teammate holds or sells for you
     * (the read-only held_* views), each in a map of its own like shared*,
     * never mixed into your own rows. Small: fetched whole. */
    { name: 'handovers', table: 'handovers', optional: true,
      replace: (m, rows) => { m.handovers = {}; for (const r of rows || []) m.handovers[String(r.id)] = toHandover(r); } },
    { name: 'handoverItems', table: 'handover_items', optional: true,
      replace: (m, rows) => { m.handoverItems = (rows || []).map(toHandoverItem); } },
    { name: 'heldLots', table: 'held_lots', optional: true,
      replace: (m, rows) => { m.heldLots = {}; for (const r of rows || []) m.heldLots[String(r.id)] = toPurchase(r); } },
    { name: 'heldTickets', table: 'held_tickets', optional: true,
      replace: (m, rows) => { m.heldTickets = {}; for (const r of rows || []) m.heldTickets[String(r.id)] = toTicket(r); } },
    { name: 'heldLinks', table: 'held_links', select: 'listing_id,ticket_id', optional: true,
      replace: (m, rows) => { m.heldLinks = (rows || []).map(toTicketLink); } },
    { name: 'heldListings', table: 'held_listings', optional: true,
      replace: (m, rows) => { m.heldListings = {}; for (const r of rows || []) m.heldListings[String(r.listing_id)] = toListing(r); } },
    { name: 'heldSales', table: 'held_sales', optional: true,
      replace: (m, rows) => { m.heldSales = {}; for (const r of rows || []) m.heldSales[String(r.sale_id)] = toSale(r); } },
    /* optional: each one's Features per event (2026-12-05, core/features.js),
     * read by the team. Small: fetched whole, so a row that went with its
     * event or a Merge goes here too */
    { name: 'eventFeatures', table: 'event_features', optional: true,
      replace: (m, rows) => { m.features = {}; for (const r of rows || []) putFeature(m, r); } },
    /* optional: price watch (docs/plans/price-watch.md), your own alone (the
     * database lets nobody else read them): each listing's latest comparison,
     * and your newest 40 price updates. Small: fetched whole */
    { name: 'priceComparisons', table: 'price_comparisons', select: '*&superseded_at=is.null', optional: true,
      replace: (m, rows) => { m.priceCmp = {}; for (const r of rows || []) m.priceCmp[String(r.listing_id)] = r; } },
    { name: 'priceUpdates', table: 'price_updates', select: '*&order=id.desc&limit=40', optional: true,
      replace: (m, rows) => { m.priceJobs = {}; for (const r of rows || []) m.priceJobs[String(r.id)] = r; } },
    /* optional: Get last sale now from the app (2026-12-22): the team's asks
     * of the last day, for this PC to run (LastSaleScan.asks). Small: fetched
     * whole, as the database has them (snake_case) */
    { name: 'lastSaleAsks', table: 'last_sale_asks', select: '*&order=id.desc&limit=50', optional: true,
      replace: (m, rows) => { m.lastSaleAsks = {}; for (const r of rows || []) m.lastSaleAsks[String(r.id)] = r; } },
    /* optional: Sync listings from the app (2026-12-22, core/listingsync.js):
     * your own newest 20 jobs, for your Listings sync PC to run
     * (bg/listingsync.js). Small: fetched whole, as the database has them */
    { name: 'listingSyncs', table: 'listing_syncs', select: '*&order=id.desc&limit=20', optional: true,
      replace: (m, rows) => { m.listSyncs = {}; for (const r of rows || []) m.listSyncs[String(r.id)] = r; } },
    /* optional: your minimum profit per request and per listing (docs/plans/
     * min-profit.md, T1), your own alone. Small: fetched whole, so a cleared
     * one goes */
    { name: 'minProfits', table: 'min_profits', select: 'kind,ref,lek', optional: true,
      replace: (m, rows) => { m.minProfits = { request: {}, listing: {} }; for (const r of rows || []) putMin(m, r); } },
    /* optional: the team's section names (2026-12-05, docs/plans/stubhub.md
     * phase 1, core/names.js); a deleted one goes (idCol) */
    { name: 'sectionNames', table: 'section_names', ts: 'updated_at', optional: true, clear: m => { m.sectionNames = {}; },
      put: (m, r) => { putName(m, r); },
      idCol: 'id', keep: (m, ids) => { for (const k of Object.keys(m.sectionNames || {})) if (!ids.has(k)) delete m.sectionNames[k]; } },
    /* optional: What's new (docs/plans/whats-new-and-notes.md §4): every released
     * version of the extension and the app; entries never change or go */
    { name: 'changelog', table: 'changelog', ts: 'added_at', optional: true, clear: m => { m.changelog = {}; },
      put: (m, r) => { (m.changelog = m.changelog || {})[`${r.product} ${r.version}`] = { product: r.product, version: r.version, released: r.released, items: r.items || [] }; } },
    /* optional: the app's notes (§6), as far as the database lets this member see
     * them (never another member's personal ones); here for "Fixed from Notes" */
    { name: 'notes', table: 'notes', ts: 'updated_at', optional: true, clear: m => { m.notes = {}; },
      put: (m, r) => { (m.notes = m.notes || {})[r.id] = { id: r.id, userId: r.user_id, kind: r.kind, text: r.body, status: r.status, fixedIn: r.fixed_in || null }; },
      idCol: 'id', keep: (m, ids) => { for (const k of Object.keys(m.notes || {})) if (!ids.has(k)) delete m.notes[k]; } }
  ];
  const specOf = name => SPECS.find(s => s.name === name);

  /* drop what belongs to events or requests that no longer exist */
  function prune(m) {
    m.requests = m.requests.filter(r => m.events[r.eventKey]);
    const ids = new Set(m.requests.map(r => r.id));
    for (const id of Object.keys(m.state)) if (!ids.has(id)) delete m.state[id];
    for (const key of Object.keys(m.scanMeta)) if (!m.events[key]) delete m.scanMeta[key];
    for (const key of Object.keys(m.health)) if (!m.events[key]) delete m.health[key];
    for (const [id, p] of Object.entries(m.purchases || {})) if ((p.eventKey && !m.events[p.eventKey]) || !(m.accounts || {})[p.accountId]) delete m.purchases[id];
    for (const key of Object.keys(m.sectorPrices || {})) if (!m.events[key]) delete m.sectorPrices[key];
    for (const [k, f] of Object.entries(m.features || {})) if (!m.events[f.eventKey]) delete m.features[k];
    for (const [id, n] of Object.entries(m.sectionNames || {})) if ((n.eventKey && !m.events[n.eventKey]) || (n.venueId && !(m.venues || {})[n.venueId])) delete m.sectionNames[id];
    if (m.depositSales) m.depositSales = m.depositSales.filter(k => (m.deposits || {})[k.depositId]);
    for (const [id, r] of Object.entries(m.reservations || {})) if (!m.listings[r.listingId]) delete m.reservations[id];
    for (const [id, t] of Object.entries(m.tickets || {})) if (!(m.purchases || {})[t.purchaseId]) delete m.tickets[id];
    /* a teammate's shared ticket goes with its lot (theirs, or yours) */
    for (const [id, t] of Object.entries(m.sharedTickets || {})) if (!(m.sharedLots || {})[t.purchaseId] && !(m.purchases || {})[t.purchaseId]) delete m.sharedTickets[id];
    /* a link goes with its ticket: yours, or a teammate's shared with you (your
     * listing may hold theirs) */
    const known = id => (m.tickets || {})[id] || (m.sharedTickets || {})[id];
    if (m.ticketLinks) m.ticketLinks = m.ticketLinks.filter(k => known(k.ticketId));
    if (m.sharedLinks) m.sharedLinks = m.sharedLinks.filter(k => known(k.ticketId));
  }

  async function applyRows(name, rows) {
    if (!rows || !rows.length) return;
    const spec = specOf(name);
    await mutateMirror(m => { for (const r of rows) spec.put(m, r); });
  }

  /* ---------------- pull -------------------------------------------- */

  const splitFp = fp => {
    const s = String(fp || '');
    const i = s.lastIndexOf('|');
    return { max: i > 0 ? s.slice(0, i) : '', count: Number(s.slice(i + 1)) || 0 };
  };

  let pulls = 0;

  async function pull(opts) {
    opts = opts || {};
    const status = await Supa.rpc('sync_status');
    if (!status || status.member !== true) {
      const e = new Error('This account is not on the Seat Tracker team. Add its email to the members list at the bottom of supabase/schema.sql and run it again.');
      e.notMember = true;
      throw e;
    }

    const { mirror } = await readLocal(['mirror']);
    const old = (mirror && mirror.fingerprints) || {};
    const full = !!opts.full || !mirror || (++pulls % 20 === 0);

    const jobs = [];
    for (const spec of SPECS) {
      const now = status[spec.name];
      if (spec.optional && now === undefined) continue;
      if (!full && old[spec.name] === now) continue;
      const a = splitFp(old[spec.name]);
      const b = splitFp(now);
      const incremental = !full && spec.ts && a.max && old[spec.name] !== undefined && b.count >= a.count;
      const filter = incremental ? `&${spec.ts}=gt.${enc(a.max)}` : '';
      /* The fingerprint is "newest | count", so a row deleted while another
       * was added between two pulls changes neither in a way that says so: an
       * incremental pull would keep the deleted one for ever (until the next
       * full pull), and a request kept like that fails every alert check it
       * meets. Where rows get deleted, the ids that still exist come along. */
      const rows = Supa.rest('GET', `${spec.table}?select=${spec.select || '*'}${filter}`);
      const ids = incremental && spec.idCol
        ? Supa.rest('GET', `${spec.table}?select=${spec.idCol}`).then(list => new Set((list || []).map(x => String(x[spec.idCol]))))
        : Promise.resolve(null);
      jobs.push(Promise.all([rows, ids])
        .then(([rows, keep]) => ({ spec, rows: rows || [], incremental, keep })));
    }
    if (full || old.profiles !== status.profiles) {
      jobs.push(Supa.rest('GET', 'members?select=user_id,email').then(rows => ({ members: rows || [] })));
    }
    if (full || old.catalog !== status.catalog) {
      jobs.push(Supa.rest('GET', 'catalog_sites?select=*').then(rows => ({ catalogSites: rows || [] })));
    }

    const results = await Promise.all(jobs);
    await withLocal(s => {
      const m = Object.assign(emptyMirror(), s.mirror || {});
      for (const r of results) {
        if (r.members) { m.members = r.members.map(x => ({ userId: x.user_id, email: x.email })); continue; }
        if (r.catalogSites) { m.catalogSites = {}; for (const x of r.catalogSites) m.catalogSites[x.site] = time(x.checked_at); continue; }
        if (r.spec.replace) { r.spec.replace(m, r.rows); continue; }
        if (!r.incremental) r.spec.clear(m);
        else if (r.keep) r.spec.keep(m, r.keep);
        for (const row of r.rows) r.spec.put(m, row);
      }
      prune(m);
      const fingerprints = {};
      for (const spec of SPECS) fingerprints[spec.name] = status[spec.name];
      m.fingerprints = fingerprints;
      m.serverOffset = Date.parse(status.now) - Date.now();
      return patch({ mirror: m });
    }, ['mirror']);

    return { changed: results.length > 0, alerts: Number(status.alerts) || 0 };
  }

  /* ---------------- events ------------------------------------------ */

  async function insertEvent(row) {
    let r = first(await Supa.rest('POST', 'events', { body: [row], prefer: 'resolution=ignore-duplicates,return=representation' }));
    if (!r) r = first(await Supa.rest('GET', `events?select=*&${eq('key', row.key)}`));
    await applyRows('events', [r]);
    return toEvent(r);
  }

  /* a hand-made event: its key is new, so a clash is a real error (slot_taken, link_taken) */
  async function createEvent(row) {
    const r = first(await Supa.rest('POST', 'events', { body: [row], prefer: 'return=representation' }).catch(said));
    if (!r) throw new Error('The event was not saved: try again.');
    await applyRows('events', [r]);
    return toEvent(r);
  }

  async function patchEvent(key, changes) {
    const r = first(await Supa.rest('PATCH', `events?${eq('key', key)}`, { body: changes, prefer: 'return=representation' }).catch(said));
    if (!r) throw new Error('That event no longer exists.');
    await applyRows('events', [r]);
    return toEvent(r);
  }

  /* schema.sql link_event_items (plan 2.7): what carries an event's viagogo
   * events but is elsewhere -> { mine, team, market, from, total, applied }.
   * ids: the viagogo numbers of a dry run (the form's links); apply: move it
   * all onto the event (its saved links decide then). purchases: the
   * caller's own lots to move too. A database before phase 2 has no such
   * function: null (nothing is asked, nothing moves). */
  async function linkEventItems(key, apply, purchases, ids, shIds) {
    const args = { p_key: key, p_apply: !!apply, p_purchases: purchases || [] };
    if (ids) args.p_ids = ids;
    /* StubHub's numbers (docs/plans/stubhub.md phase 2), only when there are some */
    if (shIds && shIds.length) { args.p_ids = ids || []; args.p_sh_ids = shIds; }
    try {
      return await Supa.rpc('link_event_items', args);
    } catch (e) {
      if (/link_event_items|PGRST202|Could not find the function/i.test((e && e.message) || '')) return null;
      return said(e);
    }
  }

  /* schema.sql merge_into_site_event (plan 6.2): a hand-made event merged
   * into a ticket-site event, everything on it with it. dry: what it would
   * do -> { dry: true, num, own, counts: { lots, listings, sales } }; else
   * { merged: true, key, num, moved } | { merged: false, reason }. A
   * database without the function says so in words. */
  async function mergeIntoSiteEvent(from, into, dry) {
    try {
      return await Supa.rpc('merge_into_site_event', { p_from: from, p_into: into, p_dry: !!dry });
    } catch (e) {
      if (/merge_into_site_event|PGRST202|Could not find the function/i.test((e && e.message) || '')) {
        throw new Error('The database cannot merge events yet: run the new supabase/schema.sql in Supabase first.');
      }
      return said(e);
    }
  }

  /* schema.sql delete_event: { deleted: true }, or { deleted: false,
   * reason: 'in_use', counts: { requests, lots, listings, sales }, by } while
   * anyone on the team still has something on it, or reason 'gone' */
  async function deleteEvent(key) {
    const answer = (await Supa.rpc('delete_event', { p_key: key }).catch(said)) || { deleted: true };
    if (answer.deleted === false && answer.reason === 'in_use') return answer;
    await mutateMirror(m => { delete m.events[key]; prune(m); });
    await withLocal(s => {
      const scanCache = Object.assign({}, s.scanCache);
      delete scanCache[key];
      return patch({ scanCache });
    }, ['scanCache']);
    return answer;
  }

  /* ---------------- venues ------------------------------------------ */

  async function insertVenue(row) {
    const r = first(await Supa.rest('POST', 'venues', { body: [row], prefer: 'return=representation' }).catch(said));
    if (!r) throw new Error('The venue was not saved: try again.');
    await applyRows('venues', [r]);
    return toVenue(r);
  }

  async function patchVenue(id, changes) {
    const r = first(await Supa.rest('PATCH', `venues?${eq('id', id)}`, { body: changes, prefer: 'return=representation' }).catch(said));
    if (!r) throw new Error('That venue no longer exists.');
    await applyRows('venues', [r]);
    return toVenue(r);
  }

  /* schema.sql rename_venue_sections (docs/plans/sector-short-names.md T8):
   * shorten a venue's section codes, everything that holds them with them.
   * dry: the preview -> { dry, stale, sig, pairs: [{ from, to, merge }],
   * counts }; else done, only with the preview's sig (a venue changed since:
   * stale, and a new preview). A database without the function says so. */
  async function renameVenueSections(venueId, dry, sig) {
    try {
      return await Supa.rpc('rename_venue_sections', { p_venue_id: String(venueId), p_dry: !!dry, p_sig: sig || null });
    } catch (e) {
      if (/rename_venue_sections|PGRST202|Could not find the function/i.test((e && e.message) || '')) {
        throw new Error('The database cannot shorten names yet: run the new supabase/schema.sql in Supabase first.');
      }
      return said(e);
    }
  }

  /* the database refuses while an event is at it (events_venue_id_fkey) */
  async function deleteVenue(id) {
    await Supa.rest('DELETE', `venues?${eq('id', id)}`, { prefer: 'return=minimal' }).catch(said);
    await mutateMirror(m => { if (m.venues) delete m.venues[id]; });
  }

  /* ---------------- requests and their state ------------------------ */

  async function insertRequest(row) {
    const r = first(await Supa.rest('POST', 'requests', { body: [row], prefer: 'return=representation' }));
    await applyRows('requests', [r]);
    return toRequest(r);
  }

  async function insertRequests(rows) {
    if (!rows.length) return [];
    const out = await Supa.rest('POST', 'requests', { body: rows, prefer: 'resolution=ignore-duplicates,return=representation' });
    await applyRows('requests', out);
    return (out || []).map(toRequest);
  }

  async function patchRequest(id, changes) {
    const r = first(await Supa.rest('PATCH', `requests?${eq('id', id)}`, { body: changes, prefer: 'return=representation' }));
    if (!r) throw new Error('That request no longer exists.');
    await applyRows('requests', [r]);
    return toRequest(r);
  }

  /* ---------------- the price list ---------------------------------- */

  /* one sector's price on its event's list, shared with the team (the app's
   * Price list shows the same rows) */
  async function saveSectorPrice(row) {
    const out = await Supa.rest('POST', 'sector_prices', { body: [row], prefer: 'resolution=merge-duplicates,return=representation' });
    await applyRows('prices', out);
    return first(out);
  }

  async function deleteSectorPrice(eventKey, sectorId) {
    await Supa.rest('DELETE', `sector_prices?${eq('event_key', eventKey)}&${eq('sector_id', String(sectorId))}`, { prefer: 'return=minimal' });
    await mutateMirror(m => { delete ((m.sectorPrices || {})[eventKey] || {})[String(sectorId)]; });
  }

  /* ---------------- buy tracker ------------------------------------- */

  /* a new buying account of yours (the database shows it to nobody else) */
  async function insertAccount(row) {
    const r = first(await Supa.rest('POST', 'buy_accounts', { body: [row], prefer: 'return=representation' }));
    if (!r) throw new Error('The account was not saved.');
    await applyRows('accounts', [r]);
    return toAccount(r);
  }

  async function insertPurchases(rows) {
    if (!rows.length) return [];
    /* a database that has not run the schema with Spent (or the fees) yet:
     * saved without them; fees it cannot keep, it says so */
    const out = await Supa.rest('POST', 'purchases', { body: rows, prefer: 'return=representation' }).catch(e => {
      const msg = String(e && e.message);
      if (/\bfees\b/i.test(msg)) {
        if (rows.some(r => Number(r.fees) > 0)) throw new Error('Run supabase/schema.sql again in Supabase: this database cannot keep a lot\'s fees yet.');
        return Supa.rest('POST', 'purchases', { body: rows.map(({ fees, ...r }) => r), prefer: 'return=representation' });
      }
      if (!/spent_(all|auto)/i.test(msg)) throw e;
      return Supa.rest('POST', 'purchases', { body: rows.map(({ spent_all, spent_auto, fees, ...r }) => r), prefer: 'return=representation' });
    });
    await applyRows('purchases', out);
    return (out || []).map(toPurchase);
  }

  /* ---------------- reservations ------------------------------------ */

  /* a buyer viagogo is checking, on a listing of yours */
  async function insertReservation(row) {
    const r = first(await Supa.rest('POST', 'reservations', { body: [row], prefer: 'return=representation' }));
    if (!r) throw new Error('The reservation was not saved.');
    await applyRows('reservations', [r]);
    return toReservation(r);
  }

  /* viagogo said yes: the database joins it to its sale when that is read
   * already (and is the only one it can be). -> that sale's id, or null */
  async function confirmReservation(id) {
    const sale = await Supa.rpc('confirm_reservation', { p_id: String(id) });
    if (sale) await mutateMirror(m => { delete (m.reservations || {})[String(id)]; });
    else {
      const r = first(await Supa.rest('GET', `reservations?${eq('id', String(id))}&select=*`));
      if (r) await applyRows('reservations', [r]);
    }
    return sale || null;
  }

  /* cancelled: gone, no trace (its tickets hold nothing any more) */
  async function deleteReservation(id) {
    await Supa.rest('DELETE', `reservations?${eq('id', String(id))}`, { prefer: 'return=minimal' });
    await mutateMirror(m => { delete (m.reservations || {})[String(id)]; });
  }

  /* the tickets of new lots (the checkout drawer's), no file yet. This PC
   * keeps no tickets in its mirror: the app shows them. -> how many */
  async function insertTickets(rows) {
    if (!rows.length) return 0;
    await Supa.rest('POST', 'tickets', { body: rows, prefer: 'return=minimal' });
    return rows.length;
  }

  /* ---------------- viagogo listings and rates ----------------------- */

  /* this person's listings as read on viagogo (owner-only rows) */
  async function saveListings(rows) {
    if (!rows.length) return 0;
    const post = body => Supa.rest('POST', 'listings', { body, prefer: 'resolution=merge-duplicates,return=representation' });
    let out;
    try { out = await post(rows); }
    catch (e) {
      /* a database not updated yet (schema.sql) has no "uploaded": save the rest */
      if (/sh_event_id/i.test(String(e && e.message))) throw new Error('Run supabase/schema.sql again in Supabase: this database cannot save StubHub listings yet.');
      if (!/uploaded/i.test(String(e && e.message))) throw e;
      out = await post(rows.map(r => { const x = Object.assign({}, r); delete x.uploaded; return x; }));
    }
    await mutateMirror(m => {
      for (const r of out || []) { m.listings[r.listing_id] = toListing(r); teamPrice(m, r); }
    });
    return (out || []).length;
  }

  /* sales as read on My Sales; a sale already saved is updated in place.
   * seats and sold_at came later: a database that has not run schema.sql
   * since still takes the rest (each column the error names is left out) */
  const LATE_SALE_COLS = ['seats', 'sold_at'];
  async function saveSales(rows) {
    if (!rows.length) return 0;
    const post = body => Supa.rest('POST', 'sales', { body, prefer: 'resolution=merge-duplicates,return=representation' });
    let out, body = rows;
    for (;;) {
      try { out = await post(body); break; } catch (e) {
        if (/sh_event_id/i.test(String(e && e.message))) throw new Error('Run supabase/schema.sql again in Supabase: this database cannot save StubHub sales yet.');
        const col = LATE_SALE_COLS.find(c => body.some(r => c in r) && new RegExp(`\\b${c}\\b`, 'i').test(String(e && e.message)));
        if (!col) throw e;
        body = body.map(r => { const rest = Object.assign({}, r); delete rest[col]; return rest; });
      }
    }
    await mutateMirror(m => { for (const r of out || []) m.sales[r.sale_id] = toSale(r); });
    return (out || []).length;
  }

  /* ---------------- the team's stored viagogo event scans -----------
   * docs/plans/team-scans.md. Written only through save_vg_scan, deleted
   * only through delete_vg_scan (the newest) and compact_vg_day (a day more
   * than 168 hours old becomes its daily record). Not mirrored: they are
   * large and only the drawer and the app read them. Listed without their
   * rows or summary (rows: null): the rows of the scans picked to compare
   * come with vgScanRows. */
  /* StubHub's scans are in the same tables, market 'stubhub' (docs/plans/stubhub.md phase 2) */
  /* with each scan's small summary: the listing score's demand and margin (docs/plans/listing-score.md) */
  /* and since 7.17.0 what each covered and whether it restarted the event's
   * scheduled-scan timer (docs/plans/listing-scans.md T7, D23); its rows'
   * labels come with the rows (vgScanRows: select=*) */
  const VG_SCAN_LIST = 'id,user_id,market,vg_event_id,event_key,name,start_text,scanned_at,signed_in,complete,shown,total,listings,currency,saved_by,created_at,summary,scope,resets';
  const mk = market => (market === 'stubhub' ? 'stubhub' : 'viagogo');
  /* -> { answer: save_vg_scan's answer, list: the event's stored scans now } */
  async function saveVgScan(row, replaceId, auto) {
    const answer = await Supa.rpc('save_vg_scan', { p_scan: row, p_replace: replaceId ? Number(replaceId) : null, p_auto: !!auto });
    return { answer, list: await listVgScans(row.vg_event_id, row.market) };
  }
  async function listVgScans(vgEventId, market) {
    const rows = await Supa.rest('GET', `vg_scans?select=${VG_SCAN_LIST}&${eq('market', mk(market))}&${eq('vg_event_id', String(vgEventId))}&order=scanned_at.desc`);
    return (rows || []).map(SK.market.scanFromRow);
  }
  /* some saved scans with every listing, by their database ids */
  async function vgScanRows(dbIds) {
    const ids = [...new Set((dbIds || []).map(String).filter(x => /^\d+$/.test(x)))].slice(0, 50);
    if (!ids.length) return [];
    const rows = await Supa.rest('GET', `vg_scans?select=*&${inList('id', ids)}`);
    return (rows || []).map(SK.market.scanFromRow);
  }
  /* any stored scan can go (docs/plans/listing-scans.md D36): next is the
   * scan whose changes were measured against it, as this PC saw it (null:
   * none), nextDelta its changes against the scan before (SK.market.redelta)
   * -> { answer: { deleted, next } | { deleted: false, reason: 'gone' | 'not_newest' | 'changed', next }, list } */
  async function deleteVgScan(dbId, vgEventId, market, next, nextDelta) {
    const answer = await Supa.rpc('delete_vg_scan', {
      p_id: Number(dbId), p_next: next ? Number(next) : null, p_next_delta: nextDelta || null
    });
    return { answer, list: vgEventId ? await listVgScans(vgEventId, market) : null };
  }
  /* which of these pages of one platform someone scanned by hand, so the
   * schedule may open them (vg_scan_enrolled, D35) -> Set of ids */
  async function enrolledPages(ids, market) {
    const list = [...new Set((ids || []).map(String).filter(x => /^\d{5,}$/.test(x)))];
    const out = new Set();
    for (let i = 0; i < list.length; i += 150) {
      const rows = await Supa.rest('GET', `vg_scan_enrolled?select=vg_event_id&${eq('market', mk(market))}&${inList('vg_event_id', list.slice(i, i + 150))}`);
      for (const r of rows || []) out.add(String(r.vg_event_id));
    }
    return out;
  }
  /* the newest scan of each of these events of one platform that restarted
   * its scheduled-scan timer (D23) -> { <id>: { at, by } }; one never
   * scanned is missing. 500 ids a call. */
  async function vgScanResets(ids, market) {
    const list = [...new Set((ids || []).map(String).filter(x => /^\d{5,}$/.test(x)))];
    const out = {};
    for (let i = 0; i < list.length; i += 500) {
      const rows = await Supa.rpc('vg_scan_resets', { p_ids: list.slice(i, i + 500), p_market: mk(market) });
      for (const r of rows || []) out[String(r.vg_event_id)] = { at: Date.parse(r.scanned_at) || 0, by: r.saved_by || '' };
    }
    return out;
  }

  /* ---------------- the platforms' layouts (docs/plans/listing-scans.md D30) ---
   * Written only through put_layout; any member reads them. bg/layouts.js
   * keeps the ones this PC needs. */
  /* -> put_layout's answer { layout, event, venue, venue_id, sig } */
  async function putLayout(market, eventId, layout, venueId) {
    return Supa.rpc('put_layout', { p_market: mk(market), p_event_id: String(eventId), p_layout: layout, p_venue_id: venueId || null });
  }
  /* one layout -> SK.layouts.fromRow, or null */
  async function fetchLayout(market, layoutId) {
    const r = first(await Supa.rest('GET', `platform_layouts?select=*&${eq('market', mk(market))}&${eq('layout_id', String(layoutId))}`));
    return r ? SK.layouts.fromRow(r) : null;
  }
  /* which layout a platform's event is drawn with -> { layoutId, at } | null */
  async function eventLayout(market, eventId) {
    const r = first(await Supa.rest('GET', `platform_event_layouts?select=layout_id,updated_at&${eq('market', mk(market))}&${eq('event_id', String(eventId))}`));
    return r ? { layoutId: String(r.layout_id), at: Date.parse(r.updated_at) || 0 } : null;
  }
  /* a venue's layouts, both platforms, the newest first (the venue form's Fill, D31) */
  async function venueLayouts(venueId) {
    if (!venueId) return [];
    const rows = await Supa.rest('GET', `platform_layouts?select=*&${eq('venue_id', String(venueId))}&order=updated_at.desc&limit=20`);
    return (rows || []).map(SK.layouts.fromRow);
  }

  /* every team scan stored before the cutoff, by event and time, with its summary */
  async function dueVgScans(cutoffIso, limit) {
    const rows = await Supa.rest('GET', `vg_scans?select=${VG_SCAN_LIST}&scanned_at=lt.${enc(cutoffIso)}&order=market.asc,vg_event_id.asc,scanned_at.asc&limit=${Number(limit) || 1000}`);
    return (rows || []).map(SK.market.scanFromRow);
  }
  /* the newest stored scan of each of these viagogo events (Features: Scan
   * reminder) -> { <vg id>: { at, by, userId } }; one never stored is missing */
  /* the newest stored scan of each of these events of one platform:
   * { <latestKey>: { at, by, userId } } (StubHub's keyed "sh-<number>") */
  async function latestVgScans(ids, market) {
    const mk = market === 'stubhub' ? 'stubhub' : 'viagogo';
    const list = [...new Set((ids || []).map(String).filter(x => /^\d{5,}$/.test(x)))].slice(0, 200);
    if (!list.length) return {};
    const rows = await Supa.rpc('vg_scan_latest', mk === 'stubhub' ? { p_ids: list, p_market: mk } : { p_ids: list });
    const out = {};
    for (const r of rows || []) out[SK.features.latestKey(mk, r.vg_event_id)] = { at: Date.parse(r.scanned_at) || 0, by: r.saved_by || '', userId: r.user_id || null };
    return out;
  }

  /* both platforms' newest stored scans of these events (Features: Scan
   * reminder, the summary's and "events"' market line; docs/plans/stubhub.md
   * phase 5): one map, keyed by SK.features.latestKey */
  async function latestMarketScans(events) {
    const ids = { viagogo: new Set(), stubhub: new Set() };
    for (const ev of events || []) for (const x of SK.features.marketIds(ev)) ids[x.market].add(x.id);
    const [vg, sh] = await Promise.all([latestVgScans([...ids.viagogo], 'viagogo'), latestVgScans([...ids.stubhub], 'stubhub')]);
    return Object.assign({}, vg, sh);
  }

  /* ---------------- features per event -------------------------------- */

  /* your own row: every box as true / false, and both numbers (the database
   * keeps only its eight keys and refuses a number out of range: bad_number) */
  async function saveFeatures(userId, eventKey, features, numbers) {
    const row = SK.features.toRow(userId, eventKey, features, numbers);
    const r = first(await Supa.rest('POST', 'event_features', { body: [row], prefer: 'resolution=merge-duplicates,return=representation' }));
    if (r) await mutateMirror(m => { putFeature(m, r); });
    return r ? SK.features.normalize(r) : null;
  }

  /* ---------------- minimum profit (docs/plans/min-profit.md) ------- *
   * Your own rows alone (the database refuses anyone else's: min_not_yours).
   * A number saves it; null clears it (back to x1.3). In the mirror at once. */
  async function setMinProfit(kind, ref, lek) {
    const k = kind === 'listing' ? 'listing' : 'request';
    if (lek === null || lek === undefined) {
      await Supa.rest('DELETE', `min_profits?${eq('kind', k)}&${eq('ref', String(ref))}`, { prefer: 'return=minimal' });
      await mutateMirror(m => { const all = m.minProfits || {}; if (all[k]) delete all[k][String(ref)]; });
      return null;
    }
    const row = { kind: k, ref: String(ref), lek: Math.round(Number(lek) * 100) / 100 };
    const r = first(await Supa.rest('POST', 'min_profits?on_conflict=user_id,kind,ref', { body: [row], prefer: 'resolution=merge-duplicates,return=representation' }));
    await mutateMirror(m => { putMin(m, r || row); });
    return r ? Number(r.lek) : row.lek;
  }

  /* ---------------- price watch (docs/plans/price-watch.md) ---------- *
   * Written only through the database's functions (T5, T7). */

  /* one round's comparisons -> { <listing id>: row id }; they are in the
   * mirror at once (the previous one of each listing goes) */
  async function savePriceComparisons(rows, keepMin) {
    const ids = (await Supa.rpc('save_price_comparisons', { p_rows: rows, p_keep_min: Math.round(Number(keepMin) || 150) })) || {};
    const at = new Date().toISOString();
    await mutateMirror(m => {
      m.priceCmp = m.priceCmp || {};
      for (const r of rows) {
        const id = ids[r.listing_id];
        if (id) m.priceCmp[String(r.listing_id)] = Object.assign({}, r, { id, at, superseded_at: null });
      }
    });
    return ids;
  }
  /* a press on Update price -> the job's id; the database's refusal (pw_stale:,
   * pw_max_drop:, pw_busy:…) is thrown as it is */
  async function requestPriceUpdate(comparisonId, via) {
    return Number(await Supa.rpc('request_price_update', { p_comparison: Number(comparisonId), p_via: via }));
  }
  /* the price watch PC moves its job on -> true when it moved */
  async function setPriceUpdate(id, status, reason, readBack) {
    const ok = await Supa.rpc('set_price_update', { p_id: Number(id), p_status: status, p_reason: reason || null, p_read_back: readBack === null || readBack === undefined ? null : Number(readBack) });
    if (ok) {
      await mutateMirror(m => {
        const j = (m.priceJobs || {})[String(id)];
        if (j) Object.assign(j, { status, reason: status === 'failed' ? reason || 'other' : null, read_back: readBack === undefined ? j.read_back : readBack });
      });
    }
    return !!ok;
  }

  /* Get last sale now from the app: this PC takes an ask -> true when it is
   * this PC's to run; then gives viagogo's answer */
  async function claimLastSaleAsk(id, deviceId) {
    const ok = !!(await Supa.rpc('claim_last_sale_ask', { p_id: Number(id), p_device: String(deviceId) }));
    if (ok) await mutateMirror(m => { const a = (m.lastSaleAsks || {})[String(id)]; if (a) Object.assign(a, { status: 'running', device_id: String(deviceId) }); });
    return ok;
  }
  async function finishLastSaleAsk(id, r) {
    const x = r || {};
    const ok = !!(await Supa.rpc('finish_last_sale_ask', {
      p_id: Number(id), p_result: String(x.kind || 'error'), p_why: x.why ? String(x.why).slice(0, 300) : null,
      p_sale: x.sale && typeof x.sale === 'object' ? x.sale : null,
      p_blocked_until: x.blockedUntil ? new Date(x.blockedUntil).toISOString() : null
    }));
    if (ok) await mutateMirror(m => { const a = (m.lastSaleAsks || {})[String(id)]; if (a) Object.assign(a, { status: ['sale', 'same', 'none', 'currency'].includes(x.kind) ? 'done' : 'failed', result: x.kind }); });
    return ok;
  }

  /* Sync listings: a press here -> the job's id (the database's refusal,
   * lsync_busy:, lsync_pc_offline:…, is thrown as it is); a job moves on ->
   * true when it moved */
  async function requestListingSync(via) {
    return Number(await Supa.rpc('request_listing_sync', { p_via: via || 'desktop' }));
  }
  async function setListingSync(id, status, reason, result, deviceId) {
    const ok = !!(await Supa.rpc('set_listing_sync', {
      p_id: Number(id), p_status: status, p_reason: reason || null,
      p_result: result && typeof result === 'object' ? result : null, p_device: deviceId ? String(deviceId) : null
    }));
    if (ok) {
      const at = new Date().toISOString();
      await mutateMirror(m => {
        const j = (m.listSyncs || {})[String(id)];
        if (!j) return;
        Object.assign(j, { status, reason: status === 'failed' ? reason || 'other' : null, updated_at: at });
        if (status === 'running') j.started_at = at;
        if (status === 'done') j.result = result;
        if (status === 'done' || status === 'failed') j.finished_at = at;
      });
    }
    return ok;
  }

  /* ---------------- section names (docs/plans/stubhub.md phase 1) ---- *
   * Written through the database's functions, each of which reads again the
   * listings, sales and last sales the name covers (everyone's). The mirror
   * catches up on the next pull; a mapped row is put in at once. */

  /* what a stored scan saw: [{ label, codes }] -> { added, seen, filled } */
  async function addSectionNames(scope, market, names) {
    if (!names || !names.length) return { added: 0, seen: 0, filled: 0 };
    const out = { added: 0, seen: 0, filled: 0 };
    for (let i = 0; i < names.length; i += 500) {
      const r = await Supa.rpc('add_section_names', { p_venue: scope.venueId || null, p_event: scope.eventKey || null, p_market: market || 'viagogo', p_names: names.slice(i, i + 500) }).catch(said);
      for (const k of Object.keys(out)) out[k] += Number(r && r[k]) || 0;
    }
    return out;
  }

  /* map one name: codes (one, several), [] with how 'auto' (not mapped) or
   * how 'off' (Not a section) -> { row, rematched } */
  async function mapSectionName(scope, market, label, codes, how) {
    const r = await Supa.rpc('map_section_name', {
      p_venue: scope.venueId || null, p_event: scope.eventKey || null, p_market: market || 'viagogo', p_label: String(label || ''),
      p_codes: codes || [], p_how: how || 'picked'
    }).catch(said);
    if (r && r.row) await mutateMirror(m => { putName(m, r.row); });
    return { row: r && r.row ? SK.names.fromRow(r.row) : null, rematched: (r && r.rematched) || null };
  }

  async function dropSectionName(id) {
    const r = await Supa.rpc('drop_section_name', { p_id: Number(id) }).catch(said);
    await mutateMirror(m => { if (m.sectionNames) delete m.sectionNames[String(id)]; });
    return r || { deleted: false };
  }

  /* every stored scan's summary (no rows) and every daily record's, for the
   * one-time build of the lists: [{ vgEventId, eventKey, summary }] */
  async function allScanSummaries() {
    const out = [];
    for (const table of ['vg_scans', 'vg_scan_days']) {
      for (let from = 0; ; from += 1000) {
        const rows = await Supa.rest('GET', `${table}?select=market,vg_event_id,event_key,summary&summary=not.is.null&order=vg_event_id&offset=${from}&limit=1000`);
        for (const r of rows || []) out.push({ market: mk(r.market), vgEventId: String(r.vg_event_id || ''), eventKey: r.event_key || null, summary: r.summary });
        if (!rows || rows.length < 1000) break;
      }
    }
    return out;
  }

  /* one event's UTC day into its daily record -> compact_vg_day's answer */
  async function compactVgDay(vgEventId, day, dbIds, summary, market) {
    const args = { p_event: String(vgEventId), p_day: day, p_ids: (dbIds || []).map(Number), p_summary: summary };
    if (mk(market) === 'stubhub') args.p_market = 'stubhub';
    return Supa.rpc('compact_vg_day', args);
  }

  /* a sale the "just sold" toast showed: a new one, or the same seen again */
  async function insertLastSale(row) {
    const r = first(await Supa.rest('POST', 'vg_last_sales', { body: [row], prefer: 'return=representation' }));
    if (r) await mutateMirror(m => { (m.lastSales = m.lastSales || {})[String(r.id)] = toLastSale(r); });
    return r ? toLastSale(r) : null;
  }

  async function patchLastSale(id, changes) {
    const r = first(await Supa.rest('PATCH', `vg_last_sales?${eq('id', id)}`, { body: changes, prefer: 'return=representation' }));
    if (r) await mutateMirror(m => { (m.lastSales = m.lastSales || {})[String(r.id)] = toLastSale(r); });
    return r ? toLastSale(r) : null;
  }

  /* the same change to a handful of sales, in one request */
  async function patchSales(ids, changes) {
    const list = (ids || []).map(String).filter(Boolean);
    if (!list.length) return 0;
    const out = await Supa.rest('PATCH', `sales?${inList('sale_id', list)}`, { body: changes, prefer: 'return=representation' });
    await mutateMirror(m => { for (const r of out || []) m.sales[r.sale_id] = toSale(r); });
    return (out || []).length;
  }

  /* Writes only the columns given, so a sweep that sends prices never clobbers
   * `track`, and switching `track` never clobbers a price. */
  async function patchListing(id, changes) {
    const r = first(await Supa.rest('PATCH', `listings?${eq('listing_id', id)}`, { body: changes, prefer: 'return=representation' }));
    if (!r) throw new Error('That listing is no longer saved.');
    await mutateMirror(m => { m.listings[r.listing_id] = toListing(r); teamPrice(m, r); });
    return toListing(r);
  }

  /* Start again: every viagogo listing of this person's, gone (a read of
   * viagogo saves them again). Only their own rows are reachable at all, so
   * this can never touch a teammate's; a StubHub one is typed by hand and
   * nothing could read it back, so it stays. */
  async function deleteListings(userId) {
    await Supa.rest('DELETE', `listings?${eq('user_id', userId)}&listing_id=not.like.sh:*`, { prefer: 'return=minimal' });
    await mutateMirror(m => {
      for (const [id, l] of Object.entries(m.listings)) {
        if (l.userId === userId && l.market !== 'stubhub') { delete m.listings[id]; delete m.teamPrices[id]; }
      }
    });
  }

  /* the same change to a handful of listings, in one request */
  async function patchListings(ids, changes) {
    const list = [...new Set((ids || []).map(String))].filter(Boolean);
    if (!list.length) return [];
    const out = await Supa.rest('PATCH', `listings?${inList('listing_id', list)}`,
      { body: changes, prefer: 'return=representation' });
    await mutateMirror(m => {
      for (const r of out || []) { m.listings[r.listing_id] = toListing(r); teamPrice(m, r); }
    });
    return (out || []).map(toListing);
  }

  /* ---------------- tickets and StubHub (the double-sale alarm) -------
   * Tickets are written by the app, but a PC writes three things too:
   * which tickets a viagogo sale took (matched by seats, as the app does,
   * so the alarm does not wait for the app), tickets taken off a listing
   * (the alarm's Done, from the popup or the push), and a StubHub sale
   * recorded from the popup. */
  async function patchTickets(ids, changes) {
    const list = [...new Set((ids || []).map(String))].filter(Boolean);
    if (!list.length) return 0;
    const out = await Supa.rest('PATCH', `tickets?${inList('id', list)}`, { body: changes, prefer: 'return=representation' });
    await mutateMirror(m => { for (const r of out || []) (m.tickets = m.tickets || {})[String(r.id)] = toTicket(r); });
    return (out || []).length;
  }

  async function unlinkTickets(listingId, ticketIds) {
    const list = [...new Set((ticketIds || []).map(String))].filter(Boolean);
    if (!list.length) return 0;
    await Supa.rest('DELETE', `listing_tickets?${eq('listing_id', String(listingId))}&${inList('ticket_id', list)}`, { prefer: 'return=minimal' });
    await mutateMirror(m => { m.ticketLinks = (m.ticketLinks || []).filter(k => !(k.listingId === String(listingId) && list.includes(k.ticketId))); });
    return list.length;
  }

  /* Shared tickets (a teammate's, shared with you) are never written
   * directly: the database's share_* functions check you are in their share.
   * A ticket comes back into whichever map holds it (yours, or the shared one). */
  const putTicket = (m, r) => {
    const t = toTicket(r);
    if ((m.tickets || {})[t.id]) m.tickets[t.id] = t;
    else (m.sharedTickets = m.sharedTickets || {})[t.id] = t;
  };

  /* which shared tickets a sale took (anyone's sale in their share) -> how many */
  async function shareSell(ids, saleId) {
    const list = [...new Set((ids || []).map(String))].filter(Boolean);
    if (!list.length) return 0;
    const out = await Supa.rpc('share_sell', { p_ids: list, p_sale: saleId ? String(saleId) : '' });
    await mutateMirror(m => { for (const r of out || []) putTicket(m, r); });
    return (out || []).length;
  }

  /* the alarm's Done for shared tickets on anyone's listing (a teammate's
   * too): they come off it -> how many links went */
  async function shareUnlink(listingId, ticketIds) {
    const list = [...new Set((ticketIds || []).map(String))].filter(Boolean);
    if (!list.length) return 0;
    const n = await Supa.rpc('share_unlink', { p_listing: String(listingId), p_ids: list });
    const gone = k => k.listingId === String(listingId) && list.includes(k.ticketId);
    await mutateMirror(m => {
      m.ticketLinks = (m.ticketLinks || []).filter(k => !gone(k));
      m.sharedLinks = (m.sharedLinks || []).filter(k => !gone(k));
    });
    return Number(n) || 0;
  }

  async function insertSale(row) {
    const r = first(await Supa.rest('POST', 'sales', { body: [row], prefer: 'return=representation' }));
    if (!r) throw new Error('The sale was not saved.');
    await mutateMirror(m => { m.sales[r.sale_id] = toSale(r); });
    return toSale(r);
  }

  /* the team's latest reading of the rates -> { day, fetchedAt } | null */
  async function fxNewest() {
    const r = first(await Supa.rest('GET', 'fx_rates?select=day,source,rates_at,updated_at&order=updated_at.desc&limit=1'));
    if (!r) return null;
    const day = String(r.day).slice(0, 10);
    const fetchedAt = time(r.updated_at);
    await mutateMirror(m => {
      const was = (m.fxAt = m.fxAt || {})[day] || {};
      m.fxAt[day] = Object.assign({}, was, { source: r.source || was.source || '', ratesAt: time(r.rates_at) || was.ratesAt || 0, fetchedAt });
    });
    return { day, fetchedAt };
  }

  /* one row per day for the whole team; a reading later the same day
   * replaces it (every 12 hours: a day keeps its latest rates).
   * ratesAt: when the source last changed its rates (ISO), or null. A
   * database that has not run the schema with fx_rates.rates_at yet still
   * gets the rates, without it. */
  async function saveFx(day, lekPer, source, by, ratesAt) {
    const row = { day, lek_per: lekPer, source, fetched_by: by };
    if (ratesAt) row.rates_at = ratesAt;
    const post = body => Supa.rest('POST', 'fx_rates', { body: [body], prefer: 'resolution=merge-duplicates,return=representation' });
    let out;
    try {
      out = await post(row);
    } catch (e) {
      if (!row.rates_at || !/rates_at/i.test(String(e && e.message))) throw e;
      delete row.rates_at;
      out = await post(row);
    }
    const saved = first(out) || row;
    await mutateMirror(m => {
      m.fx[day] = saved.lek_per || lekPer;
      (m.fxAt = m.fxAt || {})[day] = { source: saved.source || source, ratesAt: time(saved.rates_at), fetchedAt: time(saved.updated_at) || Date.now() };
    });
    return (out || []).length > 0;
  }

  async function deleteRequest(id) {
    await Supa.rest('DELETE', `requests?${eq('id', id)}`, { prefer: 'return=minimal' });
    await mutateMirror(m => { m.requests = m.requests.filter(r => r.id !== id); delete m.state[id]; });
  }

  /* several at once, in one request: the end of an event */
  async function deleteRequests(ids) {
    const list = (ids || []).map(String).filter(Boolean);
    if (!list.length) return 0;
    await Supa.rest('DELETE', `requests?${inList('id', list)}`, { prefer: 'return=minimal' });
    const gone = new Set(list);
    await mutateMirror(m => { m.requests = m.requests.filter(r => !gone.has(String(r.id))); for (const id of list) delete m.state[id]; });
    return list.length;
  }

  /* the first evaluation of a request; false when another PC already wrote one */
  async function baselineState(id, st) {
    const rows = await Supa.rest('POST', 'request_state', {
      body: [{ request_id: id, status: st.status, options: st.options, free: st.free, scan_at: iso(st.scanAt), pending_gone: false, alert_log: {} }],
      prefer: 'resolution=ignore-duplicates,return=representation'
    });
    await applyRows('state', rows);
    return !!(rows && rows.length);
  }

  /* update only if nobody changed it since `version`: the winner sends the alert */
  async function casState(id, version, changes) {
    const rows = await Supa.rest('PATCH', `request_state?${eq('request_id', id)}&version=eq.${Number(version)}`, {
      body: Object.assign({}, changes, { version: Number(version) + 1 }),
      prefer: 'return=representation'
    });
    await applyRows('state', rows);
    return !!(rows && rows.length);
  }

  /* a request deleted elsewhere that this PC still had: forget it here too */
  async function forgetRequest(id) {
    await mutateMirror(m => { m.requests = m.requests.filter(r => String(r.id) !== String(id)); delete m.state[id]; });
  }

  async function resetState(id) {
    await Supa.rest('DELETE', `request_state?${eq('request_id', id)}`, { prefer: 'return=minimal' });
    await mutateMirror(m => { delete m.state[id]; });
  }

  /* ---------------- scans ------------------------------------------- */

  async function putScansLocally(eventKey, items) {
    await withLocal(s => {
      const scanCache = Object.assign({}, s.scanCache);
      scanCache[eventKey] = Object.assign({}, scanCache[eventKey] || {});
      for (const x of items) scanCache[eventKey][x.sec] = x.scan;
      return patch({ scanCache });
    }, ['scanCache']);
    await mutateMirror(m => {
      m.scanMeta[eventKey] = Object.assign({}, m.scanMeta[eventKey] || {});
      for (const x of items) m.scanMeta[eventKey][x.sec] = { at: x.scan.at, summary: x.summary, by: x.by || '' };
    });
  }

  async function saveScans(eventKey, items, by) {
    if (!items.length) return;
    await Supa.rest('POST', 'scans', {
      body: items.map(x => ({ event_key: eventKey, sector_id: x.sec, scan: x.scan, summary: x.summary, scanned_at: iso(x.scan.at), scanned_by: by })),
      prefer: 'resolution=merge-duplicates,return=minimal'
    });
    await putScansLocally(eventKey, items.map(x => Object.assign({ by }, x)));
  }

  async function fetchScans(eventKey, sectorIds) {
    const filter = sectorIds && sectorIds.length ? '&' + inList('sector_id', sectorIds) : '';
    const rows = await Supa.rest('GET', `scans?select=sector_id,scan,summary,scanned_at,scanned_by&${eq('event_key', eventKey)}${filter}`);
    const items = (rows || []).map(r => ({ sec: r.sector_id, scan: r.scan, summary: r.summary || {}, by: r.scanned_by || '' }));
    if (items.length) await putScansLocally(eventKey, items);
    return items.length;
  }

  async function saveHealth(eventKey, data) {
    const rows = await Supa.rest('POST', 'event_health', {
      body: [{ event_key: eventKey, data }], prefer: 'resolution=merge-duplicates,return=representation'
    });
    await applyRows('health', rows);
  }

  /* ---------------- leases ------------------------------------------ */

  async function claimLease(name, seconds, deviceId) {
    const ok = await Supa.rpc('claim_lease', { p_name: name, p_device: deviceId, p_seconds: Math.max(10, Math.round(seconds)) });
    if (ok === true) await mutateMirror(m => { m.leases[name] = { deviceId, userId: null, expiresAt: Date.now() + seconds * 1000 }; });
    return ok === true;
  }

  /* who holds a lease now, straight from Supabase -> { deviceId, expiresAt } | null */
  async function readLease(name) {
    const r = first(await Supa.rest('GET', `leases?select=name,device_id,expires_at&${eq('name', name)}`));
    return r ? { deviceId: r.device_id, expiresAt: time(r.expires_at) } : null;
  }

  async function releaseLease(name, deviceId) {
    await Supa.rpc('release_lease', { p_name: name, p_device: deviceId });
    await mutateMirror(m => { if (m.leases[name] && m.leases[name].deviceId === deviceId) delete m.leases[name]; });
  }

  /* ---------------- alerts and commands ----------------------------- */

  async function insertAlert(row) {
    row = Object.assign({}, row, { title: SK.util.to24h(row.title), message: SK.util.to24h(row.message) });   // as the table keeps it
    return first(await Supa.rest('POST', 'alerts', { body: [row], prefer: 'return=representation' }));
  }

  async function alertsSince(userId, afterId) {
    return (await Supa.rest('GET', `alerts?select=*&${eq('user_id', userId)}&id=gt.${Number(afterId)}&order=id.asc&limit=30`)) || [];
  }

  /* true only for the first PC that records this ntfy message */
  async function markHandled(messageId, userId) {
    const rows = await Supa.rest('POST', 'handled_commands', {
      body: [{ id: String(messageId), user_id: userId }], prefer: 'resolution=ignore-duplicates,return=representation'
    });
    return !!(rows && rows.length);
  }

  /* ---------------- profiles, team, devices ------------------------- */

  async function ensureProfile(user) {
    const rows = await Supa.rest('POST', 'profiles', {
      body: [{ user_id: user.id, display_name: String(user.email || '').split('@')[0] }],
      prefer: 'resolution=ignore-duplicates,return=representation'
    });
    await applyRows('profiles', rows);
  }

  async function saveProfile(userId, changes) {
    const body = {};
    if (changes.settings !== undefined) body.settings = changes.settings;
    if (changes.displayName !== undefined) body.display_name = changes.displayName;
    if (changes.snoozeUntil !== undefined) body.snooze_until = iso(changes.snoozeUntil);
    const r = first(await Supa.rest('PATCH', `profiles?${eq('user_id', userId)}`, { body, prefer: 'return=representation' }));
    if (!r) throw new Error('Profile not found.');
    await applyRows('profiles', [r]);
  }

  async function saveTeam(data) {
    const r = first(await Supa.rest('PATCH', 'team_settings?id=eq.1', { body: { data }, prefer: 'return=representation' }));
    await mutateMirror(m => { m.team = (r && r.data) || data; });
  }

  /* scan: what this PC can scan now (docs/plans/scan-devices.md P9,
   * ListScan.stateHere); left out, the row keeps the one it has */
  async function heartbeat(device, userId, scan) {
    const row = { id: device.id, user_id: userId, name: device.name || '', last_seen: new Date().toISOString(), version: SK.update ? SK.update.installed() : SK.config.version };
    if (scan && typeof scan === 'object') row.scan = scan;
    try {
      await Supa.rest('POST', 'devices', { body: [row], prefer: 'resolution=merge-duplicates,return=minimal' });
    } catch (e) {
      /* a database before 7.18.0's schema.sql has no devices.scan: still
       * say this PC is here, or it would look offline to the team */
      if (!row.scan || !/\bscan\b/.test(String(e && e.message))) throw e;
      delete row.scan;
      await Supa.rest('POST', 'devices', { body: [row], prefer: 'resolution=merge-duplicates,return=minimal' });
    }
  }

  async function fetchDevices() {
    const rows = (await Supa.rest('GET', 'devices?select=*&order=last_seen.desc')) || [];
    const devices = rows.map(r => ({ id: r.id, userId: r.user_id, name: r.name || '', lastSeen: time(r.last_seen), version: r.version || '', scan: r.scan && typeof r.scan === 'object' ? r.scan : {} }));
    await mutateMirror(m => { m.devices = devices; });
    return devices;
  }

  /* old PCs off the list; one still in use comes back at its next heartbeat */
  async function deleteDevices(ids) {
    const list = (ids || []).map(String).filter(Boolean);
    if (!list.length) return 0;
    await Supa.rest('DELETE', `devices?${inList('id', list)}`, { prefer: 'return=minimal' });
    await mutateMirror(m => { m.devices = (m.devices || []).filter(d => !list.includes(d.id)); });
    return list.length;
  }

  /* ---------------- event lists (eBileta) --------------------------- */

  /* returns only the rows that were not there before */
  async function insertCatalog(rows) {
    if (!rows.length) return [];
    const out = await Supa.rest('POST', 'catalog', { body: rows, prefer: 'resolution=ignore-duplicates,return=representation' });
    await applyRows('catalog', out);
    return out || [];
  }

  async function upsertCatalog(rows) {
    if (!rows.length) return;
    const out = await Supa.rest('POST', 'catalog', { body: rows, prefer: 'resolution=merge-duplicates,return=representation' });
    await applyRows('catalog', out);
  }

  async function markCatalogSite(site) {
    await Supa.rest('POST', 'catalog_sites', { body: [{ site, checked_at: new Date().toISOString() }], prefer: 'resolution=merge-duplicates,return=minimal' });
    await mutateMirror(m => { m.catalogSites[site] = Date.now(); });
  }

  async function cleanup() { await Supa.rpc('cleanup_old'); }

  return {
    pull, toEvent, toRequest, toVenue,
    insertEvent, createEvent, patchEvent, deleteEvent, linkEventItems, mergeIntoSiteEvent, insertVenue, patchVenue, deleteVenue, renameVenueSections,
    insertRequest, insertRequests, patchRequest, insertAccount, insertPurchases, insertTickets, insertReservation, confirmReservation, deleteReservation, deleteRequest, deleteRequests, saveListings, patchListing, patchListings, deleteListings, saveSales, patchSales,
    patchTickets, unlinkTickets, shareSell, shareUnlink, insertSale, insertLastSale, patchLastSale, saveVgScan, listVgScans, vgScanRows, deleteVgScan, dueVgScans, compactVgDay, latestVgScans, latestMarketScans, vgScanResets, enrolledPages, saveFx, fxNewest,
    putLayout, fetchLayout, eventLayout, venueLayouts,
    saveFeatures, setMinProfit, savePriceComparisons, requestPriceUpdate, setPriceUpdate, claimLastSaleAsk, finishLastSaleAsk, requestListingSync, setListingSync,
    addSectionNames, mapSectionName, dropSectionName, allScanSummaries,
    baselineState, casState, resetState, forgetRequest,
    saveScans, fetchScans, saveHealth,
    claimLease, releaseLease, readLease,
    insertAlert, alertsSince, markHandled,
    ensureProfile, saveProfile, saveTeam, heartbeat, fetchDevices, deleteDevices,
    insertCatalog, upsertCatalog, markCatalogSite, cleanup,
    saveSectorPrice, deleteSectorPrice
  };
})();
