# Plan: events and venues that aren't tied to a ticket site

Status: **all three phases built** in both repos (phases 1 and 2 on 2026-12-04, phase 3 on
2026-12-05), one release: extension 7.15.0, shared core 3.7.0. Phases 2 and 3 were folded into it
rather than getting releases of their own. Not committed or released yet: run
`supabase/schema.sql` in Supabase first. How phase 3 was built, where it adds to section 6: 6.6.
Written 2026-12-04. The owner of the product made every decision in it on 2026-12-04 (section 1), and settled
the section 8 points the same day: duplicates = same venue + date + time, Belgrade keeps "Senidah
arena", default time zone Europe/Tirane. Don't reopen them while building. Ask only if something
turns out very different from what section 0 says.

It covers both repos: this extension and `../seat-tracker-app`. The app has its own CLAUDE.md and
graphify rules. Follow those rules when working there, and ask the owner before changing either repo.

Three phases, each released on its own:

1. **Events and venues.** Anyone on the team can create an event by hand, with its venue, date, links
   and other details, and buy tickets for it, whatever site sold them.
2. **The viagogo link does the pairing.** A viagogo event ID belongs to exactly one event. Listings,
   sales, saved scans and last sales follow it, and so does the last-sales scan.
3. **A ticket site on a hand-made event.** Adding an eBileta, Posttick or eFinity link to a hand-made
   event turns on requests and seat scans for it.

StubHub reading is not part of this plan (decision 6.1). StubHub links are stored and opened. StubHub
listings and sales are still typed by hand, as today.

## 0. Where things stand before this plan (checked 2026-12-04)

- Extension 7.14.0 (`manifest.json`), core 3.6.0 (`core/config.js`), committed (`1f28c08`).
- **An event is always a ticket-site event.** `events.key` is `<site>:<site id>` (`ebileta:2153`), and
  `site` and `site_id` are `not null` (`supabase/schema.sql`, `events`). Events are created only by the
  extension (`registerEvent` / `registerFromUrl` in `bg/events.js`), from a ticket-site link or the
  eBileta catalog. Requests, scans, event health, sector prices and lots (`purchases`) reference
  `events.key`.
- **Lots on any other event are a stopgap.** A purchase may leave `event_key` empty and carry
  `vg_event_id` + `event_title` + a typed `section` (the check is `purchases_event_check`). The app
  groups those as `vg:<id>`, and lots with neither as `t:<title + when>` (`groupKeyer` in the app's
  `src/lib/lots.js`).
- **The event pickers are narrow.** Add lot in the app (`NewLotSheet.svelte` `choices`,
  `PurchaseSheet.svelte` `choices`) lists tracked events still to come plus viagogo events you already
  list or sold on. A purchase for an event you haven't listed yet has nothing to pick. The extension's
  `savePurchases` refuses any event that isn't tracked.
- **viagogo is paired by guessing.** `SK.viagogo.pickEvent` (`core/viagogo.js`) scores title words
  and the day, and remembers its picks in `events.extra.viagogo`. `matchListing` (`bg/events.js`)
  uses it for listings, sales and last sales. The drawer's `trackedEvent()`
  (`content/sites/viagogo-event.js`) does the same. The app works out an event's viagogo ID by a
  vote over listings, sales and last sales (`model.js`, `vgIdsOf` / `vote`).
- **Nothing reads StubHub.** StubHub listings and sales are typed in the app with `sh:` IDs. The
  manifest has no StubHub host permission.
- **A venue is only text:** `extra.info.venue`, `listings.venue`, `sales.venue`. The app draws 5
  venues by hand (`src/lib/venues.js` `VENUES`: `air-albania`, `kongreseve`, `istanbul-congress-center`,
  `mitsubishi-electric-halle`, `senidah-arena`). `venueFor(event)` guesses which one from sector
  codes and venue text.
- **Deleting an event deletes everyone's lots.** `forgetEvent` (`bg/events.js`) refuses only when the
  event has open requests. `purchases.event_key` is `on delete cascade`, so every teammate's lots on
  the event go, and their tickets and PDFs with them.
- **The app never writes events.** `events` is in the `NEVER` list of the app's
  `tests/boundary.test.js`.
- **The last-sales scan** (`SK.lastSales.scanPlan`, `core/lastsales.js`) visits viagogo events
  someone on the team has a listing on, plus the team's own list (`lastSaleEvents`).
- **Old PCs are locked out by version.** `is_member()` checks the PC's version against the required
  one (`required_update`). Raising the required version therefore keeps older PCs off the database.

## 1. The owner's decisions (2026-12-04)

| # | Question | Decision |
|---|---|---|
| 1.1 | How an event is stored | **B:** one `events` table. The ticket site becomes optional. New events get a neutral key; existing keys stay. A ticket site can be added later. |
| 1.2 | One event on two ticket sites we scan? | No. Almost never happens. At most one ticket site per event. |
| 1.3 | New fields on ticket-site events too | Yes |
| 2.1 | Types | Football, basketball, other sport, concert, festival, theatre/comedy, other |
| 2.2 | Fields for each type | As proposed: home team, away team and competition for sports; artist and tour for concerts; lineup for festivals |
| 2.3 | Title | Built from the fields, still editable |
| 2.4 | Date and time | Date required, time optional (TBA). Times are in the venue's local time. |
| 2.5 | Status | Yes: scheduled, postponed, cancelled |
| 2.6 | Extra fields | All three: the original ticket link (the Ticketmaster page), the face-value currency, notes |
| 2.7 | viagogo and StubHub links | Optional, with a "link missing" warning |
| 3.1 | Venue fields | All: name, city, country, time zone, type, capacity, other spellings, drawn map, notes |
| 3.2 | A venue's own section list | Now |
| 3.3 | Fill the venues table | Yes: the 5 drawn venues and the venues of existing events |
| 3.4 | Required venue fields | Only what the app needs to work (section 2.3) |
| 4.1 | Events and venues shared by the team | Yes |
| 4.2 | Who edits an event | Anyone on the team |
| 4.3 | Deleting | Only when nothing uses the event; otherwise archive it |
| 4.4 | Duplicates | Block two events at the same date and time (with the venue: see 8.1) |
| 5.1 | The viagogo link pairs exactly | Yes. Guessing stays only for events with no viagogo link. |
| 5.2 | Move existing items onto a new event | Yes, after a confirmation (8.3) |
| 5.3 | Events with a viagogo link join the last-sales scan | Yes |
| 5.4 | Links per event | A list (any number) |
| 6.1 | StubHub | Store and open the link only. StubHub reading gets its own plan later. |
| 7.1 | Requests only on events with a ticket site | Yes |
| 7.2 | Adding a ticket site later turns requests on | Yes |
| 8.1 | Add lot picker | All upcoming team events, with search, "Show past" and "+ New event" |
| 8.2 | "Bought on" on a lot | Yes |
| 8.3 | Existing stopgap lots | A **Make this an event** button for those that can't be linked automatically. A confirmation before anything is linked automatically. |
| 8.4 | Events in the past | Allowed |
| 9.1 | App forms | "+ New event" on Events and in Add lot, Edit event, Venues in Settings, "+ New venue" inside the event form |
| 9.2 | Extension forms | The popup, and **Create event from this page** on a viagogo event page |
| 9.3 | What the app may write | Hand-made events, and also links, venue and the other new fields on ticket-site events |
| 10.1 | Where the plan lives | This file, with a pointer in the app's README |
| 10.2 | Delivery | Phases |

## 2. How it behaves (for the READMEs and help)

### 2.1 Two kinds of event, one list

- **Ticket-site event:** added from an eBileta, Posttick or eFinity link, as today. Its seats can be
  scanned and it can have requests.
- **Hand-made event:** created with the New event form. Its seats are never scanned and it has no
  requests (7.1). It has lots, tickets, listings, sales, viagogo scans, last sales, the price list
  and the money, like any event.

Both kinds sit in the same Events list, pickers and Inventory. Both have the new fields (1.3): type,
venue, date and time, status, viagogo links, StubHub links, original ticket link, face-value
currency and notes. A ticket-site event keeps the site's title, because viagogo guessing and the
phone commands read it. Everything else can be edited by anyone on the team (4.2, 9.3).

### 2.2 The New event form (app, popup, viagogo drawer)

Fields, in this order:

1. **Type**: Football, Basketball, Other sport, Concert, Festival, Theatre / comedy, Other.
2. **Type fields**:
   - Sports: home team, away team, competition.
   - Concert: artist, tour.
   - Festival: lineup.
   - Theatre and Other: none.
3. **Title**: built from the fields (2.3) while you haven't typed one. Typing a title stops the
   building; **Build from fields** turns it back on.
   - Sports: "Home vs Away", or the one team given.
   - Concert: "Artist", or "Artist · Tour".
   - Festival, Theatre and Other: typed, since there is nothing to build from.
4. **Venue**: search the team's venues by name, city or another spelling, or **+ New venue**
   (2.3).
5. **Date** (required) and **time** (optional; empty shows "time TBA"), in the venue's local time
   (2.4).
6. **Status**: Scheduled (default), Postponed, Cancelled.
7. **viagogo links** and **StubHub links**: a list each; paste a link, **+ Add another** (5.4).
8. **Original ticket link**: the page the tickets are sold on first (Ticketmaster, a club's shop…).
9. **Face-value currency**: what the face value is printed in. It is the default currency of a new
   lot on this event.
10. **Notes.**

What Save checks:

- **Required for a hand-made event:** type, title, date, venue. The venue is needed because it
  gives the time zone (2.4) and the duplicate rule (4.4) depends on it.
- **Warnings that don't stop Save (2.7):** "No viagogo link: listings, sales and scans of this
  event won't be matched to it", "No StubHub link", "This event is over" (8.4: allowed).
- **Refused:**
  - A link that isn't a viagogo or StubHub event page.
  - A viagogo event that is already on another event ("Already on #12 Albania vs Serbia").
  - A second event at the same venue, date and time (4.4, 8.1). Two events at the same venue on the
    same day with no time set count as the same time; give one of them a time to save it.
    Cancelled events don't count.

### 2.3 Venues

Fields (3.1):

- name
- city
- country
- time zone
- type: stadium, arena, theatre, club, other
- capacity
- other spellings: how sites write the name, such as "AIR ALBANIA STADIUM"
- drawn map: one of the app's drawings, app only
- sections
- notes

**Required (3.4): name and time zone only.** The time zone defaults to Europe/Tirane. The name shows
everywhere, and the time zone turns an event's local time into a real moment (past or upcoming,
"in 3 days", sorting, the 7-day PDF clean-up). Everything else is optional. The Venues list warns
about a venue with no city or country, because the duplicate check reads the city.

- **Sections (3.2):** an ordered list of codes, each with an optional name (`N101`, `E206 · East
  upper`). Lots on a hand-made event at that venue pick a section from this list instead of typing
  it. viagogo's section names are matched against it like a ticket site's sectors. That gives
  teammates' prices per section on hand-made events and correct section labels on their listings
  and sales. A venue with no sections falls back to typed sections, as lots do today.
- **Duplicate venues:** the same name in the same city is refused. A similar name ("Air Albania"
  next to "Air Albania Stadium") is warned about in the form.
- **The table is filled (3.3)** with the 5 drawn venues (sections taken from the drawings) and with
  every venue named by an existing event (section 4.1.2).
- A ticket-site event gets its venue by itself, matched from the site's venue text by name or
  another spelling. A venue that isn't known yet is added with the site's spelling and the default
  time zone.
- **Deleting a venue** works only while no event uses it.

### 2.4 Time

An event stores its local day and time (`starts_on`, `starts_time`). The venue's time zone turns
them into an absolute time, so an event in Düsseldorf shows its local time and is sorted correctly
with events in Tirana. A ticket-site event takes its day and time from the site's date text where
that can be read. If not, it keeps showing the text as today.

### 2.5 Deleting and archiving (4.3)

**Delete event** works only when no one on the team has an open request, a lot, a listing or a sale
on the event. Otherwise it says what is there ("2 lots (Ardit), 3 listings (you)") and offers
**Archive**, which hides the event for you only, as archiving does today. Done requests, scans and
health go with a deleted event, as today. The database refuses to delete an event with lots, even
for an old build (section 4.1.4).

### 2.6 Lots on any event (8.1, 8.2, 8.4)

- **Add lot picker** in the app:
  - lists every upcoming event of the team, not archived, with a search box;
  - shows past events behind **Show past**;
  - has **+ New event**, which opens the form and returns to the lot with the new event picked.
- **Section:** a lot's section on a hand-made event comes from the venue's sections (2.3).
- **Bought on (8.2):** Ticketmaster, Eventim, AXS, See Tickets, eBileta, eFinity, Posttick, Official
  site (club, artist or venue), Other (typed).
  - It defaults to the event's ticket site, else the last one you used.
  - It shows on the lot.
  - Money gets a small **Spent by seller** list (what you spent per seller in the period shown).
    Money has no spending breakdown today, so this list is new.
- The extension's own purchase form accepts any event and has the same Bought on field.

### 2.7 viagogo links pair exactly (phase 2: 5.1–5.4, 8.3, 9.2)

- **Exact pairing:** a listing, sale, saved scan or last sale whose viagogo event ID is in an
  event's viagogo links belongs to that event. There is no guessing. An event can hold several
  viagogo events (5.4), but a viagogo event belongs to only one event.
- **Guessing remains only** for events that have no viagogo link yet.
- **Confirm before linking (5.2, 8.3):** when an event gets a viagogo link (new event, or a link
  added in Edit), Save first asks what already carries that viagogo event ID. If something does, a
  confirmation lists it: "Moving onto #31 Albania vs Serbia: your 2 lots, 3 listings and 1 sale;
  4 lots and listings of teammates; 12 last sales and 3 saved scans. 2 listings were on #12." There
  are two answers:
  - **Link and save** moves everything in one step.
  - **Back** saves nothing, so the link isn't added.
  
  Anything read after that pairs by itself, with no question (5.1).
- **Make this an event (8.3):** Inventory groups that belong to no event get this button. That is a
  viagogo event that no event links to, or a lot with only a typed title. The button opens New event
  filled from the group: its name, its date, and its viagogo link when there is one. Save shows the
  same confirmation, and the group's lots move onto the new event. A typed-title group's lots move
  by their IDs. They are the user's own lots only.
- **On a viagogo event page (9.2):** the drawer shows which event the page belongs to, through the
  exact link. If the page belongs to no event, a bar offers:
  - **Create event from this page**: the form, filled from viagogo. The name goes to the title, or
    to home and away when it reads "A vs B". viagogo's start goes to the date and time. viagogo's
    venue goes to the venue, matched by name or another spelling, or to a new venue's name. This
    page goes in as the viagogo link.
  - **Add to #12 Albania vs Serbia?**: shown when the guess finds an event. It adds this page's link
    to that event, after the same confirmation.
- **Last-sales scan (5.3):** every event with a viagogo link is on the scan's list while it is
  upcoming and not cancelled, whether or not anyone lists on it. **Leave out** still removes one.
  The pace and the bot-check rules don't change.
- **Existing events get their links filled in:** from the viagogo events already paired to them
  (section 5.1). Their page address is filled in the next time someone opens the event on viagogo.

### 2.8 A ticket site on a hand-made event (phase 3: 7.2)

- **From the extension:** **Add ticket-site link** on a hand-made event. Paste the eBileta, Posttick
  or eFinity link. The PC loads the site event, then asks: "Make #31 Albania vs Serbia the eBileta
  event? Its lots, listings and sales stay with it." Then the event can have requests and seat
  scans.
- **From the app:** the phone can't load a ticket site, so it offers **Same as a tracked event…**,
  which picks a ticket-site event a PC already added.
- **The other way round:** when a PC adds a ticket-site link and a hand-made event looks like the
  same event, it asks whether they are the same. "Looks like" means the same venue and day, or a
  shared viagogo link.
- **Which number is kept:** the event keeps its #number, unless the ticket-site event was already in
  use. Then the ticket-site event's number stays.

## 3. Data model at a glance

```
venues (new, team)            events (changed, team)                 purchases (changed, owner)
  id            text pk         key        text pk  'ebileta:2153' | 'ev:<id>'   event_key fk → events  ON DELETE RESTRICT
  name          text  req       site       text  null = hand-made            bought_from text
  city, country text            site_id    text  null with site
  tz            text  req       venue_id   text fk → venues ON DELETE RESTRICT
  kind          text            kind       text   details jsonb   title_auto bool
  capacity      int             starts_on  date   starts_time time (null = TBA)
  aliases       text[]          status     text   'scheduled'|'postponed'|'cancelled'
  map_id        text            links      jsonb  [{ market, id, url }]
  sections      jsonb           ticket_url text   face_currency text   notes text
  notes         text            (title, date, sectors, extra, cats… as today)
```

A hand-made event's key is `ev:` plus `SK.util.newId('e')`. A ticket-site event keeps
`<site>:<site id>`. Every key, the new ones included, gets a #number from the existing
`assign_event_num` trigger.

## 4. Phase 1: events and venues

### 4.1 Database (`supabase/schema.sql`)

Every statement must be idempotent, as the file already is. New columns go at the end of their
tables.

**4.1.1 `venues` (new).**

```sql
create table if not exists public.venues (
  id         text primary key,                  -- 'v…' (SK.util.newId('v')); seeded: the drawing's id
  name       text not null,
  city       text not null default '',
  country    text not null default '',          -- ISO 3166 alpha-2 ('AL'), '' = not known
  tz         text not null default 'Europe/Tirane',
  kind       text not null default 'other',     -- stadium | arena | theatre | club | other
  capacity   int,
  aliases    text[] not null default '{}',      -- how sites write it
  map_id     text not null default '',          -- the app's drawing (src/lib/venues.js VENUES id)
  sections   jsonb not null default '[]'::jsonb,-- [{ "code": "N101", "name": "" }], in order
  notes      text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists venues_name_city on public.venues (lower(btrim(name)), lower(btrim(city)));
```

A trigger `check_venue()` runs before insert or update. It refuses:

- an empty name;
- a `tz` that isn't in `pg_timezone_names`;
- a `kind` that isn't one of the five;
- `capacity <= 0`;
- `sections` that aren't an array of `{code, name}` with non-empty codes, unique once folded
  (`lower`, letters and digits only).

Add `venues` to:

- the `team_members` RLS loop;
- the `touch` trigger loop;
- `sync_status()`, so clients pull it when it changes;
- `cleanup_old()`'s table list, if it lists team tables (check).

**4.1.2 Seeding (3.3).** These run once and are safe to repeat.

1. The 5 drawn venues, with `insert … on conflict (id) do nothing`:
   - **Air Albania Stadium**, Tirana, AL, Europe/Tirane, stadium.
   - **Pallati i Kongreseve**, Tirana, AL, Europe/Tirane, theatre.
   - **Istanbul Congress Center**, Istanbul, TR, Europe/Istanbul, theatre.
   - **Mitsubishi Electric Halle**, Düsseldorf, DE, Europe/Berlin, arena.
   - **Senidah arena**, Belgrade, RS, Europe/Belgrade, arena. See 8.2 about this name.

   For each one:
   - `id` and `map_id` are the drawing's id;
   - `aliases` are the drawing's `names`;
   - `sections` are the drawing's section codes plus its `offMap` codes.

   Generate the section lists once with a small Node script that imports the app's `venues.js`. Paste
   its output into schema.sql. Don't keep the script in either repo.
2. Every distinct `events.extra->'info'->>'venue'` that matches no venue's name or another spelling
   (compared folded: lowercase, letters and digits only) becomes a venue. Its name is the text, and
   the text is also kept as another spelling. The time zone is the default and the city is empty.
3. `events.venue_id` is set for every event whose venue text matches a venue name or another
   spelling (folded), unless the slot rule (4.1.3) would refuse it. In that case it stays empty.

**4.1.3 `events` (changed).**

```sql
alter table public.events alter column site drop not null;
alter table public.events alter column site_id drop not null;
-- check: (site is null) = (site_id is null)
create unique index if not exists events_site on public.events (site, site_id) where site is not null;
alter table public.events add column if not exists venue_id      text references public.venues (id) on delete restrict;
alter table public.events add column if not exists kind          text not null default 'other';
alter table public.events add column if not exists details       jsonb not null default '{}'::jsonb;
alter table public.events add column if not exists title_auto    boolean not null default false;
alter table public.events add column if not exists starts_on     date;
alter table public.events add column if not exists starts_time   time;
alter table public.events add column if not exists status        text not null default 'scheduled';
alter table public.events add column if not exists links         jsonb not null default '[]'::jsonb;
alter table public.events add column if not exists ticket_url    text not null default '';
alter table public.events add column if not exists face_currency text not null default '';
alter table public.events add column if not exists notes         text not null default '';
create index if not exists events_links on public.events using gin (links jsonb_path_ops);
-- 4.4: one event per venue, day and time; no time = one "TBA" slot; cancelled ones don't count
create unique index if not exists events_slot on public.events
  (venue_id, starts_on, coalesce(starts_time::text, 'tba'))
  where venue_id is not null and starts_on is not null and status <> 'cancelled';
```

`kind` takes `football | basketball | sport | concert | festival | theatre | other`, and `status`
takes `scheduled | postponed | cancelled`. Both are checked by the trigger below, so the lists stay
in one place.

A trigger `check_event()` runs before insert or update and does the following:

- **Checks:** a valid `kind` and `status`. The `details` keys must fit the kind: `home`, `away` and
  `competition` for the sports kinds, `artist` and `tour` for concert, `lineup` for festival, all
  strings of at most 120 characters.
- **For a hand-made event** (`site is null`): `title` must not be empty, and `starts_on` and
  `venue_id` must be set.
- **Normalizes `links`:** an array of at most 20 `{market, id, url}` entries.
  - `market` is `viagogo` or `stubhub`.
  - A viagogo entry needs its event number, read from the url (`/E-<n>`, `EventID=<n>`) or given as
    the id (5+ digits). It is the same rule as `SK.lastSales.eventIdFrom`.
  - A StubHub entry takes its id from `/event/<n>` when there is one, else `''`.
  - A url must be `https:` on a viagogo or StubHub host, or `''`.
  - Duplicates inside one event are dropped.
- **Refuses** (`link_taken: #<num> <title>`) a viagogo id, or a non-empty StubHub id, already in
  another event's `links`. It takes `pg_advisory_xact_lock(hashtext('event-links'))` first and
  looks up with `links @> '[{"market":…,"id":…}]'`.

The `events_slot` violation must reach the clients as a readable message. Either catch
`unique_violation` in the clients and look up the other event, or raise `slot_taken: #<num> <title>`
from the trigger before the index fires. The trigger is preferred, because then both clients show
the same words.

**4.1.4 Deleting (4.3).**

- Drop and re-add `purchases.event_key`'s foreign key as `on delete restrict` (constraint
  `purchases_event_key_fkey`). Even an old build can then never delete lots through an event.
- `events` leaves the `team_members` loop and gets its own policies: select, insert and update for
  members. There is **no delete policy.**
- `delete_event(p_key text) returns jsonb` is `security definer` and members only. It counts, over
  every user:
  - open requests;
  - lots;
  - listings (any market);
  - sales.

  If any count is above zero, it returns
  `{ deleted: false, reason: 'in_use', counts: { requests, lots, listings, sales },
  by: [display names] }`. Otherwise it deletes the event: done requests, scans, health and sector
  prices go with it by the existing cascades, and `vg_*` rows are set to null. It then returns
  `{ deleted: true }`.

**4.1.5 Requests only on ticket-site events (7.1).** A trigger `check_request_event()` runs before
insert, or before an update of `event_key`, on `requests`. It refuses
`no_site: this event has no ticket site to scan` when the event's `site` is null.

**4.1.6 `purchases.bought_from` (8.2).**
`alter table public.purchases add column if not exists bought_from text not null default '';`
It holds a seller code (`ticketmaster`, `eventim`, `axs`, `seetickets`, `ebileta`, `efinity`,
`posttick`, `official`) or the typed name for Other, at most 60 characters. The check lives in core.
The database only caps the length.

**4.1.7 The PGlite test** (`tests/db/schema.test.mjs`) covers all of 4.1 (section 4.7).

### 4.2 Shared core: `core/events.js` (new, copied to the app)

This file is pure: no `chrome.*` and no DOM. It uses the `SK` IIFE + `module.exports` pattern, as
the other core files do. Add it to `background.js` `importScripts`. In the app, add it to
`scripts/sync-core.mjs` `FILES` (after `core/util.js`) and to `src/lib/sk.js`. That makes 18 shared
files.

`SK.events`:

- **`KINDS`**: `[{ key, label, fields: ['home','away','competition'] | ['artist','tour'] | ['lineup'] | [], builds: bool }]`.
- **`STATUSES`**, **`SELLERS`**: `[{ key, label }]`, plus `sellerLabel(value)`.
- **`titleOf(kind, details)`**: the built title (2.2.3), or `''` when the kind builds none or the
  fields are empty.
- **`newKey()`**: `'ev:' + SK.util.newId('e')`.
- **`parseLink(text)`**: `{ market, id, url } | { error }`, the same rules as the trigger (4.1.3).
  It reuses `SK.lastSales.eventIdFrom` for viagogo.
- **`check(fields, ctx)`**: `{ errors: [text], warnings: [text] }`.
  - `ctx = { events, venues, key }` (the event being edited, if any).
  - It covers the required fields, the links, a taken viagogo or StubHub id, the slot rule, "this
    event is over", and the missing-link warnings. The database has the last word, but the forms
    show these first.
- **`venueCheck(fields, venues)`**: the same for a venue, including the similar-name warning.
- **`dateText(ev)`**: the `date` text written for a hand-made event, so that every existing reader
  of `events.date` keeps working (`SK.viagogo.parseWhen`, `SK.util.splitEventTitle`,
  `core/stages.js`). Pick a format `parseWhen` already reads, and prove it with a round-trip test.
- **`startsAt(ev, venue)`**: `{ at: ms, tba: bool }` from `starts_on` / `starts_time` in the venue's
  time zone. With no venue it uses Europe/Tirane, and with TBA it uses local midnight. It uses `Intl`
  to find the offset, so it works in the service worker and the app.
- **`isOver(ev, venue, now)`**: once the event's local day has ended.
- **`sectionsOf(venue)`**: sector-shaped `[{ id: code, code, name }]`, for a hand-made event's
  `sectors`.
- **`parseSections(text)`** / **`sectionsText(list)`**: the sections editor, one per line
  (`N101` or `N101 · North lower`). It also accepts ranges like `N101-N107`.
- **`matchVenue(text, venues)`**: a venue by folded name or another spelling (equal first, then
  contains), else null.
- **`whenFromSite(dateText, title)`**: `{ starts_on, starts_time } | null`, for a ticket-site
  event's date text. It builds on `SK.viagogo.parseWhen`.

`core/util.js` `eventInfo(ev)` changes so the structured fields come first when set: the name from
`title`, the day and time from `starts_on` / `starts_time`, the venue from `ev.venue.name` (the
resolved venue that both mirrors attach, 4.3 and 4.5). An event without them reads exactly as
today.

### 4.3 Extension: service worker

**`bg/remote.js`:**

- Pull `venues` (`toVenue`).
- Read the new event columns in the event mapping.
- Add `insertVenue`, `patchVenue`, `deleteVenue` and `insertEvent` for hand-made events.
- `patchEvent` takes the new fields.
- `deleteEvent` calls `delete_event` and returns its answer.
- A `link_taken:`, `slot_taken:` or `no_site:` error becomes its readable message.

**`bg/store.js`:** add `venues` to the mirror.

**`bg/events.js`:**

- **`createEvent(fields, userId)`**: `SK.events.check`, then insert with `newKey()`. `title_auto`
  follows the form. For a hand-made event, `date = dateText(...)`, `sectors = []` and
  `extra.info = splitEventTitle(...)`.
- **`updateEventInfo(key, fields)`**: for both kinds. On a ticket-site event `title` isn't changed;
  everything else in 2.1 is.
- **`saveVenue(fields)`**, **`deleteVenue(id)`**: refused while an event uses the venue, naming
  those events.
- **`registerEvent`**: on insert, and once on an existing event with no `venue_id`, it fills
  `venue_id` with `matchVenue(info.venue)`. If no venue matches, it inserts one (2.3). It fills
  `starts_on` / `starts_time` from `whenFromSite`, only while the slot is free. Otherwise it leaves
  them empty, and the event card says "same venue and time as #31" (phase 3 joins them).
- **Every path that needs a site skips an event whose `site` is null:**
  - `ensureEvent`: returns the event, with `sectors = sectionsOf(venue)`, and never calls an
    adapter;
  - `scanEvent` / `doScanEvent`;
  - `checkOpenSectors`;
  - `previewScan`;
  - the sweep and auto timers in `background.js` `syncAlarms`;
  - the catalog loops;
  - `eventByIdSM`;
  - the scan commands in `bg/commands.js`.

  Go through every `SK.site(ev.site)` and `m.events` loop (about 40 places) and make each one safe
  with `site` null.
- **`addRequest`**: refuses "This event has no ticket site to scan" before the database does.
- **`savePurchases`**: accepts any event and sets `bought_from`.
- **`forgetEvent`**: calls `Remote.deleteEvent`. An `in_use` answer becomes the 2.5 message, and
  the popup then offers Archive.
- **`matchListing`**: a hand-made event joins the guessing pool, with `sectors = sectionsOf(venue)`,
  so `SK.viagogo.sectorFor` finds its sections. Phase 2 makes this exact.

**`background.js`:**

- **`buildState`:** `events` includes hand-made events, with:
  - `hasSite`;
  - `siteLabel`: the type label when there is no site;
  - `kind`, `details`, `status` and `venue` (the resolved row);
  - `startsAt`, `links`, `ticketUrl`, `faceCurrency`, `notes`;
  - `warnings` from `SK.events.check`;
  - `url`: `ticket_url` for a hand-made event.

  `state.venues` is the list.
- **Handlers:** `createEvent`, `updateEventInfo`, `saveVenue`, `deleteVenue`. `forgetEvent` returns
  the `in_use` answer.

### 4.4 Extension: popup and shared UI

- **`ui/components.js` `eventForm(ctx, { event, prefill, onSaved })`**: the 2.2 form. It shows
  errors and warnings from `SK.events.check` as you type, and the database's answer on Save. It
  goes here because the phase 2 drawer uses it too.
- **`ui/components.js` `venuePicker` and `venueForm`**: search plus **+ New venue** (name, city,
  country, time zone, type, capacity, other spellings, notes). The popup doesn't edit sections or
  the drawn map; the app does (4.5).
- **Popup "Add" box:** the box becomes **Add** (was "Add a request"), with two tabs: **Request**
  (today's form, listing only events with a site) and **New event**.
- **Popup events list (`renderEvents`):**
  - A hand-made event shows its type, venue, local date and time (or "time TBA"), a status badge
    and its link chips (missing ones in the warning colour).
  - It has no scan or auto controls.
  - Its menu has Edit event, Open ticket link and Delete event (2.5: on `in_use`, the message plus
    an **Archive** button).
  - A ticket-site event's menu gets **Edit event info** (4.2, 9.3).
- **The extension's purchase form** gets Bought on (2.6).

### 4.5 App (`seat-tracker-app`, under its own CLAUDE.md and graphify rules)

Run `npm run sync-core` first, so `core/events.js` and the changed `core/util.js` are copied.

**`src/lib/shapes.js`, `sync.js`:**

- the new event columns;
- `toVenue`;
- `venues` in `SPECS` and `emptyMirror`;
- `bought_from` on purchases.

**`src/lib/model.js` `buildView`:**

- Hand-made events are in `v.events`, with the same fields as the extension's state (4.3).
- Their `sectors` come from `sectionsOf(venue)`, and `time` comes from `startsAt`.
- The four helpers at the top that call `SK.site(ev.site)` must handle a null site.
- Requests on a hand-made event can't exist, so the status code needs no change.

**`src/lib/actions.js`:**

- `createEvent`, `updateEvent` (both kinds, 9.3), `deleteEvent` (rpc `delete_event`), `saveVenue`,
  `deleteVenue`;
- `addLot` / `savePurchase` get `bought_from`;
- a lot's default currency is the event's `face_currency` when it is set.

**`tests/boundary.test.js`:**

- Take `events` out of `NEVER`.
- New test: `events` and `venues` are written only from `lib/actions.js`, and never with
  `.delete(` (events are deleted only through `rpc('delete_event')`).
- Update the README's "What the app writes" section to match.

**Routes and UI:**

- **`src/routes/EventSheet.svelte` (new):** New event and Edit event, the 2.2 form.
- **`src/routes/VenueSheet.svelte` (new):**
  - the venue fields;
  - the **sections** editor (`parseSections` / `sectionsText`);
  - the drawn map, picked from `VENUES`.
- **`src/routes/Venues.svelte` (new, from Settings):**
  - search;
  - the venue's city and events count;
  - the "city missing" warning;
  - delete while unused.
- **`src/ui/EventPicker.svelte` (new):** the 2.6 picker, used by both lot forms. It has search, Show
  past and + New event, which opens EventSheet and returns with the event picked. Phase 1 still
  lists the stopgap `vg:` groups, under "Not an event yet".
- **`NewLotSheet.svelte`, `PurchaseSheet.svelte`:**
  - use `EventPicker`;
  - on a hand-made event, the section select reads `ev.sectors` (the venue's sections), as it does
    for tracked events, and falls back to typed text when the venue has none;
  - get the **Bought on** select.
- **`Events.svelte`:** **+ New event**. The list and search include hand-made events, by type,
  venue and status.
- **`Event.svelte`:**
  - A hand-made event's page has its type, venue, local date and time, status, links (missing ones
    warned), original ticket link, notes, and its lots, listings, sales and viagogo scans. It has no
    requests or scans.
  - **Edit event** is shown on both kinds.
  - The stadium map shows when the venue has a `map_id`.
- **`AddRequest.svelte`:** the event list has only events with a site.
- **`Money.svelte`:** **Spent by seller** (2.6).
- **`src/lib/venues.js` `venueFor(event)`:** `event.venue.map_id` decides first, exactly. The
  guessing stays for events with no venue.

### 4.6 Docs

- **Extension `README.md`:**
  - Events: the two kinds, the New event form, deleting and archiving;
  - Venues;
  - Bought on;
  - the database table list.
- **Extension `help/`** and `core/help.js`: where they describe adding events.
- **`COMMANDS.md`:** hand-made events in phone command lists, if they show there.
- **App `README.md`:**
  - Events;
  - Venues;
  - Inventory (the picker, Bought on);
  - Money (Spent by seller);
  - What the app writes;
  - the pointer to this plan (already added).

### 4.7 Tests

**Extension unit (`node --test tests/*.test.js`):**

- `tests/events.test.js` (new):
  - `titleOf` for each kind;
  - `parseLink`: viagogo `/E-`, `EventID=`, a bare number, StubHub `/event/`, other hosts refused;
  - `check`: required fields, the warnings, a taken link, a taken slot, TBA versus TBA, cancelled
    ignored;
  - a `dateText` round trip through `parseWhen` and `splitEventTitle`;
  - `startsAt` in Tirana, Istanbul and Düsseldorf, across a daylight-saving change;
  - `sectionsOf`, `parseSections` with ranges, `matchVenue`.
- Service-worker tests: a hand-made event is never scanned, swept or timed; `addRequest` refuses
  it; `savePurchases` accepts it; `forgetEvent` shows `in_use`.
- `tests/listings.test.js`: `matchListing` finds a hand-made event and its venue section.

**Extension DB (`node tests/db/schema.test.mjs`):**

- `venues`: the seed, the unique name and city, `check_venue`;
- `events`: `site` null allowed only with `site_id` null, the hand-made required fields, the slot
  index (TBA collides, cancelled doesn't), links (bad, taken, normalized);
- `requests` refused on a site-less event;
- `delete_event` counts across users through RLS (lots of user B block user A's delete);
- the `purchases` foreign key restricts;
- running the file twice changes nothing.

**Extension browser:** `tests/browser/popup.mjs` covers the New event form (errors, warnings, save)
and the hand-made event card.

**App (`npm test`):**

- `model.test.js`: a hand-made event's sectors from its venue and its time from the venue's zone;
- `boundary.test.js` as in 4.5;
- `venues.test.js`: `map_id` decides first;
- a lots test: a lot on a hand-made event with a venue section.

### 4.8 Release

These are the owner's steps, in order:

1. Run `supabase/schema.sql` in Supabase **before any PC updates.**
2. Bump to extension 7.15.0 and core 3.7.0 (`core/config.js`). Run `./release.sh` and upload to the
   Chrome Web Store. **No new permission**, so this is a plain update.
3. Once 7.15.0 is live, require it (`team_settings.data.update`). Older builds crash on an event with
   no site, and the required version keeps them off the database.
4. Deploy the app (`npm run sync-core`, test, push).
5. Only then create the first hand-made event.

## 5. Phase 2: the viagogo link does the pairing

### 5.1 Database

**Fill the links of existing events.** This runs once and is safe to repeat:

- For every event whose `links` is `[]`, collect the viagogo event IDs from its listings, sales,
  `vg_last_sales` and `vg_scans` (`event_key` = the event). Add each one as
  `{ market: 'viagogo', id, url: '' }`.
- An ID found on two events is left out of both. A query in the README's upgrade notes lists those,
  so the owner can add them by hand.

**`link_event_items(p_key text, p_apply boolean default false, p_purchases text[] default '{}') returns jsonb`.**
It is `security definer` and members only.

- **What it covers:**
  - `purchases` (every user), `listings`, `sales`, `vg_last_sales`, `vg_scans` and `vg_scan_days`
    whose `vg_event_id` is one of the event's viagogo IDs and whose `event_key` is another event or
    null;
  - plus the caller's own purchases in `p_purchases`, for a typed-title group (8.3).
- **It returns** `{ mine: { lots, listings, sales }, team: { lots, listings, sales },
  market: { lastSales, scans, days }, from: [{ key, num, title, n }] }`. `from` lists the events
  that items leave.
- **With `p_apply`, it moves them all in one step:**
  - It sets `event_key`.
  - A purchase's `sector_id` comes from its `section` text, matched folded against the event's
    sectors (a hand-made event's are its venue's sections). The `section` text is kept.
  - A listing's or sale's `sector_id` becomes null, and the next read matches it again.

**Removing a link moves nothing back.** The items stay where they are.

### 5.2 Shared core

- `SK.viagogo.eventOfVg(events, vgEventId)`: the event whose links hold the ID, or null.
- `pickEvent`: only events with no viagogo link go into the guessing pool.
- `SK.lastSales.scanPlan(src, …)`: a new `src.events`. Every viagogo ID of an event that isn't
  cancelled and isn't over becomes a target with `source: 'event'` and the event's title. The
  14-day listing window doesn't apply to these. `watch[id].mode === 'off'` still leaves one out.

### 5.3 Extension

**Matching, exact first:**

- **`bg/events.js` `matchListing`:** the request first, then `eventOfVg`, then the guess. The sale
  and last-sale savers use the same function.
- **`saveVgScan`:** gets `event_key` from `eventOfVg`.

**Linking:**

- **Before saving an event whose viagogo links changed** (`createEvent` / `updateEventInfo`):
  1. Insert or patch with the new links.
  2. Call `link_event_items` as a dry run.
  3. If anything would move, undo and return `{ confirm: counts }`. The form shows the 2.7
     confirmation. **Link and save** calls again with `confirmed`, which saves and applies.

  It is simpler to run the dry run before the write. The dry run needs the event's IDs, so either
  pass them in as a parameter, `p_ids text[]` (preferred), or save first. Choose when building.
- **`background.js`:** passes events into `scanPlan`. The last-sales list in the popup shows "event"
  as the source.

**The drawer (`content/sites/viagogo-event.js`):**

- `trackedEvent()` is exact by link first.
- A page that belongs to no event gets the 2.7 bar: **Create event from this page** (the
  `eventForm` from `ui/components.js`, filled in) or **Add to #n …?**.
- An event whose link for this page has `url: ''` gets this page's address filled in (no question:
  it's the same viagogo event).

**Popup:**

- Untracked listing groups get **Make this an event**.
- The event form handles `{ confirm }`.

### 5.4 App

- **`model.js`:** `ev.vgEventIds` comes from links. The vote stays only for events with no viagogo
  link. `ev.vgEventId` / `sellUrl` use the first link.
- **`lots.js` `groupKeyer`:** `byVg` from every event's viagogo IDs.
- **Inventory:** groups with no event (`vg:` and `t:`) get **Make this an event**. It opens
  `EventSheet`, filled from the group, and passes the group's own lot IDs as `p_purchases`.
- **`EventSheet`:** the confirmation (2.7).
- **`EventPicker`:** "Not an event yet" entries show Make this an event next to them. Adding a lot
  straight onto one still works as today.
- **Boundary test:** the app may call `link_event_items`.

### 5.5 Docs and tests

**Docs:** the README sections on viagogo matching, the drawer, the last-sales scan and Inventory, in
both repos.

**Tests:**

- DB: the backfill (an ID on two events skipped, a second run changes nothing), and
  `link_event_items` dry run versus apply across users, with sectors matched from section text.
- Unit:
  - `eventOfVg`;
  - `pickEvent` skips linked events;
  - `scanPlan` with `src.events` (cancelled, over, left out);
  - `matchListing` exact before guessing.
- Browser: `tests/browser/viagogo-event.mjs` covers the bar's Create and Add-to, and filling in the
  address.
- App: `groupKeyer` with links, and Make this an event.

### 5.6 Release

1. Run schema.sql first.
2. Release extension 7.16.0 and core 3.8.0, then require it. (Built: folded into 7.15.0 / 3.7.0 with phase 1, one release.)
3. Deploy the app.

## 6. Phase 3: a ticket site on a hand-made event

### 6.1 How

The hand-made event is **merged into the ticket-site event**: the site event's key
(`ebileta:2153`) is kept, and the hand-made row goes.

Keys of ticket-site events stay derivable from the page address. That means every on-site lookup
(`SK.eventKey(site, id)` in `content/shell.js`, `content/sites/*.js`, `registerEvent`,
`bg/commands.js`) keeps working with no change. The number rule in 2.8 keeps the #number people know.

### 6.2 Database

**`merge_into_site_event(p_from text, p_into text) returns jsonb`.** It is `security definer` and
members only. `p_from` must have no site, and `p_into` must have one. Both are locked. In one step:

1. **Copy fields:** `venue_id`, `kind`, `details`, `starts_on`, `starts_time`, `status`,
   `ticket_url`, `face_currency` and `notes` go from `p_from` onto `p_into` where `p_into`'s are
   empty. `links` are combined: clear `p_from`'s first, so the link check passes. The title stays
   the site's.
2. **Move rows:** `purchases`, `tickets.sector_id`, `listings`, `sales`, `vg_last_sales`, `vg_scans`,
   `vg_scan_days` and `alerts.event_key` move from `p_from` to `p_into`.
3. **Map sectors:** every moved `sector_id` that was a venue section code becomes `p_into`'s sector
   with the same folded code, else null. The text is kept.
4. **Number:** if `p_into` has no requests, lots, listings or sales of its own, it takes `p_from`'s
   number. Move the `event_numbers` row. `num` is unique, so free `p_into`'s number first. Otherwise
   `p_into` keeps its number.
5. **Delete `p_from`.**

It returns `{ merged: true, key, num }` or `{ merged: false, reason }`.

### 6.3 Extension

- **A hand-made event's menu: Add ticket-site link.**
  1. Paste the link.
  2. `registerFromUrl` loads the site event (and its sectors).
  3. The confirmation (2.8) appears.
  4. The merge runs.
- **Adding a ticket-site link by URL** (`registerFromUrl`, the popup and the catalog): after
  registering, look for a hand-made event at the same venue (by `matchVenue`) on the same local day,
  or one sharing a viagogo link. If there is one, ask "Is this #31 …? Merge / Keep apart".
- **Requests:** once merged, the event has a site, so requests and scans work (7.2).

### 6.4 App

- **Event page of a hand-made event: Same as a tracked event…** Pick a ticket-site event from the
  list, confirm, and the merge runs. The phone can't register a site event, so the PC adds it first.
- **Boundary test:** the app may call `merge_into_site_event`.

### 6.5 Tests and release

**DB tests for the merge:**

- rows of two users move;
- sector codes are mapped, and unknown codes become null;
- the number is kept or not, as 6.2 says;
- links are combined without `link_taken`;
- a hand-made `p_into`, or a site event as `p_from`, is refused.

**Unit and browser tests:** the menu flow and the "Is this #31?" question.

**Release:** extension 7.17.0, core 3.9.0, with schema.sql first. (Built 2026-12-05 and folded into
7.15.0 / 3.7.0 with phases 1 and 2.)

### 6.6 As built (2026-12-05)

What the build added to 6.1–6.5, so nothing on an event is lost in a merge:

- **`merge_into_site_event(p_from, p_into, p_dry)`**: `p_dry` returns `{ dry, num, own, counts }`
  and changes nothing. The question before Merge says the number from it, exactly.
- **Also moved:** the price list (`sector_prices`, mapped like the sectors; one the site event
  already has wins), each person's "archived" mark (`profiles.settings.archivedEvents`) and the
  team's buy limit for the event (`team_settings.eventBuyLimits`).
- **Number:** the two `event_numbers` rows swap instead of one being freed, so no number is ever
  given out again.
- **Fields:** status comes over while the site event's is still Scheduled; notes are put together,
  not only filled when empty. A day and time that would clash with a third event at the site
  event's venue are left as they were; the rest still merges.
- **"Is this #31?"** is a **Same event?** box on top of the popup's Events, worked out from what the
  PC has (`SK.events.lookAlikes`: a shared viagogo event, or the same venue on the same local day,
  the site event's day read from its date text when its own is empty). It covers every way a site
  event is added (its page, a pasted link, the catalog, the phone), until its day is gone by.
  **Keep apart** is stored on the site event (`extra.apart`), for the whole team.
- **Back** after Add ticket-site link takes away a site event loaded only for the question, while
  nothing is on it (`delete_event`).
- **App:** **Same as a tracked event…** (a sheet, `routes/MergeSheet.svelte`) lists the ticket-site
  events, the look-alikes first; the event page says which one it looks like.

## 7. Order of work (every phase)

1. **`supabase/schema.sql` and the DB test.** Run the PGlite test until it passes.
2. **Extension `core/`** (`core/events.js`, then the core changes) with unit tests.
3. **Extension `bg/` and `background.js`, then `ui/components.js`, the popup and the drawer**, with
   browser tests.
4. **App: `npm run sync-core`.** Check the three-way hash (copy, extension file and manifest equal
   on LF content).
5. **App `lib/`, then routes and UI**, with `npm test`.
6. **Docs in both repos.**
7. **The owner:** run schema.sql in Supabase, release to the Store, require the version, deploy the
   app, commit.

Ask the owner before starting each phase. Every change spans both repos (CLAUDE.md in each).

## 8. Points to confirm, and problems to expect

1. **Duplicate rule (4.4), to confirm.** The answer said "block two events that have the same date
   and time". This plan blocks the same **venue**, date and time. Two different matches often start
   at the same time on the same evening (Albania and Kosovo qualifiers, for example), and a date and
   time alone would refuse the second one.
2. **"Senidah arena", to confirm.** The app's drawing has this name but its other spellings are
   "Stark Arena" / "Štark Arena" (Belgrade). The seed keeps the drawing's name. Rename the venue
   after seeding if Štark Arena is meant.
3. **Default time zone: Europe/Tirane**, for new venues and for events with no venue. Change it in
   the venue for anything abroad.
4. **Venues created from site text** start with no city or country, and their name is spelled the
   way the site writes it ("AIR ALBANIA STADIUM" becomes a venue only if it matches no drawn venue).
   The Venues list warns about them. Expect to tidy them once.
5. **Old builds:** a PC older than 7.15.0 must not meet an event with no site. That's why step 3 of
   4.8 (require 7.15.0) comes before the first hand-made event. The same applies to an app tab left
   open from before the deploy. Its update check reloads it.
6. **A ticket-site event in a taken slot** (a hand-made event already sits at that venue and time)
   gets no venue or time in phase 1. Phase 3 is how the two become one. Until then, its card says
   which event it clashes with.
7. **Phase 1 still guesses viagogo** (now among hand-made events too), with the same risk of a wrong
   pick as today. Phase 2 removes the guess for every event with a viagogo link.
8. **Unmatched sections:** viagogo section names that don't match a hand-made venue's sections stay
   as typed text. That's the same as an untracked event today. Adding the section to the venue fixes
   every listing on the next read.
9. **No Store permission change** in any phase. StubHub reading (6.1) would add one: its own plan,
   later.
