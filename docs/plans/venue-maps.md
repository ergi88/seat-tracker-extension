# Venue maps in the database — plan

Status: **approved by the owner on 2026-12-23** (with the phone additions, §4a). **Built 2026-12-23**,
every step of §5, in both repos; not yet rolled out (§6). No version bump on the branch: the release
picks the version from the change notes.

What the checks found: posttick's pages answer scripts with Cloudflare's bot check, so the phone gets
an event's facts from a PC (VM17). seats.io answers scripts, so with those facts `site-check.mjs` counts
Tonhalle as a PC does (36 sectors), and `seatsio-map.mjs` draws it with the same 36 codes as the
hand-checked drawing, flagging the two halved blocks and the long names to fix by hand.

## 1. Goal

Adding a venue, its map and its events should need **no new extension in the Chrome Web Store and no
app deploy**. Today the venue data (venue row, stands, section names, layouts) is already in the
database. The drawings are not: they are code in the app (`src/lib/venues.js`, 10 drawings, about
87 KB), so every new map means an app deploy. The new venue's seed also grows `schema.sql`, which then
has to be rerun whole.

After this change, a new venue is **one SQL file** (`supabase/maps/<id>.sql`) pasted into the Supabase
SQL editor. Phones pick the map up at their next sync.

A release is still needed when a **site's behaviour** changes (as with the posttick "unpriced seats"
rule). Chrome Web Store rules don't let an extension run code it loads from outside its package
(Manifest V3). Loading data from outside is allowed.

## 2. Decisions (owner, 2026-12-23)

| # | Question | Decision |
|---|---|---|
| VM1 | Where drawings live | A new table, `venue_maps`, with one row per drawing. `venues.map_id` points at it. |
| VM2 | How a drawing is made | Claude traces it as today and writes JSON; a script turns that into SQL. |
| VM3 | Who may write drawings | Team admins only. Members read. |
| VM4 | The 10 drawings in app code | All move to the database and are **deleted from the app's code**. |
| VM5 | Admin definition | A new column, `members.role` (`admin` or `member`, default `member`). The owner sets their own row once in SQL. |
| VM6 | Where drawing source files live | `supabase/maps/<id>.json` in this (private) repo. |
| VM7 | Upload path | A generated SQL file, pasted into the Supabase SQL editor. No secret key on disk. |
| VM8 | How the app loads drawings | Synced into the offline mirror (IndexedDB), re-fetched only when a drawing's `updated_at` changes. |
| VM9 | Venue seed data | One SQL file per venue holds the drawing, venue, stands, names and layouts. It is safe to run twice. |
| VM10 | Guessing the venue from sector codes | It keeps the same rules (`matchVenue`), run over the database drawings. |
| VM11 | Several drawings per venue (one per show setup) | Not now, but the design leaves room for it (a future `events.map_id`, §8). |
| VM12 | What the admin role locks | Drawings only. Venues, events, required updates and the rest stay open to all members. |
| VM13 | The existing per-venue steps in `schema.sql` | They move out into `supabase/maps/<id>.sql`. `schema.sql` keeps only tables, rules and functions. |
| VM14 | A redraw | It overwrites the row. Git keeps the history of the JSON file. |
| VM15 | Checking a drawing | A database trigger refuses a malformed drawing, and the app skips one it can't draw. |
| VM16 | App tests and `?demo` (the app repo is public) | sync-core copies only `air-albania.json` into the app. The other 9 stay private. The checks on them move to this repo. |
| VM17 | posttick's page can't be read by a phone session (Cloudflare's bot check answers 403 to every script, Claude's fetcher included) | A new phone command, `track <link> ref=<id>`: a team PC tracks the event, reads its page in Chrome and answers on ntfy with the page's facts. `scripts/ask-pc.mjs` sends it and waits. The topics are given to the session as environment secrets. Never disguise a script as a browser. Needs one Store release, for the command. |

## 3. The drawing format

A drawing is the app's current `VENUES` object, written as plain JSON. The fields are `id`, `name`,
`names`, `sites`, `viewBox`, `outline`, `pitch` or `stage`, `texts`, `sections`, `offMap` and
`covered`. Two parts are code today and become data:

- **A grid section** (Senidah's Bar Table): `table(row, col)` becomes `cells`, the table number for
  each cell, row by row (`cells[row * cols + col]`). Loading rebuilds `table()` from `cells`, so
  `StadiumMap` doesn't change.
- **`covered`** (a regex) becomes `{ "source": "^BARSKI\\s+STO\\b", "flags": "i" }`. Loading turns it
  back into a `RegExp`.

The helpers (`rect`, `poly`, `mirror`, `ring`, `shifted`) only run once, in the one-time export
(step 3). The JSON holds the computed shapes.

## 4. The four sides

### Database (`supabase/schema.sql`)
- `members.role text not null default 'member' check (role in ('admin','member'))`, and
  `is_admin()` (security definer, like `is_member()`).
- `venue_maps`: `id text pk`, `name text`, `drawing jsonb not null`, `updated_at`, `updated_by`.
  - RLS: members can select. Only `is_admin()` can insert, update or delete.
  - Pasting a file in the SQL editor runs with full rights, so it always works. Today no app or
    extension write path exists; the admin rule guards any that is added later.
- `venue_maps_check` trigger. It refuses a drawing when:
  - `viewBox` isn't 4 numbers;
  - `sections` is empty;
  - a section has no `code`, or its `shape` isn't rect, poly or grid;
  - a rect is missing x, y, w or h;
  - a poly has fewer than 3 `[x, y]` points;
  - a grid's `cells` don't number `cols × rows`;
  - `covered` isn't `{source, flags}`.

  The trigger also sets `updated_at`.
- `venues.map_id` stays a soft link: `''` means no drawing, and an unknown id draws nothing. A hard
  foreign key would break when a venue's file is run before its drawing.
- `sync_status()` adds a `venue_maps` stamp, built like the one for venues, so the app knows when to
  pull.
- Moved out (VM13): the first venue seed (air-albania, kongreseve, istanbul-congress-center,
  mitsubishi-electric-halle, cch-hamburg, tonhalle-duesseldorf, senidah-arena), plus the steps
  "Wembley Stadium, London", "Sphere at The Venetian Resort, Las Vegas" and "The O2, London".
  - Their SQL moves unchanged into the maps files. It still only fills what is empty, so the team's
    own edits are never undone.
  - The data already in the database doesn't change.
- `tests/db/schema.test.mjs` runs `schema.sql` and then every `supabase/maps/*.sql`. The existing
  seed checks keep passing, and new checks cover:
  - a member can't write `venue_maps` and an admin can;
  - the trigger refuses each kind of bad drawing;
  - `sync_status` moves when a drawing changes;
  - running a maps file twice changes nothing.

### Extension
- **What the extension runs** changes in one place: the new phone command `track` (`bg/commands.js`,
  VM17), which needs one Chrome Web Store release. Maps themselves never do: the extension draws none.
  `core/maps.js` isn't loaded by the extension.
- `supabase/maps/<id>.json` holds the 10 drawings, and `supabase/maps/<id>.sql` holds each venue's
  file.
  - A generated block at the top of each SQL file upserts the drawing.
  - The hand-written seed below it holds the venue, stands, names and layouts.
- `scripts/map-sql.mjs <id>` rewrites the generated block from the JSON and checks the drawing with
  `core/maps.js`.
  - `--all` writes every file into one SQL file in the scratch folder, to set up an empty database.
- `core/maps.js` (new, shared with the app through sync-core) holds the pure parts:
  - `revive(drawing)`: rebuilds `cells` as `table()` and `covered` as a `RegExp`;
  - `check(drawing)`: the same rules as the trigger, as the app's guard;
  - `match(event, maps)`: today's `matchVenue`, moved out of the app unchanged.
- `tests/maps.test.js` holds the per-venue checks that move out of the app's `tests/venues.test.js`
  (Wembley, Sphere, The O2, Tonhalle, CCH and the rest). They run against `supabase/maps/*.json`. Every
  JSON file must pass `check()`.
- Docs: a README section, "Adding a venue", with the new flow.
- Change note: `changes/aldo-venue-maps-database.md` (type feature, where database).

### App (`../seat-tracker-app`)
- `src/lib/shapes.js`:
  - a SPECS entry `venue_maps` (`ts: updated_at`, `idCol: id`, `optional: true`, so a database
    without the table yet still syncs);
  - `toMap(row)`, which calls `SK.maps.revive` and drops a drawing that fails `SK.maps.check`;
  - `maps: {}` in `emptyMirror`.
- `src/lib/sync.js`: pulls `venue_maps` when its `sync_status` stamp changes.
- `src/lib/venues.js`: the drawings and their helpers are deleted. `venueFor(event, maps)` keeps the
  `map_id` lookup and the `localStorage` memory, and calls `SK.maps.match`.
  - The callers (Event, MapPage, VenueForm, demo and anything else `graphify affected` finds) pass the
    mirror's maps.
- `src/ui/VenueForm.svelte`: the "Drawn map" select lists the mirror's drawings.
- `src/ui/StadiumMap.svelte`: unchanged. A drawing that throws while it renders shows "This map can't
  be drawn" instead of breaking the page.
- sync-core copies `core/maps.js` and `supabase/maps/air-albania.json` (VM16) into `src/shared/`.
  `demo.js` and `tests/venues.test.js` use that copy.
- `tests/boundary.test.js`: the app never writes `venue_maps`.
- Docs: the README map section. Change note: `changes/aldo-venue-maps.md` (type feature, where app).

## 4a. Adding a venue from a phone (owner, 2026-12-23)

The goal: from a Claude Code session on a phone, with only this repo cloned from GitHub (no browser, no
extension, no PC), take a new event's link and leave a venue the team can use. That means a map, a
venue, section names and checked free-seat counts. The owner pastes one SQL file into Supabase in the
phone's browser.

- **The `add-venue` skill** (`.claude/skills/add-venue/SKILL.md`, in the repo, so cloud sessions have
  it). You run it as `/add-venue <event link>`. It follows the owner's PC prompt for a new posttick
  event, in the steps below.
  1. Read the docs and how other posttick events are read.
  2. Read the new event and count its free seats with the extension's own reader.
  3. Draw its map.
  4. Write the venue's files.
  5. Check them.
  6. Hand over the SQL.

  When the site needs a code change, the skill makes it as the repo's rules require, and says that a
  Chrome Web Store release is needed before PCs read the event.
- **`scripts/ask-pc.mjs <link>`** (VM17): sends `track <link> ref=<id>` to the user's shortcuts topic,
  waits up to 4 minutes for the PC's answer on their ntfy topic, and saves the page's facts (seats.io
  keys, prices, currency, start, hall) to a file.
- **`scripts/site-check.mjs <link> [--facts <file>]`**: runs a site's adapter (`sites/*.js`) in Node,
  with fetch in place of the extension's network. With `--facts` it never asks for the site's page,
  only seats.io.
  - It prints the event's title, date, hall, currency, prices and sectors, and each sector's free seats
    and price. These are the same counts a PC's scan gives.
  - Checked on 2026-12-23 against live seats.io with Istanbul's keys: 9 sectors, 3,220 seats, the
    free seats by price.
  - For a site that refuses scripts it says so, and names `ask-pc.mjs`.
- **`scripts/seatsio-map.mjs <link> <id> --facts <file>`**: builds a first drawing from the event's
  seats.io chart. Checked on Istanbul: the same 9 codes as the hand-made drawing, outlines about 6
  units off and labels within a few dozen.
  This is how Istanbul and Tonhalle were drawn, now a script instead of a one-off.
  - It takes each section's outline in the chart's units, its seats as dots and the stage, and places
    a label, name and badge inside each polygon.
  - Floors are drawn side by side, as with CCH.
  - It writes `supabase/maps/<id>.json`, which the skill then fixes by hand where needed (labels,
    stands, short names).
- **`docs/maps.md`**, the authoring guide:
  - the drawing format;
  - the section-code rules for each site (posttick's `shortSec`, StubHub's "Lower 101" → 101 and so
    on);
  - what a venue's `.sql` file must hold, and that it must be safe to run twice;
  - a checklist: every sector of the event is drawn or listed in `offMap`, `check()` passes, and
    labels sit inside their sections.

  Any session reads it, with or without the skill.
- **`scripts/map-pull.mjs`**: puts a drawing that was added without the repo back into
  `supabase/maps/`, so git keeps it. It reads either the JSON of `select id, drawing from
  venue_maps` pasted from the SQL editor, or the REST API, when `SUPABASE_URL` and
  `SUPABASE_SERVICE_KEY` are set in the environment (never written to a file).
- **Sized for a phone paste**: each `supabase/maps/<id>.sql` file holds one venue and nothing else. The
  drawing goes in on one line, as compact JSON. `map-sql.mjs` warns above 200 KB.
- **Tracking the event**: the `track` command (VM17) tracks it. That is how the phone gets the page's
  facts, so the event row never has to be inserted by SQL.

## 5. Order of work

1. `schema.sql`: role, `is_admin()`, `venue_maps`, the trigger, RLS and `sync_status`. Then the DB
   test.
2. `core/maps.js` and `tests/maps.test.js` (with the moved checks).
3. A one-time export: a scratch script imports the app's `src/lib/venues.js` and writes the 10
   `supabase/maps/<id>.json` files.
   - Each file must turn back into exactly the same drawing as the live code (deep-equal after
     `revive`).
4. Move the venue steps out of `schema.sql` into `supabase/maps/<id>.sql`, add `scripts/map-sql.mjs`,
   and rerun the DB test.
5. In the app: `npm run sync-core` (with `SK_EXTENSION=../seat-tracker-extension`), then shapes and
   sync, `venues.js`, the callers, `VenueForm`, the guard, demo and tests.
6. The phone kit (§4a): `scripts/site-check.mjs`, `scripts/seatsio-map.mjs`, `scripts/map-pull.mjs`,
   `docs/maps.md`, and the `add-venue` skill. Then check that `seatsio-map.mjs` redraws Tonhalle close
   to the hand-checked drawing, and that `site-check.mjs` counts Tonhalle's free seats as a PC does.
7. Docs and change notes in both repos.
8. Checks:
   - the extension's `node --test tests/*.test.js` and the DB test;
   - the app's `npm test` and `npm run build`;
   - a diff of the shared copies with CR stripped;
   - every venue's map opened in `npm run dev`, against a database with the maps loaded.

## 6. Rollout (order matters: the app no longer has its own drawings)

1. Rerun `schema.sql` in Supabase.
2. Run the `--all` file (or every `supabase/maps/*.sql`) once.
3. Optional: `update public.members set role = 'admin' where email = '<you>';`. This is only needed for
   a later write path from the app or the extension.
4. Only then deploy the app. If it deploys first, maps are blank until step 2 runs.
5. The extension needs one Store release, for the `track` phone command (VM17). Until it is out,
   `ask-pc.mjs` gets no answer: track the link on a PC by hand.

From then on, adding a venue means Claude writes `supabase/maps/<id>.json` and `.sql`, and you paste
the `.sql` file.

## 7. Risks

- **Deploy order** (§6): the app's built-in fallback was dropped by choice (VM4).
- **Phones on an older app build** keep their built-in drawings until they update, so nothing breaks.
- **Exporting the drawings by hand** could change a shape by mistake. Step 3's deep-equal check against
  the live code is what catches that.
- **Grid and regex**: Senidah is the only drawing that uses them. Its tap-a-table and its hidden
  "BARSKI STO" sectors are checked in `tests/maps.test.js`.

## 8. Later (not built now)

- **One drawing per show setup** (VM11): add `events.map_id`. An event's own drawing would win over
  its venue's, and admins would pick it in Edit event.
- **An admin "Upload drawing"** in the app. `members.role` and the RLS are ready for it.
