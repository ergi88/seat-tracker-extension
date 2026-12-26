/* ------------------------------------------------------------------
 * Seat Tracker - viagogo event pages (www.viagogo.com/…/E-<id>)
 *
 * A drawer at the bottom of every event page, tracked or not. "Scan" presses
 * viagogo's "Show more" until it is gone, then reads every listing of the
 * list and sorts them into their sections. Each section is ranked by
 * viagogo's display price, with your listings, the gap to the cheapest and
 * graphs.
 *
 * What was read lives in sessionStorage, and a page refresh starts from
 * nothing. Stored scans are the team's (Supabase vg_scans,
 * docs/plans/team-scans.md). Listing scans (docs/plans/listing-scans.md):
 * a scan covers a scope, picked next to Scan (Everything, Sectors with
 * listings, Tribunes with listings, picked sectors); a scoped one opens the
 * page filtered on the scope's sections first and starts there (D29), or
 * reads the whole list and keeps the scope's rows (T8). Every complete scan
 * pressed by hand is stored (afterScan). Scheduled scans run in a background
 * tab the service worker opens (bg/listscan.js): the drawer there loads the
 * list one step at a time as the worker paces it, stores the scan and says
 * how it went (runJob). Every page load sends the page's section layout to
 * the team (sendLayout).
 *
 * The page, as captured on 2026-09-17: the map is WebGL (nothing readable);
 * listing rows carry the data (data-listing-id, data-feature-id
 * "<zone>_<sprite>", data-price); "Show more" appends rows and leaves the page
 * when all are loaded. With a section picked on the map the same list shows
 * only that section, so the scan waits for no section to be picked.
 * The only things this script ever does on viagogo: click "Show more", and
 * open the event's page filtered on a scan's sections (or without them).
 *
 * StubHub (docs/plans/stubhub.md phase 2): the same drawer on stubhub.ie
 * event pages, once this PC pressed Turn on StubHub (bg/stubhub.js registers
 * this file there). PL below is the platform: how the page is read, the
 * event's number, the words. StubHub's list has no "Show more": it loads 20
 * more when scrolled to its end, so a scan scrolls StubHub's own list and
 * reads the listings the page gets (content/sites/stubhub-page.js posts them;
 * the first 20 are in the page's state; core/stubhub.js reads both). Only
 * StubHub's prices without fees are stored: with the fees switch on, the
 * scan stops and the page can be opened without them. No Last sales tab, no
 * signed-out compare, no calculator there; vanished listings are "removed".
 * The only things this script does on StubHub: scroll its list (with the
 * scroll events a hidden tab needs, T11), and open the page without fees or
 * filtered on a scan's sections.
 *
 *
 *
 *
 * ------------------------------------------------------------------ */
(function () {
  "use strict";
  const SK = globalThis.SK;
  if (!SK || !SK.ui || !SK.viagogo || !SK.market || !SK.profit || !SK.team || !SK.face) return;
  const ui = SK.ui,
    VG = SK.viagogo,
    M = SK.market,
    T = SK.team,
    P = SK.profit,
    F = SK.face,
    U = SK.util;

  /* ---------------- the platform (viagogo or StubHub) ----------------- */
  const SH = SK.stubhub;
  const ON_SH = !!SH && SH.isHost(location);
  const MARKET = ON_SH ? "stubhub" : "viagogo";
  const PL_NAME = ON_SH ? "StubHub" : "viagogo";
  /* StubHub's listings as the page got them: { <start>: page } (core/stubhub.js) */
  const sh = { pages: {}, state: null };
  const shReach = () => Object.values(sh.pages).reduce((n, p) => Math.max(n, p.start + p.list.length), 0);
  const shFees = () => SH.feesOn(document, location, sh.state);
  const PL = ON_SH
    ? {
        isEventPage: (loc) => SH.isEventPage(loc),
        eventIdOf: (loc) => SH.eventIdOf(loc),
        readEventInfo: () => SH.readEventInfo(document, sh.state),
        rowCount: () => Math.max(SH.readRows(sh.pages).length, SH.rowCount(document)),
        sig: () => `${shReach()}|${SH.rowCount(document)}|${SH.firstRowSig(document)}`,
        readRows: () => SH.readRows(sh.pages),
        listFooter: () => { const f = SH.listFooter(sh.pages); return f ? { shown: f.shown, total: f.total } : null; },
        /* the address's filters, and the fees switch on (or not known) */
        listFilters: (loc) => SH.listFilters(loc).concat(loc === location && shFees() !== false ? [{ key: "fees", value: "on" }] : []),
        readSections: () => SH.readSections(sh.state, sh.pages),
        /* the event's layout (docs/plans/listing-scans.md D30): its venue configuration */
        readLayout: () => SH.readLayout(sh.state),
        botPage: () => SH.isBotPage(document),
        /* T10: the page says it has no listing (not merely none loaded) */
        saysNone: () => !!(sh.state && sh.state.listings && Number(sh.state.listings.totalListings) === 0),
        sellUrl: () => SH.sellUrl(eventId),
      }
    : {
        isEventPage: (loc) => VG.isEventPage(loc),
        eventIdOf: (loc) => VG.eventIdOf(loc),
        readEventInfo: () => VG.readEventInfo(document),
        rowCount: () => VG.rowCount(document),
        sig: () => `${VG.rowCount(document)}|${VG.firstRowSig(document)}|${VG.showMoreButton(document) ? 1 : 0}|${JSON.stringify(VG.listFooter(document))}`,
        readRows: () => VG.readRows(document),
        listFooter: () => VG.listFooter(document),
        listFilters: (loc) => VG.listFilters(loc),
        readSections: () => VG.readSections(document),
        /* the map's sections and its number (T3) */
        readLayout: () => VG.readLayout(document),
        botPage: () => false,
        saysNone: () => { const f = VG.listFooter(document); return !!f && f.total === 0; },
        sellUrl: () => (SK.lastSales && SK.lastSales.sellUrl(eventId)) || "",
      };

  /* StubHub: the state's first 20, then each page the list loads (posted by
   * content/sites/stubhub-page.js; a list loaded again from its start, after
   * a filter or the fees switch, replaces what was there) */
  function shReset() {
    sh.state = SH.stateOf(document);
    sh.pages = {};
    const first = SH.firstPage(sh.state);
    if (first) sh.pages[first.start] = first;
  }
  if (ON_SH) {
    window.addEventListener("message", (e) => {
      const d = e.data;
      if (e.source !== window || !d || d.source !== SH.SOURCE || d.kind !== "page" || !d.page) return;
      if (d.page.event && eventId && String(d.page.event) !== eventId) return;
      const p = SH.pageOf(d.page, d.page.start);
      if (!p) return;
      if (p.start === 0) sh.pages = {};
      sh.pages[p.start] = p;
    });
  }

  const PAUSE = 600; // between clicks on "Show more" (scrolls on StubHub), plus up to 0.3 s
  const SCAN_CAP = 20 * 60000;
  const PAGE_CAP = 400;
  const STALE = 30 * 60000;
  const STORE_PREFIX = "seat-tracker:vg-event:";

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pause = () => sleep(PAUSE + Math.round(Math.random() * 300));
  const rowCount = () => PL.rowCount();

  /* ---------------- sessionStorage ----------------------------------- */

  const ss = {
    get(k) {
      try {
        return JSON.parse(sessionStorage.getItem(k) || "null");
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        sessionStorage.setItem(k, JSON.stringify(v));
      } catch (e) {
        /* full or blocked: the drawer still has it in memory */
      }
    },
    clearStores() {
      try {
        for (const k of Object.keys(sessionStorage))
          if (k.startsWith(STORE_PREFIX)) sessionStorage.removeItem(k);
      } catch (e) {
        /* blocked */
      }
    },
  };

  /* every load of the page, a refresh included, starts from nothing */
  ss.clearStores();

  let eventId = "";
  let store = null;
  let info = { name: "", start: "", venue: "" };
  let state = null;
  let scanning = null;
  let notice = null;
  let host = null,
    app = null;
  const view = { open: false, height: 340, onlyMine: false, instant: false, sort: "section", layout: "sections", qty: 0, price: 0, q: "", closed: [], tab: "listings", stands: [], diffKind: "all", diffOnly: true, priceCur: "", plat: "all", chOther: false, minScore: 0 };

  /* ---------------- the other platform (docs/plans/stubhub.md phase 3) --
   * The event's other platform: StubHub on a viagogo page, viagogo on a
   * StubHub one, through the event's links only (exact, C1). Its stored scans
   * (newest first, without rows) and the rows of the newest two, fetched
   * once each: Listings shows this page's scan and the other's newest as one
   * list (core/market.js mergeScans), Changes can show the other's. */
  const OTHER = ON_SH ? "viagogo" : "stubhub";
  const OTHER_NAME = M.marketLabel(OTHER);
  let other = { id: "", list: [], full: {}, asked: new Set(), at: 0, problem: "" };
  let chMarket = MARKET; // whose words the Changes tables use
  const expanded = new Set();
  const faceExpanded = new Set(); // sections opened in the Face value tab

  const storeKey = () => STORE_PREFIX + eventId;
  const save = () => ss.set(storeKey(), store);

  function loadEvent() {
    eventId = PL.eventIdOf(location);
    if (ON_SH) shReset();
    store = (eventId && ss.get(storeKey())) || M.emptyStore(eventId, MARKET);
    info = PL.readEventInfo();
    expanded.clear();
    faceExpanded.clear();
    loadConfirms();
    pasteOpen = false;
    saved = [];
    pageLayout = null;
    layoutSig = "";
    layoutSends = 0;
    layoutTries = 0;
    pickOpen = false;
    pickEl = null;
    pickCodes = new Set();
    scopePick = "";
    scopeSelEl = null;
    diffPick = null;
    diffAll = false;
    rowsAsked.clear();
    rowsProblem = "";
    diffOpen.clear();
    priceDrafts.clear();
    loadSaved();
  }

  function note(text, isError) {
    notice = { text, isError, at: Date.now() };
    render();
    setTimeout(() => {
      if (notice && Date.now() - notice.at >= 8000) {
        notice = null;
        render();
      }
    }, 8100);
  }

  /* A platform's section name as it is shown (docs/plans/sector-short-names.md
   * S7): its short name ("Section 104" -> "104"), the name itself as the
   * tooltip. shown: shownNames of the list it is in, where two names with
   * one short name each say which, "GA (Floor General Admission)" (Q1). */
  const shownNames = (labels) => {
    const list = (labels || []).map((l) => String(l || ""));
    const d = SK.layouts.displayAll(list);
    return new Map(list.map((l, i) => [l, d[i]]));
  };
  function secName(label, shown, tag) {
    const raw = String(label || "");
    const d = (shown && shown.get(raw)) || SK.layouts.display(raw);
    const n = ui.el(tag || "b", null, d.text || raw);
    if (d.title) n.title = d.title;
    return n;
  }

  /* ---------------- scanning ----------------------------------------- */

  async function waitFor(test, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (test()) return true;
      await sleep(100);
    }
    return !!test();
  }

  /* until the list has not changed for 600 ms (at most 10 s) */
  async function settle() {
    let sig = null,
      since = Date.now();
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      const now = PL.sig();
      if (now !== sig) {
        sig = now;
        since = Date.now();
      } else if (Date.now() - since >= 600) return;
      await sleep(100);
    }
  }

  /* StubHub: whatever scrolls the list (StubHub gives the list and its box
   * the same class): every scrolling box around the last row, to its end;
   * marker (a second try) also brings the "loading" marker into view. Then
   * a scroll event on each box, on window and on document (T11: a hidden
   * tab runs no rendering steps, so StubHub's loader hears nothing else;
   * in a tab in front it does no harm). */
  function shScrollEnd(marker) {
    const rows = document.querySelectorAll("li.RoyalTicketListPanel");
    const seen = new Set();
    for (let el = rows.length ? rows[rows.length - 1].parentElement : null; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { el.scrollTop = el.scrollHeight; seen.add(el); }
    }
    const box = SH.listBox(document);
    if (box && !seen.has(box)) box.scrollTop = box.scrollHeight;
    const end = SH.loader(document);
    if (end && (marker || !seen.size)) end.scrollIntoView({ block: "nearest" });
    if (box) seen.add(box);
    for (const el of seen) el.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("scroll"));
    document.dispatchEvent(new Event("scroll"));
  }

  /* StubHub: scroll its list to the end until the pages reach the last
   * listing -> true when every listing was loaded */
  async function expandStubHub(run) {
    for (let page = 0; page < PAGE_CAP; page++) {
      if (run.stop || Date.now() > run.until) return false;
      const f = SH.listFooter(sh.pages);
      if (f && f.covered) return true;
      if (SH.isBotPage(document)) { run.bot = true; botSeen(); return false; }
      const reach = shReach();
      shScrollEnd(false);
      let grew = await waitFor(() => shReach() > reach || !!(SH.listFooter(sh.pages) || {}).covered, 8000);
      if (!grew) {
        shScrollEnd(true);
        grew = await waitFor(() => shReach() > reach || !!(SH.listFooter(sh.pages) || {}).covered, 6000);
      }
      run.pages++;
      run.rows = rowCount();
      render();
      if (!grew) return !!(SH.listFooter(sh.pages) || {}).covered; // StubHub stopped answering
      await pause();
    }
    return !!(SH.listFooter(sh.pages) || {}).covered;
  }

  /* click "Show more" until it is gone -> true when every listing was loaded */
  async function expandAll(run) {
    if (ON_SH) return expandStubHub(run);
    for (let page = 0; page < PAGE_CAP; page++) {
      if (run.stop || Date.now() > run.until) return false;
      const button = VG.showMoreButton(document);
      if (!button) return true;
      const before = rowCount();
      button.click();
      const grew = await waitFor(
        () => rowCount() > before || !VG.showMoreButton(document),
        8000,
      );
      await settle();
      run.pages++;
      run.rows = rowCount();
      render();
      if (!grew && VG.showMoreButton(document)) return false; // viagogo stopped answering
      await pause();
    }
    return !VG.showMoreButton(document);
  }

  /* A scan of what the page shows. opts:
   *   scope     what it covers ({ kind, codes, ids }, SK.listScan.scopeRecord),
   *             null for Everything. Rows outside it are dropped before
   *             anything is kept: viagogo's own listings pinned in from
   *             other sections, and everything else after a load of the
   *             whole list (T8)
   *   filtered  the page is filtered on the scope's sections (D29, D32)
   *   problem   why it is not (SK.layouts.filterProblem's reason, T8)
   *   job       scheduled mode: the service worker's job. It paces the
   *             loading one step at a time (T12): nothing waits on the
   *             page's own timers
   * -> the run, or null while another runs */
  async function startScan(opts) {
    opts = opts || {};
    if (scanning) return null;
    const run = {
      pages: 0,
      rows: rowCount(),
      stop: false,
      startedAt: Date.now(),
      until: Date.now() + SCAN_CAP,
      search: location.search, // the platform's filters when it started (checked again at the end)
      fees: ON_SH ? shFees() : null, // StubHub's fees switch when it started
      scope: opts.scope || null,
      filtered: !!(opts.scope && opts.filtered),
      problem: opts.scope ? opts.problem || "" : "",
      ids: SK.layouts.filterOf(MARKET, location).ids, // the sections in the address when it started
      job: opts.job || null,
      loaded: 0,
      kept: 0,
      gate: null,
      bot: false,
      why: "",
    };
    scanning = run;
    render();
    /* by hand, signed in, on a page whose scan can be stored (no other
     * filter, no StubHub fees): the event is this PC's while it scans, so
     * no scheduled scan opens it elsewhere meanwhile (bg/scandays.js gate);
     * the scan is stored either way */
    const storable = !SK.layouts.filterOf(MARKET, location).other && !(ON_SH && shFees() !== false);
    if (!run.job && signedIn() && storable) run.gate = claimEvent(eventId);
    let done = "";
    try {
      if (!run.job) await settle();
      const complete = run.job ? await pacedLoad(run) : await expandAll(run);
      const all = PL.readRows();
      /* a price watch round hands every row read back to the worker */
      if (run.job && run.job.kind === "watch") run.rowsRead = all;
      const ev = run.job ? jobEvent(run.job) : signedIn() ? trackedEvent() : null;
      const rows = run.scope ? all.filter((r) => SK.listScan.inScope(rowKey(r), run.scope, ev, MARKET)) : all;
      run.loaded = all.length;
      run.kept = rows.length;
      const scan = M.putAll(
        store,
        rows,
        complete && !run.stop,
        Date.now(),
        !run.scope || run.filtered ? PL.listFooter() : null,
      );
      /* the platform's other filters on, at the start or the end: not what the scope says */
      scan.filtered = filtersOn(run).length > 0;
      scan.scope = run.scope;
      scan.how = run.scope ? { filtered: run.filtered, problem: run.problem, loaded: run.loaded, kept: run.kept } : null;
      /* D33: StubHub's own figures for every section, the ones outside the scope too */
      if (ON_SH && run.scope) {
        const st = SH.sectionStatsOf(sh.state);
        if (st) scan.sectionStats = st;
      }
      /* T10: nothing read counts only when the page says it has nothing, or
       * a whole list was read and none of it is in the scope */
      scan.none = !rows.length && (PL.saysNone() || (!!run.scope && !run.filtered && all.length > 0));
      /* StubHub: who looked (your own listings are marked only signed in) */
      if (ON_SH) scan.signedIn = SH.signedIn(document) === true;
      save();
      expanded.clear();
      /* signed in: hand your sections on to the other pages by itself */
      if (!ON_SH && ownSeen()) publishCompare(true);
      const what = `${U.plural(scan.listings, "listing")} in ${U.plural(Object.keys(store.sections).length, "section")}`;
      /* a partial scan is never stored (D11): signed in, the note says so */
      const kept = signedIn() ? " Not stored: only a complete scan is." : "";
      if (run.stop) note(`Stopped — partly read: ${what}.${kept}`);
      else if (run.bot) note(`${PL_NAME} showed its robot check — partly read: ${what}.${kept}`, true);
      else if (!complete && ON_SH && SH.rowCount(document) > shReach())
        note(`Stopped — partly read: ${what}. The page loaded listings Seat Tracker did not see: reload the page and scan again.`, true);
      else if (!complete)
        note(`${ON_SH ? "Stopped: StubHub stopped loading more" : "Stopped at the safety limit"} — partly read: ${what}.${kept}`, true);
      else {
        done = `Scanned${run.scope ? ` (${SK.listScan.scopeText(run.scope)})` : ""}: ${what}.`;
        note(done);
      }
    } catch (e) {
      run.why = String(e.message || e);
      note(e.message, true);
    }
    scanning = null;
    render();
    if (run.job) await jobFinish(run);
    else afterScan(done, run);
    return run;
  }

  /* this PC's hold on an event for the team (bg/scandays.js hold):
   * until null lets go; a time keeps it until then */
  function holdEvent(id, until) {
    return ui.send("vgScanHold", { vgEventId: id, until, market: MARKET }).catch(() => {});
  }

  /* the event's hold while a scan by hand runs (bg/scandays.js gate: no
   * other PC holds it) -> a promise of whether this PC got it */
  function claimEvent(id) {
    return ui.send("vgScanGate", { vgEventId: id, market: MARKET }).then((g) => {
      if (g && Array.isArray(g.list) && id === eventId) takeList(g.list);
      return !!(g && g.go);
    }, () => false);
  }

  /* A scan by hand, once it is over: every complete one is stored for the
   * team (D11), unless other filters were on (D20). Not awaited, so it
   * cannot hold up or fail the scan; what it did is added to the scan's
   * note. The event's hold, if this scan got it, is let go after. */
  function afterScan(done, run) {
    const id = eventId;
    const release = () => {
      if (run.gate) run.gate.then((go) => { if (go) holdEvent(id, null); });
    };
    const why = done ? whyNotStored() : null;
    if (!done || why) {
      if (why) addToNote(done, why.text, why.isError);
      return release();
    }
    storeScan(false)
      .then((said) => { if (said && said.text && id === eventId) addToNote(done, said.text, said.isError); })
      .catch(() => {})
      .then(release);
  }

  /* why the complete scan on screen is not stored, or null when it is */
  function whyNotStored() {
    const sc = store && store.scan;
    if (!sc || !sc.complete) return { text: "Not stored: only a complete scan is stored." };
    if (sc.filtered)
      return ON_SH
        ? { text: "Not stored: StubHub's filters or its fees were on. Clear them (Prices without fees) and scan again.", isError: true }
        : { text: "Not stored: viagogo's filters were on. Clear them and scan again.", isError: true };
    if (!signedIn()) return { text: "Sign in to Seat Tracker to store scans for the team." };
    if (!sc.listings && !sc.none) return { text: "Not stored: no listing was read.", isError: true };
    return null;
  }

  /* StubHub's bot page (E6): this PC's scheduled StubHub scans wait 6 h */
  let botSaid = "";
  function botSeen() {
    if (!ON_SH || botSaid === eventId) return;
    botSaid = eventId;
    ui.send("shBlocked", {}).then((r) => {
      const until = r && r.blockedUntil ? SK.util.fmtClock(r.blockedUntil) : "";
      note(`StubHub showed its robot check: this PC's scheduled StubHub scans wait${until ? ` until ${until}` : " 6 hours"}. viagogo's go on.`, true);
    }).catch(() => {});
  }

  /* StubHub with its fees switch on: the page again without fees (only
   * prices without fees are stored) */
  function openWithoutFees() {
    if (!ON_SH) return false;
    location.assign(SH.noFeesUrl(location));
    return true;
  }

  const HOUR = 3600e3;

  /* ---------------- what a scan covers (docs/plans/listing-scans.md) ----
   * The select next to Scan: the event's own default, Everything, Sectors
   * with listings, Tribunes with listings, picked sectors; untracked, only
   * Everything (D20); a page filtered on map sectors alone adds its own
   * (D32). Scan works the scope out from the page's own layout (no database
   * call), and when the page is not on those sections it opens them and the
   * scan starts there (D29: maybePending). */
  const PENDING_KEY = "seat-tracker:listscan-pending";
  const PENDING_MS = 2 * 60e3;
  const NO_LIST_MS = 20e3;
  let scopePick = ""; // the select's choice, this page load ("": its default)
  let scopeSelEl = null; // the select, kept while its choices are the same
  let scopeSelSig = "";
  let pickOpen = false; // Pick sectors…: the checklist
  let pickEl = null; // and its box, kept across redraws
  let pickCodes = new Set();
  let pageLayout = null; // the page's own layout (SK.layouts.clean), once read
  let layoutSig = ""; // the event and layout sent with putLayout, this page load
  let layoutSends = 0;
  let layoutTries = 0;
  let hrefSince = Date.now(); // when the address last changed

  const sameIds = (a, b) => {
    const x = (a || []).map(String).sort();
    const y = (b || []).map(String).sort();
    return x.length === y.length && x.every((v, i) => v === y[i]);
  };
  /* a read row as SK.listScan.inScope takes it: its section key and name (core/market.js keyOf) */
  const rowKey = (r) => {
    const label = String(r.section || r.label || "").trim();
    return { k: r.sprite ? String(r.sprite) : "name:" + label.toUpperCase(), label };
  };
  const fmtN = (n) => Number(n || 0).toLocaleString("en");

  function readPageLayout() {
    try {
      return SK.layouts.clean(PL.readLayout());
    } catch (e) {
      return null;
    }
  }

  /* T1: every event page load, tracked or not, sends its layout (with the
   * tracked event's venue, bg/layouts.js); again when it changes, at most 3
   * times. Read every second for the first minute and a half. */
  function layoutTick() {
    if (!eventId || !state || !signedIn() || layoutSends >= 3 || layoutTries > 90) return;
    layoutTries++;
    const l = readPageLayout();
    if (!l) return;
    pageLayout = l;
    sendLayout();
  }

  function sendLayout() {
    if (!pageLayout || !signedIn() || layoutSends >= 3 || layoutSig === `${eventId}|${pageLayout.sig}`) return;
    layoutSig = `${eventId}|${pageLayout.sig}`;
    layoutSends++;
    ui.send("putLayout", { market: MARKET, eventId, layout: pageLayout, eventKey: trackedKey() }).catch(() => {});
  }

  /* SK.listScan.resolve's context for an event on this page */
  function scopeCtx(ev) {
    const venue = ev && ev.venueId ? ((state && state.venues) || []).find((v) => v.id === ev.venueId) || null : null;
    return { ev, venue, teamPrices: (state && state.scopePrices) || [], market: MARKET, layout: pageLayout };
  }

  const ownSetting = (ev) => (ev && ev.listScan) || { scope: "all", codes: [], every: null };

  /* [[value, label]] */
  function scopeChoices(tracked) {
    const f = SK.layouts.filterOf(MARKET, location);
    const out = [];
    if (tracked) out.push(["event", `Event default: ${SK.listScan.SCOPE_LABELS[ownSetting(tracked).scope] || "Everything"}`]);
    out.push(["all", "Everything"]);
    if (tracked)
      out.push(["listed", "Sectors with listings"], ["stands", "Tribunes with listings"],
        ["picked", pickCodes.size ? `Picked sectors (${pickCodes.size})` : "Pick sectors…"]);
    if (f.ids.length && !f.other) out.push(["page", `This page's ${U.plural(f.ids.length, "section")}`]);
    return out;
  }

  function scopeValue(tracked) {
    const ch = scopeChoices(tracked).map((c) => c[0]);
    if (scopePick && ch.includes(scopePick)) return scopePick;
    if (ch.includes("page")) return "page";
    return tracked ? "event" : "all";
  }

  const settingFor = (choice, ev) =>
    choice === "event" ? ownSetting(ev) : choice === "picked" ? { scope: "picked", codes: [...pickCodes] } : { scope: choice };

  /* the select, kept across redraws while its choices are the same (an
   * open list is not closed under the mouse) */
  function scopeSelect(tracked) {
    const ch = scopeChoices(tracked);
    const value = scopeValue(tracked);
    const sig = JSON.stringify([ch, value, !!scanning, !!tracked]);
    if (scopeSelEl && sig === scopeSelSig) return scopeSelEl;
    scopeSelSig = sig;
    const sel = ui.el("select", "dr-scope");
    for (const [v, label] of ch) {
      const o = ui.el("option", null, label);
      o.value = v;
      o.selected = v === value;
      sel.append(o);
    }
    sel.disabled = !!scanning || ch.length < 2;
    sel.title = tracked
      ? "What Scan covers: every listing, or only some sectors (the page opens on them first)"
      : "Scopes need the event in Seat Tracker: this scan covers every listing";
    sel.addEventListener("change", () => {
      scopePick = sel.value;
      pickOpen = sel.value === "picked";
      pickEl = null;
      if (pickOpen) {
        const ev = signedIn() ? trackedEvent() : null;
        if (!pickCodes.size && ev) seedPicks(ev);
        if (!view.open) { view.open = true; saveView(); }
      }
      render();
    });
    return (scopeSelEl = sel);
  }

  /* the checklist starts from the event's own picks, else the sectors the team lists in */
  function seedPicks(ev) {
    const own = ownSetting(ev);
    const codes = own.scope === "picked" && own.codes.length ? own.codes
      : SK.listScan.listedSectors(ev, (state && state.scopePrices) || [], MARKET).codes;
    pickCodes = new Set(codes);
  }

  /* Pick sectors… (D7): the event's sectors, by stand when its venue has them */
  function pickBox(tracked) {
    const box = ui.el("div", "dr-pick dr-scope-pick");
    if (!tracked.sectors.length) {
      box.append(ui.el("span", null, "This event has no sectors yet, so none can be picked: scan Everything."),
        ui.button("Close", "ghost", () => { pickOpen = false; scopePick = ""; pickEl = null; render(); }));
      return box;
    }
    box.append(ui.el("div", "dr-pick-head", "The sectors to scan: the page opens on their sections"));
    const count = ui.el("span", "m");
    const said = () => {
      count.textContent = pickCodes.size ? `${U.plural(pickCodes.size, "sector")}: ${SK.names.codesText([...pickCodes])}` : "none picked";
      scopeSelEl = null;
    };
    /* the checklist is ui/components.js's, shared with the popup */
    const list = ui.sectorChecklist({
      sectors: tracked.sectors, stands: SK.listScan.standsOf(tracked, scopeCtx(tracked).venue),
      picked: pickCodes, cls: "dr-pick-list", onChange: said,
    });
    said();
    const foot = ui.el("div", "dr-pick-foot");
    foot.append(count,
      ui.button("Scan these", "primary", () => {
        if (!pickCodes.size) return note("Pick at least one sector.", true);
        scopePick = "picked";
        scopeSelEl = null;
        scanPressed();
      }),
      ui.button("Use for automatic scans", "", () => {
        if (!pickCodes.size) return note("Pick at least one sector.", true);
        setListScan(tracked, { scope: "picked", codes: [...pickCodes] });
      }, "This event's scheduled scans cover these sectors from now"),
      ui.button("Close", "ghost", () => { pickOpen = false; pickEl = null; render(); }));
    box.append(list, foot);
    return box;
  }

  /* D32: a page filtered on map sectors alone is a scan of picked sectors:
   * the IDs from the address, the codes from their names */
  function pageScope(tracked, ids) {
    const codes = [];
    const seen = new Set();
    const add = (c) => {
      const k = U.normKey(c);
      if (k && !seen.has(k)) { seen.add(k); codes.push(String(c)); }
    };
    for (const id of ids) {
      const name = pageLayout ? SK.layouts.nameOf(pageLayout, id) : "";
      const got = name && tracked ? SK.layouts.codesOfName(tracked, name, MARKET) : null;
      if (got && got.length) got.forEach(add);
      else add(name ? SK.layouts.shortOf(name) : id);
    }
    return { kind: "picked", codes, ids: ids.map(String) };
  }

  /* Scan: the scope picked next to it, on the page that scope needs (D29) */
  function scanPressed() {
    if (scanning) return;
    const tracked = signedIn() ? trackedEvent() : null;
    const f = SK.layouts.filterOf(MARKET, location);
    const feesOn = ON_SH && shFees() !== false;
    /* other filters on: what the page shows, not stored (D20) */
    if (f.other) return startScan({});
    const choice = scopeValue(tracked);
    if (choice === "page") {
      const scope = pageScope(tracked, f.ids);
      if (feesOn) return openFor({ scope, filtered: true, ids: f.ids });
      return startScan({ scope, filtered: true });
    }
    let scope = null;
    let ids = [];
    let problem = "";
    if (choice !== "all" && tracked) {
      if (choice === "picked" && !pickCodes.size) {
        pickOpen = true;
        seedPicks(tracked);
        return render();
      }
      const r = SK.listScan.resolve(Object.assign(scopeCtx(tracked), { setting: settingFor(choice, tracked) }));
      if (r.why) return note(`Nothing to scan: ${SK.listScan.WHY[r.why] || r.why}.`, true);
      scope = SK.listScan.scopeRecord(r);
      ids = scope && r.filter ? r.ids : [];
      problem = scope && !r.filter ? r.problem : "";
    }
    if (sameIds(f.ids, ids) && !feesOn) return startScan({ scope, filtered: ids.length > 0, problem });
    openFor({ scope, filtered: ids.length > 0, problem, ids });
  }

  /* the page again on these sections (none: the whole list, without
   * StubHub's fees); the scan starts there by itself (maybePending) */
  function openFor(p) {
    const ids = (p.ids || []).map(String);
    const url = SK.layouts.filterUrl(MARKET, eventId, ids);
    if (!url) return note("This page's event number is not one Seat Tracker knows.", true);
    ss.set(PENDING_KEY, { eventId, market: MARKET, scope: p.scope || null, filtered: !!p.filtered, problem: p.problem || "", ids, at: Date.now() });
    note(ids.length ? `Opening the page on ${U.plural(ids.length, "section")}: the scan starts there…` : "Opening the whole list: the scan starts there…");
    location.assign(url);
  }

  /* D29: after the reload a Scan asked for, the scan starts by itself: the
   * same event, the address on the sections asked, under 2 minutes old. A
   * filtered page with no list after 20 s opens the whole list instead,
   * keeping the scope (T10). */
  function maybePending() {
    if (stopped || scanning || job || !state || !eventId || !store) return;
    const p = ss.get(PENDING_KEY);
    if (!p) return;
    const drop = () => {
      try { sessionStorage.removeItem(PENDING_KEY); } catch (e) { /* blocked */ }
    };
    if (p.eventId !== eventId || p.market !== MARKET || Date.now() - p.at > PENDING_MS) return drop();
    const f = SK.layouts.filterOf(MARKET, location);
    if (f.other || !sameIds(f.ids, p.ids)) return drop();
    if (ON_SH && shFees() !== false) return;
    if (PL.botPage()) { drop(); botSeen(); return; }
    if (!rowCount() && !PL.saysNone()) {
      if (p.filtered && Date.now() - hrefSince > NO_LIST_MS) {
        ss.set(PENDING_KEY, Object.assign({}, p, { filtered: false, problem: "no-list", ids: [], at: Date.now() }));
        note("The filtered page showed no list: opening the whole list instead…", true);
        location.assign(SK.layouts.filterUrl(MARKET, eventId, []));
      }
      return;
    }
    drop();
    startScan({ scope: p.scope, filtered: p.filtered, problem: p.problem });
  }

  /* the Listings tab's line on a scoped scan: "Scope: … · filtered · 37
   * listings", "· loaded all 1,204, kept 37" */
  function scopeLine() {
    const sc = store && store.scan;
    if (!sc || !sc.scope) return null;
    const how = sc.how || {};
    const why = how.problem ? ` (${SK.listScan.NO_FILTER[how.problem] || how.problem})` : "";
    const text = how.filtered ? `filtered · ${U.plural(sc.listings, "listing")}` : `loaded all ${fmtN(how.loaded)}, kept ${fmtN(how.kept)}${why}`;
    return ui.el("p", "m dr-scope-line", `Scope: ${SK.listScan.scopeText(sc.scope)} · ${text}`);
  }

  /* ---------------- scheduled scans (docs/plans/listing-scans.md 5.4) ---
   * The service worker opens an event's page in a background tab
   * (bg/listscan.js); the drawer there asks whether it is that tab
   * (listScanJob). Then: the list (or the page saying it has none), or the
   * robot check; the page's layout sent, and when it is not the one the
   * job was worked out on, the scope again and one reload on its sections
   * (T8); then the list loads one listScanStep at a time as the worker
   * paces it (T12; on StubHub with the scroll events, T11), is read, kept to
   * the scope, stored as a scheduled scan, and listScanDone says how it
   * went. The only scan that starts without a click, besides a Scan's own
   * reload (D29).
   * A price watch round (docs/plans/price-watch.md T4, job.kind 'watch') is
   * the same scan of the page as the worker filtered it, with no scope and
   * no reload: its rows go back to the worker (listScanDone { rows }) and
   * nothing is stored for the team. */
  let job = null;
  const JOB_LIST_MS = 60e3;

  const jobEvent = (j) =>
    (state && state.events && state.events.find((e) => e.key === j.eventKey)) || (signedIn() ? trackedEvent() : null);

  async function jobBoot() {
    let j = null;
    try {
      j = await ui.send("listScanJob", {});
    } catch (e) {
      return;
    }
    if (!j || !j.jobId || j.market !== MARKET || String(j.eventId) !== eventId || stopped) return;
    job = j;
    try {
      await runJob(j);
    } catch (e) {
      if (job === j) await jobReport(j, { ok: false, why: String(e.message || e) });
    }
  }

  function jobReport(j, r) {
    if (job === j) job = null;
    return ui.send("listScanDone", Object.assign({ jobId: j.jobId }, r)).catch(() => {});
  }

  async function runJob(j) {
    await waitFor(() => rowCount() > 0 || PL.saysNone() || PL.botPage(), JOB_LIST_MS);
    if (PL.botPage()) {
      botSeen();
      return jobReport(j, { ok: false, bot: true, why: `${PL_NAME} showed its robot check` });
    }
    /* price watch: the page as the worker filtered it, read whole, nothing kept for the team */
    if (j.kind === "watch") {
      const l = readPageLayout();
      if (l) {
        pageLayout = l;
        sendLayout();
      }
      if (!rowCount() && !PL.saysNone()) return jobReport(j, { ok: false, why: "the page showed no list" });
      return startScan({ scope: null, filtered: false, problem: "", job: j });
    }
    let scope = j.scope && j.scope.codes ? { kind: j.scope.kind, codes: j.scope.codes.slice(), ids: (j.scope.ids || []).map(String) } : null;
    let filtered = !!j.filtered;
    let problem = j.problem || "";
    /* the page's layout: sent; not the job's -> the scope again, one reload */
    const l = readPageLayout();
    if (l) {
      pageLayout = l;
      sendLayout();
    }
    if (scope && l && !j.reloads && l.layoutId !== j.layoutId) {
      const ev = jobEvent(j);
      const r = ev ? SK.listScan.resolve(Object.assign(scopeCtx(ev), { setting: ownSetting(ev) })) : null;
      if (r && !r.why && r.codes) {
        const ids = r.filter ? r.ids : [];
        if (!sameIds(ids, SK.layouts.filterOf(MARKET, location).ids)) {
          const url = SK.layouts.filterUrl(MARKET, eventId, ids);
          const ok = await ui.send("listScanJob", { jobId: j.jobId, reload: { url, ids, filtered: !!r.filter, problem: r.problem } }).catch(() => null);
          if (ok && ok.ok) {
            job = null;
            location.assign(url);
            return;
          }
        } else {
          scope = SK.listScan.scopeRecord(r);
          filtered = !!r.filter;
          problem = r.filter ? "" : r.problem;
        }
      }
    }
    /* T10: a page with no list is a failed scan; filtered, the next loads everything */
    if (!rowCount() && !PL.saysNone())
      return jobReport(j, { ok: false, noList: filtered, filtered, why: filtered ? "the filtered page showed no list" : "the page showed no list" });
    await startScan({ scope, filtered, problem, job: j });
  }

  /* the list, loaded as the worker's steps come -> true when every listing
   * was loaded */
  function pacedLoad(run) {
    return new Promise((resolve) => {
      run.settle = resolve;
      run.noButton = 0;
      ui.send("listScanJob", { jobId: run.job.jobId, ready: true }).then(
        (r) => { if (!r || !r.ok) endPaced(run, false, "the scan's job was gone"); },
        () => endPaced(run, false, "the service worker did not answer"),
      );
    });
  }

  function endPaced(run, complete, why) {
    if (why && !run.why) run.why = why;
    const f = run.settle;
    run.settle = null;
    if (f) f(!!complete);
  }

  /* is the list loaded to its end? viagogo: "Show more" gone, and the
   * footer says so (no footer: gone for two steps in a row) */
  function listWhole(run) {
    if (ON_SH) return !!(SH.listFooter(sh.pages) || {}).covered;
    if (VG.showMoreButton(document)) {
      run.noButton = 0;
      return false;
    }
    const f = VG.listFooter(document);
    if (f && f.total !== null && f.total !== undefined) return f.shown >= f.total;
    run.noButton = (run.noButton || 0) + 1;
    return run.noButton >= 2;
  }

  /* one listScanStep: { jobId, act, marker, end } -> { rows, done } */
  function jobStep(msg) {
    const run = scanning;
    if (!run || !run.job || run.job.jobId !== msg.jobId || !run.settle) return { rows: rowCount(), done: true };
    if (run.stop) {
      endPaced(run, false, "stopped");
      return { rows: rowCount(), done: true };
    }
    if (PL.botPage()) {
      run.bot = true;
      botSeen();
      endPaced(run, false, `${PL_NAME} showed its robot check`);
      return { rows: rowCount(), done: true };
    }
    if (listWhole(run)) {
      endPaced(run, true);
      return { rows: rowCount(), done: true };
    }
    if (msg.end) {
      endPaced(run, false, `${PL_NAME} stopped loading more`);
      return { rows: rowCount(), done: true };
    }
    if (msg.act) {
      if (ON_SH) shScrollEnd(!!msg.marker);
      else {
        const b = VG.showMoreButton(document);
        if (b) b.click();
      }
      run.pages++;
    }
    run.rows = rowCount();
    render();
    return { rows: run.rows, done: false };
  }

  try {
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (!msg || msg.type !== "listScanStep") return false;
      reply(jobStep(msg));
      return false;
    });
  } catch (e) {
    /* extension context gone, or a page without the runtime */
  }

  /* the scheduled scan is over: stored, or why not, to the worker */
  async function jobFinish(run) {
    const j = run.job;
    const sc = store && store.scan;
    const base = { listings: sc ? sc.listings : 0, kept: run.kept, loaded: run.loaded, filtered: run.filtered };
    if (run.bot) return jobReport(j, Object.assign(base, { ok: false, bot: true, why: `${PL_NAME} showed its robot check` }));
    /* a price watch round: every row read, whole list only (a cheaper
     * listing may sit past where it stopped); never stored */
    if (j.kind === "watch") {
      if (!sc || !sc.complete) return jobReport(j, Object.assign(base, { ok: false, why: run.why || "the list did not load to the end" }));
      const rows = (run.rowsRead || []).slice(0, 2000).map((r) => ({
        id: String(r.id), section: r.section || "", price: r.price, currency: r.currency || "",
        qtyMin: r.qtyMin, qtyMax: r.qtyMax, sold: !!r.sold, mine: !!r.mine,
      }));
      return jobReport(j, Object.assign(base, { ok: true, watch: true, rows }));
    }
    if (!sc || !sc.complete) return jobReport(j, Object.assign(base, { ok: false, why: run.why || "the list did not load to the end" }));
    if (sc.filtered) return jobReport(j, Object.assign(base, { ok: false, why: `${PL_NAME}'s filters were on` }));
    if (!sc.listings && !sc.none)
      return jobReport(j, Object.assign(base, { ok: false, noList: run.filtered, why: run.filtered ? "the filtered page showed no list" : "no listing was read" }));
    const said = await storeScan(true, j.eventKey);
    return jobReport(j, Object.assign(base, {
      ok: true, stored: !!(said && said.stored), reason: said && !said.stored ? said.reason || said.text || "" : "",
    }));
  }

  /* the platform's filters in the address when the scan started or now,
   * each key once (StubHub: its fees switch on, then or now, is one), other
   * than the sections of a scan filtered on its scope (D29, D32), as long
   * as they stayed the same */
  function filtersOn(run) {
    const seen = new Set();
    const fees = ON_SH && run.fees !== false ? [{ key: "fees", value: "on" }] : [];
    const own = run.scope && run.filtered ? (ON_SH ? ["sid"] : ["sections", "ticketClasses"]) : [];
    const out = PL.listFilters(run.search)
      .concat(PL.listFilters(location), fees)
      .filter((f) => !own.includes(f.key) && !seen.has(f.key) && seen.add(f.key));
    if (own.length && !sameIds(SK.layouts.filterOf(MARKET, location).ids, run.ids)) out.push({ key: own[0], value: "changed" });
    return out;
  }

  function stopScan() {
    if (!scanning) return;
    scanning.stop = true;
    if (scanning.settle) endPaced(scanning, false, "stopped");
    render();
  }

  /* one more sentence on the scan's note, if that note is still the one shown */
  function addToNote(base, text, isError) {
    if (!text) return;
    if (!notice || notice.text === base) note(`${base} ${text}`, isError);
    else note(text, isError);
  }

  function clearEvent() {
    if (scanning) return;
    store = M.emptyStore(eventId, MARKET);
    save();
    expanded.clear();
    render();
  }

  /* ---------------- what Seat Tracker knows about this event ----------- */

  /* The event this page is: the one whose viagogo links hold it (exact,
   * plan 2.7); else the event a listing of yours here is on; else the guess
   * among events with no viagogo link. */
  function trackedEvent() {
    if (!state || !state.events) return null;
    const linked = linkedEvent();
    if (linked) return linked;
    /* a listing's vgEventId is viagogo's (StubHub's own come in phase 4) */
    const own = ON_SH ? null : (state.listings || []).find(
      (l) => l.vgEventId === eventId && l.eventKey,
    );
    if (own) return state.events.find((e) => e.key === own.eventKey) || null;
    const pick = VG.pickEvent(
      { vgEventId: eventId, market: MARKET, title: info.name, when: info.start },
      state.events.filter((e) => !e.archived),
    );
    return pick ? state.events.find((e) => e.key === pick.key) || null : null;
  }

  /* ---------------- which event this page is on (plan 2.7) ------------ */

  /* the event whose viagogo links hold this page's event, or null */
  const linkedEvent = () =>
    state && state.events ? VG.eventOfVg(state.events, eventId, MARKET) : null;

  /* the other platform's event number: from the event that links this page */
  function otherIdOf() {
    const ev = linkedEvent();
    if (!ev || !SK.events) return "";
    return (ON_SH ? SK.events.vgIdsOf(ev) : SK.events.shIdsOf(ev))[0] || "";
  }

  /* its stored scans and the newest two's listings, fetched when the link is
   * known (again after 5 minutes), never in a loop */
  async function syncOther() {
    const id = signedIn() ? otherIdOf() : "";
    if (id !== other.id) other = { id, list: [], full: {}, asked: new Set(), at: 0, problem: "" };
    if (!id || Date.now() - other.at < 5 * 60e3) return;
    other.at = Date.now();
    try {
      const list = await ui.send("vgScans", { vgEventId: id, market: OTHER });
      if (other.id !== id || !Array.isArray(list)) return;
      other.list = list.slice().sort((a, b) => b.at - a.at);
      const want = other.list.slice(0, 2).filter((x) => x.dbId && !other.asked.has(String(x.dbId)));
      for (const x of want) other.asked.add(String(x.dbId));
      if (want.length) {
        const got = (await ui.send("vgScanRows", { ids: want.map((x) => x.dbId) })) || [];
        if (other.id !== id) return;
        for (const x of got) if (Array.isArray(x.rows)) other.full[String(x.dbId)] = x;
      }
      other.problem = "";
    } catch (e) {
      if (other.id === id) other.problem = e.message;
    }
    lastBodySig = null;
    render();
  }
  /* the other platform's newest stored scan with its listings, or null */
  const otherLatest = () => (other.list[0] && other.full[String(other.list[0].dbId)]) || null;
  /* this page's address as an event's viagogo link: no query, no hash */
  const pageLink = () => `${location.origin}${location.pathname}`;
  let linkAsk = null; // { key, text }: Add to #n would move things, asked
  let linkHidden = ""; // the event id the bar was closed for, this page load
  let createDraft = null; // Create event from this page: the form's draft
  let createEl = null; // and its box, kept across redraws
  let featuresOpen = false; // Features in the bar: your checklist for the event (core/features.js)
  let featuresEl = null; // and its box, kept while nothing in it changed
  let featuresSig = "";
  let addressFilled = ""; // the event id whose link address was filled, this page load

  /* ---------------- Automatic scans (docs/plans/listing-scans.md D16) --
   * The event's scheduled scans, from the bar: what they cover and how
   * often (setEventListScan), and on each of its pages when they ran and
   * run next (listScanStatus: asked when the box opens, then at most once a
   * minute while it is open). Kept while nothing in it changed, so an open
   * select is not closed under the mouse. */
  let autoOpen = false;
  let autoEl = null;
  let autoSig = "";
  let lsStatus = null;
  let lsAsked = 0;
  let lsKey = "";
  let lsBusy = false;

  async function loadStatus(tracked, force) {
    if (!tracked || (!force && lsKey === tracked.key && Date.now() - lsAsked < 60e3)) return;
    lsKey = tracked.key;
    lsAsked = Date.now();
    try {
      lsStatus = await ui.send("listScanStatus", { eventKey: tracked.key });
    } catch (e) {
      lsStatus = { problem: String(e.message || e) };
    }
    render();
  }

  async function setListScan(tracked, change) {
    if (lsBusy || !tracked) return;
    lsBusy = true;
    render();
    try {
      const s = await ui.send("setEventListScan", { key: tracked.key, change });
      const what = `${SK.listScan.SCOPE_LABELS[s.scope] || s.scope}${s.scope === "picked" ? ` (${U.plural(s.codes.length, "sector")})` : ""}`;
      note(`Automatic scans of this event: ${what}, ${s.every === null ? "at the team's interval" : SK.listScan.everyText(s.every)}.`);
      if (change.scope === "picked") {
        pickOpen = false;
        pickEl = null;
      }
      lsAsked = 0;
      await refresh();
    } catch (e) {
      note(e.message, true);
    }
    lsBusy = false;
    render();
  }

  /* The PC that runs this event's scheduled scans (docs/plans/scan-devices.md
   * P11): setEventScanDevice, then the box asks for the schedule again */
  async function setScanPc(tracked, id) {
    if (lsBusy || !tracked) return;
    lsBusy = true;
    render();
    try {
      const r = await ui.send("setEventScanDevice", { key: tracked.key, deviceId: id });
      const pc = r.device && lsStatus && lsStatus.event ? (lsStatus.event.pcs || []).find((x) => x.id === r.device) : null;
      note(r.device
        ? `Automatic scans of this event now run on ${pc ? pc.label.split(" · ")[0] : "that PC"}${pc && !pc.can ? ". It can't scan now, so the team's PCs do until it can" : ""}.`
        : "Automatic scans of this event are back with the team's PCs.");
      lsAsked = 0;
      await refresh();
      await loadStatus(tracked, true);
    } catch (e) {
      note(e.message, true);
    }
    lsBusy = false;
    render();
  }

  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* one page's line: "viagogo: last Wed 10 Dec, 13:05 · next about …" */
  function autoStateText(x, here) {
    const mk = M.marketLabel(x.market);
    const parts = [];
    if (x.lastAt) parts.push(`last stored ${when(x.lastAt)}`);
    if (x.state === "off") parts.push("off");
    else if (x.state === "first")
      parts.push(x.market === MARKET ? "Scan it once by hand to start automatic scans" : `scan its ${mk} page once by hand to start automatic scans`);
    else if (x.state === "due") parts.push(here ? "due now" : "due now, on a PC that runs them");
    else if (x.nextAt) parts.push(`next about ${when(x.nextAt)}`);
    const l = x.last;
    if (l && l.result === "failed") parts.push(`this PC's last try failed: ${l.why || "no reason given"}`);
    else if (l && l.result === "skipped") parts.push(`skipped: ${SK.listScan.WHY[l.why] || l.why || "nothing in scope"}`);
    return `${mk}: ${parts.join(" · ")}`;
  }

  /* Price watch on this event (docs/plans/price-watch.md PW30): yours only,
   * viagogo pages only. Its line comes with the state (bg/pricewatch.js status). */
  let pwBusy = false;
  const pwOf = (tracked) => ((state && state.priceWatch && state.priceWatch.events) || {})[tracked.key] || null;
  function pwRow(tracked) {
    const row = ui.el("div", "dr-auto-pw");
    const f = tracked.features || {};
    const on = !!(f.mine && f.mine.priceWatch && f.mine.priceWatch.ticked);
    const every = (f.numbers && f.numbers.priceWatchMin) || null;
    const yours = SK.pricewatch.settingsOf(state && state.settings).everyMin;
    const sel = ui.priceWatchSelect({
      on, every, yours, cls: "dr-auto-pwsel", disabled: pwBusy,
      onChange: (c) => setPriceWatch(tracked, c),
    });
    const x = pwOf(tracked);
    const job = ((state && state.priceWatch && state.priceWatch.jobs) || [])
      .find((j) => j.event_key === tracked.key && (j.status === "running" || j.status === "queued"));
    const text = job
      ? `${job.status === "running" ? "Updating" : "Update asked:"} listing ${job.listing_id} to ${SK.pricewatch.cash(Number(job.to_price), job.currency)}…`
      : x ? x.line : on ? "Price watch · reading…" : "";
    row.append(sel);
    if (text) row.append(ui.el("span", "dr-auto-state" + (x && x.state === "waiting" ? " warn" : " m"), text));
    return row;
  }

  async function setPriceWatch(tracked, c) {
    if (pwBusy) return;
    pwBusy = true;
    autoEl = null;
    render();
    try {
      await ui.send("setPriceWatch", { eventKey: tracked.key, on: c.on, every: c.every });
      const pw = (state && state.priceWatch) || {};
      note(!c.on ? "Price watch off for this event."
        : !pw.device ? "Price watch on. Pick your price watch PC in the popup → Settings → Price watch to start it."
          : `Price watch on: ${pw.device.name} compares your listings here.`);
      await refresh();
    } catch (e) {
      note(e.message, true);
    }
    pwBusy = false;
    autoEl = null;
    render();
  }

  function autoBox(tracked) {
    loadStatus(tracked, false);
    const own = ownSetting(tracked);
    const pwSig = MARKET === "viagogo" ? [tracked.features && tracked.features.mine && tracked.features.mine.priceWatch, tracked.features && tracked.features.numbers,
      pwOf(tracked), state && state.priceWatch && state.priceWatch.jobs, state && state.priceWatch && state.priceWatch.device, pwBusy] : null;
    const sig = JSON.stringify([tracked.key, own, tracked.listScanEvery, lsStatus, lsBusy, pickCodes.size, pwSig]);
    if (autoEl && sig === autoSig) return autoEl;
    autoSig = sig;
    const box = ui.el("div", "dr-auto");
    const head = ui.el("div", "dr-auto-head");
    head.append(ui.el("b", null, "Automatic scans"),
      ui.el("span", "m", tracked.listScanEvery
        ? `${SK.listScan.SCOPE_LABELS[own.scope] || "Everything"} · ${SK.listScan.everyText(tracked.listScanEvery, own.every === null)}`
        : "off for this event"));
    const scope = ui.el("select", "dr-auto-scope");
    for (const k of SK.listScan.SCOPES) {
      const o = ui.el("option", null, k === "picked" ? (own.scope === "picked" ? `Picked sectors (${own.codes.length})` : "Picked sectors…") : SK.listScan.SCOPE_LABELS[k]);
      o.value = k;
      o.selected = own.scope === k;
      scope.append(o);
    }
    scope.disabled = lsBusy;
    scope.title = "What each scheduled scan of this event covers";
    scope.addEventListener("change", () => {
      if (scope.value !== "picked") return setListScan(tracked, { scope: scope.value });
      /* the sectors first: the checklist, then Use for automatic scans */
      scopePick = "picked";
      if (!pickCodes.size) seedPicks(tracked);
      pickOpen = true;
      pickEl = null;
      scopeSelEl = null;
      autoEl = null;
      render();
    });
    const every = ui.el("select", "dr-auto-every");
    const opts = [["", "Team's interval"]].concat(SK.listScan.EVERY_CHOICES.map((m) => [String(m), m ? cap1(SK.listScan.everyText(m)) : "Off"]));
    for (const [v, label] of opts) {
      const o = ui.el("option", null, label);
      o.value = v;
      o.selected = v === (own.every === null ? "" : String(own.every));
      every.append(o);
    }
    every.disabled = lsBusy;
    every.title = "How often this event is scanned: off, or every 1 to 24 hours";
    every.addEventListener("change", () => setListScan(tracked, { every: every.value === "" ? null : Number(every.value) }));
    const st = lsStatus && !lsStatus.problem ? lsStatus : null;
    const ev = st && st.event && st.event.key === tracked.key ? st.event : null;
    /* P11: which PC runs them; the PCs come with the schedule */
    const pc = ui.scanPcSelect({
      pcs: ev ? ev.pcs || [] : [], value: ev ? ev.device || "" : "", prefix: "", cls: "dr-auto-pc",
      disabled: lsBusy || !ev, onChange: (id) => setScanPc(tracked, id),
    });
    head.append(scope, every, pc);
    box.append(head);
    if (lsStatus && lsStatus.problem) box.append(ui.el("div", "dr-auto-state err", lsStatus.problem));
    else if (!ev) box.append(ui.el("div", "dr-auto-state m", "Reading the schedule…"));
    else {
      if (!ev.markets.length) box.append(ui.el("div", "dr-auto-state m", "No viagogo or StubHub page is linked to this event."));
      for (const x of ev.markets)
        box.append(ui.el("div", "dr-auto-state" + (x.state === "first" ? " warn" : ""), autoStateText(x, !!(st.here && st.here[x.market]))));
      if (st.here && !st.here[MARKET])
        box.append(ui.el("div", "dr-auto-state m", `This PC doesn't run scheduled ${PL_NAME} scans (popup → Settings): other PCs of the team do.`));
    }
    if (MARKET === "viagogo" && SK.pricewatch) box.append(pwRow(tracked));
    return (autoEl = box);
  }

  /* A page that belongs to no event: Create event from this page, or Add
   * to the event the guess finds. */
  function linkPanel(guess) {
    const box = ui.el("div", "dr-link" + (linkAsk ? " warn" : ""));
    if (linkAsk) {
      const go = ui.button("Link and save", "", () => addLink(linkAsk.key, true, go));
      box.append(ui.el("span", null, linkAsk.text), go,
        ui.button("Back", "ghost", () => { linkAsk = null; render(); }));
      return box;
    }
    box.append(ui.el("span", null, `No event has this ${PL_NAME} event yet.`));
    if (guess) {
      const add = ui.button(`Add to #${guess.num} ${guess.title}?`, "", () => addLink(guess.key, false, add),
        ON_SH ? "Adds this page as a StubHub link of that event. Its stored StubHub scans move onto the event."
          : "Adds this page as a viagogo link of that event. Listings, sales and last sales of it move onto the event.");
      box.append(add);
    }
    box.append(
      ui.button("Create event from this page", "", () => openCreate(),
        `New event filled from this page: name, date and time, venue, and this page as its ${PL_NAME} link`),
      ui.button("✕", "ghost icon", () => { linkHidden = eventId; render(); }, "Not now (until the page is opened again)"),
    );
    return box;
  }

  /* Your Features on the event this page belongs to, the popup's checklist */
  function featuresBox(tracked) {
    const sig = JSON.stringify([tracked.key, tracked.features, state.sweepLoad && state.sweepLoad.text]);
    if (featuresEl && sig === featuresSig) return featuresEl;
    featuresSig = sig;
    featuresEl = ui.el("div", "dr-features");
    featuresEl.append(ui.featuresForm(
      { state, notice: (text, err) => note(text, err), refresh: () => refresh() },
      { event: tracked, host: () => app, onClose: () => { featuresOpen = false; render(); } },
    ));
    return featuresEl;
  }

  function openCreate() {
    const E = SK.events;
    const d = E.draftFromViagogo(
      { name: info.name, start: info.start, venue: ON_SH && info.city ? `${info.venue}, ${info.city}` : info.venue, vgEventId: eventId, url: pageLink(), market: MARKET },
      (state && state.venues) || [],
    );
    if (!d.venueId && d.venueName)
      d.newVenue = { name: d.venueName, city: d.venueCity || "", country: "", tz: E.DEFAULT_TZ, kind: "other", capacity: "", aliases: "", notes: "" };
    createDraft = d;
    createEl = null;
    render();
  }

  function createBox() {
    const box = ui.el("div", "dr-create");
    box.append(
      ui.el("div", "dr-create-head", "Create event from this page"),
      ui.eventForm(
        { state, notice: (text, err) => note(text, err), refresh: () => refresh() },
        {
          draft: createDraft,
          onSaved: () => { createDraft = null; createEl = null; },
          onCancel: () => { createDraft = null; createEl = null; render(); },
        },
      ),
    );
    return box;
  }

  /* Add to #n: this page's link onto that event; { confirm } = ask first */
  async function addLink(key, confirmed, btn) {
    const E = SK.events;
    const ev = state && state.events ? state.events.find((e) => e.key === key) : null;
    if (!ev) return;
    const d = E.formOf(ev);
    d[MARKET] = d[MARKET] || [];
    if (!d[MARKET].some((x) => E.parseLink(x, MARKET).id === eventId)) d[MARKET].push(pageLink());
    if (btn) btn.disabled = true;
    try {
      const out = await ui.send("updateEventInfo", { key, fields: E.formFields(d), confirmed: !!confirmed });
      if (out && out.confirm) {
        linkAsk = { key, text: out.text };
      } else {
        linkAsk = null;
        const n = out && out.moved && out.moved.total ? ` ${U.plural(out.moved.total, "item")} moved onto it.` : "";
        note(`This page is now on #${out.event.num} ${out.event.title}.${n}`);
        await refresh();
      }
    } catch (e) {
      linkAsk = null;
      note(e.message, true);
    }
    if (btn) btn.disabled = false;
    render();
  }

  /* An event linked to this page by its number alone (filled in from what
   * was already paired, schema.sql) gets this page's address, once: it is
   * the same viagogo event, so nothing is asked and nothing moves. */
  async function fillAddress() {
    const E = SK.events;
    const ev = E ? linkedEvent() : null;
    if (!ev || addressFilled === eventId) return;
    const l = (ev.links || []).find((x) => x.market === MARKET && String(x.id) === eventId);
    if (!l || l.url) return;
    addressFilled = eventId;
    const d = E.formOf(ev);
    d[MARKET] = (d[MARKET] || []).map((x) => (String(x) === eventId ? pageLink() : x));
    try {
      await ui.send("updateEventInfo", { key: ev.key, fields: E.formFields(d) });
    } catch (e) {
      /* quietly: the next visit fills it */
    }
  }

  function freeSeats(ev, label) {
    if (!ev) return null;
    const r = VG.sectorFor(ev, label, MARKET);
    if (!["matched", "remembered"].includes(r.how)) return null;
    const sector = ev.sectors.find((s) => s.code === r.code);
    return sector && sector.summary && !sector.summary.unmapped
      ? sector.summary.available
      : null;
  }

  const listingOf = (id) =>
    ((state && state.listings) || []).find((l) => l.id === id) || null;

  /* A listing of yours whose request is Bought: you have the tickets, so it
   * can go at once, whether or not viagogo labels it Instant Download. */
  const boughtListing = (l) => !!l && (l.state === "bought" || l.reqStatus === "BOUGHT");
  const boughtMine = (r) => !!r.mine && boughtListing(listingOf(r.anon ? r.mineId : r.mineId || r.id));
  const boughtIds = () => ((state && state.listings) || []).filter(boughtListing).map((l) => l.id).sort();

  /* what your teammates sell this section for — only on a tracked event: a
   * section name alone ("E105") means nothing without knowing the stadium */
  function teamAt(section, tracked) {
    if (!tracked) return [];
    return T.teamAt(state, { eventKey: tracked.key, section: section.label, market: MARKET });
  }
  /* the team's listings of this section on the other platform (docs/plans/
   * stubhub.md F8): by the map sector the names list gives it, never by name */
  function teamOther(section, tracked) {
    if (!tracked) return [];
    const r = VG.sectorFor(tracked, section.label, MARKET);
    const sec = ["matched", "remembered"].includes(r.how) ? (tracked.sectors || []).find((x) => x.code === r.code) : null;
    return sec ? T.teamAt(state, { eventKey: tracked.key, sectorId: String(sec.id), market: OTHER }).filter((t) => String(t.sectorId || "") === String(sec.id)) : [];
  }

  /* your real price for a section, as your listings page last showed it */
  function myReal(section) {
    const out = [];
    for (const r of section.rows) {
      if (!r.mine || r.sold) continue;
      const l = listingOf(r.id);
      const own = l && l.money && l.money.listing;
      if (own && own.price) out.push({ price: own.price, currency: own.currency, id: r.id });
    }
    return out.sort((a, b) => a.price - b.price);
  }


  /* ---------------- comparing with a signed-in scan ------------------ *
   * Signed in, a scan of your sections is handed on by itself (and can be
   * copied). Signed out — no "Your listing" anywhere — that scan is what
   * names your listings, by what they show: see M.matchSignedOut. */

  const CONFIRM_PREFIX = "seat-tracker:vg-confirm:"; // kept across a refresh of this tab
  let confirms = {};
  let pasteOpen = false;
  let pasteEl = null;

  const confirmKey = () => CONFIRM_PREFIX + eventId;
  function loadConfirms() {
    confirms = (eventId && ss.get(confirmKey())) || {};
  }
  function setConfirm(key, value) {
    if (value) confirms[key] = value;
    else delete confirms[key];
    ss.set(confirmKey(), confirms);
    render();
  }

  /* the live scan of this event handed over from a signed-in page */
  function compareHere() {
    if (ON_SH) return null; // StubHub shows everyone the same prices (E8)
    const now = Date.now();
    return (((state && state.compares) || []).find(
      (c) => c.eventId === eventId && M.compareLive(c, now),
    ) || null);
  }

  const ownSeen = () => Object.keys(store.own || {}).length;
  /* signed out = a scan that found nothing labelled as yours */
  const signedOutView = () => !ownSeen() && !!compareHere();

  async function publishCompare(quiet) {
    if (!ownSeen()) return null;
    try {
      const c = await ui.send("putCompare", { compare: M.compareFrom(store, info) });
      if (!quiet) note(`Handed on to the listings page and to this event signed out — until ${U.fmtClock(c.expiresAt)}.`);
      return c;
    } catch (e) {
      if (!quiet) note(e.message, true);
      return null;
    }
  }

  async function copyCompare() {
    const c = M.compareFrom(store, info);
    try {
      await navigator.clipboard.writeText(M.packCompare(c));
      note(`Copied ${U.plural(M.compareMine(c).length, "listing")} in ${U.plural(c.sections.length, "section")} — paste it on the listings page or in an incognito window. Valid until ${U.fmtClock(c.expiresAt)}.`);
    } catch (e) {
      note("The clipboard refused: click the page once and press Copy again.", true);
    }
    publishCompare(true);
  }

  async function takePaste(text) {
    let c;
    try {
      c = M.unpackCompare(text);
    } catch (e) {
      note(e.message, true);
      return;
    }
    if (c.eventId !== eventId) {
      note(`That scan is of another event (${c.name || "E-" + c.eventId}), not this one.`, true);
      return;
    }
    try {
      await ui.send("putCompare", { compare: c });
      pasteOpen = false;
      note(`Pasted: ${U.plural(M.compareMine(c).length, "listing")} of yours to look for. Valid until ${U.fmtClock(c.expiresAt)}.`);
      await refresh();
    } catch (e) {
      note(e.message, true);
    }
  }

  function pasteBox() {
    const box = ui.el("div", "dr-paste");
    const area = ui.el("textarea");
    area.placeholder = "Paste the scan copied on the signed-in event page (⌘V / Ctrl+V)";
    area.rows = 2;
    area.addEventListener("paste", (e) => {
      const text = e.clipboardData && e.clipboardData.getData("text");
      if (text) {
        e.preventDefault();
        takePaste(text);
      }
    });
    const read = ui.button("Paste from clipboard", "mini", async () => {
      try {
        takePaste(await navigator.clipboard.readText());
      } catch (e) {
        note("The clipboard can't be read from here: click in the box and press ⌘V / Ctrl+V.", true);
      }
    });
    box.append(area, read, ui.button("Cancel", "ghost mini", () => { pasteOpen = false; render(); }));
    setTimeout(() => area.focus(), 0);
    return box;
  }

  const allRows = () => Object.values(store.sections).flatMap((s) => s.rows);

  /* the store as this page should show it: on a signed-out page the rows you
   * confirmed (or that match very strongly) count as yours, so every rank,
   * gap and total below is worked out with them */
  function viewStore(match) {
    if (!match) return store;
    const sections = {};
    for (const [k, s] of Object.entries(store.sections)) {
      sections[k] = Object.assign({}, s, {
        rows: s.rows.map((r) => {
          const m = match.rows[r.id];
          if (!m || m.status === "other") return r;
          return Object.assign({}, r, {
            mine: m.status === "mine",
            maybe: m.status === "possible",
            mineId: m.listings.length === 1 ? m.listings[0] : "",
            confirmKey: m.key,
            how: m.how || "",
          });
        }),
      });
    }
    return Object.assign({}, store, { sections });
  }

  function describe(r) {
    const qty = r.qtyMax
      ? r.qtyMin && r.qtyMin !== r.qtyMax ? `${r.qtyMin}–${r.qtyMax} together` : `${r.qtyMax} together`
      : "";
    return [r.section ? ui.secText(r.section) : "", r.row ? `Row ${r.row}` : "", qty, ...(r.features || [])].filter(Boolean).join(" · ");
  }

  function placeText(p) {
    const gap =
      p.gap === null ? "nobody else to compare with"
        : p.gap > 0 ? `${price(p.gap)} above the cheapest other`
        : p.gap === 0 ? "tied with the cheapest other"
        : `cheapest by ${price(-p.gap)}`;
    return `#${p.position} of ${p.of} in the list · ${ordinal(p.rank)} cheapest of ${p.listings} here · ${gap}` +
      (p.unsure ? ` · ${U.plural(p.unsure, "row")} here may be yours too` : "");
  }

  const yesNo = (key, current) => {
    const box = ui.el("span", "dr-yesno");
    const yes = ui.button(current === "yes" ? "Mine ✓" : "Mine", "mini" + (current === "yes" ? " primary" : ""), (e) => {
      e.stopPropagation();
      setConfirm(key, current === "yes" ? "" : "yes");
    }, "This row is my listing — count it as mine from now on");
    const no = ui.button(current === "no" ? "Not mine ✓" : "Not mine", "mini" + (current === "no" ? " danger on" : ""), (e) => {
      e.stopPropagation();
      setConfirm(key, current === "no" ? "" : "no");
    }, "This row is someone else's — stop matching it");
    box.append(yes, no);
    return box;
  }

  /* your listings as a signed-out buyer sees them */
  function comparePanel(c, match, rows) {
    const box = ui.el("div", "dr-compare");
    const head = ui.el("div", "dr-compare-head");
    head.append(
      ui.el("b", null, "Your listings, signed out"),
      ui.el("span", "m", `from your scan at ${U.fmtClock(c.at)} (${U.ago(c.at)}) · expires ${U.fmtClock(c.expiresAt)}`),
      ui.el("span", "spacer"),
      ui.button("Forget it", "ghost mini", () => ui.send("dropCompare", { eventId }).then(refresh), "Stop comparing with that scan"),
    );
    box.append(head);
    if (!match) {
      box.append(ui.el("p", "note", `Press Scan to look for your ${U.plural(M.compareMine(c).length, "listing")} on this page.`));
      return box;
    }
    const count = (st) => match.listings.filter((l) => l.status === st).length;
    box.append(ui.el("p", "dr-compare-sum", [
      [count("mine"), "mine"], [count("possible"), "possibly mine"], [count("hidden"), "hidden"], [count("unseen"), "not seen yet"],
    ].filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(" · ") || "No listing of yours to look for"));

    const ORDER = { mine: 0, possible: 1, hidden: 2, unseen: 3 };
    const LABEL = { mine: "Mine", possible: "Possibly mine", hidden: "Hidden", unseen: "Not seen yet" };
    const ul = ui.el("ul", "dr-mine-list");
    for (const l of match.listings.slice().sort((a, b) => ORDER[a.status] - ORDER[b.status])) {
      const li = ui.el("li", "st-" + l.status);
      const top = ui.el("div", "t");
      top.append(ui.el("span", "pill st-" + l.status, LABEL[l.status]), ui.el("b", null, describe(l.row)), ui.el("span", "m", `listing ${l.id}`));
      li.append(top);
      if (l.status === "mine") {
        const r = l.matches[0];
        if (r) {
          const line = ui.el("div", "d");
          line.append(ui.el("span", null, `${price(r.price)} · ${placeText(M.placeOf(r, rows, match))}`));
          line.append(ui.el("span", "m", l.how === "you" ? "you confirmed it" : l.how === "id" ? "by its listing ID" : "row, quantity and features match only this listing"));
          if (l.how !== "id") line.append(yesNo(match.rows[r.id].key, confirms[match.rows[r.id].key] || ""));
          li.append(line);
        }
      } else if (l.status === "possible") {
        for (const r of l.matches) {
          const line = ui.el("div", "d");
          line.append(ui.el("span", null, `${price(r.price)} · ${placeText(M.placeOf(r, rows, match))}`));
          line.append(yesNo(match.rows[r.id].key, confirms[match.rows[r.id].key] || ""));
          li.append(line);
        }
      } else if (l.status === "hidden") {
        li.append(ui.el("div", "d m", "Nothing on this page shows these seats: a buyer who is not signed in does not see this listing."));
      } else {
        li.append(ui.el("div", "d m", "Not found in what was read — the scan stopped before the end of the list."));
      }
      ul.append(li);
    }
    box.append(ul);
    return box;
  }

  /* ---------------- face values from the ticket site ----------------- *
   * A stadium read on eFinity knows each sector's face value and its free
   * seats, but nothing ties that page to this viagogo event. It arrives as a
   * code (or is picked from this PC's recent reads) and stays linked to this
   * event in chrome.storage — a refresh keeps it, unlike a scan. Which face
   * sector a viagogo section is: the site's own names first, a pick by hand
   * in the Face value column when that is wrong. */

  let faceLinks = {}; // viagogo event id -> { face, map: { sectionKey: code | '' }, at }
  let faceOpen = false;
  let faceEl = null;

  async function loadFace() {
    try {
      const { ui: u } = await chrome.storage.local.get("ui");
      faceLinks = (u && u[ON_SH ? "shFace" : "vgFace"]) || {};
      vgPrices = keptPrices((u && u.vgPrices) || {});
      vgMargin = Number.isFinite(Number(u && u.vgMargin)) && u.vgMargin !== null ? Number(u.vgMargin) : null;
    } catch (e) {
      /* nothing linked */
    }
  }

  async function saveFace() {
    try {
      const { ui: u } = await chrome.storage.local.get("ui");
      await chrome.storage.local.set({ ui: Object.assign({}, u || {}, { [ON_SH ? "shFace" : "vgFace"]: faceLinks }) });
    } catch (e) {
      /* kept in memory for this page */
    }
  }

  const faceLink = () => (eventId && faceLinks[eventId]) || null;
  const siteLabel = (id) => (SK.sites && SK.sites[id] && SK.sites[id].label) || id || "the ticket site";

  function linkFace(face) {
    const old = faceLink();
    /* the same show again (a fresh read): keep the sectors picked by hand */
    const map = old && old.face.site === face.site && old.face.siteId === face.siteId ? old.map : {};
    faceLinks[eventId] = { face, map, at: Date.now() };
    saveFace();
    faceOpen = false;
    faceEl = null;
    lastBodySig = null;
    note(`Linked ${U.plural(face.sectors.length, "sector")} of ${face.title || siteLabel(face.site)} (${siteLabel(face.site)}, read ${U.ago(face.at)}).`);
  }

  function unlinkFace() {
    delete faceLinks[eventId];
    saveFace();
    faceEl = null;
    lastBodySig = null;
    render();
  }

  function pickFace(label, code) {
    const L = faceLink();
    if (!L) return;
    /* back to the guess: forget the pick */
    if (code === "__auto") delete L.map[U.normKey(label)];
    else L.map[U.normKey(label)] = code;
    saveFace();
    lastBodySig = null;
    render();
  }

  function takeFace(text) {
    try {
      linkFace(F.unpack(text));
    } catch (e) {
      note(e.message, true);
    }
  }

  /* stadium reads made on this PC in the last hour, with prices */
  function recentReads() {
    return Object.values((state && state.previews) || {})
      .map((pv) => F.fromPreview(pv))
      .filter((f) => f.sectors.length)
      .sort((a, b) => b.at - a.at);
  }

  function faceBox() {
    const box = ui.el("div", "dr-face-box");
    const L = faceLink();
    if (L) {
      const line = ui.el("div", "dr-face-line");
      line.append(
        ui.el("b", null, `Face values: ${L.face.title || "linked"}`),
        ui.el("span", "m", `${siteLabel(L.face.site)} · ${U.plural(L.face.sectors.length, "sector")} · read ${U.ago(L.face.at)}`),
        ui.el("span", "spacer"),
      );
      if (L.face.url) {
        const a = document.createElement("a");
        a.href = L.face.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "Open the stadium";
        line.append(a);
      }
      line.append(ui.button("Unlink", "ghost mini", () => unlinkFace(), "Stop showing these face values on this event"));
      box.append(line);
    }
    /* your tracked events whose sectors carry prices: built from the team's
     * last scans, no reading needed */
    const known = ((state && state.events) || []).filter((e) => !e.archived && (e.site === "efinity" || e.site === "posttick"));
    if (known.length) {
      const line = ui.el("div", "dr-face-line");
      const sel = ui.el("select", "dr-face-events");
      const first = ui.el("option", null, "Pick a tracked event…");
      first.value = "";
      sel.append(first);
      for (const e of known) {
        const o = ui.el("option", null, `[${e.num}] ${e.title} · ${siteLabel(e.site)}${e.date ? " · " + e.date : ""}`);
        o.value = e.key;
        o.selected = !!L && L.face.site === e.site && L.face.siteId === e.siteId;
        sel.append(o);
      }
      sel.addEventListener("change", async () => {
        if (!sel.value) return;
        try {
          const r = await ui.send("faceFor", { eventKey: sel.value });
          linkFace(r.face);
        } catch (e) {
          note(e.message, true);
        }
      });
      line.append(ui.el("span", "m", "Tracked:"), sel);
      box.append(line);
    }
    const recent = recentReads();
    if (recent.length) {
      const line = ui.el("div", "dr-face-line");
      line.append(ui.el("span", "m", "Read on this PC:"));
      for (const f of recent.slice(0, 4)) {
        const same = L && L.face.site === f.site && L.face.siteId === f.siteId && L.face.at === f.at;
        const b = ui.button(`${f.title || siteLabel(f.site)} · ${U.ago(f.at)}`, "mini" + (same ? "" : " primary"), () => linkFace(f),
          same ? "Already linked" : `Link ${siteLabel(f.site)}'s face values and free seats to this viagogo event`);
        b.disabled = !!same;
        line.append(b);
      }
      box.append(line);
    }
    const paste = ui.el("div", "dr-paste");
    const area = ui.el("textarea");
    area.placeholder = 'Paste a face-value code ("Copy for viagogo" on the ticket site) — ⌘V / Ctrl+V';
    area.rows = 1;
    area.addEventListener("paste", (e) => {
      const text = e.clipboardData && e.clipboardData.getData("text");
      if (text) {
        e.preventDefault();
        takeFace(text);
      }
    });
    const read = ui.button("Paste from clipboard", "mini", async () => {
      try {
        takeFace(await navigator.clipboard.readText());
      } catch (e) {
        note("The clipboard can't be read from here: click in the box and press ⌘V / Ctrl+V.", true);
      }
    });
    paste.append(area, read);
    if (L) paste.append(ui.button("Close", "ghost mini", () => { faceOpen = false; faceEl = null; lastBodySig = null; render(); }));
    box.append(paste);
    return box;
  }

  /* ---------------- face value money --------------------------------- */

  const fxRates = () => (state && state.fx && state.fx.rates) || {};
  const toUsd = (n, cur) => F.convert(n, cur, "USD", fxRates());
  /* dinars and lek in whole units, the rest as money */
  const faceMoney = (n, cur) =>
    ["RSD", "ALL"].includes(cur) ? `${Math.round(n).toLocaleString("en")} ${cur === "ALL" ? "L" : cur}` : P.formatMoney(n, cur);

  /* -> { L, how, secs, sec } for a viagogo section, or null with nothing
   * linked. secs is every face sector the section stands for — more than one
   * when viagogo names it more loosely ("210" for "210 RIGHT P" and "210 LEFT
   * K"); sec is set only when there is exactly one. */
  /* what the team's section names list maps a viagogo section to (its
   * codes), tried before any rule (docs/plans/stubhub.md D10), or null */
  function namedCodes(label) {
    const tracked = state && state.events && SK.names ? trackedEvent() : null;
    const named = tracked ? SK.names.resolve(tracked, label, MARKET) : null;
    return named && named.how !== "off" ? named.codes : null;
  }

  function faceOf(label) {
    const L = faceLink();
    if (!L) return null;
    const m = F.match(L.face, label, L.map, namedCodes(label));
    /* a sector priced by category (Posttick) is one entry per category */
    const secs = m.codes.flatMap((c) => F.entriesOf(L.face, c)).sort((a, b) => b.price - a.price);
    return { L, how: m.how, secs, sec: secs.length === 1 ? secs[0] : null };
  }

  /* one display price against one face sector: the gap in dollars and the multiple */
  function vsOne(priceShown, L, sec) {
    if (!sec || !(priceShown > 0)) return null;
    const cur = currencyOfStore();
    const faceShown = F.convert(sec.price, L.face.currency, cur, fxRates());
    if (!faceShown) return null;
    const a = toUsd(priceShown, cur), b = toUsd(sec.price, L.face.currency);
    return { mult: priceShown / faceShown, usd: a !== null && b !== null ? a - b : null };
  }

  /* against every price the section stands for: lo is against the dearest
   * face value, hi against the cheapest — the colour goes by lo, so a split
   * section is never shown rosier than its dearest seats */
  function vsFace(priceShown, f) {
    if (!f || !f.secs.length) return null;
    const lo = vsOne(priceShown, f.L, f.secs[0]);
    const hi = vsOne(priceShown, f.L, f.secs[f.secs.length - 1]);
    if (!lo || !hi) return null;
    return { lo, hi, mult: lo.mult, split: f.secs[0].price !== f.secs[f.secs.length - 1].price };
  }

  const multBand = (m) => (m < 1 ? "fv-lo" : m < 1.3 ? "fv-mid" : "fv-hi");
  const usdGap = (n) => (n === null ? "" : `${n < 0 ? "−" : "+"}${P.formatMoney(Math.abs(n), "USD")}`);
  const vsText = (v) => {
    if (!v) return "";
    if (v.lo && v.split) {
      const d = v.lo.usd !== null && v.hi.usd !== null ? `${usdGap(v.lo.usd)} to ${usdGap(v.hi.usd)} · ` : "";
      return `${d}${F.multText(v.lo.mult)}–${F.multText(v.hi.mult).slice(1)}`;
    }
    const one = v.lo || v;
    return (one.usd === null ? "" : usdGap(one.usd) + " · ") + F.multText(one.mult);
  };

  const freeText = (x) =>
    x.unmapped ? "standing" : x.available === null ? "not read" : x.available <= 0 ? "sold out"
      : x.perTable ? U.plural(Math.floor(x.available / x.perTable), "table") : `${x.available} free`;
  const range = (lo, hi, fmt) => (lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`);
  /* "2,500–3,000 RSD": a currency written after the number is written once */
  const faceRange = (lo, hi, cur) =>
    lo === hi || !["RSD", "ALL"].includes(cur) ? range(lo, hi, (n) => faceMoney(n, cur))
      : `${Math.round(lo).toLocaleString("en")}–${faceMoney(hi, cur)}`;

  /* the face value cell: one price, or a range over the sectors the section
   * is split into — with a select, so a wrong guess is put right where it shows */
  function faceCell(s) {
    const td = ui.el("td", "n fv");
    const f = faceOf(s.label);
    const cur = f.L.face.currency;
    if (f.secs.length) {
      const lo = f.secs[f.secs.length - 1].price, hi = f.secs[0].price;
      td.append(ui.el("b", null, faceRange(lo, hi, cur)));
      const ul = toUsd(lo, cur), uh = toUsd(hi, cur);
      td.append(ui.el("small", null, ul === null ? "no $ rate" : range(ul, uh, (n) => P.formatMoney(n, "USD"))));
      if (f.secs.length > 1) {
        const free = f.secs.reduce((n, x) => n + Math.max(0, x.available || 0), 0);
        td.append(ui.el("small", "fv-split", `split · ${U.plural(f.secs.length, "sector")} · ${free} free`));
      }
      const v = vsFace(s.sum.cheapest, f);
      td.title = f.secs.map((x) => `${F.nameOf(x)}: ${faceMoney(x.price, cur)} · ${freeText(x)}`).join("\n") +
        (v ? `\nCheapest here ${price(s.sum.cheapest)}: ${vsText(v)}` : "");
    }
    const sel = ui.el("select", "fv-pick");
    const opt = (value, text, on) => {
      const o = ui.el("option", null, text);
      o.value = value;
      o.selected = !!on;
      sel.append(o);
    };
    const guessed = F.match(f.L.face, s.label, {}, namedCodes(s.label));
    const manual = f.how === "picked" || f.how === "none";
    opt("__auto", guessed.codes.length > 1 ? `auto · ${U.plural(guessed.codes.length, "sector")}` : guessed.codes.length ? `auto · ${guessed.codes[0]}` : "auto · no match", !manual);
    opt("", "— none —", f.how === "none");
    /* one option per sector, with its price or the range of its categories */
    const pickedCode = f.how === "picked" && f.secs.length ? f.secs[0].code : null;
    const codes = [...new Set(f.L.face.sectors.map((x) => x.code))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    for (const code of codes) {
      const ps = F.entriesOf(f.L.face, code).map((x) => x.price);
      opt(code, `${code} · ${faceRange(Math.min(...ps), Math.max(...ps), cur)}`, pickedCode === code);
    }
    sel.title = f.how === "picked" ? "Picked by hand — choose auto to go back to the guess"
      : f.how === "none" ? "Set to no sector by hand"
      : f.how === "listed" ? "From the team's section names (the Sections tab) — pick one to change it on this PC only"
      : f.how === "split" ? `Guessed: ${PL_NAME}'s ${s.label} covers ${f.secs.map((x) => F.nameOf(x)).join(", ")} — pick one if it is only one of them`
      : f.secs.length ? "Guessed by name — change it if wrong" : "No sector guessed — pick it";
    for (const t of ["click", "keydown", "pointerdown"]) sel.addEventListener(t, (e) => e.stopPropagation());
    sel.addEventListener("change", () => pickFace(s.label, sel.value));
    td.append(sel);
    return td;
  }

  /* the head of an opened section: its face value(s), how far the listings
   * sit, and — split over several sectors — each one's price and free seats */
  function faceLine(s) {
    const f = faceOf(s.label);
    if (!f) return null;
    const wrap = ui.el("div", "dr-face-head");
    const box = ui.el("div", "dr-face-sum");
    wrap.append(box);
    if (!f.secs.length) {
      box.append(ui.el("span", "m", "No face value for this section — pick its sector in the Face value column."));
      return wrap;
    }
    const cur = f.L.face.currency;
    const site = siteLabel(f.L.face.site);
    const lo = f.secs[f.secs.length - 1].price, hi = f.secs[0].price;
    const ul = toUsd(lo, cur), uh = toUsd(hi, cur);
    box.append(ui.el("b", null, `Face value ${faceRange(lo, hi, cur)}${ul !== null ? ` · ${range(ul, uh, (n) => P.formatMoney(n, "USD"))}` : ""}`));
    box.append(ui.el("span", "m", f.sec ? `${F.nameOf(f.sec)} on ${site}` : `split over ${U.plural(f.secs.length, "sector")} on ${site}`));
    const live = s.rows.filter((r) => !r.sold && r.price > 0).map((r) => r.price).sort((a, b) => a - b);
    if (live.length) {
      const low = vsFace(live[0], f);
      const mid = vsFace(live[Math.floor((live.length - 1) / 2)], f);
      if (low) box.append(ui.el("span", "fv " + multBand(low.mult), `cheapest ${vsText(low)}`));
      if (mid && live.length > 2) box.append(ui.el("span", "fv " + multBand(mid.mult), `median ${vsText(mid)}`));
    }
    if (f.sec) {
      box.append(ui.el("span", "m", `${freeText(f.sec)} on ${site}`));
      return wrap;
    }

    /* one line per face sector: its price, its seats, and the cheapest here against it */
    const { colorOf } = F.tiers(f.L.face.sectors.map((x) => x.price));
    const ul2 = ui.el("ul", "dr-face-split");
    for (const x of f.secs) {
      const li = ui.el("li", x.available > 0 ? "" : "empty");
      const dot = ui.el("span", "tier-dot");
      dot.style.background = colorOf(x.price);
      const usd = toUsd(x.price, cur);
      const v = live.length ? vsOne(live[0], f.L, x) : null;
      li.append(
        dot,
        ui.el("b", null, F.nameOf(x)),
        ui.el("span", "p", faceMoney(x.price, cur)),
        ui.el("span", "m", usd === null ? "" : P.formatMoney(usd, "USD")),
        ui.el("span", null, freeText(x)),
        ui.el("span", "m", x.available > 0 && !x.perTable && x.longest ? `longest ${x.longest}` : ""),
      );
      if (v) li.append(ui.el("span", "fv " + multBand(v.mult), `cheapest here ${usdGap(v.usd)} · ${F.multText(v.mult)}`));
      ul2.append(li);
    }
    wrap.append(ul2);
    return wrap;
  }

  /* ---------------- price groups ------------------------------------ *
   * Folded groups are remembered with the drawer's height and sorting:
   * "list:<lo>-<hi>" in the section table, "seats" and "seats:<price>" in
   * the face-value list below it. */

  const isClosed = (key) => (view.closed || []).includes(key);
  function toggleClosed(key) {
    const set = new Set(view.closed || []);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    view.closed = [...set];
    saveView();
    lastBodySig = null;
    render();
  }

  /* a clickable group head: caret, a dot per price, the label, the counts */
  function groupHead(tag, key, colors, label, extra, onToggle) {
    const head = ui.el(tag, "dr-tier" + (isClosed(key) ? " closed" : ""));
    head.tabIndex = 0;
    head.append(ui.el("span", "caret", isClosed(key) ? "▸" : "▾"));
    for (const c of colors) {
      const dot = ui.el("span", "tier-dot");
      dot.style.background = c;
      head.append(dot);
    }
    head.append(ui.el("b", null, label));
    for (const x of extra.filter(Boolean)) head.append(typeof x === "string" ? ui.el("span", "m", x) : x);
    const go = (e) => { e.stopPropagation(); (onToggle || (() => toggleClosed(key)))(); };
    head.addEventListener("click", go);
    head.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(e); } });
    head.title = isClosed(key) ? "Show this group" : "Fold this group";
    return head;
  }

  /* the section table's groups: one per face price (or price range, for a
   * section split over several), dearest first, unmatched last */
  function priceGroups(list) {
    const groups = new Map();
    for (const s of list) {
      const f = faceOf(s.label);
      const lo = f.secs.length ? f.secs[f.secs.length - 1].price : 0;
      const hi = f.secs.length ? f.secs[0].price : 0;
      const key = f.secs.length ? `${lo}-${hi}` : "none";
      if (!groups.has(key)) groups.set(key, { key, lo, hi, f, sections: [] });
      groups.get(key).sections.push(s);
    }
    return [...groups.values()].sort((a, b) => b.hi - a.hi || b.lo - a.lo || (a.key === "none") - (b.key === "none"));
  }

  /* Every sector of the ticket site with seats free, at its face value, next
   * to the cheapest viagogo price for it: where buying and listing pays. */
  function faceSeats(list) {
    const L = faceLink();
    if (!L) return null;
    const cur = L.face.currency;
    const site = siteLabel(L.face.site);
    const bySector = new Map();
    for (const s of list) {
      for (const x of faceOf(s.label).secs) {
        const a = bySector.get(x.code) || [];
        a.push(s);
        bySector.set(x.code, a);
      }
    }
    /* everything but what is sold out: a standing area or a sector that was
     * not read may still have seats */
    const soldOut = (x) => !x.unmapped && x.available !== null && x.available <= 0;
    const rows = L.face.sectors.filter((x) => !soldOut(x));
    const gone = L.face.sectors.length - rows.length;
    const box = ui.el("div", "dr-face-seats");
    const seats = rows.reduce((n, x) => n + Math.max(0, x.available || 0), 0);
    box.append(groupHead("div", "seats", [], `Seats on ${site}`, [
      `${U.plural(rows.length, "sector")} · ${seats} seats free · read ${U.ago(L.face.at)}`,
      gone ? `${gone} sold out left out` : "",
      "face value against the cheapest here",
    ]));
    if (isClosed("seats")) return box;
    if (!rows.length) {
      box.append(ui.el("p", "note", `Everything was sold out on ${site} when it was read.`));
      return box;
    }
    const { colorOf } = F.tiers(L.face.sectors.map((x) => x.price));
    rows.sort((a, b) => b.price - a.price || (b.available || 0) - (a.available || 0) || a.code.localeCompare(b.code, "en", { numeric: true }));
    const t = ui.el("table", "dr-table");
    const hr = ui.el("tr");
    const heads = [
      ["Sector", `The sector on ${site}`],
      ["Face", `Its price on ${site}`],
      ["$", "The face value in US dollars, at today's rate"],
      ["Free", `Free seats on ${site} (whole tables for bar tables)`],
      ["Longest", "The longest run of seats next to each other"],
      [PL_NAME, `The ${PL_NAME} sections matched to it, and their cheapest price`],
      ["vs face", `The cheapest ${PL_NAME} price against the face value`],
    ];
    for (const [h, why] of heads) {
      const th = ui.el("th", null, h);
      th.title = why;
      hr.append(th);
    }
    const thead = ui.el("thead");
    thead.append(hr);
    const tbody = ui.el("tbody");
    const prices = [...new Set(rows.map((x) => x.price))];
    for (const p of prices) {
      const group = rows.filter((x) => x.price === p);
      const key = `seats:${p}`;
      const gtr = ui.el("tr", "dr-tier-row");
      const gtd = ui.el("td");
      gtd.colSpan = heads.length;
      const usd = toUsd(p, cur);
      const free = group.reduce((n, x) => n + Math.max(0, x.available || 0), 0);
      gtd.append(groupHead("div", key, [colorOf(p)], faceMoney(p, cur), [
        usd === null ? "" : P.formatMoney(usd, "USD"),
        `${U.plural(group.length, "sector")} · ${free} free`,
      ]));
      gtr.append(gtd);
      tbody.append(gtr);
      if (isClosed(key)) continue;
      for (const x of group) {
        const tr = ui.el("tr", "sec");
        const first = ui.el("td");
        const dot = ui.el("span", "tier-dot");
        dot.style.background = colorOf(x.price);
        first.append(dot, ui.el("b", null, F.nameOf(x)));
        const secs = bySector.get(x.code) || [];
        const cheapest = secs.map((s) => s.sum.cheapest).filter((n) => n !== null).sort((a, b) => a - b)[0];
        const v = cheapest !== undefined ? vsOne(cheapest, L, x) : null;
        tr.append(
          first,
          ui.el("td", "n", faceMoney(x.price, cur)),
          ui.el("td", "n", usd === null ? "—" : P.formatMoney(usd, "USD")),
          ui.el("td", "n", x.available > 0 && !x.perTable ? String(x.available) : freeText(x)),
          ui.el("td", "n", x.perTable || !x.longest ? "—" : String(x.longest)),
          ui.el("td", "n", secs.length ? `${secs.map((s) => s.label).join(", ")}${cheapest !== undefined ? ` · ${price(cheapest)}` : ""}` : "not listed"),
          ui.el("td", "n" + (v ? " fv " + multBand(v.mult) : ""), v ? vsText(v) : "—"),
        );
        if (secs.length) {
          tr.title = "Open the matched viagogo section above";
          tr.addEventListener("click", () => {
            for (const s of secs) faceExpanded.add(s.key);
            /* its group may be folded: open it so the section can be seen */
            const want = new Set(priceGroups(secs).map((g) => `face:${g.key}`));
            view.closed = (view.closed || []).filter((k) => !want.has(k));
            saveView();
            lastBodySig = null;
            render();
            const open = app && app.querySelector(".dr-face-table tr.sec.open");
            if (open) open.scrollIntoView({ block: "center", behavior: "smooth" });
          });
        }
        tbody.append(tr);
      }
    }
    t.append(thead, tbody);
    const wrap = ui.el("div", "dr-table-wrap");
    wrap.append(t);
    box.append(wrap);
    return box;
  }

  /* ---------------- the Face value tab -------------------------------- *
   * Everything about face value lives here, apart from the listings table:
   * which ticket-site event is linked, and for every section how many
   * listings sit below or above face value and by how much. A section split
   * over several prices counts a listing as below only under the cheapest of
   * them, above only over the dearest, and "within" in between. */

  function placeOf(priceShown, f) {
    const v = vsFace(priceShown, f);
    if (!v) return null;
    return { v, where: v.hi.mult < 1 ? "below" : v.lo.mult >= 1 ? "above" : "within" };
  }

  function faceStats(s, f) {
    const live = s.rows.filter((r) => !r.sold && r.price > 0).sort((a, b) => a.price - b.price);
    const out = { live, below: [], within: [], above: [] };
    if (!f || !f.secs.length) return out;
    for (const r of live) {
      const p = placeOf(r.price, f);
      if (p) out[p.where].push({ r, v: p.v });
    }
    return out;
  }

  function faceSource(L) {
    const line = ui.el("div", "dr-face-line dr-face-source");
    line.append(
      ui.el("b", null, L.face.title || "Linked event"),
      ui.el("span", "m", `${siteLabel(L.face.site)} · ${U.plural(L.face.sectors.length, "price")} · read ${U.ago(L.face.at)}`),
      ui.el("span", "spacer"),
      ui.button(faceOpen ? "Done" : "Change", "mini", () => { faceOpen = !faceOpen; faceEl = null; lastBodySig = null; render(); },
        "Link another event, a fresh read or a pasted code"),
    );
    return line;
  }

  /* how far a section's listings are from face value */
  function faceTable(list) {
    const L = faceLink();
    const cur = L.face.currency;
    const { colorOf } = F.tiers(L.face.sectors.map((x) => x.price));
    const wrap = ui.el("div", "dr-table-wrap");
    const t = ui.el("table", "dr-table dr-face-table");
    const heads = [
      ["Section", ""],
      ["Face value", `The price on ${siteLabel(L.face.site)}, in its currency and in US dollars — change the sector if the guess is wrong`],
      ["Listings", "Listings viagogo shows in this section"],
      ["Below face", "Listings under face value, and the furthest under"],
      ["Above face", "Listings over face value, and the furthest over"],
      ["Cheapest", "The cheapest listing against face value"],
      ["Median", "The middle listing against face value"],
    ];
    const hr = ui.el("tr");
    for (const [h, why] of heads) {
      const th = ui.el("th", null, h);
      if (why) th.title = why;
      hr.append(th);
    }
    const thead = ui.el("thead");
    thead.append(hr);
    const tbody = ui.el("tbody");
    const vsCell = (x) => (x ? ui.el("td", "n fv " + multBand(x.v.mult), vsText(x.v)) : ui.el("td", "n", "—"));
    const countCell = (items, far) => {
      const td = ui.el("td", "n");
      if (!items.length) { td.textContent = "0"; return td; }
      td.append(ui.el("b", null, String(items.length)));
      if (far) td.append(ui.el("small", null, vsText(far.v)));
      return td;
    };
    const addRow = (s) => {
      const f = faceOf(s.label);
      const st = faceStats(s, f);
      const tr = ui.el("tr", "sec" + (faceExpanded.has(s.key) ? " open" : ""));
      tr.tabIndex = 0;
      const first = ui.el("td");
      first.append(ui.el("b", null, s.label));
      if (s.sum.mine.length) first.append(ui.el("small", null, `${s.sum.mine.length} yours`));
      const mid = st.live.length ? st.live[Math.floor((st.live.length - 1) / 2)] : null;
      const cheap = st.live[0] ? placeOf(st.live[0].price, f) : null;
      const median = mid && st.live.length > 2 ? placeOf(mid.price, f) : null;
      const belowCell = countCell(st.below, st.below[0]);
      const aboveCell = countCell(st.above, st.above[st.above.length - 1]);
      if (st.within.length) belowCell.title = `${U.plural(st.within.length, "listing")} sit between this section's face values`;
      tr.append(first, faceCell(s), ui.el("td", "n", String(st.live.length)), belowCell, aboveCell, vsCell(cheap), vsCell(median));
      const toggle = () => {
        if (faceExpanded.has(s.key)) faceExpanded.delete(s.key);
        else faceExpanded.add(s.key);
        lastBodySig = null;
        render();
      };
      tr.addEventListener("click", toggle);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
      tbody.append(tr);
      if (!faceExpanded.has(s.key)) return;
      const dtr = ui.el("tr", "dr-detail");
      const td = ui.el("td");
      td.colSpan = heads.length;
      const fl = faceLine(s);
      if (fl) td.append(fl);
      if (f.secs.length) {
        const ul = ui.el("ul", "dr-list");
        for (const r of st.live) {
          const p = placeOf(r.price, f);
          const li = ui.el("li", (r.mine ? "mine" : r.maybe ? "maybe" : "") + (p ? " at-" + p.where : ""));
          li.append(ui.el("span", "p", price(r.price)));
          if (p) li.append(ui.el("span", "fv " + multBand(p.v.mult), vsText(p.v)));
          const qty = r.qtyMax ? (r.qtyMin && r.qtyMin !== r.qtyMax ? `${r.qtyMin}–${r.qtyMax} together` : `${r.qtyMax} together`) : "";
          li.append(ui.el("span", "m", [r.mine ? "yours" : r.maybe ? "possibly yours" : "", r.row ? `Row ${r.row}` : "", qty].filter(Boolean).join(" · ")));
          if (p && !p.v.split) li.title = `${price(r.price)} against ${F.nameOf(f.secs[0])} at ${faceMoney(f.secs[0].price, cur)}`;
          else if (p) li.title = f.secs.map((x) => `${F.nameOf(x)}: ${vsText(vsOne(r.price, f.L, x))}`).join("\n");
          ul.append(li);
        }
        td.append(ul);
      }
      dtr.append(td);
      tbody.append(dtr);
    };
    for (const g of priceGroups(list)) {
      const key = `face:${g.key}`;
      const gtr = ui.el("tr", "dr-tier-row");
      const gtd = ui.el("td");
      gtd.colSpan = heads.length;
      let below = 0, above = 0, all = 0;
      for (const s of g.sections) {
        const st = faceStats(s, faceOf(s.label));
        below += st.below.length; above += st.above.length; all += st.live.length;
      }
      const counts = `${U.plural(g.sections.length, "section")} · ${U.plural(all, "listing")}`;
      if (g.key === "none") {
        gtd.append(groupHead("div", key, [F.NO_PRICE], "No face value", [counts, "pick the sector in the Face value column"]));
      } else {
        const ul = toUsd(g.lo, cur), uh = toUsd(g.hi, cur);
        gtd.append(groupHead("div", key, g.lo === g.hi ? [colorOf(g.hi)] : [colorOf(g.hi), colorOf(g.lo)], faceRange(g.lo, g.hi, cur), [
          ul === null ? "" : range(ul, uh, (n) => P.formatMoney(n, "USD")),
          counts,
          below ? ui.el("span", "fv fv-lo", `${below} below face`) : "",
          above ? ui.el("span", "fv fv-hi", `${above} above`) : "",
        ]));
      }
      gtr.append(gtd);
      tbody.append(gtr);
      if (!isClosed(key)) g.sections.forEach(addRow);
    }
    t.append(thead, tbody);
    wrap.append(t);
    return wrap;
  }

  function faceView(list) {
    const box = ui.el("div", "dr-face-view");
    const L = faceLink();
    if (L) box.append(faceSource(L));
    if (!L || faceOpen) box.append(faceEl || (faceEl = faceBox()));
    if (!L) {
      box.append(ui.el("p", "dr-empty", 'Link the ticket site\'s face values: pick one of your tracked events, a stadium read on this PC, or paste a code copied with "Copy for viagogo" on the ticket site.'));
      return box;
    }
    if (list.length) {
      let below = 0, within = 0, above = 0, all = 0, unmatched = 0;
      for (const s of list) {
        const f = faceOf(s.label);
        if (!f.secs.length) { unmatched++; continue; }
        const st = faceStats(s, f);
        below += st.below.length; within += st.within.length; above += st.above.length; all += st.live.length;
      }
      const sumLine = ui.el("div", "dr-face-line dr-face-totals");
      sumLine.append(ui.el("b", null, `${U.plural(all, "listing")} against face value`));
      sumLine.append(ui.el("span", "fv fv-lo", `${below} below`));
      if (within) sumLine.append(ui.el("span", "fv fv-mid", `${within} within a split section's range`));
      sumLine.append(ui.el("span", "fv fv-hi", `${above} above`));
      if (unmatched) sumLine.append(ui.el("span", "m", `${U.plural(unmatched, "section")} without a face value`));
      box.append(sumLine, faceTable(list));
    } else {
      box.append(ui.el("p", "note", "Scan the listings to see them against face value."));
    }
    const fs = faceSeats(list);
    if (fs) box.append(fs);
    return box;
  }

  /* ---------------- the team's stored scans --------------------------- *
   * Stored scans are the team's (Supabase vg_scans, docs/plans/team-scans.md),
   * listed here with who stored each: every complete scan by hand (afterScan
   * → storeScan), and the scheduled ones (docs/plans/listing-scans.md). Each
   * carries a small summary with what changed since the stored scan of its
   * kind before it, and its scope. Any can be deleted (D36). After 7 days a
   * day's scans become one daily record (in the app).
   * Supabase lists them without their listings; this PC keeps, in
   * chrome.storage under a "cache:" key (no other page redraws for it), the
   * list and the listings of the newest SAVED_LOCAL; the others come from
   * Supabase when they are needed (ensureRows, rowsOf). A refresh clears the
   * scan on screen, never what was stored. */

  const SAVED_PREFIX = ON_SH ? "cache:shscans:" : "cache:vgscans:";
  const SAVED_LOCAL = 2; // stored scans whose listings this PC keeps (the default comparison)
  const LISTED_MS = 7 * 24 * HOUR; // Changes lists the last 7 days (older ones are daily records)
  let saved = [];
  let diffPick = null; // the scans picked in Changes: stored scan ids, "now" = the scan on screen; null = the default two
  let diffAll = false; // the Changes list shows every stored scan, not only the newest
  const diffOpen = new Set(); // sections opened in the Changes tab
  const rowsAsked = new Set(); // stored scans whose listings were asked of Supabase (by dbId)
  let rowsProblem = "";

  const savedKey = () => SAVED_PREFIX + eventId;
  const isSaved = () => !!(store && store.scan) && saved.some((x) => x.at === store.scan.at);
  const signedIn = () => !!(state && state.auth && state.auth.signedIn);
  const trackedKey = () => {
    const ev = signedIn() ? trackedEvent() : null;
    return ev ? ev.key : null;
  };
  const clock = (ts) => SK.util.fmtClock(ts);
  const timeOf = (v) => (typeof v === "number" ? v : Date.parse(v) || 0);

  /* what this PC writes down: the list, with the listings of the newest few */
  function forLocal(list) {
    const keep = new Set(list.slice(-SAVED_LOCAL).map((x) => x.at));
    return list.map((x) => (keep.has(x.at) || !Array.isArray(x.rows) ? x : Object.assign({}, x, { rows: null })));
  }

  async function keepLocal(list) {
    if (list.length) await chrome.storage.local.set({ [savedKey()]: forLocal(list) });
    else await chrome.storage.local.remove(savedKey());
  }

  async function loadSaved() {
    const id = eventId;
    let list = [];
    try {
      const got = await chrome.storage.local.get(savedKey());
      list = Array.isArray(got[savedKey()]) ? got[savedKey()] : [];
    } catch (e) {
      /* nothing kept, or the extension was reloaded */
    }
    if (id !== eventId) return;
    /* a scan kept only on this PC (before 2026-12-01) is dropped: stored scans are the team's */
    const before = list.length;
    saved = M.mergeSaved(list.filter((x) => x && x.dbId), [], 0);
    if (saved.length !== before) keepLocal(saved).catch(() => {});
    lastBodySig = null;
    render();
    syncSaved(id);
  }

  /* Supabase's list of this event's scans, with the listings this tab or PC
   * already has (and extra: a scan just stored, with its listings). Only what
   * Supabase lists stays: deleted, replaced or rolled up elsewhere, it goes. */
  function takeRemote(remote, extra) {
    const local = saved.concat(extra || []).filter((y) => Array.isArray(y.rows));
    return M.mergeSaved(remote.map((x) => {
      const y = local.find((z) => z.at === x.at);
      return y ? Object.assign({}, y, x, { rows: y.rows }) : x;
    }), [], 0);
  }

  async function takeList(remote, extra) {
    if (!Array.isArray(remote)) return;
    const next = takeRemote(remote, extra);
    if (sigOf(next) === sigOf(saved) && !extra) return;
    if (diffPick) diffPick = diffPick.filter((p) => p === "now" || next.some((x) => x.id === p));
    saved = next;
    try { await keepLocal(saved); } catch (e) { /* cosmetic */ }
    lastBodySig = null;
    render();
  }

  /* The listings of the picked stored scans that this tab does not have,
   * asked of Supabase once; they stay in this tab (not on the PC). */
  async function ensureRows(list) {
    const want = list.filter((x) => x && !Array.isArray(x.rows) && x.dbId && !rowsAsked.has(String(x.dbId)));
    if (!want.length || !signedIn()) return;
    const id = eventId;
    for (const x of want) rowsAsked.add(String(x.dbId));
    rowsProblem = "";
    try {
      const got = await ui.send("vgScanRows", { ids: want.map((x) => x.dbId) });
      if (id !== eventId) return;
      const found = (got || []).filter((x) => Array.isArray(x.rows));
      saved = M.mergeSaved(saved, found, 0);
      if (found.length < want.length) rowsProblem = "a picked scan is no longer stored (deleted, or rolled up into a daily record)";
    } catch (e) {
      if (id !== eventId) return;
      /* asked once: Try again asks again (never on its own, in a loop) */
      rowsProblem = e.message;
    }
    lastBodySig = null;
    render();
  }
  const sigOf = (list) => list.map((x) => `${x.at}:${x.dbId || ""}`).join();

  /* what Supabase has for this event, taken in */
  async function syncSaved(id) {
    let remote;
    try {
      remote = await ui.send("vgScans", { vgEventId: id, market: MARKET });
    } catch (e) {
      return; /* offline or signed out: the list kept here stays */
    }
    if (id !== eventId || !Array.isArray(remote)) return;
    await takeList(remote);
  }

  /* the event's list, fresh from Supabase, before anything is checked against it */
  async function refreshList(id) {
    const remote = await ui.send("vgScans", { vgEventId: id, market: MARKET });
    if (!Array.isArray(remote)) throw new Error("sign in to Seat Tracker");
    if (id === eventId) await takeList(remote);
  }

  /* the listings of one stored scan, from this tab or Supabase */
  async function rowsOf(x) {
    if (Array.isArray(x.rows)) return x;
    const got = (await ui.send("vgScanRows", { ids: [x.dbId] })) || [];
    const full = got.find((y) => y.at === x.at && Array.isArray(y.rows));
    if (!full) throw new Error("the stored scan to compare with is gone");
    saved = M.mergeSaved(saved, [full], 0);
    return saved.find((y) => y.at === x.at) || full;
  }

  /* the newest stored scan of the same kind as snap (signed in or out, the
   * currency), older than it, with its listings; skipId: one left out */
  async function baseOf(snap, skipId) {
    const kind = M.kindOf(snap);
    const same = saved.filter((x) => x.dbId && x.dbId !== skipId && x.at < snap.at && M.kindOf(x) === kind);
    return same.length ? rowsOf(same[same.length - 1]) : null;
  }

  /* save_vg_scan's answer, taken in -> { text, isError, stored, reason } for the note */
  async function takeAnswer(r, scan) {
    const a = (r && r.answer) || {};
    if (a.stored) {
      if (diffPick) diffPick = diffPick.map((p) => (p === "now" ? scan.id : p));
      await takeList(r.list, [Object.assign({}, scan, { dbId: String(a.id) })]);
      lsAsked = 0;
      /* D35: the first scan by hand of a page enrols it */
      const ev = signedIn() ? trackedEvent() : null;
      return { text: a.enrolled && ev && ev.listScanEvery > 0 ? "Stored for the team. Automatic scans start from now." : "Stored for the team.", stored: true };
    }
    if (Array.isArray(r && r.list)) await takeList(r.list);
    const by = a.by || "another PC";
    const reason = a.reason || "unknown";
    if (a.reason === "recent") return { text: `Not stored: ${by} stored one at ${clock(timeOf(a.at))}.`, reason };
    if (a.reason === "stale" || a.reason === "older")
      return { text: `A newer scan was stored meanwhile (${when(timeOf(a.at))}, ${by}). Scan again to store a newer one.`, isError: true, reason };
    if (a.reason === "duplicate") return { text: "Already stored.", reason };
    if (a.reason === "signed-out") return { text: "Not stored: sign in to Seat Tracker.", isError: true, reason };
    return { text: "Not stored: Supabase gave no answer it knows.", isError: true, reason };
  }

  /* the scan on screen, as stored: StubHub's section figures go with a scoped one (D33) */
  const snapInfo = () =>
    Object.assign({}, info, store && store.scan && store.scan.sectionStats ? { sectionStats: store.scan.sectionStats } : {});

  /* The complete scan on screen, stored for the team with what changed
   * since the stored scan of its kind before it. auto: a scheduled scan
   * (D23: it always restarts the event's timer); eventKey: its event.
   * -> { text, isError, stored, reason } for the note */
  async function storeScan(auto, eventKey) {
    const id = eventId;
    const snap = M.snapshotOf(store, snapInfo(), Date.now());
    try {
      await refreshList(id);
      const prev = await baseOf(snap, null);
      if (id !== eventId) return null;
      const scan = withScore(Object.assign({}, snap, { summary: M.scanSummary(snap, prev) }));
      const r = await ui.send("saveVgScan", { scan, eventKey: eventKey || trackedKey(), auto: !!auto, mapNames: PL.readSections() });
      return id === eventId ? takeAnswer(r, scan) : null;
    } catch (e) {
      return { text: `Not stored: ${String(e.message || e).replace(/\.+$/, "")}.`, isError: true, reason: "error" };
    }
  }

  /* × on a stored scan (D36): deleted for the whole team; the scan after it
   * has its changes worked out again, against the one before (the service
   * worker does both in one step) */
  async function deleteSaved(id) {
    const x = saved.find((y) => y.id === id);
    if (!x || !x.dbId) return;
    const stored = saved.filter((y) => y.dbId);
    const last = stored[stored.length - 1] === x;
    if (!confirm(`Delete the stored scan of ${when(x.at)} (${x.by || "a PC"}) for the whole team?${last ? "" : " The next scan's changes are worked out again, against the scan before this one."}`)) return;
    note("Deleting…");
    try {
      const r = await ui.send("deleteVgScan", { id: x.dbId, vgEventId: eventId, market: MARKET });
      const a = (r && r.answer) || {};
      if (a.deleted) note("Deleted for the whole team.");
      else if (a.reason === "changed" || a.reason === "not_newest") note("The stored scans changed meanwhile: look again and retry.", true);
      else note("Already gone.");
      if (r && Array.isArray(r.list)) await takeList(r.list);
    } catch (e) {
      note(e.message, true);
    }
    lastBodySig = null;
    render();
  }

  /* The scans compared in Changes, oldest first: the ones picked (two or
   * more), or by default the scan on screen when it is not saved yet, else
   * the newest saved one, with the saved one before it.
   * -> { now (the unsaved scan on screen, or null), ids, list } */
  function pickedScans() {
    const now = store.scan && !isSaved() ? M.snapshotOf(store, info) : null;
    const byId = (p) => (p === "now" ? now : saved.find((x) => x.id === p) || null);
    const ids = diffPick
      ? diffPick.filter((p) => !!byId(p))
      : now ? ["now"].concat(saved.slice(-1).map((x) => x.id)) : saved.slice(-2).map((x) => x.id);
    return { now, ids, list: ids.map(byId).filter(Boolean).sort((a, b) => a.at - b.at) };
  }

  function togglePick(id) {
    const ids = pickedScans().ids;
    diffPick = ids.includes(id) ? ids.filter((p) => p !== id) : ids.concat(id);
    lastBodySig = null;
    render();
  }

  /* ---------------- the Changes tab ---------------------------------- */

  const money = (n, cur) => P.formatMoney(n, cur || "USD");
  const when = (ts) => new Date(ts).toLocaleString(undefined, Object.assign({ weekday: "short", day: "numeric", month: "short" }, SK.util.CLOCK));
  /* a saved scan listed by Supabase comes without its rows: its count is the one saved with it */
  const forSaleOf = (x) => (Array.isArray(x.rows) ? x.rows.filter((r) => !r.sold && r.price > 0).length : Number(x.listings) || 0);
  const scanText = (x) => `${when(x.at)} · ${U.plural(forSaleOf(x), "listing")} · ${x.signedIn ? "signed in" : "signed out"}${ON_SH ? " (StubHub)" : ""}${x.complete ? "" : " · partly read"}${x.by ? ` · ${x.by}` : ""}`;
  const qtyText = (r) => (r.qtyMax ? (r.qtyMin && r.qtyMin !== r.qtyMax ? `${r.qtyMin}–${r.qtyMax}` : String(r.qtyMax)) : "?");
  const signed = (n, fmt) => (n > 0 ? "+" : n < 0 ? "−" : "±") + (fmt ? fmt(Math.abs(n)) : String(Math.abs(n)));
  const spanOf = (a, b) => {
    const min = Math.round(Math.abs(b - a) / 60000);
    if (min < 1) return "under a minute";
    if (min < 60) return `${min} min`;
    if (min < 48 * 60) return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
    return `${Math.round(min / 1440)} days`;
  };

  /* "120 → 131" and what it moved by */
  function moveCell(a, b, fmt, cls) {
    const td = ui.el("td", "n mv" + (cls ? " " + cls : ""));
    const f = fmt || String;
    if (a === null && b === null) { td.textContent = "—"; return td; }
    td.append(ui.el("span", "m", a === null ? "—" : f(a)), ui.el("span", "arrow", " → "), ui.el("b", null, b === null ? "—" : f(b)));
    if (a !== null && b !== null && a !== b) td.append(ui.el("small", b > a ? "up" : "down", signed(b - a, fmt ? (n) => f(n) : null)));
    return td;
  }

  const DIFF_KINDS = [
    ["all", "All changes", () => true],
    ["new", "New", (c) => c.kind === "new"],
    ["gone", "Removed", (c) => c.kind === "gone"],
    ["down", "Cheaper", (c) => c.delta < 0],
    ["up", "Dearer", (c) => c.delta > 0],
    ["qty", "Tickets", (c) => !!c.qty],
  ];
  const kindTest = () => (DIFF_KINDS.find((k) => k[0] === view.diffKind) || DIFF_KINDS[0])[2];

  /* G4 (docs/plans/stubhub.md phase 4): your own StubHub listing gone from
   * the list. Your My listings / My sales reads say which: Sold (a sale from
   * it, or StubHub says sold) or Ended (deactivated, expired); else Removed. */
  function ownGoneWord(r) {
    if (chMarket !== "stubhub" || !r || !r.mine || r.anon || !r.id) return "";
    const id = "sh:" + String(r.id).replace(/^sh:/i, "");
    const l = listingOf(id);
    const kind = l ? VG.listingStatus(l.status) : "";
    if (((state && state.sales) || []).some((s) => s.listingId === id) || kind === "sold") return "Sold";
    if (kind === "deactivated") return "Ended";
    return "";
  }

  function changeItem(c) {
    const r = c.b || c.a;
    const cur = r.currency;
    const li = ui.el("li", "chg chg-" + (c.kind === "changed" ? (c.delta < 0 ? "down" : c.delta > 0 ? "up" : "qty") : c.kind));
    const own = c.kind === "gone" ? ownGoneWord(r) : "";
    const pill = c.kind === "new" ? "New" : c.kind === "gone" ? own || "Removed" : c.delta < 0 ? "Cheaper" : c.delta > 0 ? "Dearer" : "Tickets";
    const pillEl = ui.el("span", "pill", pill);
    if (own) pillEl.title = "Your listing: your StubHub My listings and My sales reads say so";
    li.append(pillEl);
    if (c.kind === "changed" && c.delta) {
      li.append(ui.el("span", "p", `${money(c.a.price, cur)} → ${money(c.b.price, cur)}`), ui.el("span", c.delta < 0 ? "down" : "up", signed(c.delta, (n) => money(n, cur))));
    } else li.append(ui.el("span", "p", money(r.price, cur)));
    if (c.qty) li.append(ui.el("span", "q", `${qtyText(c.a)} → ${qtyText(c.b)} tickets`));
    else li.append(ui.el("span", "q", `${qtyText(r)} ${r.qtyMax === 1 ? "ticket" : "tickets"}`));
    const bits = [r.mine ? "yours" : "", r.row ? `Row ${r.row}` : "", ...(r.features || [])].filter(Boolean);
    li.append(ui.el("span", "m", bits.join(" · ")));
    if (c.how === "look") {
      const g = ui.el("span", "m guess", "matched by look");
      g.title = "Signed out, listings have no ID: this is the listing that looks the same (section, row, features) — a good guess, not a certainty";
      li.append(g);
    } else if (!r.anon && r.id) li.title = `listing ${r.id}`;
    return li;
  }

  function changesTable(d, sections, test) {
    const wrap = ui.el("div", "dr-table-wrap");
    const t = ui.el("table", "dr-table dr-diff");
    const heads = [
      ["Section", ""],
      ["Listings", "Listings for sale in the older scan → the newer one"],
      ["Tickets", "Tickets for sale (\"1–8 together\" counts as 8)"],
      ["Cheapest", "The cheapest display price"],
      ["New", "Listings that were not there before"],
      ["Removed", chMarket === "stubhub" ? "Listings that are gone: removed (sold anywhere, or taken off)" : "Listings that are gone: sold, or taken off"],
      ["Price", "Listings still there whose price went down ↓ or up ↑"],
      ["Tickets moved", "Listings still there whose ticket count changed"],
    ];
    const hr = ui.el("tr");
    for (const [h, why] of heads) {
      const th = ui.el("th", null, h);
      if (why) th.title = why;
      hr.append(th);
    }
    const thead = ui.el("thead");
    thead.append(hr);
    const tbody = ui.el("tbody");
    const cur = (d.to.rows.find((r) => r.currency) || d.from.rows.find((r) => r.currency) || {}).currency || "USD";
    const count = (n, cls) => ui.el("td", "n" + (n ? " " + cls : ""), n ? String(n) : "—");
    const shown = shownNames(sections.map((s) => s.label || s.key));
    for (const s of sections) {
      const list = d.changes.filter((c) => c.k === s.key && test(c));
      const open = diffOpen.has(s.key);
      const tr = ui.el("tr", "sec" + (open ? " open" : "") + (s.status ? " st-" + s.status : ""));
      tr.tabIndex = 0;
      const first = ui.el("td");
      first.append(secName(s.label || s.key, shown));
      if (s.status === "new") first.append(ui.el("small", "badge new", `new on ${M.marketLabel(chMarket)}`));
      else if (s.status === "gone") first.append(ui.el("small", "badge gone", "nothing left"));
      tr.append(
        first,
        moveCell(s.a.listings, s.b.listings),
        moveCell(s.a.tickets, s.b.tickets),
        moveCell(s.a.cheapest, s.b.cheapest, (n) => money(n, cur), "price"),
        count(s.added, "c-new"),
        count(s.removed, "c-gone"),
      );
      const pc = ui.el("td", "n");
      if (s.down) pc.append(ui.el("span", "down", `↓${s.down}`));
      if (s.up) pc.append(ui.el("span", "up", `${s.down ? " " : ""}↑${s.up}`));
      if (!s.down && !s.up) pc.textContent = "—";
      tr.append(pc, count(s.qty, "c-qty"));
      const toggle = () => {
        if (diffOpen.has(s.key)) diffOpen.delete(s.key);
        else diffOpen.add(s.key);
        lastBodySig = null;
        render();
      };
      tr.addEventListener("click", toggle);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
      tbody.append(tr);
      if (!open) continue;
      const dtr = ui.el("tr", "dr-detail");
      const td = ui.el("td");
      td.colSpan = heads.length;
      if (list.length) {
        const ul = ui.el("ul", "dr-list dr-changes");
        const order = { new: 0, gone: 1, changed: 2 };
        for (const c of list.slice().sort((x, y) => order[x.kind] - order[y.kind] || (x.b || x.a).price - (y.b || y.a).price)) ul.append(changeItem(c));
        td.append(ul);
      } else td.append(ui.el("p", "note", "No change of this kind here."));
      dtr.append(td);
      tbody.append(dtr);
    }
    t.append(thead, tbody);
    wrap.append(t);
    return wrap;
  }

  /* Changes: every scan of the event listed with a box to pick it; two
   * picked are compared listing by listing (diffBody), three or more side by
   * side as a timeline (timelineBody). */
  function changesView(tracked) {
    /* F7: per platform, with a switch (when the other has stored scans) */
    const sw = other.list.length ? platSwitch([[false, PL_NAME], [true, OTHER_NAME]], view.chOther, (v) => { view.chOther = v; }) : null;
    if (sw && view.chOther) {
      const box = ui.el("div", "dr-diff-view");
      box.append(sw, otherChanges(tracked));
      return box;
    }
    const box = changesOwn(tracked);
    if (sw) box.prepend(sw);
    return box;
  }

  /* the other platform's newest two stored scans, older → newer */
  function otherChanges(tracked) {
    const box = ui.el("div");
    const [b, a] = other.list;
    box.append(ui.el("p", "m", `${U.plural(other.list.length, "stored scan")} of ${OTHER_NAME} event ${other.id}, the last 7 days · the newest two compared (the app compares any of them).`));
    if (!a) {
      box.append(ui.el("p", "note", `One ${OTHER_NAME} scan stored. Once another is stored, this shows what changed.`));
      return box;
    }
    const A = other.full[String(a.dbId)], B = other.full[String(b.dbId)];
    if (!A || !B) {
      box.append(ui.el("p", "note" + (other.problem ? " err" : ""), other.problem ? `Its listings could not be loaded: ${other.problem}.` : "Loading its listings…"));
      return box;
    }
    chMarket = OTHER;
    try {
      diffBody(box, A, B, tracked);
    } finally {
      chMarket = MARKET;
    }
    return box;
  }

  /* a row of chips that switches between views: [[value, label]] */
  function platSwitch(opts, current, set) {
    const box = ui.el("div", "dr-qty dr-plat");
    box.append(ui.el("span", "m", "Platform"));
    for (const [v, label] of opts) {
      const b = ui.button(label, v === current ? "on" : "", () => { set(v); saveView(); lastBodySig = null; render(); });
      b.setAttribute("aria-pressed", String(v === current));
      box.append(b);
    }
    return box;
  }

  function changesOwn(tracked) {
    const box = ui.el("div", "dr-diff-view");
    if (!saved.length) {
      box.append(ui.el("p", "dr-empty", "No scans stored for this event in the last 7 days. Every complete scan pressed by hand is stored for the team, and the automatic scans store theirs (Auto scans in the bar)."));
      return box;
    }
    const { now, ids, list } = pickedScans();
    box.append(pickList(now, ids));

    if (list.length < 2) {
      box.append(ui.el("p", "note", saved.length === 1 && !now
        ? "One scan stored. Scan again later (a scan not stored is compared too) to see what changed."
        : "Pick two or more scans above to compare them."));
      box.append(olderLine());
      return box;
    }
    /* the listings of saved scans this PC does not keep come from Supabase */
    const missing = list.filter((x) => !Array.isArray(x.rows));
    if (missing.length) {
      ensureRows(missing);
      const p = ui.el("p", "note" + (rowsProblem ? " err" : ""),
        rowsProblem ? `The picked scans' listings could not be loaded: ${rowsProblem}.`
          : !signedIn() ? `${U.plural(missing.length, "picked scan")} keep${missing.length === 1 ? "s" : ""} ${missing.length === 1 ? "its" : "their"} listings in the app only: sign in to Seat Tracker to compare ${missing.length === 1 ? "it" : "them"}.`
            : `Loading the listings of ${U.plural(missing.length, "picked scan")}…`);
      if (rowsProblem) p.append(" ", ui.button("Try again", "ghost mini", () => { rowsAsked.clear(); rowsProblem = ""; lastBodySig = null; render(); }));
      box.append(p);
      box.append(olderLine());
      return box;
    }
    if (list.length === 2) diffBody(box, list[0], list[1], tracked);
    else timelineBody(box, list, tracked);
    box.append(olderLine());
    return box;
  }

  /* every scan of the event, newest first (the newest 12, or all), each with a box to pick it */
  const PICK_SHOWN = 12;
  function pickList(now, ids) {
    const box = ui.el("div", "dr-saved dr-pick-list");
    const head = ui.el("div", "dr-pick-head");
    const listed = saved.filter((x) => x.at >= Date.now() - LISTED_MS);
    head.append(ui.el("span", "m", `${U.plural(listed.length, "stored scan")} of the team, the last 7 days · ${ids.length} picked — pick two or more to compare`));
    if (diffPick) head.append(ui.button("Newest two", "ghost mini", () => { diffPick = null; lastBodySig = null; render(); }, "Compare the newest scan with the one before it"));
    box.append(head);
    const all = (now ? [now] : []).concat(listed.slice().reverse());
    const newest = saved[saved.length - 1];
    for (const x of diffAll ? all : all.slice(0, PICK_SHOWN)) {
      const id = x === now ? "now" : x.id;
      const chip = ui.el("div", "dr-saved-chip dr-pick" + (ids.includes(id) ? " on" : ""));
      const label = ui.el("label");
      const box2 = document.createElement("input");
      box2.type = "checkbox";
      box2.checked = ids.includes(id);
      box2.addEventListener("change", () => togglePick(id));
      label.append(box2, ui.el("span", null, `${x === now ? "This scan, not stored · " : ""}${scanText(x)}`));
      chip.append(label);
      /* what it covered, when not everything (T7) */
      if (M.isScoped(x)) {
        const sc = ui.el("span", "dr-scope-chip", SK.listScan.SCOPE_LABELS[x.scope.kind] || x.scope.kind);
        sc.title = SK.listScan.scopeText(x.scope);
        chip.append(sc);
      }
      /* any stored scan can go, for the whole team (D36) */
      if (x !== now && x.dbId && signedIn()) {
        const del = ui.button("×", "ghost mini", () => deleteSaved(x.id), x === newest ? "Delete this stored scan, for the whole team"
          : "Delete this stored scan, for the whole team: the next scan's changes are worked out again");
        del.setAttribute("aria-label", `Delete the scan of ${when(x.at)}`);
        chip.append(del);
      }
      box.append(chip);
    }
    if (all.length > PICK_SHOWN)
      box.append(ui.button(diffAll ? "Show the newest only" : `Show all ${all.length}`, "ghost mini", () => { diffAll = !diffAll; lastBodySig = null; render(); }));
    return box;
  }

  /* scans of different scopes are compared on the sections all of them
   * covered (core/market.js overlapOf): which, or none */
  function overlapLine(keys, scans) {
    if (!keys.length) return ui.el("p", "note err", "No shared sectors: these scans covered different sectors, so nothing is compared.");
    const label = (k) => {
      for (const s of scans) {
        const r = (s.rows || []).find((x) => String(x.k) === k);
        if (r && r.label) return r.label;
      }
      return (pageLayout && SK.layouts.nameOf(pageLayout, k)) || (k.startsWith("name:") ? k.slice(5) : k);
    };
    const names = SK.layouts.displayAll(keys.slice(0, 8).map(label)).map((d) => d.text);
    return ui.el("p", "note", `Their scopes differ: compared only on the ${U.plural(keys.length, "section")} all of them covered (${names.join(", ")}${keys.length > 8 ? ", …" : ""}).`);
  }

  function olderLine() {
    return ui.el("p", "m dr-older", "Older days are kept as daily records (in the app).");
  }


  /* Two scans, listing by listing: what is new, removed, cheaper, dearer,
   * and whose tickets changed. */
  function diffBody(box, from, to, tracked) {
    box.append(ui.el("p", "m dr-diff-span", `From ${scanText(from)} to ${scanText(to)} · ${spanOf(from.at, to.at)} apart`));
    const d = M.diffScans(from, to);
    if (d.overlap) box.append(overlapLine(d.overlap, [from, to]));
    if (d.warnings.includes("signed")) {
      box.append(ui.el("p", "note err", `One scan was made signed in and the other signed out. viagogo shows every viewer its own prices, so prices can't be compared, and signed out no listing has an ID: everything may look new and removed.`));
    }
    const partly = [d.warnings.includes("fromPartial") ? "the older" : "", d.warnings.includes("toPartial") ? "the newer" : ""].filter(Boolean);
    if (partly.length) box.append(ui.el("p", "note", `${partly.join(" and ")} scan stopped before the end of the list: some "new" or "removed" listings may only be ones it did not reach.`.replace(/^./, (c) => c.toUpperCase())));

    /* the event in numbers */
    const T = d.totals;
    const cur = (to.rows.find((r) => r.currency) || {}).currency || "USD";
    const tiles = ui.el("div", "dr-tiles dr-diff-tiles");
    const tile = (value, label, cls, title) => {
      const x = ui.el("div", "dr-tile" + (cls ? " " + cls : ""));
      x.append(ui.el("b", null, value), ui.el("span", null, label));
      if (title) x.title = title;
      tiles.append(x);
    };
    tile(`${T.from.listings} → ${T.to.listings}`, `listings (${signed(T.to.listings - T.from.listings)})`);
    tile(`${T.from.tickets} → ${T.to.tickets}`, `tickets (${signed(T.to.tickets - T.from.tickets)})`);
    tile(String(T.added), `new · ${U.plural(T.addedTickets, "ticket")}`, T.added ? "c-new" : "");
    tile(String(T.removed), `removed · ${U.plural(T.removedTickets, "ticket")}`, T.removed ? "c-gone" : "", chMarket === "stubhub" ? "Gone from the list: removed (StubHub never says sold)" : "Gone from the list: sold, or taken off by the seller");
    tile(`↓${T.down} ↑${T.up}`, "prices moved", T.down || T.up ? "c-price" : "");
    tile(T.qtyLess || T.qtyMore ? `−${T.qtyLess} +${T.qtyMore}` : "0", `tickets on ${U.plural(T.qty, "listing")} still there`, T.qty ? "c-qty" : "",
      "Listings still for sale whose ticket count went down (sold some, or edited) or up");
    if (T.from.cheapest !== null || T.to.cheapest !== null) {
      tile(`${T.from.cheapest === null ? "—" : money(T.from.cheapest, cur)} → ${T.to.cheapest === null ? "—" : money(T.to.cheapest, cur)}`, "cheapest");
    }
    box.append(tiles);
    if (T.guessed) box.append(ui.el("p", "note", `${U.plural(T.guessed, "listing")} paired by how they look (no listing ID signed out).`));

    /* what to show */
    const kinds = ui.el("div", "dr-qty dr-diff-kinds");
    kinds.append(ui.el("span", "m", "Show"));
    for (const [k, label, test] of DIFF_KINDS) {
      const n = d.changes.filter(test).length;
      const b = ui.button(`${label}${k === "all" ? "" : ` · ${n}`}`, (view.diffKind || "all") === k ? "on" : "", () => {
        view.diffKind = k;
        saveView();
        render();
      });
      if (!n && k !== "all") b.classList.add("none");
      kinds.append(b);
    }
    kinds.append(ui.checkbox("Only sections that changed", view.diffOnly !== false, (v) => {
      view.diffOnly = v;
      saveView();
      render();
    }));
    box.append(kinds);

    const test = kindTest();
    const standsOn = standsHere(d.sections, tracked);
    if (standsOn) box.append(standChips(d.sections, tracked));
    let sections = d.sections;
    if (standsOn) sections = sections.filter((s) => inStand(s.label));
    if (view.diffOnly !== false || (view.diffKind || "all") !== "all") sections = sections.filter((s) => d.changes.some((c) => c.k === s.key && test(c)) || ((view.diffKind || "all") === "all" && s.status));
    if (sections.length) box.append(changesTable(d, sections, test));
    else box.append(ui.el("p", "dr-empty", d.changes.length ? "No section has a change of this kind." : "Nothing changed between these two scans."));
  }

  /* ---------------- three or more scans: the timeline ----------------- *
   * One row per section, one column per picked scan (oldest on the left):
   * the cheapest and how many listings, coloured where the cheapest moved
   * since the column before. Opened, a section lists each of its listings
   * with its price in every scan ("—" where it was not listed). */
  function timelineBody(box, list, tracked) {
    const T = M.compareScans(list);
    const n = T.scans.length;
    if (T.warnings.includes("signed"))
      box.append(ui.el("p", "note err", "Some of these scans were made signed in and some signed out. viagogo shows every viewer its own prices, so prices can't be compared across them, and signed out no listing has an ID."));
    if (T.warnings.includes("partial"))
      box.append(ui.el("p", "note", "A scan stopped before the end of the list: a listing missing from it may only be one it did not reach."));
    box.append(ui.el("p", "m dr-diff-span", `${U.plural(n, "scan")} over ${spanOf(T.scans[0].at, T.scans[n - 1].at)}, oldest on the left`));
    if (T.overlap) box.append(overlapLine(T.overlap, list));
    const kinds = ui.el("div", "dr-qty dr-diff-kinds");
    kinds.append(ui.checkbox("Only sections that changed", view.diffOnly !== false, (v) => {
      view.diffOnly = v;
      saveView();
      render();
    }));
    box.append(kinds);
    const standsOn = standsHere(T.sections, tracked);
    if (standsOn) box.append(standChips(T.sections, tracked));
    let sections = T.sections;
    if (standsOn) sections = sections.filter((s) => inStand(s.label));
    if (view.diffOnly !== false) sections = sections.filter((s) => s.changed);
    box.append(timelineTable(T, sections));
    if (!sections.length) box.append(ui.el("p", "dr-empty", T.sections.some((s) => s.changed) ? "No section here changed." : "Nothing changed across these scans."));
  }

  /* a section in one scan: its cheapest, and how many listings */
  function timelineCell(c, before, cur) {
    const td = ui.el("td", "n tl");
    if (!c.listings) {
      td.textContent = "—";
      return td;
    }
    td.append(ui.el("b", null, money(c.cheapest, cur)), ui.el("small", "m", ` · ${c.listings}`));
    if (before && before.cheapest !== null && c.cheapest !== before.cheapest) td.classList.add(c.cheapest < before.cheapest ? "down" : "up");
    td.title = `${U.plural(c.listings, "listing")} · ${U.plural(c.tickets, "ticket")} · cheapest ${money(c.cheapest, cur)}`;
    return td;
  }

  function timelineTable(T, sections) {
    const wrap = ui.el("div", "dr-table-wrap");
    const t = ui.el("table", "dr-table dr-diff dr-timeline");
    const cur = ((T.scans[T.scans.length - 1].rows || []).find((r) => r.currency) || {}).currency || "USD";
    const short = (ts) => new Date(ts).toLocaleString(undefined, Object.assign({ day: "numeric", month: "short" }, SK.util.CLOCK));
    const hr = ui.el("tr");
    hr.append(ui.el("th", null, "Section"));
    for (const s of T.scans) {
      const th = ui.el("th", "n", short(s.at));
      if (!s.signedIn || !s.complete) th.append(ui.el("small", "m", [s.signedIn ? "" : " signed out", s.complete ? "" : " partly"].join("")));
      th.title = scanText(s);
      hr.append(th);
    }
    const thead = ui.el("thead");
    thead.append(hr);
    const tbody = ui.el("tbody");
    const whole = ui.el("tr", "tl-total");
    whole.append(ui.el("td", null, "Whole event"));
    T.cols.forEach((c, i) => whole.append(timelineCell(c, i ? T.cols[i - 1] : null, cur)));
    const steps = ui.el("tr", "tl-steps");
    steps.append(ui.el("td", "m", "Since the scan before"));
    T.scans.forEach((s, i) => {
      const st = i ? T.steps[i - 1] : null;
      const td = ui.el("td", "n m", st ? `+${st.added} −${st.removed} ↓${st.down} ↑${st.up}` : "—");
      if (st) td.title = `${st.added} new, ${st.removed} removed${ON_SH ? "" : " (sold or taken off)"}, ${st.down} cheaper, ${st.up} dearer`;
      steps.append(td);
    });
    tbody.append(whole, steps);
    const shown = shownNames(sections.map((s) => s.label || s.key));
    for (const s of sections) {
      const key = "t:" + s.key;
      const open = diffOpen.has(key);
      const tr = ui.el("tr", "sec" + (open ? " open" : "") + (s.status ? " st-" + s.status : ""));
      tr.tabIndex = 0;
      const first = ui.el("td");
      first.append(secName(s.label || s.key, shown));
      if (s.status === "new") first.append(ui.el("small", "badge new", `new on ${M.marketLabel(chMarket)}`));
      else if (s.status === "gone") first.append(ui.el("small", "badge gone", "nothing left"));
      tr.append(first);
      s.cols.forEach((c, i) => tr.append(timelineCell(c, i ? s.cols[i - 1] : null, cur)));
      const toggle = () => {
        if (diffOpen.has(key)) diffOpen.delete(key);
        else diffOpen.add(key);
        lastBodySig = null;
        render();
      };
      tr.addEventListener("click", toggle);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
      tbody.append(tr);
      if (!open) continue;
      /* each listing of the section, in every scan */
      const dtr = ui.el("tr", "dr-detail");
      const td = ui.el("td");
      td.colSpan = T.scans.length + 1;
      const sub = ui.el("table", "dr-tl-tracks");
      for (const k of T.tracks.filter((x) => x.key === s.key)) {
        const seen = k.cells.filter(Boolean);
        const r = seen[seen.length - 1];
        const row = ui.el("tr", (k.changed ? "" : "same") + (r.mine ? " mine" : ""));
        const what = [r.mine ? "yours" : "", r.row ? `Row ${r.row}` : "", `${qtyText(r)} ${r.qtyMax === 1 ? "ticket" : "tickets"}`, ...(r.features || [])].filter(Boolean).join(" · ");
        const d = ui.el("td", "m", what + (k.how === "look" ? " · matched by look" : ""));
        if (!r.anon && r.id) d.title = `listing ${r.id}`;
        row.append(d);
        k.cells.forEach((c, i) => {
          const cell = ui.el("td", "n");
          const before = k.cells.slice(0, i).reverse().find(Boolean);
          if (!c) cell.textContent = before ? "gone" : "—";
          else {
            cell.textContent = money(c.price, cur);
            if (before && before.price !== c.price) cell.classList.add(c.price < before.price ? "down" : "up");
            if (before && qtyText(before) !== qtyText(c)) cell.append(ui.el("small", "m", ` · ${qtyText(c)}`));
          }
          row.append(cell);
        });
        sub.append(row);
      }
      td.append(sub);
      dtr.append(td);
      tbody.append(dtr);
    }
    t.append(thead, tbody);
    wrap.append(t);
    return wrap;
  }

  /* ---------------- the Last sales tab -------------------------------- *
   * What viagogo's "just sold" toast showed on this event's sell pages,
   * saved by whoever on the team had one open (content/sites/viagogo-lastsale.js). */

  function lastSalesHere(tracked) {
    if (!SK.lastSales || !state) return [];
    return SK.lastSales.forEvent(state.lastSales || [], {
      vgEventId: eventId, eventKey: tracked ? tracked.key : null, title: info.name, when: info.start,
    });
  }

  function lastSalesView(tracked) {
    const box = ui.el("div", "dr-last-view");
    let list = lastSalesHere(tracked);
    /* whether the scan asks viagogo about this event, and the switches */
    if (SK.lastSaleWatchUI) box.append(SK.lastSaleWatchUI(state, { vgEventId: eventId, title: info.name, when: info.start }, { onChange: () => refresh() }));
    if (!list.length) {
      box.append(ui.el("p", "dr-empty", 'No sale saved for this event yet. The last-sales scan asks viagogo about every event the team lists on, and any you add above; any sell page you open saves its "just sold" toast too.'));
      return box;
    }
    /* the per-sector filter: several sectors can be on, none on is every sale */
    const secs = SK.lastSales.sectorsIn(list);
    const picked = salePicked().filter((k) => secs.some((s) => s.key === k));
    if (secs.length > 1) box.append(saleSectorChips(secs, picked));
    const all = list;
    list = SK.lastSales.inSectors(all, picked);
    const tickets = list.reduce((n, s) => n + (Number(s.tickets) || 0), 0);
    box.append(ui.el("p", "dr-found", `${U.plural(list.length, "sale")} · ${U.plural(tickets, "ticket")}${picked.length ? ` in ${U.plural(picked.length, "sector")} (of ${all.length})` : ""} · by day, newest first. The time is when the sale was first read; the price is viagogo's for the sale, then per ticket.`));
    const wrap = ui.el("div", "dr-table-wrap");
    const table = ui.el("table", "dr-table");
    const head = ui.el("tr");
    for (const h of ["Time", "Section", "Tickets", "Price"]) head.append(ui.el("th", null, h));
    const thead = ui.el("thead");
    thead.append(head);
    table.append(thead);
    const tb = ui.el("tbody");
    /* one heading per day: its tickets and sales, then that day's sales */
    for (const g of SK.lastSales.byDay(list)) {
      const day = ui.el("tr", "dr-day");
      const cell = ui.el("td", null, SK.lastSales.dayLine(g));
      cell.colSpan = 4;
      day.append(cell);
      tb.append(day);
      for (const s of g.sales) tb.append(lastSaleRow(s));
    }
    table.append(tb);
    wrap.append(table);
    box.append(wrap);
    return box;
  }

  /* the sectors picked in the Last sales tab: this event's only (sector
   * names differ per event), so not kept with the drawer's view */
  let saleSectors = { ev: null, keys: [] };
  const salePicked = () => (saleSectors.ev === eventId ? saleSectors.keys : []);

  /* "Sector: All | 101 · 4 | E · 5 …": click to put one on or off, several can be on */
  function saleSectorChips(secs, picked) {
    const box = ui.el("div", "dr-qty dr-sale-secs");
    box.append(ui.el("span", "m", "Sector"));
    const on = new Set(picked);
    const set = (next) => {
      saleSectors = { ev: eventId, keys: [...next] };
      lastBodySig = null;
      render();
    };
    box.append(ui.button("All", on.size ? "" : "on", () => set([]), "Every sector's sales"));
    for (const s of secs) {
      const b = ui.button(`${ui.secText(s.section)} · ${s.tickets}`, on.has(s.key) ? "on" : "", () => {
        const next = new Set(on);
        if (next.has(s.key)) next.delete(s.key);
        else next.add(s.key);
        set(next);
      });
      b.title = `${s.section}: ${U.plural(s.tickets, "ticket")} in ${U.plural(s.sales, "sale")}\nClick again to take it off; several can be on`;
      b.setAttribute("aria-pressed", String(on.has(s.key)));
      box.append(b);
    }
    return box;
  }

  /* one sale's row in the Last sales table: its section by its short name,
   * no sector after it; its event by name and day (owner 2026-12-11) */
  function lastSaleRow(s) {
    const tr = ui.el("tr");
    const when = ui.el("td");
    when.append(ui.el("b", null, U.fmtClock(s.firstSeen)), ui.el("small", null, U.ago(s.firstSeen)));
    const sec = ui.el("td", "n");
    sec.append(ui.secEl("b", null, s.section));
    if (s.row) sec.append(ui.el("small", null, `row ${s.row}`));
    tr.append(when, sec,
      ui.el("td", "n", String(s.tickets || "?")),
      ui.el("td", "n", SK.lastSales.priceText(s, P.formatMoney)));
    tr.title = [`Saved ${U.fmtTime(s.firstSeen)}`, s.seenBy ? `read by ${s.seenBy}` : "", s.eventTitle ? SK.lastSales.eventLine(s) : "not matched to a tracked event"].filter(Boolean).join(" · ");
    return tr;
  }

  function tabs() {
    const box = ui.el("div", "dr-tabs");
    const L = faceLink();
    const tracked = state && state.auth && state.auth.signedIn ? trackedEvent() : null;
    const sold = ON_SH ? 0 : lastSalesHere(tracked).length;
    const chk = namesCheck(tracked);
    const toMap = chk ? chk.counts[MARKET] : 0;
    /* StubHub has no Last sales tab (I4: viagogo only) */
    const list = [["listings", "Listings"], ["changes", saved.length ? `Changes · ${saved.length}` : "Changes"], ["face", L ? "Face value ✓" : "Face value"], ["sales", sold ? `Last sales · ${sold}` : "Last sales"], ["sections", toMap ? `Sections · ${toMap} to map` : "Sections"]]
      .filter(([id]) => !(ON_SH && id === "sales"));
    for (const [id, label] of list) {
      const b = ui.button(label, "tab" + (view.tab === id ? " on" : ""), () => {
        if (view.tab === id) return;
        view.tab = id;
        saveView();
        render();
      });
      b.setAttribute("aria-pressed", String(view.tab === id));
      box.append(b);
    }
    return box;
  }


  /* ---------------- the Sections tab (docs/plans/stubhub.md D7, D8) ---- *
   * The team's section names for this event's venue (core/names.js): one
   * row per map sector with the names it has, then the names not mapped
   * (each with its picker, and Accept for a suggestion), the tribunes, the
   * ones marked Not a section and the sectors no platform sells. Anyone maps
   * a name; the database reads again every saved listing, sale and last sale
   * with it (bg/names.js). With no sectors anywhere, the names can become the
   * venue's sections (asked first). */
  let nameEdit = null; // the picker open on one name: { market, key, label, codes: Set, only, how }
  let namesBusy = false;
  let venueAsk = false; // "Use these as the venue's sections": asked, waiting for Yes

  /* listings per name: the scan on screen, else the newest stored one;
   * withLayout (the Sections tab): every name of the page's layout too,
   * with no listings (docs/plans/listing-scans.md 5.4) */
  function namesSummary(withLayout) {
    let out = null;
    const live = store && store.sections && Object.keys(store.sections).length;
    if (live) {
      const sections = {};
      for (const [k, s] of Object.entries(store.sections))
        sections[k] = { label: s.label, listings: s.rows.filter((r) => !r.sold).length };
      out = { sections };
    } else {
      const last = saved.length ? saved[saved.length - 1] : null;
      out = last && last.summary ? last.summary : null;
    }
    if (!withLayout || !pageLayout) return out;
    const sections = Object.assign({}, (out && out.sections) || {});
    const have = new Set(Object.values(sections).map((s) => SK.names.keyOf((s && s.label) || "")));
    for (const [id, name] of pageLayout.sections) {
      const k = SK.names.keyOf(name);
      if (!k || have.has(k) || sections[id]) continue;
      have.add(k);
      sections[id] = { label: name, listings: 0 };
    }
    return Object.assign({}, out || {}, { sections });
  }

  const namesCheck = (tracked, withLayout) =>
    tracked && SK.names && Array.isArray(tracked.names) ? SK.names.checkOf(tracked, { [MARKET]: namesSummary(withLayout) }) : null;

  /* the event's scan scope on this page: its sectors no section here is for,
   * and its listings' names that map to no sector (they make its scans read
   * every listing, T8) -> a warning, or null */
  function scopeMissing(tracked) {
    if (!pageLayout || !SK.listScan) return null;
    const r = SK.listScan.resolve(Object.assign(scopeCtx(tracked), { setting: ownSetting(tracked) }));
    if (!r.codes || (!r.missing.length && !r.labels.length)) return null;
    const parts = [];
    if (r.missing.length) parts.push(`${U.plural(r.missing.length, "sector")} of this event's scan scope ${r.missing.length === 1 ? "has" : "have"} no ${PL_NAME} section: ${SK.names.codesText(r.missing)}`);
    if (r.labels.length) parts.push(`the team lists in ${SK.layouts.displayAll(r.labels.slice(0, 6)).map((d) => d.text).join(", ")}${r.labels.length > 6 ? ", …" : ""}, which ${r.labels.length === 1 ? "maps" : "map"} to no sector`);
    return ui.el("div", "dr-link warn", `${cap1(parts.join("; "))}. Map them below: until then its scans read every listing.`);
  }

  function openPicker(x, codes) {
    nameEdit = { market: x.market, key: x.key, label: x.label, codes: new Set(codes || (x.row ? x.row.codes : [])), only: !!(x.row && x.row.eventKey) };
    lastBodySig = null;
    render();
  }

  async function sendName(tracked, x, codes, how, only) {
    if (namesBusy) return;
    namesBusy = true;
    try {
      const r = await ui.send("mapName", { eventKey: tracked.key, market: x.market || MARKET, label: x.label, codes, how, only: !!only });
      const n = r && r.rematched ? (r.rematched.listings || 0) + (r.rematched.sales || 0) + (r.rematched.lastSales || 0) : 0;
      const what = how === "off" ? "Not a section" : !codes.length ? "not mapped" : SK.names.codesText(codes);
      nameEdit = null;
      note(`${x.label} → ${what}${n ? ` · ${U.plural(n, "saved item")} read again` : ""}.`);
      await refresh();
    } catch (e) {
      note(e.message, true);
    }
    namesBusy = false;
    lastBodySig = null;
    render();
  }

  async function dropName(x) {
    if (namesBusy || !x.row) return;
    namesBusy = true;
    try {
      await ui.send("dropName", { id: x.row.id });
      note(`${x.label} deleted from the list. A later scan that sees it brings it back, not mapped.`);
      await refresh();
    } catch (e) {
      note(e.message, true);
    }
    namesBusy = false;
    lastBodySig = null;
    render();
  }

  /* the picker: one sector, several (a tribune), or Not a section */
  function pickerBox(tracked) {
    const e = nameEdit;
    const box = ui.el("div", "dr-pick");
    box.append(ui.el("div", "dr-pick-head", `${e.label}: pick the sector it is — several for a tribune`));
    const filter = ui.el("input", "dr-pick-filter");
    filter.type = "search";
    filter.placeholder = "Filter sectors";
    const list = ui.el("div", "dr-pick-list");
    const count = ui.el("span", "m");
    const said = () => { count.textContent = e.codes.size ? `${U.plural(e.codes.size, "sector")}: ${SK.names.codesText([...e.codes])}` : "none picked"; };
    for (const s of tracked.sectors) {
      const l = ui.el("label");
      const c = ui.el("input");
      c.type = "checkbox";
      c.checked = e.codes.has(s.code);
      c.addEventListener("change", () => { if (c.checked) e.codes.add(s.code); else e.codes.delete(s.code); said(); });
      l.append(c, ui.el("span", null, s.code), s.name && s.name !== s.code ? ui.el("span", "m", s.name) : "");
      l.dataset.k = U.normKey(`${s.code} ${s.name || ""}`);
      list.append(l);
    }
    filter.addEventListener("input", () => {
      const q = U.normKey(filter.value);
      for (const l of list.children) l.hidden = !!q && !l.dataset.k.includes(q);
    });
    said();
    const foot = ui.el("div", "dr-pick-foot");
    if (tracked.venueId) {
      const only = ui.el("label", "dr-pick-only");
      const c = ui.el("input");
      c.type = "checkbox";
      c.checked = e.only;
      c.addEventListener("change", () => { e.only = c.checked; });
      only.append(c, ui.el("span", null, "Only for this event"));
      only.title = "Unticked, it is the venue's name: every event there reads it";
      foot.append(only);
    }
    foot.append(count,
      ui.button("Save", "primary", () => {
        if (!e.codes.size) return note("Pick at least one sector, or press Not a section.", true);
        sendName(tracked, e, [...e.codes], "picked", e.only);
      }),
      ui.button("Not a section", "", () => sendName(tracked, e, [], "off", e.only), "Parking, a package…: it stops counting as not mapped"),
      ui.button("Cancel", "ghost", () => { nameEdit = null; lastBodySig = null; render(); }));
    box.append(filter, list, foot);
    return box;
  }

  /* one name: its words, its listings, its buttons, and the picker when open */
  function nameLine(tracked, x, extra) {
    const li = ui.el("li", "dr-name");
    const head = ui.el("div", "dr-name-head");
    const where = x.row && x.row.eventKey && tracked.venueId ? " · this event only" : "";
    head.append(secName(x.label), ui.el("span", "m", `${SK.names.marketLabel(x.market)} · ${U.plural(x.listings || 0, "listing")}${where}`));
    if (extra) head.append(extra);
    const btns = ui.el("span", "dr-name-btns");
    if (x.suggestion)
      btns.append(ui.button(`Accept: ${x.suggestion.text}`, "mini", () => sendName(tracked, x, x.suggestion.codes, "picked", false),
        x.suggestion.codes.length > 1 ? "Map it as a tribune over these sectors" : "Map it to this sector"));
    btns.append(ui.button(x.row && (x.row.codes.length || x.row.how === "off") ? "Change…" : "Map…", "mini", () => openPicker(x, x.suggestion && !(x.row && x.row.codes.length) ? x.suggestion.codes : null)));
    if (x.row) btns.append(ui.button("Delete", "ghost mini", () => dropName(x), "Take it off the list (a later scan may bring it back, not mapped)"));
    head.append(btns);
    li.append(head);
    if (nameEdit && nameEdit.market === x.market && nameEdit.key === x.key) li.append(pickerBox(tracked));
    return li;
  }

  function sectionsView(tracked) {
    const box = ui.el("div", "dr-names");
    if (!tracked) {
      box.append(ui.el("p", "dr-empty", "This page is on no event yet: add it to an event (the bar above) to see and map its section names."));
      return box;
    }
    const c = namesCheck(tracked, true);
    if (!c) {
      box.append(ui.el("p", "dr-empty", "The section names list is not there yet: run supabase/schema.sql in Supabase, then reload the extension."));
      return box;
    }
    const venue = tracked.venue;
    const named = c.sectors.reduce((n, s) => n + s.names[MARKET].length, 0) + c.zones.length + c.off.length + c.unmapped.length;
    box.append(ui.el("p", "dr-names-intro", `${venue ? `${venue.name}'s section names, the team's: every event there reads them.` : "This event's own section names (it has no venue)."} ${U.plural(named, "name")} · ${c.unmapped.length ? `${c.unmapped.length} not mapped` : "all mapped"}. Mapping a name reads every saved listing, sale and last sale with it again.`));
    const missing = scopeMissing(tracked);
    if (missing) box.append(missing);

    /* D9: nothing to map onto */
    if (c.noSectors) {
      const no = ui.el("div", "dr-link warn");
      const list = SK.names.sectionsFromNames(c);
      if (tracked.hasSite) {
        no.append(ui.el("span", null, `${tracked.siteLabel || "The ticket site"} has not given this event's sectors yet: open its seat map once.`));
      } else if (!venue) {
        no.append(ui.el("span", null, "This event has no venue, so no sections: give it one (Edit event)."));
      } else if (venueAsk) {
        const yes = ui.button("Yes, use them", "primary", async () => {
          yes.disabled = true;
          try {
            const r = await ui.send("useAsVenueSections", { eventKey: tracked.key, sections: list });
            venueAsk = false;
            note(`${venue.name} now has ${U.plural(r.sections, "section")}${r.filled ? `; ${U.plural(r.filled, "name")} mapped` : ""}.`);
            await refresh();
          } catch (e) {
            note(e.message, true);
          }
          lastBodySig = null;
          render();
        });
        no.append(ui.el("span", null, `${venue.name} gets ${U.plural(list.length, "section")}: ${list.slice(0, 12).map((s) => s.code).join(", ")}${list.length > 12 ? ", …" : ""}. Every event at it uses them.`),
          yes, ui.button("Back", "ghost", () => { venueAsk = false; lastBodySig = null; render(); }));
      } else {
        no.append(ui.el("span", null, `${venue.name} has no sections, and no drawing to map onto.`));
        if (list.length) no.append(ui.button("Use these as the venue's sections", "", () => { venueAsk = true; lastBodySig = null; render(); },
          "Each name here (not marked Not a section) becomes one of the venue's sections — asked first"));
        else no.append(ui.el("span", "m", "Scan the page first."));
      }
      box.append(no);
    }

    if (c.unmapped.length) {
      box.append(ui.el("h4", null, `Not mapped · ${c.unmapped.length}`));
      const ul = ui.el("ul", "dr-name-list");
      for (const x of c.unmapped) ul.append(nameLine(tracked, x));
      box.append(ul);
    }
    if (c.zones.length) {
      box.append(ui.el("h4", null, `Tribunes · ${c.zones.length}`));
      const ul = ui.el("ul", "dr-name-list");
      for (const x of c.zones) ul.append(nameLine(tracked, x, ui.el("span", "dr-name-codes", `→ ${SK.names.codesText(x.codes)}`)));
      box.append(ul);
    }
    if (c.sectors.length) {
      box.append(ui.el("h4", null, "Map sectors"));
      const table = ui.el("table", "dr-names-table");
      const hr = ui.el("tr");
      for (const h of ["Sector", "viagogo names", "StubHub names", "Listings"]) hr.append(ui.el("th", null, h));
      table.append(hr);
      for (const s of c.sectors) {
        const tr = ui.el("tr", s.names.viagogo.length || s.names.stubhub.length ? "" : "none");
        tr.append(ui.el("td", null, s.code));
        for (const mk of ["viagogo", "stubhub"]) {
          const td = ui.el("td");
          const shown = shownNames(s.names[mk].map((n) => n.label));
          s.names[mk].forEach((n, i) => {
            if (i) td.append(", ");
            const b = ui.button(shown.get(String(n.label || "")).text, "linkish", n.row
              ? () => openPicker({ market: mk, key: SK.names.keyOf(n.label), label: n.label, row: n.row, listings: n.listings }, null)
              : null, `${n.label}: ` + (n.row ? (n.row.how === "picked" ? "mapped by hand — change it" : "matched by its name — change it") : "matched by its name (not in the list yet)"));
            td.append(b);
          });
          if (!s.names[mk].length) td.append(ui.el("span", "m", "—"));
          tr.append(td);
        }
        tr.append(ui.el("td", "n", String(s.listings.viagogo + s.listings.stubhub || "")));
        table.append(tr);
      }
      box.append(table);
      if (nameEdit && !c.unmapped.concat(c.zones).some((x) => x.market === nameEdit.market && x.key === nameEdit.key)) box.append(pickerBox(tracked));
    }
    if (c.off.length) {
      box.append(ui.el("h4", null, `Not a section · ${c.off.length}`));
      const ul = ui.el("ul", "dr-name-list");
      for (const x of c.off) {
        const li = nameLine(tracked, Object.assign({ listings: 0 }, x));
        li.querySelector(".dr-name-btns").prepend(ui.button("Undo", "mini", () => sendName(tracked, x, [], "auto", !!x.row.eventKey), "Back to not mapped"));
        ul.append(li);
      }
      box.append(ul);
    }
    if (c.unsold.length && c.sectors.length)
      box.append(ui.el("p", "m dr-names-unsold", `No platform sells ${U.plural(c.unsold.length, "sector")}: ${c.unsold.join(", ")}.`));
    return box;
  }

  /* ---------------- the drawer --------------------------------------- */

  const SVG = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, text) {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {}))
      n.setAttribute(k, String(v));
    if (text !== undefined) n.textContent = text;
    return n;
  }
  const ordinal = (n) =>
    n +
    (n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : ["th", "st", "nd", "rd"][n % 10] || "th");
  const currencyOfStore = () => {
    for (const s of Object.values(store.sections))
      for (const r of s.rows) if (r.currency) return r.currency;
    return "USD";
  };
  const price = (n) => P.formatMoney(n, currencyOfStore());
  const tick = (n) => {
    const sign = { USD: "$", EUR: "€", GBP: "£" }[currencyOfStore()];
    return sign ? sign + Math.round(n) : Math.round(n) + "";
  };

  function mount() {
    if (host && host.isConnected) return;
    host = document.createElement("div");
    host.id = "sk-vg-drawer";
    host.setAttribute(
      "style",
      "all: initial; position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483646;",
    );
    const shadow = host.attachShadow({ mode: "open" });
    for (const href of ["ui/app.css", "content/drawer.css"]) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = chrome.runtime.getURL(href);
      shadow.append(l);
    }
    app = document.createElement("div");
    app.className = "sk-app vg-drawer";
    /* typing in the drawer must not reach viagogo's shortcuts */
    for (const t of ["keydown", "keyup", "keypress"])
      app.addEventListener(t, (e) => e.stopPropagation());
    shadow.append(app);
    document.documentElement.append(host);
  }

  function unmount() {
    if (host) host.remove();
    host = null;
    app = null;
  }

  function subtitle(t) {
    if (scanning) {
      const f = PL.listFooter();
      return `Scanning · ${ON_SH ? "list scrolled" : '"Show more" pressed'} ${U.plural(scanning.pages, "time")} · ${f ? `${f.shown} of ${f.total}` : U.plural(scanning.rows, "listing")} loaded`;
    }
    if (ON_SH && SH.isBotPage(document)) return "StubHub shows its robot check: nothing to read here.";
    if (ON_SH && SH.signedIn(document) === false && !t.sections)
      return "Signed out of StubHub: prices are the same, but your own listings are not marked. Nothing scanned yet.";
    if (!t.sections) {
      if (SK.layouts.filterOf(MARKET, location).other)
        return `Nothing scanned yet — ${PL_NAME}'s filters are on, and a scan with them is not stored: clear them, then press Scan.`;
      /* Scan opens the page without them first (the clean address, D29) */
      const fees = ON_SH && shFees() !== false ? " StubHub shows prices with its fees: Scan opens the page without them first." : "";
      return (signedIn() ? "Nothing scanned yet — press Scan: every complete scan is stored for the team." : "Nothing scanned yet — press Scan.") + fees;
    }
    const partly = store.scan && !store.scan.complete ? " · partly read" : "";
    return `${U.plural(t.sections, "section")} · ${U.plural(t.listings, "listing")} · ${U.plural(t.tickets, "ticket")} · yours in ${t.withMine} · read ${U.ago(t.oldest)}${partly}`;
  }

  function bar(t, tracked) {
    const b = ui.el("div", "dr-bar");
    const logo = document.createElement("img");
    logo.src = chrome.runtime.getURL("icons/32.png");
    logo.className = "logo";
    logo.alt = "";
    const titles = ui.el("div", "dr-titles");
    titles.append(
      ui.el(
        "div",
        "dr-title",
        `${ON_SH ? "StubHub · " : ""}${info.name || `${PL_NAME} event`}${tracked ? ` · [${tracked.num}] ${tracked.title}` : ""}`,
      ),
      ui.el("div", "dr-sub", subtitle(t)),
    );
    b.append(logo, titles);

    const scan = ui.button(
      t.sections ? "Scan again" : "Scan",
      "primary",
      () => scanPressed(),
      ON_SH ? "Scroll StubHub's list until every listing in the scope is loaded, then read them all; a complete scan is stored for the team"
        : 'Press "Show more" until every listing in the scope is loaded, then read them all; a complete scan is stored for the team',
    );
    scan.disabled = !!scanning;
    b.append(scopeSelect(tracked), scan);
    if (scanning) b.append(ui.button("Stop", "danger", () => stopScan()));
    /* StubHub with its fees on: only prices without fees are stored */
    if (ON_SH && !scanning && shFees() !== false)
      b.append(ui.button("Prices without fees", "warnchip", () => openWithoutFees(false),
        "StubHub shows prices with estimated fees: Seat Tracker stores them without. Opens this page with the fees off."));
    /* the platform's own Sell link for this event, in a new tab */
    const sellAt = PL.sellUrl();
    if (sellAt) b.append(ui.button("Sell", "", () => window.open(sellAt, "_blank", "noopener"), `Open ${PL_NAME}'s sell page for this event in a new tab`));
    /* collapsed: only Scan and Sell, and the way to open it */
    if (!view.open) {
      b.append(openToggle());
      return b;
    }
    if (isSaved()) b.append(ui.el("span", "dr-stored", "Stored ✓"));
    const clear = ui.button(
      "Clear",
      "ghost",
      () => clearEvent(),
      "Forget this event's scanned sections",
    );
    clear.disabled = !!scanning || !t.sections;
    /* signed in: hand the scan on; anywhere else: take one (viagogo only) */
    if (ON_SH) {
      /* StubHub shows everyone the same prices: nothing to compare (E8) */
    } else if (ownSeen()) {
      const copy = ui.button("Copy for compare", "", () => copyCompare(),
        "Copy your sections of this scan, to paste on the listings page or on this event in an incognito window. It is also handed on by itself.");
      copy.disabled = !!scanning;
      b.append(copy);
    } else {
      b.append(ui.button(compareHere() ? "Paste another scan" : "Paste scan", "", () => { pasteOpen = !pasteOpen; render(); },
        "Paste a scan copied on this event while signed in, to find your listings on this page"));
    }
    /* the event this page belongs to: your Features on it */
    if (tracked) {
      b.append(ui.button(featuresOpen ? "Features ✓" : "Features", featuresOpen ? "on" : "", () => { featuresOpen = !featuresOpen; render(); },
        "Your features on this event: watch its seats, its alerts, the viagogo reminder and pushes"));
      /* D16: its scheduled scans */
      b.append(ui.button(autoOpen ? "Auto scans ✓" : "Auto scans", autoOpen ? "on" : "", () => {
        autoOpen = !autoOpen;
        autoEl = null;
        if (autoOpen) loadStatus(tracked, true);
        render();
      }, "This event's scheduled scans: what they cover, how often, and when they ran"));
      /* D8: the platform's names no sector is known for (the Sections tab maps them) */
      const chk = namesCheck(tracked);
      const warn = chk ? SK.names.warningOf({ [MARKET]: chk.counts[MARKET] }) : "";
      if (warn && view.tab !== "sections")
        b.append(ui.button(warn, "warnchip", () => { view.tab = "sections"; saveView(); render(); },
          "Their listings count in no sector: map each one in the Sections tab"));
    }
    b.append(
      clear,
      ui.helpButton("market", () => app),
    );
    b.append(openToggle());
    return b;
  }

  function openToggle() {
    return ui.button(
      view.open ? "▾" : "▴",
      "ghost icon",
      () => {
        view.open = !view.open;
        saveView();
        render();
      },
      view.open ? "Collapse" : "Open",
    );
  }

  function tiles(t) {
    const box = ui.el("div", "dr-tiles");
    const tile = (value, label, cls) => {
      const d = ui.el("div", "dr-tile" + (cls ? " " + cls : ""));
      d.append(ui.el("b", null, value), ui.el("span", null, label));
      return d;
    };
    box.append(
      tile(String(t.sections), "sections with listings"),
      tile(String(t.listings), "listings"),
      tile(String(t.tickets), "tickets"),
      tile(
        `${t.cheapestFor} / ${t.withMine}`,
        "cheapest where you list",
        t.withMine && t.cheapestFor === t.withMine ? "good" : "",
      ),
      tile(String(t.ownListings), "your listings seen"),
    );
    return box;
  }

  /* ---------------- one list, both platforms (phase 3) -------------- */

  /* This page's scan (as filtered on screen) and the other platform's newest
   * stored scan, merged by map sector (core/market.js mergeScans): dollars at
   * each scan's day (the price as shown on hover), rank per platform,
   * cheapest anywhere, look-alikes counted once. view.plat: All, or one. */
  function mergedView(shownStore, oScan, tracked) {
    const box = ui.el("div", "dr-merged");
    const own = store.scan && store.scan.at ? M.snapshotOf(shownStore, info, Date.now()) : null;
    const toUsd = SK.lastSales.dollarsWith((state && state.fxDays) || {}, (state && state.fxOverride) || {});
    const m = M.mergeScans([
      { market: MARKET, own: true, at: own ? own.at : 0, rows: own ? own.rows : [], complete: !!(store.scan && store.scan.complete) },
      { market: OTHER, at: oScan.at, rows: oScan.rows, complete: oScan.complete !== false },
    ], { ev: tracked, toUsd, now: Date.now(), only: view.plat === "all" ? null : view.plat });

    /* where each side comes from, and how old */
    const src = ui.el("p", "m dr-merge-src");
    for (const p of m.platforms) {
      const s = ui.el("span", "dr-src" + (p.stale ? " stale" : ""));
      s.append(chip(p.market), " ", p.own
        ? (p.at ? `this scan, ${U.ago(p.at)}${p.complete ? "" : " (partly read)"}` : "not scanned here yet: press Scan")
        : `stored ${U.ago(p.at)}${oScan.by ? ` by ${oScan.by}` : ""}${p.stale ? " — older than 24 h" : ""}`);
      src.append(s, " ");
    }
    box.append(src);

    const tbox = ui.el("div", "dr-tiles");
    const tile = (value, label) => { const d = ui.el("div", "dr-tile"); d.append(ui.el("b", null, value), ui.el("span", null, label)); return d; };
    tbox.append(tile(String(m.totals.sections), "sections"), tile(String(m.totals.listings), "listings"), tile(String(m.totals.tickets), "tickets"));
    if (m.totals.pairs) tbox.append(tile(String(m.totals.pairs), "on both, counted once"));
    box.append(tbox);

    const host = ui.el("div", "dr-table-host");
    const draw = () => {
      host.textContent = "";
      const q = String(view.q || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      let list = m.sections.filter((s) => !q || s.label.toUpperCase().replace(/[^A-Z0-9]/g, "").includes(q) || s.rows.some((r) => String(r.id).includes(q)));
      if (view.onlyMine) list = list.filter((s) => s.rows.some((r) => r.mine));
      const low = (s) => (s.cheapestUsd === null ? Infinity : s.cheapestUsd);
      if (view.sort === "cheapest") list = list.slice().sort((a, b) => low(a) - low(b));
      else if (view.sort === "listings") list = list.slice().sort((a, b) => b.listings - a.listings);
      host.append(list.length ? mergedTable(list, m) : ui.el("p", "dr-empty", q ? `No section matches "${view.q.trim()}".` : view.onlyMine ? "No section has one of your listings." : "No listing for sale here."));
    };
    const ctl = ui.el("div", "dr-controls");
    const search = ui.searchInput(view.q, (v) => { view.q = v; draw(); }, { placeholder: "Search a section, e.g. E105", label: "Search the sections by name or listing ID" });
    search.classList.add("dr-search");
    ctl.append(search, ui.checkbox("Only sections with my listings", view.onlyMine, (v) => { view.onlyMine = v; saveView(); lastBodySig = null; render(); }));
    const sort = ui.el("select");
    for (const [value, label] of [["section", "Sort: section"], ["cheapest", "Sort: cheapest"], ["listings", "Sort: most listings"]]) {
      const o = ui.el("option", null, label);
      o.value = value;
      o.selected = view.sort === value;
      sort.append(o);
    }
    sort.addEventListener("change", () => { view.sort = sort.value; saveView(); lastBodySig = null; render(); });
    ctl.append(sort);
    box.append(ctl, host);
    draw();
    if (!tracked) box.append(ui.el("p", "note", "No tracked event here: sections are listed by each platform's own name (nothing is mapped, nothing pairs)."));
    else if (m.sections.some((s) => !s.mapped)) box.append(ui.el("p", "note", "A section not mapped to a sector is listed under its own name, per platform: map it in the Sections tab to see both platforms together."));
    return box;
  }

  /* the vg / SH chip */
  function chip(market) {
    const c = ui.el("span", "dr-mk " + (market === "stubhub" ? "sh" : "vg"), M.marketChip(market));
    c.title = M.marketLabel(market);
    return c;
  }
  const usdText = (r) => (r.usd === null ? money(r.price, r.currency) : money(r.usd, "USD"));

  function mergedTable(list, m) {
    const wrap = ui.el("div", "dr-table-wrap");
    const t = ui.el("table", "dr-table dr-merged-table");
    const order = m.platforms.map((p) => p.market).filter((mk) => view.plat === "all" || mk === view.plat);
    const stale = Object.fromEntries(m.platforms.map((p) => [p.market, p.stale]));
    const head = ui.el("tr");
    const heads = [["Section", "Mapped to the event's sectors through the names list; a name not mapped stays apart, per platform"]]
      .concat(order.map((mk) => [M.marketLabel(mk), `The cheapest on ${M.marketLabel(mk)} (in dollars; as shown on hover) · its listings`]))
      .concat([["Cheapest anywhere", "The cheapest listing on either platform, in dollars"], ["Yours", "Where your cheapest listing sits, on its own platform"]]);
    for (const [h, why] of heads) { const th = ui.el("th", null, h); th.title = why; head.append(th); }
    const thead = ui.el("thead");
    thead.append(head);
    const tbody = ui.el("tbody");
    const shown = shownNames(list.map((s) => s.label));
    for (const s of list) {
      const key = "m:" + s.key;
      const tr = ui.el("tr", "sec" + (expanded.has(key) ? " open" : ""));
      tr.tabIndex = 0;
      const first = ui.el("td");
      first.append(secName(s.label, shown));
      if (!s.mapped) first.append(ui.el("small", null, `not mapped · ${M.marketLabel(s.rows[0].market)}'s name`));
      tr.append(first);
      for (const mk of order) {
        const x = s.markets[mk];
        const td = ui.el("td", "num" + (stale[mk] ? " stale" : ""));
        if (x) {
          td.textContent = `${x.cheapestUsd === null ? money(x.cheapest, x.currency) : money(x.cheapestUsd, "USD")} · ${x.listings}`;
          td.title = `${money(x.cheapest, x.currency)} as shown on ${M.marketLabel(mk)} · ${U.plural(x.listings, "listing")} · ${U.plural(x.tickets, "ticket")}`;
        } else td.textContent = "—";
        tr.append(td);
      }
      const best = s.rows.find((r) => r.anywhere);
      const any = ui.el("td", "num");
      if (best) any.append(chip(best.market), " ", money(best.usd, "USD"));
      else any.textContent = "—";
      tr.append(any);
      const yours = ui.el("td");
      const mineBy = {};
      for (const r of s.rows) if (r.mine && !mineBy[r.market]) mineBy[r.market] = r;
      for (const mk of order) {
        const r = mineBy[mk];
        if (!r) continue;
        const n = (s.markets[mk] || {}).listings || 0;
        const sp = ui.el("span", "dr-yours" + (r.rank === 1 ? " good" : ""));
        sp.append(chip(mk), ` ${ordinal(r.rank)} of ${n}`);
        yours.append(sp, " ");
      }
      tr.append(yours);
      const toggle = () => { expanded.has(key) ? expanded.delete(key) : expanded.add(key); lastBodySig = null; render(); };
      tr.addEventListener("click", toggle);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
      tbody.append(tr);
      if (expanded.has(key)) {
        const dr = ui.el("tr", "dr-detail");
        const td = ui.el("td");
        td.colSpan = heads.length;
        const ul = ui.el("div", "dr-merge-rows");
        for (const r of s.rows) {
          const line = ui.el("div", "dr-merge-row" + (r.mine ? " mine" : "") + (stale[r.market] ? " stale" : "") + (r.counted ? "" : " twin"));
          const price = ui.el("b", "num", usdText(r));
          price.title = `${money(r.price, r.currency)} as shown on ${M.marketLabel(r.market)}${r.usd === null ? " — no rate for that day: not in dollars, sorted last" : ""}`;
          const bits = [
            s.mapped && r.label !== s.label ? r.label : "",
            r.row ? `Row ${r.row}` : "",
            `${r.qtyMin && r.qtyMin !== r.qtyMax ? `${r.qtyMin}–${r.qtyMax}` : r.qtyMax || "?"} ${r.qtyMax === 1 ? "ticket" : "tickets"}`,
            `${ordinal(r.rank)} on ${M.marketLabel(r.market)}`,
            r.anywhere ? "cheapest anywhere" : "",
            r.mine ? "yours" : "",
            r.pair ? `also on ${M.marketLabel(r.pair.market)}${r.counted ? "" : " (counted there)"}` : "",
            r.usd === null ? "no rate" : "",
          ].filter(Boolean);
          line.append(chip(r.market), price, ui.el("span", null, bits.join(" · ")));
          ul.append(line);
        }
        td.append(ul);
        dr.append(td);
        tbody.append(dr);
      }
    }
    t.append(thead, tbody);
    wrap.append(t);
    return wrap;
  }

  /* every section on one price axis: grey dots for everyone, blue for yours */
  function overview(list) {
    const rows = list.filter((s) => s.sum.prices.length);
    if (!rows.length) return null;
    const all = rows.flatMap((s) => s.sum.prices);
    const ax = M.axis(Math.min(...all), Math.max(...all), 6);
    const W = 460,
      L = 58,
      R = 14,
      T = 20,
      H = T + rows.length * 16 + 6;
    const x = (v) => L + ((v - ax.min) / (ax.max - ax.min)) * (W - L - R);
    const chart = svg("svg", {
      viewBox: `0 0 ${W} ${H}`,
      class: "dr-chart",
      role: "img",
      "aria-label": "Display prices by section",
    });
    for (const v of ax.ticks) {
      chart.append(
        svg("line", {
          x1: x(v),
          x2: x(v),
          y1: T - 6,
          y2: H - 4,
          class: "grid",
        }),
      );
      chart.append(
        svg(
          "text",
          { x: x(v), y: T - 9, "text-anchor": "middle", class: "axis" },
          tick(v),
        ),
      );
    }
    rows.forEach((s, i) => {
      const y = T + i * 16 + 8;
      chart.append(
        svg(
          "text",
          {
            x: L - 8,
            y: y + 3.5,
            "text-anchor": "end",
            class: "lab" + (s.sum.mine.length ? " mine" : ""),
          },
          SK.layouts.display(s.label).text,
        ),
      );
      chart.append(
        svg("line", {
          x1: x(s.sum.cheapest),
          x2: x(s.sum.highest),
          y1: y,
          y2: y,
          class: "range",
        }),
      );
      for (const r of s.rows)
        if (!r.sold && r.price > 0 && !r.mine) {
          const dot = svg("circle", { cx: x(r.price), cy: y, r: 3, class: "dot" });
          dot.append(svg("title", {}, `${s.label} · ${tick(r.price)}`));
          chart.append(dot);
        }
      for (const m of s.sum.mine) {
        const dot = svg("circle", {
          cx: x(m.row.price),
          cy: y,
          r: 4.5,
          class: "dot mine",
        });
        dot.append(svg("title", {}, `${s.label} · your listing ${m.row.id} · ${tick(m.row.price)}`));
        chart.append(dot);
      }
    });
    return chart;
  }

  /* one section: every listing as a dot, ties stacked, yours in blue */
  function ladder(s) {
    const live = s.rows
      .filter((r) => !r.sold && r.price > 0)
      .sort((a, b) => a.price - b.price);
    if (!live.length) return null;
    const ax = M.axis(live[0].price, live[live.length - 1].price, 6);
    const W = 460,
      L = 14,
      R = 14;
    const x = (v) => L + ((v - ax.min) / (ax.max - ax.min || 1)) * (W - L - R);
    const stack = {};
    const dots = live.map((r) => {
      const k = Math.round(x(r.price) / 7);
      stack[k] = (stack[k] || 0) + 1;
      return { r, level: stack[k] - 1 };
    });
    const levels = Math.max(...dots.map((d) => d.level)) + 1;
    const H = 28 + levels * 9 + 14;
    const base = H - 20;
    const chart = svg("svg", {
      viewBox: `0 0 ${W} ${H}`,
      class: "dr-chart",
      role: "img",
      "aria-label": `Display prices in ${s.label}`,
    });
    chart.append(
      svg("line", { x1: L, x2: W - R, y1: base, y2: base, class: "grid" }),
    );
    for (const v of ax.ticks)
      chart.append(
        svg(
          "text",
          { x: x(v), y: H - 6, "text-anchor": "middle", class: "axis" },
          tick(v),
        ),
      );
    for (const d of dots.filter((d) => !d.r.mine)) {
      const dot = svg("circle", {
        cx: x(d.r.price),
        cy: base - 5 - d.level * 9,
        r: 3.5,
        class: "dot",
      });
      dot.append(svg("title", {}, tick(d.r.price)));
      chart.append(dot);
    }
    for (const d of dots.filter((d) => d.r.mine)) {
      const dot = svg("circle", {
        cx: x(d.r.price),
        cy: base - 5 - d.level * 9,
        r: 5,
        class: "dot mine",
      });
      dot.append(svg("title", {}, `your listing ${d.r.id} · ${tick(d.r.price)}`));
      chart.append(dot);
      chart.append(
        svg(
          "text",
          {
            x: x(d.r.price),
            y: base - 13 - d.level * 9,
            "text-anchor": "middle",
            class: "axis mine",
          },
          tick(d.r.price),
        ),
      );
    }
    return chart;
  }

  /* The money side of an opened section: the profit calculator for your
   * cheapest listing here, and — when you are above the cheapest other
   * seller — the real price that would close that gap. The gap is measured in
   * the display prices this page shows, then taken off the price you really
   * set, so it is a starting point, not a promise. */
  const sectionPrice = new Map(); // section key -> the price being tried

  function moneySide(s) {
    const best = s.sum && s.sum.mine[0];
    if (!best) return null;
    const side = ui.el("div", "dr-money");
    side.append(ui.el("div", "dr-money-title", "Your price here"));
    const l = listingOf(best.row.mineId || best.row.id);
    const money = l && l.money;
    const own = money && money.listing;
    if (!own || !own.price) {
      side.append(ui.el("p", "note", "Open your viagogo listings page once: its real price and payout are what the calculator works from."));
      return side;
    }
    const cur = own.currency;
    const holder = ui.el("div", "dr-calc");
    const draw = (price) => {
      if (price !== undefined) sectionPrice.set(s.key, price);
      holder.textContent = "";
      holder.append(ui.calculator(money, {
        price: sectionPrice.has(s.key) ? sectionPrice.get(s.key) : own.price,
        onPrice: (v) => sectionPrice.set(s.key, v),
      }));
    };
    if (best.gap !== null && best.gap > 0) {
      const target = Math.round((own.price - best.gap) * 100) / 100;
      const tip = ui.el("div", "dr-suggest");
      tip.append(
        ui.el("span", null, `${price(best.gap)} above the cheapest other seller here. Your real price ${P.formatMoney(own.price, cur)} − ${price(best.gap)} = `),
        ui.el("b", null, P.formatMoney(target, cur)),
      );
      const go = ui.button(`Try ${P.formatMoney(target, cur)}`, "mini primary", (e) => { e.stopPropagation(); draw(target); }, "Put this price in the calculator below — nothing on viagogo changes");
      tip.append(go);
      tip.title = "The gap is in the display prices this page shows; taken off the price you really set, it is where to start, not a promise.";
      side.append(tip);
    } else if (best.gap !== null) {
      side.append(ui.el("p", "note", best.gap === 0 ? "You are tied with the cheapest other seller." : `You are the cheapest, ${price(-best.gap)} under the next seller.`));
    }
    draw();
    side.append(holder);
    return side;
  }

  function detail(s, tracked) {
    const box = ui.el("div", "dr-detail-box");
    const team = teamAt(s, tracked);
    const who = T.whoIsHere(s.rows, team);
    const why = scoreWhyBox(s);
    if (why) box.append(why);
    const chart = ladder(s);
    if (chart) box.append(chart);
    const list = ui.el("ul", "dr-list");
    for (const r of s.rows
      .slice()
      .sort((a, b) => (a.price || 0) - (b.price || 0))) {
      const mate = who.byRow[r.id] || null;
      const li = ui.el(
        "li",
        (r.mine ? "mine" : r.maybe ? "maybe" : mate ? "team" : "") + (r.sold ? " sold" : ""),
      );
      const qty = r.qtyMax
        ? r.qtyMin && r.qtyMin !== r.qtyMax
          ? `${r.qtyMin}–${r.qtyMax} together`
          : `${r.qtyMax} together`
        : "";
      const extras = [
        r.row ? `Row ${r.row}` : "",
        qty,
        r.left ? `only ${r.left} left` : "",
        ...r.features,
        ...r.tags,
        r.sold ? "sold" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      li.append(ui.el("span", "p", r.price !== null ? price(r.price) : "—"));
      if (!ON_SH) li.append(multEl("span", r));
      if (r.was) li.append(ui.el("s", "m", price(r.was)));
      /* signed out, a row of yours has no ID of its own: it is the listing it matched */
      const lid = r.anon ? r.mineId : r.id;
      if (r.mine && lid && ON_SH) {
        li.append(ui.el("span", null, `My Listing ${lid}`));
      } else if (r.mine && lid) {
        const link = document.createElement("a");
        link.href = `https://my.viagogo.com/listings/?search=${encodeURIComponent(lid)}&activeTab=ACTIVE%7CPENDING%7CDEACTIVATED%7CEXPIRED`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `Your listing ${lid}`;
        li.append(link);
      } else if (r.mine) {
        li.append(ui.el("span", null, "Yours"));
      } else if (r.maybe) {
        li.append(ui.el("span", null, "Possibly yours"));
        if (extras) li.append(ui.el("span", "m", extras));
      } else if (mate) {
        const label = ui.el("span", null, `${mate.owner}'s listing · ${P.formatMoney(mate.price, mate.currency)} set`);
        label.title =
          `Matched to ${mate.owner}'s listing by ${r.row && mate.row ? "the row" : "the ticket count"}` +
          ` · they set ${P.formatMoney(mate.price, mate.currency)} · read ${U.ago(mate.seenAt)}`;
        li.append(label);
        if (extras) li.append(ui.el("span", "m", extras));
      } else {
        li.append(ui.el("span", null, extras || (r.anon ? "listing" : `listing ${r.id}`)));
      }
      if (r.mine && extras) li.append(ui.el("span", "m", extras));
      if (r.confirmKey && r.how !== "id") li.append(yesNo(r.confirmKey, confirms[r.confirmKey] || ""));
      list.append(li);
    }
    box.append(list);

    const line = ui.teamLine(team, { label: "Team sets" });
    if (line) box.append(line);
    const otherLine = ui.teamLine(teamOther(s, tracked), { label: `Team sets on ${OTHER_NAME}`, cls: "other" });
    if (otherLine) box.append(otherLine);
    if (who.unmatched.length) {
      box.append(
        ui.el(
          "p",
          "note",
          `${U.plural(who.unmatched.length, "teammate listing")} here could not be matched to a row — viagogo shows every seller its own prices, so only the row and the ticket count can name them.`,
        ),
      );
    }
    box.append(tellTeam(s, tracked, team, who));
    /* the graph and the listings on one side, the money on the other */
    const money = ON_SH ? null : moneySide(s); // the calculator is viagogo's (StubHub's own listings come in phase 4)
    if (!money) return box;
    const grid = ui.el("div", "dr-detail-grid");
    grid.append(box, money);
    return grid;
  }

  /* Nothing about the team is ever sent on its own: this button is the only
   * way a message to teammates leaves this tab. */
  function tellTeam(s, tracked, team, who) {
    const acts = ui.el("div", "dr-acts");
    const mates = ((state && state.team) || []).filter((x) => !x.me);
    if (!tracked || !mates.length) return acts;
    const holder = ui.el("div", "dr-tell");
    const open = () => {
      holder.textContent = "";
      holder.append(
        ui.messageBox(
          state,
          {
            eventKey: tracked.key,
            section: s.label,
            prefill: prefillFor(s, team, who),
            sendLabel: "Send",
            onSent: () => {
              holder.textContent = "";
              holder.append(button);
            },
          },
          { notice: (text, err) => note(text, err) },
        ),
      );
    };
    const button = ui.button(
      who.teamOnly ? "Only us here — tell the team" : "Tell the team",
      who.teamOnly ? "mini primary" : "mini",
      open,
      "Send a message to your teammates' phones about this section",
    );
    holder.append(button);
    acts.append(holder);
    return acts;
  }

  function prefillFor(s, team, who) {
    const mine = myReal(s);
    const prices = [
      mine.length ? `you ${P.formatMoney(mine[0].price, mine[0].currency)}` : "",
      ...team.map((t) => `${t.owner} ${P.formatMoney(t.price, t.currency)}`),
    ].filter(Boolean);
    if (who.teamOnly) {
      return `${s.label}: only our listings${prices.length ? ` (${prices.join(", ")})` : ""} — raise?`;
    }
    const cheapest = s.sum.cheapest !== null ? `cheapest shown ${price(s.sum.cheapest)}` : "";
    return `${s.label}: ${U.plural(s.sum.listings, "listing")}${cheapest ? `, ${cheapest}` : ""}${prices.length ? ` · we set ${prices.join(", ")}` : ""}`;
  }

  /* How far your listing is from the nearest seller who is not you. Under
   * them it is green and negative — the room you have to go up; over them it
   * is amber, or red once it is worth doing something about. */
  function gapCell(best, sum) {
    if (!best || best.gap === null || best.gap === undefined) {
      const none = ui.el("td", "n gap", "—");
      none.title = best
        ? "Nobody else is listed here, so there is nothing to measure against"
        : "You have no listing in this section";
      return none;
    }
    const gap = best.gap;
    const other = sum.cheapestOther || 0;
    const share = other > 0 ? Math.abs(gap) / other : 0;
    const cls = gap <= 0 ? "g-ok" : share <= 0.1 ? "g-warn" : "g-bad";
    const text = gap > 0 ? "+" + price(gap) : gap < 0 ? "−" + price(-gap) : "0";
    const td = ui.el("td", "n gap " + cls, text);
    td.title =
      gap < 0
        ? `You are the cheapest — ${price(-gap)} under the next listing (${price(other)}), so there is room to go up`
        : gap === 0
          ? `Level with the next listing at ${price(other)}`
          : `${price(gap)} above the next listing (${price(other)})${share ? ` — ${Math.round(share * 100)}% more` : ""}`;
    return td;
  }

  /* the prices actually set — yours from your listings page, teammates' from
   * theirs. Never a payout, and never viagogo's display price. */
  function realCell(section, team) {
    const td = ui.el("td", "real");
    const mine = myReal(section);
    for (const m of mine) {
      const line = ui.el("div", "real-row mine");
      line.append(ui.el("b", null, "You"), ui.el("span", null, P.formatMoney(m.price, m.currency)));
      line.title = `You set ${P.formatMoney(m.price, m.currency)} for listing ${m.id}`;
      td.append(line);
    }
    for (const t of team) {
      const line = ui.el("div", "real-row" + (t.stale ? " stale" : ""));
      line.append(ui.el("b", null, t.owner), ui.el("span", null, P.formatMoney(t.price, t.currency)));
      line.title =
        `${t.owner} set ${P.formatMoney(t.price, t.currency)}${t.tickets ? ` for ${U.plural(t.tickets, "ticket")}` : ""}` +
        `${t.row ? ` · row ${t.row}` : ""} · read ${U.ago(t.seenAt)}${t.stale ? " — old, ask them" : ""}`;
      td.append(line);
    }
    if (!td.childNodes.length) {
      td.append(document.createTextNode("—"));
      td.title = state && state.auth && state.auth.signedIn
        ? "Neither you nor a teammate has a listing read here yet"
        : "Sign in to see what the team lists here";
    }
    return td;
  }

  function table(list, tracked) {
    const wrap = ui.el("div", "dr-table-wrap");
    const t = ui.el("table", "dr-table");
    const head = ui.el("tr");
    const heads = [
      ["Section", ""],
      ON_SH ? null : ["Score", "The section's listing score, 0–100: x2 net is 80. Open a section for how it is made"],
      ["Listings", "Yours / all listings viagogo shows in this section"],
      ["Cheapest", "The cheapest price viagogo shows here"],
      ["Tickets", "All tickets listed here, yours in brackets — \"1-8 together\" counts as 8"],
      ["Rank", "Where your cheapest listing sits among them"],
      ["Gap", "How far above the cheapest shown price you are"],
      tracked ? ["eBileta free", "Free seats in this sector on eBileta"] : null,
      ["Profit", "In lek, if every listed ticket sells"],
      ["Real prices", "The prices you and your teammates actually set, from your listings pages"],
    ].filter(Boolean);
    for (const [h, why] of heads) {
      const th = ui.el("th", null, h);
      if (why) th.title = why;
      head.append(th);
    }
    const thead = ui.el("thead");
    thead.append(head);
    const tbody = ui.el("tbody");
    const cols = heads.length;
    const shown = shownNames(list.map((s) => s.label));
    const addRow = (s) => {
      const sum = s.sum;
      const best = sum.mine[0];
      const stale = Date.now() - s.readAt > STALE;
      const team = teamAt(s, tracked);
      const who = T.whoIsHere(s.rows, team);
      const tr = ui.el(
        "tr",
        `sec k-${sum.kind}${who.teamOnly ? " k-teamonly" : ""}${stale ? " stale" : ""}${expanded.has(s.key) ? " open" : ""}`,
      );
      tr.tabIndex = 0;
      const first = ui.el("td");
      first.append(
        secName(s.label, shown),
        ui.el("small", null, s.complete ? U.ago(s.readAt) : "partly read"),
      );
      if (who.teamOnly) {
        const only = ui.el("span", "only-us", "only us");
        only.title = who.assumed
          ? `Nobody outside the team seems to be here — ${U.plural(who.assumed, "teammate listing")} could not be pinned to a row, so this is a good guess, not a certainty.`
          : "Every listing here is yours or a teammate's — room to raise.";
        first.append(only);
      }
      tr.append(
        first,
        ...(ON_SH ? [] : [secScoreCell(s)]),
        ui.el(
          "td",
          "n",
          sum.mine.length
            ? `${sum.mine.length}/${sum.listings}`
            : String(sum.listings),
        ),
        ui.el("td", "n", sum.cheapest !== null ? price(sum.cheapest) : "—"),
        ui.el(
          "td",
          "n",
          sum.mine.length
            ? `${sum.tickets} (${sum.myTickets})`
            : String(sum.tickets),
        ),
        ui.el(
          "td",
          "n",
          best ? `${ordinal(best.rank)} of ${sum.listings}` : "—",
        ),
        gapCell(best, sum),
      );
      if (tracked) {
        const free = freeSeats(tracked, s.label);
        tr.append(ui.el("td", "n", free === null ? "—" : String(free)));
      }
      const profitCell = ui.el("td", "n");
      const l = best ? listingOf(best.row.mineId || best.row.id) : null;
      const chip = l ? ui.profitChip(l.money) : null;
      profitCell.append(chip || document.createTextNode("—"));
      if (chip)
        profitCell.title =
          "From your listings page (real price, not the display price)";
      tr.append(profitCell, realCell(s, team));
      const toggle = () => {
        if (expanded.has(s.key)) expanded.delete(s.key);
        else expanded.add(s.key);
        render();
      };
      tr.addEventListener("click", toggle);
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      });
      tbody.append(tr);
      if (expanded.has(s.key)) {
        const dtr = ui.el("tr", "dr-detail");
        const td = ui.el("td");
        td.colSpan = cols;
        td.append(detail(s, tracked));
        dtr.append(td);
        tbody.append(dtr);
      }
    };
    list.forEach(addRow);
    t.append(thead, tbody);
    wrap.append(t);
    return wrap;
  }

  /* the scanned sections whose name — or one of whose listing IDs — matches
   * what was typed in the search box */
  function searchSections(list, query) {
    const q = String(query || "").trim();
    if (!q) return list;
    const k = U.normKey(q);
    const id = q.replace(/\D/g, "");
    return list.filter(
      (s) =>
        U.normKey(s.label).includes(k) ||
        (id.length >= 3 && s.rows.some((r) => String(r.id).includes(id))),
    );
  }

  /* "23 listings · 61 tickets instant download or bought, of 140 · 380", while the filter is on */
  function instantCount(t, all) {
    const box = ui.el("span", "dr-instant");
    box.append(ui.el("b", null, `${U.plural(t.listings, "listing")} · ${U.plural(t.tickets, "ticket")}`));
    box.append(ui.el("span", null, ` instant download or bought, of ${all.listings} · ${all.tickets}`));
    box.title = "Listings viagogo marks Instant Download, and yours whose request is Bought, with their tickets, out of everything scanned";
    return box;
  }

  /* "By section" (the table of sections) or "By price" (every listing, all sections together) */
  function layoutToggle() {
    const seg = ui.el("div", "dr-layout");
    seg.setAttribute("role", "radiogroup");
    seg.setAttribute("aria-label", "Show the listings");
    for (const [k, label, why] of [
      ["sections", "By section", "One row per section, as viagogo groups them"],
      ["price", "By price", "Every listing of every section in one list, cheapest first"],
    ]) {
      const b = ui.button(label, view.layout === k ? "on" : "", () => {
        if (view.layout === k) return;
        view.layout = k;
        saveView();
        render();
      }, why);
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(view.layout === k));
      seg.append(b);
    }
    return seg;
  }

  /* the price list: how many tickets you want to buy at once */
  /* 'single': listings of exactly one ticket; 'over10': listings that sell more than 10 */
  const QTYS = [0, "single", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "over10"];
  const QTY_LABEL = { 0: "Any", single: "Single", over10: "10+" };
  const QTY_TIP = {
    0: "Every quantity",
    single: 'Only listings of exactly 1 ticket, not "1 - 4" or "1 - 10 together" that can also sell one',
    over10: "Listings that sell more than 10 tickets",
  };
  function qtyChips(found) {
    const box = ui.el("div", "dr-qty");
    box.append(ui.el("span", "m", "Tickets"));
    for (const n of QTYS) {
      const b = ui.button(QTY_LABEL[n] || String(n), view.qty === n ? "on" : "", () => {
        view.qty = n;
        saveView();
        render();
      }, QTY_TIP[n] || `Listings that sell ${U.plural(n, "ticket")}: "1 - 10 together" does, "4 tickets" only for 4`);
      box.append(b);
    }
    const tickets = found.reduce((s, r) => s + (r.qtyMax || 0), 0);
    const count = ui.el("span", "dr-qty-count");
    count.append(ui.el("b", null, U.plural(found.length, "listing")));
    count.append(ui.el("span", null, view.qty
      ? ` ${M.qtyWords(view.qty)}${found.length ? ` · from ${price(found[0].price)}` : ""}`
      : ` · ${U.plural(tickets, "ticket")}${found.length ? ` · from ${price(found[0].price)}` : ""}`));
    box.append(count);
    return box;
  }

  /* What a ticket costs in a viagogo section on the ticket site: the tracked
   * event's sector price (the team's price list, else the site's, else what
   * you paid), or else the linked face values. -> { prices, currency } | null */
  function sectionCost(s, tracked) {
    if (tracked) {
      const r = VG.sectorFor(tracked, s.label, MARKET);
      const sec = ["matched", "remembered"].includes(r.how) && tracked.sectors.find((x) => x.code === r.code);
      if (sec && sec.price && sec.price.amount > 0) return { prices: [sec.price.amount], currency: sec.price.currency };
    }
    const f = faceOf(s.label);
    if (f && f.secs.length) return { prices: [...new Set(f.secs.map((x) => x.price))], currency: f.L.face.currency };
    return null;
  }

  /* the sector prices of the sections shown, cheapest first; a section split
   * over several prices is under each of them. -> [{ amount, currency, sections }]
   * plus, last, { amount: -1 } for the sections with no price */
  function sectorPrices(list, tracked) {
    const by = new Map(), none = [];
    for (const s of list) {
      const p = sectionCost(s, tracked);
      if (!p) { none.push(s); continue; }
      for (const amount of p.prices) {
        const k = `${amount} ${p.currency}`;
        if (!by.has(k)) by.set(k, { amount, currency: p.currency, sections: [] });
        by.get(k).sections.push(s);
      }
    }
    const out = [...by.values()].sort((a, b) => a.amount - b.amount);
    /* on a tracked event, "No price" is where prices are set: shown even when nothing has one yet */
    if (none.length && (out.length || tracked)) out.push({ amount: -1, currency: "", sections: none });
    return out;
  }

  /* ---------------- the listing score (docs/plans/listing-score.md) ---- *
   * Each listing's sell price (the scan's price taken back through the
   * margin, less viagogo's cut) over its section's face value, on the
   * owner's curve: x2 net is 80. A section is scored with (15.3): the price
   * kept on this PC with Use here (the prices panel); else the team's price
   * for the section (Save for team on an event with a ticket site); else the
   * dearest it is known to have — the team's price list or the site's own
   * price (never what someone paid), else a face-value code linked on this
   * PC. Several known prices show the multiplier as a range (15.2). Worked
   * out once per drawing (curScore), and kept with every stored scan
   * (summary.score). */

  const SC = SK.score;
  let vgMargin = null; // the margin set on this PC (the box in the margin line; ui.vgMargin), or null
  let curScore = null; // the event's score as this drawing shows it
  let scoreWhy = false; // the event score's breakdown is open
  const bandClass = (score) => (score === null || score === undefined ? "" : "sc-" + SC.band(score));
  const signedNum = (n) => {
    const r = Math.round(n);
    return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r);
  };
  const scoreSettings = () => (state && state.settings && state.settings.vgScore) || SK.settings.normalize({}).vgScore;

  /* the prices the team's event knows for a section: its sector's price-list
   * row, else the site's price (both ends of a range) -> [{ amount, currency }] */
  function eventPrices(s, tracked) {
    if (!tracked) return [];
    const r = VG.sectorFor(tracked, s.label);
    const sec = ["matched", "remembered"].includes(r.how) && tracked.sectors.find((x) => x.code === r.code);
    return sec ? SC.knownPricesOf(sec.price) : [];
  }
  /* every price a section is known to have, automatically: the event's, else
   * the face-value code's on this PC (each sector the section stands for) */
  function knownPrices(s, tracked) {
    const known = eventPrices(s, tracked);
    if (known.length) return known;
    const f = faceOf(s.label);
    return f ? f.secs.map((x) => ({ amount: x.price, currency: f.L.face.currency })) : [];
  }
  /* the team's price for a section (extra.viagogo.faces, bg/events.js saveViagogoFaces) */
  function teamFace(s, tracked) {
    const all = tracked && tracked.viagogo && tracked.viagogo.faces;
    const f = all && all[VG.sectionKey(s.label)];
    return f && Number(f.amount) > 0 ? { amount: Number(f.amount), currency: f.currency, from: "team", by: f.by || null } : null;
  }

  /* the price a section is scored with, and every price it is known to have.
   * skip: "here" leaves out the price kept on this PC, "picked" this PC's and
   * the team's (the automatic price)
   * -> { amount, currency, split, picked, from, prices, range } | null */
  function faceForScore(s, tracked, skip) {
    const picked = skip === "picked" ? null : (skip !== "here" && hereFace(s)) || teamFace(s, tracked);
    return SC.sectionFace(knownPrices(s, tracked), picked);
  }

  /* the team's viagogo listings on this event, yours and your teammates':
   * the margin is measured only on the ones the scan marks "Your listing"
   * (SC.marginOf, 15.1) — viagogo shows every viewer prices relative to them */
  function teamListingsHere(tracked) {
    const own = ((state && state.listings) || [])
      .filter((l) => (l.market || "viagogo") === "viagogo" && String(l.vgEventId || "") === String(eventId))
      .map((l) => {
        const real = l.money && l.money.listing;
        return { listingId: l.id, price: l.price || (real && real.price) || 0, currency: l.currency || (real && real.currency) || "" };
      });
    const mates = ((state && state.teamPrices) || [])
      .filter((x) => (x.vgEventId ? String(x.vgEventId) === String(eventId) : !!tracked && x.eventKey === tracked.key))
      .map((x) => ({ listingId: x.listingId, price: x.price, currency: x.currency }));
    return own.concat(mates).filter((x) => x.price > 0);
  }

  /* the score of a scan (the one on screen, or one being stored) */
  function scoreOf(tracked, st) {
    st = st || store;
    const set = scoreSettings();
    const rows = Object.values(st.sections).flatMap((s) => s.rows);
    const kind = M.kindOf({ signedIn: rows.some((r) => !r.anon), rows });
    const stored = saved.filter((x) => x.summary && x.summary.kind === kind);
    const margin = SC.marginOf({
      rows, teamListings: teamListingsHere(tracked), rates: fxRates(), kind, settings: set, override: vgMargin,
      snapshots: stored.filter((x) => x.summary.score).map((x) => ({ at: x.at, v: x.summary.score.v, kind, margin: x.summary.score.margin })),
    });
    /* demand: the stored scans' deltas; viagogo's last sales only with under 2 of them */
    const now = Date.now();
    const recent = stored.filter((x) => x.at >= now - 7 * 864e5).map((x) => x.summary);
    const sales = recent.length < 2 ? lastSalesHere(tracked) : null;
    const demand = {};
    for (const s of Object.values(st.sections)) {
      demand[s.key] = sales ? SC.demandFromLastSales(sales, s.label, now) : SC.demandOf(recent, s.key, now, kind);
    }
    const cur = (rows.find((r) => r.currency) || {}).currency || "USD";
    return SC.event(st, { faceOf: (s) => faceForScore(s, tracked), rates: fxRates(), margin, settings: set, demand, scanCurrency: cur });
  }

  /* never in the way of the drawer: a score that cannot be worked out is none */
  function scoreNow(tracked, st) {
    /* viagogo's margin and cut: StubHub's prices have neither, so no score there */
    if (ON_SH) return null;
    try {
      return scoreOf(tracked, st);
    } catch (e) {
      console.warn("[Seat Tracker] listing score:", e);
      return null;
    }
  }

  /* the score as it stood, kept with a scan being stored */
  function withScore(scan) {
    const e = scoreNow(signedIn() ? trackedEvent() : null, M.storeOf(scan));
    if (e) scan.summary.score = SC.snapshotOf(e);
    return scan;
  }

  /* the top of the Listings tab: "Score 82 · best E106 91 · …", the margin */
  function scoreBlock(e) {
    const wrap = ui.el("div", "dr-score-block");
    const line = ui.el("div", "dr-score-line");
    wrap.append(line);
    if (e.state === "review") {
      line.append(ui.el("b", "sc-review", "Under review"), ui.el("span", "m", "no listings on viagogo"));
      return wrap;
    }
    const main = ui.el("span", "dr-score-main");
    if (e.state === "unpriced") main.append(ui.el("b", null, "No score yet"));
    else {
      main.append(ui.button(`Score ${SC.text(e.score, e.plus)}`, "dr-score " + bandClass(e.score), () => {
        scoreWhy = !scoreWhy;
        lastBodySig = null;
        render();
      }, "How the event's score is made"));
      const best = e.best.map((k) => e.sections[k]).map((x) => `${x.label} ${SC.text(x.score, x.plus)}`);
      if (best.length) main.append(document.createTextNode(` · best ${best.join(" · ")}`));
    }
    line.append(main, ui.el("span", "m dr-priced", `${e.priced} of ${e.of} ${e.of === 1 ? "section" : "sections"} priced`));
    /* every section's price can change there, priced or not (15.3) */
    line.append(ui.button(pricesOpen ? "Close prices" : e.priced < e.of ? "Add prices" : "Prices", "mini dr-addprices", () => (pricesOpen ? closePrices() : openPrices()),
      "Every section's face value, the one in use filled in: change one, keep it on this PC or save it for the team"));
    wrap.append(marginLineEl(e.margin));
    if (scoreWhy && e.state === "scored") {
      const why = ui.el("div", "dr-score-why");
      why.append(ui.el("span", "m", "The sections' scores, weighted by the tickets listed in each; sections with no face value are left out."));
      const list = Object.values(e.sections).filter((x) => x.score !== null).sort((a, b) => b.score - a.score);
      for (const x of list) why.append(ui.el("span", bandClass(x.score), `${x.label} ${SC.text(x.score, x.plus)} · ${U.plural(x.tickets, "ticket")}`));
      wrap.append(why);
    }
    return wrap;
  }

  /* "Margin [25]% · from 2 of your listings · viagogo cut 10%": the box holds
   * the margin in use; a change is kept on this PC for every event and beats
   * the measured one (still shown beside it); back to the measured or
   * default margin, or emptied, it is let go (owner, 2026-12-13) */
  function marginLineEl(m) {
    const parts = SC.marginParts(m, scoreSettings());
    const line = ui.el("div", "dr-margin-line");
    const input = ui.decimalInput(ui.el("input", "dr-margin-input"));
    input.value = String(Math.round(m.pct * 1000) / 10);
    input.setAttribute("aria-label", "Margin %");
    input.title = "What viagogo adds to a listing's price for the viewer: shown price + margin = listed price. Kept on this PC for every event; empty or back at the measured margin uses that again";
    input.addEventListener("change", () => setMargin(input.value));
    line.append(document.createTextNode("Margin "), input, document.createTextNode(`%${parts.from} · ${parts.cut}`));
    if (m.from === "set") line.append(" ", ui.button("Auto", "mini ghost", () => setMargin(""), "Let the margin go back to the one measured from your listings, else the last measured, else the team's default"));
    return line;
  }
  async function setMargin(raw) {
    const n = Number(raw);
    let next = String(raw).trim() === "" || !Number.isFinite(n) ? null : Math.min(100, Math.max(0, n)) / 100;
    if (next !== null) {
      /* back at what it would be without it: let it go */
      const was = vgMargin;
      vgMargin = null;
      const auto = scoreNow(signedIn() ? trackedEvent() : null);
      vgMargin = was;
      if (auto && Math.abs(auto.margin.pct - next) < 0.0005) next = null;
    }
    vgMargin = next;
    try {
      const { ui: u } = await chrome.storage.local.get("ui");
      const keep = Object.assign({}, u || {});
      if (next === null) delete keep.vgMargin;
      else keep.vgMargin = next;
      await chrome.storage.local.set({ ui: keep });
    } catch (e) {
      /* kept in memory for this page */
    }
    note(next === null ? "Margin: measured again (or the default)." : `Margin ${Math.round(next * 1000) / 10}% kept on this PC.`);
    lastBodySig = null;
    render();
  }

  /* Score: Any / 50+ / 80+ / 90+ (sections By section, listings By price) */
  const SCORE_MINS = [0, 50, 80, 90];
  /* the filter counts only once something has a score */
  const scoreFilter = () => (curScore && curScore.state === "scored" && SCORE_MINS.includes(view.minScore) ? view.minScore : 0);
  const secScore = (s) => {
    const x = curScore && curScore.sections[s.key];
    return x && x.score !== null ? x.score : null;
  };
  const passesSection = (s) => {
    const min = scoreFilter();
    const v = secScore(s);
    return !min || (v !== null && v >= min);
  };
  const passesListing = (r) => {
    const min = scoreFilter();
    const x = curScore && curScore.listings[String(r.id)];
    return !min || (!!x && x.score >= min);
  };

  function scoreChips() {
    const box = ui.el("div", "dr-qty dr-scorechips");
    box.append(ui.el("span", "m", "Score"));
    const on = scoreFilter();
    for (const n of SCORE_MINS) {
      box.append(ui.button(n ? `${n}+` : "Any", on === n ? "on" : "", () => {
        view.minScore = n;
        saveView();
        lastBodySig = null;
        render();
      }, n ? `Only ${view.layout === "price" ? "listings" : "sections"} scoring ${n} or more` : "Every score, and sections with none"));
    }
    return box;
  }

  /* "x0.46–1.9" across a section's prices (15.2), else "x1.4" */
  const multRange = (x) => (x.range ? `${F.multText(x.range[0])}–${F.multText(x.range[1]).slice(1)}` : F.multText(x.mult));
  /* why a section is scored with the face value it has */
  const faceWhy = (x) =>
    x.from === "here" ? " (yours, kept on this PC)" : x.from === "team" ? " (the team's)" : x.split ? " (the dearest of the section's prices)" : "";

  /* a section's score, in the By section table */
  function secScoreCell(s) {
    const x = curScore && curScore.sections[s.key];
    const td = ui.el("td", "n dr-sec-score");
    if (x && x.noRate) {
      td.textContent = "no rate";
      td.title = `No exchange rate today for ${x.faceCur}: no score`;
    } else if (!x || x.score === null) {
      td.textContent = "—";
      td.title = "No face value for this section: no score";
    } else {
      td.classList.add(bandClass(x.score));
      td.textContent = SC.text(x.score, x.plus);
      if (x.lowData) td.append(ui.el("small", null, "low data"));
      td.title = `${F.multText(x.mult)} at the cheapest 25% of tickets${x.range ? ` (${multRange(x)} across the section's prices)` : ""}${x.lowData ? " · fewer than 3 listings" : ""} · open the section for how it is made`;
    }
    return td;
  }

  /* a listing's multiplier: "x1.4" in its score's colour, "x0.46–1.9" over a
   * section with several prices (the colour still the price in use's), "—"
   * with no face value */
  function multEl(tag, r) {
    const x = !r.sold && curScore ? curScore.listings[String(r.id)] : null;
    const sec = curScore && curScore.sections[M.keyOf(r)];
    const el = ui.el(tag, "dr-mult" + (x ? " " + bandClass(x.score) : ""), x ? multRange(x) : sec && sec.noRate ? "no rate" : "—");
    if (r.sold || !curScore || !(r.price > 0)) return el;
    /* what it is listed at: the shown price plus the margin, "$80 x1.8 ($100)" (owner, 2026-12-13) */
    const cur = r.currency || currencyOfStore();
    const set = scoreSettings();
    const margin = curScore.margin.pct;
    el.append(" ", ui.el("span", "dr-listed", `(${P.formatMoney(SC.listedPrice(r.price, margin), cur)})`));
    const lines = SC.multWhy({ price: r.price, currency: cur, margin, cut: set.cut, face: sec ? sec.face : null, faceCur: sec ? sec.faceCur : null, rates: fxRates() },
      (n, c) => (c === cur ? P.formatMoney(n, c) : faceMoney(n, c)));
    if (x) {
      if (x.range) lines.push(`${multRange(x)} across the section's prices`);
      const why = sec ? faceWhy(sec) : "";
      lines.push(`Score ${SC.text(x.score, x.plus)}${why ? ` · face${why}` : ""}`);
    }
    lines.push(SC.marginLine(curScore.margin, set));
    el.title = lines.join("\n");
    return el;
  }

  /* a section's known prices as labels, the one in use marked */
  function faceLabels(x) {
    const box = ui.el("span", "dr-face-labels");
    box.append(ui.el("span", "m", x.prices.length === 1 ? "Price" : "Prices"));
    for (const p of x.prices) {
      const n = inPanel(p, x.faceCur);
      const on = n !== null && Math.abs(n - x.face) < 0.005;
      box.append(ui.el("span", "dr-face-label" + (on ? " on" : ""), faceMoney(p.amount, p.currency)));
    }
    return box;
  }

  /* how a section's score is made, in its detail */
  function scoreWhyBox(s) {
    const x = curScore && curScore.sections[s.key];
    if (!x || x.score === null) return null;
    const cur = currencyOfStore();
    const sell = SC.sellPrice(x.p25, curScore.margin.pct, scoreSettings().cut);
    const box = ui.el("div", "dr-score-why");
    box.append(
      ui.el("b", bandClass(x.score), `Score ${SC.text(x.score, x.plus)}${x.lowData ? " · low data" : ""}`),
      ui.el("span", null, `${F.multText(x.mult)} → base ${Math.round(x.base)}${x.range ? ` · ${multRange(x)} across the section's prices` : ""}`),
      ui.el("span", null, `profit ${signedNum(x.adj.profit)} · demand ${signedNum(x.adj.demand)} · competition ${signedNum(x.adj.competition)}`),
      ui.el("span", "m", `the cheapest 25% of tickets, ${P.formatMoney(x.p25, cur)}, sells for ${P.formatMoney(sell, cur)} · face ${faceMoney(x.face, x.faceCur)}${faceWhy(x)}`),
    );
    if (x.prices && x.prices.length) box.append(faceLabels(x));
    return box;
  }

  /* ---------------- stands (eBileta at Air Albania) ------------------ *
   * N, E, S, V and W by the section code's letter, and the corners as their
   * own group. Several can be on at once; none on is everything. */

  const STAND_LABEL = { N: "N", E: "E", S: "S", V: "V", W: "W", corner: "Corners", other: "Other" };
  const standKey = (label) => (SK.ebileta && SK.ebileta.standOf(label)) || "other";
  const inStand = (label) => !(view.stands || []).length || view.stands.includes(standKey(label));

  /* on a tracked eBileta event, or when most sections are named like its sectors */
  function standsHere(list, tracked) {
    if (!SK.ebileta || !list.length) return false;
    const named = list.filter((s) => standKey(s.label) !== "other").length;
    if (tracked && tracked.site === "ebileta") return named > 0;
    return list.length >= 4 && named >= list.length * 0.6;
  }

  function standChips(list) {
    const box = ui.el("div", "dr-qty dr-stands");
    box.append(ui.el("span", "m", "Stand"));
    const on = new Set(view.stands || []);
    const set = (next) => {
      view.stands = [...next];
      saveView();
      lastBodySig = null;
      render();
    };
    box.append(ui.button("All", on.size ? "" : "on", () => set([]), "Every section"));
    const keys = [...SK.ebileta.STANDS, "corner"];
    if (list.some((s) => standKey(s.label) === "other")) keys.push("other");
    for (const k of keys) {
      const here = list.filter((s) => standKey(s.label) === k);
      const b = ui.button(STAND_LABEL[k], on.has(k) ? "on" : "", () => {
        const next = new Set(on);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        set(next);
      });
      b.title = (k === "corner" ? `The corners: ${[...SK.ebileta.CORNERS].join(", ")}\n` : k === "other" ? "Sections with no stand letter\n" : `Stand ${k}, corners left out\n`) +
        (here.length ? `Here: ${here.map((s) => s.label).join(", ")}` : "No section here") + "\nClick again to take it off; several can be on";
      if (!here.length) b.classList.add("none");
      box.append(b);
    }
    return box;
  }

  /* ---------------- the stage (docs/plans/listing-score.md 7) ---------- *
   * The event this page is linked to: Tracked, Listed, Holding (yours alone),
   * Under review, or Passed — set here for the whole team on a hand-made one. */

  /* -> { listed, holding } as you see them: the team's live viagogo listings
   * on it (yours too), your purchases on it */
  /* the stage's facts, as the app works them out (SK.events.stageFactsOf):
   * the team's viagogo listings (teammates' here, yours added: team_prices
   * holds both), your own listings on any market, your lots */
  function stageFacts(ev) {
    const me = state && state.auth && state.auth.userId;
    const own = ((state && state.listings) || []).filter((l) => l.userId === me)
      .map((l) => ({ market: l.market || "viagogo", eventKey: l.eventKey, vgEventId: l.vgEventId, status: l.status || "" }));
    return SK.events.stageFactsOf(ev, {
      teamPrices: ((state && state.teamPrices) || []).concat(own.filter((l) => l.market === "viagogo")),
      listings: own,
      purchases: (state && state.purchases) || [],
    });
  }

  function stageNow() {
    const E = SK.events;
    const ev = E && E.laneOf && signedIn() ? linkedEvent() : null;
    if (!ev) return null;
    const facts = stageFacts(ev);
    return { ev, lane: E.laneOf(ev, facts), pinned: E.pinnedOf(ev, facts) };
  }

  function stageLine() {
    const st = stageNow();
    if (!st) return null;
    const line = ui.el("div", "dr-stage-line");
    line.append(ui.el("span", "m", "Stage: "), ui.el("b", "lane-" + st.lane, SK.events.laneLabel(st.lane)));
    /* the event is known: its buy page (the ticket site's event page, or a hand-made event's ticket link) */
    if (st.ev.url) {
      const a = ui.el("a", "dr-buy", st.ev.site ? `Buy on ${st.ev.siteLabel || siteLabel(st.ev.site)} ↗` : "Buy tickets ↗");
      a.href = st.ev.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.title = `#${st.ev.num} ${st.ev.title}: where its tickets are sold`;
      line.append(ui.el("span", "spacer"), a);
    }
    if (st.ev.site) return line; // a tracked event is never Passed
    const b = ui.button(st.pinned ? "Undo passed" : "Passed", "mini", () => setPassed(st.ev, !st.pinned, b),
      st.pinned ? "Back to the stage the team sees"
        : "Passed, for the whole team: it stays so until a team listing appears or goes, or the event gets tracked");
    line.append(b);
    return line;
  }

  async function setPassed(ev, passed, btn) {
    if (btn) btn.disabled = true;
    try {
      await ui.send("setStagePin", { eventKey: ev.key, passed });
      note(passed ? `#${ev.num} ${ev.title} is Passed, for the whole team.` : `#${ev.num} ${ev.title} is no longer Passed.`);
      await refresh();
    } catch (e) {
      note(e.message, true);
    }
    if (btn) btn.disabled = false;
    lastBodySig = null;
    render();
  }

  /* ---------------- the prices panel (docs/plans/listing-score.md 6, 15.3)
   * Every section with listings, its box holding the price the score uses
   * (this PC's, the team's, else the automatic one) and its known prices as
   * labels: click one, type, or paste a list. Use here keeps on this PC, for
   * this viagogo event (ui.vgPrices, until the day after the event), the
   * boxes that differ from the team's and the automatic price; the score
   * uses them at once. Save for team, on an event with a ticket site, keeps
   * the changed boxes for the whole team per viagogo section (the site's
   * prices and the price list stay as they are); a box put back to the
   * automatic price drops the team's. On a hand-made event, or with no event
   * (a hand-made one made from the page), the prices go on the team's price
   * list. Never onto a guessed event without the pairing question. */

  let vgPrices = {}; // viagogo event id -> { currency, prices: { label: amount }, until }
  let pricesOpen = false;
  const pricesTyped = new Map(); // section label -> what is typed, kept across redraws
  let pricesPaste = "";
  let pricesUnknown = null; // { missing: [name], priced: [name] } from the last Fill
  let pricesCur = ""; // the currency picked in the panel
  let pricesAsk = null; // { step: "pair" | "link" | "move", key, num, title, text }
  let pricesBusy = false;

  /* the ones whose event is not over */
  function keptPrices(all) {
    const now = Date.now();
    return Object.fromEntries(Object.entries(all || {}).filter(([, x]) => x && x.prices && !(x.until && x.until < now)));
  }
  const hereNow = () => {
    const x = eventId && vgPrices[eventId];
    return x && x.prices && !(x.until && x.until < Date.now()) ? x : null;
  };
  function hereFace(s) {
    const x = hereNow();
    const a = x ? Number(x.prices[s.label]) : 0;
    return a > 0 ? { amount: a, currency: x.currency, from: "here" } : null;
  }
  async function saveHere() {
    try {
      const { ui: u } = await chrome.storage.local.get("ui");
      await chrome.storage.local.set({ ui: Object.assign({}, u || {}, { vgPrices }) });
    } catch (e) {
      /* kept in memory for this page */
    }
  }
  /* kept until the day after the event, and at least a day (a page still
   * selling an event whose day has passed: postponed, or misread); 60 days
   * when its day is not known */
  function hereUntil(tracked) {
    const start = (tracked && tracked.startsAt) || Date.parse(info.start || "") || 0;
    return start > 0 ? Math.max(start, Date.now()) + 864e5 : Date.now() + 60 * 864e5;
  }

  function openPrices() {
    pricesOpen = true;
    pricesAsk = null;
    lastBodySig = null;
    render();
    const b = app.querySelector(".dr-body");
    if (b) b.scrollTop = 0;
  }
  function closePrices() {
    pricesOpen = false;
    pricesAsk = null;
    lastBodySig = null;
    render();
  }

  /* every section with listings, priced or not: its price can change here */
  function pricesRows() {
    if (!curScore) return [];
    return Object.values(store.sections)
      .filter((s) => {
        const x = curScore.sections[s.key];
        return x && x.listings > 0;
      })
      .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  }

  /* a price in the panel's currency, as a box holds it: converted at the
   * day's rate when it is in another one; null with no rate */
  const WHOLE_CUR = ["ALL", "RSD", "JPY", "HUF", "ISK", "KRW"];
  function inPanel(p, cur) {
    if (!p || !(Number(p.amount) > 0)) return null;
    if (!p.currency || p.currency === cur) return Number(p.amount);
    const n = F.convert(Number(p.amount), p.currency, cur, fxRates());
    if (!(n > 0)) return null;
    return WHOLE_CUR.includes(cur) ? Math.round(n) : Math.round(n * 100) / 100;
  }
  /* a box's amount is that price (null: no price) */
  const samePrice = (amount, p, cur) => {
    const n = p ? inPanel(p, cur) : null;
    return amount === null || n === null ? amount === n : Math.abs(amount - n) < 0.005;
  };

  /* the venue this page names, when Seat Tracker has it */
  function pageVenue() {
    const venues = (state && state.venues) || [];
    if (!SK.events || !venues.length) return null;
    const d = SK.events.draftFromViagogo({ name: info.name, start: info.start, venue: info.venue, vgEventId: eventId, url: pageLink() }, venues);
    return d.venueId ? venues.find((v) => v.id === d.venueId) || null : null;
  }

  /* picked; else what is kept here; else the event's face-value currency, its
   * price list's, its venue's country's; else EUR */
  function pricesCurrency(tracked) {
    const ok = (c) => !!c && P.CURRENCIES.includes(c);
    if (ok(pricesCur)) return pricesCur;
    const x = hereNow();
    if (x && ok(x.currency)) return x.currency;
    if (tracked && ok(tracked.faceCurrency)) return tracked.faceCurrency;
    if (tracked && tracked.site) return listCurrency(tracked);
    const venue = (tracked && tracked.venue) || pageVenue();
    return SC.currencyOfCountry(venue && venue.country);
  }

  /* what a section's box holds: typed, else the price the score uses, in the panel's currency */
  function boxOf(s, tracked) {
    if (pricesTyped.has(s.label)) return pricesTyped.get(s.label);
    const n = inPanel(faceForScore(s, tracked), pricesCurrency(tracked));
    return n === null ? "" : String(n);
  }
  /* -> { cur, boxes: [{ s, typed, amount | null, face }], bad: [label] } (a box that is not a price) */
  function boxPrices(rows, tracked) {
    const cur = pricesCurrency(tracked);
    const boxes = [], bad = [];
    for (const s of rows) {
      const raw = String(boxOf(s, tracked)).trim();
      const n = raw ? SC.parseAmount(raw) : null;
      if (raw && !(n > 0)) { bad.push(s.label); continue; }
      boxes.push({ s, typed: pricesTyped.has(s.label), amount: n > 0 ? Math.round(n * 100) / 100 : null, face: faceForScore(s, tracked) });
    }
    return { cur, boxes, bad };
  }
  /* what the whole team scores a section with when no one has picked a
   * price: the event's dearest (a face-value code is this PC's alone) */
  const teamAutoOf = (s, tracked) => SC.sectionFace(eventPrices(s, tracked), null);
  /* the boxes Save for team sends: those typed or clicked, and the prices
   * kept on this PC; amount null drops the team's (back to automatic) */
  function teamChanges(boxes, tracked) {
    const out = [];
    for (const b of boxes) {
      if (b.typed) {
        const back = b.amount === null || samePrice(b.amount, teamAutoOf(b.s, tracked), pricesCurrency(tracked));
        if (back) { if (teamFace(b.s, tracked)) out.push({ label: b.s.label, amount: null }); }
        else out.push({ label: b.s.label, amount: b.amount });
      } else if (b.face && b.face.from === "here") out.push({ label: b.s.label, amount: b.amount });
    }
    return out;
  }

  function fillPrices(rows) {
    const { prices, unknown } = SC.parsePriceList(pricesPaste, rows.map((s) => s.label));
    for (const p of prices) pricesTyped.set(p.label, String(p.amount));
    const onPage = new Set(Object.values(store.sections).map((s) => U.normKey(s.label)));
    pricesUnknown = {
      missing: unknown.filter((n) => !onPage.has(U.normKey(n))),
      idle: unknown.filter((n) => onPage.has(U.normKey(n))),
    };
    lastBodySig = null;
    render();
  }

  function useHere(rows, tracked) {
    const { cur, boxes, bad } = boxPrices(rows, tracked);
    if (bad.length) return note(`Not a price: ${bad.join(", ")}.`, true);
    const was = hereNow();
    const keep = {};
    /* a section not in the rows now (no listings in this scan) keeps its price */
    if (was) for (const [k, v] of Object.entries(was.prices)) {
      if (rows.some((s) => s.label === k)) continue;
      const n = inPanel({ amount: v, currency: was.currency }, cur);
      if (n) keep[k] = n;
    }
    /* only what differs from the team's price, else the automatic one: a box
       put back to it keeps nothing here */
    let n = 0;
    for (const b of boxes) {
      if (b.amount === null || samePrice(b.amount, teamFace(b.s, tracked) || faceForScore(b.s, tracked, "picked"), cur)) continue;
      keep[b.s.label] = b.amount;
      n++;
    }
    if (Object.keys(keep).length) vgPrices[eventId] = { currency: cur, prices: keep, until: hereUntil(tracked) };
    else delete vgPrices[eventId];
    saveHere();
    pricesTyped.clear();
    note(n
      ? `${U.plural(n, "price")} kept on this PC for this event: the score uses ${n === 1 ? "it" : "them"} now.`
      : "No price is kept on this PC for this event now.");
    lastBodySig = null;
    render();
  }

  /* Save for team. step: "start" (the button), "yes" (it is the guessed
   * event: link it, then save), "new" (a hand-made event from the page).
   * opts: { key, confirmed } */
  async function pricesGo(step, rows, tracked, opts) {
    const E = SK.events;
    opts = opts || {};
    const { boxes, bad } = boxPrices(rows, tracked);
    if (bad.length) return note(`Not a price: ${bad.join(", ")}.`, true);
    /* on the event's price list: what differs from what the team has, at a price */
    const prices = teamChanges(boxes, tracked).filter((p) => p.amount > 0);
    const faces = teamChanges(boxes, tracked);
    if (!faces.length) return note("Nothing changed: type or pick a price first.", true);
    const linked = linkedEvent();
    /* prices never go onto a guessed event without the answer */
    if (step === "start" && !linked && tracked) {
      pricesAsk = { step: "pair", key: tracked.key, num: tracked.num, title: tracked.title };
      lastBodySig = null;
      render();
      return;
    }
    const currency = pricesCurrency(tracked);
    pricesBusy = true;
    lastBodySig = null;
    render();
    try {
      let msg = null;
      if (linked) msg = { eventKey: linked.key };
      else if (step === "yes") {
        const ev = (state.events || []).find((e) => e.key === opts.key);
        if (!ev) throw new Error("That event no longer exists.");
        const d = E.formOf(ev);
        if (!d.viagogo.some((x) => E.parseLink(x, "viagogo").id === eventId)) d.viagogo.push(pageLink());
        const out = await ui.send("updateEventInfo", { key: ev.key, fields: E.formFields(d), confirmed: !!opts.confirmed });
        if (out && out.confirm) pricesAsk = { step: "link", key: ev.key, text: out.text };
        else msg = { eventKey: ev.key };
      } else {
        const d = E.draftFromViagogo(
          { name: info.name, start: info.start, venue: info.venue, vgEventId: eventId, url: pageLink() },
          (state && state.venues) || [],
        );
        if (!d.venueId) {
          /* the one thing a new event needs and the page cannot say: the venue, in the form */
          pricesAsk = null;
          note("Seat Tracker does not have this page's venue yet: create the event with its venue, then save the prices.", true);
          openCreate();
        } else {
          d.faceCurrency = currency;
          msg = { eventKey: null, draft: E.formFields(d), confirmed: !!opts.confirmed };
        }
      }
      const target = msg && msg.eventKey ? (state.events || []).find((e) => e.key === msg.eventKey) : null;
      if (msg && target && target.site) {
        /* an event with a ticket site: the team's price per viagogo section */
        const out = await ui.send("saveViagogoFaces", { eventKey: msg.eventKey, vgEventId: eventId, currency, faces });
        facesSaved(out, faces);
      } else if (msg) {
        if (!prices.length) throw new Error("Type a price first.");
        const out = await ui.send("savePricesForTeam", Object.assign(msg, { vgEventId: eventId, currency, prices }));
        if (out && out.confirm) pricesAsk = { step: "move", text: out.text };
        else pricesSaved(out, prices);
      }
    } catch (e) {
      note(e.message, true);
    }
    pricesBusy = false;
    lastBodySig = null;
    render();
  }

  /* saved for the team: this PC's prices for those sections go, so the team's is the one used */
  function facesSaved(out, faces) {
    const x = hereNow();
    if (x) {
      for (const f of faces) delete x.prices[f.label];
      if (!Object.keys(x.prices).length) delete vgPrices[eventId];
      saveHere();
    }
    pricesTyped.clear();
    pricesPaste = "";
    pricesUnknown = null;
    pricesAsk = null;
    pricesOpen = false;
    const set = faces.filter((f) => f.amount > 0).length;
    const back = faces.length - set;
    const parts = [];
    if (set) parts.push(`${U.plural(set, "price")} saved for the team. Every PC scores ${set === 1 ? "its section" : "those sections"} with ${set === 1 ? "it" : "them"} now.`);
    if (back) parts.push(`${U.plural(back, "section")} back to the automatic price.`);
    note(out && out.changed === false ? "The team has these prices already." : parts.join(" "));
    refresh();
  }

  function pricesSaved(out, prices) {
    const unmatched = out.unmatched || [];
    const x = hereNow();
    if (x) {
      /* saved: no longer this PC's; a section the event has no sector for stays here */
      for (const p of prices) if (!unmatched.includes(p.label)) delete x.prices[p.label];
      if (!Object.keys(x.prices).length) delete vgPrices[eventId];
      saveHere();
    }
    pricesTyped.clear();
    pricesPaste = "";
    pricesUnknown = null;
    pricesAsk = null;
    pricesOpen = false;
    const parts = [`${U.plural(out.saved, "price")} saved for the team${out.created ? " on a new event made from this page" : ""}.`];
    if (out.added && out.added.length) parts.push(`Added to the venue: ${out.added.join(", ")}.`);
    if (unmatched.length) parts.push(`No sector on the event for ${unmatched.join(", ")}: not saved.`);
    note(parts.join(" "));
    refresh();
  }

  function pricesQuestion(rows, tracked) {
    const a = pricesAsk;
    const box = ui.el("div", "dr-prices-ask warn");
    const back = ui.button("Back", "ghost", () => { pricesAsk = null; lastBodySig = null; render(); });
    const go = (label, cls, fn, why) => {
      const b = ui.button(label, cls, fn, why);
      b.disabled = pricesBusy;
      return b;
    };
    if (a.step === "pair") {
      box.append(
        ui.el("span", null, `Is this page #${a.num} ${a.title}?`),
        go(`Yes, it's #${a.num} ${a.title}`, "primary", () => pricesGo("yes", rows, tracked, { key: a.key }),
          "Adds this page as a viagogo link of that event, then saves the prices on it"),
        go("No, a new event", "", () => pricesGo("new", rows, tracked), "A new event made from this page, with these prices"),
        back,
      );
    } else if (a.step === "link") {
      box.append(ui.el("span", null, a.text), go("Link and save", "primary", () => pricesGo("yes", rows, tracked, { key: a.key, confirmed: true })), back);
    } else {
      box.append(ui.el("span", null, a.text), go("Create and save", "primary", () => pricesGo("new", rows, tracked, { confirmed: true })), back);
    }
    return box;
  }

  /* where a row's price comes from, in a few words */
  function pricesWhy(f, typed) {
    if (typed) return "changed, not kept yet";
    if (!f) return "no price";
    if (f.from === "here") return "kept on this PC";
    if (f.from === "team") return "the team's";
    return f.split ? "the dearest" : "automatic";
  }

  function pricesPanel(tracked) {
    const rows = pricesRows();
    const box = ui.el("div", "dr-prices-panel");
    const head = ui.el("div", "dr-prices-head");
    const curNow = pricesCurrency(tracked);
    const team = !!(tracked && tracked.site);
    head.append(
      ui.el("b", null, rows.length ? `Face values for ${U.plural(rows.length, "section")}` : "No section has listings"),
      ui.el("span", "m", "What the ticket site sells one ticket for: the score uses the price in each box. Click a known price, or type one."),
      ui.el("span", "spacer"),
    );
    const cur = ui.el("select", "dr-prices-cur");
    cur.setAttribute("aria-label", "Currency of these prices");
    for (const c of P.CURRENCIES) {
      const o = ui.el("option", null, c);
      o.value = c;
      o.selected = c === curNow;
      cur.append(o);
    }
    /* the boxes not typed in follow the currency, converted */
    cur.addEventListener("change", () => { pricesCur = cur.value; lastBodySig = null; render(); });
    head.append(cur, ui.button("✕", "ghost icon", () => closePrices(), "Close"));
    box.append(head);

    const ul = ui.el("ul", "dr-prices-list");
    for (const s of rows) {
      const li = ui.el("li", "dr-prices-row");
      const f = faceForScore(s, tracked);
      const input = ui.el("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.placeholder = "price";
      input.value = boxOf(s, tracked);
      input.setAttribute("aria-label", `Face value of ${s.label}`);
      input.addEventListener("input", () => pricesTyped.set(s.label, input.value));
      /* the prices the section is known to have, as labels: one click puts it in the box */
      const labels = ui.el("span", "dr-prices-labels");
      const inBox = SC.parseAmount(input.value);
      for (const p of (f && f.prices) || []) {
        const n = inPanel(p, curNow);
        const on = n !== null && inBox > 0 && Math.abs(n - inBox) < 0.005;
        labels.append(ui.button(faceMoney(p.amount, p.currency), "mini dr-price-label" + (on ? " on" : ""), () => {
          if (n === null) return note(`No exchange rate today for ${p.currency}.`, true);
          pricesTyped.set(s.label, String(n));
          lastBodySig = null;
          render();
        }, p.currency === curNow ? `Use ${faceMoney(p.amount, p.currency)} for ${s.label}` : `Use ${faceMoney(p.amount, p.currency)} for ${s.label}: ${n === null ? "no rate today" : `${n} ${curNow} at today's rate`}`));
      }
      const x = curScore.sections[s.key];
      li.append(ui.el("b", null, s.label), input, labels,
        ui.el("span", "m dr-prices-why", `${U.plural(x.listings, "listing")} · ${pricesWhy(f, pricesTyped.has(s.label))}`));
      ul.append(li);
    }
    box.append(ul);

    const paste = ui.el("div", "dr-prices-pastebox");
    const ta = ui.el("textarea", "dr-prices-paste");
    ta.rows = 2;
    ta.placeholder = "Or paste a list: A 30, B 45, VIP 120";
    ta.value = pricesPaste;
    ta.setAttribute("aria-label", "A list of section prices");
    ta.addEventListener("input", () => { pricesPaste = ta.value; });
    paste.append(ta, ui.button("Fill", "mini", () => fillPrices(rows), "Put each pasted price in its section's box"));
    box.append(paste);
    if (pricesUnknown && (pricesUnknown.missing.length || pricesUnknown.idle.length)) {
      const why = [];
      if (pricesUnknown.missing.length) why.push(`Not on this page: ${pricesUnknown.missing.join(", ")}`);
      if (pricesUnknown.idle.length) why.push(`No listings in this scan: ${pricesUnknown.idle.join(", ")}`);
      box.append(ui.el("div", "m dr-prices-unknown", why.join(" · ")));
    }

    if (pricesAsk) box.append(pricesQuestion(rows, tracked));
    else if (rows.length) {
      const act = ui.el("div", "dr-prices-actions");
      act.append(ui.button("Use here", "", () => useHere(rows, tracked),
        "Keep the prices that differ from the team's and the automatic ones on this PC, for this viagogo event, until the day after it: the score uses them at once"));
      if (signedIn()) {
        const b = ui.button(pricesBusy ? "Saving…" : "Save for team", "primary", () => pricesGo("start", rows, tracked),
          team ? "Keep the changed prices for the whole team, per viagogo section, on the event this page is: every PC scores with them. The site's prices and the price list stay as they are; a box put back to the automatic price drops the team's"
            : "Put these prices on the team's price list, on the event this page is");
        b.disabled = pricesBusy;
        act.append(b);
      }
      box.append(act);
    }
    return box;
  }

  /* By price, "No price" on a page no event tracks: the way to the panel */
  function noPriceHint(sections) {
    const box = ui.el("div", "dr-noprice");
    const head = ui.el("div", "dr-noprice-head");
    head.append(
      ui.el("b", null, `${U.plural(sections.length, "section")} without a face value`),
      ui.el("span", "spacer"),
      ui.button("Add prices", "mini", () => openPrices(), "Face values for these sections: kept on this PC, or saved for the team"),
    );
    box.append(head);
    return box;
  }

  /* ---------------- prices for the "No price" sections --------------- *
   * A price typed here goes on the tracked event's price list — the team's,
   * the one the app's Price list shows. A section eBileta took off the
   * event page (before removed sectors were kept) is saved back on the
   * event first, so it can carry a price and a request. */

  const priceDrafts = new Map(); // section key -> what is typed, kept across redraws
  let priceBusy = "";

  function listCurrency(tracked) {
    if (view.priceCur && P.CURRENCIES.includes(view.priceCur)) return view.priceCur;
    const typed = tracked.sectors.find((x) => x.price && x.price.source === "list");
    if (typed) return typed.price.currency;
    const site = SK.sites && SK.sites[tracked.site];
    if (site && site.priceCurrency) return site.priceCurrency;
    /* Posttick sells each event in its own currency (the event's sign: € or $) */
    if (tracked.site === "posttick") return P.currencyOf(tracked.currency) || "EUR";
    return ({ ebileta: "ALL", efinity: "RSD" })[tracked.site] || "ALL";
  }

  async function putPrice(s, tracked, sector, keeps) {
    const raw = String(priceDrafts.get(s.key) || "").replace(",", ".").trim();
    const amount = raw ? Number(raw) : 0;
    if (raw && !(amount > 0)) { note(`"${raw}" is not a price.`, true); return; }
    if (sector && !amount) { note("Type a price first.", true); return; }
    const currency = listCurrency(tracked);
    priceBusy = s.key;
    lastBodySig = null;
    render();
    try {
      if (sector) {
        await ui.send("setSectorPrice", { eventKey: tracked.key, sectorId: sector.id, amount, currency });
        note(`${s.label}: ${money(amount, currency)} is on [${tracked.num}]'s price list.`);
      } else if (keeps) {
        const r = await ui.send("keepViagogoSector", { eventKey: tracked.key, label: s.label, amount, currency });
        const how = r.how === "twin" ? "with its id from another event in the stadium" : r.how === "guessed" ? "under a stand-in id (no event here knows its real one)" : "";
        note(`${r.code} is back on [${tracked.num}] as a removed sector${how ? " " + how : ""}${r.price ? `, at ${money(r.price.amount, r.price.currency)}` : ""}.`);
      }
      priceDrafts.delete(s.key);
    } catch (e) {
      note(e.message, true);
    }
    priceBusy = "";
    lastBodySig = null;
    await refresh();
  }

  function noPricePanel(sections, tracked) {
    const box = ui.el("div", "dr-noprice");
    const site = SK.sites && SK.sites[tracked.site];
    const keeps = !!(site && site.keepSectors);
    const head = ui.el("div", "dr-noprice-head");
    head.append(
      ui.el("b", null, `${U.plural(sections.length, "section")} without a sector price`),
      ui.el("span", "m", `A price set here goes on [${tracked.num}] ${tracked.title}'s price list, shared with the team (the app's Price list).`),
      ui.el("span", "spacer"),
    );
    const cur = ui.el("select", "dr-noprice-cur");
    cur.setAttribute("aria-label", "Currency of the prices typed here");
    for (const c of P.CURRENCIES) {
      const o = ui.el("option", null, c);
      o.value = c;
      o.selected = c === listCurrency(tracked);
      cur.append(o);
    }
    cur.addEventListener("change", () => { view.priceCur = cur.value; saveView(); });
    head.append(cur, ui.button("Add prices", "mini", () => openPrices(), "The prices panel: paste a list, keep prices on this PC, or save them for the team"));
    box.append(head);

    const ul = ui.el("ul", "dr-noprice-list");
    for (const s of sections.slice().sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }))) {
      const r = VG.sectorFor(tracked, s.label, MARKET);
      const sector = ["matched", "remembered"].includes(r.how) ? tracked.sectors.find((x) => x.code === r.code) || null : null;
      const li = ui.el("li");
      li.append(ui.el("b", null, s.label));
      const gone = sector && sector.meta && sector.meta.gone;
      const code = SK.ebileta ? SK.ebileta.stadiumCode(s.label) : s.label;
      const canKeep = !sector && keeps && /[A-Z]/i.test(code);
      li.append(ui.el("span", "m", sector
        ? `${sector.code === s.label ? "sector" : "sector " + sector.code}${gone ? ` · removed from ${tracked.siteLabel || "the site"}${sector.meta.saved ? ", saved by hand" : ""}` : ""}`
        : canKeep ? `not on the event — ${tracked.siteLabel || "the site"} removed it` : "no sector matched on the event"));
      li.append(ui.el("span", "m", U.plural(M.summarize(s).listings, "listing")));
      if (sector || canKeep) {
        const input = ui.el("input");
        input.type = "text";
        input.inputMode = "decimal";
        input.placeholder = "price";
        input.value = priceDrafts.get(s.key) || "";
        input.setAttribute("aria-label", `Price for ${s.label}`);
        input.addEventListener("input", () => priceDrafts.set(s.key, input.value));
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); putPrice(s, tracked, sector, keeps); } });
        const go = ui.button(priceBusy === s.key ? "Saving…" : sector ? "Set price" : "Save section", sector ? "mini primary" : "mini", () => putPrice(s, tracked, sector, keeps),
          sector ? `Put this price on the price list for ${sector.code}`
            : `Put ${code} back on [${tracked.num}] as a removed sector — with the price, when one is typed`);
        go.disabled = !!priceBusy;
        li.append(input, go);
      }
      ul.append(li);
    }
    box.append(ul);
    return box;
  }

  /* the price list: only the sections at one sector price */
  function priceChips(groups) {
    const box = ui.el("div", "dr-qty dr-groups");
    const curs = [...new Set(groups.filter((g) => g.amount > 0).map((g) => g.currency))];
    const unit = (c) => (c === "ALL" ? "L" : c);
    box.append(ui.el("span", "m", curs.length === 1 ? `Sector price · ${unit(curs[0])}` : "Sector price"));
    const pick = (amount) => {
      view.price = amount;
      saveView();
      render();
    };
    const on = groups.some((g) => g.amount === view.price) ? view.price : 0;
    box.append(ui.button("All", on ? "" : "on", () => pick(0), "Every section"));
    const { colorOf } = F.tiers(groups.filter((g) => g.amount > 0).map((g) => g.amount));
    for (const g of groups) {
      const n = M.byPrice(g.sections, view.qty).length;
      const b = ui.button("", on === g.amount ? "on" : "", () => pick(g.amount));
      const dot = ui.el("span", "tier-dot");
      dot.style.background = g.amount > 0 ? colorOf(g.amount) : F.NO_PRICE;
      b.append(dot, g.amount > 0 ? g.amount.toLocaleString("en") + (curs.length > 1 ? ` ${unit(g.currency)}` : "") : "No price");
      b.title = [
        `${U.plural(g.sections.length, "section")}: ${g.sections.map((s) => s.label).join(", ")}`,
        `${U.plural(n, "listing")}${view.qty ? ` that ${M.qtyWords(view.qty)}` : ""}`,
      ].join("\n");
      if (!n) b.classList.add("none");
      box.append(b);
    }
    return box;
  }

  /* every listing, all sections together, cheapest first */
  function priceTable(found) {
    const wrap = ui.el("div", "dr-table-wrap");
    const t = ui.el("table", "dr-table dr-prices");
    const head = ui.el("tr");
    for (const [h, why] of [
      ["#", "Place in this list"],
      ["Price", ON_SH ? "StubHub's price for one ticket, without fees" : "viagogo's display price for one ticket"],
      ON_SH ? null : ["×", "Its sell price (after the margin and viagogo's cut) over the section's face value, in its score's colour"],
      ["Section", ""],
      ["Row", ""],
      ["Tickets", "How many a buyer can take: \"1–10 together\" is any number from 1 to 10"],
      ["Details", "What viagogo says about the listing"],
    ].filter(Boolean)) {
      const th = ui.el("th", null, h);
      if (why) th.title = why;
      head.append(th);
    }
    const thead = ui.el("thead");
    thead.append(head);
    const tbody = ui.el("tbody");
    found.forEach((r, i) => {
      const tr = ui.el("tr", "lst" + (r.mine ? " mine" : r.maybe ? " maybe" : ""));
      const qty = r.qtyMax
        ? r.qtyMin && r.qtyMin !== r.qtyMax ? `${r.qtyMin}–${r.qtyMax} together` : `${r.qtyMax}`
        : "?";
      const details = [r.mine ? "yours" : r.maybe ? "possibly yours" : "", ...(r.features || []), ...(r.tags || [])].filter(Boolean).join(" · ");
      const cells = [
        [String(i + 1), "n"],
        [price(r.price), "n price"],
        [r.label, "sec-name"],
        [r.row || "—", ""],
        [qty, "n"],
        [details, "details"],
      ];
      for (const [text, cls] of cells) tr.append(ui.el("td", cls, text));
      if (!ON_SH) tr.insertBefore(multEl("td", r), tr.children[2]);
      if (r.was) tr.children[1].title = `was ${price(r.was)}`;
      tbody.append(tr);
    });
    t.append(thead, tbody);
    wrap.append(t);
    return wrap;
  }

  function controls(onSearch, t, all) {
    const box = ui.el("div", "dr-controls");
    box.append(layoutToggle());
    const search = ui.searchInput(
      view.q,
      (v) => {
        view.q = v;
        onSearch();
      },
      {
        placeholder: "Search a section, e.g. E105",
        label: "Search the scanned sections by name or listing ID",
      },
    );
    search.classList.add("dr-search");
    box.append(search);
    box.append(
      ui.checkbox("Only sections with my listings", view.onlyMine, (v) => {
        view.onlyMine = v;
        saveView();
        render();
      }),
    );
    box.append(
      ui.checkbox("Only instant download", view.instant, (v) => {
        view.instant = v;
        saveView();
        render();
      }),
    );
    box.lastElementChild.title = "Listings viagogo marks Instant Download, and yours whose request is Bought";
    if (view.instant && t && all) box.append(instantCount(t, all));
    const sort = ui.el("select");
    sort.id = "sk-vg-sort";
    for (const [value, label] of [
      ["section", "Sort: section"],
      ["gap", "Sort: biggest gap"],
      ["cheapest", "Sort: cheapest"],
      ["listings", "Sort: most listings"],
      ON_SH ? null : ["score", "Sort: best score"],
    ].filter(Boolean)) {
      const o = ui.el("option", null, label);
      o.value = value;
      o.selected = view.sort === value;
      sort.append(o);
    }
    sort.addEventListener("change", () => {
      view.sort = sort.value;
      saveView();
      render();
    });
    if (view.layout !== "price") box.append(sort);
    return box;
  }

  /* A signature of what the body would show right now. Rebuilt only when
   * this changes — in particular NOT on every "Show more" click while a scan
   * runs (the store, and so this signature, only changes once the scan
   * finishes): the table stays exactly as it is, scroll position and all,
   * so nothing in it moves or loses your place while a scan is going. */
  let lastBodySig = null;

  function bodySig(t, tracked) {
    const tp = (state && state.teamPrices) || [];
    return JSON.stringify([
      !!scanning,
      tp.length,
      tp.reduce((n, x) => Math.max(n, x.seenAt || 0), 0),
      view.open,
      t.sections,
      t.listings,
      t.oldest,
      view.onlyMine,
      view.layout,
      view.qty,
      view.price,
      view.instant,
      view.instant ? boughtIds() : null,
      view.sort,
      view.minScore,
      view.closed,
      view.tab,
      view.stands,
      view.diffKind,
      view.diffOnly,
      saved.map((x) => x.id + (Array.isArray(x.rows) ? "+" : "")),
      diffPick,
      diffAll,
      rowsProblem,
      pageLayout ? pageLayout.sig : "",
      saved.map((x) => x.by || ""),
      [...diffOpen],
      priceBusy,
      store.scan ? store.scan.at : 0,
      faceOpen,
      [...expanded],
      [...faceExpanded],
      tracked ? tracked.key : null,
      tracked ? tracked.sectors.map((x) => (x.price ? `${x.price.amount} ${x.price.currency}` : "")) : null,
      faceLink() ? [faceLink().at, faceLink().map] : null,
      state && state.fx ? state.fx.day : null,
      lastSalesHere(tracked).map((x) => x.id),
      lastSaleScanSig(),
      /* the Sections tab: the names, the picker, the venue question; and the bar's warning */
      tracked && tracked.names ? tracked.names.map((n) => [n.id, n.codes, n.how, n.eventKey]) : null,
      view.tab === "sections" ? [nameEdit && [nameEdit.market, nameEdit.key], venueAsk, namesBusy] : null,
      /* the other platform's stored scans, and which of them is shown */
      [other.id, other.list.map((x) => x.dbId), Object.keys(other.full), other.problem, view.plat, view.chOther],
      state && state.fxDays ? Object.keys(state.fxDays).length : 0,
      /* the listing score: its settings, its open breakdown, where prices came from, stored summaries */
      state && state.settings ? state.settings.vgScore : null,
      scoreWhy,
      tracked ? tracked.sectors.map((x) => (x.price ? x.price.source : "")) : null,
      saved.map((x) => (x.summary ? 1 : 0)),
      ((state && state.listings) || []).filter((l) => String(l.vgEventId || "") === String(eventId)).map((l) => [l.id, l.price]),
      /* the prices panel: open, its question, busy, the last Fill, the prices kept on this PC */
      pricesOpen,
      pricesAsk,
      pricesBusy,
      pricesUnknown,
      hereNow(),
      /* the stage of the event this page is linked to */
      (() => { const st = stageNow(); return st ? [st.ev.key, st.lane, st.pinned] : null; })(),
    ]);
  }

  /* this event's place in the last-sales scan, as the Last sales tab shows it */
  function lastSaleScanSig() {
    const x = state && state.lastSaleScan;
    if (!x || view.tab !== "sales") return null;
    return [x.every, x.here, x.holder, x.blockedUntil, x.pausedUntil, (x.list || []).find((y) => y.vgEventId === eventId) || null];
  }

  function render() {
    if (!ui.alive()) return shutdown();
    if (!state || !eventId || !store) return;
    if (!SK.settings.panelOn(state.settings, MARKET, "event")) {
      unmount();
      return;
    }
    mount();
    ui.applyTheme(app, state.settings.theme);
    app.classList.toggle("open", view.open);
    app.style.setProperty("--dr-h", `${view.open ? view.height : 48}px`);

    /* signed out, with a scan handed over: your listings are the rows it
     * recognised, and every count below — header included — uses them */
    const cmp = signedOutView() ? compareHere() : null;
    const match = cmp && Object.keys(store.sections).length
      ? M.matchSignedOut(cmp, allRows(), confirms, !!(store.scan && store.scan.complete)) : null;
    /* everything scanned, then what the instant-download filter leaves of it */
    const scanned = viewStore(match);
    const shown = view.instant ? M.onlyInstant(scanned, boughtMine) : scanned;
    const all = view.instant ? M.totals(scanned) : null;
    const t = M.totals(shown);
    const tracked = state.auth && state.auth.signedIn ? trackedEvent() : null;
    curScore = store.scan ? scoreNow(tracked) : null;

    /* top: grip, bar (with the live scan progress) and notice — cheap to
     * rebuild every time, so this always shows the latest without touching
     * the body below it */
    let top = app.querySelector(".dr-top");
    if (!top) {
      top = ui.el("div", "dr-top");
      app.prepend(top);
    }
    top.textContent = "";
    const grip = ui.el("div", "dr-grip");
    grip.title = "Drag to resize";
    grip.addEventListener("pointerdown", startResize);
    top.append(grip, bar(t, tracked));
    /* the same box every time, so what is typed in it survives a redraw */
    if (pasteOpen) top.append(pasteEl || (pasteEl = pasteBox()));
    else pasteEl = null;
    /* Pick sectors…: the checklist (D7) */
    if (pickOpen && view.open && tracked) top.append(pickEl || (pickEl = pickBox(tracked)));
    else if (!tracked) {
      pickOpen = false;
      pickEl = null;
    }
    /* no event has this viagogo (StubHub) event: create one from the page, or add it
     * to the event the guess finds (plan 2.7) */
    if (view.open && signedIn() && SK.events && eventId && !linkedEvent()) {
      if (createDraft) top.append(createEl || (createEl = createBox()));
      else if (linkHidden !== eventId || linkAsk) top.append(linkPanel(tracked));
    } else if (createDraft && linkedEvent()) {
      createDraft = null;
      createEl = null;
    }
    if (featuresOpen && view.open && tracked) top.append(featuresBox(tracked));
    else if (!tracked) featuresOpen = false;
    if (autoOpen && view.open && tracked) top.append(autoBox(tracked));
    else if (!tracked) autoOpen = false;
    if (notice && Date.now() - notice.at < 8000)
      top.append(
        ui.el("div", "dr-notice" + (notice.isError ? " err" : ""), notice.text),
      );

    if (!view.open) {
      const oldBody = app.querySelector(".dr-body");
      if (oldBody) oldBody.remove();
      lastBodySig = null;
      return;
    }

    const sig = bodySig(t, tracked) + JSON.stringify([cmp ? cmp.at : 0, confirms]);
    if (sig === lastBodySig && app.querySelector(".dr-body")) return;
    lastBodySig = sig;

    const oldBody = app.querySelector(".dr-body");
    const scrollTop = oldBody ? oldBody.scrollTop : 0;
    const oldWrap = oldBody && oldBody.querySelector(".dr-table-wrap");
    const scrollLeft = oldWrap ? oldWrap.scrollLeft : 0;
    /* a scan finishing must not take the search box away mid-word */
    const oldSearch = oldBody && oldBody.querySelector(".dr-search");
    const wasSearching =
      !!oldSearch && app.getRootNode().activeElement === oldSearch;
    if (oldBody) oldBody.remove();

    const body = ui.el("div", "dr-body");
    body.append(tabs());
    if (view.tab === "face") {
      const list = t.sections ? M.sectionsView(shown, { onlyMine: false, sort: view.sort }) : [];
      body.append(faceView(list));
    } else if (view.tab === "changes") {
      body.append(changesView(tracked));
    } else if (view.tab === "sales" && !ON_SH) {
      body.append(lastSalesView(tracked));
    } else if (view.tab === "sections") {
      body.append(sectionsView(tracked));
    } else {
    const stage = stageLine();
    if (stage) body.append(stage);
    const scoped = scopeLine();
    if (scoped) body.append(scoped);
    if (curScore && store.scan.complete) body.append(scoreBlock(curScore));
    if (pricesOpen && curScore && store.scan.complete && curScore.state !== "review") body.append(pricesPanel(tracked));
    /* F1-F3: this page's scan and the other platform's newest stored one, as one list */
    const oLatest = otherLatest();
    if (oLatest) body.append(platSwitch([["all", "All"], ["viagogo", "viagogo"], ["stubhub", "StubHub"]], view.plat, (v) => { view.plat = v; }));
    if (oLatest && view.plat !== MARKET) body.append(mergedView(shown, oLatest, tracked));
    else {
    if (cmp) body.append(comparePanel(cmp, match, allRows()));
    if (!t.sections && !(all && all.sections)) {
      body.append(
        ui.el(
          "p",
          "dr-empty",
          scanning
            ? "Loading every listing… sections appear here when the list is read."
            : ON_SH
              ? "Press Scan: it scrolls StubHub's list until everything in the scope (the select next to it) is loaded and sorts every listing into its section, at StubHub's price without fees in the event's currency. A scope of some sectors opens the page on them first. Refreshing the page clears what was read; stored scans stay."
              : 'Press Scan: it presses "Show more" until everything in the scope (the select next to it) is loaded and sorts every listing into its section. A scope of some sectors opens the page on them first. Refreshing the page clears what was read; stored scans stay.',
        ),
      );
    } else {
      const list = M.sectionsView(shown, {
        onlyMine: view.onlyMine,
        sort: view.sort,
        scoreOf: secScore,
      });
      const results = ui.el("div", "dr-results");
      const tableHost = ui.el("div", "dr-table-host");
      const chartHost = ui.el("div", "dr-chart-host");
      /* typing in the search box redraws only these two, so the drawer keeps
       * its place — and the caret keeps its own */
      const drawFound = () => {
        const matched = searchSections(list, view.q);
        /* eBileta's stands: a filter over the search, in both layouts */
        const stands = standsHere(matched, tracked);
        const inStands = stands ? matched.filter((s) => inStand(s.label)) : matched;
        /* the score filter: By section, a section's score; By price, each listing's own */
        const minScore = scoreFilter();
        const shown = minScore && view.layout !== "price" ? inStands.filter(passesSection) : inStands;
        tableHost.textContent = "";
        chartHost.textContent = "";
        if (stands) tableHost.append(standChips(matched));
        if (curScore && curScore.state === "scored" && view.layout !== "price") tableHost.append(scoreChips());
        if (minScore && !shown.length && inStands.length) {
          tableHost.append(ui.el("p", "dr-empty dr-noscore", `No section scores ${minScore}+ yet.`));
        } else if (shown.length) {
          if (view.q.trim() && shown.length !== list.length)
            tableHost.append(
              ui.el(
                "p",
                "dr-found",
                `${U.plural(shown.length, "section")} of ${list.length} match "${view.q.trim()}".`,
              ),
            );
          if (view.layout === "price") {
            const groups = sectorPrices(shown, tracked);
            const group = view.price ? groups.find((g) => g.amount === view.price) : null;
            const found = M.byPrice(group ? group.sections : shown, view.qty).filter(passesListing);
            tableHost.append(qtyChips(found));
            if (curScore && curScore.state === "scored") tableHost.append(scoreChips());
            if (groups.length) tableHost.append(priceChips(groups));
            if (group && group.amount === -1) tableHost.append(tracked ? noPricePanel(group.sections, tracked) : noPriceHint(group.sections));
            if (found.length) tableHost.append(priceTable(found));
            else if (minScore) tableHost.append(ui.el("p", "dr-empty dr-noscore", `No listing scores ${minScore}+ yet.`));
            else tableHost.append(ui.el("p", "dr-empty", view.qty
              ? `No listing ${view.qty === "single" ? "is a single ticket" : view.qty === "over10" ? "sells more than 10 tickets" : `sells ${U.plural(view.qty, "ticket")}`}${view.instant ? " with instant download" : ""}${group ? " at this sector price" : ""}.`
              : group ? "No listing for sale at this sector price." : "No listing for sale here."));
          } else tableHost.append(table(shown, tracked));
        } else {
          tableHost.append(
            ui.el(
              "p",
              "dr-empty",
              matched.length
                ? "No scanned section is in the stands picked."
                : view.q.trim()
                ? `No scanned section matches "${view.q.trim()}".`
                : view.instant && !t.listings
                  ? "No listing here has instant download, and none of yours is bought."
                  : "None of the scanned sections has one of your listings.",
            ),
          );
        }
        const chart = overview(shown);
        if (chart) chartHost.append(chart);
      };
      results.append(controls(drawFound, t, all), tableHost);
      drawFound();
      if (!tracked && state.auth && state.auth.signedIn)
        results.append(
          ui.el(
            "p",
            "note",
            "Not one of your tracked events: eBileta seats are not shown.",
          ),
        );
      const stats = ui.el("div", "dr-stats");
      stats.append(tiles(t), chartHost);
      body.append(results, stats);
    }
    }
    }
    app.append(body);
    body.scrollTop = scrollTop;
    const newWrap = body.querySelector(".dr-table-wrap");
    if (newWrap) newWrap.scrollLeft = scrollLeft;
    const newSearch = body.querySelector(".dr-search");
    if (wasSearching && newSearch) {
      newSearch.focus();
      const end = newSearch.value.length;
      try {
        newSearch.setSelectionRange(end, end);
      } catch (e) {
        /* some browsers refuse this on type=search */
      }
    }
  }

  /* ---------------- resizing and remembered view ---------------------- */

  function startResize(e) {
    e.preventDefault();
    const move = (ev) => {
      view.height = Math.max(
        160,
        Math.min(
          Math.round(window.innerHeight * 0.85),
          window.innerHeight - ev.clientY,
        ),
      );
      if (app) app.style.setProperty("--dr-h", `${view.height}px`);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      saveView();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /* The height and the sorting are remembered; whether the drawer is open is
   * not. Every page starts with it closed, out of the way, until it is opened
   * by hand. */
  async function loadView() {
    try {
      const { ui: u } = await chrome.storage.local.get("ui");
      const saved = Object.assign({}, (u && u.vgDrawer) || {});
      delete saved.open;
      delete saved.q;
      Object.assign(view, saved);
    } catch (e) {
      /* defaults */
    }
    view.open = false;
    view.q = "";
  }

  async function saveView() {
    try {
      const { ui: u } = await chrome.storage.local.get("ui");
      const keep = Object.assign({}, view);
      delete keep.open;
      delete keep.q;
      await chrome.storage.local.set({
        ui: Object.assign({}, u || {}, { vgDrawer: keep }),
      });
    } catch (e) {
      /* cosmetic */
    }
  }

  /* ---------------- state and following the page ---------------------- */

  async function refresh() {
    if (!ui.alive()) return shutdown();
    try {
      state = await ui.send("state", {});
    } catch (e) {
      return;
    }
    if (signedIn() && SK.events) fillAddress();
    render();
    syncOther();
  }

  let lastHref = "",
    timer = null,
    refreshTimer = null,
    stopped = false;

  function follow() {
    if (stopped) return;
    if (!ui.alive()) return shutdown();
    if (location.href === lastHref) return;
    lastHref = location.href;
    hrefSince = Date.now();
    if (!PL.isEventPage(location)) {
      unmount();
      eventId = "";
      return;
    }
    if (PL.eventIdOf(location) !== eventId) loadEvent();
    render();
  }

  function shutdown() {
    stopped = true;
    if (scanning) scanning.stop = true;
    clearInterval(timer);
    unmount();
  }

  async function boot() {
    if (!PL.isEventPage(location)) return;
    loadEvent();
    /* StubHub: what the page loaded before this started, again */
    if (ON_SH) window.postMessage({ source: SH.SOURCE, kind: "ask" }, location.origin);
    await loadView();
    await loadFace();
    lastHref = location.href;
    await refresh();
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "local" || stopped) return;
        if (
          !Object.keys(changes).some(
            (k) => k !== "ui" && !k.startsWith("cache:"),
          )
        )
          return;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refresh, 300);
      });
    } catch (e) {
      /* extension context gone */
    }
    /* every second: the address (viagogo moves between events and filters
     * without loading a page), the page's layout (sent once read), a scan
     * a Scan's reload asked for (D29), and StubHub's robot page (E6: seen
     * by hand too, it pauses this PC's scheduled StubHub scans) */
    timer = setInterval(() => {
      follow();
      layoutTick();
      maybePending();
      if (ON_SH && !scanning && SH.isBotPage(document)) botSeen();
    }, 1000);
    /* a handed-over scan expires on its own: redraw so it leaves on time */
    setInterval(() => { if (!stopped && state && (state.compares || []).length) render(); }, 60000);
    window.addEventListener("popstate", () => setTimeout(follow, 50));
    layoutTick();
    /* a scheduled scan's tab: the service worker's job (runJob) */
    jobBoot();
  }

  boot();
})();
