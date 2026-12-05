# Plan: Features per event (each person picks what they get from an event)

Status: **built in both repos on 2026-12-05** (extension 7.15.0 / core 3.7.0), not committed yet.
Written 2026-12-05. The owner made every decision in section 1 on 2026-12-05. Section 1b lists the
few small points I settled myself without asking: the owner may still correct those.

**Built differently from the text below, on purpose:**

- the `sync_status` key is `eventFeatures` (the name both repos' sync specs use), and both repos
  fetch the table whole (`replace`), not by `updated_at`: a row that goes with its event or moves
  in a merge then goes from every mirror too. The app keeps it in `m.eventFeatures`, the extension
  in `m.features`;
- a fifth "not running" case: the team's Sector sweep set to Off (Settings → Scanning) stops Watch
  seats, with the note "the team's Sector sweep is Off" and no fix button (it is a team setting);
- the four new pushes have one button, **Open on viagogo**, and no Scan button (`noScan`);
- `recordHealth` is unchanged: its grace already waits for the second failed scan;
- the app's vgScans sync now selects `user_id` too, so stored scans carry who stored them;
- the app's demo team (`?demo`) has a few ticks on Albania – Serbia.

It covers both repos: this extension and `../seat-tracker-app`. The app has its own CLAUDE.md and
graphify rules. Follow them when working there, and ask the owner before changing either repo.

**Release:** folded into the release that is still open, **extension 7.15.0 / core 3.7.0**
(decision 9.4). Events and venues, and selling for others phase 1, are in that release too. Run
`supabase/schema.sql` in Supabase before any PC updates, as always.

## The idea in one paragraph

Today several features run on an event only because of a fact: someone has a request there, a
listing there, or a viagogo page open. Each person now gets a **Features** checklist on every event.
A tick turns a feature on for that event without the fact. The work a tick causes (scanning seats)
is done by one PC for the whole team, and its data is shared as scans are today. The alerts go
only to the people who ticked. Nothing changes for someone who ticks nothing, with one exception:
"Sectors on sale" now reaches only the people who ticked it (decision 2.2, switch-over in 5.3).

## 0. Where things stand (checked 2026-12-05)

Every per-event feature and what limits it today:

| Feature | Today it runs only when… | Where |
|---|---|---|
| Seat scans every 5 min (auto-check) | someone has an open request in that **sector**; an event with no open request gets no timer | `background.js` `syncAlarms` (loops over `m.requests`), `autoCheckEvent`, `bg/events.js` `doScanEvent` (`openRequests`) |
| Request alerts (available, low, back OK, gone) | a request exists (they judge a ticket count in a sector) | `bg/alerts.js` `afterScan` |
| Sector sweep (every on-sale sector) | the site can sweep (eBileta only) or the event sets its own interval, **and** the event has an open request | `bg/events.js` `sweepMinutesOf`, `background.js` `syncAlarms` |
| "Sectors on sale" alert | always goes to **the whole team**, on every event | `bg/alerts.js` `sectorsOpen` |
| "Scan failing / working again" | only to people with an open request on the event | `bg/alerts.js` `health` |
| Summary push | lists only events with your open requests | `bg/alerts.js` `summary`, `background.js` `dailySummaries` |
| Free seats on the map, Sectors tab, site badges, the drawer's "eBileta free" column | only what was scanned (so almost nothing without requests) | app `MapPage.svelte`, `Event.svelte`; `content/sites/*`; `viagogo-event.js` `table` |
| Face values (eFinity, Posttick) | every sector was scanned (Scan all, by hand) | `bg/events.js` `faceFor` |
| viagogo listing scans, stored scans, Changes, daily records | someone has the event's viagogo page **open** on a PC (hourly team gate) | `content/sites/viagogo-event.js` `maybeAutoScan`, `bg/scandays.js` `gate` |
| Last-sales scan (background) | the viagogo event has anyone's listing (14 days), or is linked to an upcoming, not-cancelled event, or was added by hand; **Leave out** is team-wide | `core/lastsales.js` `scanPlan`, `bg/lastsalescan.js` |
| Team prices, your rank and gap | a teammate's or your listing is there | `core/team.js`, the drawer |
| The app's Now "your events", the popup's top Events group, phone `events` | you have an open request on the event | app `Now.svelte`, `popup.js` `renderEvents`, `bg/commands.js` |

Already open to everyone and staying as they are: Scan and Scan all by hand, phone `scan` and
`prices`, Read the whole stadium, the price list, buy limits, holding seats, last sales shown
everywhere, stored scans and Changes once they exist, the map.

Other facts this plan relies on:

- A stored viagogo scan (`vg_scans`) keeps `user_id` (who stored it), `signed_in`, `currency` and a
  `summary` whose `delta` says what changed since the stored scan of its kind before it
  (`core/market.js` `scanSummary`). A scan's kind is only signed in/out plus currency (`kindOf`). It
  does not say who was signed in.
- viagogo shows every signed-in seller their own "relative" prices. Signed-out scans show the
  buyer's price, the same for everyone.
- viagogo runs DataDome. It blocked this browser once (2026-10-18). A block stops all viagogo
  automation on that PC for 6 hours (`bg/lastsalescan.js` header).
- "Alert once" claims go through `handled_commands` (`Remote.markHandled`). Ids starting `once:` are
  kept 60 days, others 2 days (`cleanup_old`).
- Per-person event marks today: `profiles.settings.archivedEvents`. `merge_into_site_event` moves
  them.
- An event is over 3 hours after it starts, or when its day ends if it has no time. That is the
  ticket-status rule: `SK.stages.eventTimes` + `SK.stages.isOver`.
- The app mirrors `vg_scans` without rows (`shapes.js` SPECS `vgScans`). The extension doesn't
  mirror them (`Remote.listVgScans` per event).
- The app's synced core list (`scripts/sync-core.mjs` `FILES`) has 19 files, `core/whose.js`
  included.
- Selling for others is being built in parallel. `schema.sql` already has `handovers` and
  `transfers` in its `touch` loop. Edit around them, never over them.

## 1. The owner's decisions (2026-12-05)

| # | Question | Decision |
|---|---|---|
| 1.1 | What goes on the checklist | Features limited by a fact (request, listing, open page) **and every per-event alert**. Views that already work for everyone, and "yours alone" things (profit, lots, tickets, their alerts), are not on it |
| 1.2 | One person ticks a feature that makes PCs work | One PC does the work **for the team**. The data is shared and everyone sees it. **Only the people who ticked get its alerts** |
| 1.3 | Today's automatic triggers | **Stay.** Ticks only add (exception: 2.2) |
| 1.4 | What is ticked on an untouched event | **Nothing** (exception: the switch-over in 5.3) |
| 2.1 | Watch seats with no request | **Every on-sale sector, at the event's sweep pace** (team default 30 min, the event's own interval wins), **on every site**, not only eBileta |
| 2.2 | "Sectors on sale" alert | **Only people who ticked it** on that event |
| 2.3 | Seat alerts with no request | **No new kind.** For seat alerts you add a request |
| 2.4 | A watched event in your Summary | **Yes, one line per event**, as its own box "In my summary" |
| 3.1 | viagogo market scans | **Page open + reminder.** Scans still happen only on an open page. A tick adds the event to a "Not scanned lately" list and one push. No new viagogo traffic |
| 3.2 | Last sales box | **A push per last sale.** Scan coverage unchanged |
| 3.3 | Market pushes | **Two boxes: Estimated sales and Cheapest moved** |
| 3.4 | A viagogo listings map | **Later:** written into TODO.md with its build steps, not built here |
| 4.1 | "Not scanned lately" after | **3 hours**, fixed |
| 4.2 | How the reminder reaches you | **The list plus one push** when it turns stale; no more until it is scanned again |
| 4.3 | Estimated sales threshold | **Per event**, each person's own, **default 4 tickets** |
| 4.4 | Prices in these pushes | **Market prices allowed** (public viagogo prices). Your own prices, payouts and profits still never appear |
| 5.1 | Cheapest moved | **Any section**, down or up, **per-event %**, each person's own, **default 10%**. One push per stored scan, listing the sections that moved |
| 5.2 | Granularity | **One box per feature and per alert** |
| 5.3 | Switch-over for "Sectors on sale" | At release it is **pre-ticked for every member on every existing upcoming ticket-site event**. New events start unticked |
| 5.4 | Where ticks are kept | **A new table**, `event_features` |
| 6.1, 7.1 | Where the checklist opens | **App: the event page. Popup: ⋯ on the event. viagogo drawer: the full checklist** (the same component as the popup) |
| 6.2 | A feature that can't run on this event | **Greyed, with the reason** and a way to fix it. It can't be ticked until it can run |
| 6.3 | Lists of "your events" | **Any tick** makes the event one of yours: the app's Now, the popup's top Events group, phone `events`. Its card says what you have on |
| 6.4 | Teammates see your ticks | **Names**: "Watch seats: Ana, Ergi · Last sale: Aldo". It also explains why a PC scans an event nobody has a request on |
| 7.2 | When a tick stops running | **Once the event is over or Cancelled. Ticks are kept**, so an un-cancelled event picks up again. Postponed keeps running |
| 7.3 | Ticks and Delete event | **They don't block it.** They are deleted with the event |
| 7.4 | Load guard | **Show the load, no cap** |
| 8.1 | Archive | **Your ticks pause** while you have the event archived; un-archive and they run again |
| 8.2 | Merge (phase 3) | **Union**: a box ticked on either stays ticked. **The lower number wins** for each threshold |
| 8.3 | What a tick needs disappears (viagogo link removed, say) | **Kept, shown "not running"**; it runs again when the need comes back |
| 8.4 | Delivery of the new alerts | **Four new alert kinds with the usual switches**: desktop and phone in Settings → Which alerts, quiet hours, mute, the per-PC desktop setting. The tick decides *if*, the kind's switches decide *where* |
| 9.1 | The event's Sector sweep is **Off** and someone ticks Watch seats | **Off wins, and the checklist says so**, with a button to set it back to Default |
| 9.2 | Where "Not scanned lately" shows | **A box on top of the popup's Events tab, and a section on the app's Now** |
| 9.3 | The name | **Features** ("Features…", "Your features on #12 …") |
| 9.4 | Release | **Folded into 7.15.0 / 3.7.0** |
| 10.1 | A section that came or went | **Not a price move**: only sections with listings in both scans |
| 10.2 | An event with several viagogo events | **Each viagogo event is stale on its own**: one row and one push each |
| 10.3 | Both market pushes on one stored scan | **Two pushes** (two kinds, each with its own switches) |
| 10.4 | When the Summary line appears | **Daily summary only.** "After each auto-check" stays about requests |
| 11.1 | Sectors on sale, Scan failing or In my summary ticked while nothing scans the event | **Ticked, shown "waiting"**: "runs while this event is scanned: tick Watch seats, or a request". No extra work is started |
| 11.2 | The team left a viagogo event out of the last-sales scan and someone ticks Last sale | **Leave out wins, and the checklist says so**, with a button to put it back |
| 11.3 | Where the plan lives | **This file, plus a pointer in the app's README** |
| 12.1 | Which stored scans the Cheapest moved push compares | **The same viewer only**: signed out against signed out (same currency), or signed in against signed in stored by **the same person**. Any other pair: no price push for that scan |

## 1b. Points I settled without asking (the owner may correct them)

1. **Box order, keys and labels** are as in section 2.1.
2. **Priorities of the new alert kinds** (ntfy 1–5): Last sale 3, Estimated sales 4, Cheapest moved
   3, Not scanned lately 2. Each kind starts with desktop and phone on, as the existing kinds do.
3. **"Your events"** means an event with your open request, or at least one box of yours ticked
   (running or not), and not archived by you. Over events sort as they do today.
4. **The load line** counts every event being swept, whether it is watched or has requests, per site,
   in requests an hour (section 2.6).
5. **Backup** (popup export and import) doesn't carry ticks. They live in Supabase, like events.
6. **The Merge question** ("Everything on it stays with it…") doesn't mention ticks. They move
   silently.
7. **The switch-over** pre-ticks the members on the list when `schema.sql` creates the table.
   Someone who joins later starts with nothing ticked. "Upcoming" means not cancelled, and either
   `starts_on` is empty or `starts_on` ≥ yesterday. An event that is in fact over is then caught by
   7.2.
8. **Who sends each push:**
   - Last sale: the PC that saved the sale as new, once per sale and person.
   - Estimated sales and Cheapest moved: the PC that stored the scan, right after the store.
   - Not scanned lately: any signed-in PC, every 10 minutes, once per stale period and person.
9. **In my summary**, for someone whose Summary isn't set to Daily, shows "waiting: your Summary
   isn't Daily (Settings → Notifications)".
10. **Estimated sales** for one stored scan = tickets on listings that went + tickets fewer on
    listings that stayed (`delta.gone.tickets + delta.less.tickets`). The first stored scan of a
    kind has no delta and pushes nothing.
11. **Scan failing for a watched event** uses the existing rule (`recordHealth`): it alerts once
    scans have kept failing for the grace time, which for a sweep every 30 min means the second
    failed sweep in a row.
12. **A greyed box that is already ticked** (8.3) can be unticked. A greyed box can't be ticked.
13. **A box's number** (tickets, %) can be edited only while its box is ticked. It is kept when the
    box is unticked.
14. **No phone command** to tick (not chosen in 6.1). `events` lists ticked events (6.3).

## 2. How it behaves (for the READMEs and help)

### 2.1 The checklist

**Features…** opens it:

- in the app, on the event's page;
- in the popup, from ⋯ on the event: both ticket-site event blocks and hand-made event cards;
- in the viagogo drawer, from the bar, when the page belongs to an event.

The title is "Your features on #12 Albania vs Serbia". Two groups, eight boxes:

**Seats on the ticket site** (needs a ticket site)

| Key | Box | What it does |
|---|---|---|
| `seats` | **Watch seats** | A PC sweeps every on-sale sector of the event at its sweep pace (2.6), for the whole team: the map, the Sectors tab, the badges and the drawer's free-seat column fill in; "Sectors on sale" and "Scan failing" have something to judge |
| `sectorsOpen` | **Sectors on sale** | Pushes you when a sector that had no free seat has some (alert kind `sectorsOpen`, as today) |
| `scanFailing` | **Scan failing** | Pushes you when this event's scans keep failing, and when they work again (kinds `failing` / `recovered`, as today) |
| `inSummary` | **In my summary** | Puts one line for the event in your daily summary: `[12] Albania vs Serbia · 31 sectors on sale · 1,240 free · scanned 14:05` |

**viagogo market** (needs a viagogo link)

| Key | Box | What it does |
|---|---|---|
| `vgStale` | **Scan reminder** | Puts each linked viagogo event that has no stored scan from the last 3 hours on the "Not scanned lately" list, and pushes you once when it turns stale (new kind `vgStale`) |
| `lastSale` | **Last sale** | Pushes you each last sale read for the event: `[12] Albania vs Serbia · just sold · E106 · 3 tickets · $82.24 ($27.41 each)` (new kind `lastSale`) |
| `vgSales` | **Estimated sales**, from **N** tickets (default 4) | Pushes you when a newly stored scan shows N+ tickets gone since the stored scan before: `[12] Albania vs Serbia · ~7 tickets gone since 14:05 (≈$540)` (new kind `vgSales`) |
| `vgPrice` | **Cheapest moved**, from **P %** (default 10) | Pushes you when a newly stored scan shows a section's cheapest listing moved P % or more, down or up, against the same viewer's scan before: `[12] Albania vs Serbia · cheapest moved: E106 $80 → $64 (−20%), W101 $40 → $46 (+15%)` (new kind `vgPrice`) |

Under each box:

- its **state** (2.3);
- **who else has it on**: "also on for Ana, Ergi";
- for Watch seats, the **load line** (2.6).

Changes save as you tick, as Settings does.

The event itself (the app's event page and the popup's event card) carries one line with everyone's
ticks: `Features: Watch seats — you, Ana · Last sale — Aldo`. A line with only your own reads
`Features: Watch seats, Last sale`.

### 2.2 Who gets what

- A **tick** is one person's, on one event. **The work** it causes (sweeping seats) runs for the
  team once anyone's tick is running. Its **data** is shared: scans, map and health, as today.
- **Alerts** go only to the people whose box is running. "Sectors on sale" no longer goes to
  everyone (decision 2.2).
- **Today's triggers stay:**
  - a request still gets its sector scanned and its alerts;
  - an eBileta event with a request is still swept at the team pace;
  - a request holder still gets "Scan failing" without ticking it;
  - a listing or a viagogo link still puts the viagogo event on the last-sales scan.

### 2.3 A box's state

Worked out for each box, for you, in this order. The first that applies is the state:

| State | When | Shown as |
|---|---|---|
| **can't run** | Seats boxes: the event has no ticket site. viagogo boxes: the event has no viagogo event linked | greyed: "needs a ticket site: Add ticket-site link" (popup) / "Same as a tracked event…" (app); "needs a viagogo link: Edit event". Can't be ticked; a box already ticked stays ticked, "not running" (8.3) |
| **ended** | the event is over (3 h after it starts; no time: when its day ends) or Cancelled | "not running: the event is over" / "…is cancelled". Postponed is not ended |
| **paused** | you have the event archived | "paused: you archived this event" |
| **team off** | `seats`: the event's Sector sweep is set to Off. `lastSale`: every viagogo event it links is left out of the last-sales scan | "not running: sweep is Off for this event" with **Sweep: Default**; "not running: left out of the last-sales scan" with **Put it back** |
| **waiting** | `sectorsOpen`, `scanFailing`, `inSummary`: nothing scans the event (no running Watch seats of anyone, no open request). `inSummary`: also when your Summary isn't Daily | "waiting: runs while this event is scanned: tick Watch seats, or a request" / "waiting: your Summary isn't Daily" |
| **running** | otherwise | ticked, no note |

An event with several viagogo events, some left out: `lastSale` runs for the others, and the note
names the ones left out.

### 2.4 Lists

- **Your events** (6.3): the app's Now, the popup's top Events group and the phone `events` command
  also take every event with a box of yours ticked. Their card shows `Features: …` (2.1).
- **Not scanned lately** (3.1, 4.1, 9.2, 10.2):
  - where: a box on top of the popup's Events tab, and a section on the app's Now;
  - what: one row per viagogo event linked by an event where your `vgStale` is running and whose
    newest stored scan is 3+ hours old (or which has none);
  - a row reads `[12] Albania vs Serbia · viagogo E-123456 · last stored 5 h ago by Ana's PC`, with
    **Open on viagogo** (the drawer then scans by itself if that PC's switch is on and the hourly
    team gate is open);
  - the push: once per stale period, `[12] Albania vs Serbia · viagogo not scanned for 3 h · open it
    to scan`; clicking it opens the viagogo page.
- **Summary** (2.4, 10.4): the daily summary gets one line per event where your `inSummary` is
  running. An event that also has your requests shows its request lines as today, and the features
  line under the event name.

### 2.5 What changes for someone who ticks nothing

Only "Sectors on sale". After the release it comes for an event only while that person's box is
ticked on it. The switch-over (5.3) ticks it for every member on every existing upcoming ticket-site
event, so nobody loses it on the events that exist then. New events start unticked.

### 2.6 Watching seats: pace and load

- **Pace:** the event's own Sector sweep interval (popup ⋯ → Sector sweep). With none set, the team
  default (Settings → Scanning → Sector sweep, 30 min). This holds on **every site** for a watched
  event, eFinity and Posttick included, which today are never swept unless the event asks. **Off**
  on the event wins (9.1).
- **What a sweep reads:** every sector the site doesn't call sold out. A stand going back on sale is
  caught from the site's own labels on every scan (`checkOpenSectors`), as today.
- **Load line** under Watch seats (7.4: shown, nothing refused): `The team sweeps 6 events: about
  600 eBileta and 180 Posttick requests an hour.` It counts every event being swept, watched or
  swept because of a request, per site:
  - eBileta and eBileta Kosovo: 1 request per sector not sold out;
  - Posttick: 2.5 per sector not sold out;
  - eFinity: 1 per sweep;

  each times 60 ÷ the event's sweep minutes.

### 2.7 Not on the checklist, and why

| | Why |
|---|---|
| Request alerts (available, low, back OK, gone) | They judge a ticket count in a sector: that is what a request is (2.3) |
| Last-sales scan coverage | Every viagogo event linked to an upcoming, not-cancelled event is already scanned (3.2) |
| viagogo listing scans in the background | viagogo's bot protection: scans stay on an open page; the reminder brings people to it (3.1) |
| Views (map, Sectors, Sold, stored scans, Changes, daily records, team prices, last sales) | Already open to everyone (1.1) |
| Profit, sales stages, lots, tickets, reservations, deposits, shared tickets, and their alerts (No tickets yet, Reservation not confirmed, Double sale risk) | They need your own data; Double sale risk is locked on (1.1) |
| New event (a new event on a site's list) | Not about one event |
| A viagogo listings map | Later (3.4): TODO.md |

## 3. Data model

```
event_features (new, one row per person per event; the team reads all, each writes their own)
  user_id    uuid  fk auth.users  on delete cascade      ┐ primary key
  event_key  text  fk events      on delete cascade      ┘
  features   jsonb  { "seats": true, "sectorsOpen": true, "scanFailing": false, "inSummary": false,
                      "vgStale": true, "lastSale": true, "vgSales": true, "vgPrice": false }
  numbers    jsonb  { "vgSalesMin": 4, "vgPricePct": 10 }
  created_at, updated_at timestamptz
```

A missing key means unticked, and a missing number means its default. A row whose boxes are all
false is kept: it holds the numbers.

## 4. Database (`supabase/schema.sql`)

Every statement idempotent, as the file already is.

**4.1 The table and the switch-over (5.3).** In one `do $$ … $$` block:

1. `fresh := to_regclass('public.event_features') is null`.
2. `create table if not exists public.event_features (…)` as section 3.
3. `if fresh then`: insert `{"sectorsOpen": true}` for every `members.user_id` × every `events` row
   with `site is not null`, `status <> 'cancelled'` and (`starts_on is null` or `starts_on >=
   current_date - 1`), with `on conflict do nothing`.

A second run finds the table there and pre-ticks nothing, so an untick is never undone.

**4.2 `check_event_features()`**, a trigger before insert or update:

- `features`: keeps only the eight keys of 2.1, each a JSON boolean (anything else is dropped);
- `numbers`: keeps `vgSalesMin` as an integer 1–999 and `vgPricePct` as an integer 1–100 (out of
  range: refused with `bad_number:`), and drops other keys.

The key list sits here and in `core/features.js` `FEATURES`. The DB test checks that they match
(10.2).

**4.3 Access.** `alter table … enable row level security`, then:

- `members_read`: `for select to authenticated using ((select public.is_member()))`;
- `own_rows`: `for all to authenticated using (public.is_member() and user_id = auth.uid()) with
  check (public.is_member() and user_id = auth.uid())`.

Every member reads every row (PCs must know who watches what). Each person writes only their own.

**4.4 Loops and status:**

- add `event_features` to the `touch` trigger loop, next to `handovers` and `transfers`, not
  replacing them;
- add `'event_features', (select concat(max(updated_at), '|', count(*)) from
  public.event_features)` to `sync_status()`;
- `cleanup_old()` needs nothing: rows go with their event (`on delete cascade`).

**4.5 `merge_into_site_event` (8.2).** Before `p_from` is deleted, for each `event_features` row on
`p_from`:

- the same person has a row on `p_into`: set `p_into`'s `features` to the union (a key true on
  either is true), and each number to the lower of the two (a missing number counts as its
  default). Then delete the `p_from` row;
- otherwise: `update … set event_key = p_into`.

The dry run (`p_dry`) is unchanged (1b.6).

**4.6 `delete_event`:** no change. Ticks don't block (7.3) and go by the cascade.

**4.7 `vg_scan_latest(p_ids text[]) returns table (vg_event_id text, scanned_at timestamptz,
user_id uuid, saved_by text)`:** the newest stored scan of each id (`distinct on (vg_event_id) …
order by vg_event_id, scanned_at desc`), security invoker (the team-read RLS of `vg_scans`
applies), at most 200 ids. It is for the PC's stale check (6.4).

**4.8 Alert-once ids** use the existing `once:` prefix (kept 60 days): `once:stale:<user>:<vg
id>:<newest stored at ms or 0>` and `once:lastsale:<sale id>:<user>`. No schema change.

## 5. Shared core

### 5.1 `core/features.js` (new, `SK.features`)

Pure, in the `SK` IIFE + `module.exports` pattern. It goes into `background.js` `importScripts`
(after `core/events.js`), `popup.html` and the drawer's content-script list wherever
`core/events.js` is loaded, and the app (`scripts/sync-core.mjs` `FILES` after `core/events.js`, and
`src/lib/sk.js`): 20 shared files.

- **`FEATURES`**: the eight boxes of 2.1, in order:

  ```
  { key, group: 'seats' | 'viagogo', label, help,
    needs: 'site' | 'viagogo', waits: bool, number: null | { key, label, dflt, min, max, unit } }
  ```

  `waits` is true for `sectorsOpen`, `scanFailing` and `inSummary`.
- **`NUMBERS`**: `{ vgSalesMin: { dflt: 4, min: 1, max: 999 }, vgPricePct: { dflt: 10, min: 1,
  max: 100 } }`. **`STALE_MS`** = 3 h.
- **`normalize(row)`** → `{ userId, eventKey, features: { [key]: bool }, numbers: { vgSalesMin,
  vgPricePct } }`, with defaults filled. The same rules as the trigger.
- **`ended(ev, now)`**: `ev.status === 'cancelled'`, or
  `SK.stages.isOver(SK.stages.eventTimes([ev], [], null, now)[ev.key], now)`.
- **`stateOf(key, ctx)`** → `{ state: 'cannot' | 'ended' | 'paused' | 'teamOff' | 'waiting' |
  'running', text, fix: null | 'addSite' | 'addViagogo' | 'sweepDefault' | 'putBack' }`, in the
  order of 2.3.
  - `ctx = { ev, ticked, archived, team, scanned, summaryDaily, leftOut: [vg ids], now }`.
  - `team` is normalized team settings. `scanned` comes from `isScanned` below.
- **`rowsOf(all, eventKey)`**, **`running(all, ev, key, ctx)`** → the user ids whose box `key` is
  running on `ev`. `ctx` gives `archivedOf(uid)`, `summaryDaily(uid)`, `openRequests`, `team`,
  `leftOut` and `now`.
- **`sweptKeys(all, events, ctx)`** → event keys with at least one running `seats`.
- **`isScanned(ev, all, ctx)`**: someone's `seats` is running on it, or it has an open request.
- **`sweepMinutes(ev, team, watched)`**: the one sweep rule, used by `bg/events.js`
  `sweepMinutesOf` (6.2):
  - hand-made: 0;
  - the event's own value set: that value (0 = Off);
  - the site sweeps by default, or `watched`: the team default;
  - else 0.
- **`loadOf(events, sweeps)`** → `{ events, perHour: { [site]: n }, text }`, the 2.6 counts and
  sentence. `sweeps` maps event key → minutes.
- **`staleOf(ev, latest, now)`** → `[{ vgEventId, at, by }]` for each linked viagogo id whose
  newest stored scan (`latest[id]`) is `STALE_MS` old or more, or missing.
- **`marketMoves(scan, prev, numbers)`** → `{ sold, value, moved: [{ k, label, from, to, pct }] }`:
  - `sold` and `value` come from `scan.summary.delta` (1b.10);
  - `moved` is set only when `prev` is the same viewer (12.1): both signed out with the same
    currency, or both signed in by the same `userId` with the same currency. Else `moved` is `[]`;
  - a section counts when it has listings in both scans (10.1) and |to − from| ÷ from ≥ `pct`.

  `prev` = `{ signedIn, userId, currency }` of the stored scan the delta was taken against
  (`delta.fromId`).
- **`summaryLine(ev, scanMeta)`**: the 2.1 line. Its parts:
  - sectors on sale: sectors whose newest summary has `available > 0`;
  - free: the sum of `available`;
  - scanned: the newest summary's time.
- **`whoLine(all, ev, profiles, me)`**: the event's `Features: …` line (2.1).
- **Texts**: `lastSaleText(sale, ev)`, `salesText(ev, moves, fromAt)`, `priceText(ev, moves)`,
  `staleText(ev, vgEventId, at)`, the push wording of 2.1 and 2.4. Prices use the scan's or the
  sale's currency (4.4).

### 5.2 `core/market.js`

In `scanSummary`, `delta.sections[k]` gets `min: [before, after]`: the section's cheapest in the
previous scan and in this one. It is set only when the section has listings in both. Older stored
summaries lack it, so `marketMoves` gives no price move for them.

### 5.3 `core/settings.js`

Four new `NOTIFY_TYPES`, all with `desktop: true, phone: true` (1b.2):

| key | title | label | priority | tags |
|---|---|---|---|---|
| `lastSale` | Last sale on viagogo | A ticket sold on viagogo, on an event you ticked | 3 | `['moneybag']` |
| `vgSales` | Estimated sales | Tickets gone between two stored viagogo scans | 4 | `['chart_with_downwards_trend']` |
| `vgPrice` | Cheapest moved | A section's cheapest viagogo price moved | 3 | `['chart_with_upwards_trend']` |
| `vgStale` | Not scanned lately | A viagogo event you ticked has no stored scan for 3 h | 2 | `['hourglass']` |

### 5.4 `core/help.js` (extension only)

A **?** text for the checklist, one per box, covering 2.2 and 2.3.

## 6. Extension: service worker

**6.1 `bg/remote.js`:**

- pull `event_features` (`toFeatureRow`), tracked through `sync_status`;
- `saveFeatures(userId, eventKey, features, numbers)`: an upsert on `(user_id, event_key)`;
- `latestVgScans(ids)`: calls `vg_scan_latest`;
- `VG_SCAN_LIST` gets `user_id`, so `scanFromRow` carries `userId` (needed for 12.1).

**6.2 `bg/store.js`:** add `features` to the mirror, keyed `<user>|<event key>`. Drop rows whose event
is gone. A full pull follows a Merge, as today.

**6.3 `bg/events.js`:**

- **`sweepMinutesOf(ev, team)`** becomes `SK.features.sweepMinutes(ev, team, watched)`, with
  `watched` from `SK.features.sweptKeys`. Every caller passes it: `syncAlarms`, `sweepEvent`,
  `sweepSectors`, `recordHealth` (which uses the interval for its grace).
- **`saveLastSale`**: when it inserts a new sale, call `Alerts.lastSale(sale)`. Every caller gets
  it then: the scan, sell pages, Get now.
- **`saveFeatures(fields, userId)`**: normalize, refuse a box whose state is `cannot` (1b.12), then
  `Remote.saveFeatures`.

**6.4 `bg/alerts.js`:**

- **`sectorsOpen`**: recipients = `SK.features.running(…, 'sectorsOpen', …)` (not every member).
- **`health`**: recipients = open-request holders ∪ `running('scanFailing')`, minus `skip`.
- **`summary`**: daily only. After the request blocks, add an event line (`summaryLine`) for each
  event where the user's `inSummary` is running, under that event's block if it has one. A user
  with no requests but such events gets them instead of "No open requests.".
- **`lastSale(sale)`** (new):
  1. The event = `sale.eventKey`, else `SK.viagogo.eventOfVg`.
  2. Recipients = `running('lastSale')`.
  3. Each one is claimed with `once:lastsale:<sale id>:<user>`, then `Notify.send('lastSale', …)`,
     with the click opening the viagogo event page.
- **`market(ev, scan, prev)`** (new): called after a store (6.5). For each user with `vgSales`
  running, `marketMoves`, and `sold ≥ vgSalesMin` sends `vgSales`. For each user with `vgPrice`
  running, a non-empty `moved` against their `vgPricePct` sends `vgPrice`. No claim: only one PC
  stores a given scan.
- **`staleViagogo()`** (new, every 10 min, 6.5):
  1. Gather the viagogo ids of every event where anyone's `vgStale` is running.
  2. `Remote.latestVgScans(ids)`, kept in `meta.vgLatest` for the popup.
  3. For each running tick whose `staleOf` row is new, claim `once:stale:…` (4.8), then
     `Notify.send('vgStale', …)`.

**6.5 `background.js`:**

- **`syncAlarms`**: the sweep map takes events from open requests (as today) **and**
  `SK.features.sweptKeys`, each at `sweepMinutesOf`. Auto-check timers are unchanged (requests
  only).
- **`sweepEvent`**: unchanged, apart from the new rule giving a watched event its minutes.
- **`doTick`**: `if (ticks % 20 === 13) Alerts.staleViagogo()`.
- **`dailySummaries`**: also for users with any running `inSummary`.
- **`saveVgScan` handler**: when `answer` says stored, find the stored scan before it in the
  returned list (`delta.fromId`), then `Alerts.market(ev, msg.scan, prev)` (prev = that list entry's
  `signedIn`, `userId`, `currency`). After a store, refresh `meta.vgLatest` for that id.
- **`buildState`**: each event gets:
  - `features`: `{ mine: { [key]: { ticked, state, text, fix } }, numbers, who: whoLine,
    others: { [key]: [names] } }`;
  - `yours`: an open request or any tick (6.3).

  The state also gets `stale` (2.4, from `meta.vgLatest`) and `sweepLoad` (`loadOf`).
- **Handlers:**
  - `saveFeatures`;
  - `sweepDefault`: `setEventSweepMin(key, null)`;
  - `lastSalePutBack`: `LastSaleScan.setEvent(id, { on: true })` for each left-out id of the event.

**6.6 `bg/commands.js`:** `events` lists ticked events with your request events (6.3), with
`Features: …` after the event's line.

## 7. Extension: UI

- **`ui/components.js` `featuresForm(ctx, { event, onSaved })`** (new), the 2.1 checklist. For each
  box it shows:
  - the box;
  - its number (editable while ticked, 1b.13);
  - the state text;
  - a fix button (Add ticket-site link → the popup's flow; Edit event; Sweep: Default; Put it back);
  - "also on for …".

  The load line goes under Watch seats. It saves on each change through `saveFeatures` and shows the
  database's refusal as it is. It is shared by the popup and the drawer (7.1).
- **Popup (`popup/popup.js`):**
  - `eventBlock`'s ⋯ and `handCard`'s ⋯ get **Features…**, which opens `featuresForm` inline under
    the event;
  - each event block and hand-made card shows its `Features: …` line;
  - `renderEvents`: the top group is `e.total > 0 || e.yours` (ticket-site events with your request
    or a tick); the "events without requests" list leaves out events anyone has ticked;
  - a **Not scanned lately** box on top of the Events tab (2.4), shown when the list has rows.
- **The viagogo drawer (`content/sites/viagogo-event.js`):** when the page belongs to an event
  (`trackedEvent()`), the bar (`bar(t, tracked)`) gets **Features**, which opens `featuresForm` for
  that event in the drawer's panel. A page that belongs to no event shows the existing Create / Add
  bar, as today.
- **Settings → Notifications** lists the four new kinds. They come from `NOTIFY_TYPES`, so check
  that it needs no code.

## 8. App (`seat-tracker-app`, under its own CLAUDE.md and graphify rules)

Run `npm run sync-core` first: it copies `core/features.js` and the changed `core/market.js` and
`core/settings.js`. Check the three-way hash (copy, extension file and manifest equal on LF
content).

- **`scripts/sync-core.mjs`:** `core/features.js` in `FILES` after `core/events.js`. **`src/lib/sk.js`:**
  import it.
- **`src/lib/shapes.js`:**
  - a SPECS entry `eventFeatures` (table `event_features`, `ts: 'updated_at'`, optional; no
    `idCol`: rows are deleted only with their event, and rows whose event is gone are ignored);
  - `toFeatureRow`;
  - `eventFeatures: {}` in `emptyMirror`;
  - `scanFromRow` carries `userId` (it comes from core).
- **`src/lib/model.js` `buildView`:**
  - each event gets `features` and `yours`, as the extension's state (6.5). `scanned` comes from
    `teamOpen` and `sweptKeys`;
  - `v.stale`: for your running `vgStale`, from the newest `m.vgScans` per viagogo id (`staleOf`);
  - `v.sweepLoad`: `loadOf`.
- **`src/lib/actions.js`:**
  - `saveFeatures(eventKey, features, numbers)`: upsert your own row;
  - `sweepDefault(eventKey)`: update the event's `extra.sweepMin` to null, through the existing
    event update;
  - `lastSalePutBack(eventKey)`: the team settings' `lastSaleEvents`, as the extension's
    `setEvent`.
- **`src/routes/FeaturesSheet.svelte`** (new): the 2.1 checklist, the same as `featuresForm`. In
  `App.svelte` it is the sheet kind `'features'`.
- **`src/routes/Event.svelte`:**
  - a **Features** chip in the chip row, next to Sell on viagogo;
  - the `Features: …` line under the event's info;
  - the fix buttons go to Edit event / **Same as a tracked event…**.
- **`src/routes/Now.svelte`:**
  - "your events" = `(e.open > 0 || e.yours) && !e.archived`;
  - a **Not scanned lately** section (2.4) with **Open on viagogo**.
- **Settings → Which alerts:** the four new kinds, from `NOTIFY_TYPES`. Check that it needs no code.
- **`tests/boundary.test.js`:** `event_features` is written only from `lib/actions.js`, and never
  with `.delete(`.
- **README:**
  - Events: **Features**;
  - Now (your events, Not scanned lately);
  - What the app writes (`event_features`, your own row);
  - the pointer to this plan (added with this plan, 11.3).

## 9. Docs

- **Extension `README.md`:**
  - Events: a **Features** part (2.1–2.6, short);
  - The team table: "Features per event: each person's own, read by the team";
  - Notifications: the four new kinds, and "Sectors on sale" and "Scan failing" now going by
    ticks;
  - viagogo last sales: the push;
  - The viagogo event drawer: Features in the bar;
  - The popup: Not scanned lately, Features…;
  - Tests and Files rows.
- **`NOTIFICATIONS.md`:** the four new kinds (when, example, timeline). Sectors on sale and Scan
  failing: who gets them now.
- **`COMMANDS.md`:** `events` shows ticked events.
- **`help/`** and `core/help.js`: the checklist.
- **`TODO.md`:** a new parked idea, **viagogo listings map** (3.4). Its build steps:
  1. a "Market" mode on the app's map, from the event's newest stored scan;
  2. colour each section by its cheapest price;
  3. label it with its listings count;
  4. tap a section for its listings, with the vgview filters;
  5. the same map in the drawer later.

  Also refresh the stale **Team prices on viagogo events that are not tracked** entry: phase 2 of
  events and venues pairs viagogo links exactly.
- **App `README.md`**: as section 8.

## 10. Tests

**10.1 Extension unit (`node --test tests/*.test.js`), `tests/features.test.js` (new):**

- `normalize` (unknown keys dropped, numbers clamped, defaults);
- `stateOf` in each state, in the order of 2.3, one case each:
  - no site / no link;
  - over, cancelled, postponed running;
  - archived;
  - sweep Off;
  - every link left out, and one of two left out;
  - waiting with nothing scanning;
  - waiting with Summary not Daily;
  - running;
- `running` (paused by archive, ended, team off);
- `sweptKeys`;
- `sweepMinutes`:
  - hand-made;
  - own value, own Off;
  - eBileta by default;
  - eFinity and Posttick only when watched;
- `loadOf` (the 2.6 counts and sentence);
- `staleOf`:
  - missing;
  - 2 h 59 min against 3 h;
  - two links, one stale;
- `marketMoves`:
  - sold from gone and fewer;
  - no delta;
  - the same viewer signed out, signed in by the same person;
  - signed in by two people (no move);
  - another currency;
  - a section that came or went (10.1);
  - 9.9% against 10%;
- `summaryLine`, `whoLine`, the push texts.

**10.2 Extension unit, existing files:**

- `market.test.js`: `scanSummary` gives `min: [a, b]` only for sections in both scans;
- service-worker tests:
  - a watched event with no request gets a sweep alarm on every site, and none once ended, archived
    or swept Off;
  - "Sectors on sale" only to tickers;
  - "Scan failing" to request holders and tickers;
  - the daily summary line;
  - a new last sale pushes tickers once (a second PC's claim loses), and an old one pushes nobody;
  - a stored scan pushes `vgSales` / `vgPrice` by each person's numbers;
  - the stale push once per period;
  - `saveFeatures` refuses ticking a `cannot` box.

**10.3 Extension DB (`node tests/db/schema.test.mjs`):**

- the table and its trigger (keys, booleans, number limits, `bad_number:`);
- RLS: user B reads A's row but can't insert, update or delete it;
- the switch-over pre-ticks members × upcoming ticket-site events once, and a second run after an
  untick ticks nothing;
- `merge_into_site_event`: a row moves; two rows of one person are put together (union, lower
  numbers);
- `delete_event` with ticks on it (not blocked; rows gone);
- `vg_scan_latest`;
- `sync_status` counts the table;
- the trigger's key list equals `core/features.js` `FEATURES`.

**10.4 Extension browser:**

- `tests/browser/popup.mjs`:
  - Features… on a ticket-site event and on a hand-made one (greyed seats boxes with their reason);
  - ticking sends `saveFeatures`;
  - the load line;
  - Sweep: Default and Put it back;
  - the Features line;
  - a ticked event in the top group;
  - Not scanned lately;
- `tests/browser/viagogo-event.mjs`: Features in the bar opens the checklist on a page that
  belongs to an event, and isn't there on one that doesn't.

**10.5 App (`npm test`):**

- `model.test.js`: `features` and `yours` on events, `v.stale`, Now's your events;
- `boundary.test.js` as in section 8;
- a `vgview` or `sync` test for `userId` on stored scans.

## 11. Release (the owner's steps, in order)

1. Run `supabase/schema.sql` in Supabase **before any PC updates**. It is the same 7.15.0 run as
   events and venues and selling for others: one run covers all of them. The switch-over (5.3)
   happens on the run that first creates `event_features`.
2. Extension **7.15.0**, core **3.7.0** (folded, 9.4: no new numbers). `./release.sh`, upload to the
   Chrome Web Store. **No new permission.**
3. Require 7.15.0 once it is live (Updates → Require), as the events and venues plan already says.
4. Deploy the app (`npm run sync-core`, `npm test`, push).
5. Tell the team: "Sectors on sale" now goes by the Features box. It is ticked for everyone on the
   events that exist today; tick it on new events where you want it.

## 12. Order of work

1. **`supabase/schema.sql` and the DB test** (section 4, 10.3), until the PGlite test passes.
2. **Extension `core/`:** `core/features.js`, then `core/market.js`, `core/settings.js` and
   `core/help.js`, with unit tests.
3. **Extension `bg/` and `background.js`** (section 6), then **`ui/components.js`, the popup and the
   drawer** (section 7), with the service-worker and browser tests.
4. **App: `npm run sync-core`.** Check the three-way hash.
5. **App `lib/`, then routes** (section 8), with `npm test`.
6. **Docs in both repos** (section 9), TODO.md included.
7. **The owner:** section 11, and the commits.

Ask the owner before starting, and before each repo's changes, as both CLAUDE.md files require.

## 13. Points to watch

1. **Built in parallel:** selling for others (phase 1 built, phase 2 transfers) edits `schema.sql`
   (`touch` loop, `sync_status`), `core/sales.js`, `core/whose.js`, the app's `FILES`. Read the
   current file before each edit and add, never replace lists.
2. **eFinity and Posttick have never been swept by default.** A watched Posttick event costs 2–3
   requests per sector per sweep. The load line shows it. The 0.8 s queue and the scan lease keep
   it polite. Watch the first watched Posttick event's health.
3. **"Sectors on sale" changes for everyone** (2.5). The switch-over covers existing events. Say so
   at release (11.5).
4. **Signed-in display prices** (12.1): a team that stores mostly signed-in scans by different
   people gets few price pushes. That is by design. Signed-out scans compare across everyone.
5. **Stale pushes need someone to open the page.** The drawer's own rules still decide whether it
   scans (this PC's switch, the hourly gate, the bot-check pause). A PC paused by a bot check makes
   no new viagogo traffic because of a reminder.
6. **`vg_scans` list now carries `user_id`.** The team could already see who stored each scan by PC
   name. Nothing private is added.
7. **Old builds** ignore `event_features`. They keep sending "Sectors on sale" to everyone until they
   run 7.15.0, which the required version (11.3) ends.
