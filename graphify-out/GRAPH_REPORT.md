# Graph Report - seat-tracker-extension  (2026-12-01)

## Corpus Check
- 98 files · ~299,538 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: .css 6, (none) 2)

## Summary
- 1630 nodes · 2813 edges · 111 communities (99 shown, 12 thin omitted)
- Extraction: 87% EXTRACTED · 13% INFERRED · 0% AMBIGUOUS · INFERRED: 369 edges (avg confidence: 0.85)
- Token cost: 262,145 input · 0 output

## Graph Freshness
- Built from commit: `5aed2713`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- viagogo-event.js
- Viagogo Site Adapter
- Notify & UI Components
- eBileta Sector Map
- Background Service Worker
- Viagogo Core Parsing
- Market Price Comparison
- Popup UI
- Extension Manifest
- Last Sales Analysis
- Core Utilities
- HTML Pages & Fixtures
- Seat Rules Engine
- eBileta Site Adapter
- New Event Detection
- eFinity Content Script
- profit.js
- Posttick Site Adapter
- Viagogo Event Browser Test
- Event Scanning
- Viagogo Last-Sale Capture
- sales.js
- eBileta Checkout Drawer
- Viagogo Sales Browser Test
- Viagogo Sales Parsing
- DB Schema Tests
- eFinity Site Adapter
- Settings Normalization
- eBileta Kosovo Browser Test
- Local Store & Cache
- Last-Sale Browser Test
- Remote Sync Cleanup
- eBileta Checkout Browser Test
- Team Pricing
- Listings Tests
- Phone Commands & Buttons
- Alert Delivery Controls
- Viagogo Listings Browser Test
- eFinity Bar Tests
- Removed Sectors Tests
- Team Prices & Drawer Docs
- Event Registration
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
- Sector Sweep Tests
- Request & Purchase Edits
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
- saveScan
- saveListings
- Plan: team scans — hourly, checked before saving, rolled up into daily records
- startScan
- market.test.js
- faceTable
- boot
- note
- marketscans.test.js
- 4. Shared core — `core/market.js` (copied to the app by `npm run sync-core`)
- 7. Steps, in order
- tab
- Plan: store viagogo event scans for analysis ("market scans")
- 3. Database — `supabase/schema.sql`
- 4.5 Removed from core (dead once the listing tables go)
- splitEventTitle
- sales.test.js
- compareScans
- ring
- tab
- marketscans.js

## God Nodes (most connected - your core abstractions)
1. `render()` - 59 edges
2. `el()` - 34 edges
3. `as()` - 20 edges
4. `button()` - 19 edges
5. `render()` - 17 edges
6. `create()` - 17 edges
7. `note()` - 16 edges
8. `requestCard()` - 16 edges
9. `render()` - 16 edges
10. `Plan: team scans — hourly, checked before saving, rolled up into daily records` - 15 edges

## Surprising Connections (you probably didn't know these)
- `5.3 `background.js`, `bg/store.js`` --references--> `doTick()`  [INFERRED]
  docs/plans/team-scans.md → background.js
- `Step 4: The switch and the versions (`core/settings.js`, `core/config.js`, shared)` --references--> `normalize()`  [INFERRED]
  docs/plans/market-scans.md → core/settings.js
- `4.4 `dayOf(scans)` and `dayKey(at)` — the daily record` --references--> `dayOf()`  [INFERRED]
  docs/plans/team-scans.md → popup/popup.js
- `4. Facts this plan relies on (checked 2026-11-30)` --references--> `doTick()`  [INFERRED]
  docs/plans/market-scans.md → background.js
- `Step 5: The service worker` --references--> `doTick()`  [INFERRED]
  docs/plans/market-scans.md → background.js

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

## Communities (111 total, 12 thin omitted)

### Community 0 - "viagogo-event.js"
Cohesion: 0.14
Nodes (22): changeItem(), changesTable(), comparePanel(), describe(), detail(), freeSeats(), gapCell(), ladder() (+14 more)

### Community 1 - "Viagogo Site Adapter"
Cohesion: 0.07
Nodes (63): buyBox(), buyEdit(), checkedText(), compareGrid(), comparesBox(), deleteRequestFor(), diffsFor(), eventBody() (+55 more)

### Community 2 - "Notify & UI Components"
Cohesion: 0.09
Nodes (53): Notify, reply(), addForm(), bulkBar(), busy(), button(), buyField(), buyRow() (+45 more)

### Community 3 - "eBileta Sector Map"
Cohesion: 0.07
Nodes (61): applyPageTheme(), create(), copyFace(), doScan(), flipSide(), loadOpen(), mount(), orphaned() (+53 more)

### Community 4 - "Background Service Worker"
Cohesion: 0.07
Nodes (37): ALARM, autoCheckEvent(), boot(), buildState(), buyOf(), deepMerge(), doTick(), ensureAlarm() (+29 more)

### Community 5 - "Viagogo Core Parsing"
Cohesion: 0.09
Nodes (29): blocksOf(), cardOf(), cleanQuery(), discountOf(), fold(), listFilters(), listFooter(), listingCardOf() (+21 more)

### Community 6 - "Market Price Comparison"
Cohesion: 0.12
Nodes (18): byPrice(), compareMine(), compareStanding(), emptyStore(), fingerprintOf(), fitsQty(), matchSignedOut(), money() (+10 more)

### Community 7 - "Popup UI"
Cohesion: 0.11
Nodes (36): dateTile(), dayOf(), deleteEvent(), eventBlock(), field(), fromToday(), group(), infoOf() (+28 more)

### Community 8 - "Extension Manifest"
Cohesion: 0.08
Nodes (24): action, default_icon, default_popup, default_title, background, service_worker, content_scripts, 128 (+16 more)

### Community 9 - "Last Sales Analysis"
Cohesion: 0.09
Nodes (11): blocksOf(), isPastWhen(), nextTarget(), parseToast(), priceSplit(), priceText(), readToast(), scanPlan() (+3 more)

### Community 10 - "Core Utilities"
Cohesion: 0.11
Nodes (7): byteLength(), dayStamp(), fmtAt(), fmtClock(), inDailyWindow(), parseHM(), splitMessage()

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
Cohesion: 0.08
Nodes (14): CRITERIA, keepViagogoSector(), LISTING_KEYS, loadedAt, loadingEvents, REQUEST_FIELDS, SALE_KEYS, scanChains (+6 more)

### Community 15 - "eFinity Content Script"
Cohesion: 0.23
Nodes (22): actState(), bestBlock(), chosenBox(), convert(), copyForViagogo(), currencyPicker(), drawOutline(), hold() (+14 more)

### Community 16 - "profit.js"
Cohesion: 0.16
Nodes (13): breakEvenAsk(), buyPriceOf(), currencyOf(), formatLek(), formatMoney(), lekAt(), parseMoney(), parseNumber() (+5 more)

### Community 17 - "Posttick Site Adapter"
Cohesion: 0.15
Nodes (20): aliasSector(), buildCategories(), buildLayout(), catSlug(), decodeSeatsio(), eventUrl(), fetchSeatsio(), formatOf() (+12 more)

### Community 18 - "Viagogo Event Browser Test"
Cohesion: 0.13
Nodes (8): EXT, FILES, findChrome(), HERE, launch(), ROW, SECTIONS, SHOTS

### Community 19 - "Event Scanning"
Cohesion: 0.14
Nodes (20): autoMinutesOf(), byEventNumber(), cartHoldFor(), checkOpenSectors(), doScanEvent(), eventTag(), forgetEvent(), isGoneSector() (+12 more)

### Community 20 - "Viagogo Last-Sale Capture"
Cohesion: 0.26
Nodes (16): blocked(), boot(), busy(), capture(), checkOnOpen(), due(), eventHere(), eventOfSession() (+8 more)

### Community 21 - "sales.js"
Cohesion: 0.22
Nodes (7): addTo(), emptySum(), groupSales(), rate(), saleFromApi(), seatsOf(), sectionParts()

### Community 22 - "eBileta Checkout Drawer"
Cohesion: 0.26
Nodes (18): accountForm(), boot(), eventFor(), groupsOf(), limitOf(), mount(), participants(), purchase() (+10 more)

### Community 23 - "Viagogo Sales Browser Test"
Cohesion: 0.14
Nodes (11): CARD2, EXT, FILES, findChrome(), launch(), openTab(), SALES, salesApi() (+3 more)

### Community 25 - "DB Schema Tests"
Cohesion: 0.06
Nodes (40): AB, addReq(), as(), cas(), daysAgo(), db, dlink(), errM() (+32 more)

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

### Community 31 - "Remote Sync Cleanup"
Cohesion: 0.18
Nodes (10): cancelReservation(), cleanSale(), confirmReservation(), deleteRequests(), matchListing(), ownReservation(), saveLastSale(), saveSales() (+2 more)

### Community 32 - "eBileta Checkout Browser Test"
Cohesion: 0.14
Nodes (12): entry, EXT, findChrome(), HERE, launch(), manifest, openTab(), tab (+4 more)

### Community 33 - "Team Pricing"
Cohesion: 0.19
Nodes (7): conflicts(), score(), whoIsHere(), assert, now, SK, test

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

### Community 41 - "Event Registration"
Cohesion: 0.24
Nodes (10): adapterCtx(), adoptGuessed(), ensureEvent(), lostSectors(), mergeSectors(), previewScan(), registerEvent(), registerFromUrl() (+2 more)

### Community 42 - "Alert Line Formatting"
Cohesion: 0.24
Nodes (10): alertLine(), codeOf(), currencyOf(), evalOf(), faceCurrency(), faceFor(), lineFor(), priceTagOf() (+2 more)

### Community 43 - "eBileta Seat Holding"
Cohesion: 0.42
Nodes (8): bestBlock(), cartStrip(), clearHighlight(), highlight(), hold(), holdBox(), renderSlot(), reserve()

### Community 45 - "Last-Sale Scan Tests"
Cohesion: 0.18
Nodes (7): assert, fs, path, ROOT, SALE, test, vm

### Community 46 - "Version Update Check"
Cohesion: 0.25
Nodes (5): compare(), pending(), assert, SK, test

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

### Community 52 - "Sector Sweep Tests"
Cohesion: 0.22
Nodes (7): assert, fs, path, ROOT, test, vm, W

### Community 53 - "Request & Purchase Edits"
Cohesion: 0.25
Nodes (9): addRequest(), bumpSector(), checkoutTicketRows(), deleteRequest(), normalizeCats(), savePurchases(), setArchived(), setListingTrack() (+1 more)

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
Cohesion: 0.22
Nodes (6): assert, path, ROOT, site, SK, test

### Community 75 - "ticketalerts.test.js"
Cohesion: 0.08
Nodes (31): Alerts, Commands, leftText(), lotsOf(), message(), namedBy(), noTickets(), openSales() (+23 more)

### Community 84 - "stages.js"
Cohesion: 0.26
Nodes (9): autoSellPlan(), eventTime(), eventTimes(), infoTime(), parseSeats(), readDate(), saleStage(), ticketStatus() (+1 more)

### Community 85 - "render"
Cohesion: 0.11
Nodes (32): bar(), changesView(), clearEvent(), compareHere(), controls(), deleteSaved(), diffBody(), instantCount() (+24 more)

### Community 86 - "checkout-tickets.test.js"
Cohesion: 0.18
Nodes (9): assert, fs, lot, page, path, ROOT, test, vm (+1 more)

### Community 87 - "vital.test.js"
Cohesion: 0.14
Nodes (13): assert, fs, listingOf(), mirror(), path, rig(), ROOT, sharedMirror() (+5 more)

### Community 88 - "ref_node_assert"
Cohesion: 0.11
Nodes (13): assert, LINES, test, assert, test, assert, test, assert (+5 more)

### Community 89 - "stages.test.js"
Cohesion: 0.25
Nodes (6): assert, BEFORE, complete, EVENT, getPaid, test

### Community 90 - "saveScan"
Cohesion: 0.15
Nodes (23): addToNote(), afterScan(), ensureRows(), forLocal(), keepLocal(), loadConfirms(), loadEvent(), loadSaved() (+15 more)

### Community 91 - "saveListings"
Cohesion: 0.53
Nodes (6): cleanListing(), keepCardOnly(), keepKnownPrice(), keepUploaded(), saveListings(), sweepListings()

### Community 92 - "Plan: team scans — hourly, checked before saving, rolled up into daily records"
Cohesion: 0.13
Nodes (15): 0. Where things stand before this plan, 11. Order of work, 12. Rollout (the owner's steps), 13. Problems to expect, 1. What the owner asked for (2026-12-01), 2. How it behaves (for the README and help), 5.1 `bg/remote.js`, 5.2 `bg/scandays.js` (new; replaces `bg/marketscans.js`) (+7 more)

### Community 93 - "startScan"
Cohesion: 0.16
Nodes (14): bodySig(), expandAll(), filtersOn(), lastSaleScanSig(), lastSalesHere(), maybeAutoScan(), settle(), startScan() (+6 more)

### Community 94 - "market.test.js"
Cohesion: 0.15
Nodes (9): assert, CTX, IN, INFO, marketStore(), OUT, row(), test (+1 more)

### Community 95 - "faceTable"
Cohesion: 0.33
Nodes (13): faceCell(), faceLine(), faceOf(), faceSeats(), faceSource(), faceStats(), faceTable(), faceView() (+5 more)

### Community 96 - "boot"
Cohesion: 0.21
Nodes (12): boot(), follow(), lastSaleRow(), lastSalesView(), listCurrency(), loadFace(), loadView(), noPricePanel() (+4 more)

### Community 97 - "note"
Cohesion: 0.26
Nodes (12): copyCompare(), faceBox(), linkFace(), note(), pasteBox(), pickFace(), publishCompare(), recentReads() (+4 more)

### Community 98 - "marketscans.test.js"
Cohesion: 0.17
Nodes (8): assert, fs, ME, path, ROOT, SIGNED_OUT, test, vm

### Community 99 - "4. Shared core — `core/market.js` (copied to the app by `npm run sync-core`)"
Cohesion: 0.18
Nodes (11): scanFromRow(), scanToRow(), snapshotOf(), 6. The payload (drawer → service worker → RPC), Filters (`VG.listFilters(loc)`), How each derived value is worked out, 4.1 Kind and currency, 4.2 `scanSummary(scan, prev)` — the small JSON stored with each scan (+3 more)

### Community 100 - "7. Steps, in order"
Cohesion: 0.18
Nodes (11): listingId(), viagogoUrl(), 7. Steps, in order, Step 0: Confirm viagogo's filter parameters (manual, owner), Step 10: Release, Step 1: Database, Step 3: The payload (`core/market.js`, shared), Step 4: The switch and the versions (`core/settings.js`, `core/config.js`, shared) (+3 more)

### Community 101 - "tab"
Cohesion: 0.33
Nodes (5): openDrawer(), openTab(), tab, sleep(), until()

### Community 102 - "Plan: store viagogo event scans for analysis ("market scans")"
Cohesion: 0.25
Nodes (6): 1. Goal, 2. Decisions, 3. Not in scope, 5. Database (`supabase/schema.sql`), 8. Risks and notes, Plan: store viagogo event scans for analysis ("market scans")

### Community 103 - "3. Database — `supabase/schema.sql`"
Cohesion: 0.25
Nodes (8): 3.1 `vg_scans` becomes the team's, 3.2 `vg_scan_days` (new), 3.3 `save_vg_scan(p_scan jsonb, p_replace bigint default null, p_auto boolean default false)`, 3.4 `delete_vg_scan(p_id bigint)` — newest only, 3.5 `compact_vg_day(p_event text, p_day date, p_ids bigint[], p_summary jsonb)`, 3.6 Row-level security and grants, 3.7 `sync_status`, `cleanup_old`, drops, 3. Database — `supabase/schema.sql`

### Community 104 - "4.5 Removed from core (dead once the listing tables go)"
Cohesion: 0.70
Nodes (5): eventAtLocal(), marketScanOf(), splitOf(), ticketsOf(), 4.5 Removed from core (dead once the listing tables go)

### Community 105 - "splitEventTitle"
Cohesion: 0.50
Nodes (5): cut(), eventInfo(), readDate(), readTime(), splitEventTitle()

### Community 106 - "sales.test.js"
Cohesion: 0.40
Nodes (4): API, assert, RATES, test

### Community 107 - "compareScans"
Cohesion: 0.83
Nodes (4): compareScans(), diffScans(), pairRows(), sideOf()

### Community 108 - "ring"
Cohesion: 0.67
Nodes (3): ring(), wav(), url()

## Ambiguous Edges - Review These
- `Change-only Alerting (fresh baseline, what never notifies)` → `Repeat Warnings Until Stop (15 min)`  [AMBIGUOUS]
  NOTIFICATIONS.md · relation: conceptually_related_to

## Knowledge Gaps
- **53 isolated node(s):** `eBileta Participant Data Fields (anagrafica)`, `eBileta Cart Row data-item JSON (staId, eveId, codice, dataInizio)`, `eBileta Online Payment Deadline Notice`, `Guide Content Container (#content)`, `Guide Table of Contents (#toc)` (+48 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 583 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `deleteEvent()` connect `Popup UI` to `Remote Sync Cleanup`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._
- **What connects `eBileta Participant Data Fields (anagrafica)`, `eBileta Cart Row data-item JSON (staId, eveId, codice, dataInizio)`, `eBileta Online Payment Deadline Notice` to the rest of the system?**
  _53 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `viagogo-event.js` be split into smaller, more focused modules?**
  _Cohesion score 0.13846153846153847 - nodes in this community are weakly interconnected._
- **Why does `Remote` connect `Remote Sync Cleanup` to `saveListings`, `Request & Purchase Edits`, `Popup UI`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `Viagogo Site Adapter` be split into smaller, more focused modules?**
  _Cohesion score 0.06853146853146853 - nodes in this community are weakly interconnected._
- **Why does `Plan: store viagogo event scans for analysis ("market scans")` connect `Plan: store viagogo event scans for analysis ("market scans")` to `4.5 Removed from core (dead once the listing tables go)`, `4. Shared core — `core/market.js` (copied to the app by `npm run sync-core`)`, `7. Steps, in order`, `startScan`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Change-only Alerting (fresh baseline, what never notifies)` and `Repeat Warnings Until Stop (15 min)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._