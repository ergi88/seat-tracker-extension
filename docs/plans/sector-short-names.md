# Short sector names — implementation plan

Status: **built in both repos (2026-12-11), not committed.**
- 2026-12-10: the owner's decisions S1–S12 (§3), in three rounds of questions.
- 2026-12-11: Q1–Q3 decided as proposed (§10), and built: steps 2–7 of §9 in both repos (§11 says
  what the build changed from this plan).
- Ships inside the release that is not out yet (ext 7.17.0 / core 3.9.0, with listing scans). It
  does not get a version of its own.
- **Rerun `supabase/schema.sql` in Supabase before the app deploys or the Store release goes out**
  (§7).

## 1. What we're changing and why

Listing scans on viagogo and StubHub now store each platform's sections per venue, with their
section IDs (`platform_layouts`, docs/plans/listing-scans.md D30). They are stored with the
platform's own wording: "Section 101", "Block A", "Floor General Admission". The words that only
say "this is a sector" (section, sector, block, ...) are noise. They make codes long and lists hard
to scan, and the same sector can be spelled differently on each platform.

From now on every platform section also gets a **short name**: only the part that tells it apart.

| Platform name | Short name |
|---|---|
| Section 101, Sector 101, Sec 101, Sect. 101 | 101 |
| Block A, Blok A, Blk A | A |
| Block F | F |
| Block E106 | E106 |
| Sector VIP A | VIP A |
| VIP A | VIP A (unchanged: "VIP" is not a sector word) |
| General Admission, Floor General Admission, GA Floor, ... | GA |
| Floor Standing, Standing, Pitch Standing, ... | FS |
| Unreserved Seating, General Admission Seated | US |
| N101, S101, E101, W101 (eBileta) | unchanged: the rule never touches them |

eBileta's sectors (N101, TRIBUNA E206, ...) are a ticket site's own sectors. They are never
renamed. The rule applies only to the marketplaces' (viagogo, StubHub) section names and to venue
sector codes.

## 2. Where sector names live today

- **`platform_layouts.sections`** (schema.sql, `put_layout`): `[[id, name, zone]]`, where `name`
  is the platform's raw name. It is written only by `put_layout`, which takes the sig itself.
- **`core/layouts.js`**: `clean`, `fromRow`, `toArg` and `sigOf` handle the 3-tuples.
  `codeOfName()` ([core/layouts.js:173](../../core/layouts.js#L173)) already strips one leading
  sector word, but only for the venue form's **Fill from viagogo / StubHub** (`fillVenue`, D31).
  It does not apply aliases.
- **`section_names`** (T6 in listing-scans): a layout new to a venue adds all its raw names, which
  are mapped to venue codes by `SK.names.match`. `match()` already ignores NOISE words, so
  "Section 101" matches the code "101". It has no aliases, so "Floor General Admission" does not
  match "GA".
- **Venue sections** (`venues.sections`: `[{ code, name, stand? }]`): a hand-made event takes these
  as its sectors, **the code being the sector id** (`SK.events.sectionsOf` / `withVenues`). So the
  code is referenced in every table that has the sector id of a hand-made event.
- **SQL `sector_of_text(p_key, p_text)`** folds text and codes (`norm_key`). It has no sector-word
  stripping and no aliases.
- The drawer, popup and app show the raw platform names (scan lists, scope pickers, market map).

## 3. The owner's decisions (2026-12-10)

- **S1. Store both, the raw name and the short one.** `platform_layouts` keeps the raw name, which
  matching relies on, and adds the short name next to it. Venue codes made by Fill, and everything
  people see, use the short name.
- **S2. Sector words** (stripped only at the start, see S5):
  section, sector, sektor, sektori, block, blok, tribune, tribuna, tribina, stand, zone, zona,
  area, and the short forms sec, sect, blk, sez.
- **S3. Renames are a fixed table in core** (`core/layouts.js`), shared with the app through
  sync-core. Adding a rename needs a code change and a release.
- **S4. Two platform sections with the same short name merge into one sector.** One venue sector
  "GA" covers both section IDs, so filtering on GA loads both.
- **S5. Words are stripped only at the start.** "Sector VIP A" becomes "VIP A". "Lower Section 101"
  and "101 Section" stay as they are.
- **S6. The renames** (all of these):
  - → **GA**: General Admission, Floor General Admission, GA, GA Floor, Floor GA,
    General Admission Floor, General Admission Standing, Standing General Admission
  - → **FS**: Floor Standing, Standing Floor, Floor - Standing, Pitch Standing, Standing
  - → **US**: Unreserved Seating, General Admission Seated
- **S7. The short name is shown everywhere** a platform section name is shown today: venue form
  Fill, drawer scope/sector pickers, popup, app market map and scan lists. The raw name goes in a
  tooltip.
- **S8. Existing data: layouts are filled, and venue codes are renamed too.**
- **S9. The rename of venue codes runs per venue, with a preview.** A **Shorten names** button in
  the venue form (popup and app) shows old → new and what moves. Applying it is one SQL call that
  rewrites every reference. Nothing changes until a person confirms.
- **S10. A rename onto a code the venue already has merges into that code.** Its requests, lots,
  listings, sales, prices, names and scopes move onto the existing code. Where both have a price,
  the existing code's price wins.
- **S11. Every venue code the rule would change counts**, whether a person typed it or Fill made
  it. eBileta-style codes (N101, ...) never match the rule.
- **S12. Stored layouts get their short names once, in schema.sql** (S8). Nothing waits for a PC
  to reopen an event.

## 4. The rule: `SK.layouts.shortOf(name)` and SQL `section_short(name)`

One rule, in two places that tests hold together (the way `name_key` and `keyOf` are held
together today).

1. Trim, and squeeze runs of spaces to one.
2. **Strip leading sector words**, as many as there are ("Sector Block A" → "A"):
   JS `/^(?:(?:section|sector|sektor|sektori|block|blok|tribune|tribuna|tribina|stand|zone|zona|area|sect|sec|blk|sez)\b[\s:.#-]*)+/i`
   and SQL `'^((section|sector|...|sez)\M[[:space:]:.#-]*)+'` with flag `'i'`.
   A word only counts when it is a whole word: "Sectional", "Standing" and "Second" are kept.
3. If nothing is left ("Section" alone), keep the name as it was.
4. **Renames:** fold what is left with `keyOf` / `name_key` (letters and digits, upper case). If
   that key is in the table, use the short name from the table: GENERALADMISSION → GA,
   FLOORGENERALADMISSION → GA, FLOORSTANDING → FS, ... "Floor - Standing" and "Floor Standing"
   fold to the same key.
5. Otherwise keep what is left, **as the site writes it** (no case change), cut to 40 characters
   (the length limit for a venue code).

Codes are always compared folded (`SK.util.normKey` / `norm_key`), so "a" and "A" are the same
code.

## 5. Technical choices

- **T1. SQL decides the stored short name.** `put_layout` works out the 4th value itself with
  `section_short()`, and ignores any 4th value a client sends. Old clients that send 3-tuples keep
  working.
- **T2. Stored shape:** `platform_layouts.sections` becomes `[[id, name, zone, short]]`.
  `put_layout`'s checks accept 3 or 4 values per section. Its sig (md5) covers all 4.
- **T3. The JS sig stays on `[id, name, zone]`.** The client's `sigOf` is only for "did this PC
  already send it", so adding the short name doesn't make every PC send every layout again.
  `SK.layouts.clean` / `fromRow` add the 4th value with `shortOf` (reading the stored one when it
  is there).
- **T4. Backfill in schema.sql, idempotent:**
  `update platform_layouts set sections = <recomputed>, sig = <recomputed> where sections is distinct from <recomputed>`.
  Rerunning schema.sql after a rule change (a new rename) brings every stored layout up to date.
- **T5. Matching learns the short name.**
  - `SK.names.match`: right after `resolveSector`, if `normKey(shortOf(label))` is the code of
    exactly one sector, it is **certain** (`matched`). So "Floor General Admission" maps to "GA",
    and T6's names map automatically.
  - `SK.layouts.idsForLabels`: a layout section counts when its raw key **or** its short key equals
    a label's raw or short key.
  - SQL `sector_of_text`: a second pass that compares `norm_key(section_short(p_text))` with the
    codes (only when the first, exact pass finds nothing).
- **T6. `fillVenue` uses `shortOf`** in place of `codeOfName` (which is removed, or kept as an
  alias of `shortOf` for its tests). Same-short sections give one venue sector (S4).
- **T7. Display:** `SK.layouts.display(name) -> { text, title }`. `text` is the short name.
  `title` is the raw name when the two differ, else ''. Every list of platform section names
  renders through it (S7). The data already stored (scan summaries, `vg_scans.labels`) keeps raw
  names. Only what is shown changes.
- **T8. Rename RPC:** `rename_venue_sections(p_venue_id text, p_dry boolean, p_sig text default null)`.
  - SQL works out the pairs itself with `section_short()`, one rule for every client.
  - `p_dry = true` changes nothing. It answers
    `{ sig, pairs: [{ from, to, merge: bool }], counts: { requests, tickets, listings, sales, prices, lastSales, names, scopes, events } }`.
    `sig` is the md5 of the venue's sections at the time of the preview.
  - `p_dry = false` needs that `sig`. If the venue changed since the preview, it is refused with
    `stale` and the form shows the preview again.
  - It runs in one transaction under an advisory lock on the venue, and has the same rights as
    editing a venue (see §9 step 1).

## 6. Changes per repo

### 6.1 Database — `supabase/schema.sql` (extension; rerun before any PC updates)

1. `public.section_short(text) returns text`: immutable, the rule in §4. The renames are a
   `case name_key(...) when ... then ...`.
2. `put_layout`: store 4-tuples (T1, T2) and accept 3 or 4 values in the checks. The error text
   becomes "a section is [id, name, zone] or [id, name, zone, short]".
3. Backfill of `platform_layouts` (T4), placed after `put_layout` so a rerun redoes it.
4. `sector_of_text`: the short-name second pass (T5).
5. `rename_venue_sections` (T8). For the venue V, and the pairs (old code → new code) that
   `section_short` changes:
   - `venues.sections`: rename the code. When the new code already exists (S10), drop the old
     entry and keep the existing one's name and stand, filling them from the old entry only when
     they are empty. The result keeps the venue trigger's checks (unique folded codes, at most
     2000 sections).
   - **Hand-made events at V** (`site is null and venue_id = V`). Every row whose sector id folds
     to the old code takes the new code:
     `requests.sec`, `tickets.sector_id`, `listings.sector_id`, `sales.sector_id`,
     `vg_last_sales.sector_id`, `scans.sector_id` (none are expected, included for safety),
     `sector_prices.sector_id` (on a clash the existing row wins and the moved one is deleted, S10),
     `events.extra.listScan.codes` (picked scopes), and `vg_scans.scope.codes` of their scans.
   - `section_names.codes` of V's rows and of the event-override rows of V's events: replace the
     old code and remove duplicates (folded), keeping the 60-code limit.
   - `alerts.data` is history and stays as it is.
6. Grants: `section_short` to authenticated (the app may use it); `rename_venue_sections` to
   authenticated, with the venue-edit check inside.

### 6.2 Extension — shared core (copied to the app by `npm run sync-core`)

- `core/layouts.js`: `SECTOR_WORDS`, `RENAMES`, `shortOf`, `display`; 4-tuples in `clean` /
  `fromRow` / `toArg` (T2, T3); `fillVenue` on `shortOf` (T6); `idsForLabels` (T5). Exported.
- `core/names.js`: the short-name step in `match` (T5). NOISE gets the short forms
  (SEC, SECT, BLK, SEZ) so the two word lists agree.
- `core/events.js`: nothing. The rename is done in SQL, and `sectionsOf` stays as it is.

### 6.3 Extension — service worker

- `bg/remote.js`: `renameVenueSections(venueId, dry, sig)` and the layout mapping (4th value).
- A handler for the venue form, `venueShorten { venueId, dry, sig }`. After an apply it reloads
  the mirror: venues, events, section_names, requests, lots, listings, sales and prices.
- `bg/layouts.js`: no logic change. T6's `afterStore` keeps sending raw labels, and `match` maps
  them through the short name.

### 6.4 Extension — popup / UI / drawer

- `ui/components.js` `venueForm()`: a **Shorten names** button next to Fill. It is shown only
  when the dry run has pairs.
  - The preview lists `old → new` (merges marked), then the counts and one sentence: "Lots,
    listings, sales, prices and requests of this venue's hand-made events move with their sector."
  - **Apply** and **Cancel**. On `stale`, the preview is shown again.
- `ui/components.js` `sectorPicker()`, the drawer's scope picker and `sectionsView`
  (`content/sites/viagogo-event.js`), and the popup's scan lists all render names through
  `SK.layouts.display` (T7), with the raw name as the `title` attribute.

### 6.5 App (`seat-tracker-app`, under its own CLAUDE.md and graphify rules; needs the owner's OK to read)

From the known architecture. To be confirmed by reading the app before step 7:
- `npm run sync-core` brings `core-layouts.js` and `core-names.js` over.
- The venue form gets the same Shorten names button: `actions.js` calls the RPC, and
  `tests/boundary.test.js` gets the new write.
- The market map and scan lists show `SK.layouts.display(name)`.
- `shapes.js` reads the 4th layout value.

### 6.6 Docs

The extension's README (venue form: Fill + Shorten names, short names), the app's README, and a
line in docs/plans/listing-scans.md that §2.5's layouts now carry short names (pointing here).

## 7. Edge cases and risks

1. **Two names → one short inside a layout** ("General Admission" + "Floor General Admission",
   "Tribune A" + "Block A"). They merge (S4). Filtering on that sector sends both IDs. If the merge
   is wrong, a person can still map one of the raw names elsewhere in Sections, because names stay
   raw (S1).
2. **Lists of platform sections can show the same short name twice.** See §10 Q1.
3. **"Stand" as a sector word** also strips "Stand-up Area" to "up Area". It is rare, and the raw
   name stays in the tooltip and in matching.
4. **"Standing" alone → FS** even at a venue where "Standing" is a seated tribune's name. This is
   accepted (S6). The table is easy to change.
5. **Site events at a renamed venue** (eBileta) keep their own sectors. Only the venue's
   `section_names` rows are rewritten, and they point at venue codes, not at eBileta codes. If a
   venue row points at an eBileta code that also folds to a renamed venue code, it is rewritten
   too. The dry run counts it, so a person sees it before applying.
6. **JS and SQL rules drift.** One list of test cases is checked against both (§8).
7. **Two people rename the same venue at once.** The advisory lock and `p_sig` refuse the second
   one with `stale`.
8. **A PC on an old version** after the venue rename: its mirror still has old codes until it
   syncs. A write with an old code is a sector that no longer exists, the same case as a person
   editing the venue today. Rollout: schema → app deploy → Store release.
9. **Venue code length:** the short name is at most 40 characters, the same as the code limit.
10. **The JS `\b` is ASCII-only.** A sector word followed by an accented letter would not be
    stripped. All the words in the list are ASCII.

## 8. Testing

- `tests/listscan.test.js` (or a new `tests/layouts.test.js`):
  - `shortOf`: every row of §1's table, plus "Section" alone, "Sectional Sofa", "Standing" → FS,
    "Stand-up Area", "Sector Block A", "Floor - Standing", "VIP A", "N101", "TRIBUNA E206" →
    "E206" (tribuna is a sector word, but this is a platform name only).
  - `display`.
  - 4-tuples through `clean` / `fromRow` / `toArg`, and the sig unchanged by the short name.
  - `fillVenue` merging two raw names into GA.
  - `idsForLabels` by short key.
- `tests/names.test.js`: `match("Floor General Admission", [GA, ...])` → matched;
  `match("Block A", [A, VIP A])` → A.
- `tests/db/schema.test.mjs`:
  - `section_short` gives the same answer as `shortOf` on one shared case list.
  - `put_layout` stores 4-tuples and ignores a client's 4th value.
  - The backfill is idempotent.
  - `sector_of_text` finds GA from "General Admission".
  - `rename_venue_sections`: dry run counts; apply; merge with a `sector_prices` clash;
    `section_names` codes unioned; `listScan.codes` and `vg_scans.scope.codes` rewritten; `stale`
    on a changed venue; refusal for a non-member.
- Browser: the venue form's preview and apply (popup), and the drawer's picker showing short names
  with tooltips.
- App: `npm test`, plus the shared copies diffed with CR stripped.

## 9. Order of work (the owner OKs each step before it starts)

1. **Audit** (read only): confirm the full list of places that hold a hand-made event's sector id,
   or a venue code, in the database and in chrome.storage (per-user settings, notify lists).
   Confirm who may edit a venue (the RLS on `venues`). Extend §6.1 item 5 if something is missing.
2. **schema.sql + DB tests:** `section_short`, `put_layout`, backfill, `sector_of_text`,
   `rename_venue_sections`.
3. **Core + unit tests:** `core/layouts.js`, `core/names.js`.
4. **Service worker:** `bg/remote.js`, the `venueShorten` handler.
5. **Popup / UI / drawer:** the Shorten names button; `display` in every list.
6. **Docs (extension).**
7. **App** (with the owner's OK to work there): `sync-core`, the venue form button, display,
   boundary test, README.
8. **Verify both:** `node --test tests/*.test.js`, the DB tests, `npm test` in the app.
   Reminder: rerun schema.sql in Supabase before the app deploys or the Store release goes out.

## 10. Open points: decided 2026-12-11, all three as proposed

- **Q1. Lists by platform section, with two rows that have the same short name** (for example a
  scan's per-section stats with both "General Admission" and "Floor General Admission"). Decided:
  keep two rows and show "GA (Floor General Admission)" only when two rows in the same list
  collide. Elsewhere the short name stands alone.
- **Q2. A renamed sector's description.** When a rename comes from the rename table (GA / FS / US)
  and the sector has no name yet, decided: put the platform name in `name` ("Floor General
  Admission"), so the form still says what GA is. Codes that only lost a sector word ("101") get
  no name.
- **Q3. Stands (StubHub zone names, such as "Level 100")** stay as they are. They are tribune
  labels, not sector codes. Decided: don't shorten them.

## 11. As built (2026-12-11): what changed from the plan

- **The rule lives in `core/names.js`** (`SECTOR_WORDS`, `RENAMES`, `stripOf`, `shortOf`,
  `renamedOf`, `display`, `displayAll`), because `core/names.js` loads before `core/layouts.js` and
  `match` needs it. `SK.layouts.shortOf` / `display` / `displayAll` delegate to it.
  `SK.layouts.codeOfName` is gone (the app's venue form used it; it now reads the layout's 4th
  value).
- **SQL helpers:** `section_strip`, `section_rename`, `section_short`, and `map_codes` (an array of
  codes through a jsonb map, each once). `name_key` moved up next to `norm_key`, so
  `section_short` can use it. All granted to authenticated.
- **The audit added three places** to `rename_venue_sections`: lots (`purchases.sector_id`), the
  remembered listing picks (`events.extra.viagogo.sectors`), and `section_names` of the venue's
  hand-made events. `check_section_name` leaves `updated_by` alone while the rename runs (the
  transaction-local setting `sk.renaming`). The answer counts each:
  `{ dry, stale, sig, pairs: [{ from, to, merge }], counts: { events, lots, tickets, listings,
  sales, lastSales, prices, scans, requests, scopes, remembered, names } }`. One advisory lock
  per venue; `sig` is md5 of the venue's sections.
- **`sectionsFromNames`** ("Use these as the venue's sections") makes short codes too, merges
  names with one short name, and gives a GA / FS / US its platform name (Q2).
- **`SK.layouts.toShorten(venue)`** (the codes the rule changes, no call: whether to offer the
  button) and **`SK.layouts.shortenText(answer)`** (the preview in words, for the popup and the
  app alike).
- **Popup:** it has no form to edit a venue that exists, so Shorten names sits on the event form's
  venue line (`shortenBox`, New event and Edit event). The popup's scan lists show venue codes
  (the scope picker, the events), not platform names, so they need no display change; they read
  short once the venue is shortened.
- **App:** the venue form (Settings → Team → Venues) has Fill on the stored short names, with
  descriptions, and Shorten names (disabled while the lines have unsaved edits; after Apply the
  lines and stands are reloaded from the database). `lib/actions.js` `shortenVenue` is the only
  caller of `rename_venue_sections` (`tests/boundary.test.js`). Short names show in Market scans
  (`lib/vgview.js` `namesShown`), the map's Market and Sales panels, and the last sales. The
  Sections check (`NamesCheck.svelte`) keeps the platform's names: they are what is being mapped.
- **Tests:** a shared case list (`tests/fixtures/short-names.json`) checks SQL and JS give the
  same short name; `names.test.js` reads `section_rename` and the sector words out of
  schema.sql and compares them with JS; the DB suite covers the preview, stale, refusals, apply,
  merges, moved rows, extra rewrites, `vg_scans` scopes, names, idempotence and a schema rerun.
  Browser: the popup's preview, stale and apply; the drawer's "GA (…)" pair with tooltips. App:
  `namesShown` in `tests/vgview.test.js`.
- **Owner, 2026-12-11 (after the build): short names everywhere.** Every place a platform section
  name shows uses the short name with the full one as the tooltip: the sell and My listings / My
  sales pages, StubHub's panels, the popup, the pushes (Last sale, Cheapest moved, team messages,
  reservations) and the app (listings, sales, the sales book, lots, deposits, handovers, transfers,
  for others). A listing or lot with no sector, whose code is then the platform's name, shows the
  short name; the data and the matching keep the names as they are. Typing fields and search stay
  as typed.
- **Last sales on viagogo / Just sold on viagogo** (app, drawer, sell page): the section short and
  alone, with no "→ sector" after it; the event as `Max Amini · Sat 26 Sep`, its name and day, with
  no #number (`SK.lastSales.eventLine`, `eventDay`; the app's own `eventDay` format there). The
  Last sale push drops the #number too: `Albania vs Serbia · Thu 25 Mar · just sold · GA · …`,
  title `Just sold · GA`. Other pushes keep their `[12]` tag.
