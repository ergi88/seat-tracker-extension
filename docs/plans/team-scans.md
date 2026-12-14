# Plan: team scans — hourly, checked before saving, rolled up into daily records

Status: **implemented 2026-12-01, not committed, not released.** Sections 3–10 are built in both
repos. Left for the owner: section 12 (run `supabase/schema.sql` in Supabase before any PC updates,
update the PCs, deploy the app, the check on a real event, the commits). Written 2026-12-01. Every
decision in it was made by the owner of the product on 2026-12-01. Don't reopen them when building;
ask only if something is very unsettling.

It replaces parts of the earlier market-scans plan (removed 2026-12-03): the team-wide listing tables
(`vg_market_scans`, `vg_market_listings`), the newest-2 rule (already gone), and Save scan by itself
after every complete scan.

**Superseded in part (7.17.0, 2026-12-11):** [listing-scans.md](listing-scans.md) replaces this plan's
scan by itself on an open event page, at most once an hour for the team (the gate's "stored in the
last 60 minutes" rule and the hold after a scan that added nothing), and the worth-saving skip
(section 4.3; the function is kept but nothing stores by it). Event pages are now scanned on the
team's schedule in a background tab, every complete scan is stored, and × deletes any stored scan,
not only the newest. The summaries, the daily records and the per-event lease stay as described here.

## 0. Where things stand before this plan

Everything below is in the working tree of both repos, **uncommitted**. `schema.sql` has not been run in
Supabase since 7.12.

- **Extension 7.13.0, core 3.5.0 (unreleased):**
  - Every complete scan is sent to the team tables `vg_market_scans` / `vg_market_listings` through
    `save_market_scan`. The sending is `bg/marketscans.js`, behind the per-PC switch `vgMarketStore`.
  - The drawer scans by itself once no viagogo filter is on (`vgAutoScan`), and Save scan runs by itself
    after every complete, unfiltered scan.
  - `vg_scans` (Save scan) is each person's own. Every save is kept, with no limit and no clean-up.
  - Changes lets you tick 2+ saved scans: two are compared listing by listing, 3+ show as a timeline
    (`SK.market.compareScans`).
  - Saved scans are listed without their rows, and the rows come by id when a scan is picked
    (`Remote.vgScanRows`). The PC keeps the rows of its newest 2 only (`forLocal`).
- **App:** it shows the same timeline (`src/routes/VgScans.svelte`, `src/lib/vgview.js`
  `timelineOf`). It fetches rows by id (`store.fetchVgScans`) and has a Reset that deletes an event's
  saved scans.

This plan builds on that tree. If the tree was committed in the meantime, the same steps still apply.

## 1. What the owner asked for (2026-12-01)

1. **An automatic scan at most once an hour per event, whoever and whatever PC.**
   - It starts only when someone opens the event and no scan was stored in the last 60 minutes.
   - Scans can be hours apart.
2. **Manual save.** Saving a scan by hand asks whether it **replaces the latest stored scan** (whatever
   its time) or is **added as a new one**.
3. **Daily records.**
   - Once a day's scans are more than 7 days (168 h) old, they are summarized into one record for that
     day, and the day's scans are deleted.
   - The records must keep the patterns: listings, prices and quantities per day.
   - They feed a later chart of the last 30 days: number of sales, tickets sold, price per sold ticket.
4. **Checked before saving.** Before an automatic save, the new scan is compared with the latest stored
   one.
   - Almost identical: the automatic save doesn't happen.
   - A manual save shows a small warning and asks for a double confirmation.

In the owner's words: "I don't care about specific listings… all I need is data in JSON so we can
generate analysis." Pattern recognition, sales progress, prices, and whether an event sells more near
its date.

### The owner's answers

| Question | Answer |
|---|---|
| Store | **One team store.** `vg_scans` becomes the team's. Today's personal saved scans join it. `vg_market_scans`, `vg_market_listings`, `save_market_scan`, `cleanup_market_scans`, `bg/marketscans.js` and the switch `vgMarketStore` are dropped. |
| Roll-up | **Rolling, day by day.** A UTC day becomes its daily record once the whole day is more than 168 h old. The newest 7 days always stay as full scans, for Changes. |
| Skip rule | **Balanced** (section 4.3). A scan is always saved if the latest one of its kind is more than 24 h old, so every day has at least one point. |
| Deleting | **Newest only.** Only an event's newest stored scan can be deleted, which works like an undo. Reset goes, in the drawer and in the app. |

Choices made while planning, inside those answers:
- A Scan pressed by hand while no scan was stored in the last hour counts as that hourly scan.
- Storing needs Seat Tracker sign-in. Scans are no longer kept only on one PC.
- Only complete, unfiltered scans can be stored, by hand too.
- Days are UTC days.
- Each stored scan carries a small summary, including what changed since the stored scan before it.
  Daily records are built from these summaries, not from listings.

## 2. How it behaves (for the README and help)

**Opening an event** (no viagogo filters on, the auto switch on, signed in to Seat Tracker):

1. The drawer asks the service worker whether it may scan (`vgScanGate`). The answer is no when any of
   these holds:
   - a scan of this event was stored in the last 60 min;
   - a PC holds the event: one is scanning it now, or one found nothing new in the last hour.
     Holds use the team lease `vgscan:<vgEventId>`.
2. If yes, this PC takes the lease for 25 min (the scan cap is 20) and scans.
3. A complete scan is checked against the latest stored scan **of its kind** (section 4.1):
   - **Worth saving:** it is stored (`save_vg_scan`, auto) and the lease is released. The stored scan
     itself now blocks the hour.
   - **Almost the same:** nothing is stored. The lease is held until scan time + 60 min, so nobody
     rescans this hour.
4. A Stop, a partial scan or an error releases the lease.

It runs once per page load and event, as today. A tab left open doesn't rescan.

**Scan pressed by hand:**
- If the gate is open when it finishes, it is treated exactly like an automatic scan (step 3).
- Otherwise it stays on screen and is stored only if Save scan is pressed.

**Save scan by hand** (complete, unfiltered, not stored yet, signed in to Seat Tracker):
1. If it is almost the same as the latest stored scan of its kind:
   - a warning: "Almost nothing changed since the scan stored 40 min ago: 1 listing changed. Store it
     anyway?" with [Store anyway] [Cancel];
   - then "Sure? It adds almost nothing." with [Yes, store it] [Cancel]. That is the double
     confirmation.
2. If the event has a stored scan: "Replace the latest stored scan (Tue 14:05, Ana's PC) or add this one
   as a new scan?" with [Replace latest] [Add as new] [Cancel]. With none stored, it is just added.

**Changes:**
- The tab lists the team's stored scans of the event, the newest 7 days of them, with who stored each.
- Ticking 2+ works as today.
- × appears on the newest scan only. Reset is gone.

**Daily records:**
- A PC that holds the lease `vgdays` (3 h) turns every day that is due into its record. It runs on
  the clean-up timer, not every tick.
- The app shows them as a table per event. Charts come later.

## 3. Database — `supabase/schema.sql`

Keep the file idempotent (`if not exists`, `create or replace`, `drop … if exists`). These are drafts,
to check against the file's conventions.

### 3.1 `vg_scans` becomes the team's

Rewrite the comment above the table:
- the team's stored scans of a viagogo event, at most one an hour by itself, plus saves by hand;
- written only through `save_vg_scan`, deleted only through `delete_vg_scan` (newest) and
  `compact_vg_day`;
- `user_id` is now who stored it.

```sql
alter table public.vg_scans add column if not exists currency text not null default '';
alter table public.vg_scans add column if not exists summary jsonb;

-- one scan per event and time for the team (it was one per person)
drop index if exists public.vg_scans_one;
delete from public.vg_scans a using public.vg_scans b
 where a.vg_event_id = b.vg_event_id and a.scanned_at = b.scanned_at and a.id > b.id;
create unique index if not exists vg_scans_at on public.vg_scans (vg_event_id, scanned_at);

-- the currency of scans stored before the column (their rows carry it)
update public.vg_scans s set currency = coalesce((
    select r->>'currency' from jsonb_array_elements(s.rows) r
     where coalesce(r->>'currency', '') <> '' limit 1), '')
 where s.currency = '' and jsonb_typeof(s.rows) = 'array' and jsonb_array_length(s.rows) > 0;
```

Scans stored before this plan have `summary` null. Compaction works out their summaries from their
rows (section 5.3).

### 3.2 `vg_scan_days` (new)

```sql
-- One viagogo event's day (a UTC day), made from that day's stored scans
-- once the whole day is more than 168 hours old (compact_vg_day); the day's
-- scans go in the same step. Kept until further notice. summary: section 4.4
-- of docs/plans/team-scans.md (SK.market.dayOf). The team's, like vg_scans.
create table if not exists public.vg_scan_days (
  vg_event_id text not null,
  day         date not null,
  event_key   text references public.events (key) on delete set null,
  name        text not null default '',
  start_text  text not null default '',
  scans       int not null default 0,
  summary     jsonb not null,
  made_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (vg_event_id, day)
);
```

### 3.3 `save_vg_scan(p_scan jsonb, p_replace bigint default null, p_auto boolean default false)`

It runs as security definer. `p_scan` is `SK.market.scanToRow(...)`, with `rows`, `summary` and
`currency` included.

It **refuses (raises)** in these cases:
- `not_member`;
- `bad_scan` when:
  - the event id isn't 5+ digits;
  - the scan time can't be read, is more than 10 min in the future, or is more than **1 day** in the
    past (so nothing lands in a day already rolled up);
  - `complete` isn't true;
  - the rows aren't 1–5000;
  - `summary` isn't an object.

It **answers without storing** in these cases:
- `recent`: an automatic save, and the event's newest scan is less than 50 min older than this one
  (two PCs raced).
- `stale`: `p_replace` is given but isn't the event's newest scan any more.
- `older`: the scan is not newer than the event's newest stored scan. Someone stored a newer one
  meanwhile; storing an older one would break the chain of changes.
- `duplicate`: the same event and time is already there.

Otherwise it deletes `p_replace` (when given) and inserts, all in one transaction, under an advisory
lock on `'vgscan:' || event`.

```sql
create or replace function public.save_vg_scan(p_scan jsonb, p_replace bigint default null, p_auto boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ev text; v_at timestamptz; v_newest record; v_id bigint; v_rows jsonb := p_scan->'rows';
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  v_ev := p_scan->>'vg_event_id';
  begin v_at := (p_scan->>'scanned_at')::timestamptz;
  exception when others then raise exception 'bad_scan: scan time unreadable'; end;
  if coalesce(v_ev, '') !~ '^\d{5,}$' or v_at is null
     or v_at > now() + interval '10 minutes' or v_at < now() - interval '1 day' then
    raise exception 'bad_scan: event id or scan time missing or wrong';
  end if;
  if not coalesce((p_scan->>'complete')::boolean, false) then raise exception 'bad_scan: only a complete scan is stored'; end if;
  if jsonb_typeof(v_rows) is distinct from 'array' or jsonb_array_length(v_rows) not between 1 and 5000 then
    raise exception 'bad_scan: 1 to 5000 listings';
  end if;
  if jsonb_typeof(p_scan->'summary') is distinct from 'object' then raise exception 'bad_scan: no summary'; end if;
  perform pg_advisory_xact_lock(hashtext('vgscan:' || v_ev));
  select id, scanned_at, saved_by into v_newest from public.vg_scans
   where vg_event_id = v_ev order by scanned_at desc limit 1;
  if found and p_auto and v_newest.scanned_at > v_at - interval '50 minutes' then
    return jsonb_build_object('stored', false, 'reason', 'recent', 'at', v_newest.scanned_at, 'by', v_newest.saved_by);
  end if;
  if p_replace is not null and (not found or v_newest.id <> p_replace) then
    return jsonb_build_object('stored', false, 'reason', 'stale', 'at', v_newest.scanned_at, 'by', v_newest.saved_by);
  end if;
  if found and v_at <= v_newest.scanned_at then
    return jsonb_build_object('stored', false, 'reason', case when v_at = v_newest.scanned_at then 'duplicate' else 'older' end,
                              'at', v_newest.scanned_at, 'by', v_newest.saved_by);
  end if;
  if p_replace is not null then delete from public.vg_scans where id = p_replace; end if;
  insert into public.vg_scans (user_id, vg_event_id, event_key, name, start_text, scanned_at, signed_in, complete,
      shown, total, listings, currency, rows, summary, saved_by)
  select auth.uid(), v_ev, (select e.key from public.events e where e.key = nullif(s.event_key, '')),
         coalesce(s.name, ''), coalesce(s.start_text, ''), v_at, coalesce(s.signed_in, false), true,
         s.shown, s.total, coalesce(s.listings, 0), coalesce(s.currency, ''), v_rows, p_scan->'summary',
         coalesce(s.saved_by, '')
  from jsonb_populate_record(null::public.vg_scans, p_scan) s
  returning id into v_id;
  return jsonb_build_object('stored', true, 'id', v_id, 'replaced', p_replace);
end $$;
```

### 3.4 `delete_vg_scan(p_id bigint)` — newest only

```sql
create or replace function public.delete_vg_scan(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev text; v_newest bigint;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  select vg_event_id into v_ev from public.vg_scans where id = p_id;
  if not found then return jsonb_build_object('deleted', false, 'reason', 'gone'); end if;
  perform pg_advisory_xact_lock(hashtext('vgscan:' || v_ev));
  select id into v_newest from public.vg_scans where vg_event_id = v_ev order by scanned_at desc limit 1;
  if v_newest is distinct from p_id then return jsonb_build_object('deleted', false, 'reason', 'not_newest'); end if;
  delete from public.vg_scans where id = p_id;
  return jsonb_build_object('deleted', true);
end $$;
```

### 3.5 `compact_vg_day(p_event text, p_day date, p_ids bigint[], p_summary jsonb)`

It runs as security definer.

**Refused (raised):** `not_member`, and `bad_day` when the summary is missing.

**Answers without doing anything:**
- `not_due`: the day ends less than 168 h ago.
- `empty`: the day has no scans.
- `changed`: `p_ids` isn't exactly the set of the event's scans in that UTC day. A scan came or went
  since the PC read them.
- `exists`: the day already has a record. That can't happen while saves are limited to 1 day back.
  Then the scans stay, and the PC logs it.

Otherwise, in one transaction: it inserts the day, with name, start and event key from the day's newest
scan, then deletes those scans.

```sql
create or replace function public.compact_vg_day(p_event text, p_day date, p_ids bigint[], p_summary jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_from timestamptz := (p_day::timestamp at time zone 'UTC'); v_have bigint[]; v_meta record;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if jsonb_typeof(p_summary) is distinct from 'object' then raise exception 'bad_day: no summary'; end if;
  if v_from + interval '1 day' > now() - interval '168 hours' then
    return jsonb_build_object('done', false, 'reason', 'not_due');
  end if;
  perform pg_advisory_xact_lock(hashtext('vgscan:' || p_event));
  select array_agg(id order by id) into v_have from public.vg_scans
   where vg_event_id = p_event and scanned_at >= v_from and scanned_at < v_from + interval '1 day';
  if v_have is null then return jsonb_build_object('done', false, 'reason', 'empty'); end if;
  if v_have is distinct from (select array_agg(x order by x) from unnest(p_ids) x) then
    return jsonb_build_object('done', false, 'reason', 'changed');
  end if;
  select name, start_text, event_key into v_meta from public.vg_scans
   where id = any(v_have) order by scanned_at desc limit 1;
  insert into public.vg_scan_days (vg_event_id, day, event_key, name, start_text, scans, summary)
  values (p_event, p_day, v_meta.event_key, v_meta.name, v_meta.start_text, array_length(v_have, 1), p_summary)
  on conflict (vg_event_id, day) do nothing;
  if not found then return jsonb_build_object('done', false, 'reason', 'exists'); end if;
  delete from public.vg_scans where id = any(v_have);
  return jsonb_build_object('done', true, 'scans', array_length(v_have, 1));
end $$;
```

### 3.6 Row-level security and grants

- **Owner-only loop:** take `'vg_scans'` out of the `own_rows` loop, then
  `drop policy if exists own_rows on public.vg_scans;`.
- **Team-read loop:** replace `vg_market_scans`, `vg_market_listings` with `vg_scans`, `vg_scan_days`.
  Its comment becomes: the whole team reads them, and nobody writes them directly.
- **Grants:** replace the market revoke with
  `revoke insert, update, delete on public.vg_scans, public.vg_scan_days from authenticated;`.
- **Execute list:** drop `save_market_scan(jsonb, jsonb)` and `cleanup_market_scans()`, and add
  `save_vg_scan(jsonb, bigint, boolean)`, `delete_vg_scan(bigint)`,
  `compact_vg_day(text, date, bigint[], jsonb)`.

### 3.7 `sync_status`, `cleanup_old`, drops

- **`sync_status`:**
  - `'vgScans'` counts the whole team: `(select concat(max(created_at), '|', count(*)) from public.vg_scans)`.
    A replace changes `max(created_at)`, and a delete changes the count.
  - Add `'vgDays', (select concat(max(created_at), '|', count(*)) from public.vg_scan_days)`.
- **`cleanup_old`:**
  - Remove `select public.cleanup_market_scans();` and its comment.
  - The `vg_scans` comment becomes: rolled up into `vg_scan_days` by the PCs (`compact_vg_day`); days
    kept until further notice.
- **Drop** the whole "viagogo market scans" section and put this in its place:

  ```sql
  -- 2026-12-01: one team store (vg_scans) replaced the listing tables; never used in production
  drop function if exists public.save_market_scan(jsonb, jsonb);
  drop function if exists public.cleanup_market_scans();
  drop table if exists public.vg_market_listings;
  drop table if exists public.vg_market_scans;
  ```

## 4. Shared core — `core/market.js` (copied to the app by `npm run sync-core`)

### 4.1 Kind and currency

- `snapshotOf` adds `currency`: the most common `currency` among the rows (`''` if none).
- `kindOf(scan)` returns `(scan.signedIn ? 'in' : 'out') + '|' + (scan.currency || '')`. Display
  prices differ between viewers (signed in or out, currency), so only same-kind scans are compared,
  checked or chained.
- `scanToRow` adds `currency` and `summary`; `scanFromRow` reads `currency`, and `summary` when present.

### 4.2 `scanSummary(scan, prev)` — the small JSON stored with each scan

`prev` is the latest stored scan of the same kind, with rows, or null. Only listings for sale count
(`forSale`). Price is per ticket, as viagogo shows it. Tickets per listing come from `qtyOf` (`qtyMax`).

```js
{
  v: 1, kind: 'in|EUR', at,
  listings, tickets,
  price: { min, p25, med, p75, max },   // over listings for sale, each listing once
  sections: { [k]: { label, listings, tickets, min, med, max } },
  delta: null | {                        // null: no same-kind stored scan to compare with
    from: prev.at, fromId: prev.dbId,
    gone:  { listings, tickets, value }, // vanished (sold or taken down); value = Σ old price × tickets
    less:  { listings, tickets, value }, // still listed, fewer tickets (value at the old price)
    added: { listings, tickets },
    more:  { listings, tickets },        // more tickets on a listing
    up, down,                            // listings whose price moved
    sections: { [k]: { gone: [l, t, v], less: [l, t, v], added: [l, t] } }  // only sections with any
  }
}
```

It is built on `diffScans(prev, scan)`:
- `gone` comes from `kind: 'gone'` changes, `added` from `'new'`;
- `less` and `more` come from paired listings whose `qtyMax` fell or rose;
- `up` and `down` come from `delta`.

**Estimated sold = `gone` + `less`.** viagogo doesn't say why a listing vanished, so this includes
listings taken down. Name it "estimated" everywhere a person sees it.

### 4.3 `worthSaving(prev, scan, now)` — the "Balanced" rule

```js
const WORTH = { listings: 2, tickets: 0.02, cheapest: 0.03, maxAge: 24 * 3600e3 };
// -> { worth, why, changed, ticketsMove }
```

- No `prev`, or `prev` of another kind: worth it ("the first of its kind").
- `scan.at - prev.at >= maxAge`: worth it ("a day since the last stored").
- Otherwise `d = diffScans(prev, scan)`, and it is worth saving when **any** of these holds:
  - a section came or went (`d.sections[].status` is `'new'` or `'gone'`);
  - some section in both scans moved its cheapest price by ≥ 3%:
    `|b.cheapest - a.cheapest| / a.cheapest >= 0.03`;
  - more than 2 listings changed in any way: `d.changes.length > 2` (new, gone, price or quantity);
  - tickets for sale moved by ≥ 2%: `|to.tickets - from.tickets| / max(1, from.tickets) >= 0.02`.
- Otherwise not worth it. `why` reads like "1 listing changed since the scan stored 40 min ago".

Nothing is lost by skipping: the next stored scan's `delta` is taken against the latest **stored** scan,
so it covers everything since then. Slow drift adds up against that stored scan and is caught.

### 4.4 `dayOf(scans)` and `dayKey(at)` — the daily record

`dayKey(at)` is the UTC date, `'2026-11-24'`. `dayOf` takes one event's scans of one day, oldest first,
each with `summary`. It returns:

```js
{
  v: 1, day: '2026-11-24', main: 'in|EUR',  // main: the kind with the most scans that day
  kinds: { [kind]: {
    scans,
    first: { at, listings, tickets, price }, last: { at, listings, tickets, price },
    low, high,                               // cheapest / dearest per-ticket price seen that day
    sold:  { listings, tickets, value, partial }, // Σ (gone + less) of the day's deltas; partial = Σ less.listings
    added: { listings, tickets }, up, down,
    gaps,                                    // scans with delta null (changes before them unknown)
    sections: { [k]: { label, last: [listings, tickets, min, med], low,
                       sold: [listings, tickets, value], added: [listings, tickets] } },
    points: [[at, listings, tickets, min, med]]   // one per scan, for lines inside a day
  } }
}
```

Average price per sold ticket = `sold.value / sold.tickets`. A first scan's delta can reach back into
the day before; its changes count on the day they were seen.

`dayFromRow(r)` turns a `vg_scan_days` row into `{ eventId, day, eventKey, name, start, scans,
summary, at }` for the app.

### 4.5 Removed from core (dead once the listing tables go)

- **`core/market.js`:** `splitOf`, `ticketsOf`, `eventAtLocal`, `marketScanOf`, and their exports.
- **`core/viagogo.js`:**
  - `cleanQuery`;
  - `readRows`' `off`, `offPct`, `qtyText`, and `discountOf`. Only `marketScanOf` reads them; check
    with grep before removing.
  - Keep `listFilters`.
- **`core/settings.js`:** `vgMarketStore` in `DEFAULTS`, `normalize` and `DEVICE_KEYS`.
- **`core/config.js`:** the version stays 3.5.0, since none of it was released.

## 5. Extension — service worker

### 5.1 `bg/remote.js`

- `VG_SCAN_LIST` adds `currency`, but not `summary` or `rows`: the list stays small.
- `saveVgScan(row, replaceId, auto)` calls
  `Supa.rpc('save_vg_scan', { p_scan: row, p_replace: replaceId || null, p_auto: !!auto })` and returns
  `{ answer, list: await listVgScans(row.vg_event_id) }`.
- `deleteVgScan(dbId)` calls `Supa.rpc('delete_vg_scan', { p_id: Number(dbId) })` and returns
  `{ answer, list }`.
- New:
  - `readLease(name)`: GET `leases?select=name,device_id,expires_at&name=eq.<name>` →
    `{ deviceId, expiresAt } | null`.
  - `dueVgScans(cutoffIso, limit)`: GET
    `vg_scans?select=<VG_SCAN_LIST>,summary&scanned_at=lt.<cutoff>&order=vg_event_id.asc,scanned_at.asc&limit=<limit>`.
  - `compactVgDay(event, day, ids, summary)`: the rpc `compact_vg_day`.
- Remove `deleteVgScans` (Reset) and `saveMarketScan`, and take them out of the export list.

### 5.2 `bg/scandays.js` (new; replaces `bg/marketscans.js`)

It follows the `const ScanDays = (() => { … })()` pattern, with a header comment like the other `bg/`
files.

- **`gate(m, vgEventId)`** returns `{ go, why, at, by, until, list }`:
  1. Not signed in to Seat Tracker: `{ go: false, why: 'signed-out' }`.
  2. Get `list = Remote.listVgScans(id)`. If the newest stored scan is less than 60 min old:
     `why: 'recent'`, with `at` and `by` (its `saved_by`).
  3. `Remote.readLease('vgscan:' + id)` shows a live lease, this PC's included: `why: 'held'`, with
     `until` and the device name.
  4. `Remote.claimLease('vgscan:' + id, 25 * 60, m.device.id)` fails: `why: 'held'`.
  5. Otherwise `{ go: true, list }`.
- **`hold(m, vgEventId, until)`:** with `until` null, `releaseLease`. Otherwise `claimLease` for
  `until - now` (this PC already holds the lease, so it extends).
- **`compact(m, now)`:**
  1. Take `cutoff` = the start of the UTC day of `now - 168 h`, and get
     `Remote.dueVgScans(cutoff, 1000)`.
  2. Group by event and `dayKey`. If the page came back full, drop the last group: it may be cut.
  3. For at most 30 groups per run:
     - Scans with no `summary` (stored before this plan) have their rows fetched
       (`Remote.vgScanRows`). Their summaries are worked out in time order per kind, each against the
       one before it in the group; the first gets `delta: null`.
     - `summary = SK.market.dayOf(scans)` → `Remote.compactVgDay(event, day, ids, summary)`.
     - `changed`, `exists` or an error: skip the group and try again next run. Log `exists`.

### 5.3 `background.js`, `bg/store.js`

- **importScripts:** `'bg/marketscans.js'` becomes `'bg/scandays.js'`.
- **Remove:**
  - `MarketScans.flush(m)` in `doTick`;
  - the `storeMarketScan` and `resetVgScans` handlers;
  - `marketQueue` in `bg/store.js` and its comment.
- **Handlers:**
  - `vgScanGate: msg => me().then(m => ScanDays.gate(m, msg.vgEventId))`
  - `vgScanHold: msg => me().then(m => ScanDays.hold(m, msg.vgEventId, msg.until || null))`
  - `saveVgScan`: `{ scan, replaceId, auto }`. It builds the row with
    `scanToRow(scan, { eventKey, by: device name })`, keeping `scan.summary` and `scan.currency`, then
    calls `Remote.saveVgScan`. It needs Seat Tracker sign-in (`meId`), else `{ answer: { stored: false,
    reason: 'signed-out' } }`.
  - `deleteVgScan`: `{ id }` → `Remote.deleteVgScan(id)`.
- **Tick:** next to the clean-up,
  `if (ticks % 240 === 121) { try { if (await Remote.claimLease('vgdays', 3 * 3600, device.id)) await ScanDays.compact(m, Date.now()); } catch (e) { /* next time */ } }`.

## 6. Extension — the drawer (`content/sites/viagogo-event.js`, `content/drawer.css`)

### 6.1 Removed

- The "market scans" block: `marketSectors`, `marketOwners`, `storeMarket`, and its call in
  `afterScan`.
- `resetSaved` and `resetLine`.
- Local-only saves: entries without `dbId` in `cache:vgscans:<id>` are dropped when loaded.
- The upload loop in `syncSaved`.

### 6.2 Opening an event (`maybeAutoScan`)

1. Keep today's local checks: switch on, panel on, tab visible, address steady, no bot-check pause,
   no filters, list on the page, and no complete scan in this tab in the last 30 min.
2. Then, once per page load and event (set `autoAsked = eventId` before awaiting), call
   `ui.send('vgScanGate', { vgEventId })`.
3. `go` → `startScan(true)` with `run.gate = true`, and take `list` in as the stored list.
4. Not `go` → one quiet note, and no scan:
   - recent: "Not scanned by itself: Ana's PC stored a scan 23 min ago."
   - held: "Not scanned by itself: another PC checked this event in the last hour."
   - signed out of Seat Tracker: "Not scanned by itself: sign in to Seat Tracker."
5. Gate errors (offline) fail closed: no automatic scan.

### 6.3 After a scan (`afterScan`)

The conditions are: the switch on, the scan complete, not filtered, listings > 0.
- **The run had the gate (`run.gate`):** `autoStore(run)`.
- **A scan pressed by hand:** ask `vgScanGate`. `go` → `autoStore(run)`. Otherwise nothing; the scan
  stays on screen for a manual Save.
- **Stopped, partial or filtered, after a gated run:** `vgScanHold(until: null)`.

`autoStore(run)`:
1. Refresh the stored list.
2. `prev` = the newest stored scan of the same kind, with rows (from the local cache or `ensureRows`).
3. `w = M.worthSaving(prev, snap, Date.now())`.
   - **Not worth it:** `vgScanHold(until = snap.at + 60 min)`. Add to the scan's note: "Not stored:
     almost nothing changed (1 listing) since the scan stored 40 min ago."
   - **Worth it:** `snap.summary = M.scanSummary(snap, prev)`, then
     `saveVgScan({ scan: snap, auto: true })`. Then `vgScanHold(until: null)`. Note: "Stored for the
     team." On `recent`: "Not stored: Ana's PC stored one at 14:05."

### 6.4 Save scan by hand (`saveScan`)

- **The button is available when:** signed in to Seat Tracker, the scan on screen complete, unfiltered,
  with listings, and not stored yet. Otherwise it is disabled, with a title saying why (one line).
- **On press:**
  1. Refresh the list.
  2. `latest` = the event's newest stored scan of any kind; `prev` = the newest of the same kind,
     with rows.
  3. `w = worthSaving(prev, snap)`.
- **An inline ask panel** under the buttons (state `saveAsk = { step, latest, prev, w }`, drawn in
  `render`, included in `bodySig`). Steps:
  1. `'warn'`, only when `!w.worth`: the warning, [Store anyway] [Cancel].
  2. `'sure'`: "Sure? It adds almost nothing.", [Yes, store it] [Cancel].
  3. `'choose'`, only when `latest` exists: "Replace the latest stored scan (<time>, <by>) or add this
     one as a new scan?", [Replace latest] [Add as new] [Cancel].
- **Replace:**
  - The delta is taken against the newest same-kind stored scan **other than** `latest`.
  - `saveVgScan({ scan, replaceId: latest.dbId })`.
- **Add:** the delta against `prev`, then `saveVgScan({ scan })`.
- **Answers:**
  - `stale` / `older`: "A newer scan was stored meanwhile (<time>, <by>). Scan again to store a newer
    one."
  - `duplicate`: "Already stored."
- After any store, take the returned list in, keep the local cache (`forLocal`: rows of the newest 2),
  and map a "now" pick to the stored id, as today.

### 6.5 Changes tab

- **The list:** the team's stored scans of the last 7 days, each chip with its time and `by`. Ticking
  and the timeline work as today.
- **×:** only on the newest chip, signed in. It asks `confirm('Delete the newest stored scan (<time>,
  <by>) for the whole team?')` → `deleteVgScan({ id })`. `not_newest`: "A newer scan was stored
  meanwhile."
- **Empty-state text:** "No scans stored for this event in the last 7 days. One is stored by itself at
  most once an hour when someone opens the event; Save scan stores one by hand."
- **Older days:** a line under the list, "Older days are kept as daily records (in the app)", when the
  app has any. The drawer doesn't need to read `vg_scan_days`; keep the line static, or drop it.

### 6.6 `content/drawer.css`

Styles for the ask panel (`.dr-ask`, its buttons, a warning tone). Reuse the existing `.dr-note` and
button classes where possible.

## 7. Popup, settings, help

- **`popup/popup.js`:**
  - Remove the switch "Store complete viagogo event scans for the team's analysis".
  - Rename the auto switch to "Scan and store viagogo event pages by themselves (once an hour for the
    team)".
  - The note under it: "Stored scans are the team's. A scan that adds almost nothing is not stored.
    After 7 days a day's scans become one daily record."
- **`core/help.js`:**
  - Remove the `vgMarketStore` entry and "Stored for analysis".
  - Rewrite "By itself" and "Save scan and Changes" to section 2.
  - Add "Daily records" (what they hold, estimated sales).

## 8. App (`seat-tracker-app`, under its own CLAUDE.md and graphify rules)

1. **Copy the shared core:** `npm run sync-core` (16 files; the hashes must match).
2. **`src/lib/shapes.js`:**
   - `vgScans`: the comment becomes "the team's stored scans of the last 7 days", and the select adds
     `currency`.
   - A new spec `{ name: 'vgDays', table: 'vg_scan_days', ts: 'created_at', optional: true, select:
     '*', clear, put: m.vgDays[`${r.vg_event_id}|${r.day}`] = SK.market.dayFromRow(r) }`. The name must
     equal the `sync_status` key.
   - Add `vgDays: {}` to the empty model.
3. **`src/lib/model.js`:** `vgEvents` groups scans **and** days by viagogo event, so an event with only
   days is listed too. Each group gets `days` (newest first); `latest` is the newest scan or null.
   `ev.vgScans` stays the group.
4. **`src/lib/store.svelte.js`:**
   - Remove `resetVgScans`.
   - Add `deleteVgScan(dbId)`: `supa.rpc('delete_vg_scan', { p_id })`. When `deleted`, drop it from
     `m.vgScans` and `vgFull`; `not_newest` shows a toast. In demo mode, delete locally.
5. **`src/lib/vgview.js`:** `daysTable(days)`, rows for each day's `main` kind:
   `{ day, scans, listings, tickets, low, soldTickets, avgSold, added, gaps }`.
6. **`src/routes/VgScans.svelte`:**
   - Remove Reset.
   - × on the newest scan only, with a confirm.
   - The scan list shows who stored each scan.
   - A new "Daily records" section with the table at phone width: day · listings · tickets · cheapest
     · est. sold (tickets, average price). The newest first, with a "Show all" past 14.
   - The copy says "stored", not "saved".
7. **`src/routes/Event.svelte`:** "saved …" becomes "stored …", and the row shows when only daily records
   exist.
8. **`src/lib/demo.js`:** scans by two people, and 3–4 day records with sales.
9. **Tests:**
   - `tests/boundary.test.js`:
     - `NEVER` drops `vg_market_*` and adds `vg_scans` and `vg_scan_days`. The app never writes
       them directly, so the `.delete()` from Reset must be gone.
     - The `save_market_scan` test becomes: no file calls `save_vg_scan` or `compact_vg_day`, and
       `delete_vg_scan` is the only scan function the app calls.
   - `tests/vgview.test.js`: `daysTable`, and the demo counts.
   - `npm test` and `svelte-check` must pass.
10. **`README.md`:** rewrite the viagogo scans section to section 2, add daily records, and remove Reset.
    The never-writes line covers `vg_scans` and `vg_scan_days`.

## 9. Docs in the extension

- **`README.md`:**
  - the team tables (`vg_scans` the team's, `vg_scan_days`; remove the market tables);
  - the drawer's "By itself" and "Save scan and Changes", with "Stored for analysis" becoming "Daily
    records";
  - the On-site panels paragraph;
  - the Tests and Files lines: `bg/scandays.js` and `tests/scandays.test.js` in, and
    `bg/marketscans.js` and `tests/marketscans.test.js` out.
- **`docs/plans/market-scans.md`:** a "Later decision" note at the top pointing here (the file was
  removed on 2026-12-03, once this plan had replaced it).

## 10. Tests

**Extension unit tests** (`node --test tests/*.test.js`):

- **`tests/market.test.js`:**
  - Remove the `marketScanOf` tests.
  - Add `kindOf`, and `snapshotOf` currency.
  - `scanSummary`:
    - the stats;
    - gone / less / added / more and their values;
    - per-section deltas;
    - `delta: null` without `prev`.
  - `worthSaving`, each threshold on both sides of its line:
    - 2 vs 3 listings changed;
    - 1.9% vs 2% tickets;
    - 2.9% vs 3% cheapest;
    - a section coming or going;
    - 24 h old;
    - another kind.
  - `dayOf`:
    - the first and last of the day, low / high;
    - sold summed from the deltas;
    - `gaps`;
    - two kinds and `main`;
    - points.
  - `dayKey` at UTC midnight.
- **`tests/viagogo.test.js`:** remove the `cleanQuery` and discount / quantity-text tests; keep
  `listFilters`.
- **`tests/marketscans.test.js`:** delete it.
- **`tests/scandays.test.js` (new):** stub `Remote` and `SK`.
  - `gate`: signed out; recent; a live lease, its own included; a claim lost; go.
  - `hold`: release and extend.
  - `compact`:
    - the cutoff (a day ending exactly 168 h ago is due, a minute later isn't);
    - the grouping, and a full page drops the last group;
    - a scan without a summary has its rows fetched;
    - `changed` / `exists` are skipped;
    - at most 30 groups.

**Database test** (`tests/db/schema.test.mjs`, PGlite): replace the market-scans section and the
saved-scans section.

- **Migration:**
  - a per-person `own_rows` policy and the `vg_scans_one` index from before are gone after the file
    runs;
  - duplicates by event and time are collapsed;
  - `currency` is filled from the rows;
  - the market tables and functions are gone;
  - running the file twice changes nothing.
- **Team read:** B reads A's scans and days.
- **Direct writes:** an insert, update or delete on `vg_scans` / `vg_scan_days` is refused.
- **`save_vg_scan`:**
  - add;
  - auto `recent` (< 50 min) vs stored (≥ 50 min);
  - replace the newest;
  - `stale` replace;
  - `older`;
  - `duplicate`;
  - the `bad_scan` cases (partial, 0 rows, no summary, more than 1 day old, future);
  - `not_member`;
  - an unknown event key is stored as null.
- **`delete_vg_scan`:** the newest is deleted; an older one gets `not_newest`; a missing one `gone`.
- **`compact_vg_day`:**
  - `not_due` at 167 h, done at 168 h+;
  - `changed` with an id missing or extra;
  - `empty`;
  - done: the day row is inserted, the scans are deleted, the meta comes from the newest scan;
  - `exists`.
- **`sync_status`:** `vgScans` counts the team, and `vgDays` is there.

**Browser test** (`tests/browser/viagogo-event.mjs`):

- **The stub:**
  - drop `storeMarketScan`, `resetVgScans` and the `__marketOff` flag;
  - add `vgScanGate` (flags `__gate = 'go' | 'recent' | 'held'`) and `vgScanHold` (records calls);
  - `saveVgScan` with `replaceId` and `auto`, answering like the SQL;
  - `deleteVgScan` by id, newest only.
- **Auto:**
  - gate go → it scans, and a worthwhile scan is stored with a summary and `auto: true`, then the
    hold is released;
  - a near-identical scan isn't stored and is held until +60 min, with the note's text;
  - gate recent / held → no scan, and the note says so;
  - a Stop releases the hold;
  - a manual scan with the gate open stores itself; with it closed, it doesn't.
- **Manual save:**
  - worth it with a stored scan → the choose step; Replace sends `replaceId`, Add doesn't;
  - not worth it → the warn and sure steps come first, and Cancel at each step stores nothing;
  - `older` / `stale` notes;
  - disabled on a partial or filtered scan and while signed out.
- **Changes:** × only on the newest; no Reset; a list from another PC (by) shows; the timeline still
  works.
- **Pre-existing failures:** popup (4 last-sales clock checks) and viagogo-lastsale (1) failed before
  this work too, and ebileta-ks is flaky. Don't count them against this change.

**App:** `npm test`, `svelte-check`, the shared core in step, and a look at the demo at phone width.

## 11. Order of work

1. `schema.sql` and the database test.
2. Core (`market.js`, `viagogo.js`, `settings.js`) and its unit tests.
3. `bg/remote.js`, `bg/scandays.js`, `background.js`, `bg/store.js`, and `tests/scandays.test.js`.
4. The drawer, its CSS and the browser test.
5. The popup and help.
6. App: `npm run sync-core`, then shapes / model / store / vgview / routes / demo and their tests.
7. Docs in both repos. Update the memory notes (`market-scan-storage-plan`).
8. Run every suite in both repos.

## 12. Rollout (the owner's steps)

1. Run `supabase/schema.sql` in Supabase **before** any PC gets this version. It also drops the market
   tables if an earlier run made them.
2. Update **every PC soon after.** PCs on 7.12 write `vg_scans` directly, which the new grants refuse:
   their Save scan says "not in the app" until they update. They read the team's scans without harm.
3. Deploy the app (it reads `vg_scan_days`, which is optional until the schema is run).
4. Check on a real event:
   - open it twice within the hour: one scan only;
   - Save by hand: the replace / add question;
   - a near-identical scan: not stored;
   - after 7+ days, the first daily records appear (or test it on a copy of the database with
     back-dated scans).
5. Commit both repos.

## 13. Problems to expect

- **No one opens an event, no data.** Scans happen only when someone opens the event. Days without
  visits have no record; charts must show them as unknown, not as zero.
- **"Sold" is an estimate.** A listing taken down looks like a sale. Small listings that come and go
  between two stored scans are never seen.
- **Prices depend on the viewer.** Scans are chained per kind (signed in or out × currency). With
  mixed viewers a day may have two kinds; `main` picks the bigger. Fees shown can differ per account
  even within a kind.
- **PC clocks.** `scanned_at` comes from the PC. A PC whose clock is behind can get `older` answers.
  The 10-min future tolerance stays.
- **Rolling up needs a PC.** If no PC is signed in for days, full scans wait longer; the backlog
  clears at 30 days per run.
- **Changes only covers 7 days.** Older days exist only as daily records, which the drawer doesn't show.
- **Storage.**
  - Worst case 24 full scans per event per day × 25–60 KB, kept 7 days: up to about 10 MB per busy
    event.
  - Typically far less: only when opened, and the skip rule.
  - Daily records are about 5–15 KB per event per day, kept until further notice.
- **Privacy within the team.** Every stored scan is the team's, including which listings were the
  scanner's own (`mine` in the rows, for 7 days).
- **Behaviour changes users will notice:**
  - no saving while signed out of Seat Tracker;
  - no saving a partial or filtered scan;
  - only the newest can be deleted;
  - no Reset.
