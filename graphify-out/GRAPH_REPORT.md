# Graph Report - seat-tracker-extension  (2026-12-11)

## Corpus Check
- 140 files · ~558,258 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: .css 6, (none) 2, .csv 2)

## Summary
- 2550 nodes · 4640 edges · 162 communities (142 shown, 20 thin omitted)
- Extraction: 82% EXTRACTED · 18% INFERRED · 0% AMBIGUOUS · INFERRED: 853 edges (avg confidence: 0.88)
- Token cost: 262,145 input · 0 output

## Graph Freshness
- Built from commit: `0803ace8`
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
- openRequests
- Viagogo Last-Sale Capture
- bg/notify.js
- eBileta Checkout Drawer
- Viagogo Sales Browser Test
- Viagogo Sales Parsing
- schema.test.mjs
- eFinity Site Adapter
- settings.js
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
- lastsalescan.test.js
- Version Update Check
- Product Overview Docs
- Team Sharing & Infra Docs
- Popup Browser Test
- core/layouts.js
- PC Notify Tests
- score.js
- core/names.js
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
- stubhub-my.mjs
- render
- checkout-tickets.test.js
- vital.test.js
- ref_node_assert
- stubhub-event.mjs
- takeList
- core/stubhub.js
- pricesPanel
- core/events.js
- team.test.js
- faceTable
- Plan: listing score — face-value multipliers, section and event scores, prices for untracked events
- note
- scandays.test.js
- saveListings
- ticketalerts.js
- score.test.js
- market.test.js
- stubhub.test.js
- scandays.js
- required.test.js
- whose.js
- Plan: events and venues that aren't tied to a ticket site
- 10. Tests
- sites/stubhub.js
- listing
- asClient
- loadPGlite
- saveV
- 0. Where things stand (checked 2026-12-04)
- handmade.test.js
- doScanEvent
- 4.7 Tests
- fx.test.js
- Plan: Features per event (each person picks what they get from an event)
- names.test.js
- 2. How it behaves (for the READMEs and help)
- events.test.js
- 2. How it behaves (for the READMEs and help)
- Seat Tracker in the Chrome Web Store
- parseWhen
- pickEvent
- Plan: selling tickets for someone else, and handing tickets over
- Seat Tracker privacy policy
- core/stages.js
- listingDiffs
- addEvent
- fails
- teamLaneOf
- features.js
- Task 3: Core + database — the Stage and the Passed pin
- settings.js
- sales.js
- Configurable listing scans — implementation plan
- stubhub-page.js
- bar
- one
- scanSummary
- core/listscan.js
- listscan-worker.test.js
- scoreOf
- 5.2 Extension — shared core (copied to the app by `npm run sync-core`)
- stages.test.js
- Plan: StubHub, read like viagogo
- whose.test.js
- matchListing
- 2. How it behaves (for the READMEs and help)
- render
- Viagogo buyer fees: research and data collection
- startScan
- features-worker.test.js
- 5. The drawer (`content/sites/viagogo-event.js`, `content/drawer.css`)
- bg/layouts.js
- startsAt
- features.test.js
- boot

## God Nodes (most connected - your core abstractions)
1. `render()` - 94 edges
2. `el()` - 46 edges
3. `as()` - 37 edges
4. `Configurable listing scans — implementation plan` - 36 edges
5. `note()` - 31 edges
6. `render()` - 28 edges
7. `button()` - 26 edges
8. `4.3 Extension: service worker` - 22 edges
9. `saveView()` - 20 edges
10. `send()` - 20 edges

## Surprising Connections (you probably didn't know these)
- `5.3 `background.js`, `bg/store.js`` --references--> `doTick()`  [INFERRED]
  docs/plans/team-scans.md → background.js
- `4.3 Multiplier and base score` --references--> `sectionCost()`  [INFERRED]
  docs/plans/listing-score.md → content/sites/viagogo-event.js
- `5.2 `core/market.js`` --references--> `marketMoves()`  [INFERRED]
  docs/plans/event-features.md → core/features.js
- `5.5 Extension — popup and UI` --references--> `handCard()`  [INFERRED]
  docs/plans/listing-scans.md → popup/popup.js
- `5.1 Database — `supabase/schema.sql` (extension only; idempotent, rerun before any PC updates)` --references--> `changed()`  [INFERRED]
  docs/plans/listing-scans.md → ui/components.js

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

## Communities (162 total, 20 thin omitted)

### Community 0 - "viagogo-event.js"
Cohesion: 0.07
Nodes (41): changeItem(), changesTable(), chip(), comparePanel(), describe(), detail(), fillAddress(), freeSeats() (+33 more)

### Community 1 - "Viagogo Site Adapter"
Cohesion: 0.07
Nodes (64): Names, buyBox(), buyEdit(), checkedText(), compareGrid(), comparesBox(), deleteRequestFor(), diffsFor() (+56 more)

### Community 2 - "Notify & UI Components"
Cohesion: 0.09
Nodes (65): 4.4 Extension: popup and shared UI, 7. Edge cases and risks, 6.4 Extension — popup / UI / drawer, addForm(), bulkBar(), busy(), button(), buyField() (+57 more)

### Community 3 - "eBileta Sector Map"
Cohesion: 0.07
Nodes (61): applyPageTheme(), create(), copyFace(), doScan(), flipSide(), loadOpen(), mount(), orphaned() (+53 more)

### Community 4 - "Background Service Worker"
Cohesion: 0.06
Nodes (53): ALARM, answer(), autoCheckEvent(), blockedByUpdate(), boot(), buildState(), buyOf(), checkStore() (+45 more)

### Community 5 - "Viagogo Core Parsing"
Cohesion: 0.11
Nodes (14): blocksOf(), cardOf(), listFooter(), listingCardOf(), mapNumberOf(), parseCard(), readEventInfo(), readLayout() (+6 more)

### Community 6 - "market.js"
Cohesion: 0.11
Nodes (22): byPrice(), compareMine(), compareStanding(), emptyStore(), fingerprintOf(), fitsQty(), matchSignedOut(), mergeScans() (+14 more)

### Community 7 - "Popup UI"
Cohesion: 0.09
Nodes (58): archiveButton(), dateTile(), dayOf(), deleteEvent(), eventBlock(), eventExtras(), featuresButton(), field() (+50 more)

### Community 8 - "Extension Manifest"
Cohesion: 0.08
Nodes (25): action, default_icon, default_popup, default_title, background, service_worker, content_scripts, 128 (+17 more)

### Community 9 - "Last Sales Analysis"
Cohesion: 0.08
Nodes (15): blocksOf(), compare(), eventDay(), eventLine(), isPastWhen(), nextTarget(), parseToast(), priceSplit() (+7 more)

### Community 10 - "Core Utilities"
Cohesion: 0.09
Nodes (16): byteLength(), cut(), dayStamp(), eventInfo(), fmtAt(), fmtClock(), inDailyWindow(), listingId() (+8 more)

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
Cohesion: 0.07
Nodes (26): addRequest(), bumpSector(), cancelReservation(), checkoutTicketRows(), confirmReservation(), CRITERIA, deleteRequest(), keepViagogoSector() (+18 more)

### Community 15 - "eFinity Content Script"
Cohesion: 0.23
Nodes (22): actState(), bestBlock(), chosenBox(), convert(), copyForViagogo(), currencyPicker(), drawOutline(), hold() (+14 more)

### Community 16 - "core/profit.js"
Cohesion: 0.14
Nodes (15): breakEvenAsk(), buyPriceOf(), currencyOf(), formatLek(), formatMoney(), fxNote(), fxStamp(), lekAt() (+7 more)

### Community 17 - "Posttick Site Adapter"
Cohesion: 0.14
Nodes (22): aliasSector(), buildCategories(), buildLayout(), catSlug(), decodeSeatsio(), eventCategories(), eventUrl(), fetchSeatsio() (+14 more)

### Community 18 - "Viagogo Event Browser Test"
Cohesion: 0.09
Nodes (16): ring(), wav(), EXT, FILES, findChrome(), HERE, launch(), openDrawer() (+8 more)

### Community 19 - "openRequests"
Cohesion: 0.21
Nodes (12): byEventNumber(), checkOpenSectors(), featureCtx(), featureUsers(), muffled(), onSaleNow(), openRequests(), scanEvent() (+4 more)

### Community 20 - "Viagogo Last-Sale Capture"
Cohesion: 0.23
Nodes (18): StubHub, blocked(), boot(), busy(), capture(), checkOnOpen(), due(), eventHere() (+10 more)

### Community 22 - "eBileta Checkout Drawer"
Cohesion: 0.26
Nodes (18): accountForm(), boot(), eventFor(), groupsOf(), limitOf(), mount(), participants(), purchase() (+10 more)

### Community 23 - "Viagogo Sales Browser Test"
Cohesion: 0.12
Nodes (12): CARD2, EXT, FILES, findChrome(), launch(), openTab(), tab, SALES (+4 more)

### Community 25 - "schema.test.mjs"
Cohesion: 0.03
Nodes (39): AB, again, airAgain, airStands, CASTS, curs, D7, D8 (+31 more)

### Community 26 - "eFinity Site Adapter"
Cohesion: 0.21
Nodes (12): attr(), barSeats(), barTables(), eventFromUrl(), extraFromUrl(), humanize(), loadEvent(), num() (+4 more)

### Community 27 - "settings.js"
Cohesion: 0.07
Nodes (27): 11. Order of work, 12. Rollout (the owner's steps), 13. Problems to expect, 1. What the owner asked for (2026-12-01), 2. How it behaves (for the README and help), 3.1 `vg_scans` becomes the team's, 3.2 `vg_scan_days` (new), 3.3 `save_vg_scan(p_scan jsonb, p_replace bigint default null, p_auto boolean default false)` (+19 more)

### Community 28 - "eBileta Kosovo Browser Test"
Cohesion: 0.16
Nodes (13): CSS, entry, EVENTS, EXT, findChrome(), HERE, launch(), manifest (+5 more)

### Community 29 - "Local Store & Cache"
Cohesion: 0.25
Nodes (14): cacheGet(), cacheKey(), cacheSet(), EMPTY_MIRROR, emptyMirror(), ensureDevice(), LOCAL_DEFAULTS, model() (+6 more)

### Community 30 - "Last-Sale Browser Test"
Cohesion: 0.13
Nodes (12): EXT, FILES, findChrome(), launch(), LOADS, openTab(), tab, sellPage() (+4 more)

### Community 31 - "4.3 Extension: service worker"
Cohesion: 0.19
Nodes (18): eventByIdSM(), createEvent(), deleteVenue(), eventFields(), moveOnto(), problems(), purchaseIds(), savePricesForTeam() (+10 more)

### Community 32 - "eBileta Checkout Browser Test"
Cohesion: 0.14
Nodes (12): entry, EXT, findChrome(), HERE, launch(), manifest, openTab(), tab (+4 more)

### Community 33 - "as"
Cohesion: 0.06
Nodes (33): accept(), addReq(), as(), cas(), compactV(), delOld(), delV(), dlink() (+25 more)

### Community 34 - "Listings Tests"
Cohesion: 0.14
Nodes (8): assert, event, fs, path, ROOT, test, vm, W

### Community 35 - "Phone Commands & Buttons"
Cohesion: 0.24
Nodes (11): add command, done / undo / del commands, Posttick (ticket site), prices command (Posttick), scan command, Notification Buttons (Open map, Scan again, Mark done, Stop, Listing), Viagogo Listing ID, Extras Loop (Choose from List + Repeat with Each) (+3 more)

### Community 36 - "Alert Delivery Controls"
Cohesion: 0.22
Nodes (9): mute / unmute commands, Per-event Auto-check (set event=n poll=), set / settings commands, Back to OK, Cooldown, Mute, Quiet Hours (with let-through for Tickets available now), Summary Notification (every / daily) (+1 more)

### Community 37 - "Viagogo Listings Browser Test"
Cohesion: 0.15
Nodes (10): CARD2, EXT, FILES, findChrome(), launch(), openTab(), tab, SHOTS (+2 more)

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

### Community 45 - "lastsalescan.test.js"
Cohesion: 0.20
Nodes (7): assert, fs, path, ROOT, SALE, test, vm

### Community 46 - "Version Update Check"
Cohesion: 0.43
Nodes (4): blocks(), compare(), pending(), requiredFrom()

### Community 47 - "Product Overview Docs"
Cohesion: 0.22
Nodes (8): Buy tracker (in the app), eBileta checkout drawer (buying accounts), Import JSON from three old trackers, Posttick (seats.io), Seat Tracker Chrome Extension (MV3), Seat Tracker phone app, SHORTCUTS.md, Seat Tracker backlog (TODO)

### Community 48 - "Team Sharing & Infra Docs"
Cohesion: 0.25
Nodes (7): Device management (remove old PCs), Popup (Listings, Events, Settings, Phone, Account, Backup), Supabase shared database (schema.sql), Test suite (unit, PGlite schema, Chrome browser tests), Updates: shared version link to every PC, viagogo last sales (vg_last_sales, just-sold toast), Message inbox in the popup

### Community 49 - "Popup Browser Test"
Cohesion: 0.18
Nodes (8): EXT, findChrome(), launch(), openTab(), tab, SHOTS, sleep(), until()

### Community 50 - "core/layouts.js"
Cohesion: 0.12
Nodes (14): setEventListScan(), codesOfName(), filterOf(), filterUrl(), idsFor(), covers(), afterDelete(), 5.1 Database — `supabase/schema.sql` (extension only; idempotent, rerun before any PC updates) (+6 more)

### Community 51 - "PC Notify Tests"
Cohesion: 0.11
Nodes (14): assert, fs, ITEM, path, ROOT, SK, test, vm (+6 more)

### Community 52 - "score.js"
Cohesion: 0.09
Nodes (26): baseScore(), competitionAdj(), convert(), demandAdj(), demandFromLastSales(), event(), finalScore(), lerp() (+18 more)

### Community 53 - "core/names.js"
Cohesion: 0.09
Nodes (41): learnViagogo(), shortenVenue(), fillVenue(), idsForLabels(), addSeen(), checkOf(), cleanCodes(), codesText() (+33 more)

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
Cohesion: 0.13
Nodes (11): assert, path, preview, ROOT, SK, test, assert, path (+3 more)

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
Nodes (19): Commands, clean(), assert, byId(), EVENT, events, four(), LISTED (+11 more)

### Community 84 - "stubhub-my.mjs"
Cohesion: 0.14
Nodes (25): all(), answer(), api, click(), EVENTS, expect(), EXT, failures (+17 more)

### Community 85 - "render"
Cohesion: 0.16
Nodes (18): changesOwn(), changesView(), controls(), diffBody(), instantCount(), layoutToggle(), olderLine(), otherChanges() (+10 more)

### Community 86 - "checkout-tickets.test.js"
Cohesion: 0.18
Nodes (9): assert, fs, lot, page, path, ROOT, test, vm (+1 more)

### Community 87 - "vital.test.js"
Cohesion: 0.15
Nodes (13): assert, fs, listingOf(), mirror(), path, rig(), ROOT, sharedMirror() (+5 more)

### Community 88 - "ref_node_assert"
Cohesion: 0.07
Nodes (22): assert, DEC1, FX, LINES, test, assert, test, API (+14 more)

### Community 89 - "stubhub-event.mjs"
Cohesion: 0.10
Nodes (14): API(), EXT, FILES, findChrome(), HERE, launch(), LISTINGS, openDrawer() (+6 more)

### Community 90 - "takeList"
Cohesion: 0.09
Nodes (29): addToNote(), afterScan(), baseOf(), claimEvent(), ensureRows(), forLocal(), holdEvent(), keepLocal() (+21 more)

### Community 91 - "core/stubhub.js"
Cohesion: 0.12
Nodes (14): firstPage(), isBotPage(), listFooter(), myListingOf(), myListingsOf(), mySaleOf(), mySalesOf(), objectAt() (+6 more)

### Community 92 - "pricesPanel"
Cohesion: 0.26
Nodes (12): boxOf(), fillPrices(), hereUntil(), pageVenue(), pricesCurrency(), pricesGo(), pricesOfBoxes(), pricesPanel() (+4 more)

### Community 93 - "core/events.js"
Cohesion: 0.10
Nodes (10): apartOf(), listedOf(), lookAlikes(), parseSections(), sectionsOf(), stageFactsOf(), validZone(), venueCheck() (+2 more)

### Community 94 - "team.test.js"
Cohesion: 0.19
Nodes (7): conflicts(), score(), whoIsHere(), assert, now, SK, test

### Community 95 - "faceTable"
Cohesion: 0.23
Nodes (17): faceCell(), faceLine(), faceOf(), faceSeats(), faceSource(), faceStats(), faceTable(), faceView() (+9 more)

### Community 96 - "Plan: listing score — face-value multipliers, section and event scores, prices for untracked events"
Cohesion: 0.12
Nodes (15): 10. Tests, 11. Later, 12. Answered after the review (owner, 2026-12-06), 13. Left to the builder, 14. Rollout (owner), 1. What the owner asked for, and why, 2. The owner's answers, 3. How it behaves (for the README and help) (+7 more)

### Community 97 - "note"
Cohesion: 0.38
Nodes (7): faceBox(), linkFace(), pickFace(), recentReads(), saveFace(), takeFace(), unlinkFace()

### Community 98 - "scandays.test.js"
Cohesion: 0.15
Nodes (10): assert, due(), fs, ME, NOW, path, ROOT, sumOf() (+2 more)

### Community 99 - "saveListings"
Cohesion: 0.20
Nodes (14): cleanAny(), cleanListing(), cleanSale(), cleanShListing(), cleanShSale(), deleteRequests(), keepCardOnly(), keepKnownPrice() (+6 more)

### Community 100 - "ticketalerts.js"
Cohesion: 0.20
Nodes (13): Alerts, leftText(), lotsOf(), message(), namedBy(), noTickets(), openSales(), salePicks() (+5 more)

### Community 101 - "score.test.js"
Cohesion: 0.15
Nodes (9): assert, e106(), NOW, path, ROOT, row(), SK, test (+1 more)

### Community 102 - "market.test.js"
Cohesion: 0.16
Nodes (13): AFTER(), assert, B0, BEFORE(), IN, OUT, q(), row() (+5 more)

### Community 103 - "stubhub.test.js"
Cohesion: 0.14
Nodes (9): assert, MY_EVENTS, MY_LISTING, MY_SALE, path, ROOT, SK, STATE (+1 more)

### Community 105 - "required.test.js"
Cohesion: 0.21
Nodes (10): assert, client(), fs, path, read(), rig(), ROOT, test (+2 more)

### Community 106 - "whose.js"
Cohesion: 0.17
Nodes (11): allocate(), coverOf(), itemsOf(), labelOf(), markOf(), owedOf(), partOf(), partsAll() (+3 more)

### Community 107 - "Plan: events and venues that aren't tied to a ticket site"
Cohesion: 0.18
Nodes (10): 1. The owner's decisions (2026-12-04), 3. Data model at a glance, 4.1 Database (`supabase/schema.sql`), 4.2 Shared core: `core/events.js` (new, copied to the app), 4.6 Docs, 4.8 Release, 4. Phase 1: events and venues, 7. Order of work (every phase) (+2 more)

### Community 108 - "10. Tests"
Cohesion: 0.21
Nodes (14): afterVgStore(), saveFeatures(), loadOf(), marketMoves(), sameViewer(), staleOf(), summaryLine(), sweepMinutes() (+6 more)

### Community 109 - "sites/stubhub.js"
Cohesion: 0.44
Nodes (10): ask(), follow(), groupBy(), renderListings(), renderSales(), scanLine(), scanListings(), scanSales() (+2 more)

### Community 110 - "listing"
Cohesion: 0.40
Nodes (5): ago(), listing(), oldScan(), putScan(), vRow()

### Community 111 - "asClient"
Cohesion: 0.50
Nodes (4): asClient(), eventsSeen(), failsAs(), isMember()

### Community 114 - "0. Where things stand (checked 2026-12-04)"
Cohesion: 0.20
Nodes (15): addTo(), groupSales(), rate(), 0. Where things stand (checked 2026-12-04), 4.1 Database (`supabase/schema.sql`), 4.2 Shared core (copied to the app), 4.3 Extension: service worker, 4.4 Extension: popup and on-site UI (no buttons, D2) (+7 more)

### Community 115 - "handmade.test.js"
Cohesion: 0.12
Nodes (14): assert, DRAFT, fakeModel(), fs, HAND, path, pricesWorld(), Remote (+6 more)

### Community 116 - "doScanEvent"
Cohesion: 0.22
Nodes (10): adoptGuessed(), autoMinutesOf(), cartHoldFor(), doScanEvent(), eventTag(), isGoneSector(), loginWarning(), recordHealth() (+2 more)

### Community 117 - "4.7 Tests"
Cohesion: 0.29
Nodes (11): check(), cleanDetails(), dateText(), draftFromViagogo(), formOf(), matchVenue(), parseLink(), titleOf() (+3 more)

### Community 118 - "fx.test.js"
Cohesion: 0.11
Nodes (14): assert, fs, PAGE, path, ROOT, test, vm, assert (+6 more)

### Community 119 - "Plan: Features per event (each person picks what they get from an event)"
Cohesion: 0.17
Nodes (11): 0. Where things stand (checked 2026-12-05), 11. Release (the owner's steps, in order), 12. Order of work, 13. Points to watch, 1. The owner's decisions (2026-12-05), 1b. Points I settled without asking (the owner may correct them), 3. Data model, 4. Database (`supabase/schema.sql`) (+3 more)

### Community 120 - "names.test.js"
Cohesion: 0.20
Nodes (8): AIR, assert, CCH, fs, path, ROOT, SK, test

### Community 121 - "2. How it behaves (for the READMEs and help)"
Cohesion: 0.15
Nodes (14): 2.1 The checklist, 2.2 Who gets what, 2.3 A box's state, 2.4 Lists, 2.5 What changes for someone who ticks nothing, 2.6 Watching seats: pace and load, 2.7 Not on the checklist, and why, 2. How it behaves (for the READMEs and help) (+6 more)

### Community 122 - "events.test.js"
Cohesion: 0.18
Nodes (8): AIR, assert, DUS, ICC, KONG, NOW, test, VENUES

### Community 123 - "2. How it behaves (for the READMEs and help)"
Cohesion: 0.22
Nodes (9): 2.1 Two kinds of event, one list, 2.2 The New event form (app, popup, viagogo drawer), 2.3 Venues, 2.4 Time, 2.5 Deleting and archiving (4.3), 2.6 Lots on any event (8.1, 8.2, 8.4), 2.7 viagogo links pair exactly (phase 2: 5.1–5.4, 8.3, 9.2), 2.8 A ticket site on a hand-made event (phase 3: 7.2) (+1 more)

### Community 124 - "Seat Tracker in the Chrome Web Store"
Cohesion: 0.22
Nodes (8): Before the first upload, Distribution, Every release, Package, Privacy practices, Seat Tracker in the Chrome Web Store, Store listing, Test instructions (for the reviewer)

### Community 125 - "parseWhen"
Cohesion: 0.43
Nodes (8): fold(), listingKey(), parseDetails(), parseListingCard(), parseWhen(), readSellDetails(), scoreEvent(), titleWords()

### Community 126 - "pickEvent"
Cohesion: 0.25
Nodes (11): linkUrl(), sellUrl(), eventOfVg(), pickEvent(), 5.1 Database, 5.2 Shared core, 5.4 App, 5.5 Docs and tests (+3 more)

### Community 127 - "Plan: selling tickets for someone else, and handing tickets over"
Cohesion: 0.15
Nodes (12): splitLek(), 1. The owner's decisions (2026-12-04), 1b. Smaller points I settled (not asked: say if any is wrong), 3. Data model at a glance, 5.1 Database, 5.2 Extension, 5.3 App, 5.4 Docs, tests, release (+4 more)

### Community 128 - "Seat Tracker privacy policy"
Cohesion: 0.29
Nodes (6): Changes and contact, How long it is kept, Seat Tracker privacy policy, What Seat Tracker handles, Where it is kept and who can see it, Your choices

### Community 129 - "core/stages.js"
Cohesion: 0.26
Nodes (9): autoSellPlan(), eventTime(), eventTimes(), infoTime(), parseSeats(), readDate(), saleStage(), ticketStatus() (+1 more)

### Community 130 - "listingDiffs"
Cohesion: 0.50
Nodes (4): listingDiffs(), listingStatus(), sectionKey(), sectorFor()

### Community 133 - "teamLaneOf"
Cohesion: 0.32
Nodes (8): setStagePin(), laneOf(), pinFor(), pinnedOf(), pinRow(), teamLaneOf(), Task 11: App — Stage on Events and Event, Task 9: Passed — writing the pin (both repos)

### Community 134 - "features.js"
Cohesion: 0.14
Nodes (13): cleanNumber(), ctxFor(), ended(), normalize(), rowOf(), running(), stateOf(), sweptKeys() (+5 more)

### Community 135 - "Task 3: Core + database — the Stage and the Passed pin"
Cohesion: 0.40
Nodes (5): eventFromRow(), eventRow(), searchText(), 9. Shared core and database, Task 3: Core + database — the Stage and the Passed pin

### Community 136 - "settings.js"
Cohesion: 0.11
Nodes (23): badgesOn(), buyLimitsOf(), frac(), fxOverrideOf(), helperPages(), hm(), lastSaleEventsOf(), normalize() (+15 more)

### Community 137 - "sales.js"
Cohesion: 0.24
Nodes (4): emptySum(), saleFromApi(), seatsOf(), sectionParts()

### Community 138 - "Configurable listing scans — implementation plan"
Cohesion: 0.11
Nodes (22): coversEventScope(), deleteStoredScan(), setEventAutoMin(), setEventSweepMin(), sectionStatsOf(), sectionUrl(), selectedSectionOf(), selectedSectionsOf() (+14 more)

### Community 140 - "bar"
Cohesion: 0.14
Nodes (18): autoBox(), autoStateText(), bar(), clearEvent(), compareHere(), loadStatus(), openFor(), openToggle() (+10 more)

### Community 141 - "one"
Cohesion: 0.67
Nodes (3): enrolledRow(), one(), pkCols()

### Community 142 - "scanSummary"
Cohesion: 0.22
Nodes (17): agoText(), compareScans(), dayOf(), diffScans(), keysOf(), kindOf(), mergeSaved(), overlapOf() (+9 more)

### Community 143 - "core/listscan.js"
Cohesion: 0.20
Nodes (13): everyOf(), inScope(), listedSectors(), listingsOn(), minutesOf(), nextDue(), plan(), resolve() (+5 more)

### Community 144 - "listscan-worker.test.js"
Cohesion: 0.18
Nodes (11): assert, EV(), fs, path, plain(), ROOT, SH_SECTIONS, test (+3 more)

### Community 145 - "scoreOf"
Cohesion: 0.17
Nodes (12): bodySig(), faceForScore(), hereFace(), lastSaleScanSig(), lastSalesHere(), pricesRows(), scoreOf(), stageFacts() (+4 more)

### Community 146 - "5.2 Extension — shared core (copied to the app by `npm run sync-core`)"
Cohesion: 0.14
Nodes (15): compactRows(), currencyOf(), expandRows(), scanFromRow(), scanToRow(), snapshotOf(), 5.6 App (`seat-tracker-app`, under its own CLAUDE.md and graphify rules), 4.1 Sell price (+7 more)

### Community 147 - "stages.test.js"
Cohesion: 0.25
Nodes (6): assert, BEFORE, complete, EVENT, getPaid, test

### Community 148 - "Plan: StubHub, read like viagogo"
Cohesion: 0.25
Nodes (7): 1. The owner's decisions (2026-12-05), 1b. Choices I made inside the answers (correct any on approval), 2. Before building, 5. Phase 3: one list with flags, and the Market map, 8. Releasing (once, as 7.16.0), 9. Verification (every phase), Plan: StubHub, read like viagogo

### Community 150 - "matchListing"
Cohesion: 0.29
Nodes (7): forgetEvent(), matchListing(), matchStubhub(), mergeBack(), saveLastSale(), withoutListingId(), 0. Where things stand before this plan (checked 2026-12-04)

### Community 151 - "2. How it behaves (for the READMEs and help)"
Cohesion: 0.29
Nodes (7): 2.1 Whose a ticket is, 2.2 What A sees, 2.3 What B sees (a teammate), 2.4 Someone outside the team, 2.5 The money owed (1.6), 2.6 Transfer (phase 2), 2. How it behaves (for the READMEs and help)

### Community 152 - "render"
Cohesion: 0.15
Nodes (33): addLink(), closePrices(), createBox(), deleteSaved(), dropName(), featuresBox(), lastSalesView(), linkPanel() (+25 more)

### Community 153 - "Viagogo buyer fees: research and data collection"
Cohesion: 0.40
Nodes (4): How `r` could be measured automatically later, Steps to collect the data, Viagogo buyer fees: research and data collection, What we know so far (2026-12-11, 11 logged-in checks)

### Community 154 - "startScan"
Cohesion: 0.11
Nodes (29): boot(), botSeen(), copyCompare(), endPaced(), expandAll(), expandStubHub(), filtersOn(), jobBoot() (+21 more)

### Community 155 - "features-worker.test.js"
Cohesion: 0.18
Nodes (11): assert, event(), fs, path, rig(), ROOT, SH_LINK, SOON (+3 more)

### Community 156 - "5. The drawer (`content/sites/viagogo-event.js`, `content/drawer.css`)"
Cohesion: 0.40
Nodes (5): 5.1 Listings tab, 5.2 Face value tab, 5.3 Scores update, 5.4 Settings, 5. The drawer (`content/sites/viagogo-event.js`, `content/drawer.css`)

### Community 158 - "startsAt"
Cohesion: 0.50
Nodes (4): isOver(), offsetAt(), startsAt(), zoned()

### Community 166 - "features.test.js"
Cohesion: 0.22
Nodes (6): assert, ctx(), ev(), NOW, SH, test

### Community 167 - "boot"
Cohesion: 0.40
Nodes (6): follow(), loadConfirms(), loadEvent(), shReset(), shutdown(), unmount()

## Ambiguous Edges - Review These
- `Change-only Alerting (fresh baseline, what never notifies)` → `Repeat Warnings Until Stop (15 min)`  [AMBIGUOUS]
  NOTIFICATIONS.md · relation: conceptually_related_to

## Knowledge Gaps
- **53 isolated node(s):** `eBileta Participant Data Fields (anagrafica)`, `eBileta Cart Row data-item JSON (staId, eveId, codice, dataInizio)`, `eBileta Online Payment Deadline Notice`, `Guide Content Container (#content)`, `Guide Table of Contents (#toc)` (+48 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 941 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **20 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Task 8: Prices panel — Use here, Save for team` connect `4.3 Extension: service worker` to `eBileta Sector Map`, `Alert Line Formatting`, `scoreOf`, `score.js`, `takeList`?**
  _High betweenness centrality (0.081) - this node is a cross-community bridge._
- **Are the 24 inferred relationships involving `Configurable listing scans — implementation plan` (e.g. with `coversEventScope()` and `deleteStoredScan()`) actually correct?**
  _`Configurable listing scans — implementation plan` has 24 INFERRED edges - model-reasoned connections that need verification._
- **What connects `eBileta Participant Data Fields (anagrafica)`, `eBileta Cart Row data-item JSON (staId, eveId, codice, dataInizio)`, `eBileta Online Payment Deadline Notice` to the rest of the system?**
  _53 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `viagogo-event.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07439613526570048 - nodes in this community are weakly interconnected._
- **Why does `trackedEvent()` connect `takeList` to `viagogo-event.js`, `bar`, `scoreOf`, `4.7 Tests`, `matchListing`, `render`, `startScan`, `4.3 Extension: service worker`, `faceTable`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Should `Viagogo Site Adapter` be split into smaller, more focused modules?**
  _Cohesion score 0.06540825285338016 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Change-only Alerting (fresh baseline, what never notifies)` and `Repeat Warnings Until Stop (15 min)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._