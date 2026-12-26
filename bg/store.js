/* ------------------------------------------------------------------
 * Seat Tracker - this PC's local storage (service worker)
 *
 * The team's data lives in Supabase. Every PC keeps a copy ("mirror") in
 * chrome.storage.local so the popup, the sidebars and the phone commands
 * read it instantly; the service worker is the only writer and every local
 * write goes through one queue.
 *
 *   auth / authProblem   this PC's Supabase session
 *   device               { id, name } of this PC
 *   deviceSettings       theme, sidebar mode, on-site panels
 *   mirror               the team's events, requests, states, …
 *   scanCache            full scans this PC has fetched or taken
 *   lastAlertId          desktop notifications already shown on this PC
 *
 * Never call withLocal from inside a withLocal callback: it would wait for itself.
 * ------------------------------------------------------------------ */
'use strict';

const LOCAL_DEFAULTS = {
  auth: null,
  authProblem: null,
  device: null,
  deviceSettings: {},
  mirror: null,
  scanCache: {},
  lastAlertId: -1,
  meta: { lastError: '', lastSyncAt: 0, lastScanAt: 0 },
  throttle: {},
  pushLog: [],         // [{ at, type, who, ok, reason }] — why the last phone pushes did or did not arrive
  ticketAlertsSent: {}, // "<userId>:<alert key>" -> when this PC claimed it (bg/alerts.js tickets, sharedSold): asked about once
  vitalSeen: {},       // "<userId>:takeoff:<ticket>:<listing>" -> when this PC first saw it at risk (bg/alerts.js vital): one Inbox row per incident
  featureAlertsSent: {} // "once:stale:<userId>:<vg id>:<at>" -> when this PC claimed it (bg/alerts.js staleViagogo): asked about once

};

const EMPTY_MIRROR = {
  team: {},
  profiles: {},        // userId -> { displayName, settings, snoozeUntil }
  members: [],         // [{ userId, email }]
  events: {},          // key -> event (a hand-made one has no site: core/events.js)
  venues: {},          // id -> the team's venue { name, city, country, tz, kind, capacity, aliases, mapId, sections, notes }
  requests: [],        // every member's requests
  state: {},           // requestId -> { status, options, free, pendingGone, alertLog, scanAt, version }
  scanMeta: {},        // eventKey -> sectorId -> { at, summary, by }
  health: {},          // eventKey -> { failing, firstFailAt, lastOkAt, lastError, failedBy }
  catalog: {},         // site -> siteId -> { title, date, venue, status, firstSeen, gone }
  catalogSites: {},    // site -> last checked
  leases: {},          // name -> { deviceId, userId, expiresAt }
  devices: [],         // [{ id, userId, name, lastSeen, version }]
  /* price watch (docs/plans/price-watch.md): this person's own, never a teammate's */
  priceCmp: {},        // listingId -> its latest comparison, as stored (price_comparisons, snake_case)
  priceJobs: {},       // id -> one of this person's newest 40 price updates (price_updates, snake_case)
  lastSaleAsks: {},    // id -> the team's Get last sale now asks from the app, last day (last_sale_asks, snake_case)
  listSyncs: {},       // id -> your own newest Sync listings jobs from the app (listing_syncs, snake_case)
  /* minimum profit (docs/plans/min-profit.md): this person's own, lek per ticket */
  minProfits: { request: {}, listing: {} },   // kind -> request id / listing id -> lek
  listings: {},        // listingId -> this person's viagogo listing (price, payout, tickets, …)
  sales: {},           // saleId -> this person's viagogo sale (payout, tickets, sale date, …)
  teamPrices: {},      // listingId -> { userId, eventKey, sectorId, price, currency, tickets, status } (no payout)
  fx: {},              // 'YYYY-MM-DD' -> { USD: lek per dollar, EUR, RSD, GBP }
  fxAt: {},            // 'YYYY-MM-DD' -> { source, ratesAt, fetchedAt }: where the day's rates came from, when the source last changed them, when the team read them (ms, 0 unknown)
  accounts: {},        // id -> this person's buying account { email, firstName, lastName, birthday, notes }
  purchases: {},       // id -> this person's purchase { accountId, eventKey, requestId, sectorId, qty, price (face value), fees, spentAll, orderRef, … }
  deposits: {},        // id -> this person's payout that reached the bank { receivedOn, currency, amount, amountAll, rate, bank }
  depositSales: [],    // [{ depositId, saleId }]: the sales each deposit paid
  reservations: {},    // id -> this person's reservation on a listing { listingId, tickets, seats, confirmedAt } (a buyer viagogo is checking)
  tickets: {},         // id -> this person's ticket { purchaseId, row, seat, saleId, reservationId, delivery, receivedAt, filePath, … }
  ticketLinks: [],     // [{ listingId, ticketId }]: the tickets each of this person's listings holds
  /* shared tickets: teammates who bought together (core/ticketalerts.js withShared).
   * shares: the ones you are in; the rest is the others' part, read through
   * the database's read-only shared_* views (never put in the owner-only maps above) */
  shares: {},          // id -> { userId (the buyer), purchaseId, members: [{ user, qty }], createdAt }
  sharedLots: {},      // id -> a teammate's lot you share tickets of (no account, notes or order number)
  sharedTickets: {},   // id -> a teammate's ticket shared with you
  sharedLinks: [],     // [{ listingId, ticketId }]: teammates' listings holding shared tickets
  sharedListings: {},  // listingId -> a teammate's listing holding shared tickets (payout too)
  sharedSales: {},     // saleId -> a teammate's sale that took shared tickets (+ named, bankedAll)
  sharedReservations: {}, // id -> a teammate's reservation on a listing holding shared tickets
  /* selling for someone (2026-12-05, core/whose.js): the money passed on, and
   * what a teammate holds or sells for you, through the read-only held_* views
   * (never put in the owner-only maps above either) */
  handovers: {},       // id -> { userId (the seller), toUser | toName, givenOn, amountAll, feeAll, notes, createdBy }
  handoverItems: [],   // [{ handoverId, ref, toKey, lek }]: what each handover covers
  heldLots: {},        // id -> a teammate's lot holding tickets for you (no account, notes or order number)
  heldTickets: {},     // id -> a teammate's ticket that is yours to sell for
  heldLinks: [],       // [{ listingId, ticketId }]: their listings holding them
  heldListings: {},    // listingId -> their listing of them (payout too)
  heldSales: {},       // saleId -> their sale of them (+ named, bankedAll)
  sectorPrices: {},    // eventKey -> sectorId -> { amount, currency } — the team's price list, typed in the app
  lastSales: {},       // id -> a sale viagogo's "just sold" toast showed on a sell page (the team's)
  /* features per event (2026-12-05, core/features.js): each one's ticks, read by the team */
  features: {},        // '<userId>|<eventKey>' -> { userId, eventKey, features: { [key]: bool }, numbers }
  /* section names (2026-12-05, docs/plans/stubhub.md phase 1, core/names.js): the team's */
  sectionNames: {},    // id -> { venueId | eventKey, market, key, label, codes, how, firstSeen, lastSeen, updatedBy }
  changelog: {},       // 'extension 7.18.0' -> { product, version, released, items } (What's new)
  notes: {},           // id -> { id, userId, kind, text, status, fixedIn } (the app's notes, for What's new)
  fingerprints: {}
};

function emptyMirror() { return structuredClone(EMPTY_MIRROR); }

async function readLocal(keys) {
  const list = keys || Object.keys(LOCAL_DEFAULTS);
  const got = await chrome.storage.local.get(list);
  const out = {};
  for (const k of list) {
    const dflt = LOCAL_DEFAULTS[k] === undefined ? null : LOCAL_DEFAULTS[k];
    out[k] = got[k] === undefined ? structuredClone(dflt) : got[k];
  }
  return out;
}

let writeChain = Promise.resolve();

/* fn(values) may return patch({ ...keys to write }, valueToReturn) */
function withLocal(fn, keys) {
  const run = writeChain.then(async () => {
    const values = await readLocal(keys);
    const result = await fn(values);
    if (result && result.__patch) await chrome.storage.local.set(result.__patch);
    return result && result.__patch ? result.__value : result;
  });
  writeChain = run.catch(() => {});
  return run;
}

function patch(obj, value) { return { __patch: obj, __value: value }; }

function mutateMirror(fn) {
  return withLocal(s => {
    const m = Object.assign(emptyMirror(), s.mirror || {});
    const value = fn(m);
    return patch({ mirror: m }, value);
  }, ['mirror']);
}

async function ensureDevice() {
  return withLocal(s => {
    if (s.device && s.device.id) return s.device;
    const device = { id: 'pc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: '' };
    return patch({ device }, device);
  }, ['device']);
}

/* Everything the background logic reads, in one object. */
async function model() {
  const s = await readLocal(['auth', 'authProblem', 'device', 'deviceSettings', 'mirror', 'scanCache', 'meta', 'lastAlertId']);
  const m = Object.assign(emptyMirror(), s.mirror || {});
  /* each event gets its venue row; a hand-made one its venue's sections as sectors */
  SK.events.withVenues(m.events, m.venues);
  /* and the section names that apply to it (ev.names: its venue's, its own) */
  SK.names.attach(m.events, m.sectionNames);
  const me = s.auth && s.auth.user ? s.auth.user : null;
  const cache = new Map();
  const settingsFor = uid => {
    if (!cache.has(uid)) {
      const profile = m.profiles[uid] || {};
      cache.set(uid, SK.settings.normalize(Object.assign({},
        SK.settings.userPart(profile.settings || {}),
        SK.settings.teamPart(m.team || {}),
        SK.settings.devicePart(s.deviceSettings || {}))));
    }
    return cache.get(uid);
  };
  return Object.assign(m, {
    me,
    meId: me ? me.id : null,
    authProblem: s.authProblem,
    device: s.device || { id: '', name: '' },
    deviceSettings: s.deviceSettings || {},
    scans: s.scanCache || {},
    meta: s.meta,
    lastAlertId: s.lastAlertId,
    settingsFor,
    settings: settingsFor(me ? me.id : '')
  });
}

async function setMeta(changes) {
  /* an error carries its time, so an old one can be left out of the status line */
  const stamp = 'lastError' in changes ? { lastErrorAt: changes.lastError ? Date.now() : 0 } : {};
  await withLocal(s => patch({ meta: Object.assign({}, s.meta, changes, stamp) }), ['meta']);
}

/* adapter caches (e.g. a seats.io layout) stay on this PC under their own keys */
const cacheKey = (eventKey, name) => `cache:${eventKey}:${name}`;

async function cacheGet(eventKey, name) {
  const k = cacheKey(eventKey, name);
  return (await chrome.storage.local.get(k))[k];
}

async function cacheSet(eventKey, name, value) {
  await chrome.storage.local.set({ [cacheKey(eventKey, name)]: value });
}
