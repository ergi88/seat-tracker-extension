# Configurable listing scans — implementation plan

Status: **approved, spike done, building (§8): steps 2–7 done.**
- 2026-12-08: decisions D1–D27 (§3).
- 2026-12-08, later: live checks of the platforms' sector IDs (§2.5) and decisions D28–D34 (§3b).
  **D28 replaces D2. D32 amends D20.** Sections 4–9 include all of them.
- 2026-12-08/09: the plan was approved and the spike was run (§7). 1b–1e pass, and 1c set the
  filter caps (T8).
- 2026-12-09/10: **1a passes, with two conditions** (T11, T12 in §3b), checked with a temporary
  probe in the extension (removed since). Both sites load their whole list in a background tab.
  The spike also found a StubHub reading bug, fixed on its own (§7).
- Build (§8), uncommitted:
  - 2026-12-10, step 2 done: `supabase/schema.sql` (stand on venue sections, Air Albania's stands
    filled once, `platform_layouts`, `platform_event_layouts`, `put_layout`, `vg_scans.scope` and
    `labels`, `save_vg_scan` with scopes, labels, 0 rows with a scope and `summary.outside`) and
    `tests/db/schema.test.mjs`. `put_layout` takes the sig itself (md5 of label and sections) and
    also answers `venue` (set / kept / none) and `venue_id`, for T6.
  - 2026-12-10, step 3 done: `core/layouts.js` (`SK.layouts`), `core/listscan.js` (`SK.listScan`),
    `readLayout` + `sectionStatsOf` in `core/stubhub.js`, `readLayout` + `mapNumberOf` +
    `selectedSectionsOf` + a list in `sectionUrl` in `core/viagogo.js`, `listScanMin` in
    `core/settings.js`, compact rows / scopes / overlap / coverage in `core/market.js`, and
    `tests/listscan.test.js` (25 tests). Differences from section 5.2:
    - `SK.listScan.resolve` takes one object `{ ev, venue, teamPrices, market, layout, setting }`
      (`setting`: the drawer's pick instead of the event's own) and also answers `problem` (T8's
      reason, from `SK.layouts.filterProblem`).
    - Archiving is per person, so `plan()` takes `opts.leftOut` (event keys) and the service worker
      decides which events to leave out (step 4). Cancelled events are skipped.
    - `sectionStatsOf` and `summary.outside` keep the section name as a 6th value
      (`[listings, tickets, min, med, max, name]`), so the app can show them without the layout.
    - `dayOf`: each section also has `covered` and `seen`; a scoped scan's point ends in `1`.
    - `selectedSectionOf` stays as it was; `selectedSectionsOf` reads every id.
    - `worthSaving` stays until step 7 checks the app's use of it.
    - Step 4 must add `scope` and `labels` to `VG_SCAN_LIST` in `bg/remote.js` (the list query
      leaves them out; `vgScanRows` uses `select=*` and already gets them).
    - Until step 7 runs `sync-core`, the app's shared copies are behind (its `--check` fails).
  - 2026-12-10, later: the owner added **D35** (only events scanned by hand at least once are
    scheduled) and **D36** (any stored scan can be deleted) (§3c). Steps 2 and 3 were amended for
    them: `vg_scan_enrolled`, `save_vg_scan` enrolling, `delete_vg_scan` for any scan, and
    `plan()` / `scheduleOf()`. (`SK.market.redelta` / `afterDelete` were left for step 4.)
  - 2026-12-10: **step 4 (service worker) done**, with two owner decisions taken while building it:
    - **One lease per site** (amends D19): `listscan:viagogo` and `listscan:stubhub`, so StubHub is
      scanned even when the PC doing viagogo has StubHub off. Each site still sees one event at a
      time from the team; a PC runs one scan at a time.
    - **A "resets the timer" flag on stored scans** (makes D23 team-wide): `vg_scans.resets`
      (default true; every older scan was of Everything). `save_vg_scan` sets it for a scheduled
      scan or a scan of Everything, and for a scan by hand only when the PC says it covered the
      event's whole scope (`p_scan.resets`). The "recent" refusal of a scheduled scan counts from
      the newest scan that reset the timer. New `vg_scan_resets(p_ids, p_market)` gives each
      page's newest such scan. DB tests added (step 2 amended).
    - New `bg/layouts.js` (`Layouts.put / get / forEvent / forVenue`, this PC's copy in
      `chrome.storage.local.layouts`, 60 layouts and 3000 events at most, refetched after 12 h;
      stops writing until restart when the tables aren't there) and `bg/listscan.js` (`ListScan`:
      30 s alarm, per-site lease, per-event lease, D35 enrolment and D23 marks read every 5 min,
      inactive muted tab in the last window, `listScanJob` / `listScanDone`, pacing with
      `listScanStep { act, marker }` / `{ end }` and the drawer answering `{ rows, done }`,
      failures: 25 min cap, page not asking within 3 min, tab closed or moved, no answer for
      60 s, bot page; `status(m, eventKey)`).
    - `bg/remote.js`: `putLayout`, `fetchLayout`, `eventLayout`, `venueLayouts`, `vgScanResets`,
      `enrolledPages`, `deleteVgScan(id, vgEventId, market, next, nextDelta)`; `VG_SCAN_LIST` adds
      `scope,resets` (not `labels`: they matter only with the rows, which `select=*` brings).
    - `background.js`: imports `core/stubhub.js` (the worker didn't load it), `core/layouts.js`,
      `core/listscan.js`, `bg/layouts.js`, `bg/listscan.js`; the alarm; messages `listScanJob`,
      `listScanDone`, `listScanStatus`, `setEventListScan`, `putLayout`, `layoutFor`,
      `venueLayouts`; `saveVgScan` no longer sends `replaceId`, works out `resets` for a scan by
      hand (`coversEventScope`) and tells `ListScan.stored` (timer, enrolment) at once;
      `deleteVgScan` works out `next` / `before` with `SK.market.afterDelete`, sends `redelta`,
      and retries once on `changed` / `not_newest`.
    - `bg/scandays.js`: `gate()` no longer refuses a scan by hand as recent. `compact()` already
      used the new `dayOf`, and now gets each scan's scope from the list.
    - `bg/events.js`: `setEventListScan(key, change)`.
    - Core: `SK.market.afterDelete` / `redelta`, `resets` in `scanToRow` / `scanFromRow`;
      `SK.events.venueRow` keeps each section's `stand`.
    - Tests: `tests/listscan-worker.test.js` (15), core tests for the flag and delete helpers,
      scandays' gate tests updated. 564 unit tests and the DB checks pass.
  - 2026-12-10: **step 5 (drawer) done**, in `content/sites/viagogo-event.js`:
    - A scope select next to Scan: the event's default, Everything, Sectors with listings, Tribunes
      with listings, Pick sectors… (a checklist grouped by stand, seeded from the team's listings:
      Scan these / Use for automatic scans), and "This page's N sections" when the address filters
      on map sectors alone (D32: scanned where it is). Signed out or on no event: Everything only.
    - A scoped scan by hand opens the filtered address (D28, D29) with a pending entry in
      `sessionStorage` (2 min); the reloaded page starts the scan by itself. Everything on a
      filtered page opens the clean address first. A filtered page with no list after 20 s opens the
      clean address and keeps the scope (T10). Rows outside the scope are dropped (viagogo pins
      your listings from other sections into a filtered list). StubHub scoped scans store
      `sectionStats` (D33). On StubHub with the fees on, Scan opens the address without them
      (`priceWithFees=false`, the clean address) and scans there; with another filter on too, it
      scans the page as it is and doesn't store it. StubHub's robot page is reported
      (`shBlocked`) on any page load, as before, not only in a scheduled tab.
    - Every complete scan by hand is stored (D11): Save scan, the "almost the same" question and
      the open-page scan by itself are gone. Not stored, with the reason in the note: a partial
      scan, other filters or StubHub's fees on (D20), signed out, no listing read. The bar says
      "Stored ✓". The event is claimed for the team (`vgScanGate`) only when the scan can be stored.
      The first stored scan by hand says "Automatic scans start from now." (D35).
    - × on every stored scan (D36); the confirm says when the next scan's changes are worked out
      again. Changes shows a scope chip per scan and says when scopes differ (compared on shared
      sections only). The Listings tab has a scope line (filtered, or loaded all X, kept N, why).
      The Sections tab warns about picked sectors with no section on this page.
    - An "Auto scans" box (D16): the event's scope and interval (team's, Off, every 1–24 h, saved
      with `setEventListScan`) and each platform page's state from `listScanStatus` (first scan by
      hand needed / next / due / failed / skipped).
    - The page's layout is sent with `putLayout` on every load, signed in (T1), at most 3 times.
    - Scheduled mode: on load the drawer asks `listScanJob`; with a job for its tab it waits for
      the list (60 s) or the bot page, resolves the scope again and reloads once when the page's
      layout is not the job's (`{ reload }`), then loads the list only on the worker's
      `listScanStep` messages (`chrome.runtime.onMessage`, no page timers: T12) and answers
      `{ rows, done }`; ends with `listScanDone` (stored, reason, listings, kept, loaded, filtered,
      noList, bot). StubHub steps scroll the list's boxes and dispatch `scroll` events (T11), also
      for a scan by hand.
    - `background.js` state: each event's `listScan` / `listScanEvery`, and `scopePrices` (every
      live team listing, own included, for Sectors with listings).
    - `core/listscan.js`: `inScope` falls back to names for a scope with no ids (T8); `NO_FILTER`
      has `no-list`. `bg/listscan.js`: T10 in the worker (a filtered job whose page showed no list
      marks the event `noList`; the next job loads everything and keeps the scope).
    - `manifest.json` and `bg/stubhub.js` `DRAWER_JS` load `core/layouts.js` and
      `core/listscan.js`; `content/drawer.css` has the new pieces.
    - Tests: `tests/listscan.test.js` (28), `tests/listscan-worker.test.js` (16, with T10), and
      both browser tests rewritten (stored every scan, delete any, scopes, Pick sectors, D32, the
      Auto scans box, `putLayout`, scheduled tabs on viagogo and StubHub). 565 unit tests, the DB
      checks and both browser tests pass (viagogo 243 checks, StubHub 48).
  - 2026-12-11: **step 6 (popup) done**:
    - The event ⋯ menu (`eventBlock`, and `handCard` for hand-made events), on events with a
      viagogo or StubHub page: "Listing scans: team default (…) / off / every hour … 24 h" and
      "Scan scope: Everything / Sectors with listings / Tribunes with listings / Pick sectors…",
      saved with `setEventListScan`. Pick sectors… opens a checklist under the event (grouped by
      stand; it starts from the event's own picks, else the sectors the team lists in), saved
      with Save; a "Sectors…" button reopens it while the scope is picked.
    - The event's line: "listings every hour · sectors with listings", "listings: scan once by
      hand to start" while no page of it is enrolled (D35), or "listings off".
    - The checklist is `ui.sectorChecklist` (`ui/components.js`); the drawer's Pick sectors uses
      it too.
    - A **Listing scans** section (after viagogo last sales): how often, then per site who scans
      (this PC, another PC by name, not this PC, or paused by the robot check, with Start again
      now), how many pages are due, how late the oldest is, and the next one; the scan running
      now; "Waiting: no Chrome window is open"; this PC's last 8 tries in words (stored n
      listings, filtered or loaded everything and why; not stored; skipped and why; failed).
    - Settings → Scanning: "Listing scans" (the team's `listScanMin`: off, every hour … 24 h) and
      a note. On-site panels: the switches now read "Take part in scheduled viagogo (StubHub)
      listing scans (opens a background tab)".
    - Worker: `status()` also answers `events` (each event with a viagogo or StubHub page, not
      cancelled: `every`, `own`, `scope`, `pages`, `state` of its pages together, `nextAt`) and
      `recent`. New `StubHub.unblock` and the `shUnblock` message (Start again now on StubHub).
    - `popup/popup.html` loads `core/layouts.js` and `core/listscan.js`.
    - **Moved to step 7:** the venue form's stand per section and Fill from viagogo / StubHub
      (D22, D31). The extension's venue form edits no sections (the app's venue sheet does), so
      both go there. **Left for step 8:** `core/help.js` still describes Save scan and the
      open-page scan.
    - Tests: `tests/listscan-worker.test.js` (17) and the popup browser test (scheduled listing
      scans section). 566 unit tests, the DB checks and
      both drawer browser tests pass; the popup test's 17 new checks pass. Its 4 viagogo last-sales
      checks fail as they did before this step (they expect a 24-hour clock; the test runs Chrome
      with `--lang=en-US`).
  - 2026-12-11: **step 7 (app) done**, in `seat-tracker-app`:
    - Sync: `core/layouts.js` and `core/listscan.js` added to `scripts/sync-core.mjs` and
      `src/lib/sk.js`; `npm run sync-core` copied the 26 files (manifest hashes LF, checked).
    - `shapes.js`: the stored-scan list also syncs `scope` and `resets`. `toEvent` and `toVenue`
      already kept `extra.listScan` and each section's `stand`. New `sectionsWithStands`: a venue
      save keeps each section's stand by its code (the lines editor gives code and name only), or
      takes the form's stands when it sends them.
    - `model.js`: each event's `listScan` (its setting, how often with the team's default, the
      scope's label, per page what a scan would read now through `SK.listScan.resolve` or why it
      reads nothing, how many sections have a stand, the newest stored scan).
    - `actions.js`: `setEventListScan` (as `bg/events.js`, into the event's `extra`),
      `listScanPages` (reads `vg_scan_enrolled`), `venueLayouts` (reads `platform_layouts`);
      `saveVenue` carries stands. The delete stays in `store.deleteVgScan`, now for any scan, with
      `afterDelete` / `redelta` and one retry like the background's `deleteStoredScan`; it patches
      the next scan's delta in the synced list (its `created_at` never moves, so no pull brings it).
    - Event page: an **Automatic scans** block on events with a viagogo or StubHub page: how often
      (team default, off, every hour … 24 h), what they read (Pick sectors… opens a checklist
      grouped by stand, with a search and a tick per stand), a note when Tribunes is picked and the
      venue has no stands, and per page what it reads now and whether it is on the schedule ("Not
      on the schedule yet: scan it once by hand in the extension to start").
    - Settings → Team → Scanning: "Listing scans every".
    - Venue sheet (`ui/VenueForm.svelte`): **Stands** (a stand per section, sorted by stand when
      opened, a datalist of the stands in use, "set one stand on N101-N107"), and **Fill from
      viagogo / StubHub** (D31): lists the venue's layouts, shows what it would add (and the stand
      of sections already there without one, from the zone names), nothing saved until Save; with
      none, the D31 sentence.
    - Stored scans page: × on every scan; a scope chip ("Sectors with listings (4)", its codes in
      the title); a note under Changes and the timeline when a scan read some sectors only. The
      empty-list and help texts now describe the schedule (no scan on open, no Save scan); the
      Market map's too.
    - Market map: StubHub's `summary.outside` figures colour the sectors its newest scan did not
      read (`vgview.outsideOf`, `marketMapOf(merged, outside)`), dashed, with "StubHub figures
      (outside its scan)" in the key and on a tapped section.
    - Demo: a team venue with stands, the event's viagogo link and setting (listed, every 2 h), a
      StubHub layout, an enrolled page, and the oldest stored scan scoped.
    - Tests: `tests/listscan.test.js` (8), the boundary test (never writes `vg_scan_enrolled`,
      `platform_layouts`, `platform_event_layouts`; never calls `put_layout`), and
      `tests/events.test.js` clears the demo event's new link where it expects none. 262 app tests
      pass; `npm run build` passes (its 3 warnings are older, in other files). Checked in the demo:
      the Event block and picker, the scans page, the venue form's Fill and stands, Settings and
      the Market map, with no console errors.
    - Noted, not changed: the timeline's "Since the scan before" row counts each pair of scans on
      what both read, so between two scans of everything it counts every section while the rows
      show only the overlap of all the ticked scans (core `compareScans`).

Target release: **extension 7.17.0 / core 3.9.0** (one version for all of it, no bumps per phase).
Repos: `seat-tracker-extension` (this one) and `seat-tracker-app`. Both change.

---

## 1. What we're changing and why

Today a full listing scan starts by itself when someone opens a viagogo (or StubHub) event page with
no filters. Every listing in the scan is stored. This has two problems:

- Events with 1000+ listings store far more than the price and ticket-count analysis needs.
- Scans only happen when someone opens the event, which is less often than the team needs.

The new behaviour:

1. Each event gets an **automatic scan scope**: Everything / Sectors with team listings / Tribunes
   with team listings / Picked sectors.
2. Automatic scans run **on a schedule** (every hour at most), like the last-sale scan does.
3. In the drawer, the Scan and Save scan buttons become a **scope dropdown plus a Scan button**.
4. **Every complete scan is stored**, whether it was manual or scheduled.
5. Scope and interval are **team settings**. Anyone can change them for any event. Nobody is
   notified of a change.
6. A scoped scan **opens the page filtered to its sectors** (viagogo `sections=`, StubHub `sid=`),
   so only those listings load. The platforms' sector IDs are stored **once per site layout**,
   never per event.
7. Stored listing rows get **slimmer**: nothing is repeated on every row that the scan already says
   once.
8. An event page joins the schedule **only after someone scans it by hand** (D35). Pages nobody
   has ever scanned are never opened by the scheduler.
9. **Any stored scan can be deleted** by anyone on the team, not only the newest (D36).

---

## 2. Current architecture (what exists today)

### 2.1 The listing scan (extension, content script)

- `content/sites/viagogo-event.js` is the drawer on every viagogo and StubHub event page.
  - `startScan(auto, gate)` (L303): waits for the list to settle, then `expandAll` presses viagogo's
    "Show more" (StubHub: scrolls its list) until everything is loaded, then reads the rows
    (`PL.readRows` → `SK.market.putAll`). It is **DOM-only**. Nothing fetches listings without an open
    tab.
  - `maybeAutoScan()` (L440): starts a scan when the page opens. Its conditions: the PC's switch
    `vgAutoScan`/`shAutoScan` is on, no viagogo filter is set, the tab is visible, there is no bot
    block, and once per page load. It asks the service worker for `vgScanGate` first.
  - `afterScan()` (L371) → `autoStore()` (L1812): stores the scan through `saveVgScan`, unless
    `SK.market.worthSaving` says almost nothing changed. In that case the event stays held for an
    hour.
  - `saveScan()` / `answerAsk()` / `storeByHand()` (L1853–1915): the manual Save scan, with its
    "almost nothing changed, store anyway?" and "replace latest or add new?" questions.
  - `bar()` (L2825): the bottom bar with **Scan / Scan again**, **Stop**, **Save scan**, Clear, Copy
    for compare, Features, Sell.
- `bg/scandays.js` → `ScanDays.gate()` allows one stored scan per event per hour for the team. It
  checks the newest stored scan (< 60 min) and the team lease `vgscan:<id>` / `shscan:<id>`.
  `hold()` keeps or releases that lease. `compact()` rolls days older than 168 h into
  `vg_scan_days`.
- `background.js` `saveVgScan` (L1475): `SK.market.scanToRow` → `Remote.saveVgScan` →
  `save_vg_scan` RPC. After that it runs `afterVgStore` (Features alerts: estimated sales, cheapest
  moved, not scanned lately) and `Names.afterStore` (section names).
- `core/market.js` (shared with the app): `snapshotOf`, `kindOf`, `scanSummary(scan, prev)`
  (per-section stats plus a delta against the previous scan of the same kind: gone, less, added,
  cheapest moved), `worthSaving`, `dayOf`, `compareScans`, `mergeSaved`.
- `supabase/schema.sql`: `vg_scans` (rows jsonb, summary jsonb, market, one row per market, event
  and time), `vg_scan_days`, and `save_vg_scan`. That RPC refuses incomplete scans and 0 rows, and
  answers `recent` to an automatic save within 50 min of the newest scan. No SQL function reads the
  fields inside `rows` (checked 2026-12-08; the one `r->>'currency'` is an old one-time backfill).

### 2.2 The last-sale scan (the model for the schedule)

- `bg/lastsalescan.js` → `LastSaleScan`. A 30 s alarm tick (`vg-lastsales`, set in `syncAlarms`,
  `background.js` L138) runs only on a PC whose device switch `lastSaleScan` is on. Only one PC works
  for the team at a time, through the team lease `vg-lastsales`.
- It picks the most overdue target (`SK.lastSales.nextTarget`) and waits 45–75 s between requests.
  A bot answer (403/429/DataDome) pauses all viagogo automation on the PC for 6 h
  (`noteVgBlocked`, `vgBlockedUntil`).
- Team timer: `lastSaleScanMin` in `team_settings.data` (TEAM_KEYS in `core/settings.js`). A
  per-event override or opt-in/out goes in `lastSaleEvents`. `status()` feeds the popup.

### 2.3 Event settings and team settings

- Team settings: one `team_settings.data` jsonb. `SK.settings.TEAM_KEYS` decides what is team, user
  or device. The app writes it in `actions.js saveSettings`. The extension writes it through
  `Remote.saveTeam`.
- Per-event settings live in the popup's event **⋯ menu** (`popup/popup.js eventBlock`, ~L575).
  Auto-check is the `events.auto_min` column (`setEventAutoMin`). Sector sweep is
  `events.extra.sweepMin` (`setEventSweepMin`, `bg/events.js` L459). The app already writes
  `events.extra` (`actions.js sweepDefault`).
- An event's viagogo and StubHub links are the `events.links` column, `[{ market, id, url }]`
  (`SK.events.vgIdsOf` / `shIdsOf`). Saving an event form rewrites the list with only those three
  fields.
- App: `Settings.svelte` → Team → Scanning (`autoMin`). `Event.svelte` shows the event and its
  stored scans (`ev.vgScans` / `ev.shScans`). `VgScans.svelte` with `lib/vgview.js` shows stored
  scans and their changes.

### 2.4 Sectors and tribunes

- An event has `events.sectors` (ticket-site codes such as `E101`) and an optional `venue_id`.
  `venues.sections` is a flat `[{ code, name }]`, checked by `check_venue()`.
- A platform's section names map to sectors through `section_names` (venue- or event-scoped) and
  `SK.names` (`resolve`, `match`, `sectorsIn`).
- **Tribunes are not modelled.** The only grouping is the drawer's stand chips for eBileta at
  Air Albania (`SK.ebileta.standOf`: N/E/S/V/W by the code's letter, plus the corners). The app's
  `lib/venues.js` drawings have no stand data. viagogo's own `zone` (ticketClasses) is on every row,
  but it isn't used as a tribune.
- Team listings with their section are visible to every member through the `team_prices` view
  (`section`, `sector_id`, `vg_event_id`, `sh_event_id`, `market`, `status`).

### 2.5 Platform sector IDs and layouts (checked live, 2026-12-08)

Since 2026-12-11 every layout section also carries its short name ("Section 104" → "104", a 4th
value in `platform_layouts.sections`): see [sector-short-names.md](sector-short-names.md).

Checked in the owner's signed-in Chrome on Backstreet Boys at Sphere (StubHub 107524102 and
107524103, viagogo 161889173 and 161889172: same tour, two days) and Eagles at Sphere (StubHub
107450173, viagogo 161551904: another show, another stage layout, same venue).

**1. Every section's ID is on the page when it loads.** No scan and no click is needed.
- StubHub: `__INITIAL_STATE__.event.venueConfig` holds:
  - the layout: `id` (1802335) and `description` ("Endstage Thrusts - Riser A-B, Level 100-400 -
    BST 2026")
  - `seatingZones[].seatingSections[]` (`id`, `name`): every section, including the ones with no
    listings (42 here)
  - `sectionZoneMetas`: each section's outline
- StubHub also gives `listings.sectionStats`: listings, tickets and min/median/max price for each
  section that has listings. It lists **every** such section even when the page is filtered (38 of
  38 with `sid=` set), and its prices match the rows' (Section 104: 500.40 in both).
- `core/stubhub.js readSections` already reads both.
- viagogo: the map SVG in the page holds every section (65 here):
  - each section is a `g[sprite-identifier="s<id>"]`, with its label in `<text>` and its zone in
    `[eid]`
  - the map file is `img.vggcdn.net/SvgV2/<layout>.svg` (887225 here)
  - `core/viagogo.js readSections` reads the SVG

**2. IDs belong to the layout, not to the event.**

| | StubHub | viagogo |
|---|---|---|
| Same tour, other day | all 42 IDs identical, same layout 1802335 | all 65 IDs identical |
| Same venue, other layout (Eagles) | layout 1810587: **every ID changed** (Section 104: 3322289 → 3329938), every zone ID too | map 887219: **the 39 shared sections kept their IDs** (104 = 1777116 in both), Floor 1–5 got their own; one zone ID changed (Level 300: 5172 → 17690) |

- The two sites never share an ID. Only the section name links them ("Section 104" on StubHub,
  "104" on viagogo).
- **Zone IDs are not stable**, even on viagogo. Nothing is keyed on them.

**3. Both URL filters take several sections at once.** One page load then reads only those
sections.
- viagogo `?sections=1777116,1777117,1777148` loaded only those three sections, plus the owner's own
  listing in 107 (viagogo pins your own listings into every filtered view).
- StubHub `?sid=3322289,3322290,3322310` loaded 78 listings, which is 19 + 29 + 30, the three
  sections' own counts. The state holds `query.data.sid` as a list.

**4. What the database keeps today.**
- Every stored scan row carries `k` (the platform section ID, or `name:<label>` when there is none)
  and `label` (the section name). Both are repeated on every row, and so are `currency`, `anon`,
  `mine` and `sold`.
- `section_names.platform_id` keeps one ID per (venue, market, name), and it is never overwritten
  once set. That is wrong for StubHub at a venue with more than one layout: Sphere's "Section 104"
  would keep 3322289 on an Eagles event. Today it is only shown and passed along. Nothing depends
  on it.

These findings are used by D28–D34 (§3b).

---

## 3. The owner's decisions (2026-12-08)

| # | Question | Decision |
|---|---|---|
| D1 | How scheduled scans run | **Background tab.** The PC holding the team lease opens the event page in an inactive tab. The drawer scans and stores it, and the tab closes. |
| D2 | How a scoped scan reads its sectors | **Replaced by D28.** (Was: load the full list and keep only the scope. That is now only D28's fallback.) |
| D3 | Which events are scheduled | **Upcoming, viagogo-linked**: every upcoming Seat Tracker event with a viagogo (or StubHub) link that is not archived and not over. **Narrowed by D35:** only pages scanned by hand at least once. |
| D4 | Platforms | **viagogo and StubHub.** StubHub only on PCs that turned StubHub on. |
| D5 | "My listings" | **The team's listings**: any member's live listing on the event (`team_prices`). |
| D6 | Tribunes | A new **stand field** on each venue section, set by the team. Air Albania is pre-filled from its letter rule. |
| D7 | The sector list for "Pick sectors" | **The event's or venue's sectors** (E101, …). Platform names reach them through the section-name mapping. |
| D8 | Scope when none is set | **Everything** (as today). |
| D9 | Interval | **A team default plus a per-event override** (like last-sale). Choices: off, 1, 2, 3, 6, 12, 24 h. |
| D10 | The scan that starts when a page opens | **Removed.** Opening a page never scans by itself. |
| D11 | Storage rules | **Store every complete scan.** Drop the "almost nothing changed" skip and the replace-or-add question. The Save scan button goes. Stopped or partly read scans are still not stored. |
| D12 | Empty scope | **Skip the scan and say why** ("nothing in scope"). |
| D13 | Drawer UI | **Dropdown plus a Scan button.** Options: Event default (shows which), Everything, Sectors with listings, Tribunes with listings, Pick sectors… (inline picker). Stop stays. |
| D14 | Comparing scans with different scopes | **Shared sectors only.** Sectors outside the overlap are neither "gone" nor "new". |
| D15 | Where the per-event setting is stored | **`events.extra`**, like `sweepMin`. |
| D16 | Where it can be edited | **The popup event ⋯ menu, the app's Event page, and the drawer.** |
| D17 | Which PCs run scheduled scans | **The per-PC switch** (reuses `vgAutoScan` / `shAutoScan`, on by default). One PC at a time for the team, through a lease. |
| D18 | Tab style | **An inactive tab** in the last-used window, closed when done. If no Chrome window is open, it waits for the next turn. |
| D19 | Pacing | **One event at a time** for the whole team, a random 60–120 s gap between events, and a 6 h pause after a bot check. |
| D20 | Filtered manual scans and untracked events | Scans with the user's own filters are **not stored** (as today), **except a filter on map sectors alone, which D32 stores as a picked scope**. An untracked viagogo event offers **only Everything** and is stored as today. |
| D21 | Daily rollup | **Kept, per sector.** Each sector's day figures come from the scans that covered it. |
| D22 | Where the stand can be edited | **The app's Venues page and the extension's venue form.** |
| D23 | Does a manual scan reset the timer | **Only if it covers the event's whole configured scope.** |
| D24 | Version | **7.17.0 / core 3.9.0.** |
| D25 | Team default interval | **Every 1 h.** |
| D26 | Stand format | **Free text per section.** Sections with the same name form one tribune. |
| D27 | More events due than fit in an hour | **A queue, most overdue first.** The status shows how far behind it is. |

---

## 3b. Decisions from the sector-ID checks (2026-12-08, later)

| # | Question | Decision |
|---|---|---|
| D28 | How a scoped scan loads its sectors (replaces D2) | **Filter by sector IDs.** The page opens filtered to the scope's sectors (viagogo `sections=a,b`, StubHub `sid=a,b`), so only those listings load. When an ID isn't known yet, that run loads everything, keeps the scope's rows (the old D2), and learns the IDs for next time. |
| D29 | A scoped scan started by hand in the drawer | **The page reloads with the sector filter**, then scans. It works the same as a scheduled scan. |
| D30 | Where the platform sector IDs live | **Per layout.** A new `platform_layouts` table holds one row per site layout with all its sections in compact form. A second small table says which layout each platform event uses. Nothing is copied per Seat Tracker event. |
| D31 | Layouts and venues | **A "Fill from viagogo / StubHub" button** in the venue form (app and extension). It adds the missing sections, with stands from StubHub's zone names ("Level 100"), all editable before Save. |
| D32 | A manual scan on a page filtered to map sectors (amends D20) | **Stored as a picked scope.** Other filters (price, quantity, ticket type) are still never stored. |
| D33 | StubHub's per-section summary | **Kept for the sections outside the scope** (listings, tickets, min, median, max: numbers only, no rows) on scoped StubHub scans. viagogo has nothing like it. |
| D34 | Stored listing rows | **Compact on write, expand on read.** The section name is stored once per scan; currency only when it differs from the scan's; false and empty fields are left out. Every reader gets today's row shape, and old scans read as before. |

Technical choices (made while planning; the owner can change them on review):

- **T1. Layouts are learned by any PC that opens an event page.** That is any viagogo or StubHub
  event page, tracked or not; StubHub only on PCs with StubHub on. A layout is written only when
  it is new or its section list changed (compared by a hash), and an event's layout only when it
  changes. An ordinary page load writes nothing.
- **T2. Event → layout is its own table, not a field on `events.links`.** There are three reasons:
  - a form save rewrites `links` as `{ market, id, url }` and would drop it
  - the drawer writing `links` could overwrite a teammate's edit made at the same moment
  - the table also covers untracked events
- **T3. viagogo's layout key** is the map number, read from the page itself (spike 1b). The page
  carries it in two places:
  - its preload links `link[href*="/svgnew/geojson/"]` (`.../geojson/e1/887225.geojson`)
  - its inline data `"svgMapUrl": ".../SvgV2/887225.svg"`

  If neither is there, the key is `h:` + a hash of the sorted section IDs, which still identifies
  a layout exactly.
- **T4. `section_names.platform_id` is frozen.** Nothing new is written to it and nothing reads it.
  The column stays until a later release so 7.16.0 PCs keep working. *Removed 2026-12-22:* the
  column and `map_section_name`'s `p_platform` are gone.
- **T5. The mapping chain** runs: platform section ID → (layout) → section name → (`section_names`,
  per venue) → sector code. Names are the same across layouts ("Section 104" in both Sphere
  layouts), so one venue's name mapping serves all its layouts.
- **T6. A layout new to a venue adds all its names to `section_names`** (matched by today's rules,
  through the existing `add_section_names`). Names can then be mapped before any scan, and the
  scheduler can turn every sector code into IDs.
- **T7. A scan's scope records `{ kind, codes, ids }`.** `ids` are the platform section IDs it
  covered, with no labels. Rows are keyed by the same IDs (`k`), so D14's overlap is exact.
- **T8. When a scan loads everything instead of filtering** (D28's fallback):
  - the event's layout isn't known yet
  - a scope sector has no platform section (its name isn't mapped; the status names the sectors)
  - the filter would hold more IDs than the site takes (spike 1c):
    - **viagogo: 300** (300 worked, 2,515-character address)
    - **StubHub: 100** (100 worked; 125, 150 and 200 gave an empty page)
  - the filter would hold more than 70 % of the layout's sections (no gain)
- **T10. A filtered page with no list is a failed scan, never "0 listings".** StubHub answers a
  filter that is too long with the map and no list, and gives no error (spike 1c). In that case
  its state has no `totalListings` and no `sectionStats`. A scoped scan is stored as 0 rows only
  when the page shows its count (StubHub `totalListings` = 0, viagogo's "Showing 0 of 0" or its
  empty-list message). Anything else fails, and the next run loads everything.
- **T9. Layouts are fetched when needed, never synced in bulk.** The extension fetches a layout per
  job and caches it by its hash. The app fetches a venue's layouts only when Fill is pressed.
- **T11. StubHub's list hears its scroll.** In a background tab Chrome runs no rendering steps, so
  setting `scrollTop` alone loads nothing (spike 1a: stuck at 20 of 1,261). After scrolling the
  list's boxes to their end, the drawer dispatches a `scroll` event on each box, on `window` and on
  `document`. In the spike that loaded every page it tried (26), at the speed of a tab in front.
  Telling StubHub's loader it is in view (IntersectionObserver) was never needed. It does no harm in
  a tab in front, so manual scans do it too.
- **T12. A scan in a background tab doesn't wait on the page's timers.** Chrome may stretch every
  timer in a hidden page to about a minute. In the spike, a StubHub tab loaded 23 pages in 73 s,
  then Chrome slowed it and it loaded 3 pages in 7 minutes. The viagogo tabs were never slowed,
  even after 6 minutes hidden, so this can't be predicted. In scheduled mode:
  - the service worker sets the pace. It sends the tab one `listScanStep` per "Show more" click or
    StubHub scroll, the next one 600 ms (plus up to 0.3 s) after the tab answers. Its own timers
    aren't slowed, and the messages keep it awake.
  - the tab sees new rows from events, not by polling: StubHub's page messages
    (`content/sites/stubhub-page.js`) and a MutationObserver on viagogo's list.
  - the "nothing grew" timeouts (8 s, then 6 s on StubHub) run in the service worker too.
  - manual scans run in a tab in front, so they keep today's loop.

---

## 3c. Decisions added during the build (2026-12-10)

| # | Question | Decision |
|---|---|---|
| D35 | Which events the schedule may open (narrows D3) | **Only platform event pages someone has scanned by hand.** A page nobody ever stored a scan of is never opened by the scheduler. Its first stored manual scan (any scope, map-filtered included) **enrols** it. Enrolment is **per platform page**: a manual viagogo scan enrols that viagogo page, and the event's StubHub page needs its own. Pages with stored scans or daily records from before 7.17.0 **count as scanned** and are enrolled once when the table is created. Deleting scans never un-enrols a page: setting the event's interval to Off stops it. |
| D36 | Deleting stored scans (was: only the newest) | **Any stored scan, by anyone on the team** (for now). The scan whose changes were measured against the deleted one gets its changes **recomputed in the same step**, against the scan before the deleted one. So a bad scan leaves no false sales in the daily records. When that earlier scan isn't stored any more, the next scan's changes are cleared. Daily records can't be deleted. |

Technical choices for D35/D36:
- **T13. Enrolment lives in its own table, `vg_scan_enrolled`**, keyed by (market, platform event
  id), not in `events.extra`. The extension and the app rewrite the whole `extra` from their mirror
  (`setEventSweepMin`), so a stale mirror could wipe a marker there. Only `save_vg_scan` writes the
  table: a scan stored with `p_auto = false` enrols its page in the same step. Untracked pages can
  be enrolled too: that is harmless, because the schedule only covers tracked events (D3), and it
  means a page scanned before it was tracked is ready once it is.
- **T14. Only the delta is recomputed.** The rest of a summary depends on its own scan only, and
  `summary.outside` can't be rebuilt (`sectionStats` isn't stored). The client (drawer or app)
  computes `SK.market.redelta(next, before)` from the two scans' rows. `delete_vg_scan` finds the
  dependent scan by `summary.delta.fromId`, checks it is the one the client saw, and writes the new
  delta with the delete.

---

## 4. How it will behave (for the README and help)

- Every upcoming event linked to viagogo or StubHub is scanned on a schedule: every hour by default
  (Settings → Team → "Listing scans every"). An event can have its own interval or be turned off.
- **An event page joins the schedule after its first scan by hand.** Until someone opens it, presses
  Scan and the scan is stored, the scheduler leaves it alone, and the popup, drawer and app say
  "Scan it once by hand to start automatic scans". This is per site: scanning the viagogo page
  doesn't start the StubHub page's scans. Events that already had stored scans before 7.17.0 are
  already in.
- **Any stored scan can be deleted** (× on each stored scan, in the drawer and the app), by anyone
  on the team. The scan after it then has its changes worked out again against the one before, so
  the daily estimated sales stay right. Deleting scans doesn't stop an event's automatic scans:
  set its interval to Off for that.
- One PC scans for the whole team, one event at a time. It opens the event page in a background tab,
  reads the list, stores the scan and closes the tab. Any PC with "Scan event pages by themselves"
  on can take a turn. Nothing runs while viagogo's bot check holds that PC back (6 h).
- Each event has a **scan scope** (event ⋯ menu, the app's Event page, or the drawer):
  - **Everything**: all sectors (the default).
  - **Sectors with listings**: only sectors where anyone on the team has a live listing.
  - **Tribunes with listings**: every sector in any tribune (venue stand) that holds a team listing.
  - **Picked sectors**: a list someone on the team chose.
- A scoped scan opens the page **filtered to its sectors**, so only their listings load. A sector
  whose viagogo/StubHub name isn't mapped yet can't be filtered: that scan loads the whole list,
  keeps only the scope, and the status says which sectors need mapping. A scope that comes out
  empty skips that turn and says why.
- In the drawer, pick a scope and press **Scan**. For anything but Everything the page reloads
  filtered first. Every complete scan is stored for the team. A manual scan that covers the event's
  whole scope counts as the scheduled one.
- Clicked sectors on the map and pressed Scan? That is stored as a scan of **those sectors**. Any
  other filter (price, quantity, ticket type) still means the scan isn't stored.
- Opening an event page no longer scans by itself. It does note the site's sector list (its
  "layout") for the team the first time it sees it.
- On StubHub, a scoped scan also keeps StubHub's own per-sector figures (listings, tickets, cheapest,
  median, dearest) for **every other sector**, so the whole venue stays on the Market map without
  storing those listings.
- Changes and estimated sales between two scans compare only the sectors both scans covered.
- In a venue's form, **Fill from viagogo / StubHub** adds the sections the site shows for that venue,
  with StubHub's levels as stands. Everything is editable before saving.

Worked example (from the brief). The team lists in sectors 101 and 102. Tribune A is 101–105 and
Tribune B is 201–205.
- Everything → 101–105 and 201–205 (no filter).
- Sectors with listings → 101, 102 (the page opens with only those two).
- Tribunes with listings → 101–105 (the page opens with those five).

---

## 5. Changes per repo

### 5.1 Database — `supabase/schema.sql` (extension only; idempotent, rerun before any PC updates)

1. **`venues.sections` gets an optional `stand`.** `check_venue()` accepts `{ code, name, stand? }`:
   `stand` is text of at most 40 characters, trimmed, and `''` is the same as missing.
2. **New `platform_layouts`** (D30), the team's:
   ```sql
   create table if not exists public.platform_layouts (
     market     text not null check (market in ('viagogo', 'stubhub')),
     layout_id  text not null,                -- StubHub venueConfig.id; viagogo map number or 'h:<hash>'
     venue_id   text references public.venues (id) on delete set null,
     label      text not null default '',     -- StubHub's description; '' on viagogo
     sections   jsonb not null,               -- [[id, name, zone]]; zone = StubHub zone name, '' on viagogo
     sig        text not null,                -- hash of sections: an unchanged page writes nothing
     updated_at timestamptz not null default now(),
     primary key (market, layout_id)
   );
   ```
   About 1–3 KB a layout, and a venue has a handful.
3. **New `platform_event_layouts`** (T2):
   ```sql
   create table if not exists public.platform_event_layouts (
     market     text not null,
     event_id   text not null,                -- the viagogo or StubHub event number
     layout_id  text not null,
     updated_at timestamptz not null default now(),
     primary key (market, event_id),
     foreign key (market, layout_id) references public.platform_layouts (market, layout_id) on delete cascade
   );
   ```
   About 80 B a platform event. 10,000 events is under 1 MB, so no cleanup is needed.
4. **New RPC `put_layout(p_market, p_event_id, p_layout jsonb, p_venue_id text default null)`**, for
   members only. It is the only writer of both tables; RLS lets members read them.
   - Checks:
     - market
     - layout id ≤ 40 characters
     - 1–3000 sections
     - section id of digits, ≤ 20
     - name ≤ 120
     - zone ≤ 60
   - Writes the layout only when it is new or its `sig` differs.
   - Sets `venue_id` only while it is null, and never moves it.
   - Writes the event's row only when its layout differs.
   - Answers `{ layout: 'new' | 'changed' | 'same', event: 'new' | 'changed' | 'same' }`.
5. **`vg_scans`** gets two nullable columns:
   - `scope jsonb`: `null` means Everything (all old scans); otherwise
     `{ kind: 'listed' | 'stands' | 'picked', codes: [...], ids: [...] }` (T7)
   - `labels jsonb`: `null` for old scans, whose rows carry their labels; otherwise
     `{ "<k>": "<section name>" }`, once per section in the scan (D34)
6. **`save_vg_scan`**:
   - Accepts and stores `scope` and `labels`, and checks their shape (≤ 3000 ids and codes, labels
     an object of strings ≤ 120).
   - Allows **0 rows when a scope is given**. A scoped scan where nobody sells in those sectors is
     real data. An unscoped scan still needs 1–5000.
   - `summary.outside` (D33), when present, must be an object of at most 3000 entries. The RPC checks
     only the shape, as it does for the rest of the summary.
   - `p_auto` is now set only by scheduled scans. The `recent` (< 50 min) race guard stays for
     scheduled scans only. Manual scans are never refused as `recent`.
   - `p_replace` is no longer sent by the extension. Keep the parameter so a 7.16.0 PC still works
     until it updates.
7. **`compact_vg_day` / `vg_scan_days.summary`**: the day summary is per section. For each section
   it carries how many scans covered it with rows, and how many with StubHub's figures only (built
   by `SK.market.dayOf`; the RPC only checks the shape).
8. Listing reads (`list_vg_scans` or whatever `Remote.listVgScans` calls) return `scope` and `labels`.
9. `section_names`: no table change (T4).
9a. **New `vg_scan_enrolled`** (D35, T13): `(market, vg_event_id)` primary key, `since` (the first
    manual scan's time), `user_id` (who stored it; null for the ones from before). The team reads
    it; only `save_vg_scan` writes it. Created once, and only then filled from every page that
    already has stored scans or daily records. A rerun of schema.sql never refills it.
    - `save_vg_scan` with `p_auto = false` adds the page (`on conflict do nothing`) and answers
      `enrolled: true` when it was new, so the drawer can say "this event now gets automatic scans".
9b. **`delete_vg_scan(p_id, p_next, p_next_delta)`** (D36, T14) replaces `delete_vg_scan(p_id)`:
    - any stored scan, by any member
    - the dependent scan is the one whose `summary.delta.fromId` is `p_id`. If it isn't `p_next`,
      nothing is deleted: `not_newest` when `p_next` is null (what a 7.16.0 PC knows), else
      `changed`. The client reads the list again.
    - in the same step, the dependent scan's `summary.delta` becomes `p_next_delta` (an object, or
      null when the scan before is gone)
    - a 7.16.0 PC's one-argument call on the newest scan still works
10. The PGlite test `tests/db/schema.test.mjs` covers:
    - stand accepted and too-long rejected
    - `put_layout`: new / same / changed, venue set once and never moved, an event moving to
      another layout, the limits
    - `save_vg_scan`: a scoped scan with 0 rows stored, an unscoped scan with 0 rows refused,
      compact rows with `labels` stored, a bad scope shape refused, scheduled `recent` still
      refused, a manual scan within 50 min stored
    - `vg_scan_enrolled`: a manual store enrols once, a scheduled one never, per market; old
      scans and days were enrolled at creation; members read, nobody writes straight
    - `delete_vg_scan`: an older scan deleted and its dependent delta replaced; `changed` /
      `not_newest` when the dependent scan isn't the one sent; the one-argument call on the newest

### 5.2 Extension — shared core (copied to the app by `npm run sync-core`)

- **New `core/layouts.js`** (pure, with the SK IIFE and `module.exports`; add it to the app's
  sync-core `FILES` and `src/lib/sk.js`). It is `SK.layouts`:
  - `clean(raw)` → `{ market, layoutId, label, sections: [[id, name, zone]] }`, sorted by id, and
    `sigOf(sections)`.
  - `idsFor(layout, codes, ev, names)` → `{ ids, missing }` (T5):
    - each sector code → the names mapped to it (`SK.names`, the event's venue or the event)
    - each name → the layout's sections with that name key
    - `missing`: the codes with no section (T8)
  - `idsForLabels(layout, labels)`: team listings whose section name isn't mapped are matched by
    their own label (§7 risk 8).
  - `fillVenue(venue, layout)` → the sections to add for D31: only the missing ones. The code comes
    from the platform name with its "Section/Block" words taken off (`SK.names` rules), and `stand`
    from the zone name. Existing sections are never changed.
  - `filterUrl(market, eventId, ids)` → the address to open:
    - viagogo `https://www.viagogo.com/E-<id>?quantity=0&sections=a,b`
    - StubHub `https://www.stubhub.ie/event/<id>/?priceWithFees=false&sid=a,b`
    - no ids → the clean, unfiltered address
    - one table entry per market, so another marketplace later is one more entry
  - `filterOf(market, loc)` → `{ ids, other }`: the section IDs this address filters on, and whether
    any other filter is on (D32). It builds on `SK.stubhub.listFilters` and viagogo's
    `selectedSectionOf`, which reads all the ids, not only the first.
- **`core/stubhub.js`**:
  - `readLayout(st)` → `{ layoutId: venueConfig.id, label: venueConfig.description, sections }`,
    from `seatingZones` (zone = the zone's name)
  - `sectionStatsOf(st)` → `{ <id>: [listings, tickets, min, med, max] }` for D33
- **`core/viagogo.js`**:
  - `readLayout(doc)` → `{ layoutId, label: '', sections }`, from the map SVG. `layoutId` comes from
    the page's preload links or its inline `svgMapUrl` (T3).
  - `sectionUrl` takes a list of sections.
- **New `core/listscan.js`** (pure; add it to `FILES` and `src/lib/sk.js`), `SK.listScan`:
  - `settingOf(ev, team)`: normalises `ev.extra.listScan = { scope, codes, every }` → `{ scope:
    'all' | 'listed' | 'stands' | 'picked', codes: [], every: null | 0 | minutes }`. `every: null`
    follows the team, 0 is off, and the minimum is 60.
  - `standsOf(ev, venue)`: section code → stand name, from `venue.sections[].stand`, matched to the
    event's sector codes by `norm_key`.
  - `resolve(ev, venue, teamPrices, names, market, layout)` → `{ codes, ids, missing, labels, why,
    filter }`:
    - `codes: null` means Everything
    - `why` is `'no-listings' | 'no-stands' | 'nothing-picked'` when the scope is empty
    - `filter: false` with a reason when T8 sends the scan to load everything
    - "Listed" uses the team's live listings on the event's ids for that market: their
      `sector_id`, else their `section` through `SK.names.resolve`, else their label in the
      layout
  - `inScope(row, scope)`: by the row's `k` against `scope.ids`. A row with no platform id
    (`name:` key) is matched by its label.
  - `plan(events, venues, lastStored, team, now)` → due items `[{ eventKey, market, platformId,
    dueAt, overdueBy }]`, most overdue first. It takes only events that are upcoming
    (`SK.events.isOver` is false), not archived, and have a viagogo or StubHub id (`vgIdsOf` /
    `shIdsOf`). Each (market, id) pair is its own item. **D35:** only pairs in `opts.enrolled`
    (a Set of `market:id`, from `vg_scan_enrolled`); no set means nothing is due.
  - `scheduleOf(ev, market, platformId, lastStored, team, enrolled, now)` → `{ state: 'off' |
    'first' | 'due' | 'later', at }` for the popup, drawer, status and app. `'first'`: waiting for
    its first scan by hand (D35).
  - `covers(scanScope, eventScope)`: for D23, by ids.
- **`core/settings.js`**:
  - Team key `listScanMin` (default 60; allowed 0, 60, 120, 180, 360, 720, 1440). Add it to
    TEAM_KEYS.
  - `vgAutoScan` / `shAutoScan` keep their keys. Their meaning becomes "this PC takes part in
    scheduled scans", and the labels change.
- **`core/market.js`**:
  - **Compact rows (D34).** `scanToRow` writes compact rows plus `labels` and `scope`.
    `scanFromRow` and a new `expandRows(rows, scan)` give back today's row shape: `label` from
    `labels`, `currency` from the scan, and the false/empty defaults. Old scans (`labels: null`)
    pass through unchanged.
    - A compact row leaves out:
      - `label` (it goes to `labels`)
      - `currency` when it equals the scan's
      - `anon`, `mine` and `sold` when false
      - `features` when empty
      - `qtyMin` and `qtyMax` when null
      - `row` when `''`
    - Keys keep their names: Postgres already compresses repeated keys, and the rows stay readable.
    - A typical row goes from about 180 B to about 110 B before compression.
  - `snapshotOf` carries `scope`.
  - `scanSummary(scan, prev)`:
    - the delta and "cheapest moved" count only sections inside **both** scopes (D14, by `ids`); a
      listing in a section outside the overlap is ignored, never "gone"
    - on a scoped StubHub scan, `summary.outside` holds StubHub's figures for the sections outside
      the scope (D33), never for sections in it
  - `diffScans` / `compareScans`: the same overlap rule. They return the overlap so the UI can say
    "compared 3 shared sectors".
  - `dayOf(scans)`: per section, `covered` (scans with its rows) and `seen` (StubHub figures only).
    Estimated sales come only from row coverage (D21).
  - `redelta(next, before)` (D36, T14): the delta `next` would have against `before`
    (`scanSummary(next, before).delta`), or null with no `before` or another kind.
    `afterDelete(list, id)` → `{ next, before }` from the event's stored list (no rows needed):
    `next` is the scan whose `summary.delta.fromId` is `id`, `before` the newest scan of `next`'s
    kind older than the deleted one. The caller fetches both scans' rows.
  - `worthSaving`: no longer called by the extension. Check its other users with
    `graphify affected "worthSaving()"` in both repos, and remove it only if nothing else uses it.
- **`core/help.js`**: the drawer, popup and venue-form help texts. (Extension only, not copied.)

### 5.3 Extension — service worker

- **New `bg/layouts.js` → `Layouts`**:
  - It caches layouts in `chrome.storage.local`:
    - `market:layoutId` → `{ sig, label, sections, venueId }`
    - `market:eventId` → `layoutId`
  - `forEvent(market, eventId)` reads the cache and fetches on a miss.
  - `put(msg)`, from the drawer, compares the `sig` with the cache. It calls `Remote.putLayout` only
    when they differ or the event's layout moved (T1).
  - When the answer is `layout: 'new'` at a venue, it adds the layout's names to `section_names`
    (T6, the existing `Names` path).
- **New `bg/listscan.js` → `ListScan`**, modelled on `LastSaleScan`:
  - A 30 s alarm `listscan`, set in `syncAlarms` when the user is signed in, `listScanMin` > 0 or any
    event has its own interval, and this PC's switch is on.
  - A team lease `listscan` (one PC at a time, D17/D19), plus the existing per-event lease
    `vgscan:<id>` / `shscan:<id>` while an event is being scanned. The per-event lease also stops a
    manual scan on another PC from colliding.
  - Each tick:
    - Skip if blocked (`vgBlockedUntil`, StubHub's block), paused, a job is running, or the gap
      hasn't passed.
    - Otherwise take the first due item from `SK.listScan.plan` (with `enrolled` from
      `Remote.enrolledPages`, refreshed with the mirror), get its layout from `Layouts`, and
      resolve the scope.
    - An empty scope is logged as skipped with `why`, and the event waits for its next turn (D12).
    - Otherwise build the address with `SK.layouts.filterUrl`: filtered (D28), or unfiltered when
      T8 says so.
  - Opening: `chrome.tabs.create({ url, active: false })`. If no window is open, wait for the next
    turn. Remember `{ tabId, job }` in `chrome.storage.session`.
  - The drawer in that tab asks `listScanJob` on boot. It gets `{ scope, codes, ids, layoutId,
    filtered, jobId }`, scans, stores with `auto: true`, and answers `listScanDone`. The SW then:
    - closes the tab
    - writes the log
    - releases the per-event lease
    - sets `nextAt` to now plus 60–120 s
  - While the drawer loads the list, the SW paces it with `listScanStep` messages and keeps the
    "nothing grew" timeouts (T12).
  - Timeouts and failures: a 25 min cap; the tab closed by the user or sent elsewhere; a bot page.
    Close the tab if it's still ours and log it. On a bot answer, call `noteVgBlocked`.
  - `status()` for the popup:
    - on/off, and which PC does it
    - the queue: next event, how many due, how far behind
    - the last result per event: stored n listings (filtered / loaded everything: why) / skipped:
      no listings in scope / failed: why
- **`bg/scandays.js`**: `gate()` no longer applies the 60-minute rule to manual scans. It keeps the
  per-event lease check (someone is scanning it right now) and the lease claim/hold. `compact()`
  uses the new `dayOf`.
- **`bg/events.js`**: `setEventListScan(key, change)` patches `events.extra.listScan`, the same way
  `setEventSweepMin` does. Unknown codes in a pick are dropped.
- **`bg/remote.js`**:
  - `putLayout`, `fetchLayout(market, layoutId)`, `eventLayout(market, eventId)`, and
    `venueLayouts(venueId)` (for the venue form)
  - `saveVgScan` sends the compact rows with `labels` and `scope`, and no `replaceId`; its answer's
    `enrolled` adds the page to the local enrolled set at once (D35)
  - `enrolledPages()` reads `vg_scan_enrolled` (D35)
  - `deleteVgScan(id, next, nextDelta)` calls the new `delete_vg_scan` (D36). The service worker
    works out `next` and `before` with `SK.market.afterDelete`, fetches their rows, sends
    `redelta`, and on `changed` reads the list again and retries once.
  - `listVgScans` / `vgScanRows` map `scope` and `labels` and expand the rows through
    `SK.market.scanFromRow`
  - the venue mapping passes `stand`
- **`background.js`**:
  - `importScripts('bg/layouts.js', 'bg/listscan.js')`, and the alarm in `syncAlarms`
  - messages:
    - `listScanJob`, `listScanDone` (drawer)
    - `putLayout`, `layoutFor` (drawer)
    - `setEventListScan`, `listScanStatus` (popup and drawer)
    - `venueLayouts` (venue form)
    - `saveVgScan`, which passes `scope`, `labels` and `auto`
  - after a manual store that `covers` the event's scope, the event's next-due time resets (D23)
- **`manifest.json`**: version 7.17.0. No new permission is expected: `tabs.create` and
  `tabs.remove` need none, and host permissions are already there. Confirm this in the spike (§7).

### 5.4 Extension — drawer (`content/sites/viagogo-event.js`, `content/drawer.css`)

- **Remove**:
  - `maybeAutoScan`, `gateNote` and the boot/visibility hooks that call them (D10)
  - `saveScan`, `answerAsk`, `storeByHand`, `askPanel`, `saveAsk`, `cannotSave` and the Save scan
    button (D11)
  - the `worthSaving` branch in `autoStore`
- **On every event page load** (tracked or not, T1): read the layout and send `putLayout` with the
  event number and the tracked event's venue.
  - StubHub: from the state.
  - viagogo: the SVG, plus the map number from the page's preload links or inline data (T3).
- **The bar** (`bar()`):
  - a scope `<select>`: "Event default: …", Everything, Sectors with listings, Tribunes with
    listings, Pick sectors…
  - a **Scan** button, and Stop while scanning
  - **Pick sectors…** opens an inline checklist of the event's sectors (D7), grouped by stand when
    stands exist
  - on an untracked event, the dropdown shows only Everything (D20)
- **Scan with a scope** (D29):
  1. Resolve the IDs from the page's own layout. No database call is needed: the layout is right
     there.
  2. Put `{ scope, ids, at }` in `sessionStorage`.
  3. Load `filterUrl`.
  4. After the reload, a pending scan that matches the address and is under 2 minutes old starts
     by itself, and is stored.
  - **Everything** on a filtered page first reloads the clean address.
  - When T8 says load everything, there's no reload: the full list is read and the scope kept.
- **Scan on a map-filtered page** (D32):
  - If the only filter is sectors (viagogo `sections`, StubHub `sid`), the scan is a picked scope:
    `ids` from the address, `codes` from their mapped names.
  - Any other filter → not stored, with the note saying why (D20).
- **`startScan(opts)`**: takes `{ scope, auto, jobId }` and loads what the page shows. The rows are
  then kept by `SK.listScan.inScope` before `snapshotOf`:
  - viagogo's pinned own listings from other sections are dropped
  - on a fallback load, everything outside the scope is dropped
- The Listings tab line reads like "Scope: sectors with listings (101, 102) · filtered · 37
  listings", or "· loaded all 1,204, kept 37".
- **StubHub scoped scans** add `sectionStatsOf` for the sections outside the scope (D33).
- **`afterScan`**: every complete scan is stored, except those with other filters (D11, D20, D32).
  Manual scans are sent with `auto: false`. Partial or stopped scans are not stored, and the note
  says why.
- **Scheduled mode**: on boot, `ui.send('listScanJob')`. If the job matches this tab and event:
  - When the page's layout isn't the job's, it sends `putLayout`, resolves the IDs again with the
    new layout, and reloads once. If they still don't resolve, it loads everything (T8).
  - It scans without waiting for visibility, stores, and reports `listScanDone` (success or
    failure).
  - It loads the list one `listScanStep` at a time, as the service worker paces it (T12). On
    StubHub each step also dispatches the scroll events (T11).
  - This is the only scan that starts without a click (besides D29's own reload).
- **Sections tab**: lists every name in the layout, not only the names seen in scans. Unmapped names
  that are in a scope are flagged: they make that event's scans load everything.
- **Event settings in the drawer** (D16): a small "Automatic scans" box (next to Features) with the
  scope and interval selects. It sends `setEventListScan` and shows the last and next scheduled scan
  from `listScanStatus`.
- **Changes tab**: scans with different scopes compare only their shared sectors, with a line naming
  the overlap. It says "No shared sectors" when there are none.
- The saved-scan list shows a scope chip on each stored scan.
- **Delete** (D36): × on **every** stored scan, not only the newest. The confirm names the scan
  and says the next scan's changes are worked out again.
- **Not enrolled yet** (D35): on a tracked event page with no manual scan stored, the Automatic
  scans box says "Scan it once by hand to start automatic scans". After the first store it says
  "Automatic scans start from now".

### 5.5 Extension — popup and UI

- **The event ⋯ menu** (`popup/popup.js eventBlock`, next to Auto-check and Sector sweep):
  - "Listing scans: team default (1 h) / off / every 1, 2, 3, 6, 12, 24 h"
  - "Scan scope: Everything / Sectors with listings / Tribunes with listings / Pick sectors…"
  - the sector picker, shared with the drawer and placed in `ui/components.js`
  - the event's sub-line shows "listings every 1 h · sectors with listings", or "listings: scan
    once by hand to start" while no page of the event is enrolled (D35)
  - hand-made events with a viagogo link get the same in `handCard`
- **Settings → Team**: "Listing scans every" (`listScanMin`). **Settings → On-site panels**: the
  switch is relabelled "Take part in scheduled listing scans (opens a background tab)".
- **A status panel** for the scheduler (like the last-sale one): which PC, the queue, how far behind
  it is, recent results with "filtered" or "loaded everything: 3 sectors not mapped", and a Resume
  button after a pause.
- **`ui/components.js venueForm`**:
  - a stand text field per section (D22); sections with the same stand group together
  - **Fill from viagogo / StubHub** (D31):
    - it lists the venue's layouts (site, StubHub's description or the map number, section count),
      fetched on click
    - it shows what it would add, and nothing is saved until Save
    - with no layout yet: "No viagogo or StubHub layout seen for this venue yet. Open one of its
      events on either site."

### 5.6 App (`seat-tracker-app`, under its own CLAUDE.md and graphify rules)

- `npm run sync-core`:
  - brings over the new `core/layouts.js` and `core/listscan.js` (add both to `FILES` and
    `src/lib/sk.js`)
  - brings over the changed `market.js`, `stubhub.js`, `viagogo.js`, `settings.js`, and `events.js`
    if touched
  - afterwards, rewrite the manifest hashes as LF (see the CRLF gotcha in the repo-linkage notes)
- `src/lib/shapes.js`:
  - `toEvent` keeps `extra.listScan`
  - the venue mapping keeps `section.stand`
  - the vg scan mapping keeps `scope` and `labels`, and **every place that reads scan rows goes
    through `SK.market.scanFromRow` / `expandRows`** (D34). Find them with `graphify affected` in
    the app before changing anything.
- `src/lib/model.js buildView`: each event's `listScan` (its setting, the resolved scope label and
  the last stored scan time), and `outside` figures on StubHub scans.
- `src/lib/actions.js`:
  - `setEventListScan(eventKey, change)` writes `events.extra.listScan` (`events` update is already
    within the write boundary)
  - `saveSettings({ listScanMin })` is already team
  - venue saves carry `stand`
  - `venueLayouts(venueId)` is a read of `platform_layouts`. The app never writes layouts.
- `src/routes/Event.svelte`: an "Automatic scans" block with scope, interval and the picker (D16),
  and per platform page whether it is enrolled (D35: "Scan it once by hand in the extension to
  start"). The app reads `vg_scan_enrolled`; it never writes it.
- Delete (D36): × on every stored scan in `VgScans.svelte`, through an `actions.js deleteVgScan`
  that does the same `afterDelete` / `redelta` as the extension. `delete_vg_scan` is an RPC, so
  `tests/boundary.test.js` needs it allowed if the app doesn't call it yet.
- `src/routes/Settings.svelte` → Team → Scanning: "Listing scans every".
- `src/routes/VenueSheet.svelte`: a stand field per section (D22) and **Fill from viagogo /
  StubHub** (D31), the same as the extension's.
- `src/routes/VgScans.svelte`, `src/lib/vgview.js`: a scope chip on each scan; comparisons and
  timelines use the shared-sector overlap (by ids).
- `src/routes/MapPage.svelte` Market mode: on StubHub, sectors outside a scan's scope take their
  colour from `summary.outside` (D33), marked "StubHub figures".
- `src/lib/demo.js`: give demo scans, venues and events scopes, stands, a layout and compact rows.
- `tests/boundary.test.js`: should need no change. `events` and `venues` updates are already
  allowed, and `put_layout` is extension-only. Verify that.

### 5.7 Docs

- Extension:
  - README: the drawer section, the team table, a **Scheduled scans** section, and a short **Sector
    IDs and layouts** section (§2.5 in plain words)
  - `core/help.js`
  - NOTIFICATIONS.md: Not scanned lately now follows the schedule
  - `docs/plans/team-scans.md`: a note that this plan supersedes its once-an-hour-on-open rule and
    the worth-saving skip
- App: README (stored scans, the Event page, Venues with Fill).

---

## 6. What happens to the existing open-event scan

It is **removed** (D10):
- `maybeAutoScan` and its gate call go.
- `vgAutoScan` / `shAutoScan` stay as keys but now mean "this PC takes part in scheduled scans".
- `ScanDays.gate`'s "stored in the last hour" rule no longer limits anyone. It only stopped the
  open-page scan, and manual scans are always stored now. The per-event lease stays, so two PCs
  never scan the same event at the same moment.
- A 7.16.0 PC that hasn't updated would keep scanning on open and storing full scans. It would also
  show blank section names on scans stored with compact rows (D34). Raise the team's required
  version to 7.17.0 right after release (Settings → PCs, `core/update.js`) so old PCs stop.

---

## 7. Edge cases and risks

**Spike first (risk 1).** Before building anything else, check these on real pages:

| # | Check | If it fails | Result (2026-12-08/09) |
|---|---|---|---|
| 1a | A full scan in an **inactive, hidden** tab: viagogo and StubHub, filtered (D28) and unfiltered, including a 1000+ listing event. Chrome batches timers in tabs hidden more than 5 minutes to once a minute and skips rendering steps (IntersectionObserver, requestAnimationFrame), which StubHub's infinite scroll may need. A filtered list is often short enough to need no scrolling at all. | Stop and bring the options back to the owner. Don't pick a workaround alone. | **Pass, with T11 and T12** (2026-12-09/10). viagogo loads in the background as fast as in front. StubHub needs scroll events by hand (T11). Chrome may slow a hidden tab's timers to a minute (T12). See the notes below the table. |
| 1b | The content script can read viagogo's layout number. | Use the hash key (T3). No owner decision needed. | **Pass, and simpler than planned.** The number is in the page itself: preload links `.../svgnew/geojson/e1/<n>.geojson` and inline data `"svgMapUrl": ".../SvgV2/<n>.svg"`. No resource list needed (T3). |
| 1c | A filter with 100+ section IDs works on both sites. | Lower T8's cap to what works. | **viagogo: pass at 300** (Super Bowl LXI, 531 sections: 101 of 128 listings, every card inside the filter). **StubHub: 100 works, 125 and more fail silently** (Super Bowl LXI, 256 sections: 100 IDs gave 20 listings, exactly StubHub's own per-section counts; 125, 150 and 200 gave a map with no list and no error). Caps in T8; silent failure handled by T10. |
| 1d | StubHub's `sectionStats` follow `priceWithFees=false` and the rows' currency. | Bring D33 back to the owner. | **Pass.** Fees off, Section 104's cheapest is 383.00 in both the stats and the rows (500.40 with fees on). Same currency (USD). All 38 stats kept with `sid` set. |
| 1e | `https://www.stubhub.ie/event/<id>/?priceWithFees=false&sid=…` keeps its query through StubHub's redirect to the full address. | Open the link's saved full address instead. | **Pass.** It redirected to the full address and kept `priceWithFees=false` and all three `sid`s (78 listings). |

**How 1a was checked.** First with Claude in Chrome, which couldn't settle it:
- **The test browser can't fake a background tab.** Every tab that Claude in Chrome works in reports
  `visibilityState: 'visible'` and has focus, even with another tab in front. So it can't
  reproduce what `chrome.tabs.create({ active: false })` does.
- **viagogo started throttling the test session.** After about 20 viagogo page loads in half an
  hour, it showed "Sorry, it looks like something went wrong" once. Then "Show more" stopped
  adding listings: the `?page=2` POST answered 200 with nothing new, even for a real mouse click.
  This was no bot-check page, but the testing stopped there so it wouldn't become one.

Then with a temporary probe in the extension (owner's go-ahead; removed after the check). The
service worker opened the event in a real inactive tab, and the drawer loaded the list as a Scan
does and reported counts, timings and visibility to the SW console. Nothing was stored. Run on the
owner's PC:
- **viagogo, in the background:** Buccaneers at Ravens (E-160417577, 682 listings): 68 "Show more"
  pages in 214 s. Run again after the tab first sat hidden for 6 minutes: 204 s. Timers stayed near
  1 s. The 198-listing Backstreet Boys page took 55 s. No viagogo event had 1000+ listings, so the
  6-minute wait stood in for "hidden more than 5 minutes".
- **viagogo stops short of its own total.** It removes "Show more" at "Showing 673 of 682" (178 of
  198 on the smaller event). A Scan can't load more than viagogo shows.
- **StubHub, in front:** all 1,263 listings of Backstreet Boys (107524102) in 154 s, 62 pages.
- **StubHub, in the background:** never past the first 20. With scroll events sent by hand: 26
  pages, every one loaded by the scroll events (T11). After a minute Chrome slowed that tab's
  timers to about 60 s each, and only 3 more pages came in 7 minutes (T12).
- **Filtered pages:** a one-sector page loads in a second in either kind of tab, with nothing to
  scroll when it has 20 listings or fewer.

**Also found during the spike:**
- **StubHub's first page was filed in the wrong place** (bug in today's StubHub reading, fixed on
  2026-12-10 in both repos, outside this plan). `SK.stubhub.firstPage` filed the page state's first
  20 at `listings.offset`, but that is where the **next** page starts (20). The second page then
  replaced them (1,234 of 1,263 read), and a list of 21–40 looked whole after 20 (20 of 32 on a
  one-sector page). It is now filed at the offset minus its length, with a test in
  `tests/stubhub.test.js`, and the copy in the app is synced. After the fix: 31 of 31.
- **viagogo's filtered page shows cards from outside the filter.** With `sections=1777148`
  (viagogo: "Showing 6 of 6") the list had 10 cards: 5 in the sector, 1 from another sector, and 4
  with no sector ID. It was the same in front and in the background. A full page had 1 card without
  a sector ID out of 673. See risk 18.
- StubHub's Patriots at Chiefs (107143102) has **5,835 listings**, above `save_vg_scan`'s 5,000-row
  cap. An Everything scan of it is refused today, and would stay refused (risk 14).
- viagogo's same game has 697–718 listings across 250 sections (layout 887602).

Other risks and edge cases:

2. **Throughput.** A filtered run reads only its sectors, so it is much shorter than a full load. The
   60–120 s gap (D19) then sets the pace: roughly 25–30 scoped events an hour, against 10–15 with full
   loads. The spike measured the loading itself: viagogo about 10 listings per 3 s page (682 in
   3.5 min), StubHub 20 per 2.5 s (1,263 in 2.5 min). With more events, each one's real interval is longer than its
   setting, and the status shows how far behind the queue is (D27).
3. **The user's own browser.** A tab appears briefly in the user's tab strip. If the user switches
   to it mid-scan, the scan carries on. If the user closes it or navigates elsewhere, the job fails
   cleanly and the event retries on its next turn.
4. **No window open.** `tabs.create` fails. Log it, keep the lease short, and try again next turn.
5. **viagogo's bot check.** Many hourly page loads raise the risk. The existing 6 h block, the half
   speed for a day after, and the 60–120 s gap all apply. A block on a scheduled tab counts the same
   as a manual one. Filtered pages press "Show more" far less, which helps.
6. **Signed-out PC.** Prices differ for signed-out viewers and "your listing" marks are missing. The
   scan is stored with `signed_in` as today, and summaries already separate kinds. Scope "listed"
   uses `team_prices`, not the page, so it still works.
7. **Several ids per event.** An event with two viagogo ids, or a viagogo and a StubHub id, gets one
   queue item per (market, id), all with the event's scope. Each has its own layout.
8. **Listing sections that map to no sector.** "Sectors with listings" matches by the listing's
   `sector_id`, else by its platform name (`SK.names.resolve`), else by its label in the layout
   (`idsForLabels`), so the listing's section is still scanned and filtered. The drawer's "names not
   mapped" warning points the team to map it.
9. **A tracked event with no venue, or a venue without stands.** "Tribunes with listings" comes out
   empty and is skipped with "no stands set for this venue" (D12). The popup and app show that
   reason. Fill from viagogo / StubHub (D31) is the quick way to add stands.
10. **Picked sectors removed from the event later.** Unknown codes are ignored. If none remain, the
    scan is skipped with "nothing picked".
11. **Scope changes between scans.** Deltas use the overlap only (D14). Estimated sales and the
    Features pushes can't report false "gone" tickets in sectors that just left the scope.
12. **Storage.** Rough figures before Postgres compression, which shrinks large jsonb a lot more:
    - An **Everything** event with 1000 listings, scanned hourly (D8, D25), is about 180 KB a scan
      today, or about 30 MB in the 168 h raw window. With compact rows (D34) that is about 110 KB and
      18 MB.
    - A **scoped** event with about 60 listings in scope is about 7 KB a scan, or about 1 MB a week.
    - D33 adds about 1.5 KB to a scoped StubHub scan. Layouts are negligible.
    - So large events left on Everything dominate the total. Before release, run the check: events
      × 24 scans a day × average rows × about 110 B, against the free-tier limit. After a week,
      measure the real size with `pg_column_size(rows)`. If it is too high, bring it to the owner:
      the levers are scopes on big events, a longer interval, or a shorter raw window.
13. **`save_vg_scan` races.** The `recent` guard stays for scheduled scans. A manual scan stored
    during a scheduled run simply comes first, and the scheduled one is stored too if it's newer
    (D11).
14. **The rows cap.** 5000 rows per scan still applies. A huge Everything scan beyond that is
    refused as today. Such events exist: StubHub's Patriots at Chiefs had 5,835 listings on
    2026-12-09. The status says "too many listings for Everything: pick a scope", and a scope
    (D28) is the way to scan them.
15. **Old scans** have `scope = null`, which is read as Everything everywhere, and `labels = null`,
    so their rows are read as stored.
16. **A platform moves an event to another layout** (StubHub swaps the venue config). The drawer sees
    a layout that isn't the stored one, so `put_layout` moves the event and the IDs are resolved
    again (§5.4 scheduled mode). Scans from before and after share no section IDs, so D14 compares
    nothing ("No shared sectors"). Rare, and correct.
17. **Two sections with the same name** (viagogo's two "RISER" at Sphere). They share one name key,
    so a sector mapped to that name filters both IDs. Telling them apart would need a mapping per ID,
    which is out of scope.
18. **viagogo pins your own listings** into every filtered view. They are dropped when they are
    outside the scope (§5.4), and they still reach My listings through the existing paths. The
    spike also saw cards with **no sector ID** on a filtered page (4 of 10). A scoped scan keeps a
    card without an ID only when its section name maps to a scope sector, and drops the rest. Check
    what those cards are when the drawer is built, and add one to its test page.
21. **Chrome freezes or slows the background tab** (energy saver, a sleeping PC). T12 handles slow
    timers. A frozen tab answers nothing, so the job's cap closes it, logs it as failed and retries
    on the next turn.
19. **Untracked events** still teach the team their layouts (T1). Their scans stay Everything only
    (D20).
20. **IDs across markets** never meet: every key includes the market.
22. **A new event is never scanned until someone does it by hand** (D35). That is the point, but
    an event nobody opens gets no market history at all. The popup and app say so on each such
    event.
23. **Deleting a scan in the middle** (D36). Two PCs deleting neighbouring scans at once: each
    delete checks the dependent scan under the event's lock, so the second one gets `changed`, reads
    again and retries. A scan stored between the read and the delete can't depend on an older
    scan, because `save_vg_scan` only stores scans newer than the newest.

---

## 8. Order of work

1. **The spike (§7, checks 1a–1e).** Done (2026-12-09/10). 1a passed with T11 and T12.
2. `supabase/schema.sql` and `tests/db/schema.test.mjs`.
3. Core:
   - `core/layouts.js`, `core/listscan.js`
   - `readLayout` / `sectionStatsOf` in `core/stubhub.js` and `core/viagogo.js`
   - `core/settings.js`
   - `core/market.js` (compact rows, overlap, outside, `dayOf`)
   - unit tests
4. Service worker: `bg/layouts.js`, `bg/listscan.js`, `bg/scandays.js`, `bg/events.js`,
   `bg/remote.js`, `background.js`.
5. Drawer:
   - remove the open-page scan and Save scan
   - add layout learning, the dropdown, picker, filtered reload, map-filter scope, scheduled mode,
     the Sections tab list and the Changes overlap
6. Popup: the ⋯ menu, Settings, status panel, and the venue form (stand + Fill).
7. App: `npm run sync-core`, then shapes (row expansion first), model, actions, Event, Settings,
   VenueSheet, VgScans, MapPage, demo and tests.
8. Docs in both repos. Raise `manifest.json` to 7.17.0 and `core/config.js` to 3.9.0.
9. Rollout (the owner's steps). The order differs from earlier releases because the app must read
   compact rows before any PC stores them:
   1. rerun `schema.sql` in Supabase **before** anything else
   2. deploy the app (it reads old and new scans alike, so it is safe early)
   3. publish the extension on the Store
   4. raise the required version to 7.17.0 as soon as it is live

## 9. Testing

- **Unit tests** (`node --test tests/*.test.js`):
  - `layouts.test.js`:
    - `clean` / `sigOf` (order doesn't change the sig)
    - `idsFor` with the Sphere example: the same sector codes give 3322289 on layout 1802335 and
      3329938 on 1810587; viagogo 1777116 on both maps
    - `missing` codes
    - `fillVenue` adds only missing sections, with stands from zones
    - `filterUrl` / `filterOf` for both markets, including "other filter on"
  - `listscan.test.js`:
    - the worked example from the brief (101/102 → listed; 101–105 → stands; everything)
    - empty-scope reasons
    - T8's fallback reasons
    - the plan order (most overdue first)
    - the upcoming, archived and over filters
    - D35: pages not in `enrolled` are never due; no set means nothing is due; `scheduleOf`
      answers `first` for them
  - `market` tests (D36): `afterDelete` picks the dependent scan and the right `before` by kind;
    `redelta` against `before` equals a summary made without the deleted scan
    - `covers` by ids
  - `market` tests:
    - compact → expand gives back the same rows; old rows pass through
    - the overlap delta (nothing reported gone outside the overlap)
    - `summary.outside` only outside the scope
    - `dayOf` `covered` / `seen` counts
    - old scans with no scope
  - `listscan` service-worker test with a fake `chrome` (like `tests/lastsalescan.test.js`):
    - the lease, the gap, a blocked PC, a closed tab, a timeout, a skip on an empty scope
    - a filtered URL vs a fallback URL
  - `layouts` service-worker test: an unchanged page writes nothing; a new layout writes once; a
    moved event writes the event row only.
- **DB tests**: `node tests/db/schema.test.mjs` (§5.1, item 10).
- **Browser tests** (`node tests/browser/*.mjs`), on the viagogo and StubHub fixtures:
  - the drawer dropdown and picker
  - the filtered reload and its pending scan
  - a map-filtered scan stored as picked; a price-filtered scan not stored
  - scheduled mode from a fake job, including a layout mismatch
  - scheduled mode loads only on `listScanStep` messages, and sees new rows without timers (T12);
    a StubHub step dispatches the scroll events (T11)
  - Save scan gone; no scan on open
  - the layout sent once per new layout
- **App tests**: `npm test` (the sync-core check, model, vgview, boundary, row expansion), plus the
  three-way LF hash check of the shared copies.
- **Manual**, on a real team event:
  - set each scope in the popup and see it in the app and the drawer
  - watch one scheduled run open a **filtered** page, close its tab and store
  - run a manual scan with a narrower scope and check Changes uses only the overlap
  - click two sectors on the map, Scan, and see it stored as picked
  - Fill a venue from a StubHub layout and check the stands
  - confirm the daily record after the rollup, and `pg_column_size` of a week of rows
