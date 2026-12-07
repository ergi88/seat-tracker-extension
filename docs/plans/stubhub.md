# Plan: StubHub, read like viagogo

Status: **all five phases built in both repos, and the whole of it ships as one release: ext 7.16.0 /
core 3.8.0** (the owner's call, 2026-12-08: nothing was pushed between phases, so no phase gets a
version of its own; 7.16.0 also carries the other work going onto main before it ships). Phase 1
(section names) built 2026-12-05/06; phase 2 (StubHub event scans) 2026-12-06; phase 3 (one list with
platform flags, the Market map) 2026-12-06, no database change; phase 4 (your StubHub listings and
sales) 2026-12-07, database change: see section 6's "As built"; phase 5 (Features and pushes for
StubHub) 2026-12-08, no database change. None is committed; run `supabase/schema.sql` first.** Phase 2's findings and where
it differs from section 4 are at the end of section 2.
- **Section 1:** the owner's decisions, made 2026-12-05 question by question. Don't reopen them when
  building.
- **Section 1b:** choices I made inside those answers. The owner may correct any of them on approval.
- **Sections 3–7:** five phases of building, all released together as 7.16.0.
- **Phases 2 and 4 need the StubHub captures** (section 2). Phase 1 does not.

---

## 0. Where things stand (checked 2026-12-05, ext 7.15.0 / core 3.7.0, committed)

**Nothing reads StubHub.** The manifest has no StubHub permission. Events and venues (decision 6.1)
left StubHub reading for this plan. What StubHub already has:
- links on events (`events.links`, `{ market: 'stubhub', id }`, one event per StubHub event:
  `link_taken`);
- listings and sales typed by hand in the app (`sh:<number>`, market `stubhub`), and **Sold on
  StubHub…** in the popup and the app;
- the double-sale alarm.

StubHub listings are not team prices. StubHub answers 403 to automated fetches, so everything is read
in the user's own browser, from the page, as on viagogo.

**What viagogo has that StubHub mirrors:**
- the drawer: `content/sites/viagogo-event.js`, with page reading in `core/viagogo.js` (`readRows`,
  `showMoreButton`, `listFilters`, `readSections`);
- the team's stored scans: `vg_scans`, `vg_scan_days`, `save_vg_scan`, `bg/scandays.js`,
  `core/market.js` (`snapshotOf`, `kindOf`, `scanSummary`, `worthSaving`, `diffScans`,
  `compareScans`, `dayOf`);
- your listings and sales: `content/sites/viagogo.js`, `bg/events.js` (`saveListings`, `saveSales`,
  `sweepListings`);
- the Features pushes: `core/features.js`, `bg/alerts.js`.

**How sectors work today:**
- An event's sectors come from its ticket site (`events.sectors`) or its venue's sections.
- `SK.viagogo.sectorFor` matches a viagogo name to **one** sector: a remembered pick in
  `events.extra.viagogo.sectors`, else `SK.resolveSector`, else "pick". It never guesses.
- Face value has its own per-PC picks, and a "split" match for one name over several sectors.
- Nothing knows that a name covers a whole tribune, and nothing compares the names of two platforms.

**The app's map:**
- One drawing per venue (`src/lib/venues.js`); a sector's code is its drawn shape.
- Listing badges already ignore the market.
- The Sales mode reads only viagogo's last sales.
- Zone-only sales ("Parkett") show as chips under the map.

## 1. The owner's decisions (2026-12-05)

**Facts**

| # | Answer |
|---|---|
| F-1 | Uses **stubhub.ie** |
| F-2 | The StubHub seller account is a **separate login** from viagogo |
| F-3 | A viagogo listing does **not** appear on StubHub by itself (nor the reverse) |
| F-4 | StubHub shows **the same prices** signed in and signed out |
| F-5 | StubHub **marks your own listings** on its event page |
| F-6 | StubHub has a with/without fees switch; the owner keeps **with fees** |
| F-7 | StubHub's event page has a **clickable seat map** |

**Decisions**

| # | Question | Decision |
|---|---|---|
| A1 | Pages read | Event pages + My listings + My sales (no sell pages) |
| A2 | Order | **Five phases** (sections 3–7), built in turn and released together as 7.16.0 (changed 2026-12-08; first answer: each released on its own) |
| A3 | Version | **7.16.0 / core 3.8.0** for the whole of it (changed 2026-12-08; first answer: each later phase bumps again) |
| A4 | Sites | **stubhub.ie only** |
| B1 | Permission | **Optional**: nothing switches off; each PC presses **Turn on StubHub** |
| B2 | Store docs | `docs/webstore.md` and `PRIVACY.md` name StubHub |
| C1 | Pairing | Exactly by the event's StubHub links; with none, guess by title and date (never an event that already has a StubHub link) |
| C2 | Page bar | The same bar as viagogo: **Create event from this page** / **Add to #n?** |
| C3 | New link | Ask first, then move what carries it (**Link and save**) |
| C4 | Same event? | A shared StubHub event counts |
| D1 | Sectors list | **Per venue**, the team's; an event can override a name |
| D2 | Filled from | Sections with listings + the platform's own map section list |
| D3 | When | From the first scan of either platform; later scans add new names; never removed by itself; a person can delete a name |
| D4 | Auto match | Today's rules, no guessing; anything uncertain stays **not mapped** |
| D5 | Tribune name | The tribune's sectors **outlined together** on the map with the count on the group; lists read "Parkett (Parkett Links, Mitte, Rechts)" |
| D6 | Finer names | Go into that map sector; each listing keeps its own name |
| D7 | Who maps | Anyone, in the drawer and in the app |
| D8 | Map check | A **Sections check** per event (drawer + app) and a warning while something is not mapped |
| D9 | No drawing | Maps onto the event's sectors or the venue's sections; with neither, **Use these as the venue's sections** (asks first) |
| D10 | Old picks | The list replaces viagogo's per-event learning (old picks copied in once); Face value tries the list first and keeps its per-PC picks |
| D11 | Mapping changed | Saved listings, sales and last sales are **matched again** |
| D12 | Backfill | Lists are built from the scans already stored, straight away |
| E1 | Drawer | The same drawer on StubHub: Scan, Stop, Clear, Save scan, Changes, Face value, Features, stand chips; no Last sales tab |
| E2 | Reading | Press StubHub's **Show more** to the end and read the page; nothing else pressed |
| E3 | Hourly | Once an hour per StubHub event for the team, its own hour and hold |
| E4 | Switch | Its own per-PC switch, on by default |
| E5 | Fees | Scan only with no filter on; fees become part of the scan's kind |
| E6 | Bot check | This PC pauses StubHub's automatic scans for 6 h; viagogo goes on |
| E7 | Storing | Exactly like viagogo |
| E8 | Signed-out compare | Not on StubHub |
| E9 | Sell button | Yes, if the captures show the address |
| F1 | Merged lists | **Both**: market listings and your own listings |
| F2 | Old scan | Greyed after **24 h** |
| F3 | Flag | Chips **vg** / **SH**, filter **All / viagogo / StubHub** |
| F4 | Currency | **Dollars** at the team's rate of the day; the price as shown on hover |
| F5 | Rank | Per platform, plus a **cheapest anywhere** column |
| F6 | Same tickets on both | Show both; pair look-alikes ("also on viagogo"); count them once |
| F7 | Changes | Per platform, with a switch |
| F8 | Team real prices | The team's StubHub listings count, flagged |
| G1 | Wording | StubHub: **removed**; viagogo keeps **estimated sold** |
| G2 | Fewer tickets | Count as removed tickets |
| G3 | Where removals count | Only StubHub's own Changes, daily records and the Removed push |
| G4 | Your own gone | Checked against your StubHub reads: **sold** or **ended** |
| H1 | My listings | Read |
| H2 | Typed listings | Kept; a read one with the same number updates it; typing stays possible |
| H3 | My sales | Read; a read sale updates the typed one; **Sold on StubHub…** stays as a fallback |
| H4 | Profit | Like viagogo |
| H5 | Alarm | Stops by itself on a read showing the listing ended or lowered |
| H6 | On StubHub's page | Sidebar list only |
| H7 | Requests | Not now (requests stay viagogo's) |
| H8 | Team prices | StubHub listings join, with "StubHub" in the line |
| H9 | Clean-up | Like viagogo |
| I1 | Features | The viagogo boxes become **Marketplace** boxes covering both platforms; Last sale stays viagogo's |
| I2 | Removed push | "[12] Albania vs Serbia · StubHub · 6 tickets removed since 14:05", from the same N as Estimated sales |
| I3 | Not scanned lately | Also for StubHub links |
| I4 | Last sale | viagogo only |
| I5 | Summary / `events` | StubHub's scan age next to viagogo's; no new commands |
| J1 | App scans page | **Market scans** (both platforms, a switch, the merged list) |
| J2 | Event page | **StubHub event** chip, and **Sell on StubHub** if known |
| J3 | Map | Build the **Market** mode now (the parked TODO.md listings map) |
| J4 | Sales map / Sold | viagogo only |
| K1 | Scan tables | The same tables gain a `market` column (viagogo by default) |
| K2 | Storage | Accepted |
| K3 | Require | **7.16.0** is required once live (changed 2026-12-08; first answer: each phase required on its own) |
| L1 | Read-only | Never log in, buy, list, edit or delete on StubHub; only "Show more"; nothing in the background |
| L2 | Own reads | From StubHub's own list on the page, with your login, only when you are there |
| L3 | Fixtures | Scrubbed copies in the public repo |

## 1b. Choices I made inside the answers (correct any on approval)

1. **Permission:**
   - The optional permission is `https://*.stubhub.ie/*`, so it also covers any `my.` or `sell.` host
     the captures show.
   - A content script for an optional host has to be registered once it is granted
     (`chrome.scripting.registerContentScripts`). That needs the `scripting` permission, which shows
     no warning and switches nothing off.
   - **Turn on StubHub** lives in Settings → On-site panels. Until it is pressed, the popup says
     "StubHub is off on this PC".
2. **Names are stored as codes, not sector ids:** a new team table `section_names`. Ticket-site
   sectors, venue sections and the app's drawing share codes, so one row serves every event at the
   venue.
3. **A name that matches several sectors** with the same number (viagogo "210" over "210 RIGHT P" and
   "210 LEFT K", Face value's "split") is **not** mapped by itself. It is offered as a one-press
   suggestion: "Looks like 210 RIGHT P + 210 LEFT K: **Accept**". This keeps D4's "no guessing".
4. **A name can be marked Not a section** (parking, packages), so it stops warning in the check.
5. **The StubHub event's number on your listings and sales** goes in new columns
   (`listings.sh_event_id`, `sales.sh_event_id`). `vg_event_id` keeps meaning viagogo, because
   StubHub listings typed in the app already carry their lot's *viagogo* event there.
6. **StubHub scans in `vg_scans` and `vg_scan_days`:**
   - The number goes in `vg_event_id` with `market = 'stubhub'`. The column keeps its name, so PCs
     on 7.15 keep working.
   - The hour's lease is `shscan:<id>`; viagogo's stays `vgscan:<id>`.
7. **A StubHub scan's kind** is its currency + fees. Signed in or out doesn't split it, since StubHub
   shows everyone the same price (F-4). viagogo's kind is unchanged.
8. **One drawer file, not a copy:**
   - `content/sites/viagogo-event.js` becomes the drawer for both platforms, driven by a small
     platform object: how to read the page, ids, storage keys, words, which tabs.
   - StubHub's page reading goes in a new `core/stubhub.js`, shared with the app.
9. **Look-alike pairs (F6)** need all of these:
   - the section mapped to the same map sector(s) on both platforms;
   - the same row;
   - the same ticket count;
   - a price within 2 % in dollars.

   Unmapped sections never pair.
10. **Dollars (F4)** use the team's rate of the scan's day. A price with no rate stays as shown,
    sorted last, with "no rate".
11. **StubHub link addresses:** the stored URL. A number-only link opens
    `https://www.stubhub.ie/event/<id>`.
12. **The same notification kinds and switches** carry both platforms. The text names the platform;
    there are no new per-kind switches.
13. **Where the Sections check sits:**
    - the drawer: a new **Sections** tab;
    - the app: on top of the event page's **Sectors** tab, plus a line on the event page while
      names are not mapped;
    - Settings → Venues shows each venue's names.
14. **The merged market list in the drawer** opens on **All**, with the page's own platform first in
    ties.

## 2. Before building

**Captures, needed before phases 2 and 4.**

For each page:
1. Open DevTools → **Network** and tick **Preserve log**.
2. Load the page and scroll or press "Show more" to the end.
3. Right-click in the request list → **Save all as HAR with content**.
4. Also save the page with **Ctrl+S → Webpage, complete**.

The pages:
- a stubhub.ie event page, signed in with no filters (best: one of ours with your listing);
- the same event page signed out;
- your My listings page;
- your My sales page;
- optional: the sell page and the "listing created" page.

Keep the captures outside both repos (e.g. `Downloads\stubhub-captures`). Phase 2 starts by writing
`core/stubhub.js` from them, so its field list is settled then. Anything unexpected in them (no
"Show more", no listing numbers, a different seller host) is brought back as a question before
building on it.

**What a live stubhub.ie event page showed (2026-12-05, signed out, in a normal browser):**
- Address: `https://www.stubhub.ie/<slug>/event/<id>/` (e.g. `/event/107258694/`); the tab title
  says "StubHub UK". Sell link: `/sell/sellTicket?eventIds=<id>`.
- The page carries its data in a script: `window.__INITIAL_STATE__ = {…}` (about 270 KB). A content
  script cannot read the page's `window`, so it reads that script tag's text.
  - `event.venueConfig.seatingZones[]`: `{ id, name, seatingSections: [{ id, name }] }`, e.g. zone
    692026 "Shortside Lower" holding sections like "Shortside Lower 016". This is StubHub's own
    section list (D2), with the tribune (zone) each section sits in.
  - `listings.data[]` (the first 20): `sectionId`, `sectionName`, `zoneId`, `zoneName`,
    `price { amount, currency }`, `sellerOwnInd` (your own listing, F-5), `splitVector`, …
  - `listings.sectionStats[]`: per section `totalListings`, `totalTickets`, `minTicketPrice`, …
- The list is `<li class="RoyalTicketListPanel …">` with `.SectionRowSeat__sectionTitle` (section),
  `.SectionRowSeat__row` ("Row 14"), the ticket count ("1 ticket", "1 - 3 tickets") and
  `.PriceDisplay__price` ("€79", "each").
- The map is Mapbox (a canvas, no SVG sections); its price pins carry
  `data-section-id="zone-<zoneId>"`.
- Names: numbered sections are zero-padded ("016") under a zone name; some listings name only the
  zone ("Longside Lower", "Shortside Upper"): tribune names for D5.
- Still to see from the captures: the "Show more" button, the fees switch, the bot page, and the
  signed-in marks.

**What the owner's signed-in page showed (2026-12-06, Claude in Chrome; replaces the captures for
phase 2).** Event 107524102, the owner's listing in Section 107 (`?sid=3322292`):
- **No "Show more".** The list (`div.RoyalTicketList__container`, rows `li.RoyalTicketListPanel`,
  no ids on them) loads 20 more each time it is scrolled to its end (`.RoyalInfiniteScroll__Loader`),
  from `/bfx/api/search/inventory/v2/listings?start=<n>&rows=20&eventId=…`, which answers
  `{ start, rows, totalListings, currency, listing: [] }`. The same address asked from outside the
  page answers **401** (the page adds its own auth).
- A listing: `price { amount, currency }` (the event's currency, and it follows the fees switch),
  `sectionId`, `sectionName`, `zoneId`, `zoneName`, `splitVector`, `sellerOwnInd` (1 on yours),
  `seats[{ listingId, row, seatNumber }]` (the listing number is only in `seats`), `faceValue`.
- **My Listing**: your own row has `.RoyalTicketListPanel__mylistingstring` "My Listing" (red).
- **The fees switch**: `input#price-with-fees` ("Show prices with estimated fees"); turning it off
  adds `?priceWithFees=false` and the prices drop (€662 → €508). StubHub's default is on.
- Signed in, the header says **Sign Out**. StubHub drops the session now and then (the owner).
- The robot page: never seen by the owner; the usual signs are looked for.

**Where phase 2 differs from section 4 (owner-approved 2026-12-06):**
- **Scroll instead of Show more**, and the listings come from **the page's own answers**: a small
  script in the page's world (`content/sites/stubhub-page.js`, registered at document_start with
  `chrome.scripting` once the optional permission is given) copies each answer of the list address
  to the drawer. Seat Tracker never asks StubHub for anything itself.
- **Fees always off for stored scans** (the owner: "we will always have the estimated fees off, same
  as we do in viagogo"): with the switch on nothing is stored; scanning by itself opens the page with
  `?priceWithFees=false` once per event in the tab, and StubHub then keeps it in that browser.
- **Kind** `sh|<currency>` (everyone sees the same price; signed in only marks yours).
- Stored scans: `vg_scans.market` / `vg_scan_days.market` (PK market, event, day); the lease
  `shscan:<event>`; `link_event_items(…, p_sh_ids)` moves an event's StubHub scans when it links
  them; `vg_scan_latest(ids, market)`. A robot page pauses this PC's StubHub scans by themselves for
  6 hours (`shBlockedUntil`).

**Every phase:** run `supabase/schema.sql` in Supabase **before** any PC updates or the app deploys.

---

## 3. Phase 1: the section names list (needs no captures)

**What it does**
- **Each venue has a names list**, shared by the team. An event with no venue has its own.
  - Each name a platform uses (viagogo now, StubHub from phase 2), and what it is on our map: one
    sector, several (a tribune), not mapped yet, or Not a section.
  - An event can override a venue's name.
- **The PC that stores a scan adds its names** (D2, D3):
  - the sections with listings, plus viagogo's own map list (`VG.readSections`, unused until now);
  - new names are matched by today's rules (D4) or left not mapped;
  - nothing is removed by itself.
- **Once, after the update** (D10, D12), a PC holding the lease `names`:
  - builds lists from every stored scan and daily record;
  - `schema.sql` copies viagogo's old per-event picks (`extra.viagogo.sectors`) in as picked names.
- **`SK.viagogo.sectorFor` reads the list first** (event override, then venue), then today's rules.
  - One code: `matched`.
  - Several codes: a new answer `zone`, with the codes. The row gets no sector, and the map draws its
    group.
  - Picking a sector for a listing (`learnViagogo`) now writes a picked name.
- **Mapping (D7):** anyone, in the drawer's **Sections** tab or in the app.
  - Pick one sector, several (a tribune), or **Not a section**.
  - **Accept** takes a suggestion (1b.3). A name can be deleted.
  - Saving matches again (D11): every saved listing, sale and last sale with that name on the venue's
    events gets its sector read again, everyone's, in one database step.
- **Sections check (D8):**
  - One row per map sector: its viagogo name(s), its StubHub name(s) (from phase 2), and listings on
    each from the newest stored scan.
  - Under it: names not mapped (each with its picker), tribune names with what they cover, and map
    sectors no platform sells.
  - The event's page and the drawer's bar say "3 viagogo names not mapped" until they are.
- **No drawing (D9):** the list maps onto the event's sectors (ticket site) or the venue's sections.
  With neither, **Use these as the venue's sections** (asks first, then fills `venues.sections`).
- **Tribunes on the map (D5), in the app:**
  - your listings and lots on a tribune name are drawn on the group (its sectors outlined together,
    the count on the group);
  - viagogo's Sales mode does the same for a mapped tribune name: no chip any more once it is mapped.

**Database (`supabase/schema.sql`)**
- **`section_names`** (the team's):
  - columns: `id`, `venue_id → venues` (cascade), `event_key → events` (cascade, for an override or an
    event with no venue), `market` (`viagogo` | `stubhub`), `name_key`, `label`, `platform_id` (map
    sprite or section id), `codes text[]`, `how` (`auto` | `picked` | `off`), `first_seen`,
    `last_seen`, `updated_by`, `updated_at`;
  - unique on (venue, event, market, name_key);
  - a check trigger: lengths, at most 60 codes;
  - RLS: the team reads, inserts, updates and deletes.
- **`name_key(text)`:** accents off, upper case, letters and digits only. It is the same as the new
  JS `SK.names.keyOf`, and a test holds the two to it.
- **`rematch_names(p_id)`** (members only, security definer): the row's venue events (or its event),
  same market. It covers `listings`, `sales` and `vg_last_sales` whose `name_key(section)` matches:
  - one code → `sector_of_text`;
  - otherwise null.
- **The one-time copy of `extra.viagogo.sectors`:** codes come from the event's sectors; safe to rerun
  (`on conflict do nothing`).
- **`sync_status`** counts `section_names`.

**Extension**
- **New `core/names.js`** (shared with the app):
  - `keyOf`, `listFor(ev, venue, rows, market)`;
  - `match(label, sectors, site)`: `SK.resolveSector` plus Face value's side words and number core;
    it returns one certain code, a suggestion, or none;
  - `codesOf`, `addSeen`, `checkOf(ev, rows, scans)` (the Sections check model).
- **`core/viagogo.js`:** `sectorFor` reads the names list first and gains the `zone` answer.
- **New `bg/names.js`:** adding names after a stored scan, the one-time build (lease `names`),
  mapping, Accept, delete, Use as the venue's sections, and calling `rematch_names`.
- **Other extension files:**
  - `bg/remote.js`: pull and push `section_names`, the RPC; mirror field `m.sectionNames`;
  - `bg/events.js`: `learnViagogo` writes a picked name; its event memory stays;
  - `background.js`: messages and state;
  - `content/sites/viagogo-event.js`: the **Sections** tab and the bar's warning; names from
    `VG.readSections` sent after a scan;
  - `core/face.js`: tries the list first;
  - `core/help.js`;
  - `manifest.json` and the SW `importScripts`: `core/names.js`.

**App**
- `scripts/sync-core.mjs` `FILES` and `src/lib/sk.js`: `core/names.js`.
- `shapes.js` / `sync.js`: the `sectionNames` spec. `model.js`: `ev.names`, the check and the warning.
- `actions.js`: `mapName`, `acceptName`, `deleteName`, `useAsVenueSections`, calling
  `rematch_names`. `tests/boundary.test.js`: `section_names` and `rematch_names` only in
  `lib/actions.js`.
- `Event.svelte` (the check on top of Sectors, the warning line), a new `routes/NameSheet.svelte`
  (pick sectors), `VenueSheet.svelte` (the venue's names).
- `StadiumMap.svelte` and `sold.js`: draw a tribune name on its group, in seats mode and in Sales
  mode.

**Docs:**
- the extension README: a "Section names" part under Events, the drawer's Sections tab, the Files
  list;
- the app README: Sectors and Venues;
- `core/help.js`.

**Tests**
- **Extension:**
  - `tests/names.test.js`: keys (JS = SQL), today's matching, a suggestion never mapped by itself,
    override before venue, Not a section, `zone` from `sectorFor`, the check model;
  - DB: the table's rules, `rematch_names` across two users, the copy from `extra.viagogo`, a rerun
    changing nothing;
  - `tests/browser/viagogo-event.mjs`: the Sections tab, mapping a name, a tribune, Use as the
    venue's sections.
- **App:** model (`ev.names`), boundary, a group outline on the map, a tribune's sales on its group.

## 4. Phase 2: StubHub event scans (needs the captures)

**What it does**
- **Turn on StubHub** (per PC, Settings → On-site panels). After that, the drawer opens on every
  stubhub.ie event page.
- **The drawer (E1):**
  - the same as viagogo's: Scan (presses **Show more** to the end), Stop, Clear, Save scan, Changes,
    Face value, Features, stand chips and Sell (if known);
  - no Last sales tab and no signed-out compare;
  - your own listings are found by StubHub's own label (F-5).
- **By itself (E3, E4):**
  - at most once an hour per StubHub event for the team;
  - its own switch, **Scan and store StubHub event pages by themselves**;
  - its own gate and hold (lease `shscan:<id>`);
  - the same skip rule, daily records and "delete the newest only" (E7).
- **Filters and the bot check:**
  - a StubHub filter on stops the scan, as on viagogo;
  - with or without fees is part of the scan's kind (E5);
  - StubHub's bot page pauses this PC's StubHub scans for 6 h and says so (E6).
- **Which event (C1–C4):**
  - the event whose StubHub links hold the page, else the guess;
  - the bar **Create event from this page** / **Add to #n?** (New event filled from StubHub's page);
  - **Link and save** moves StubHub scans (phase 4 adds listings and sales);
  - **Same event?** counts a shared StubHub event.
- **Words (G1–G3):** in StubHub's summaries, Changes and daily records, gone listings and fewer
  tickets read **removed**, never sold. Nothing of StubHub reaches the Sales map, the Sold tab or
  "Just sold".
- **The names list** gets StubHub's names, from listings and StubHub's map (F-7), with market
  `stubhub`. The Sections check fills its StubHub column.

**Database**
- `vg_scans.market` (default `viagogo`), unique on (`market`, `vg_event_id`, `scanned_at`).
- `vg_scan_days`: primary key moved to (`market`, `vg_event_id`, `day`), safe to rerun.
- `save_vg_scan`, `delete_vg_scan`, `compact_vg_day` and `vg_scan_latest` take the market. A call
  without one is viagogo's, so older PCs keep working.
- `event_of_market(market, id)` (`event_of_vg` stays as viagogo's).
- `link_event_items` and the phase-2 helpers also take StubHub ids.
- `merge_into_site_event` already moves by event, so StubHub scans go with it.

**Extension**
- **`manifest.json`:** `optional_host_permissions: ["https://*.stubhub.ie/*"]`, `scripting`, and the
  web-accessible resources for those hosts.
- **`background.js`:** register or unregister the StubHub content scripts on grant, on removal and at
  start.
- **New `core/stubhub.js`**, written from the captures: `isEventPage`, `eventIdOf`,
  `readEventInfo`, `readRows` (the same row shape as viagogo's), `showMoreButton`, `listFooter`,
  `listFilters` (with fees), `isMineLabel`, `readSections`, `sellUrl`, `isBotPage`.
- **The drawer (1b.8):** the platform object; storage keys prefixed by market (`ui.vgFace`,
  `cache:vgscans:`).
- **`core/market.js`:** the market on a snapshot, `kindOf` by market (1b.7), the words by market.
- **Pairing** (`core/viagogo.js`, `core/events.js`): `eventOfVg` and `pickEvent` take the market;
  `shIdsOf`, `draftFromPage`, `linkUrl` (stubhub.ie), `lookAlikes` (StubHub).
- **`bg/scandays.js`:** gate and hold by market; the per-PC StubHub pause.
- **`core/settings.js`:** `shAutoScan`, `panelOn('stubhub','event')`.
- **The popup:** Turn on StubHub and its state.
- **`core/help.js`.**

**App**
- `shapes.js`: `vgScans` and `vgDays` carry the market. `model.js`: groups keyed by market + number.
- `VgScans.svelte` becomes **Market scans** (J1): a platform switch, and StubHub's scans and daily
  records with "removed".
- `Event.svelte`: the **StubHub event** chip and **Sell on StubHub** (J2).
- Boundary: `delete_vg_scan` with a market.

**Docs:**
- the README (a StubHub drawer section, the On-site panels switch, the team table);
- `docs/webstore.md` and `PRIVACY.md` (B2);
- the app README.

**Tests**
- `tests/stubhub.test.js`: parsing the scrubbed fixtures.
- `tests/browser/stubhub-event.mjs`: a stand-in page from the captured markup; Show more to the
  end, rows into sections, your own found, the gate by market, stored with its market, the bar,
  the bot pause.
- `scandays.test.js` / `market.test.js`: by market.
- DB: the market column, an old-style call stored as viagogo, two platforms with the same number kept
  apart, the primary-key move on a rerun.
- App tests.

## 5. Phase 3: one list with flags, and the Market map

**What it does**
- **The drawer's Listings tab, on either platform's page (F1–F6):**
  - the scan on screen + the other platform's newest stored scan (with its age, greyed after
    24 h);
  - chips **vg** / **SH** and filter **All / viagogo / StubHub**;
  - prices in dollars (the price as shown on hover);
  - rank and gap per platform, plus **cheapest anywhere**;
  - sections grouped by map sector through the names list; names not mapped are listed under their
    own name per platform;
  - look-alike pairs (1b.9) say "also on viagogo / StubHub" and count once in the totals.
- **Changes (F7):** per platform, with a switch.
- **Your own listings (F1b):**
  - the popup's Listings shows StubHub ones with **SH** and the platform filter;
  - the app's Inventory, Money and the deal sheet show the same chip and filter.
- **The app's Market scans page (J1):** the merged list, with the drawer's filters.
- **The app's map, a third mode, Market (J3):**
  - each section coloured by its cheapest listing in dollars, labelled with its listings count;
  - a platform filter (both / viagogo / StubHub);
  - tribune names on their group (D5);
  - tap a section for its listings.
- TODO.md's "viagogo listings map" item is removed.

**Extension:** `core/market.js` `mergeScans(scans, names, rates)` (the merged view, pairs, ranks per
platform, cheapest anywhere); the drawer; the popup's listings filter.

**App:** `vgview.js` (the merged list), `VgScans.svelte`, `MapPage.svelte` (mode `market`),
`StadiumMap.svelte` (the market fill), the chips in Inventory, Money and DealSheet.

**Tests:**
- `market.test.js`: merge, pairs (and what never pairs), ranks, dollars, no rate;
- app: `vgview` and map tests;
- browser: the drawer with both platforms' scans.

**As built (2026-12-06):**
- `SK.market.mergeScans(parts, ctx)`: `parts` is `[{ market, rows, at, own, complete }]`; `ctx` holds the
  tracked event `ev` (its sectors and names map the sections), `toUsd` (`SK.lastSales.dollarsWith`), `now`
  and `only`. A pair needs a mapped group, the same row, the same quantities and dollars within 2%
  (`PAIR_GAP`); the other platform's half has `counted: false`.
- The drawer fetches the other platform's two newest stored scans through the background (`vgScans`,
  `vgScanRows`), at most every 5 minutes. The Listings tab's platform switch shows only when there is
  one; viagogo-only or StubHub-only drops the other column. Changes' switch diffs the other platform's
  two newest stored scans.
- The background state carries `fxDays` (14 days of rates) and `fxOverride` for the drawer's dollars.
- App: Market scans has a **Both** tab. The map's Market mode colours by **quartile** of the drawn
  sections' cheapest (cheap red, dear green), so one far dearer section does not paint the rest one
  colour. Unmapped names are chips under the map. Money's platform filter shows once a StubHub listing
  or sale exists; Inventory writes "SH" before a StubHub listing, as the popup does.
- No database change.

## 6. Phase 4: your StubHub listings and sales (needs the captures)

**What it does**
- **On stubhub.ie My listings and My sales:** the sidebar only (H6).
  - Read from StubHub's own list on the page, with your login (L2), when you open the page or press
    **Scan listings** / **Scan sales**.
  - Listings: status, price, payout, tickets, section, row.
  - Sales: order number, listing, tickets, payout, status, date. No buyer data is saved.
- **Saved as `sh:<listing number>` and `sh:<order number>`, market `stubhub`.** These are the same
  ids as the ones typed in the app, so a read updates them and their tickets stay linked (H2, H3).
  Typing in the app and **Sold on StubHub…** stay as a fallback.
- **Event and section:**
  - each read listing and sale gets its event through the StubHub links (`sh_event_id`), else the
    guess;
  - and its sector through the names list (market `stubhub`).
- **Money and the alarm:**
  - profit, win rate and break-even from StubHub's payout, in lek (H4);
  - the double-sale alarm stops once a read shows the StubHub listing ended or lowered (H5).
- **Your listing gone from a market scan (G4):** checked against these reads, so it says **sold** or
  **ended**.
- **The team (H8, F8):**
  - team prices include StubHub listings ("Team lists E106 at €84 (Ergi, 6) · StubHub");
  - the drawer's real-prices column flags them.
- **Clean-up (H9):**
  - a read StubHub listing goes 120 days after it was last seen;
  - one never read goes as today.

**Database**
- `listings.sh_event_id`, `sales.sh_event_id`.
- The `team_prices` view gains `market` and includes StubHub.
- `cleanup_old`: a StubHub listing a PC has read goes like viagogo's.
- `link_event_items`: StubHub listings and sales by `sh_event_id`.

**Extension**
- `core/stubhub.js`: the listings and sales readers.
- New `content/sites/stubhub.js`: the sidebar on My listings and My sales.
- `bg/events.js`: `saveListings`, `saveSales` and the sweep by market. A StubHub sweep compares only
  StubHub listings; "no longer on StubHub" is reported, never changed.
- `bg/remote.js`: `marketOf`, team prices.
- `core/team.js`: the "StubHub" word in the line.
- The popup: Scan listings per platform.

**App**
- The listing and sale cards: "read on StubHub 5 min ago" or "typed in the app".
- **Sold on StubHub…** stays.

**Tests:**
- parsers from the scrubbed fixtures;
- a typed listing taken over by a read one with its tickets linked;
- a read sale taking over a typed one;
- the alarm stopping;
- the team-prices view by market;
- clean-up;
- browser `stubhub-listings.mjs` and `stubhub-sales.mjs`.

**As built (2026-12-07)**
- **The captures (owner's signed-in pages, 2026-12-06).** My listings and My sales draw from three
  addresses, plain GETs with your login:
  - `/bfx-mya/api/bfm/seller/events/summary/v1/<seller>?filter=&page=N&perPage=20&sort=eventDate%2CASC`:
    your events (`content`, `last`);
  - `/bfx-mya/api/bfm/seller/listings/v2/<seller>?eventId=E&page=N&perPage=20&filter=`: one event's
    listings (`listingId`, `status` ACTIVE/INACTIVE/…, `pricePerTicket`, `payoutPerTicket`,
    `quantityRemain`, `section`, `row`, `venueConfig.section.id`);
  - `/bfx-mya/api/bfm/seller/sales/<seller>?isMock=false&includeSeatDetail=true&sort=SALEDATE%20desc&start=N&rows=20`:
    your sales (`sales.numFound`, `sales.sale[]`: `saleId`, `listingId`, `eventId`, `quantity`,
    `totalPayout`, `status` DELIVERED/PAID, `saleDate`), buyer fields included.
  - `<seller>` is the `session_userGUID` cookie (32 hex). No cookie: signed out.
  - The Open tab of My sales showed none of the 4 sales; the unfiltered address returns them all.
- **How it reads (L2, the owner's pick "Ask StubHub's own lists").** `content/sites/stubhub-page.js`
  (the page's world) asks those three addresses for the sidebar, only on `/my/` pages and only those
  addresses, and drops every key named like buyer, email, phone, attendee, address or contact before
  its answer leaves the page. The sidebar (`content/sites/stubhub.js`) asks when the page opens (once
  per load, if the panel is on) or on Scan, 450–750 ms apart, never in the background.
- **Words.** Listing statuses map to viagogo's words (ACTIVE → Active, INACTIVE → Deactivated, …), so
  `SK.viagogo.listingStatus` and the alarm work unchanged. A sale PAID is "Complete" (paid, as
  `SK.sales.isPaid` says); DELIVERED stays "Delivered" (not paid yet). Paid set in the app stays
  when a read says Delivered.
- **Saving.** `bg/events.js`: a read listing keeps the typed one's `vg_event_id`, `buy_price`,
  `track` and its tickets (same ID); the event comes from the StubHub link (`sh_event_id`), else the
  typed one's, else the guess; the sector from the names list. A sale takes its event from its
  listing. A whole read compares only StubHub listings (`sweepListings` market stubhub) and reports
  the ones StubHub's list does not have ("typed in the app" when they were); nothing is changed.
- **H5, "lowered".** A StubHub listing whose count is at most its linked tickets still unsold no
  longer carries a sold one: the alarm stops for it. Only StubHub's (viagogo's says Sold on a read).
  Edge: a listing set up with fewer tickets than are linked to it hides its alarm; accepted.
- **G4.** In Changes, your own StubHub listing gone says Sold (a sale from it, or StubHub says sold)
  or Ended (deactivated, expired), from these reads; else Removed.
- **Team prices.** The view takes a StubHub listing only once a PC read it (`seen_by` not '' or
  'app'). The drawer pairs a page's own platform's team prices, and shows the other platform's apart
  ("Team sets on StubHub"). The app marks them with the SH chip.
- **Database.** `listings.sh_event_id`, `sales.sh_event_id` (text, default ''); `team_prices` gains
  `market` and `sh_event_id` (created only if missing where it first appears, so a rerun with fewer
  columns cannot fail); `cleanup_old`: a read StubHub listing goes 120 days after it was last seen,
  a typed one as before; `link_event_items` moves StubHub listings and sales by `sh_event_id`.
- **Tests.** `tests/stubhub.test.js` (readers), `tests/listings.test.js` (take-over, sales, team by
  market), `tests/ticketalerts.test.js` (H5), `tests/db/schema.test.mjs` (view, clean-up, link),
  browser `stubhub-listings.mjs` and `stubhub-sales.mjs` (stand-in in
  `tests/browser/fixtures/stubhub-my.mjs`); app `tests/model.test.js`.

## 7. Phase 5: Features and pushes for StubHub

**What it does (I1–I5)**
- **Features per event:** the viagogo group becomes **Marketplace**: Scan reminder, Estimated sales /
  Removed, Cheapest moved. Each needs a viagogo **or** StubHub link. **Last sale** stays viagogo's.
  The `event_features` keys are unchanged.
- **Pushes name their platform:**
  - "[12] Albania vs Serbia · StubHub · 6 tickets removed since 14:05", from the same N as Estimated
    sales;
  - Cheapest moved for StubHub, from the same %;
  - Not scanned lately for StubHub links, with **Open on StubHub**.
- **The daily summary and the phone's `events`:** StubHub's scan age next to viagogo's.

**Extension:**
- `core/features.js`: the group, needs, `marketIds`, `staleOf` and `marketMoves` by market, texts;
- `bg/alerts.js`: pushes by market and the click target;
- `background.js`: `afterVgStore` by market, the stale list;
- `bg/commands.js`: the `events` line.

**App:** `FeaturesSheet.svelte` (the group name; the fix "Edit event" when there is no marketplace
link), Now's **Not scanned lately**.

**Docs:**
- `NOTIFICATIONS.md` (Estimated sales / Removed, Cheapest moved, Not scanned lately);
- the README Features table;
- `COMMANDS.md` (`events`);
- the app README.

**Tests:** `features.test.js` and `features-worker.test.js` by market, the push texts.

**As built (2026-12-08, no database change)**
- **No schema change:** `vg_scan_latest(p_ids, p_market)` already took the platform (phase 2), and the
  eight `event_features` keys stay (`vgStale`, `vgSales`, `vgPrice` keep their names).
- **The group** keeps its key `viagogo`, labelled **Marketplace**, `needs: 'market'`; Scan reminder,
  Estimated sales and Cheapest moved need a viagogo or StubHub link (`SK.features.marketIds`), with the
  note "needs a viagogo or StubHub link" and the existing **Edit event** fix. Last sale keeps
  `needs: 'viagogo'`.
- **Keys apart:** a "latest stored scan" map is keyed by `SK.features.latestKey`: viagogo's number,
  StubHub's `sh-<number>` (the app's `scanKey` too), so the same number on both never mixes.
  `meta.vgLatest` keeps viagogo's keys as before; the stale claim is `once:stale:<user>:<latestKey>:<at>`.
- **Cheapest moved on StubHub** (my choice, approved 2026-12-08): against the StubHub scan before in the
  same currency, whoever stored it, signed in or out (StubHub shows everyone the same price); never
  against a viagogo scan. viagogo keeps the same-viewer rule.
- **Texts:** "6 tickets removed on StubHub" / "[12] … · StubHub · 6 tickets removed since 14:05" (no
  "~" and no value: StubHub never says which sold); "Cheapest moved on StubHub · …" / "[12] … · StubHub ·
  cheapest moved: …"; "StubHub not scanned for 4 h", "StubHub 107524102 · last stored …". viagogo's
  texts are unchanged. Clicks open the StubHub link's own address.
- **I5 (owner 2026-12-08: "Both, on linked events"):** neither showed viagogo's scan age before, so the
  daily summary and the phone's `events` get a line on every event linking a marketplace:
  `market: viagogo scanned 2 h ago · StubHub not stored` (`SK.features.marketLine`, from
  `Remote.latestMarketScans`, asked once per summary or reply; left out when the database cannot be
  asked).
- **App:** the Features sheet takes the group from the shared core; Now's **Not scanned lately** lists
  StubHub rows with **Open on StubHub** (`model.js` builds the latest map from `m.vgScans`, both platforms).
- **Tests:** `features.test.js` (needs, keys, texts, moves, the market line), `features-worker.test.js`
  (the StubHub pushes and click, the stale push keyed apart, the summary line), browser `popup.mjs`
  (the Marketplace group, a StubHub stale row); app `features.test.js`.

---

## 8. Releasing (once, as 7.16.0)

1. Run `supabase/schema.sql` in Supabase (safe to rerun).
2. Set `manifest.json` `version` to 7.16.0 and `core/config.js` `version` to 3.8.0, then run `./release.sh` and
   upload `seat-tracker.zip` in the Store dashboard.
3. Once it is live: **Update now** on a Store PC, then **Require** it (K3).
4. In the app: `npm run sync-core`, `npm test`, then deploy. Commits and pushes are the owner's.

## 9. Verification (every phase)

**Extension**
- `node --test tests/*.test.js`.
- `node tests/db/schema.test.mjs` (PGlite in `~/.cache/seat-tracker-tests`).
- The browser tests the phase touches, with `CHROME=` set to Playwright's Chromium. Already failing
  on this PC because of its 12-hour clock: 4 in `popup.mjs`, 1 in `viagogo-lastsale.mjs`.

**App**
- `npm test`.
- After `sync-core`, the three-way LF hash check: the copy, the extension file and the manifest must
  all match.

**By hand**
- **Phase 1:** a real event:
  - CCH Hamburg: "Parkett" and "Rang" become tribunes, and the Sections check lists the 11 sectors;
  - Air Albania: E106 matched, a corner name left for picking.
- **Phase 2:** a live stubhub.ie event: scan to the end, stored for the team, an hour's hold on a
  second PC, a refresh not storing again.
- **Phase 4:** your real StubHub listings and sales read, with a typed `sh:` listing taken over.
