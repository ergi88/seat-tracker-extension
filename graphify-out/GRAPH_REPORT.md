# Graph Report - seat-tracker-extension  (2026-12-05)

## Corpus Check
- 165 files · ~600,327 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 14 file(s) not represented in the graph (top: .css 12, (none) 2)

## Summary
- 3132 nodes · 5817 edges · 188 communities (162 shown, 26 thin omitted)
- Extraction: 83% EXTRACTED · 17% INFERRED · 0% AMBIGUOUS · INFERRED: 995 edges (avg confidence: 0.86)
- Token cost: 262,145 input · 0 output

## Graph Freshness
- Built from commit: `b1d41177`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- viagogo-event.js
- Viagogo Site Adapter
- Notify & UI Components
- eBileta Sector Map
- Background Service Worker
- Viagogo Core Parsing
- market.js
- Popup UI
- Extension Manifest
- Last Sales Analysis
- Core Utilities
- HTML Pages & Fixtures
- Seat Rules Engine
- eBileta Site Adapter
- New Event Detection
- eFinity Content Script
- core/profit.js
- Posttick Site Adapter
- Viagogo Event Browser Test
- Event Scanning
- Viagogo Last-Sale Capture
- seat-tracker/ui/components.js
- eBileta Checkout Drawer
- Viagogo Sales Browser Test
- Viagogo Sales Parsing
- schema.test.mjs
- eFinity Site Adapter
- Settings Normalization
- eBileta Kosovo Browser Test
- Local Store & Cache
- Last-Sale Browser Test
- 4.3 Extension: service worker
- eBileta Checkout Browser Test
- as
- Listings Tests
- Phone Commands & Buttons
- Alert Delivery Controls
- Viagogo Listings Browser Test
- eFinity Bar Tests
- Removed Sectors Tests
- Team Prices & Drawer Docs
- ensureEvent
- Alert Line Formatting
- eBileta Seat Holding
- Face Value Matching
- Last-Sale Scan Tests
- Version Update Check
- Product Overview Docs
- Team Sharing & Infra Docs
- Popup Browser Test
- Listings API Tests
- PC Notify Tests
- seat-tracker/content/sites/viagogo.js
- seat-tracker/content/sites/ebileta-sectors.js
- Notification Channels
- Ticket Sites & Write Boundary
- Profit & Viagogo Docs
- Act Boundary Tests
- Face Value Tests
- Service Worker Tests
- Ticket Action Primitives
- eFinity Seat Actions
- Adapter & Status Concepts
- Preview Tests
- Shortcut Command Transport
- Warning Thresholds
- eBileta Event Badges
- Shared DB & Privacy
- New Event & Sweep Alerts
- eBileta Cart Actions
- Extension Icons
- Phone Push & Commands Docs
- Request Numbering & Status
- Last-Sale Watch UI
- posttick.test.js
- ticketalerts.test.js
- FX Rates Module
- Backup Importer
- Network Module
- Supabase Client
- Release Script
- stages.js
- render
- checkout-tickets.test.js
- vital.test.js
- ref_node_assert
- stages.test.js
- takeList
- seat-tracker/background.js
- Plan: team scans — hourly, checked before saving, rolled up into daily records
- core/events.js
- team.test.js
- faceTable
- seat-tracker/popup/popup.js
- note
- scandays.test.js
- 4. Shared core — `core/market.js` (copied to the app by `npm run sync-core`)
- ticketalerts.js
- seat-tracker/core/market.js
- market.test.js
- 3. Database — `supabase/schema.sql`
- scandays.js
- required.test.js
- whose.js
- seat-tracker/core/viagogo.js
- ring
- seat-tracker/core/events.js
- listing
- asClient
- loadPGlite
- saveV
- 0. Where things stand (checked 2026-12-04)
- handmade.test.js
- store
- scanSummary
- seat-tracker/bg/events.js
- Plan: Features per event (each person picks what they get from an event)
- seat-tracker/content/sites/viagogo-event.js
- 2. How it behaves (for the READMEs and help)
- events.test.js
- 2. How it behaves (for the READMEs and help)
- Seat Tracker in the Chrome Web Store
- parseWhen
- pickEvent
- seat-tracker/core/lastsales.js
- Seat Tracker privacy policy
- seat-tracker/sites/posttick.js
- listingDiffs
- addEvent
- fails
- seat-tracker/core/util.js
- features.js
- render
- seat-tracker/sites/ebileta.js
- seat-tracker/manifest.json
- seat-tracker/content/sites/efinity.js
- seat-tracker/core/rules.js
- seat-tracker/content/sites/viagogo-lastsale.js
- seat-tracker/core/profit.js
- doScanEvent
- seat-tracker/content/sites/ebileta-checkout.js
- seat-tracker/core/ticketalerts.js
- seat-tracker/core/whose.js
- seat-tracker/sites/efinity.js
- seat-tracker/core/settings.js
- saveListings
- seat-tracker/bg/store.js
- faceTable
- buildState
- note
- takeList
- bar
- features-worker.test.js
- seat-tracker/core/sales.js
- ensureEvent
- seat-tracker/core/stages.js
- updateRequest
- codeOf
- seat-tracker/content/sites/ebileta-seats.js
- refresh
- seat-tracker/core/face.js
- bar
- note
- features.test.js
- boot
- createEvent
- whose.test.js
- seat-tracker/content/act.js
- seat-tracker/content/sites/efinity-act.js
- seat-tracker/core/update.js
- seat-tracker/content/sites/ebileta-events.js
- changesView
- seat-tracker/core/team.js
- seat-tracker/content/sites/ebileta-act.js
- diffScans
- seat-tracker/ui/lastsalewatch.js
- seat-tracker/bg/fx.js
- seat-tracker/bg/importer.js
- seat-tracker/bg/net.js
- seat-tracker/bg/scandays.js
- seat-tracker/bg/supabase.js

## God Nodes (most connected - your core abstractions)
1. `render()` - 65 edges
2. `render()` - 64 edges
3. `el()` - 43 edges
4. `el()` - 41 edges
5. `as()` - 35 edges
6. `button()` - 25 edges
7. `render()` - 24 edges
8. `button()` - 24 edges
9. `render()` - 23 edges
10. `4.3 Extension: service worker` - 22 edges

## Surprising Connections (you probably didn't know these)
- `5.3 `background.js`, `bg/store.js`` --references--> `doTick()`  [INFERRED]
  docs/plans/team-scans.md → background.js
- `6. Extension: service worker` --references--> `signedIn()`  [INFERRED]
  docs/plans/event-features.md → tests/required.test.js
- `4.2 Shared core: `core/events.js` (new, copied to the app)` --references--> `parseWhen()`  [INFERRED]
  docs/plans/events-venues.md → core/viagogo.js
- `4.3 Extension: service worker` --references--> `syncAlarms()`  [INFERRED]
  docs/plans/events-venues.md → background.js
- `4.3 Extension: service worker` --references--> `eventByIdSM()`  [INFERRED]
  docs/plans/events-venues.md → background.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Request status-change alert types** — notifications_tickets_available_now, notifications_running_low, notifications_back_to_ok, notifications_no_longer_fillable, notifications_request_status [EXTRACTED 1.00]
- **Delivery suppression controls in the alert pipeline** — notifications_cooldown, notifications_mute, notifications_quiet_hours, notifications_confirm_two_scans, notifications_send_once_dedup [EXTRACTED 1.00]
- **Popup collapsible sections (add, last sales, team, updates, settings, phone, backup)** — popup_popup_addbox, popup_popup_lastsalesbox, popup_popup_teambox, popup_popup_updatebox, popup_popup_settingsbox, popup_popup_phonebox, popup_popup_backupbox [EXTRACTED 1.00]
- **Ticket sites read through the site adapter contract** — readme_ebileta, readme_ebileta_kosovo, readme_efinity, readme_posttick, readme_site_adapter_contract [EXTRACTED 1.00]
- **Read-only by default safety guarantees** — readme_holding_seats, readme_act_js_write_boundary, readme_viagogo_listings_reading, readme_viagogo_last_sales, readme_polite_request_queue [INFERRED 0.75]
- **Phone command round-trip via ntfy** — commands_shortcuts_topic, commands_command_polling, commands_ntfy_topic, shortcuts_send_block, notifications_command_answers [INFERRED 0.85]
- **Team-pricing backlog ideas** — todo_team_prices_untracked_events, todo_undercut_alert, todo_display_real_price_calibration, todo_team_view_per_event [INFERRED 0.85]
- **Captured ticket-site DOM fixtures for scraper tests** — tests_browser_fixtures_ebileta_checkout_fixture, tests_browser_fixtures_viagogo_event_row_listing_card, tests_fixtures_ebileta_ks_sectors_fixture [INFERRED 0.85]
- **Extension icon size set (16/32/48/128)** — icons_16_icon, icons_32_icon, icons_48_icon, icons_128_icon [INFERRED 0.95]

## Communities (188 total, 26 thin omitted)

### Community 0 - "viagogo-event.js"
Cohesion: 0.12
Nodes (27): bodySig(), changeItem(), changesTable(), comparePanel(), describe(), detail(), freeSeats(), gapCell() (+19 more)

### Community 1 - "Viagogo Site Adapter"
Cohesion: 0.07
Nodes (63): buyBox(), buyEdit(), checkedText(), compareGrid(), comparesBox(), deleteRequestFor(), diffsFor(), eventBody() (+55 more)

### Community 2 - "Notify & UI Components"
Cohesion: 0.09
Nodes (60): 4.4 Extension: popup and shared UI, addForm(), bulkBar(), busy(), button(), buyField(), buyRow(), calculator() (+52 more)

### Community 3 - "eBileta Sector Map"
Cohesion: 0.07
Nodes (61): applyPageTheme(), create(), copyFace(), doScan(), flipSide(), loadOpen(), mount(), orphaned() (+53 more)

### Community 4 - "Background Service Worker"
Cohesion: 0.08
Nodes (32): ALARM, answer(), autoCheckEvent(), blockedByUpdate(), boot(), checkStore(), deepMerge(), doTick() (+24 more)

### Community 5 - "Viagogo Core Parsing"
Cohesion: 0.11
Nodes (11): blocksOf(), cardOf(), listFooter(), listingCardOf(), parseCard(), readEventInfo(), readListingCards(), readListings() (+3 more)

### Community 6 - "market.js"
Cohesion: 0.12
Nodes (18): byPrice(), compareMine(), compareStanding(), emptyStore(), fingerprintOf(), fitsQty(), matchSignedOut(), money() (+10 more)

### Community 7 - "Popup UI"
Cohesion: 0.10
Nodes (48): archiveButton(), dateTile(), dayOf(), deleteEvent(), eventBlock(), eventExtras(), featuresButton(), field() (+40 more)

### Community 8 - "Extension Manifest"
Cohesion: 0.08
Nodes (24): action, default_icon, default_popup, default_title, background, service_worker, content_scripts, 128 (+16 more)

### Community 9 - "Last Sales Analysis"
Cohesion: 0.09
Nodes (13): blocksOf(), compare(), isPastWhen(), nextTarget(), parseToast(), priceSplit(), priceText(), readToast() (+5 more)

### Community 10 - "Core Utilities"
Cohesion: 0.10
Nodes (14): byteLength(), cut(), dayStamp(), eventInfo(), fmtAt(), fmtClock(), inDailyWindow(), listingId() (+6 more)

### Community 11 - "HTML Pages & Fixtures"
Cohesion: 0.07
Nodes (32): Air Albania Stadium, COMMANDS.md, Fadil Vokrri Stadium, Guide Content Container (#content), Seat Tracker Guide Page (help.html), Guide Table of Contents (#toc), NOTIFICATIONS.md, Add a Request Section (#addBox) (+24 more)

### Community 12 - "Seat Rules Engine"
Cohesion: 0.11
Nodes (21): badgeOf(), blocksFor(), cmpRow(), detail(), evaluate(), median(), nagAfter(), optionsFor() (+13 more)

### Community 13 - "eBileta Site Adapter"
Cohesion: 0.14
Nodes (22): aliasSector(), eventFromUrl(), eventPageUrl(), eventUrl(), idSMOf(), listEvents(), loadEvent(), parseEventList() (+14 more)

### Community 14 - "New Event Detection"
Cohesion: 0.05
Nodes (38): addRequest(), bumpSector(), cancelReservation(), checkoutTicketRows(), cleanListing(), cleanSale(), confirmReservation(), CRITERIA (+30 more)

### Community 15 - "eFinity Content Script"
Cohesion: 0.23
Nodes (22): actState(), bestBlock(), chosenBox(), convert(), copyForViagogo(), currencyPicker(), drawOutline(), hold() (+14 more)

### Community 16 - "core/profit.js"
Cohesion: 0.07
Nodes (32): breakEvenAsk(), buyPriceOf(), currencyOf(), formatLek(), formatMoney(), lekAt(), parseMoney(), parseNumber() (+24 more)

### Community 17 - "Posttick Site Adapter"
Cohesion: 0.14
Nodes (22): aliasSector(), buildCategories(), buildLayout(), catSlug(), decodeSeatsio(), eventCategories(), eventUrl(), fetchSeatsio() (+14 more)

### Community 18 - "Viagogo Event Browser Test"
Cohesion: 0.11
Nodes (13): EXT, FILES, findChrome(), HERE, launch(), openDrawer(), openTab(), tab (+5 more)

### Community 19 - "Event Scanning"
Cohesion: 0.12
Nodes (22): adoptGuessed(), autoMinutesOf(), byEventNumber(), cartHoldFor(), checkOpenSectors(), doScanEvent(), eventTag(), featureCtx() (+14 more)

### Community 20 - "Viagogo Last-Sale Capture"
Cohesion: 0.26
Nodes (16): blocked(), boot(), busy(), capture(), checkOnOpen(), due(), eventHere(), eventOfSession() (+8 more)

### Community 21 - "seat-tracker/ui/components.js"
Cohesion: 0.08
Nodes (62): Notify, Notify, reply(), addForm(), bulkBar(), busy(), button(), buyField() (+54 more)

### Community 22 - "eBileta Checkout Drawer"
Cohesion: 0.26
Nodes (18): accountForm(), boot(), eventFor(), groupsOf(), limitOf(), mount(), participants(), purchase() (+10 more)

### Community 23 - "Viagogo Sales Browser Test"
Cohesion: 0.12
Nodes (12): CARD2, EXT, FILES, findChrome(), launch(), openTab(), tab, SALES (+4 more)

### Community 25 - "schema.test.mjs"
Cohesion: 0.04
Nodes (33): AB, CASTS, curs, D7, D8, D9, daySum, db (+25 more)

### Community 26 - "eFinity Site Adapter"
Cohesion: 0.21
Nodes (12): attr(), barSeats(), barTables(), eventFromUrl(), extraFromUrl(), humanize(), loadEvent(), num() (+4 more)

### Community 27 - "Settings Normalization"
Cohesion: 0.22
Nodes (15): badgesOn(), buyLimitsOf(), fxOverrideOf(), helperPages(), hm(), lastSaleEventsOf(), normalize(), notifyType() (+7 more)

### Community 28 - "eBileta Kosovo Browser Test"
Cohesion: 0.16
Nodes (13): CSS, entry, EVENTS, EXT, findChrome(), HERE, launch(), manifest (+5 more)

### Community 29 - "Local Store & Cache"
Cohesion: 0.25
Nodes (14): cacheGet(), cacheKey(), cacheSet(), EMPTY_MIRROR, emptyMirror(), ensureDevice(), LOCAL_DEFAULTS, model() (+6 more)

### Community 30 - "Last-Sale Browser Test"
Cohesion: 0.18
Nodes (11): EXT, FILES, findChrome(), launch(), LOADS, openTab(), sellPage(), SHOTS (+3 more)

### Community 31 - "4.3 Extension: service worker"
Cohesion: 0.11
Nodes (27): eventByIdSM(), createEvent(), eventFields(), forgetEvent(), matchListing(), mergeBack(), moveOnto(), problems() (+19 more)

### Community 32 - "eBileta Checkout Browser Test"
Cohesion: 0.14
Nodes (12): entry, EXT, findChrome(), HERE, launch(), manifest, openTab(), tab (+4 more)

### Community 33 - "as"
Cohesion: 0.06
Nodes (31): accept(), addReq(), as(), cas(), compactV(), delV(), dlink(), hand() (+23 more)

### Community 34 - "Listings Tests"
Cohesion: 0.15
Nodes (8): assert, event, fs, path, ROOT, test, vm, W

### Community 35 - "Phone Commands & Buttons"
Cohesion: 0.24
Nodes (11): add command, done / undo / del commands, Posttick (ticket site), prices command (Posttick), scan command, Notification Buttons (Open map, Scan again, Mark done, Stop, Listing), Viagogo Listing ID, Extras Loop (Choose from List + Repeat with Each) (+3 more)

### Community 36 - "Alert Delivery Controls"
Cohesion: 0.22
Nodes (9): mute / unmute commands, Per-event Auto-check (set event=n poll=), set / settings commands, Back to OK, Cooldown, Mute, Quiet Hours (with let-through for Tickets available now), Summary Notification (every / daily) (+1 more)

### Community 37 - "Viagogo Listings Browser Test"
Cohesion: 0.23
Nodes (9): CARD2, EXT, FILES, findChrome(), launch(), openTab(), SHOTS, sleep() (+1 more)

### Community 38 - "eFinity Bar Tests"
Cohesion: 0.23
Nodes (11): assert, fresh(), load(), options(), path, ROOT, scan(), site (+3 more)

### Community 39 - "Removed Sectors Tests"
Cohesion: 0.17
Nodes (7): assert, fs, path, ROOT, test, vm, W

### Community 40 - "Team Prices & Drawer Docs"
Cohesion: 0.25
Nodes (11): Face value tab (eFinity / Posttick vs viagogo), Read the whole stadium (preview before tracking), Save scan and Changes (newest 2 kept), Team sell prices per section, viagogo event drawer, Team prices on untracked viagogo events, team_prices view (vg_event_id), Team view per event (+3 more)

### Community 41 - "ensureEvent"
Cohesion: 0.14
Nodes (18): adapterCtx(), ensureEvent(), lostSectors(), mergePreview(), mergeSectors(), placeSiteEvent(), previewScan(), registerEvent() (+10 more)

### Community 42 - "Alert Line Formatting"
Cohesion: 0.22
Nodes (11): alertLine(), codeOf(), currencyOf(), evalOf(), faceCurrency(), faceFor(), lineFor(), priceTagOf() (+3 more)

### Community 43 - "eBileta Seat Holding"
Cohesion: 0.42
Nodes (8): bestBlock(), cartStrip(), clearHighlight(), highlight(), hold(), holdBox(), renderSlot(), reserve()

### Community 45 - "Last-Sale Scan Tests"
Cohesion: 0.10
Nodes (14): assert, fs, path, ROOT, SALE, test, vm, assert (+6 more)

### Community 46 - "Version Update Check"
Cohesion: 0.21
Nodes (7): blocks(), compare(), pending(), requiredFrom(), assert, NOW, test

### Community 47 - "Product Overview Docs"
Cohesion: 0.22
Nodes (8): Buy tracker (in the app), eBileta checkout drawer (buying accounts), Import JSON from three old trackers, Posttick (seats.io), Seat Tracker Chrome Extension (MV3), Seat Tracker phone app, SHORTCUTS.md, Seat Tracker backlog (TODO)

### Community 48 - "Team Sharing & Infra Docs"
Cohesion: 0.25
Nodes (7): Device management (remove old PCs), Popup (Listings, Events, Settings, Phone, Account, Backup), Supabase shared database (schema.sql), Test suite (unit, PGlite schema, Chrome browser tests), Updates: shared version link to every PC, viagogo last sales (vg_last_sales, just-sold toast), Message inbox in the popup

### Community 49 - "Popup Browser Test"
Cohesion: 0.17
Nodes (8): EXT, findChrome(), launch(), openTab(), tab, SHOTS, sleep(), until()

### Community 50 - "Listings API Tests"
Cohesion: 0.22
Nodes (8): assert, fs, ITEM, path, ROOT, SK, test, vm

### Community 51 - "PC Notify Tests"
Cohesion: 0.20
Nodes (6): assert, fs, path, ROOT, SK, test

### Community 52 - "seat-tracker/content/sites/viagogo.js"
Cohesion: 0.07
Nodes (63): buyBox(), buyEdit(), checkedText(), compareGrid(), comparesBox(), deleteRequestFor(), diffsFor(), eventBody() (+55 more)

### Community 53 - "seat-tracker/content/sites/ebileta-sectors.js"
Cohesion: 0.07
Nodes (56): applyPageTheme(), create(), copyFace(), doScan(), flipSide(), loadOpen(), mount(), orphaned() (+48 more)

### Community 54 - "Notification Channels"
Cohesion: 0.25
Nodes (8): eFinity (ticket site), ntfy Topic (answer/push channel), Phone Commands (COMMANDS.md), Command Answers, Desktop Notification Channel (Chrome), Notifications (NOTIFICATIONS.md), Phone Notification Channel (ntfy), iPhone Shortcut (SHORTCUTS.md)

### Community 55 - "Ticket Sites & Write Boundary"
Cohesion: 0.25
Nodes (5): eBileta (Albania and Kosovo), eBileta Kosovo (eu.ebileta.al, idSM), eFinity, Removed eBileta sectors (outline kept), Sector sweep (untracked sectors, eBileta)

### Community 56 - "Profit & Viagogo Docs"
Cohesion: 0.25
Nodes (7): Daily exchange rates to lek (ExchangeRate-API), On-site sidebar and badges, Price calculator (sidebar), Profit, win rate and break-even (in lek), viagogo resale marketplace, Reading viagogo listings (my.viagogo.com/listings), Your viagogo sales (/sales/getSales)

### Community 57 - "Act Boundary Tests"
Cohesion: 0.25
Nodes (6): ALLOWED, assert, fs, path, ROOT, test

### Community 58 - "Face Value Tests"
Cohesion: 0.25
Nodes (6): assert, path, preview, ROOT, SK, test

### Community 59 - "Service Worker Tests"
Cohesion: 0.25
Nodes (5): assert, fs, path, ROOT, test

### Community 60 - "Ticket Action Primitives"
Cohesion: 0.43
Nodes (4): budgetLeft(), note(), press(), pressAndCheck()

### Community 61 - "eFinity Seat Actions"
Cohesion: 0.43
Nodes (4): chosenSeats(), clearChosen(), sectorNameOf(), selectSeat()

### Community 62 - "Adapter & Status Concepts"
Cohesion: 0.29
Nodes (3): Notifications (desktop + ntfy), NOTIFICATIONS.md, Request status (OK / LOW / SPLIT / SHORT / BOUGHT / NOT SCANNED)

### Community 63 - "Preview Tests"
Cohesion: 0.29
Nodes (6): assert, fs, path, ROOT, src, test

### Community 64 - "Shortcut Command Transport"
Cohesion: 0.47
Nodes (5): Command Link Format (ntfy publish URL, key=value args), Shortcuts Topic (ntfy command channel), One-tap Shortcuts (Home Screen, widget, Siri, Back Tap), Send Block (URL Encode + Get Contents of URL), Shortcut Troubleshooting

### Community 65 - "Warning Thresholds"
Cohesion: 0.25
Nodes (5): edit command, No Longer Fillable, Options Warn / Block Warn thresholds, Running Low, Scan Failing / Scan Working Again

### Community 66 - "eBileta Event Badges"
Cohesion: 0.60
Nodes (4): infoFor(), renderBadges(), renderSlot(), track()

### Community 67 - "Shared DB & Privacy"
Cohesion: 0.33
Nodes (3): Shared Database (Supabase), supabase/schema.sql members list, Messages Between Teammates (Tell the team)

### Community 68 - "New Event & Sweep Alerts"
Cohesion: 0.40
Nodes (4): eBileta (ticket site), events command, New Event on a Site, A Sector With No Seats Now Has Some

### Community 69 - "eBileta Cart Actions"
Cohesion: 0.60
Nodes (3): emptyCart(), readCart(), selectSeat()

### Community 70 - "Extension Icons"
Cohesion: 0.40
Nodes (5): Seat Tracker Icon 128px, Ticket/Seat Icon Design (blue ticket on dark rounded square with green status dot), Seat Tracker Icon 16px, Seat Tracker Icon 32px, Seat Tracker Icon 48px

### Community 71 - "Phone Push & Commands Docs"
Cohesion: 0.40
Nodes (5): Auto-check interval per event, COMMANDS.md, ntfy phone push, Phone commands (add, scan, set, del), Reply from the phone (ntfy buttons to cmdTopic)

### Community 72 - "Request Numbering & Status"
Cohesion: 0.50
Nodes (4): Event [n] and Request #n Numbers (never reused), get command, Request Line Format, Request Status (OK / LOW / SPLIT / SHORT / NOT SCANNED)

### Community 73 - "Last-Sale Watch UI"
Cohesion: 0.83
Nodes (3): answerText(), blockText(), lastSaleWatchUI()

### Community 74 - "posttick.test.js"
Cohesion: 0.15
Nodes (10): assert, BENCH, buffer(), encode0(), FLOORS, path, ROOT, site (+2 more)

### Community 75 - "ticketalerts.test.js"
Cohesion: 0.11
Nodes (19): Commands, Commands, assert, byId(), EVENT, events, four(), LISTED (+11 more)

### Community 84 - "stages.js"
Cohesion: 0.26
Nodes (9): autoSellPlan(), eventTime(), eventTimes(), infoTime(), parseSeats(), readDate(), saleStage(), ticketStatus() (+1 more)

### Community 85 - "render"
Cohesion: 0.14
Nodes (26): changesView(), controls(), deleteSaved(), diffBody(), instantCount(), layoutToggle(), mount(), olderLine() (+18 more)

### Community 86 - "checkout-tickets.test.js"
Cohesion: 0.18
Nodes (9): assert, fs, lot, page, path, ROOT, test, vm (+1 more)

### Community 87 - "vital.test.js"
Cohesion: 0.15
Nodes (13): assert, fs, listingOf(), mirror(), path, rig(), ROOT, sharedMirror() (+5 more)

### Community 88 - "ref_node_assert"
Cohesion: 0.08
Nodes (19): assert, DEC1, FX, LINES, test, assert, test, API (+11 more)

### Community 89 - "stages.test.js"
Cohesion: 0.25
Nodes (6): assert, BEFORE, complete, EVENT, getPaid, test

### Community 90 - "takeList"
Cohesion: 0.11
Nodes (27): afterScan(), autoStore(), ensureRows(), expandAll(), filtersOn(), forLocal(), gateNote(), holdEvent() (+19 more)

### Community 91 - "seat-tracker/background.js"
Cohesion: 0.06
Nodes (48): LastSaleScan, ALARM, answer(), autoCheckEvent(), blockedByUpdate(), boot(), buildState(), buyOf() (+40 more)

### Community 92 - "Plan: team scans — hourly, checked before saving, rolled up into daily records"
Cohesion: 0.13
Nodes (14): 11. Order of work, 12. Rollout (the owner's steps), 13. Problems to expect, 1. What the owner asked for (2026-12-01), 2. How it behaves (for the README and help), 5.1 `bg/remote.js`, 5.2 `bg/scandays.js` (new; replaces `bg/marketscans.js`), 5.3 `background.js`, `bg/store.js` (+6 more)

### Community 93 - "core/events.js"
Cohesion: 0.08
Nodes (21): apartOf(), check(), cleanDetails(), dateText(), draftFromViagogo(), eventRow(), formOf(), isOver() (+13 more)

### Community 94 - "team.test.js"
Cohesion: 0.19
Nodes (7): conflicts(), score(), whoIsHere(), assert, now, SK, test

### Community 95 - "faceTable"
Cohesion: 0.33
Nodes (13): faceCell(), faceLine(), faceOf(), faceSeats(), faceSource(), faceStats(), faceTable(), faceView() (+5 more)

### Community 96 - "seat-tracker/popup/popup.js"
Cohesion: 0.10
Nodes (46): archiveButton(), dateTile(), dayOf(), deleteEvent(), eventBlock(), eventExtras(), field(), fromToday() (+38 more)

### Community 97 - "note"
Cohesion: 0.38
Nodes (7): faceBox(), linkFace(), pickFace(), recentReads(), saveFace(), takeFace(), unlinkFace()

### Community 98 - "scandays.test.js"
Cohesion: 0.15
Nodes (10): assert, due(), fs, ME, NOW, path, ROOT, sumOf() (+2 more)

### Community 99 - "4. Shared core — `core/market.js` (copied to the app by `npm run sync-core`)"
Cohesion: 0.28
Nodes (9): currencyOf(), scanFromRow(), scanToRow(), snapshotOf(), 4.1 Kind and currency, 4.2 `scanSummary(scan, prev)` — the small JSON stored with each scan, 4.3 `worthSaving(prev, scan, now)` — the "Balanced" rule, 4.4 `dayOf(scans)` and `dayKey(at)` — the daily record (+1 more)

### Community 100 - "ticketalerts.js"
Cohesion: 0.23
Nodes (12): leftText(), lotsOf(), message(), namedBy(), noTickets(), openSales(), salePicks(), sharedSold() (+4 more)

### Community 101 - "seat-tracker/core/market.js"
Cohesion: 0.09
Nodes (33): agoText(), byPrice(), compareMine(), compareScans(), compareStanding(), currencyOf(), dayOf(), diffScans() (+25 more)

### Community 102 - "market.test.js"
Cohesion: 0.16
Nodes (13): AFTER(), assert, B0, BEFORE(), IN, OUT, q(), row() (+5 more)

### Community 103 - "3. Database — `supabase/schema.sql`"
Cohesion: 0.25
Nodes (8): 3.1 `vg_scans` becomes the team's, 3.2 `vg_scan_days` (new), 3.3 `save_vg_scan(p_scan jsonb, p_replace bigint default null, p_auto boolean default false)`, 3.4 `delete_vg_scan(p_id bigint)` — newest only, 3.5 `compact_vg_day(p_event text, p_day date, p_ids bigint[], p_summary jsonb)`, 3.6 Row-level security and grants, 3.7 `sync_status`, `cleanup_old`, drops, 3. Database — `supabase/schema.sql`

### Community 105 - "required.test.js"
Cohesion: 0.19
Nodes (11): assert, client(), fs, path, read(), rig(), ROOT, signedIn() (+3 more)

### Community 106 - "whose.js"
Cohesion: 0.17
Nodes (11): allocate(), coverOf(), itemsOf(), labelOf(), markOf(), owedOf(), partOf(), partsAll() (+3 more)

### Community 107 - "seat-tracker/core/viagogo.js"
Cohesion: 0.09
Nodes (25): blocksOf(), cardOf(), eventOfVg(), fold(), listFooter(), listingCardOf(), listingDiffs(), listingKey() (+17 more)

### Community 108 - "ring"
Cohesion: 0.38
Nodes (5): ring(), wav(), ring(), wav(), url()

### Community 109 - "seat-tracker/core/events.js"
Cohesion: 0.08
Nodes (20): apartOf(), check(), cleanDetails(), draftFromViagogo(), eventRow(), formOf(), isOver(), lookAlikes() (+12 more)

### Community 110 - "listing"
Cohesion: 0.40
Nodes (5): ago(), listing(), oldScan(), putScan(), vRow()

### Community 111 - "asClient"
Cohesion: 0.50
Nodes (4): asClient(), eventsSeen(), failsAs(), isMember()

### Community 114 - "0. Where things stand (checked 2026-12-04)"
Cohesion: 0.12
Nodes (19): addTo(), emptySum(), groupSales(), rate(), saleFromApi(), seatsOf(), sectionParts(), 0. Where things stand (checked 2026-12-04) (+11 more)

### Community 115 - "handmade.test.js"
Cohesion: 0.13
Nodes (11): assert, fs, HAND, path, Remote, ROOT, SITE_EV, test (+3 more)

### Community 116 - "store"
Cohesion: 0.18
Nodes (19): copyCompare(), pickedScans(), publishCompare(), addToNote(), afterScan(), autoStore(), copyCompare(), expandAll() (+11 more)

### Community 117 - "scanSummary"
Cohesion: 0.24
Nodes (10): agoText(), dayOf(), kindOf(), quantile(), scanSummary(), statsOf(), worthSaving(), listFilters() (+2 more)

### Community 118 - "seat-tracker/bg/events.js"
Cohesion: 0.07
Nodes (19): cancelReservation(), confirmReservation(), CRITERIA, forgetEvent(), keepViagogoSector(), LISTING_KEYS, loadedAt, loadingEvents (+11 more)

### Community 119 - "Plan: Features per event (each person picks what they get from an event)"
Cohesion: 0.12
Nodes (17): saveFeatures(), loadOf(), summaryLine(), 0. Where things stand (checked 2026-12-05), 11. Release (the owner's steps, in order), 12. Order of work, 13. Points to watch, 1. The owner's decisions (2026-12-05) (+9 more)

### Community 120 - "seat-tracker/content/sites/viagogo-event.js"
Cohesion: 0.11
Nodes (28): bodySig(), changeItem(), changesTable(), comparePanel(), createBox(), describe(), detail(), freeSeats() (+20 more)

### Community 121 - "2. How it behaves (for the READMEs and help)"
Cohesion: 0.14
Nodes (14): Alerts, 2.1 The checklist, 2.2 Who gets what, 2.3 A box's state, 2.4 Lists, 2.5 What changes for someone who ticks nothing, 2.6 Watching seats: pace and load, 2.7 Not on the checklist, and why (+6 more)

### Community 122 - "events.test.js"
Cohesion: 0.18
Nodes (8): AIR, assert, DUS, ICC, KONG, NOW, test, VENUES

### Community 123 - "2. How it behaves (for the READMEs and help)"
Cohesion: 0.13
Nodes (14): 1. The owner's decisions (2026-12-04), 2.1 Two kinds of event, one list, 2.2 The New event form (app, popup, viagogo drawer), 2.3 Venues, 2.4 Time, 2.5 Deleting and archiving (4.3), 2.6 Lots on any event (8.1, 8.2, 8.4), 2.7 viagogo links pair exactly (phase 2: 5.1–5.4, 8.3, 9.2) (+6 more)

### Community 124 - "Seat Tracker in the Chrome Web Store"
Cohesion: 0.22
Nodes (8): Before the first upload, Distribution, Every release, Package, Privacy practices, Seat Tracker in the Chrome Web Store, Store listing, Test instructions (for the reviewer)

### Community 125 - "parseWhen"
Cohesion: 0.43
Nodes (8): fold(), listingKey(), parseDetails(), parseListingCard(), parseWhen(), readSellDetails(), scoreEvent(), titleWords()

### Community 126 - "pickEvent"
Cohesion: 0.28
Nodes (9): sellUrl(), eventOfVg(), pickEvent(), 5.1 Database, 5.2 Shared core, 5.4 App, 5.5 Docs and tests, 5.6 Release (+1 more)

### Community 127 - "seat-tracker/core/lastsales.js"
Cohesion: 0.08
Nodes (13): blocksOf(), compare(), isPastWhen(), nextTarget(), parseToast(), priceSplit(), priceText(), readToast() (+5 more)

### Community 128 - "Seat Tracker privacy policy"
Cohesion: 0.29
Nodes (6): Changes and contact, How long it is kept, Seat Tracker privacy policy, What Seat Tracker handles, Where it is kept and who can see it, Your choices

### Community 129 - "seat-tracker/sites/posttick.js"
Cohesion: 0.14
Nodes (22): aliasSector(), buildCategories(), buildLayout(), catSlug(), decodeSeatsio(), eventCategories(), eventUrl(), fetchSeatsio() (+14 more)

### Community 130 - "listingDiffs"
Cohesion: 0.50
Nodes (4): listingDiffs(), listingStatus(), sectionKey(), sectorFor()

### Community 133 - "seat-tracker/core/util.js"
Cohesion: 0.10
Nodes (14): byteLength(), cut(), dayStamp(), eventInfo(), fmtAt(), fmtClock(), inDailyWindow(), listingId() (+6 more)

### Community 134 - "features.js"
Cohesion: 0.14
Nodes (20): cleanNumber(), ctxFor(), ended(), marketMoves(), normalize(), rowOf(), running(), sameViewer() (+12 more)

### Community 135 - "render"
Cohesion: 0.13
Nodes (27): addLink(), controls(), diffBody(), instantCount(), layoutToggle(), linkPanel(), listCurrency(), mount() (+19 more)

### Community 136 - "seat-tracker/sites/ebileta.js"
Cohesion: 0.13
Nodes (20): aliasSector(), eventUrl(), idSMOf(), listEvents(), loadEvent(), parseEventList(), parsePrices(), parseSeats() (+12 more)

### Community 137 - "seat-tracker/manifest.json"
Cohesion: 0.08
Nodes (24): action, default_icon, default_popup, default_title, background, service_worker, content_scripts, 128 (+16 more)

### Community 138 - "seat-tracker/content/sites/efinity.js"
Cohesion: 0.23
Nodes (22): actState(), bestBlock(), chosenBox(), convert(), copyForViagogo(), currencyPicker(), drawOutline(), hold() (+14 more)

### Community 139 - "seat-tracker/core/rules.js"
Cohesion: 0.16
Nodes (17): badgeOf(), blocksFor(), cmpRow(), detail(), evaluate(), median(), nagAfter(), optionsFor() (+9 more)

### Community 140 - "seat-tracker/content/sites/viagogo-lastsale.js"
Cohesion: 0.23
Nodes (15): blocked(), boot(), busy(), capture(), checkOnOpen(), due(), eventHere(), eventOfSession() (+7 more)

### Community 141 - "seat-tracker/core/profit.js"
Cohesion: 0.16
Nodes (13): breakEvenAsk(), buyPriceOf(), currencyOf(), formatLek(), formatMoney(), lekAt(), parseMoney(), parseNumber() (+5 more)

### Community 142 - "doScanEvent"
Cohesion: 0.15
Nodes (19): autoMinutesOf(), byEventNumber(), cartHoldFor(), checkOpenSectors(), doScanEvent(), eventTag(), isGoneSector(), loginWarning() (+11 more)

### Community 143 - "seat-tracker/content/sites/ebileta-checkout.js"
Cohesion: 0.26
Nodes (18): accountForm(), boot(), eventFor(), groupsOf(), limitOf(), mount(), participants(), purchase() (+10 more)

### Community 144 - "seat-tracker/core/ticketalerts.js"
Cohesion: 0.20
Nodes (13): Alerts, leftText(), lotsOf(), message(), namedBy(), noTickets(), openSales(), salePicks() (+5 more)

### Community 145 - "seat-tracker/core/whose.js"
Cohesion: 0.17
Nodes (11): allocate(), coverOf(), itemsOf(), labelOf(), markOf(), owedOf(), partOf(), partsAll() (+3 more)

### Community 146 - "seat-tracker/sites/efinity.js"
Cohesion: 0.21
Nodes (12): attr(), barSeats(), barTables(), eventFromUrl(), extraFromUrl(), humanize(), loadEvent(), num() (+4 more)

### Community 147 - "seat-tracker/core/settings.js"
Cohesion: 0.22
Nodes (15): badgesOn(), buyLimitsOf(), fxOverrideOf(), helperPages(), hm(), lastSaleEventsOf(), normalize(), notifyType() (+7 more)

### Community 148 - "saveListings"
Cohesion: 0.17
Nodes (14): cleanListing(), cleanSale(), deleteRequests(), deleteVenue(), keepCardOnly(), keepKnownPrice(), keepUploaded(), matchListing() (+6 more)

### Community 149 - "seat-tracker/bg/store.js"
Cohesion: 0.25
Nodes (14): cacheGet(), cacheKey(), cacheSet(), EMPTY_MIRROR, emptyMirror(), ensureDevice(), LOCAL_DEFAULTS, model() (+6 more)

### Community 150 - "faceTable"
Cohesion: 0.27
Nodes (15): faceCell(), faceLine(), faceOf(), faceSeats(), faceSource(), faceStats(), faceTable(), faceView() (+7 more)

### Community 151 - "buildState"
Cohesion: 0.20
Nodes (14): buildState(), buyOf(), handoversOf(), lastSalesOf(), listingState(), liveCompares(), moneyOf(), partsOf() (+6 more)

### Community 152 - "note"
Cohesion: 0.21
Nodes (14): addLink(), addToNote(), createBox(), featuresBox(), fillAddress(), linkPanel(), listCurrency(), noPricePanel() (+6 more)

### Community 153 - "takeList"
Cohesion: 0.18
Nodes (14): answerAsk(), askPanel(), baseOf(), ensureRows(), forLocal(), keepLocal(), loadSaved(), rowsOf() (+6 more)

### Community 154 - "bar"
Cohesion: 0.18
Nodes (13): answerAsk(), askPanel(), bar(), baseOf(), cannotSave(), clearEvent(), compareHere(), openToggle() (+5 more)

### Community 155 - "features-worker.test.js"
Cohesion: 0.18
Nodes (11): dateText(), assert, event(), fs, path, rig(), ROOT, SOON (+3 more)

### Community 156 - "seat-tracker/core/sales.js"
Cohesion: 0.22
Nodes (7): addTo(), emptySum(), groupSales(), rate(), saleFromApi(), seatsOf(), sectionParts()

### Community 157 - "ensureEvent"
Cohesion: 0.21
Nodes (12): adapterCtx(), adoptGuessed(), ensureEvent(), lostSectors(), mergePreview(), mergeSectors(), placeSiteEvent(), previewScan() (+4 more)

### Community 158 - "seat-tracker/core/stages.js"
Cohesion: 0.26
Nodes (9): autoSellPlan(), eventTime(), eventTimes(), infoTime(), parseSeats(), readDate(), saleStage(), ticketStatus() (+1 more)

### Community 159 - "updateRequest"
Cohesion: 0.22
Nodes (10): addRequest(), bumpSector(), checkoutTicketRows(), deleteRequest(), lastSeller(), normalizeCats(), savePurchases(), setArchived() (+2 more)

### Community 160 - "codeOf"
Cohesion: 0.24
Nodes (10): alertLine(), codeOf(), currencyOf(), evalOf(), faceCurrency(), faceFor(), lineFor(), priceTagOf() (+2 more)

### Community 161 - "seat-tracker/content/sites/ebileta-seats.js"
Cohesion: 0.42
Nodes (8): bestBlock(), cartStrip(), clearHighlight(), highlight(), hold(), holdBox(), renderSlot(), reserve()

### Community 162 - "refresh"
Cohesion: 0.27
Nodes (10): boot(), fillAddress(), follow(), loadConfirms(), loadEvent(), loadFace(), loadView(), refresh() (+2 more)

### Community 164 - "bar"
Cohesion: 0.25
Nodes (9): bar(), cannotSave(), clearEvent(), compareHere(), openToggle(), refreshList(), saveScan(), stopScan() (+1 more)

### Community 165 - "note"
Cohesion: 0.36
Nodes (9): faceBox(), linkFace(), note(), pasteBox(), recentReads(), saveFace(), takeFace(), takePaste() (+1 more)

### Community 166 - "features.test.js"
Cohesion: 0.25
Nodes (5): assert, ctx(), ev(), NOW, test

### Community 167 - "boot"
Cohesion: 0.32
Nodes (8): boot(), follow(), loadConfirms(), loadEvent(), loadFace(), loadView(), shutdown(), unmount()

### Community 168 - "createEvent"
Cohesion: 0.39
Nodes (8): createEvent(), eventFields(), moveOnto(), problems(), purchaseIds(), saveVenue(), updateEventInfo(), wouldMove()

### Community 170 - "seat-tracker/content/act.js"
Cohesion: 0.43
Nodes (4): budgetLeft(), note(), press(), pressAndCheck()

### Community 171 - "seat-tracker/content/sites/efinity-act.js"
Cohesion: 0.43
Nodes (4): chosenSeats(), clearChosen(), sectorNameOf(), selectSeat()

### Community 172 - "seat-tracker/core/update.js"
Cohesion: 0.43
Nodes (4): blocks(), compare(), pending(), requiredFrom()

### Community 173 - "seat-tracker/content/sites/ebileta-events.js"
Cohesion: 0.60
Nodes (4): infoFor(), renderBadges(), renderSlot(), track()

### Community 174 - "changesView"
Cohesion: 0.40
Nodes (6): changesView(), deleteSaved(), olderLine(), pickedScans(), pickList(), togglePick()

### Community 175 - "seat-tracker/core/team.js"
Cohesion: 0.53
Nodes (3): conflicts(), score(), whoIsHere()

### Community 176 - "seat-tracker/content/sites/ebileta-act.js"
Cohesion: 0.60
Nodes (3): emptyCart(), readCart(), selectSeat()

### Community 177 - "diffScans"
Cohesion: 0.83
Nodes (4): compareScans(), diffScans(), pairRows(), sideOf()

### Community 178 - "seat-tracker/ui/lastsalewatch.js"
Cohesion: 0.83
Nodes (3): answerText(), blockText(), lastSaleWatchUI()

## Ambiguous Edges - Review These
- `Change-only Alerting (fresh baseline, what never notifies)` → `Repeat Warnings Until Stop (15 min)`  [AMBIGUOUS]
  NOTIFICATIONS.md · relation: conceptually_related_to

## Knowledge Gaps
- **53 isolated node(s):** `eBileta Participant Data Fields (anagrafica)`, `eBileta Cart Row data-item JSON (staId, eveId, codice, dataInizio)`, `eBileta Online Payment Deadline Notice`, `Guide Content Container (#content)`, `Guide Table of Contents (#toc)` (+48 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1002 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **26 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `store()` connect `store` to `bar`, `bar`, `required.test.js`, `changesView`, `render`, `takeList`?**
  _High betweenness centrality (0.055) - this node is a cross-community bridge._
- **What connects `eBileta Participant Data Fields (anagrafica)`, `eBileta Cart Row data-item JSON (staId, eveId, codice, dataInizio)`, `eBileta Online Payment Deadline Notice` to the rest of the system?**
  _53 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `viagogo-event.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11612903225806452 - nodes in this community are weakly interconnected._
- **Why does `trackedEvent()` connect `4.3 Extension: service worker` to `viagogo-event.js`, `render`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Should `Viagogo Site Adapter` be split into smaller, more focused modules?**
  _Cohesion score 0.06853146853146853 - nodes in this community are weakly interconnected._
- **Why does `5.3 Extension` connect `4.3 Extension: service worker` to `Last Sales Analysis`, `Notify & UI Components`, `pickEvent`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Change-only Alerting (fresh baseline, what never notifies)` and `Repeat Warnings Until Stop (15 min)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._