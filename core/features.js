/* ------------------------------------------------------------------
 * Seat Tracker - features per event
 *
 * Each person ticks, on each event, what they want from it: the work the
 * PCs do on it and the alerts they get about it (docs/plans/event-features.md,
 * the owner's decisions of 2026-12-05). A tick turns a feature on with no
 * request, listing or open page needed.
 *
 *   - The work a tick causes (sweeping seats) runs for the whole team once
 *     anyone's tick is running, and its data is shared as scans are.
 *   - Its alerts go only to the people whose box is running.
 *   - Today's triggers stay: a request still gets its sector scanned and its
 *     alerts. The one change: "Sectors on sale" now reaches only the people
 *     who ticked it.
 *
 * A row (event_features): { userId, eventKey, features: { [key]: bool },
 * numbers: { vgSalesMin, vgPricePct, priceWatchMin } }. A missing key =
 * unticked, a missing number = its default. The database trigger
 * check_event_features keeps the same nine keys (tests/db/schema.test.mjs
 * checks they match).
 *
 * Price watch (docs/plans/price-watch.md T1) is the one box whose work is not
 * the team's: only its owner's price watch PC scans for it, and its number
 * (the event's interval, 10-30 min) has no default of its own: null = the
 * person's Price watch setting (SK.settings, priceWatch.everyMin).
 *
 * The Marketplace boxes (docs/plans/stubhub.md phase 5, I1): Scan reminder,
 * Estimated sales and Cheapest moved need a viagogo or a StubHub link and work
 * on each platform the event links; Last sale stays viagogo's (I4). Their
 * keys keep their vg names: the database knows them so.
 *
 * A box's state, for one person, the first that applies:
 *   cannot   the event lacks what the box needs (a ticket site, a viagogo or
 *            StubHub link; Last sale: a viagogo link)
 *   ended    the event is over (3 h after it starts; no time: when its day
 *            ends) or cancelled. Postponed is not ended
 *   paused   that person has the event archived
 *   teamOff  Watch seats: the event's Sector sweep is Off (or the team's is);
 *            Last sale: every viagogo event it links is left out of the
 *            last-sales scan
 *   waiting  Sectors on sale, Scan failing, In my summary: nothing scans the
 *            event (no running Watch seats, no open request); In my summary
 *            also while that person's Summary isn't Daily
 *   running  otherwise
 *
 * Uses SK.events (vgIdsOf), SK.stages (eventTimes, isOver), SK.util
 * (eventInfo, fmtAt), SK.profit (formatMoney) and SK.site when they are
 * loaded, at call time. Pure, no chrome.* and no DOM: the app copies it
 * (src/shared/sk/core-features.js).
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const STALE_MS = 3 * 3600e3;

  const NUMBERS = {
    vgSalesMin: { dflt: 4, min: 1, max: 999 },
    vgPricePct: { dflt: 10, min: 1, max: 100 },
    priceWatchMin: { dflt: null, min: 10, max: 30, choices: [10, 15, 20, 30] }
  };

  const GROUPS = [
    { key: 'seats', label: 'Seats on the ticket site', needs: 'site' },
    { key: 'viagogo', label: 'Marketplace', needs: 'market' }
  ];

  /* the nine boxes, in their order on the checklist */
  const FEATURES = [
    { key: 'seats', group: 'seats', label: 'Watch seats', needs: 'site', waits: false, number: null,
      help: 'A PC sweeps every on-sale sector of this event at its sweep pace, for the whole team: the map, the Sectors tab, the badges and the drawer\'s free-seat column fill in.' },
    { key: 'sectorsOpen', group: 'seats', label: 'Sectors on sale', needs: 'site', waits: true, number: null,
      help: 'Pushes you when a sector that had no free seat has some.' },
    { key: 'scanFailing', group: 'seats', label: 'Scan failing', needs: 'site', waits: true, number: null,
      help: 'Pushes you when this event\'s scans keep failing, and when they work again.' },
    { key: 'inSummary', group: 'seats', label: 'In my summary', needs: 'site', waits: true, number: null,
      help: 'Puts one line for this event in your daily summary.' },
    { key: 'vgStale', group: 'viagogo', label: 'Scan reminder', needs: 'market', waits: false, number: null,
      help: 'Lists each linked viagogo or StubHub event with no stored scan in the last 3 hours under "Not scanned lately", and pushes you once when it turns stale.' },
    { key: 'lastSale', group: 'viagogo', label: 'Last sale', needs: 'viagogo', waits: false, number: null,
      help: 'Pushes you each last sale read for this event (viagogo only).' },
    { key: 'vgSales', group: 'viagogo', label: 'Estimated sales', needs: 'market', waits: false,
      number: Object.assign({ key: 'vgSalesMin', label: 'from', unit: 'tickets' }, NUMBERS.vgSalesMin),
      help: 'Pushes you when a newly stored scan shows this many tickets or more gone since the stored scan before: on viagogo an estimate of sales, on StubHub tickets removed (StubHub never says which sold).' },
    { key: 'vgPrice', group: 'viagogo', label: 'Cheapest moved', needs: 'market', waits: false,
      number: Object.assign({ key: 'vgPricePct', label: 'from', unit: '%' }, NUMBERS.vgPricePct),
      help: 'Pushes you when a newly stored scan shows a section\'s cheapest listing moved this much or more, down or up, against the scan before: on viagogo the same viewer\'s, on StubHub any in the same currency (StubHub shows everyone the same price).' },
    { key: 'priceWatch', group: 'viagogo', label: 'Price watch', needs: 'viagogo', waits: false, own: true,
      number: Object.assign({ key: 'priceWatchMin', label: 'every', unit: 'min' }, NUMBERS.priceWatchMin),
      help: 'Your price watch PC compares each of your active viagogo listings here with the cheaper listings in its section, and pushes you when one moves ahead of you, with a price to beat it and an Update price button (viagogo only; Settings → Price watch).' }
  ];
  const KEYS = FEATURES.map(f => f.key);
  const byKey = Object.fromEntries(FEATURES.map(f => [f.key, f]));
  const featureOf = key => byKey[key] || null;

  const r2 = n => Math.round(n * 100) / 100;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

  /* a number as a box keeps it: whole, inside its range; anything unreadable
   * is the default (Price watch's: null, the person's own setting) */
  function cleanNumber(key, v) {
    const d = NUMBERS[key];
    if (!d) return null;
    const n = Number(v);
    if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return d.dflt;
    return Math.min(d.max, Math.max(d.min, Math.round(n)));
  }

  /* is this a number the database takes? -> '' or what is wrong */
  function numberError(key, v) {
    const d = NUMBERS[key];
    if (!d) return 'unknown number';
    if (d.dflt === null && (v === '' || v === null || v === undefined)) return '';
    const n = Number(v);
    if (v === '' || v === null || v === undefined || !Number.isInteger(n) || n < d.min || n > d.max) {
      return `a whole number from ${d.min} to ${d.max}`;
    }
    return '';
  }

  /* a row from the database (user_id, event_key…) or already in shape ->
   * { userId, eventKey, features: every key true / false, numbers: both, filled } */
  function normalize(row) {
    row = row || {};
    const f = isObj(row.features) ? row.features : {};
    const n = isObj(row.numbers) ? row.numbers : {};
    const features = {};
    for (const k of KEYS) features[k] = f[k] === true;
    const numbers = {};
    for (const k of Object.keys(NUMBERS)) numbers[k] = cleanNumber(k, n[k]);
    const at = row.updatedAt !== undefined ? Number(row.updatedAt) || 0 : (Date.parse(row.updated_at) || 0);
    return {
      userId: row.userId || row.user_id || null,
      eventKey: row.eventKey || row.event_key || null,
      features, numbers, updatedAt: at
    };
  }

  /* what is sent to the database: only true keys and the numbers that differ
   * from their defaults are needed, but every key is sent so an untick is
   * stored as false (a row whose boxes are all false keeps its numbers) */
  function toRow(userId, eventKey, features, numbers) {
    const f = {};
    for (const k of KEYS) f[k] = !!(features && features[k]);
    const n = {};
    for (const k of Object.keys(NUMBERS)) n[k] = cleanNumber(k, numbers && numbers[k]);
    return { user_id: userId, event_key: eventKey, features: f, numbers: n };
  }

  /* the mirror's map key */
  const rowKey = (userId, eventKey) => `${userId}|${eventKey}`;

  /* all: { '<user>|<event>': row } or a list of rows */
  const listOf = all => (Array.isArray(all) ? all : Object.values(all || {}));
  const rowsOf = (all, eventKey) => listOf(all).filter(r => r && r.eventKey === eventKey);
  function rowOf(all, userId, eventKey) {
    if (!Array.isArray(all) && all && all[rowKey(userId, eventKey)]) return all[rowKey(userId, eventKey)];
    return listOf(all).find(r => r && r.userId === userId && r.eventKey === eventKey) || null;
  }
  /* any box of this person ticked on this event (running or not) */
  const anyTicked = row => !!row && KEYS.some(k => row.features && row.features[k]);

  /* the viagogo events an event links */
  function vgIds(ev) {
    if (SK.events && SK.events.vgIdsOf) return SK.events.vgIdsOf(ev);
    return [...new Set(((ev && Array.isArray(ev.links)) ? ev.links : [])
      .filter(l => l && l.market === 'viagogo' && /^\d{5,}$/.test(String(l.id || ''))).map(l => String(l.id)))];
  }

  /* the StubHub events an event links */
  function shIds(ev) {
    if (SK.events && SK.events.shIdsOf) return SK.events.shIdsOf(ev);
    return [...new Set(((ev && Array.isArray(ev.links)) ? ev.links : [])
      .filter(l => l && l.market === 'stubhub' && /^\d{5,}$/.test(String(l.id || ''))).map(l => String(l.id)))];
  }

  /* every marketplace event an event links, viagogo's first: [{ market, id }] */
  const marketIds = ev => vgIds(ev).map(id => ({ market: 'viagogo', id })).concat(shIds(ev).map(id => ({ market: 'stubhub', id })));

  /* the key of a platform's event in a "latest stored scan" map: viagogo's
   * number, StubHub's "sh-<number>" (the two may share a number) */
  const latestKey = (market, id) => (market === 'stubhub' ? 'sh-' : '') + String(id || '');
  const platformOf = market => (market === 'stubhub' ? 'StubHub' : 'viagogo');
  const idText = (market, id) => (market === 'stubhub' ? String(id) : `E-${id}`);

  /* the viagogo events the team left out of the last-sales scan (team
   * setting lastSaleEvents: { <id>: { mode: 'off' } }) */
  function leftOutOf(team) {
    const w = (team && team.lastSaleEvents) || {};
    return Object.keys(w).filter(id => w[id] && w[id].mode === 'off');
  }

  /* over (3 h after it starts; known only by its day: once that day ends) or cancelled */
  function ended(ev, now) {
    if (!ev) return true;
    if (ev.status === 'cancelled') return true;
    const t = now === undefined ? Date.now() : now;
    if (!SK.stages || !SK.stages.eventTimes) return false;
    const at = SK.stages.eventTimes([ev], [], null, t)[ev.key];
    return at !== undefined && at !== null && SK.stages.isOver(at, t);
  }

  /* How often every on-sale sector of this event is swept, in minutes (0 =
   * never). The one rule, for the service worker and the app:
   *   hand-made: 0; the event's own value: that (0 = Off); a site that sweeps
   *   by default, or an event someone watches: the team default (30); else 0. */
  function sweepMinutes(ev, team, watched) {
    if (!ev || !ev.site) return 0;
    const own = ev.extra && ev.extra.sweepMin;
    if (own !== undefined && own !== null) return Number(own) > 0 ? Math.max(1, Number(own)) : 0;
    const site = SK.site ? SK.site(ev.site) : null;
    if (!watched && !(site && site.can && site.can.sweep)) return 0;
    const dflt = team && team.sweepMin !== undefined && team.sweepMin !== null ? Number(team.sweepMin) : 30;
    return dflt > 0 ? Math.max(1, dflt) : 0;
  }
  const sweepOwnOff = ev => !!(ev && ev.extra && ev.extra.sweepMin !== undefined && ev.extra.sweepMin !== null && !(Number(ev.extra.sweepMin) > 0));
  const sweepTeamOff = (ev, team) => !(ev && ev.extra && ev.extra.sweepMin !== undefined && ev.extra.sweepMin !== null)
    && team && team.sweepMin !== undefined && team.sweepMin !== null && !(Number(team.sweepMin) > 0);

  const NOTE = {
    noSite: 'needs a ticket site',
    noViagogo: 'needs a viagogo link',
    noMarket: 'needs a viagogo or StubHub link',
    cancelled: 'not running: the event is cancelled',
    over: 'not running: the event is over',
    archived: 'paused: you archived this event',
    sweepOff: 'not running: sweep is Off for this event',
    teamSweepOff: 'not running: the team\'s Sector sweep is Off (Settings → Scanning)',
    leftOut: 'not running: left out of the last-sales scan',
    notScanned: 'waiting: runs while this event is scanned: tick Watch seats, or a request',
    notDaily: 'waiting: your Summary isn\'t Daily (Settings → Notifications)',
    noPricePc: 'waiting: no price watch PC set (Settings → Price watch)',
    noListings: 'waiting: you have no active viagogo listing in this event'
  };
  const st = (state, text, fix) => ({ state, text: text || '', fix: fix || null });

  /* One box, for one person.
   * ctx = { ev, archived, team, scanned, summaryDaily, leftOut: [vg ids], now,
   *   pricePc: that person's price watch PC (a device id, '' = none),
   *   vgListings: how many active viagogo listings they have in the event }
   * (pricePc / vgListings undefined: not known here, so not waited on)
   * -> { state, text, fix: null | 'addSite' | 'addViagogo' | 'sweepDefault' | 'putBack' | 'pricePc' } */
  function stateOf(key, ctx) {
    const f = byKey[key];
    const ev = ctx && ctx.ev;
    if (!f || !ev) return st('cannot', '');
    const ids = vgIds(ev);
    if (f.needs === 'site' && !ev.site) return st('cannot', NOTE.noSite, 'addSite');
    if (f.needs === 'viagogo' && !ids.length) return st('cannot', NOTE.noViagogo, 'addViagogo');
    if (f.needs === 'market' && !marketIds(ev).length) return st('cannot', NOTE.noMarket, 'addViagogo');
    if (ev.status === 'cancelled') return st('ended', NOTE.cancelled);
    if (ended(ev, ctx.now)) return st('ended', NOTE.over);
    if (ctx.archived) return st('paused', NOTE.archived);
    if (key === 'seats') {
      if (sweepOwnOff(ev)) return st('teamOff', NOTE.sweepOff, 'sweepDefault');
      if (sweepTeamOff(ev, ctx.team)) return st('teamOff', NOTE.teamSweepOff);
    }
    let note = '';
    if (key === 'lastSale') {
      const out = new Set((ctx.leftOut || []).map(String));
      const off = ids.filter(id => out.has(id));
      if (off.length && off.length === ids.length) return st('teamOff', NOTE.leftOut, 'putBack');
      if (off.length) note = `running; left out of the last-sales scan: ${off.map(id => `E-${id}`).join(', ')}`;
    }
    if (key === 'priceWatch') {
      if (ctx.pricePc !== undefined && !ctx.pricePc) return st('waiting', NOTE.noPricePc, 'pricePc');
      if (ctx.vgListings !== undefined && !(Number(ctx.vgListings) > 0)) return st('waiting', NOTE.noListings);
    }
    if (f.waits && !ctx.scanned) return st('waiting', NOTE.notScanned);
    if (key === 'inSummary' && !ctx.summaryDaily) return st('waiting', NOTE.notDaily);
    return st('running', note, note ? 'putBack' : null);
  }

  /* ctx for the team's view of an event:
   *   team, now, leftOut (else from team), requested: Set | [event keys with an
   *   open request], archivedOf(userId, eventKey), summaryDaily(userId),
   *   pricePcOf(userId) -> device id | '', vgListingsOf(userId, eventKey) -> n
   *   (the last two only where known: the owner's own PC and app) */
  const archivedFor = (ctx, uid, key) => !!(ctx && ctx.archivedOf && ctx.archivedOf(uid, key));
  const requestedOn = (ctx, key) => {
    const r = ctx && ctx.requested;
    if (!r) return false;
    return r instanceof Set ? r.has(key) : (Array.isArray(r) ? r.includes(key) : !!r[key]);
  };
  const baseCtx = (ctx, ev, uid) => ({
    ev, team: ctx && ctx.team, now: ctx && ctx.now,
    leftOut: (ctx && ctx.leftOut) || leftOutOf(ctx && ctx.team),
    archived: archivedFor(ctx, uid, ev && ev.key),
    pricePc: ctx && ctx.pricePcOf ? ctx.pricePcOf(uid) || '' : undefined,
    vgListings: ctx && ctx.vgListingsOf ? Number(ctx.vgListingsOf(uid, ev && ev.key)) || 0 : undefined
  });

  /* the people whose Watch seats is running on this event */
  function watchers(all, ev, ctx) {
    if (!ev) return [];
    return rowsOf(all, ev.key).filter(r => r.features && r.features.seats
      && stateOf('seats', baseCtx(ctx, ev, r.userId)).state === 'running').map(r => r.userId);
  }

  /* something scans the event: someone's Watch seats runs on it, or it has an open request */
  const isScanned = (ev, all, ctx) => !!ev && (requestedOn(ctx, ev.key) || watchers(all, ev, ctx).length > 0);

  /* the full ctx of one person's box (stateOf), given the event's `scanned` once */
  function ctxFor(all, ev, uid, ctx, scanned) {
    return Object.assign(baseCtx(ctx, ev, uid), {
      scanned: scanned === undefined ? isScanned(ev, all, ctx) : scanned,
      summaryDaily: !!(ctx && ctx.summaryDaily && ctx.summaryDaily(uid))
    });
  }

  /* the user ids whose box `key` is running on this event */
  function running(all, ev, key, ctx) {
    if (!ev || !byKey[key]) return [];
    const rows = rowsOf(all, ev.key).filter(r => r.features && r.features[key]);
    if (!rows.length) return [];
    const scanned = byKey[key].waits ? isScanned(ev, all, ctx) : true;
    return rows.filter(r => stateOf(key, ctxFor(all, ev, r.userId, ctx, scanned)).state === 'running').map(r => r.userId);
  }

  /* the event keys with at least one running Watch seats */
  function sweptKeys(all, events, ctx) {
    const evs = Array.isArray(events) ? events : Object.values(events || {});
    const keys = new Set(listOf(all).filter(r => r && r.features && r.features.seats).map(r => r.eventKey));
    return evs.filter(ev => ev && keys.has(ev.key) && watchers(all, ev, ctx).length > 0).map(ev => ev.key);
  }

  /* One person's whole checklist on an event, for the popup, the drawer and
   * the app: { mine: { [key]: { ticked, state, text, fix } }, numbers,
   *   others: { [key]: [names] }, who: the event's Features line, any }
   * names: userId -> display name */
  function viewOf(all, ev, me, ctx, names) {
    const row = rowOf(all, me, ev.key) || normalize({ userId: me, eventKey: ev.key });
    const scanned = isScanned(ev, all, ctx);
    const c = ctxFor(all, ev, me, ctx, scanned);
    const mine = {};
    for (const f of FEATURES) mine[f.key] = Object.assign({ ticked: !!row.features[f.key] }, stateOf(f.key, c));
    const others = {};
    const nameOf = uid => (names ? names(uid) : '') || 'a teammate';
    for (const r of rowsOf(all, ev.key)) {
      if (r.userId === me) continue;
      for (const k of KEYS) if (r.features[k]) (others[k] = others[k] || []).push(nameOf(r.userId));
    }
    for (const k of Object.keys(others)) others[k].sort((a, b) => a.localeCompare(b));
    return { mine, numbers: Object.assign({}, row.numbers), others, who: whoLine(all, ev, names, me), any: anyTicked(row), scanned };
  }

  /* Requests an hour that sweeping costs, per site, for the load line:
   * eBileta (and Kosovo) 1 per sector not sold out, Posttick 2.5, eFinity 1
   * per sweep. sweeps: { <event key>: minutes }
   * -> { events, perHour: { [site]: n }, text } */
  const COST = { ebileta: 1, 'ebileta-ks': 1, posttick: 2.5 };
  function loadOf(events, sweeps) {
    const evs = Array.isArray(events) ? events : Object.values(events || {});
    const perHour = {};
    let n = 0;
    for (const ev of evs) {
      const mins = Number(sweeps && sweeps[ev && ev.key]) || 0;
      if (!ev || !ev.site || !(mins > 0)) continue;
      n++;
      const open = (ev.sectors || []).filter(s => ((s && s.meta) || {}).status !== 'soldout').length;
      const per = ev.site === 'efinity' ? 1 : open * (COST[ev.site] !== undefined ? COST[ev.site] : 1);
      perHour[ev.site] = (perHour[ev.site] || 0) + per * 60 / mins;
    }
    for (const k of Object.keys(perHour)) perHour[k] = Math.round(perHour[k]);
    const labelOf = id => (SK.site && SK.site(id) && SK.site(id).label) || id;
    const parts = Object.keys(perHour).sort().map(k => `${perHour[k].toLocaleString('en')} ${labelOf(k)}`);
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
    const text = n ? `The team sweeps ${n} ${n === 1 ? 'event' : 'events'}: about ${list} requests an hour.` : 'The team sweeps no event now.';
    return { events: n, perHour, text };
  }

  /* The linked viagogo and StubHub events whose newest stored scan is
   * STALE_MS old or more, or that have none (docs/plans/stubhub.md I3).
   * latest: { <latestKey>: { at, by } }
   * -> [{ market, vgEventId, at, by }] (at 0: never stored) */
  function staleOf(ev, latest, now) {
    const t = now === undefined ? Date.now() : now;
    const out = [];
    for (const { market, id } of marketIds(ev)) {
      const x = (latest || {})[latestKey(market, id)];
      const at = x ? Number(x.at) || 0 : 0;
      if (!at || t - at >= STALE_MS) out.push({ market, vgEventId: id, at, by: (x && x.by) || '' });
    }
    return out;
  }

  /* the same viewer (decision 12.1): signed out against signed out in the
   * same currency, or signed in by the same person in the same currency.
   * StubHub shows everyone the same price: any two of its scans in the same
   * currency (phase 5). */
  function sameViewer(a, b) {
    if (!a || !b) return false;
    if (String(a.currency || '') !== String(b.currency || '')) return false;
    if (a.market === 'stubhub' || b.market === 'stubhub') return a.market === b.market;
    if (!!a.signedIn !== !!b.signedIn) return false;
    return !a.signedIn || (!!a.userId && a.userId === b.userId);
  }

  /* What a newly stored scan says, for the two market pushes.
   * scan: { signedIn, userId, currency, summary } (summary.delta from the
   * stored scan before it); prev: { signedIn, userId, currency } of that one.
   * scan.market / prev.market: viagogo when missing.
   * -> { market, sold, value, from, currency, moved: [{ k, label, from, to, pct }] }
   * sold: tickets on listings that went + tickets fewer on listings that
   * stayed. moved: sections with listings in both whose cheapest moved
   * numbers.vgPricePct % or more, only against the same viewer. */
  function marketMoves(scan, prev, numbers) {
    const sum = scan && scan.summary;
    const d = sum && sum.delta;
    const currency = (scan && scan.currency) || '';
    const market = scan && scan.market === 'stubhub' ? 'stubhub' : 'viagogo';
    if (!d) return { market, sold: 0, value: 0, from: 0, currency, moved: [] };
    const gone = d.gone || {}, less = d.less || {};
    const sold = (Number(gone.tickets) || 0) + (Number(less.tickets) || 0);
    const value = r2((Number(gone.value) || 0) + (Number(less.value) || 0));
    const moved = [];
    const viewer = x => x && Object.assign({}, x, { market: x.market === 'stubhub' ? 'stubhub' : 'viagogo' });
    if (sameViewer(viewer(scan), viewer(prev))) {
      const pct = cleanNumber('vgPricePct', numbers && numbers.vgPricePct) / 100;
      for (const [k, x] of Object.entries(d.sections || {})) {
        if (!x || !Array.isArray(x.min)) continue;
        const a = Number(x.min[0]), b = Number(x.min[1]);
        if (!(a > 0) || !(b > 0)) continue;
        const p = (b - a) / a;
        if (Math.abs(p) < pct - 1e-9) continue;
        moved.push({ k, label: ((sum.sections || {})[k] || {}).label || k, from: a, to: b, pct: Math.round(p * 100) });
      }
      moved.sort((x, y) => Math.abs(y.pct) - Math.abs(x.pct) || x.label.localeCompare(y.label, 'en', { numeric: true }));
    }
    return { market, sold, value, from: Number(d.from) || 0, currency, moved };
  }

  /* ---------------- texts --------------------------------------------- */

  /* a platform's section by its short name (docs/plans/sector-short-names.md) */
  const shortSec = s => (s ? (SK.names && SK.names.shortOf ? SK.names.shortOf(s) : '') || String(s) : '');
  const nameOfEv = ev => (ev ? ((SK.util && SK.util.eventInfo ? SK.util.eventInfo(ev).name : '') || ev.title || ev.key) : '?');
  const tagOf = ev => (ev ? `${ev.num ? `[${ev.num}] ` : ''}${nameOfEv(ev)}` : '?');
  const money = (n, cur) => (SK.profit && SK.profit.formatMoney ? SK.profit.formatMoney(n, cur || 'USD') : `${n} ${cur || ''}`.trim());
  const at = ts => (SK.util && SK.util.fmtAt ? SK.util.fmtAt(ts) : new Date(ts).toISOString().slice(11, 16));
  const hoursSince = (ts, now) => Math.max(1, Math.floor(((now === undefined ? Date.now() : now) - ts) / 3600e3));

  /* the daily summary's line: "[12] Albania vs Serbia · 31 sectors on sale ·
   * 1,240 free · scanned 14:05". scanMeta: { <sector>: { at, summary } }.
   * bare: without the event (under its name, where it has requests too) */
  function summaryLine(ev, scanMeta, bare) {
    let open = 0, free = 0, last = 0;
    for (const x of Object.values(scanMeta || {})) {
      const s = x && x.summary;
      if (x && x.at > last) last = x.at;
      if (!s || s.unmapped) continue;
      const n = Number(s.available) || 0;
      if (n > 0) { open++; free += n; }
    }
    const head = bare ? '' : `${tagOf(ev)} · `;
    if (!last) return `${head}not scanned yet`;
    return `${head}${open} ${open === 1 ? 'sector' : 'sectors'} on sale · ${free.toLocaleString('en')} free · scanned ${at(last)}`;
  }

  /* The event's line with everyone's ticks: "Features: Watch seats — you, Ana ·
   * Last sale — Aldo"; with only your own: "Features: Watch seats, Last sale".
   * '' when nobody ticked anything. names: userId -> display name */
  function whoLine(all, ev, names, me) {
    const rows = rowsOf(all, ev && ev.key);
    const per = [];
    let othersToo = false;
    for (const f of FEATURES) {
      const who = rows.filter(r => r.features && r.features[f.key]).map(r => r.userId);
      if (!who.length) continue;
      if (who.some(u => u !== me)) othersToo = true;
      per.push({ f, who });
    }
    if (!per.length) return '';
    if (!othersToo) return `Features: ${per.map(x => x.f.label).join(', ')}`;
    const nameOf = uid => (uid === me ? 'you' : ((names ? names(uid) : '') || 'a teammate'));
    const sorted = who => who.map(nameOf).sort((a, b) => (a === 'you' ? -1 : b === 'you' ? 1 : a.localeCompare(b)));
    return `Features: ${per.map(x => `${x.f.label} — ${sorted(x.who).join(', ')}`).join(' · ')}`;
  }

  /* "Albania vs Serbia · Sat 26 Sep · just sold · GA · 3 tickets · $82.24
   * ($27.41 each)": the event by its name and day, with no #number, and the
   * section by its short name (owner 2026-12-11; docs/plans/sector-short-names.md) */
  function lastSaleText(sale, ev, now) {
    const total = Number(sale && sale.price);
    const n = Number(sale && sale.tickets) || 0;
    const cur = (sale && sale.currency) || 'USD';
    const info = ev && SK.util && SK.util.eventInfo ? SK.util.eventInfo(ev) : {};
    const day = info.date && SK.lastSales && SK.lastSales.eventDay ? SK.lastSales.eventDay(info.date, now) : '';
    const parts = [nameOfEv(ev)].concat(day ? [day] : [], ['just sold']);
    if (sale && sale.section) parts.push(shortSec(sale.section));
    if (n > 0) parts.push(`${n} ${n === 1 ? 'ticket' : 'tickets'}`);
    if (total > 0) parts.push(n > 1 ? `${money(total, cur)} (${money(r2(total / n), cur)} each)` : money(total, cur));
    return parts.join(' · ');
  }

  /* "[12] Albania vs Serbia · ~7 tickets gone since 14:05 (≈$540)"; on
   * StubHub (I2): "[12] Albania vs Serbia · StubHub · 6 tickets removed since 14:05" */
  function salesText(ev, moves, fromAt) {
    const since = fromAt || (moves && moves.from);
    const word = n => `${n} ${n === 1 ? 'ticket' : 'tickets'}`;
    if (moves && moves.market === 'stubhub') return `${tagOf(ev)} · StubHub · ${word(moves.sold)} removed${since ? ` since ${at(since)}` : ''}`;
    const value = moves && moves.value > 0 ? ` (≈${money(Math.round(moves.value), moves.currency)})` : '';
    return `${tagOf(ev)} · ~${word(moves.sold)} gone${since ? ` since ${at(since)}` : ''}${value}`;
  }

  /* "[12] Albania vs Serbia · cheapest moved: E106 $80 → $64 (−20%), W101 $40 → $46 (+15%)";
   * on StubHub "[12] Albania vs Serbia · StubHub · cheapest moved: …" */
  function priceText(ev, moves) {
    const cur = moves && moves.currency;
    const one = x => `${shortSec(x.label)} ${money(x.from, cur)} → ${money(x.to, cur)} (${x.pct < 0 ? '−' : '+'}${Math.abs(x.pct)}%)`;
    const list = moves.moved.slice(0, 6).map(one).join(', ') + (moves.moved.length > 6 ? ` +${moves.moved.length - 6} more` : '');
    return `${tagOf(ev)}${moves.market === 'stubhub' ? ' · StubHub' : ''} · cheapest moved: ${list}`;
  }

  /* the platform's event, named only when the event links more than one of
   * that platform: "viagogo", "viagogo E-123456", "StubHub", "StubHub 107524102" */
  const whereOf = (ev, market, id) => {
    const many = (market === 'stubhub' ? shIds(ev) : vgIds(ev)).length > 1;
    return many ? `${platformOf(market)} ${idText(market, id)}` : platformOf(market);
  };

  /* the push: "[12] Albania vs Serbia · viagogo not scanned for 3 h · open it to scan"
   * (market: 'stubhub' for a StubHub event; viagogo when missing) */
  function staleText(ev, vgEventId, last, now, market) {
    const how = last ? `not scanned for ${hoursSince(last, now)} h` : 'never scanned';
    return `${tagOf(ev)} · ${whereOf(ev, market, vgEventId)} ${how} · open it to scan`;
  }

  /* a row of "Not scanned lately": "[12] Albania vs Serbia · viagogo E-123456 ·
   * last stored 5 h ago by Ana's PC" ("StubHub 107524102" for StubHub's) */
  function staleRowText(ev, row, now) {
    const when = row.at ? `last stored ${hoursSince(row.at, now)} h ago${row.by ? ` by ${row.by}` : ''}` : 'never stored';
    return `${tagOf(ev)} · ${platformOf(row.market)} ${idText(row.market, row.vgEventId)} · ${when}`;
  }

  /* The daily summary's and the phone's "events" line about the event's
   * marketplaces (I5): "market: viagogo scanned 2 h ago · StubHub not stored".
   * '' when it links neither. latest: { <latestKey>: { at } } */
  function marketLine(ev, latest, now) {
    const list = marketIds(ev);
    if (!list.length) return '';
    const t = now === undefined ? Date.now() : now;
    const ago = ts => {
      const mins = Math.max(0, Math.round((t - ts) / 60000));
      return mins < 60 ? `${mins} min ago` : mins < 48 * 60 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} d ago`;
    };
    return 'market: ' + list.map(({ market, id }) => {
      const x = (latest || {})[latestKey(market, id)];
      const ts = x ? Number(x.at) || 0 : 0;
      return `${whereOf(ev, market, id)} ${ts ? `scanned ${ago(ts)}` : 'not stored'}`;
    }).join(' · ');
  }

  SK.features = {
    FEATURES, GROUPS, KEYS, NUMBERS, STALE_MS, NOTE, featureOf, cleanNumber, numberError, normalize, toRow, rowKey,
    rowsOf, rowOf, anyTicked, vgIds, shIds, marketIds, latestKey, platformOf, leftOutOf, ended, sweepMinutes, stateOf, watchers, isScanned, running, sweptKeys,
    viewOf, loadOf, staleOf, sameViewer, marketMoves, tagOf, summaryLine, whoLine, lastSaleText, salesText, priceText,
    staleText, staleRowText, marketLine
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
