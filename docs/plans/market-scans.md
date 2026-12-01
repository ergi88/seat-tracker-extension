# Plan: store viagogo event scans for analysis ("market scans")

**Later decision (2026-12-01, by the owner): replaced by [team-scans.md](team-scans.md).** The
team-wide listing tables (`vg_market_scans`, `vg_market_listings`), `save_market_scan`,
`cleanup_market_scans`, `bg/marketscans.js` and the switch `vgMarketStore` are gone: one team store
(`vg_scans`) holds the stored scans, at most one an hour per event by itself, checked before saving,
and rolled up into daily records (`vg_scan_days`). Read this plan as history.

Status: **implemented 2026-11-30, not committed, not released.** Steps 0–9 are done and every suite
passes in both repos. Left for the owner: step 10.3 (run `supabase/schema.sql` in Supabase before any PC
updates), 10.4 (the manual check on a real event) and 10.5 (commits). Every decision below was made by
the owner of the product.

**Later decision (2026-12-01, by the owner):** the drawer scans by itself and saves by itself. This
replaces the decision below that Save scan stays a button:
- With a new per-PC switch `vgAutoScan` (on by default, in On-site panels), Scan is pressed by itself
  once no viagogo filter is on. It runs once per page load and event, never while the bot check has
  paused the PC, and a Stop is respected.
- Save scan is pressed by itself after every complete, unfiltered scan, one started by hand included.
- `vg_scans` and its newest-2 rule are unchanged. It went into the unreleased 7.13.0 / core 3.5.0.

**Later decision (2026-12-01, by the owner): every saved scan is kept, until further notice.**
- The newest-two trigger on `vg_scans` and its 120-day clean-up are gone.
- Changes lets you tick two or more scans, in the drawer and in the app. Two are compared as before;
  three or more show as a timeline (`SK.market.compareScans`).
- Saved scans are listed without their listings, and the listings come by id when needed. The PC
  keeps the listings of its newest 2 saved scans.

**Where the code went past the draft below (2026-11-30):**

- `cleanup_old()` runs as whoever calls it, and nobody may delete market scans directly (the revoke).
  A plain `delete` in it would fail and take every other clean-up down with it. So the delete lives in
  `cleanup_market_scans()` (`security definer`), which `cleanup_old()` calls. It runs for a member, or
  from the SQL editor with no user. A stranger's call does nothing.
- `save_market_scan`:
  - A missing event ID is checked null-safe (`coalesce`). The draft's `v_ev !~ …` let a null through.
  - The array length uses `case`, because SQL doesn't promise to short-circuit `or`.
  - An unreadable time or flag raises `bad_scan`.
  - A tracked event or an owner that no longer exists becomes null instead of failing the foreign key.
  - Both inserts name their columns.
- `marketScanOf` takes one more `ctx.me` (your user ID), so rows marked "Your listing" get you as owner.
- When a `recent` answer names the scanner, it says "you".
- The drawer checks viagogo's filters in the address at the start of the scan and at the end.
- `core/help.js` (the popup's "?" and the guide page) got the drawer item and the switch.
- Step 8.1's LF-hash rewrite wasn't needed: `sync-core.mjs` hashes LF text now. The three-way check
  (copy = extension = manifest) was run, and all 16 files are in step.

Before you change anything, in either repo, get the owner's go-ahead. Both CLAUDE.md files require it.
This feature spans **seat-tracker-extension** and **seat-tracker-app**, and both repos' graphify-first
rules apply in their own repo.

---

## 1. Goal

When the viagogo event drawer's **Scan** finishes, the PC stores what it read in Supabase on its own,
with no extra click. The team will chart this data in later features: price over time, discounts,
section depth, how splits are offered, us vs. the market.

This step only **collects** the data. Nothing new is shown in the app or the drawer apart from one line
in the drawer's scan note.

## 2. Decisions

| Topic | Decision |
|---|---|
| Which scans | **Complete scans only**: "Show more" ran to the end. Stopped scans and scans cut off by the 20-min limit are not stored. |
| Which events | **Every viagogo event** scanned in the drawer, tracked in Seat Tracker or not. |
| Signed out of viagogo | **Stored, flagged** with `signed_in = false`. Such scans have no listing IDs, no "Your listing" labels, and different display prices. |
| viagogo filters on | **Not stored.** The scan still shows on screen, and the note says why it wasn't stored. |
| Duplicates | **At most 1 per event per 15 min, team-wide**, judged on the scan's own time. Signed-in and signed-out scans are **counted separately**. |
| Who can read | **The whole team**, like viagogo last sales. |
| Who can write | Only the database function `save_market_scan`. Rows are write-once: nobody edits them, the app included. |
| Layout | **A header table plus one row per listing**, written in **one database function call** (one transaction). |
| Listing fields | Strikethrough price, shown price, currency, section, row, tickets. Also: quantity min/max, "Only N left", the raw quantity text and a **derived split label**; listing ID, list position, map sprite/zone, sold flag; features and tags; the **"-41%" badge as shown**; the "mine" flag; and the **owner stamped at scan time** (yours or a teammate's). |
| Seats | **Not stored.** For your own listings, a later chart joins `listing_tickets → tickets.seat` by listing ID. |
| Prices | **Stored exactly as shown, with their currency.** No conversion and no calibration; that happens later, in chart code. |
| Header fields | Event info (viagogo id, name, start, venue); the tracked event key, plus the matched ticket-site sector on each row; scan quality ("Showing X of Y", pages, duration, page URL); who scanned (user, PC name, extension version). |
| Retention | **90 days after the event date.** If the page has no readable event date, **365 days after the scan**. Enforced by `cleanup_old()`. |
| Failures | **Queued on the PC** (`chrome.storage.local`) **and retried** on the next sync tick. |
| Drawer feedback | **One line added to the scan note.** |
| On/off | **A per-PC switch, on by default**, in the popup under Settings → On-site panels. |
| Existing "Save scan" | **Unchanged and separate.** `vg_scans` and the Changes tab stay as they are. |
| App, this step | **Nothing visible yet.** Only the synced shared core, a boundary-test rule and README notes. |

## 3. Not in scope

- Charts, in the drawer, the popup or the app.
- Real-price conversion or display↔real calibration (TODO.md keeps that idea).
- Reading seats or viagogo's real split setting. viagogo's buyer card doesn't show either. Getting them
  would mean reading viagogo's own JSON, which needs its own investigation first.
- Any change to the manual Save scan, to `vg_scans` or to the Changes tab.

---

## 4. Facts this plan relies on (checked 2026-11-30)

- `SK.viagogo.readRows(doc)` ([core/viagogo.js](../../core/viagogo.js), `readRows`) already returns,
  per row: `id` (`x<n>` stand-in when signed out), `index`, `sprite`, `zone`, `section`, `row`, `price`,
  `currency`, `was` (the `<s>` strikethrough), `qtyMin`, `qtyMax`, `features`, `tags`, `left`
  ("Only N left"), `mine`, `anon`, `sold`. It does **not** read the "-41%" badge or keep the raw
  quantity text.
- A captured card (`tests/browser/fixtures/viagogo-event-row.html`) shows the badge as a bare `<span>`
  with the text `-41%` in `ensemble_listingCard__contentRight`, and the quantity as
  `ensemble_listingCardTicketDetails__label` → `1 - 6 tickets together`.
- `startScan()` in [content/sites/viagogo-event.js](../../content/sites/viagogo-event.js) runs
  `expandAll(run)`, then `VG.readRows`, then `M.putAll(store, rows, complete && !run.stop, Date.now(), footer)`.
  `store.scan = { at, complete, listings, shown, total }`. `run` has `pages` and `startedAt`.
- `VG.readEventInfo(document)` reads `{ name, start, venue }` from the page's ld+json. `start` is
  venue-local time with no zone, e.g. `2026-09-26T20:45:00`.
- The drawer's `state` (from `buildState` in [background.js](../../background.js)) carries
  `auth.userId`, `settings`, `listings` (yours: `id`) and `teamPrices` (teammates': `listingId`,
  `userId`).
- `trackedEvent()` in the drawer and `VG.sectorFor(ev, label)` give the tracked event and the sector
  per section. Only `how` values `matched` and `remembered` count as a match.
- The page URL carries viagogo's filters, plus the viewer's coordinates:
  `?lt=…&lg=…&quantity=0&sections=&ticketClasses=&rows=&seats=&seatTypes=&listingQty=`.
  `lt` and `lg` are the viewer's location, so they must never be stored.
- Per-PC settings: `DEFAULTS`, `normalize()` and `DEVICE_KEYS` in [core/settings.js](../../core/settings.js).
  `lastSaleScan` is the model to copy.
- RPCs: `Supa.rpc(fn, args)` in `bg/supabase.js`. bg modules load through `importScripts` in
  `background.js`, using the `const X = (() => { … })()` pattern of `bg/lastsalescan.js`. The sync tick
  is `doTick()`.
- The shared core version (`core/config.js` `version`, now `3.4.1`) goes up whenever shared core
  changes. The app's sync-core copies `core/settings.js`, `core/viagogo.js` and `core/market.js`.

---

## 5. Database (`supabase/schema.sql`)

Add a new section after "viagogo saved scans", with comments written in the file's own style. Below is
a draft: finish it in step 1, together with its tests.

```sql
-- ------------------------------------------------ viagogo market scans
-- Every complete Scan of a viagogo event page in the drawer, stored on its
-- own for the team's later analysis (charts). Shared with the team: it is the
-- market's. Prices are viagogo's DISPLAY prices, as the scanning viewer saw
-- them, in their currency: two viewers (or signed in / out) see different
-- numbers. At most one per event per 15 minutes per kind (signed in / out),
-- by scan time. Written only by save_market_scan; never edited.
--   event_at_local  the event's start as viagogo gives it, venue-local time
--   page_query      the page's query string, without lt/lg (viewer's location)
create table if not exists public.vg_market_scans (
  id             bigint generated always as identity primary key,
  user_id        uuid references auth.users (id) on delete set null,
  vg_event_id    text not null,
  event_key      text references public.events (key) on delete set null,
  name           text not null default '',
  venue          text not null default '',
  start_text     text not null default '',
  event_at_local timestamp,
  scanned_at     timestamptz not null,
  started_at     timestamptz,
  duration_ms    int,
  pages          int,
  signed_in      boolean not null,
  shown          int,
  total          int,
  listings       int not null default 0,   -- for sale (not sold)
  rows_read      int not null default 0,   -- every row stored, sold ones too
  page_query     text not null default '',
  device_name    text not null default '',
  ext_version    text not null default '',
  core_version   text not null default '',
  created_at     timestamptz not null default now()
);
create index if not exists vg_market_scans_event on public.vg_market_scans (vg_event_id, signed_in, scanned_at desc);

-- one row per listing per stored scan
--   price / was_price  shown price and the struck-through one (null when none)
--   tickets            "Only N left" when shown, else the top of the range
--   split              derived from what the card shows, never viagogo's own
--                      setting: single | all_together | fixed | range | unknown
--   owner_id           whose listing, when its ID is yours or a teammate's
create table if not exists public.vg_market_listings (
  scan_id       bigint not null references public.vg_market_scans (id) on delete cascade,
  n             int not null,
  listing_id    text,
  position      int,
  sprite        text not null default '',
  zone          text not null default '',
  section       text not null default '',
  row_label     text not null default '',
  sector_id     text,
  sector_code   text,
  price         numeric,
  was_price     numeric,
  currency      text not null default '',
  discount_text text not null default '',
  discount_pct  numeric,
  qty_min       int,
  qty_max       int,
  left_count    int,
  qty_text      text not null default '',
  tickets       int,
  split         text not null default 'unknown'
                check (split in ('single', 'all_together', 'fixed', 'range', 'unknown')),
  features      text[] not null default '{}',
  tags          text[] not null default '{}',
  sold          boolean not null default false,
  mine          boolean not null default false,
  owner_id      uuid references auth.users (id) on delete set null,
  primary key (scan_id, n)
);
create index if not exists vg_market_listings_listing on public.vg_market_listings (listing_id) where listing_id is not null;
```

The function. It runs as `security definer`, so the tables need no insert grant:

```sql
-- -> { "stored": true, "id": …, "listings": n }
--  | { "stored": false, "reason": "recent", "by": "<user id>", "at": "<scanned_at>" }
create or replace function public.save_market_scan(p_scan jsonb, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev text := p_scan->>'vg_event_id';
        v_in boolean := coalesce((p_scan->>'signed_in')::boolean, false);
        v_at timestamptz := (p_scan->>'scanned_at')::timestamptz;
        v_prev record; v_id bigint; v_n int;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if v_ev !~ '^\d{5,}$' or v_at is null or v_at > now() + interval '10 minutes' then
    raise exception 'bad_scan: event id or scan time missing or wrong';
  end if;
  if coalesce(jsonb_typeof(p_rows), '') <> 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then
    raise exception 'bad_scan: 1 to 5000 listings';
  end if;
  -- two PCs finishing the same event at once: one waits for the other
  perform pg_advisory_xact_lock(hashtext('market:' || v_ev || ':' || v_in::text));
  select user_id, scanned_at into v_prev from public.vg_market_scans
   where vg_event_id = v_ev and signed_in = v_in
     and scanned_at > v_at - interval '15 minutes' and scanned_at < v_at + interval '15 minutes'
   order by scanned_at desc limit 1;
  if found then
    return jsonb_build_object('stored', false, 'reason', 'recent', 'by', v_prev.user_id, 'at', v_prev.scanned_at);
  end if;
  insert into public.vg_market_scans (user_id, vg_event_id, event_key, name, venue, start_text, event_at_local,
      scanned_at, started_at, duration_ms, pages, signed_in, shown, total, listings, rows_read,
      page_query, device_name, ext_version, core_version)
  select auth.uid(), v_ev, nullif(s.event_key, ''), coalesce(s.name, ''), coalesce(s.venue, ''), coalesce(s.start_text, ''),
      s.event_at_local, v_at, s.started_at, s.duration_ms, s.pages, v_in, s.shown, s.total,
      coalesce(s.listings, 0), jsonb_array_length(p_rows), coalesce(s.page_query, ''),
      coalesce(s.device_name, ''), coalesce(s.ext_version, ''), coalesce(s.core_version, '')
  from jsonb_populate_record(null::public.vg_market_scans, p_scan) s
  returning id into v_id;
  insert into public.vg_market_listings
  select v_id, e.ord::int, r.listing_id, r.position, coalesce(r.sprite, ''), coalesce(r.zone, ''),
         coalesce(r.section, ''), coalesce(r.row_label, ''), r.sector_id, r.sector_code,
         r.price, r.was_price, coalesce(r.currency, ''), coalesce(r.discount_text, ''), r.discount_pct,
         r.qty_min, r.qty_max, r.left_count, coalesce(r.qty_text, ''), r.tickets, coalesce(r.split, 'unknown'),
         coalesce(r.features, '{}'), coalesce(r.tags, '{}'), coalesce(r.sold, false), coalesce(r.mine, false), r.owner_id
  from jsonb_array_elements(p_rows) with ordinality e(j, ord),
       jsonb_populate_record(null::public.vg_market_listings, e.j) r;
  get diagnostics v_n = row_count;
  return jsonb_build_object('stored', true, 'id', v_id, 'listings', v_n);
end $$;
```

Other schema changes:

- **RLS:** enable it on both tables, with a `team_read` policy `for select to authenticated using (public.is_member())`.
  Don't add them to the `team_members for all` loop: that loop allows writes.
- **Grants:** after the blanket `grant select, insert, update, delete on all tables` line, add
  `revoke insert, update, delete on public.vg_market_scans, public.vg_market_listings from authenticated;`.
  Then add `public.save_market_scan(jsonb, jsonb)` to the `grant execute … to authenticated` list.
- **cleanup_old():** add
  `delete from public.vg_market_scans where coalesce(event_at_local::date + 90, scanned_at::date + 365) < current_date;`
  The listing rows go with their scan through the cascade.
- **sync_status:** no change. These tables aren't mirrored on any PC or in the app.
- The file must stay safe to run again: use `if not exists` and `create or replace` throughout.

## 6. The payload (drawer → service worker → RPC)

Built by a pure function in `core/market.js`, so the app shares it and node tests can cover it:

```js
M.marketScanOf(store, info, ctx) -> { scan, rows } | null      // null unless store.scan.complete
ctx = {
  query,                 // VG.cleanQuery(location.search): page query without lt/lg
  pages, startedAt,      // from the scan's run
  eventKey,              // tracked event key or null (only when signed in to Seat Tracker)
  sectors,               // { <section key>: { id, code } } for matched/remembered sections only
  owners                 // { <listing id>: <user id> } yours + teammates'
}
scan = { vg_event_id, event_key, name, venue, start_text, event_at_local, scanned_at (ISO of store.scan.at),
         started_at, duration_ms, pages, signed_in, shown, total, listings, page_query }
rows = [{ listing_id, position, sprite, zone, section, row_label, sector_id, sector_code,
          price, was_price, currency, discount_text, discount_pct, qty_min, qty_max, left_count,
          qty_text, tickets, split, features, tags, sold, mine, owner_id }]
```

The service worker adds `device_name` (`m.device.name`), `ext_version` (`SK.update.installed()`) and
`core_version` (`SK.config.version`, or wherever `core/config.js` exposes it) at the moment of the scan,
before it queues or sends. `user_id` is never sent: the RPC sets it from `auth.uid()`.

### How each derived value is worked out

- **`signed_in`**: true when any row has a real listing ID (`!r.anon`). This is the same test as
  `snapshotOf`.
- **`listing_id`**: `r.id` when `!r.anon`, otherwise null. The `x<n>` stand-ins are never stored.
- **`tickets`**: `left ?? qtyMax ?? null`.
- **`split`** (`M.splitOf(r)`):
  - `qtyMax == null` → `unknown`
  - `qtyMax === 1` → `single`
  - `qtyMin` missing or equal to `qtyMax`, and `left` missing or ≤ `qtyMax` → `all_together`
  - `qtyMin === qtyMax` and `left > qtyMax` → `fixed` (a buyer takes exactly N of more)
  - `qtyMin < qtyMax` → `range`

  The README and the schema comment must both say this is derived from the card, never viagogo's own
  setting.
- **`discount_text` / `discount_pct`**: the card text matching `/^[-−–]\s?\d{1,3}\s?%$/`, as shown, and
  its number (`-41%` → `41`). Read in `readRows` as new fields `off` and `offPct`.
- **`qty_text`**: the raw `…tickets together` label. Keep it in `readRows` as a new field `qtyText`.
- **`was_price`**: `r.was` (already read).
- **`owner_id`**:
  - `owners[listing_id]`, built in the drawer from `state.listings` (→ `state.auth.userId`) and
    `state.teamPrices` (`listingId` → `userId`);
  - plus any row with `r.mine` and an ID → `state.auth.userId`;
  - otherwise null, which is always the case on signed-out scans.
- **`sector_id` / `sector_code`**: from `ctx.sectors` by the row's section key. Null on untracked
  events and unmatched sections.
- **`event_at_local`**: `info.start` when it starts with `YYYY-MM-DDTHH:MM` (cut to minutes). A bare
  date gives `T00:00`. Anything else gives null, and null means 365-day retention.
- **`listings`**: rows not sold with `price > 0`. **`rows_read`** is counted by the RPC.

### Filters (`VG.listFilters(loc)`)

This returns the viagogo filters active in the URL: `[{ key, value }]`, empty when there are none.

- Keys with a value that counts as a filter: `quantity` (any value but empty or `0`), `rows`, `seats`,
  `seatTypes`, `listingQty`, `sections`, `ticketClasses`.
- Also any key matching `/price|instant|feature/i` that has a value.
- **Step 0** confirms the real parameter names first.

`VG.cleanQuery(search)` returns the query string with `lt` and `lg` removed.

---

## 7. Steps, in order

Each step ends with its tests passing. Extension tests: `node --test tests/*.test.js`. DB tests:
`node tests/db/schema.test.mjs`. Browser tests: `node tests/browser/viagogo-event.mjs`. App tests:
`npm test` in seat-tracker-app.

### Step 0: Confirm viagogo's filter parameters (manual, owner)

1. On a live viagogo event page, turn on each filter one at a time: quantity, the price range, Instant
   Download, any feature filter, rows. Copy the URL each time.
2. Put the real parameter names into `VG.listFilters`, and add the URLs (with `lt` and `lg` removed) as
   test cases in step 2.

Done when: every viagogo filter shows up in the URL under a known key. If one doesn't touch the URL, write
that down in the plan and tell the owner: a scan under that filter can't be told apart from a clean one.

**Result (2026-11-30, from the owner, on E-162655830):**

| URL | Filters |
|---|---|
| no query at all | none |
| `?quantity=0&sections=&ticketClasses=&rows=` | none (the clean page) |
| `?quantity=2&sections=&ticketClasses=&rows=` | `quantity=2` |
| `?quantity=2&sections=2015978&ticketClasses=1302&rows=` | `quantity=2`, `sections`, `ticketClasses` (a section picked) |
| `?quantity=0&…&estimatedFees=true&instantDelivery=true&listingNotes=165%2C11%2C2249%2C2364` | `estimatedFees`, `instantDelivery`, `listingNotes` (the features) |

So the keys are `quantity`, `sections`, `ticketClasses`, `rows`, `estimatedFees`, `instantDelivery` and
`listingNotes`, plus `seats`, `seatTypes` and `listingQty` from the earlier capture. `estimatedFees=true`
counts as a filter: it changes the prices shown. `false` or `0` on `estimatedFees`/`instantDelivery` is off.
No price-range filter appeared; the `/price|instant|feature/i` catch-all stays as a guard.

### Step 1: Database

Files: `supabase/schema.sql`, `tests/db/schema.test.mjs`.

1. Add the tables, indexes, RLS, revokes, `save_market_scan`, the grant and the `cleanup_old()` lines
   from section 5.
2. Add a `== viagogo market scans` section to the DB test, covering these cases:
   - A member stores a scan → `stored: true`, and every row is there.
   - A teammate reads both tables.
   - A stranger (a non-member) gets `not_member`, and reading returns no rows.
   - Direct `insert`, `update` and `delete` on both tables → `permission denied`, for a member too.
   - The same event and kind (signed in) within 15 min, by **another** member → `recent`, with `by`
     and `at`.
   - A signed-out scan at the same moment → stored (the kinds are counted apart).
   - A scan 16 min later → stored.
   - Sending the same scan twice (a retried queue) → the second answer is `recent`.
   - `bad_scan` for an empty rows array and for a missing event id.
   - `cleanup_old()` removes a scan whose event was 91 days ago and a dateless scan from 366 days ago,
     and keeps a dateless scan from 300 days ago. The scan's listing rows are gone too.
   - Running schema.sql again keeps the data (the existing check stays green).

Done when: the DB test passes.

### Step 2: Reading the card (`core/viagogo.js`, shared)

1. `readRows`: add `off` (the badge text), `offPct` (its number) and `qtyText` (the raw quantity label).
   Don't change any existing field.
2. Add `listFilters(loc)` and `cleanQuery(search)`, and export them on `SK.viagogo`.
3. Tests in `tests/viagogo.test.js`:
   - `listFilters` returns nothing for the clean test URL (`quantity=0` and empty keys).
   - It catches `quantity=2`, each key confirmed in step 0, and `sections` when it's set.
   - `cleanQuery` drops `lt` and `lg` and keeps the rest.

   The DOM reading of `off` and `qtyText` is covered by the browser test (step 7).

### Step 3: The payload (`core/market.js`, shared)

1. Add `splitOf(r)`, `ticketsOf(r)`, `eventAtLocal(start)` and `marketScanOf(store, info, ctx)`, as
   section 6 describes. Export them on `SK.market`.
2. Tests in `tests/market.test.js`:
   - The split labels for `1-6` (range), `4/4` with no left (all_together), `4/4` with "Only 6 left"
     (fixed), `1/1` (single) and no quantity (unknown).
   - `tickets` uses `left` first.
   - A signed-out store gives null `listing_id` and `owner_id` and `signed_in: false`.
   - Owners come from `ctx.owners` and from `mine`.
   - Sectors come only from `ctx.sectors`.
   - Sold rows are kept with `sold: true` and aren't counted in `listings`.
   - `event_at_local` for a full start, a bare date, and an empty start.
   - An incomplete `store.scan` → null.

### Step 4: The switch and the versions (`core/settings.js`, `core/config.js`, shared)

1. `DEFAULTS.vgMarketStore = true`, with a comment: "this PC stores complete viagogo event scans for the
   team's analysis".
2. In `normalize()`: `vgMarketStore: s.vgMarketStore !== false`. Add `'vgMarketStore'` to `DEVICE_KEYS`.
3. Add a test next to the existing settings tests (grep for `normalize(`): on by default, off stays off,
   and the scope is `device`.
4. `core/config.js` `version`: `3.4.1` → `3.5.0`.

### Step 5: The service worker

Files: new `bg/marketscans.js`, `background.js`, `bg/remote.js`, `bg/store.js`.

1. `bg/store.js` `LOCAL_DEFAULTS`: add `marketQueue: []`, the scans waiting to be sent, oldest first.
2. `bg/remote.js`: add `saveMarketScan(scan, rows)`, which runs
   `Supa.rpc('save_market_scan', { p_scan: scan, p_rows: rows })`, and export it.
3. `bg/marketscans.js`, following the pattern of `bg/lastsalescan.js`: `const MarketScans = (() => { … })()`
   with:
   - **`store(payload, m)`**:
     - Stamp `device_name`, `ext_version` and `core_version`.
     - Not signed in to Seat Tracker → queue it and answer `{ status: 'queued', why: 'signed out' }`.
     - Otherwise call `Remote.saveMarketScan`:
       - `stored` → `{ status: 'stored', listings }`.
       - `recent` → `{ status: 'recent', by: <display name from m.profiles, else 'a teammate'>, at }`.
       - A network or auth failure → queue and answer `{ status: 'queued', why: e.message }`.
       - A refusal from the database (`bad_scan`, `not_member`) → don't queue; answer
         `{ status: 'refused', why }`.
   - **Queueing** uses the existing local-storage write helpers, keeps the newest 20 (dropping the
     oldest) and never queues the same `vg_event_id + signed_in + scanned_at` twice.
   - **`flush(m)`**: signed in and the queue not empty → send oldest first. `stored`, `recent` and
     `refused` all leave the queue. A network failure stops the flush until the next tick.
4. `background.js`:
   - Add `'bg/marketscans.js'` to `importScripts`.
   - Add a message handler: `storeMarketScan: msg => model().then(m => MarketScans.store(msg.scan, m))`.
   - In `doTick()`, after `Remote.pull()` succeeds: `try { await MarketScans.flush(m); } catch (e) { /* next tick */ }`.
5. Tests:
   - New `tests/marketscans.test.js`: load the service worker in a `vm` the way `worker()` in
     `tests/listings.test.js` does, then replace `Remote.saveMarketScan` and the local storage with
     stubs.
   - Cover each answer to `store` (stored, recent, queued while signed out, queued on a network error,
     refused), the cap of 20, the duplicate guard, and a flush that empties the queue.
   - `tests/worker.test.js` already checks every `bg/*.js` for names that clash in the shared scope.
     The new file must pass it without changes.

### Step 6: The drawer (`content/sites/viagogo-event.js`)

1. In `startScan()`, after `M.putAll(…)` and `save()`:
   - If the scan is complete (`complete && !run.stop`) and `state.settings.vgMarketStore !== false`,
     call `storeMarket(run)`.
   - Keep the existing note text, and append the answer as **one more sentence**:
     - stored: `Stored for the team's analysis.`
     - recent: `Not stored: <name> stored this event <n> min ago.`
     - queued: `Stored on this PC; it goes up at the next sync.`
     - refused: `Not stored: <why>.` (red)
     - filters on: `Not stored: viagogo filters are on (quantity=2).`
     - switch off: nothing added.
2. `storeMarket(run)` builds the context:
   - `query: VG.cleanQuery(location.search)`, `pages: run.pages`, `startedAt: run.startedAt`.
   - `eventKey: trackedKey()`.
   - `sectors`: from `trackedEvent()` and `VG.sectorFor` over `store.sections`, matched or remembered
     only, `{ id, code }`.
   - `owners`: from `state.listings` and `state.teamPrices`, as section 6 describes.

   Then it calls `M.marketScanOf`, and `ui.send('storeMarketScan', { scan: payload })`. Filters are
   checked first, with `VG.listFilters(location)`.
3. It must never block or fail the scan itself: any error ends up in the note line only.
4. Header comment, lines 10–11: replace "Nothing leaves this tab" with a sentence saying a complete scan
   is also stored in Supabase for the team's analysis (switch: popup → Settings → On-site panels).

### Step 7: The popup and the browser test

1. Popup ([popup/popup.js](../../popup/popup.js), `renderSettings`, the "On-site panels" group): add
   `ui.checkbox('Store complete viagogo event scans for the team\'s analysis', s.vgMarketStore, v => save({ vgMarketStore: v }))`
   with a one-line `note`: "At most one per event every 15 minutes for the whole team. Prices as
   viagogo shows them to you."
2. [tests/browser/viagogo-event.mjs](../../tests/browser/viagogo-event.mjs):
   - Stub: answer `storeMarketScan` by pushing to `window.__market` and returning
     `{ status: 'stored', listings: n }`. Give `auth` a `userId: 'me'`, and give one teammate price the
     `listingId` of a real page row (e.g. `900040`).
   - Page: keep `<s>$30</s>` and `-41%` on two rows (e.g. `900001`, `900002`) instead of stripping them
     from every row.
   - Check:
     - after a complete Scan, exactly one send, with every row of the page;
     - `was_price` 30 and `discount_pct` 41 on those two rows;
     - `owner_id` `me` on `13981313702` and `u2` on `900040`;
     - `split` and `tickets` on the fixture's `1 - 6 tickets together` row;
     - no `lt` or `lg` in `page_query`;
     - the note says "Stored for the team's analysis".
   - Also check that Stop gives no send, that a URL with `quantity=2` gives no send plus the "filters
     are on" note, and that `vgMarketStore: false` gives no send and no extra sentence.

### Step 8: The app (seat-tracker-app; follow its CLAUDE.md and graphify rules)

1. Sync the shared copies. From PowerShell:
   `$env:SK_EXTENSION='../seat-tracker-extension'; npm run sync-core`. Then rewrite every hash in
   `src/shared/sk/manifest.json` from the copies' content with `\r\n` → `\n`, the LF-hash fix the
   repo-linkage notes describe. Only the hashes of `core-settings.js`, `core-viagogo.js`,
   `core-market.js` and `core-config.js` should change in the diff. Check them with a node one-liner
   that hashes the LF content of the copy, the extension file and the manifest entry.
2. `tests/boundary.test.js`:
   - Add `'vg_market_scans'` and `'vg_market_listings'` to `NEVER`.
   - Add a test that no file under `src/` calls `rpc('save_market_scan'`.
   - Extend the header comment.
3. README, "What the app writes, and what it never writes": add the market scans to what it **never**
   writes.
4. README, "viagogo scans": add a short paragraph saying a PC also stores every complete drawer scan for
   the team's later analysis, separate from Save scan, and that it isn't shown in the app yet.
5. No change to `shapes.js`, `sync.js`, `model.js` or the routes.

Done when: `npm test` passes, with the sync-core check green after the LF-hash fix.

### Step 9: Extension docs

- **README, "The team" table:** add "viagogo event scans stored for analysis" under *Shared by
  everyone*, and "storing viagogo event scans (on/off)" under *This PC only*.
- **README, "The viagogo event drawer":**
  - Reword "Tell the team … the only thing the drawer ever sends anywhere".
  - Reword the "Kept in the tab" paragraph.
  - Add a **Stored for analysis** subsection covering:
    - complete scans only, filters off, every event, signed out flagged;
    - one per event per 15 min per kind, team-wide;
    - what's stored, including that split is derived and that seats aren't stored;
    - display prices as you saw them;
    - retention;
    - the queue;
    - the switch;
    - that it's separate from Save scan.
- **README, the popup or Settings section**, if it lists the On-site panels switches: add the new one.
- **schema.sql comments:** as in section 5.

### Step 10: Release

1. `manifest.json` `version`: `7.12.0` → `7.13.0`.
2. Run every suite in both repos: extension unit, DB and browser tests; app `npm test`.
3. **Run `supabase/schema.sql` in the Supabase SQL editor before any PC updates.** Until then the RPC is
   missing, so every scan is queued (up to 20 per PC) and goes up once the schema is there.
4. Manual check on a real event:
   - Scan to the end, and see the note line.
   - In the SQL editor:
     `select s.id, s.vg_event_id, s.signed_in, s.listings, count(l.*) from vg_market_scans s join vg_market_listings l on l.scan_id = s.id group by s.id order by s.id desc limit 5;`
   - Scan again at once → the note says "Not stored: … stored this event 0 min ago".
5. Commit each repo separately, and only when the owner asks.

---

## 8. Risks and notes

- **Storage growth.** At roughly 250 bytes per listing row: about 20 stored scans a day × 300 listings
  is about 6,000 rows, or ~1.5 MB a day. Retention (event + 90 days) bounds it.
  Watch it with `select pg_size_pretty(pg_total_relation_size('vg_market_listings'));`.
  The free Supabase tier is 500 MB.
- **Display prices aren't comparable between viewers.** Charts must group by `user_id` and `signed_in`,
  or calibrate first (TODO.md).
- **viagogo's markup changes.** The badge and quantity are read by text and class, the same way
  `readRows` already reads them. If viagogo renames those classes, rows still store with empty
  `qty_text` and `split = 'unknown'`; nothing breaks.
- **Queued scans** are credited to whoever is signed in to Seat Tracker when they're sent.
- **Privacy:** the viewer's coordinates (`lt`, `lg`) are stripped. No buyer data exists on these pages.
  Teammates can see which listings were whose (the `owner_id` stamp), which matches what `team_prices`
  already shares.
