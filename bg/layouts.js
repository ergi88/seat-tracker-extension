/* ------------------------------------------------------------------
 * Seat Tracker - the marketplaces' layouts (service worker)
 *
 * docs/plans/listing-scans.md D30, D31, T1, T2, T6, T9. A layout is the set
 * of sections viagogo or StubHub draws for an event, each with its ID
 * (core/layouts.js). The team keeps them in platform_layouts, and which
 * layout each platform event uses in platform_event_layouts; put_layout is
 * the only writer.
 *   put        an event page this PC opened read its layout (the drawer
 *              sends it, tracked event or not): written only when it is new
 *              to this PC's copy, its sections or label changed, or the
 *              event moved to another layout (T1). A layout that reaches a
 *              venue for the first time, or changed, adds its names to the
 *              venue's section names (T6), matched by today's rules.
 *   forEvent   the layout an event uses, for the scheduled scans: this PC's
 *              copy, else fetched (T9: when needed, never in bulk)
 *   forVenue   a venue's layouts, for the venue form's Fill (D31)
 * This PC's copy is in chrome.storage.local "layouts":
 *   { layouts: { "<market>:<layoutId>": { layout, at } },
 *     events:  { "<market>:<eventId>": { layoutId, at } } }
 * the oldest dropped past 60 layouts and 3000 events. A copy older than
 * 12 hours is fetched again before a scan uses it.
 *
 * A database without the tables (schema.sql not run yet) is left alone:
 * the first refusal stops the writes until the service worker restarts.
 *
 * Uses bg/remote.js, bg/names.js (Names.afterStore) and core/layouts.js.
 * ------------------------------------------------------------------ */
'use strict';

const Layouts = (() => {
  const KEY = 'layouts';
  const MAX_LAYOUTS = 60;
  const MAX_EVENTS = 3000;
  const FRESH_MS = 12 * 3600e3;
  const mk = market => (market === 'stubhub' ? 'stubhub' : 'viagogo');
  const lk = (market, id) => `${mk(market)}:${id}`;

  let off = '';                       // why the database refused, until the worker restarts
  let chain = Promise.resolve();
  const serial = fn => (chain = chain.then(fn, fn));

  async function load() {
    const got = (await chrome.storage.local.get(KEY))[KEY] || {};
    return { layouts: got.layouts || {}, events: got.events || {} };
  }
  function trim(map, max) {
    const keys = Object.keys(map);
    if (keys.length <= max) return;
    keys.sort((a, b) => (map[a].at || 0) - (map[b].at || 0)).slice(0, keys.length - max).forEach(k => delete map[k]);
  }
  async function save(c) {
    trim(c.layouts, MAX_LAYOUTS);
    trim(c.events, MAX_EVENTS);
    await chrome.storage.local.set({ [KEY]: c });
  }

  /* a refusal that means the tables or the function are not there yet */
  const missing = e => /put_layout|platform_layouts|platform_event_layouts|PGRST202|PGRST205|42883|42P01|does not exist|schema cache/i.test(String((e && e.message) || e));

  /* the tracked event a platform event belongs to, if any */
  function eventOf(m, market, eventId, eventKey) {
    return SK.viagogo.eventOfVg(m.events, eventId, mk(market)) || (eventKey ? m.events[eventKey] || null : null);
  }

  /* The drawer read a page's layout.
   * msg: { market, eventId, layout (as SK.stubhub / SK.viagogo readLayout
   * gives it), eventKey (the drawer's tracked event, if any) }
   * -> { layout (cleaned), sent, answer, names } | { layout: null } */
  async function put(m, msg) {
    const market = mk(msg && msg.market);
    const eventId = String((msg && msg.eventId) || '');
    const layout = SK.layouts.clean(Object.assign({}, (msg && msg.layout) || {}, { market }));
    if (!layout || !/^\d{5,}$/.test(eventId)) return { layout: null, sent: false };
    const c = await load();
    const had = c.layouts[lk(market, layout.layoutId)];
    const evHad = c.events[lk(market, eventId)];
    const now = Date.now();
    const ev = eventOf(m, market, eventId, msg && msg.eventKey);
    const venueId = ev && ev.venueId ? ev.venueId : null;
    const same = had && had.layout && had.layout.sig === layout.sig && evHad && evHad.layoutId === layout.layoutId
      && (!venueId || had.layout.venueId);
    if (same || off || !m || !m.meId) {
      if (same) { had.at = now; evHad.at = now; await save(c); }
      return { layout: Object.assign({}, layout, { venueId: had && had.layout ? had.layout.venueId || null : null }), sent: false, why: same ? 'same' : off || 'signed-out' };
    }
    let answer;
    try {
      answer = await Remote.putLayout(market, eventId, SK.layouts.toArg(layout), venueId);
    } catch (e) {
      if (missing(e)) off = 'run supabase/schema.sql first: the layout tables are not there yet';
      return { layout, sent: false, why: e.message };
    }
    const kept = Object.assign({}, layout, { venueId: (answer && answer.venue_id) || null });
    c.layouts[lk(market, layout.layoutId)] = { layout: kept, at: now };
    c.events[lk(market, eventId)] = { layoutId: layout.layoutId, at: now };
    await save(c);
    /* T6: names a venue's list doesn't have yet, from a layout new to it or changed */
    let names = null;
    if (ev && answer && (answer.layout !== 'same' || answer.venue === 'set')) {
      const seen = layout.sections.map(([, label]) => ({ label }));
      names = await Names.afterStore(m, ev, null, seen, market).catch(e => { console.warn('[seat-tracker] layout names:', e.message); return null; });
    }
    return { layout: kept, sent: true, answer, names };
  }

  /* -> the layout, from this PC's copy while fresh, else from the team's;
   * null when nobody has read it yet */
  async function get(market, layoutId, opts) {
    const c = await load();
    const k = lk(market, layoutId);
    const had = c.layouts[k];
    if (had && had.layout && !(opts && opts.fresh && Date.now() - (had.at || 0) > FRESH_MS)) return had.layout;
    let layout = null;
    try { layout = await Remote.fetchLayout(market, layoutId); } catch (e) { return had ? had.layout : null; }
    if (!layout) return had ? had.layout : null;
    c.layouts[k] = { layout, at: Date.now() };
    await save(c);
    return layout;
  }

  /* the layout a platform's event uses -> layout | null */
  async function forEvent(market, eventId) {
    const c = await load();
    const k = lk(market, eventId);
    let ref = c.events[k];
    if (!ref || Date.now() - (ref.at || 0) > FRESH_MS) {
      let got = null;
      try { got = await Remote.eventLayout(market, eventId); } catch (e) { got = null; }
      if (got) {
        ref = { layoutId: got.layoutId, at: Date.now() };
        c.events[k] = ref;
        await save(c);
      }
    }
    return ref ? get(market, ref.layoutId, { fresh: true }) : null;
  }

  /* a venue's layouts, both platforms (the venue form's Fill) */
  async function forVenue(venueId) {
    return Remote.venueLayouts(venueId);
  }

  return {
    put: (m, msg) => serial(() => put(m, msg)),
    get: (market, id, opts) => serial(() => get(market, id, opts)),
    forEvent: (market, id) => serial(() => forEvent(market, id)),
    forVenue
  };
})();
