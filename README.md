# Seat Tracker

One Chrome extension (Manifest V3, plain JavaScript, no build step) that tracks client ticket
requests and real seat availability on **eBileta** (Albania and Kosovo), **eFinity** and **Posttick**, and tells you on
your desktop and phone the moment a request can — or can no longer — be filled.

It replaces the three separate trackers. **It reads the sites and nothing more**, with two exceptions
you start yourself. On eBileta it can hold seats in the site's own cart when you click a seat or
press **Reserve**. Even then it never logs in, never pays and never submits anything — you finish on
eBileta. Off by default, per PC: Settings → On-site panels → *Let Seat Tracker select seats*. See
[Holding seats on eBileta](#holding-seats-on-ebileta). On viagogo it only reads pages and clicks
"Show more", with one exception you start yourself: **Update price** on a Price watch alert edits that
one listing's price, through the same guarded file, and nothing else. See [Price watch](#price-watch).

A small team shares it. Events and their scans are **shared**; requests, alerts and topics stay
**yours**. Whichever PC is online scans an event once, and everyone's requests are judged from that
same scan — see [The team](#the-team).

| Guide | What's in it |
|---|---|
| **?** buttons in the extension | a short explanation of every setting, next to the setting |
| [NOTIFICATIONS.md](NOTIFICATIONS.md) | every notification, when it fires, examples and timelines |
| [COMMANDS.md](COMMANDS.md) | every phone command with a link |
| [SHORTCUTS.md](SHORTCUTS.md) | building an iPhone Shortcut that sends the commands |
| [the app's README](../seat-tracker-app/README.md) | the phone app: the same data, on the phone |

---

## Install

Seat Tracker comes from the **Chrome Web Store**.

1. Open the Seat Tracker link the team shares (anyone signed in can copy it: popup → **Updates** →
   **Copy link**), and press **Add to Chrome**.
2. Pin it to the toolbar.
3. **Sign in** with your team email and password. Until you do, the popup shows only the sign-in card
   and the toolbar icon shows **!**.

Repeat on every PC. The same person may be signed in on several PCs at once.

**Settings → Account** lists every PC that ever signed in, with who uses it and when it last ran.
Old ones can be taken off: **×** on one, or **Remove N not seen for 30 days**. This PC and PCs online
now always stay. A PC taken off that is still in use simply comes back the next time it runs.
Taking a PC off also clears the events it was picked to scan (see
[Scheduled listing scans](#scheduled-listing-scans)): the team's PCs scan them again.

### Moving from the unpacked copy to the Store one

Chrome sees the Store copy as a **new extension**, so on each PC that ran Seat Tracker from a folder:

1. Install it from the Store and sign in, as above. Everything the team shares, and your requests,
   alerts, topics and settings, come back from Supabase by themselves.
2. Set this PC's own settings again: the PC name, theme, sidebar and panels, list order, **Let Seat
   Tracker select seats**, its desktop notifications, the last-sales scan switch and **Take part in
   scheduled listing scans** (Settings → On-site panels).
3. Remove the old copy at `chrome://extensions` (**Remove**). Keeping both means every alert twice.
4. Settings → Account: take the old copy's PC off the list (×) once it is gone.

### Updating to a new version

Chrome updates a copy from the Store **by itself**, within a few hours of a new version being
published. To make every PC run a version sooner, and stop the ones that don't:

1. On a PC that already runs that version from the Store (press **Update now** in **Updates** if it
   doesn't yet), open **Updates → Require a version**, add an optional note and press **Require X on
   every PC**. Only a copy from the Store can do this, and only for the version it runs, so the Store
   is known to have it.
2. Every signed-in PC sees it within a minute. A copy from the Store asks Chrome for the new version
   at once and **restarts into it by itself** (at the start of its next sync, so nothing is cut off
   half done). The popup's bar and **Update now** are there if it hasn't yet.
3. A copy loaded unpacked can't be updated by Chrome: it is told, once a day, to install Seat Tracker
   from the Store (**Open the Store page**).

**Updates** also lists every PC with the version it runs ("not updated" when it is behind, "stopped
until updated" once the required version counts). **Copy link** gives Seat Tracker's Store page, for
someone who doesn't have it yet; **Take it back** stops requiring the version.

**Every required version counts after 10 minutes** (time for every PC online to fetch it), and a PC on
an older version is then refused by the database: nothing it does counts any more (no scans, no
alerts, no double-sale alarm, no phone commands, nothing saved) until it runs the new version. Each PC
says which version it runs on every request, so this works on PCs that were never told about it:

- **From 7.13.3 on**, the PC shows an **Update required** screen in the popup and in every sidebar
  (the version needed, this one, **Update now** or **Open the Store page**, **Check again**), a red
  `UPD` badge, and one desktop notification. Once it runs the new version, it carries on by itself.
- **Older PCs** (7.13.2 and before) don't know about it. Their popup shows *Syncing failed* with the
  database's own words: *Seat Tracker on this PC (an older version) is out of date: the team requires
  7.14.0 or newer. Get it from the Chrome Web Store: <link>…* After two failed syncs they also show a
  "connection lost" notification, which really means this.

The phone app is never stopped. If a required version can't be installed, **Take it back** from a PC
that is up to date, or run `update public.team_settings set data = data - 'update';` in Supabase.

### What's new

Every released version of the extension and the phone app, newest first, in one list: each change
marked **Extension**, **App**, **Both** or **Database**, with who made it, and under a version the
bugs and ideas from the app's Notes marked fixed in it (a personal note never shows). It is in the
popup's **Updates** section (the newest version and **All changes**) and at the top of the help page
(`help/help.html#whats-new`), with All / Extension / App. The list comes from the team's database
(each copy sends its own changelog there once per version, the `changelog` table in
`supabase/schema.sql`) together with the changelog this copy ships with, so it shows offline too.

After Chrome updates Seat Tracker, the popup says **Updated to 7.18.0** once, with **What's new**;
**×** (Don't show again) hides it until the next version. A new install says nothing.

### Releasing a new version

Branches never change the version. Every change adds a note to `changes/` instead
(`changes/<who>-<short-name>.md`: `type` feature or fix, `where` extension, app, both or database,
`by`, then one to three plain sentences about what someone using Seat Tracker sees). The tests fail
on a branch that changes the extension without one; the rules are in [CLAUDE.md](CLAUDE.md).

1. If the release changes the database: run `supabase/schema.sql` in Supabase first (see below),
   **before** the PCs update and before the app is published. Running it twice is harmless.
2. If a shared `core/` file changed, raise `version` in `core/config.js` (the shared code's own
   number, shown in the app's Settings) and run `npm run sync-core` in the app.
3. On `main`, with every branch merged: `./release.sh` (Git Bash on Windows). It refuses on any other
   branch or with uncommitted changes outside `changes/`. The notes pick the version (any feature:
   the next minor, only fixes: the next patch; `./release.sh --major` by hand), it goes into
   `manifest.json`, the version's entry goes on top of `core/changelog.js` (never edit it by hand),
   the notes are deleted, and it commits **Release X** and tags `vX`. Then it checks the package and
   builds `seat-tracker.zip` with only what the extension runs, `manifest.json` at its root. Push
   `main` and the tag. `./release.sh --zip-only` builds the zip of the current version again.
4. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) → Seat
   Tracker → **Package → Upload new package** → `seat-tracker.zip` → **Submit for review**. Review
   usually takes from a few hours to a few days.
5. Once it is published: **Update now** on your PC, then **Require** it if every PC must have it.

What the Store listing needs (description, permission reasons, privacy answers) is in
[docs/webstore.md](docs/webstore.md); the privacy policy is [PRIVACY.md](PRIVACY.md).

**Developing:** `chrome://extensions` → **Developer mode** → **Load unpacked** → this folder. That
copy is a separate extension from the Store one (its own sign-in and PC), Chrome never updates it,
and it can't require a version. Turn the Store copy off while you test, or every alert comes twice.

### Preparing the shared database (once, for the whole team)

1. In the Supabase project: **SQL Editor** → paste `supabase/schema.sql` → **Run**. Running it again
   later is safe; it only creates what is missing.
2. **Authentication → Providers → Email** → turn **"Allow new users to sign up" OFF**.
3. **Authentication → Users → Add user** for each member (email + password, auto-confirm).
4. Copy `supabase/team.example.sql` to `supabase/team.sql`, put those same emails in it, and run it
   after `schema.sql` (and again whenever someone joins). Nobody outside that list can read or write
   anything. `team.sql` stays off GitHub (it is in `.gitignore`), so the team's emails are never
   published; running `schema.sql` again never removes a member.

The project URL and the **publishable** key are built into `core/config.js`. That key is public by
design — on its own it opens nothing, because every table is behind the members list. The secret /
service_role key and the database password never belong in the extension.

### Tickets in the database

A lot made in the app from its ticket PDF keeps every ticket on its own. The extension shows none of
this (it has no tickets screen); it only keeps viagogo's **Seats** on each sale it reads, so the app
can tell which tickets a sale took. What `schema.sql` holds for it, all of it **yours alone**, like
purchases:

| | |
|---|---|
| `tickets` | one per page of a PDF: its lot, page, sector as printed, row, seat, ticket number (once per person), its lot's face value, when the event is, the viagogo sale that took it, and where its PDF is. Your PCs read yours (and `listing_tickets`) for the alerts about your tickets |
| `listing_tickets` | which tickets a listing holds; kept once the listing ends, as history |
| `purchases.frozen` | the lots there were when tickets came: they stay counted, read-only (set once, never again), but for their Spent |
| `purchases.spent_all`, `spent_auto` | what the bank charged for the lot, in lek; auto (its total paid at the rate of the day it was bought) until typed |
| `purchases.price`, `fees` | the lot's face value (one ticket, one for the lot) and the order's fees (all of them, the whole lot, never below 0), both in its currency: the total paid is price × tickets + fees, and a ticket costs that ÷ tickets. A lot from before the fees keeps its price as its face value, with none. Shared and held lots show both; a transfer of part of a lot takes its share of the fees, like Spent |
| `reservations`, `tickets.reservation_id` | a buyer viagogo is still checking, marked by hand on a listing: how many tickets, their seats, when you confirmed it; and the tickets picked for it. Confirming joins it to its sale when that is read and is the only sale it can be (`confirm_reservation`, and a trigger on new sales); otherwise it waits, or the app asks which. Cancelling deletes it |
| `tickets.delivery`, `received_at` | how a ticket comes, `pdf` (it has come once its PDF is attached) or `mobile` (a mobile transfer: once you say so in the app), and when it came. A lot bought without its PDF has its tickets from the start, with no file |
| `tickets.status_pin`, `pinned_over` | a ticket's status set by hand in the app, and the worked-out one it was set over; the pin is cleared once the facts change. Only the 10 statuses below are accepted |
| `deposits`, `deposit_sales` | viagogo payouts that reached your bank, in both currencies with the bank's rate (worked out by the database), and the sales each paid: one currency per deposit, a sale in one deposit at most |
| `listings.market`, `sales.market` | `viagogo` or `stubhub`: read by a PC on [StubHub's My listings and My sales pages](#stubhub-my-listings-and-my-sales), or typed in the app (`seen_by = 'app'`), IDs `sh:<StubHub's listing / order number>` either way, so a read takes over the typed one; the database holds `sh:` IDs to StubHub, and a StubHub sale to a StubHub listing. The team's prices are viagogo's and the StubHub listings a PC read (one only typed is not: nobody reads it again). A read StubHub listing is cleaned up 120 days after it was last seen; a typed one: an active one never, an ended one 120 days after it ended |
| `listings.sh_event_id`, `sales.sh_event_id` | StubHub's event number, as My listings and My sales give it: the event is the one whose StubHub link names it, and **Link and save** moves them with that link ('' when typed, and on viagogo's) |
| `sales.seats` | viagogo's Seats on the sale (`1-4`) |
| Storage bucket `tickets` | private, one PDF per ticket under `<your id>/`, only you can read or write your folder (and your partners read the PDFs of shared tickets); the app deletes a PDF 7 days after its event |
| `shares`, `tickets.share_id`, `tickets.sold_at` | **shared tickets**: teammates who bought together. One share per lot: the buyer and the others (`members`, the buyer first, each with how many of the shared tickets are theirs), made and changed only by the buyer in the app (`save_share`, `drop_share`), locked once one of them sold. `sold_at`: when a sale took a ticket (set by the database), the order sold tickets are shared out in |
| `shared_lots`, `shared_tickets`, `shared_links`, `shared_listings`, `shared_sales`, `shared_reservations` | read-only views: the partners' part of what is shared with you (their lot without its account or notes; their listings and sales of shared tickets, a sale with only its own share of the deposit that paid it, `banked_all`). Written only through `share_sell`, `share_reserve`, `share_unlink`, `share_sold_elsewhere`, `share_drop_elsewhere`, which check you are in the share |

### Events and venues in the database

An event no longer needs a ticket site (2026-12-04, [the plan](docs/plans/events-venues.md)). What
`schema.sql` holds for it, **shared by the team**:

| | |
|---|---|
| `venues` | the team's venues: name, city, country, time zone (default Europe/Tirane), type (stadium, arena, theatre, club, other), capacity, other spellings (how sites write the name), its drawn map (`map_id`: a row of `venue_maps`, below), its sections (`[{ code, name }]`) and notes. The same name in the same city is refused (`venue_taken:`). Filled on the first run with every venue an event already named; each drawn venue's own SQL file in `supabase/maps/` adds it, with its sections (below). The team's **Wembley Stadium** is filled from StubHub's own map of it whenever schema.sql runs, only where still empty: the app's drawing, London time (while the zone is still the default), the 148 blocks (101–144, 201–252, 501–552) each with its stand (StubHub's zone: Longside or Shortside Lower or Upper, Club Level), StubHub's names mapped to the blocks ("Longside Lower 101" is 101, "Club Level" the whole stand; "Away Fan Section" is left to the team) and StubHub's layout with its 154 section IDs. The team's **Sphere at The Venetian Resort** (Las Vegas) is filled the same way from StubHub's map of each show there: the app's drawing, Las Vegas time, "Sphere" (as stubhub.ie writes it) as its other spelling, the sections each with its stand (StubHub's zone): every show's seats, 101–110, 201–211, 301–311 and 403–409 (Level 100 to 400), and so far Backstreet Boys' floor, GA ("Floor General Admission") and Riser A and B; StubHub's names mapped to them ("Section 101" is 101) and the show's layout with its section IDs. Another show is one more entry in schema.sql: its new floor joins the venue, and a section the team took out of a stand is not brought back. The team's **The O2** (London) is filled the same way from StubHub's and viagogo's maps of it for Chase Atlantic (13 May 2027): the app's drawing, London time, "The O2" and "The O2 Arena" (as viagogo and StubHub write it) as its other spellings, the 71 sections of StubHub's standing layout each with its stand: the standing floor FS (Floor), 101–118 (Lower), 401–422 (Upper) and 30 hospitality sections under StubHub's names, such as Deck 106 or Suite 201 (Premium); StubHub's names mapped to them ("Lower 101" is 101), viagogo's lounges too ("L110" is Lounge 110; its numbers, decks and terraces map by themselves), and both sites' layouts with their section IDs. These fills live in `supabase/maps/wembley.sql`, `sphere.sql` and `the-o2.sql` now. A venue an event is at cannot be deleted |
| `events.site`, `site_id` | `null` for an event made with **New event** (key `ev:<id>`); both set for a ticket-site event, as before |
| `events.venue_id`, `starts_on`, `starts_time` | the venue, and the local day and time there (no time: TBA). A ticket-site event gets them by itself, from the site's venue and date text, while that slot is free |
| `events.kind`, `details`, `title_auto` | the type (football, basketball, other sport, concert, festival, theatre / comedy, other), its own fields (home and away team, competition; artist, tour; lineup), and whether the title is built from them |
| `events.status`, `links`, `ticket_url`, `face_currency`, `notes` | scheduled, postponed or cancelled; the viagogo and StubHub event pages it is sold on (`[{ market, id, url }]`); the page its tickets are sold on first; what its face value is printed in |
| `events.image_url` | the event's picture: any picture's web address, shown as it is in the app's Events grid and on its page (never copied); empty = the type's own art. Set from the app only; a PC's Edit event leaves it as it is |
| `purchases.bought_from` | where a lot was bought: Ticketmaster, Eventim, AXS, See Tickets, eBileta, eFinity, Posttick, Official site, or a name typed for Other |
| `delete_event(key)` | the only way to delete an event: refused while anyone on the team has an open request, a lot, a listing or a sale on it, and says what and whose (`in_use`) |

The database refuses, with words the extension and the app show as they are: a viagogo event already
on another event (`link_taken:`), a second event at the same venue, day and time (two with no time
on the same day count as the same; a cancelled one doesn't count; `slot_taken:`), a hand-made event
with no title, day or venue, a link that is not a viagogo or StubHub event page, and a request on an
event with no ticket site (`no_site:`). A lot keeps its event: an event with lots cannot be deleted,
even by an older build. Run `schema.sql` in Supabase **before any PC updates to 7.15.0**.

**viagogo links pair exactly** (phase 2 of [the plan](docs/plans/events-venues.md), same release). A
viagogo event belongs to the one event whose `links` hold its number (the database keeps it to
one). What `schema.sql` adds for it:

| | |
|---|---|
| filling the links, once | every event with no links gets the viagogo events its listings, sales, last sales and stored scans are on. A viagogo event found on two events goes on neither: the query below lists them, to add by hand. Safe to run again |
| `link_event_items(key, apply, purchases, ids)` | what carries an event's viagogo events but sits elsewhere: everyone's lots, listings and sales, the team's last sales, stored scans and days. Dry run (`ids`: the numbers the form has) or `apply` (moves it all in one step: a lot's sector from its section text, matched to the event's sectors or venue sections; a listing's, sale's or last sale's sector read again). A listing a request on another event holds stays with its request, and so do its sales. `purchases`: the caller's own lots to move too. Members only |
| `event_of_vg(id)` | the event a viagogo event belongs to; `save_vg_scan` stores a scan on it, whatever the PC sent |

The viagogo events found on two events (after running `schema.sql`), to add to the right one by hand:

```sql
with found as (
  select event_key k, vg_event_id id from public.listings where event_key is not null and vg_event_id ~ '^\d{5,}$'
  union select event_key, vg_event_id from public.sales where event_key is not null and vg_event_id ~ '^\d{5,}$'
  union select event_key, vg_event_id from public.vg_last_sales where event_key is not null and vg_event_id ~ '^\d{5,}$'
  union select event_key, vg_event_id from public.vg_scans where event_key is not null and vg_event_id ~ '^\d{5,}$')
select id, array_agg(distinct k) events from found group by id having count(distinct k) > 1
   and not exists (select 1 from public.events e where e.links @> jsonb_build_array(jsonb_build_object('market', 'viagogo', 'id', id)));
```

**A ticket site on a hand-made event** (phase 3 of [the plan](docs/plans/events-venues.md), same
release): `merge_into_site_event(from, into, dry)`, members only. `from` must be a hand-made event
and `into` a ticket-site event a PC has added. In one step:

- the site event gets what it lacks from the hand-made one: venue, type and its fields, local day
  and time (left as they were if they would clash with a third event), status (while its own is
  Scheduled), original ticket link and currency. Notes and links are put together. The title
  stays the site's;
- everyone's lots (with their tickets), listings, sales, the price list, last sales, stored scans
  and days, and alerts move onto it. So do each person's "archived" mark and the team's buy limit
  for the event;
- a sector that was a venue section code becomes the site's sector with the same code, else the
  one its text names, else none (the text is kept). A price with no such sector, or one the site
  event has already, is dropped;
- the site event takes the hand-made event's #number when it has no requests, lots, listings or
  sales of its own. The two numbers swap, so neither is given out again;
- the hand-made event is deleted.

`dry` says what it would do (the number, what moves) and changes nothing: the question before
**Merge**. A refusal comes back as `{ merged: false, reason }` (`gone`, `same`, `not_hand_made`,
`no_site`).

**Ticket statuses** are worked out, never stored, by `core/stages.js` (the app uses the same file, so
PC and phone always agree): Awaiting tickets and Ready to list (together: **Purchased**), Listed,
Reserved, Sold, Awaiting payout (3 hours after the event starts, viagogo has not paid), Paid out (the
sale's status is **Complete**), Done (the sale is in a deposit), Sold elsewhere and Unsold. The app
shows them; see [the app's Ticket statuses](../seat-tracker-app/README.md#ticket-statuses).

The database itself refuses a ticket on two active listings of the **same** market by the same person
(viagogo and StubHub at once is fine, and so is a shared ticket on two partners' listings of one
market), more unsold tickets on an active listing than it lists, a ticket on someone else's lot or a
frozen one (unless it is shared with you), and a sale that is not yours or a partner's. Rerun
`schema.sql` in Supabase **before the app with tickets is published** (the app says so until then).

---

### Venue maps in the database

The app's venue drawings are data, not code (2026-12-23, [the plan](docs/plans/venue-maps.md)): a new
venue's map reaches every phone when its SQL runs in Supabase, with no app deploy or Store upload.

| | |
|---|---|
| `venue_maps` | one row per drawing: `id`, `name`, `drawing` (the JSON), who changed it and when. Members read it, only team admins write it (`members.role` = `admin`, `is_admin()`); the SQL editor writes it anyway. The app syncs it into its offline copy (`sync_status` stamp `maps`) |
| `check_venue_map()` | refuses a drawing the app couldn't draw: no viewBox of 4 numbers, no sections, a section with no code or a bad shape (a rect or grid without x, y, w, h; a poly under 3 points; a grid whose cells aren't cols × rows), a bad outline or label, an `id` that isn't the row's |
| `venue_seeds` | which venues a maps file has added once, so a venue deleted on purpose isn't brought back when the file runs again |
| `supabase/maps/<id>.json` | the drawing, written by hand or by `scripts/seatsio-map.mjs` (it doesn't run in the extension) |
| `supabase/maps/<id>.sql` | one file to paste in Supabase's SQL editor: the drawing (made from the JSON by `node scripts/map-sql.mjs <id>`) and the venue's own SQL. Safe to run again; a redraw overwrites the row |

Adding a venue, from a PC or a phone: [docs/maps.md](docs/maps.md), or the `/add-venue <link>` skill
(`.claude/skills/add-venue/`). On a phone, a team PC reads the event page for it through the
[`track` command](COMMANDS.md#track), as posttick lets only a real browser in. `node scripts/map-sql.mjs --check`
says whether every .sql file holds its JSON; `node scripts/map-pull.mjs` brings drawings changed in
Supabase back into the files. Run order: `schema.sql`, then the maps files (`node scripts/map-sql.mjs --all <file>`
makes them one file), then publish the app.

## The team

Everyone signs in with their own account. What that changes:

| Shared by everyone | Yours alone | This PC only |
|---|---|---|
| events (both kinds), their sectors, titles, venues, links | your requests and their numbers (`#1` starts again per person) | theme (light / dark) |
| every scan and its seats | your alerts, mute and quiet hours | sidebar push / overlay |
| event numbers `[1]`, `[2]` | your ntfy and shortcuts topics | on-site panels and badges |
| auto-check intervals, listing scan intervals and scopes (the team's and each event's) | your defaults for new requests | the PC's name |
| viagogo sell prices per section, exchange rates | your viagogo listings, payouts and profits, your minimum profit per request and listing | |
| viagogo's "just sold" sales (last sales) | your viagogo sales and their profit | |
| the price list per sector, buy limits per site and event | your buying accounts, purchases (with the payout you expect from each), their tickets and PDFs, your deposits | |
| the required version (Updates) | | taking part in scheduled viagogo listing scans (on/off) |
| stored viagogo and StubHub event scans (`vg_scans`, `market` says whose), their daily records (`vg_scan_days`) and which pages are on the schedule (`vg_scan_enrolled`) | | StubHub turned on, and taking part in scheduled StubHub listing scans (on/off) |
| the platforms' section layouts (`platform_layouts`, `platform_event_layouts`) | | |
| who ticked which Features on each event (read by the team) | your own Features ticks and their numbers | |

**Requests are judged one by one, never added up.** If you want 5 seats in E105 and someone else
wants 6 there, each is evaluated against the same scan on its own — never as 11.

**One PC scans, everyone benefits.** Before scanning an event a PC takes a short lease on it, so two
PCs never scan the same event at the same time. Pressing **Scan** (or sending `scan`) always reads the
site again and counts as that event's auto-check on every PC, so the next one comes a full interval
later. Adding or editing a request reuses a scan that is still fresh instead of touching the site. If
the PC holding the lease starts failing, it drops the lease and another PC takes over.

**Alerts are per person.** An alert about your request goes to your ntfy topic and appears on the PCs
where you are signed in — once each, whichever PC ran the scan. Other people's requests never alert
you and are not listed for you; the popup only tells you an event has *someone's* open requests, so
you don't delete it by accident. The one exception is viagogo's price step: it shows who on the team has
how many tickets in the section you are listing, and at what price — never their client, buy price or payout.

**Selling for someone else.** You can sell tickets that are not yours: a teammate's, or someone's
outside the team (by name). In the app, mark a lot, a ticket, a listing or a sale as theirs (**Whose
tickets** on a lot, **Whose** on a ticket, and on a listing only for the tickets no lot covers). A
ticket's own mark comes first, then its lot's, then the sale's or the listing's; with none it is yours.

| | What it changes |
|---|---|
| Your totals | their part leaves everything you count: profit, sold, spent, the pipeline, Inventory, Spent by seller and your bank (`+ 2 for others` says how many). A sale with your tickets and theirs counts your share |
| Your bank | a deposit says `of which 18,000 L is Ana's · to pass on` until a **handover** (Money → Bank → **Hand over**) records what you passed on, less a fee you keep. A sale all theirs is **To pass on** until then |
| The teammate | sees those lots, tickets, listings and sales in the app, read-only and marked *sold by you*, counted as theirs; the money is **With Sam** until handed over, then in their bank. **They gave it to me** records it when you forget |
| Someone outside the team | sees nothing: their money is left out of your totals, owed by name |

The extension shows it too: a listing or sale holding someone else's tickets says **for Ana** and its
totals count your share. Nobody is told an amount: the teammate hears *which event*, never a price.

**Handing tickets to a teammate for good (Transfer).** When a teammate should own tickets you bought
(they sell them, they keep the money), open the lot in the app and tap **Transfer → to a teammate**:
pick who, and the tickets (a lot with no tickets yet: how many). Only free tickets go: not sold,
reserved, shared, sold elsewhere, nor on a listing that is up (take them off first, or sell them for
the teammate instead). Never a frozen lot or a shared one, and one offer per lot at a time.

| | What happens |
|---|---|
| While it waits | the lot says *waiting for Ana*; you can change the offer or **Take back** (they are not told) |
| The teammate | gets a message (*which event and how many tickets*, never an amount) and an Inbox card: **Accept** with one of their own buying accounts, or **Decline** (you are told) |
| Accepted | the whole lot becomes theirs; part of a lot becomes a new lot of theirs with its face value and its share of Spent and of the fees (each × tickets ÷ the lot's size), and yours keeps the rest. The order number goes with it; your notes stay with you. It leaves your totals and enters theirs, on every PC and phone |
| The PDFs | follow the tickets: their app moves each into their own folder; until then they can open it where it is |

**Account** (in the popup) shows your display name, this PC's name and the other PCs signed in with
their last-seen time, plus **Sign out**.

If a session expires and cannot be refreshed, that PC signs out, shows **!** on the icon and tells
whoever is sitting at it. Nothing is lost — sign in again and everything comes back.

**With every PC closed nothing is scanned.** There is no server doing it for you.

---

## How it reads each site

| Site | Source | Scan cost |
|---|---|---|
| **eBileta** | the sector list page, then each sector's seat page (`var posti = [...]`) | 1 request per sector, uses your login |
| **eBileta Kosovo** | `eu.ebileta.al` — the same software as eBileta, read the same way; prices in euro. Its event page (`listaEventiPub.do`) shows the sector list itself and names no event, so an event is known by the `idSM` in its sector links (e.g. `ebileta-ks:1215`) | 1 request per sector, uses your login |
| **eFinity** | one public JSON API with the whole venue as SVG | 1 request for every sector |
| **eFinity · Bar Table** | every `BARSKI STO` article gathered into one sector, a row per table | no extra request — the same response |
| **Posttick** | the event page's seats.io keys + three public seats.io endpoints. Event pages live on two paths: older events on `posttick.com/c/<organiser>/<show>/`, newer ones on `posttick.com/events/c/<organiser>/<show>/` (each a 404 on the other's). Either link tracks the same event; the path it was tracked from is remembered, and the other is tried if the page is not there | 2–3 requests for every sector |

Requests go out **one at a time, at least 0.8 s apart**, whatever asked for them.

**Blocks** are runs of free seats next to each other in a row, found from seat **positions**, never
seat numbers. A taken seat or an aisle (a gap wider than 1.75× the row's usual spacing) ends a block.
eBileta rows are ordered left to right; eFinity and Posttick rows along their own axis (rotated and
curved stands).

**Options** = how many separate groups fit: `floor(block ÷ tickets)` added up over every block.

| Status | Meaning |
|---|---|
| 🟢 OK | fillable |
| 🟠 LOW | fillable, but options ≤ *options warn*, or only one block fits and it has ≤ *tickets + block warn* seats |
| 🔴 SPLIT | enough free seats, but no block fits the group |
| 🔴 SHORT | fewer free seats than tickets |
| 🟣 BOUGHT | you have these tickets: shown in place of the scan's status, no scans, no alerts, no badge. Switched with **Bought** on the request (or on its viagogo listing). A sector or event shows it only when every request there is bought |
| ⚪ NOT SCANNED | no data yet, or a sector without a seat map |

---

## Events

**Read the whole stadium first.** On an event you have not tracked, the sidebar offers **Read the
whole stadium**: it reads every sector on sale, once, and puts the free seats on the map as badges,
so you can see whether a match is worth following before following it. It skips what the site calls
sold out, exactly as Scan all does. The answer stays **on this PC** for an hour and nothing reaches
the team — the shared scans belong to an event, and there is no event yet. Track it to keep the
numbers.

Every event has a permanent number `[1]`, `[2]` … used in phone commands. There are two kinds, in
one list:

- **Ticket-site event**: from an eBileta, eBileta Kosovo, eFinity or Posttick page. Its seats are
  scanned and it takes requests.
- **Hand-made event**: made with **New event**, for anything sold elsewhere (Ticketmaster, a club's
  shop…). It has no ticket site, so it is never scanned and takes no requests; lots, tickets,
  listings, sales, viagogo scans, last sales, the price list and the money work on it like on any
  event. Its sectors are its venue's sections.

**Stage.** Every event has one, worked out from what everyone already sees, never stored:
**Tracked** (it has a ticket site), else **Listed** (a team viagogo listing on it is live; your own
StubHub listing makes it Listed for you), else **Holding** (you have lots or tickets on it: yours only,
the rest of the team does not see it), else **Under review**. **Passed** is set by hand, on the app's
event page or in the viagogo drawer, for the whole team, and only on an event with no ticket site. It
holds until what the whole team sees changes (a team listing appears or goes, or the event gets
tracked; the database drops the pin itself when a team viagogo listing on the event appears or goes,
whichever PC writes it); your own Holding and StubHub listings show over it, for you. The app's Events list groups events by stage
(Under review folded, Passed at its end); search finds the stage's name.

Nothing is added just because you looked at a page. A ticket-site event is added when you:

- press **Track this event** in the sidebar on its page, or
- paste its link into **Add → Request → Track** in the popup, or
- pick it from the **"not tracked yet"** group in the event list (eBileta's own list) and confirm, or
- send `add site=ebileta eid=2160 …` from the phone (`site=ebileta-ks` for eBileta Kosovo).

**New event** (popup **Add → New event**, or the app): type; the type's fields (home and away team
and competition for sports, artist and tour for a concert, lineup for a festival); the title, built
from them until you type one (**Build from fields** turns that back on); the venue (search by name,
city or another spelling, or **+ New venue**); the date (required) and time (empty: time TBA), in the
venue's local time; status; viagogo and StubHub links (paste one, **+ Add another**); the original
ticket link; the face-value currency (a new lot's default currency in the app) and notes. A
hand-made event needs a type, title, date and venue. The form checks as you type, with the
database's own rules: a viagogo event already on another event, or a second event at the same
venue, day and time, is refused; no viagogo link, no StubHub link and an event that is over are only
warned about. **Edit event** (⋯ on a hand-made event) is the same form; on a ticket-site event ⋯ →
**Edit event info** changes everything but the site's title, which viagogo matching and the phone
commands read. Anyone on the team can edit either.

**viagogo links pair exactly.** A listing, sale, last sale or stored scan whose viagogo event is in
an event's viagogo links belongs to that event, with no guessing; guessing (title and date) is left
for events with no viagogo link yet. An event can hold several viagogo events, a viagogo event only
one event. When Save would give an event a viagogo link it did not have, it first asks what already
carries it: "Moving onto #31 Albania vs Serbia: your 2 lots, 3 listings and 1 sale; 4 lots and
listings of teammates; 12 last sales and 3 saved scans. 2 of them were on #12 …". **Link and save**
moves them all at once; **Back** saves nothing. Taking a link away moves nothing back. In the popup's
listings, a group whose viagogo event no event has offers **Make this an event**: New event filled
from it (name, date, viagogo event; "A vs B" goes to home and away).

**A ticket site on a hand-made event.** ⋯ on a hand-made event → **Add ticket-site link**: paste its
eBileta, Posttick or eFinity page and press **Load**. The PC loads the event there (with its
sectors), then asks: "Make #31 Albania vs Italy the eBileta event SHQIPERI - ITALI? Everything on it
stays with it: 3 lots and 1 listing (the whole team's). It keeps #31. Then it can have requests and
seat scans." **Merge** makes them one event: the site's, so every page of the site finds it, with
everything that was on the hand-made one. **Back** merges nothing, and takes away the site event if
it was loaded only for the question and nothing is on it. The event keeps the #number people know,
unless the site event already had requests, lots, listings or sales (then it keeps its own).
The other way round: when a tracked ticket-site event looks like a hand-made one (the same venue on
the same day, or a viagogo event they share), **Same event?** on top of Events asks "Is #12
SHQIPERI - ITALI (eBileta) the same event as #31 Albania vs Italy?" with **Merge…** (the same
question first) and **Keep apart** (remembered on the site event, for the whole team). It asks
until the site event's day is gone by, whichever way the event was added (its page, a pasted link,
the catalog, the phone). In the app: **Same as a tracked event…** on a hand-made event's page.

**Venues** are the team's: name, city, country, time zone (Europe/Tirane unless you say otherwise),
type, capacity, other spellings and notes; sections and the drawn map are edited in the app. The
time zone turns an event's local day and time into a real moment, so a match in Düsseldorf and one
in Tirana sort and count down correctly. The same name in the same city is refused; a similar name is
warned about. A ticket-site event gets its venue by itself, matched from the site's venue text (a
venue nobody has yet is added with the site's spelling and the default time zone), and its day and
time from the site's date, unless another event already holds that venue, day and time.

**Deleting an event** (⋯ → Delete event, the "events without requests" list, or `del event=4`)
works only when nobody on the team has an open request, a lot, a listing or a sale on it; its done
requests, scans and health go with it. Otherwise it says what is there and whose ("Can't delete: 2
lots and 3 listings are on it (Ardit, Ergi)") and offers **Archive**, which hides the event for you
only.

On Posttick a request can take **several prices**: click more than one price chip (`price=65/55` by
phone). Seats at any of the picked prices may sit together; other prices break a block.

**Sector sweep per event.** A scan only reads the sectors somebody has a request in, so a stand
released near the date goes unnoticed. Every **Settings → Scanning → Sector sweep** minutes (30 by
default, eBileta only) one PC reads the untracked sectors too, and tells whoever ticked **Sectors on
sale** on the event (see [Features per event](#features-per-event)) when one that had no free seat
has some. It never reads a sector the site calls **Soldout** — eBileta prints every
sector's availability above the map, so a stand going back on sale is read off that label for
nothing, on every scan. Matches differ, so
it is set per event too: ⋯ → *Sector sweep*, with **Sweep now** for the spot check. A match whose
whole stadium is already on sale can be switched off; one released a floor at a time can be watched
every 5 minutes.

**Auto-check per event.** Settings → Scanning → Auto-check is the default. Any event can have its
own interval — ⋯ on the event in the popup (Default, Off, every 1–60 min), or `set event=1 poll=2` by
phone — so a priority event is checked every minute while a quiet one waits 30. Each event has its
own timer.

### Section names

viagogo (and, later, StubHub) writes a section its own way: "Parkett Links", "Shortside Lower 016",
"Longside Lower". **Each venue has a list of these names**, the team's, saying what each one is on our
map: **one sector**, **several** (a tribune: "Parkett" covering Parkett Links, Mitte and Rechts),
**not mapped** yet, or **Not a section** (parking, a package). An event with no venue has its own
list, and an event can have its own name over the venue's (**Only for this event**).

- **Names come by themselves.** The PC that stores a viagogo scan adds the names it saw: the
  sections with listings, plus every section on viagogo's map. A new name is matched by the usual
  rules when they are certain; otherwise it waits, not mapped. Nothing is removed by itself. Once,
  after the update, one PC (the lease `names`) builds the lists from every stored scan and daily
  record, and `schema.sql` copies the sectors people had already picked for viagogo sections.
- **The list comes first.** A listing, sale or last sale whose section is in the list takes its sector
  from it, before any other rule; a sector picked by hand on this PC comes before the list in the
  drawer's Face value tab. Picking a sector for a listing (**Sector?** on the listings page) puts the
  name in the list as picked, for everyone. A name over several sectors is a **tribune**: its
  listings belong to no one sector, and the app draws them on the group.
- **Mapping** is for anyone: the drawer's **Sections** tab or the event's Sectors tab in the app.
  Pick one sector, several, or **Not a section**; **Accept** takes the suggestion ("Parkett" → its
  three); a name can be deleted (a later scan brings it back, not mapped). Saving reads again, in the
  database, every saved listing, sale and last sale with that name on the venue's events, everyone's.
- **"3 viagogo names not mapped"** shows on the drawer's bar and the event's page until they are.
- **No sectors anywhere** (a hand-made event at a venue with no sections, so no drawing): **Use these
  as the venue's sections** turns the names into the venue's sections, after asking, by their
  [short names](#short-sector-names).

### Short sector names

The marketplaces write a section with words that only say "this is a sector": "Section 101", "Block
A", "Floor General Admission". Every platform section name also has a **short name**, only the part
that tells it apart:

| The platform's name | Short name |
|---|---|
| Section 101, Sector 101, Sec 101, Sect. 101 | 101 |
| Block A, Blok A, Blk A · Block E106 | A · E106 |
| Sector VIP A | VIP A |
| General Admission, Floor General Admission, GA Floor, Floor GA … | GA |
| Floor Standing, Standing, Pitch Standing … | FS |
| Unreserved Seating, General Admission Seated | US |
| N101, TRIBUNA E206 (eBileta's own sectors) | never touched |

- **The rule.** The words in front are taken off, as many as there are: section, sector, sektor,
  sektori, block, blok, tribune, tribuna, tribina, stand, zone, zona, area, and sec, sect, blk, sez.
  Only whole words count ("Sectional", "Standing" stay), only at the start ("Lower Section 101"
  stays), and a name that is only the word stays. Then a fixed list renames to GA, FS and US. The
  rule is `SK.names.shortOf` (`core/names.js`, also `SK.layouts.shortOf`) and `section_short()` in
  `schema.sql`, held together by one list of cases (`tests/fixtures/short-names.json`). A new rename
  needs a release and a `schema.sql` run.
- **Both are kept.** A layout keeps the platform's name (matching reads it) and its short name next
  to it, worked out by the database. `schema.sql` gives every stored layout its short names.
- **Shown short everywhere**, with the platform's name as the tooltip: the drawer's lists by section
  (Compare, Timeline, the market table and chart, the price list, the Sections tab, Last sales), the
  sell and My listings / My sales pages, StubHub's panels, the popup, the pushes and the app (owner
  2026-12-11). A listing or lot with no sector shows its section's short name. The Last sales lists
  show only the short name, with no sector after it, and name an event `Max Amini · Sat 26 Sep`
  (no #number). Typing fields and search keep the names as typed.
  Where one list has two names with the same short name, each says which: "GA (Floor General
  Admission)".
- **Matching knows them.** A name whose short name is one sector's code is that sector ("Floor
  General Admission" is GA), in the drawer and in the database (`sector_of_text`). Two platform
  sections with the same short name are one sector: a scan of GA loads both.
- **New venue codes are short**: the app's **Fill from viagogo / StubHub** and the drawer's **Use
  these as the venue's sections** make "101", not "Section 101". A code made by a rename (GA, FS,
  US) gets the platform's name as its description. Stands (StubHub's zones, "Level 100") stay as
  they are.
- **Shorten names** shortens a venue's existing codes: in the popup's event form next to the venue,
  and in the app's venue form, only when a code would change. It shows what changes first ("Section
  101 → 101", which codes merge, and what moves); nothing changes until **Apply**. Applying is one
  step in the database (`rename_venue_sections`): on the venue's hand-made events, everyone's lots,
  tickets, listings, sales, last sales, prices, scan scopes and remembered picks move with their
  sector, and so do the venue's section names. A code whose short name the venue already has merges
  into it: the code that stays keeps its description, stand and price. Ticket-site events at the
  venue keep their own sectors. If the venue changed since the preview, a new preview comes back.

### Features per event

Each person has their own checklist per event: **⋯ → Features…** in the popup, **Features** in the
viagogo drawer's bar, or the **Features** chip on the app's event page. A tick turns a feature on for
that event with no request needed. The work (sweeping, reading) runs for the whole team; the alerts
come only to the people who ticked. The plan is [docs/plans/event-features.md](docs/plans/event-features.md).

| Box | What it does |
|---|---|
| **Watch seats** | A PC sweeps every on-sale sector of the event at its sweep pace (any site), so the map, the Sectors tab, the badges and the drawer's free-seat column fill in, for everyone |
| **Sectors on sale** | Pushes you when a sector that had no free seat has some |
| **Scan failing** | Pushes you when the event's scans keep failing, and when they work again |
| **In my summary** | One line for the event in your daily summary (Summary set to Daily) |
| **Scan reminder** | Lists each linked viagogo or StubHub event with no stored scan in 3 hours under **Not scanned lately**, and pushes you once when it turns stale |
| **Last sale** | Pushes you each last sale read for the event (viagogo only): `Albania vs Serbia · Thu 25 Mar · just sold · GA · 3 tickets · $82.24 ($27.41 each)` |
| **Estimated sales** (from N tickets, 4 by default) | Pushes you when a newly stored scan shows that many tickets or more gone since the scan before; on StubHub "tickets removed" |
| **Cheapest moved** (from N %, 10 by default) | Pushes you when a section's cheapest listing moved that much, down or up, against the scan before (viagogo: the same viewer's; StubHub: any in the same currency) |

The first four (**Seats on the ticket site**) need a ticket site. The last four are **Marketplace**
boxes ([docs/plans/stubhub.md](docs/plans/stubhub.md) phase 5): Scan reminder, Estimated sales and
Cheapest moved need a viagogo or a StubHub link and work on each one the event links, each push
naming its platform; Last sale needs a viagogo link. Under each box it says whether it
runs, and why not:

- **can't run** (greyed): no ticket site (**Add ticket-site link**) or no viagogo link (**Edit event**);
- **not running**: the event is over or cancelled; the event's own sweep is Off (**Sweep: Default**)
  or the team's is; every viagogo event it links is left out of the last-sales scan (**Put it back**);
- **paused**: you archived the event;
- **waiting**: Sectors on sale, Scan failing and In my summary run while the event is scanned (a
  request on it, or someone's Watch seats); In my summary also wants your Summary set to Daily.

It also says who else has each box on, and under Watch seats what the team's sweeping costs ("The
team sweeps 4 events: about 210 eBileta requests an hour."). An event with a box of yours ticked
counts as one of yours: the popup's top group, the app's Now and the phone's `events` list it, with
its `Features: Watch seats — you, Ana · Last sale — Aldo` line.

**Sectors on sale** used to reach the whole team. Since 7.15.0 it comes only to the people who ticked
it on the event. The database run that adds Features ticked it for every member on every upcoming
ticket-site event of that day; new events start unticked.

---

## The popup

- **Toolbar badge** — the number on the icon counts only requests that need attention: orange =
  running low, red = at least one no longer fillable. No number = nothing needs attention.
- **Header** — open requests, last scan, auto-check; the **bell** mutes every alert for 30 min – 8 h;
  **Scan tracked** scans every event's open requests; the **search** box below finds requests by
  sector or listing ID across every event (Esc clears it).
- **Listings · Events** — the popup opens on **Listings**, your viagogo listings with Active, Pending,
  Deactivated and Sold chips, **Scan listings** and **Read my listings ↗**. **Events** is one click away
  (remembered per PC).
- **Reserved…** on an active or pending listing's card: viagogo asked you to reserve tickets while it
  checks a buyer. Type how many (and the seats, if known) and **Save**. The card then shows it, with
  **Confirm** (viagogo said yes: the tickets are sold; they join the sale once My Sales is read) and
  **Cancel** (the sale fell through: nothing kept, the tickets are listed again). Which tickets it holds
  is picked in the app; see [the app's Reservations](../seat-tracker-app/README.md#reservations).
- **Sales** on a listing's card that has sold: how many of its tickets are at each stage of their
  money, each in its colour: **Sold** (the event has not happened yet), **Awaiting payout** (it is
  over, 3 hours after it starts, and viagogo has not paid), **Paid out** (viagogo says Complete: in
  PayPal), **Done** (the money reached the bank: a deposit in the app). The same stages as the app's
  Money tab.
- **Events** — on top, **Not scanned lately**: your Scan reminders whose viagogo or StubHub event has
  no stored scan in 3 hours, each with **Open on viagogo** / **Open on StubHub**. Then one group per event with requests of yours or a
  Features box of yours ticked: number, title, site, worst-status dot, last scan, its `Features: …`
  line, a red line if its scans are failing, and, with a viagogo or StubHub link, its listing scans
  (`listings every hour · sectors with listings`, `listings: scan once by hand to start`, `listings off`;
  click it to change them). **↻** scans it, **⋯** has Features…, Scan all, how often its listings are
  scanned and what (**Pick sectors…** opens a checklist under the event), Open event page, Edit event
  info and Archive. Below them, **Events with no ticket site**: each with its type,
  venue, local day and time (or time TBA), a status badge when postponed or cancelled, and its viagogo
  and StubHub link chips (a missing one in orange). No scan or auto-check; **⋯** has Features…, Edit
  event, Open ticket link, Archive and Delete event. See [Features per event](#features-per-event).
- **Request cards** — the status colour is the stripe on the left. First row: `#n`, sector, price
  (Posttick), status, client, `Listing ↗` (opens your viagogo listing in a new tab) and a − qty +
  stepper. Second row: `485 free · 36 options` on the left and the profit `+13,812 L (x1.6)` on the
  right. Click a card to edit block warn, options warn, client, Listing ID, buy price, prices and side
  by side, see how the profit is worked out, open its sector, mark it done or delete it.
- **Listing ID** — your viagogo listing for the request. Alerts about that one request get a
  listing button on the phone and the desktop.
- **Add** — two tabs. **Request**: track an event by link, pick the event (only events with a ticket
  site), sector (autocomplete shows free seats), price, tickets, warns, client, side by side. **New
  event**: an event with no ticket site (see [Events](#events)).
- **viagogo last sales** — the scan that reads viagogo's latest sale per event: its interval, this
  PC's switch, the last and next request, the bot-check log, and every event with its last and next
  turn and **Get now**. See [viagogo last sales](#viagogo-last-sales).
- **Listing scans** — the team's scheduled listing scans: how often, then per site which PC scans
  (this one, another by name, or paused by the site's bot check, with **Start again now**), how many
  pages are due, how late the oldest is and when the next comes; the scan running now; this PC's
  last 8 tries in words; and **Picked PCs**: each PC picked to scan events, a line for each event
  whose picked PC can't scan now, and a warning when this PC is picked but doesn't take part. See
  [Scheduled listing scans](#scheduled-listing-scans).
- **Team** — every section the team is listed in, your price next to theirs, and **Tell the team**.
- **Updates** — this PC's version, **Update now**, the version every PC must run (**Require**), and
  which PCs have it. See [Updating to a new version](#updating-to-a-new-version).
- **Settings** — Appearance, On-site panels, Scanning, Money, Notifications. Each group has a **?**.
- **Phone** — ntfy topic with Test, shortcuts topic, your `get` link, and a box to try any command.
- **Account** — your display name, this PC's name, the other signed-in PCs with their last-seen
  time, and **Sign out**.
- **Backup** — export and import.

The popup also opens as a full tab (the ⚙ in the sidebar).

---

## viagogo, prices and profit

Every request with a **Listing ID** can show what it earns. Everything is in **lek**.

**Reading your listings.** Open [my.viagogo.com/listings](https://my.viagogo.com/listings/). Every
listing card is read — status, price per ticket, *You'll get*, tickets left, section and row,
and *Listing performance* — and matched to the request with that Listing ID. viagogo's recommended
price is not read.
Scroll viagogo's list to load more; each listing is read as it appears. Nothing on viagogo is ever
clicked, and viagogo is never contacted in the background: prices are as fresh as your last visit
("read on viagogo 2 min ago"). A listing is saved only when something on it changed, and each change
(price, tickets, status) is kept in its short history.

**What you pay.** The buy price per ticket comes from the ticket site:

| Site | Buy price |
|---|---|
| eBileta | the section's price ("Rates from Lekë … to …", the higher one), read by every scan and when you open the seat page |
| Posttick | the request's picked prices (the highest), else the prices still free in the section |
| eFinity | the sector's price (RSD) |

When a site shows none, type **Buy price** on the request; a typed price always wins.

On my.viagogo.com/listings every card of yours has a **Buy** box in its money column, also a listing
with no request or of an event Seat Tracker does not track: type what one ticket cost (saved when you
leave the box) and the card shows the profit and the win rate. Empty clears it.

**Lek.** Money is worth lek at three moments, kept apart:

1. **Bought:** what the bank charged for a lot (its **Spent**), kept in lek on the lot. It is typed in
   the app; until then it is the lot's price at the rate of the day it was bought.
2. **Live:** today's rate, for whatever is not settled yet: your listings, sales whose money is not in
   your bank yet, and a buy price that only estimates (no lot behind it).
3. **Deposited:** what your bank credited for a viagogo payout (a **deposit**, recorded in the app), in
   both currencies with its own rate. A sale in a deposit counts its share of it, fee and all.

The rates come every 12 hours from [Iliria'98](https://iliria98.com), read from its public page: its
**buy** rate (Blerje, the lek it pays for one dollar, euro, pound or dinar), with the time Iliria'98
last updated them, shown next to the rates. Whichever PC syncs first once the last reading is 12 hours
old reads them; the others see it in the database and don't. A day keeps its latest reading. They are
stored for the whole team, for good, so any day's rate can be found; **Settings → Money** shows them and lets you
type a rate to fix **today's** (live) rate. A day gone by keeps the rate saved for it. A listing in an
unrecognised currency shows no profit rather than a guessed one.

**The numbers.**

| | |
|---|---|
| Profit | `(You'll get ÷ tickets − buy price) × tickets`, for the tickets still listed |
| Win rate | what you get ÷ what the tickets cost, after the profit: `(x1.6)`. Under x1 is a loss; close to x1 it keeps two decimals, so a small loss reads `(x0.98)` |
| Break-even | the viagogo price at which you neither win nor lose |

Example — listing 13988951528, E106, 6 tickets at $84.00, *You'll get* $453.60, bought at 4,000 L,
1 USD = 83.36 L: you get $75.60 = 6,302 L a ticket, so **+13,812 L (x1.6)**; break-even **$53.32**.

**On the listings page** each card gets one Seat Tracker line — `#7 E106 · OK · +13,812 L (x1.6) ·
Delete request · Team Ana Krasniqi $40.00` — and the sidebar lists your listings
with the total profit, how many are requests, and how many are priced below their break-even. A card
that is not a request yet gets **Add as request**, which fills the form (event matched by date and
teams, section, tickets, Listing ID).

The line also carries what **your teammates ask for the same sector** of the same event — their real
price, so it reads next to yours without viagogo's display maths — in red when one of them is under
you. It needs a tracked event: a section name like "E106" means nothing without knowing the stadium.

**Delete request** (on the card and in the sidebar) asks first and removes only Seat Tracker's
request — the listing itself stays exactly as it is on viagogo, where nothing is ever clicked.

**Who sees what.** Your listings, payouts and profits are yours alone — the database only lets their
owner read them. Your **sell price per section** is shared: a teammate adding or looking at a request
in the same section sees "Team lists E106 at $84 (Ergi, 6)" as a suggestion.

Prices and profits are **not** in notifications.

### Minimum profit

Every request and listing has a **Minimum profit per ticket (L)**: the least profit you accept on it.
Set it in the app (Add request, under *Warnings, minimum profit…*, and on the deal sheet's Money tab)
or here (the request card, beside its buy price, and the popup's listing cards). Empty uses **x1.3**
of what a ticket cost, shown greyed in the box (`x1.3 default: 2,400 L`); clearing a typed one brings
x1.3 back. With no buy price there is nothing to check (*Add a buy price to check this*). On a request
with its listing linked, the field saves on both; the listing's wins, as the buy price does. Only
you see it: it sits in its own owner-only table (`min_profits`), never in the team's requests.

**The lowest price that keeps it** is counted over the whole listing, so a listing that sells in parts
still adds up: 4 tickets bought at 8,000 L with a 2,400 L minimum must bring in 41,600 L; once 2 have
sold for 24,000 L, the 2 left need 17,600 L, so 8,800 L each, and the floor for them drops. When the
sales so far already cover it, any price keeps it. The share viagogo hands over is the listing's own,
else 90 % (StubHub 88 %).

**On viagogo's price screens** a line shows right under the price box while you type, Seat Tracker's
own, and the box itself is never touched:

- the sell flow's price step: *Request #7: You're setting $65.00, 53% under $138.63, the lowest price
  that keeps your 2,400 L/ticket minimum (x1.3 default).* in red, or *$140.00 keeps your …* in plain
  text. viagogo prefills its recommended price, so the check runs on that at once. Which request:
  your open requests and active listings in that event and section, the ones with the page's ticket
  count first, then the highest floor; the sidebar's **Minimum profit** box names it and has a picker.
  The section comes from the "2x e-ticket" panel once you open it, else from what you typed on the
  Seat details step in this tab (only the section's text is kept, for this tab alone); with neither,
  the match is by event and ticket count;
- the **Adjust price** dialog on My listings: the listing whose card you pressed it on, its own floor.

A listing priced under its floor, as last read, wears **Below minimum −3%** on its card (the popup,
the sidebars, viagogo's card and the app). No notification. Once the whole listing is sold or its
event is over, the minimum is kept and shown, locked, and no longer checked.

### Your viagogo sales

On [my.viagogo.com/sales](https://my.viagogo.com/sales) the sidebar lists every sale you have made,
read from viagogo's own list of your sales (`/sales/getSales`), never by clicking the page.
Buyer names, emails and phone numbers in that list are never saved.

- **Scan all sales** the first time; after that **Scan new sales** reads only what came in since (and
  keeps going past a sale that is still unpaid). **Rescan all** reads everything again.
- **Four tiles:** profit (with the win rate), sold (what viagogo pays, in its currency), spent, and
  **you get** = spent + profit. Sales with no buy price are left out of profit, spent and you get, and
  a line says how many.
- **Events**, newest sale first, each with its date right after its name (`Albania vs San Marino ·
  Tue 06 Oct 20:45`, the year only when it is not this one), how far off it is (`in 12 days`, `3
  days ago`), and tickets, sales, profit and win rate. With no date from viagogo, the tracked event's
  is used. Open one for **By section** or **All sales**.
- **Every sale** shows when it sold, to the minute (`04 Oct 08:17`), its section, tickets, row and
  seats, its sale number with the listing it sold from and its request
  (`#656096343 · listing 14123898111 · request #42`), the buy price, what it sold for and its profit
  with its own win rate: `+2,640 L (x1.4)`. Under it: `spent 6,000 + profit +2,640 = you get 8,640 L`. Each sale shows where its money stands: **Sold** (its event has not happened yet),
  **Awaiting payout** (the event is over and viagogo has not paid; viagogo's cards say "Completed"
  either way, so this comes from the sale's status), **Paid out** (viagogo says Complete: in PayPal)
  or **Done** (its money reached your bank: a deposit, recorded in the app). A Done sale counts what
  the bank credited for it; the others count at today's rate. Hover a sale for the rate, and its
  stage for what it means. Each event counts its sales at each stage under its totals.
- **Buy price.** It comes from the listing, else the request, else the sector's price. A section
  whose sales have none gets a box: type one price and **Save** puts it on all of them.
- **Seats.** A sale keeps viagogo's Seats (`1-4`), so the app can mark which of a listing's tickets
  it took. A database that has not run the newer `schema.sql` still saves the rest of the sale.
- **Sale time.** A sale keeps viagogo's sale date with its time, so the app shows it too. Sales saved
  before 7.12.0 have only their day until they are read again: **Rescan all** once gives every sale
  its time. Run `schema.sql` again first; until then sales still save, without the time.

- **Sold for someone else.** A sale holding tickets that are someone else's (marked in the app, see
  [The team](#the-team)) says **for Ana** and counts your share only; one all theirs is greyed, and a
  line under the tiles says how many tickets were sold for others.

Sales are saved for you alone, so every PC you sign in on, and the app, sees them.

**Return on capital** is in the app, under **Money → Return**: how hard each lek worked, a sale's
profit ÷ what its tickets cost ÷ the days the money was out, from the day its lot was bought to the
day it sold and the day its payout reached the bank (a slider weighs the two). It ranks your sales,
groups them (lot, event, section, venue, buying site, buying account, month) and compares any two or
more side by side. It needs the sale's tickets on a lot, so it lives where lots are kept; the math is
the shared `core/returns.js`. See [the app's Money](../seat-tracker-app/README.md#money).

**Lot review** is in the app too: each new lot takes the **Expected payout** you would be happy with
(after Spent, in the lot's currency; locked once a ticket of it sells). When the lot is sold out or its
event is over, its sheet says **How it went**: Loss / Small win / Big win against what you expected,
whether it was listed dearer than its section, what selling in the first 3 days would have paid and how
its price was held. **Money → Review** adds up your finished lots: selling at once or holding, venues,
cheap or dear tickets (bands from your own costs, the market's sell-through beside yours) and holding
the price high, with plain advice once 5 lots have finished. Your own lots only. The market lines need
the event scanned while the lot was listed: a PC that stores a scan keeps viagogo's discount on the
event with it (r = the shown ÷ the real price of its own listings in the scan, `core/market.js
shownRatio`), so shown prices can be turned back into listing prices. The math is the shared
`core/reviews.js` (docs/plans/lot-review.md).

---

## The viagogo event drawer

On **any** `www.viagogo.com` event page — tracked in Seat Tracker or not — a drawer at the bottom
reads the listings and ranks every section by **viagogo's display price**. viagogo shows each seller
a different "relative" price, so the drawer never tries to work out real prices: it ranks what the
page shows, against every listing in the section, whatever the quantity.

**Which event the page is.** The event whose viagogo links hold this page's event, exactly; else the
event one of your listings here is on; else the guess. A page no event has gets a bar: **Create
event from this page** (the New event form filled from the page: the name to the title, or to home
and away for "A vs B"; viagogo's start to the date and time; viagogo's venue matched by name or
another spelling, else a new venue with its name; this page as the viagogo link) or **Add to #12 …?**
when the guess finds one (the page's link goes onto that event, after the same question as Save);
✕ hides the bar until the page is opened again. An event linked by the number alone (filled in by
`schema.sql`) gets this page's address the first time someone opens it.

**Features** in the open drawer's bar, on a page that belongs to one of the team's events, opens your
checklist for that event, the popup's own (**Features ✓** while it is open). See
[Features per event](#features-per-event).

**Sections** (a tab, on a page that belongs to an event) is the event's
[section names](#section-names): first the names **not mapped** (with **Accept** for a suggestion,
**Map…** to pick one sector or several, **Delete**), then the **tribunes** and what each covers, then
one row per map sector with the names it has and their listings (click a name to change it), the
names marked **Not a section** (**Undo**), and the sectors no platform sells. The listings counted are
the scan on screen, else the newest stored one. The tab says **Sections · 2 to map**, and the bar
**2 viagogo names not mapped** (which opens it). A store of a scan sends viagogo's map list with it.

**Before scanning**, remove viagogo's filters (quantity, price, features) so the list shows every
listing: a scan with one on is read but not stored. Sections picked on viagogo's map are not a
filter (see **This page's sections** below).

**What Scan reads** is the select next to it:

- **Event default** — the event's own scope (below); on an event no one tracks, Everything.
- **Everything** — the whole list.
- **Sectors with listings** — the sectors where anyone on the team has a live listing.
- **Tribunes with listings** — every sector of each stand that holds a team listing (the venue's
  stands, set in the app's venue form).
- **Pick sectors…** — a checklist grouped by stand, starting from the event's own picks or else the
  sectors the team lists in: **Scan these**, or **Use for automatic scans** to make it the event's.
- **This page's N sections** — when you picked sections on viagogo's map (the address filters on
  them and nothing else): scanned where they are, and stored as a scan of those sectors.

A scope of some sectors **opens the page filtered on them** (viagogo's own `?sections=` address, with
the sections' IDs from the event's [layout](#sector-ids-and-layouts)) and scans there, so only their
listings load; **Everything** on a filtered page opens it whole first. A sector whose name is not
mapped yet cannot be filtered: the scan then loads the whole list and keeps only the scope. A
filtered page that shows no list in 20 seconds opens the whole page and keeps the scope. viagogo pins
your own listings from other sections into a filtered list; they are left out. Signed out of Seat
Tracker, or on a page no event links, Scan reads Everything.

| Button | What it does |
|---|---|
| **Scan** | reads what the select says: presses **Show more** until it is gone, then reads every listing and sorts each into its own section (from the listing's section id) |
| **Stop** | ends a scan; what was loaded so far is still read (and not stored) |
| **Clear** | forgets this event's scanned sections |
| **Auto scans** | the event's [scheduled listing scans](#scheduled-listing-scans), for the whole team |

It waits about 0.6–0.9 s between clicks and gives up after 20 minutes. The only things it ever does on
viagogo are pressing **Show more** and, for a scope of some sectors, opening the same event page
with viagogo's section filter in the address.

**Every complete scan is stored for the team** — by hand or scheduled. The bar says **Stored ✓**, or
the note under it says why not: a stopped or cut-off scan, viagogo's filters on, signed out of Seat
Tracker, or no listing read. A PC scanning the event holds it for the team (the lease
`vgscan:<event>`, 25 minutes), so no scheduled scan runs on top of it; a Scan pressed by hand always
runs. The first scan stored by hand on a page says *Stored for the
team. Automatic scans start from now.*: that is what puts the page [on the
schedule](#scheduled-listing-scans). Opening an event page no longer scans it by itself; it only sends
the page's section [layout](#sector-ids-and-layouts) for the team.

**Auto scans** opens a box under the bar: what each scheduled scan of the event reads (its scope) and
how often (the team's interval, Off, or every 1 to 24 hours), saved for the team, and each of its pages'
place in the schedule: *Scan it once by hand to start*, next at a time, due, or the last try's failure
or skip and why. The **Listings** tab has a line saying what the scan on screen covered (filtered on N
sections, or loaded everything and kept N, and why), and the **Sections** tab warns about picked
sectors with no section on this page.

**What it shows**

- **Totals** — sections with listings, listings, in how many of your sections you are the
  cheapest, your listings seen.
- **Overview graph** — every scanned section on one price axis: grey dots for other listings, blue
  for yours.
- **Table** — section, listings, cheapest, **yours shown** (what viagogo displays for your listing),
  your rank (`3rd of 14`), the **gap** to the nearest seller who is not you — green and negative when
  you are the cheapest (`−$10.00`, the room you have to go up), amber just above them, red once you
  are more than 10% above — and **real prices**: what you and each teammate actually set, from your
  own listings pages. On a tracked event it also shows eBileta's free seats in that section, and next to
  your listing the **profit from your listings page**.
- **only us** — a section with nothing in it but your team's listings, so there is room to raise.
  Teammates' rows are found by their row label or the tickets left, never by price (viagogo shows
  every viewer its own); one that cannot be pinned down is still counted, and a teammate price older
  than a week never counts.
- **Search** — the box above the table narrows it to the sections whose name matches what you type
  (`E1` leaves E101 and E106), or to the one section a listing ID is in. The overview graph follows
  the search; the totals above it always count everything scanned.
- **Click a section** — its own graph (ties stacked, yours labelled) and every listing: price, row,
  "1–6 together", "only 6 left", features, with teammates' rows named. **Tell the team** sends what
  you type to their phones, and only when you press it.

Your listings are the rows viagogo marks **Your listing - <id>**; each counts in its own section.

**Kept in the tab.** What was read lives in the tab's session storage. **Scan again** replaces
everything; after 30 minutes the sections turn grey. **Refreshing the page clears the scan on
screen**, but not the stored scans (below).

**By section and By price.** The Listings tab has two layouts:

- **By section** — the table above.
- **By price** — every listing of every section in one list, cheapest first. **Tickets** keeps the
  listings that sell that many: Any, Single (exactly one), 1 to 10, or 10+. **Sector price** keeps the
  sections whose ticket-site sector costs that much: the tracked event's price list, else the site's
  price, else what you paid; on an untracked event, the linked face values. **No price** is the
  sections none of these covers. On a tracked event, it opens a panel to type their price (**Set
  price** puts it on the team's price list) or, for a section the event lost, **Save section**; on
  any event, **Add prices** opens the prices panel ([scores](#scores-against-face-value)).

**Filters**, the same in both layouts: the search box, **Only sections with my listings**, **Only
instant download** (listings viagogo marks Instant Download, plus yours whose request is Bought), and
the sort (section, biggest gap, cheapest, most listings).

**Stands.** On a tracked eBileta event, or when the sections are named like Air Albania's, chips filter
by stand: N, E, S, V and W by the code's first letter, and **Corners** (N106, N206, N207, E101, E201,
E202, E210, E109, E211, S201, S101, S202), which belong to no other stand. Several can be on at once.
They filter By section, By price and Changes.

**Stored scans and Changes.** Stored scans are **the team's** (`vg_scans`): every PC and the app see
them, with which PC stored each, and a scan of some sectors shows its scope as a chip. A scheduled scan
and a scan by hand are stored alike.

Each stored scan carries a small summary: listings, tickets and prices for sale, per section, and what
changed since the stored scan of its kind before it (listings gone, tickets fewer, new ones, prices
that moved). The daily records are built from these.

The **Changes** tab lists the team's stored scans of the **last 7 days**, newest first (the newest 12,
or **Show all**), each with its time and PC and a box. **Tick two or more** to compare them; by
default the newest two are ticked (or the scan on screen, not stored, and the newest stored one), and
**Newest two** goes back to that.

- **Two ticked:** listing by listing, the older against the newer: new listings, removed ones (sold
  or taken off), prices that went down or up, and listings whose ticket count changed, per section
  and in total, with chips for each kind of change and **Only sections that changed**.
- **Three or more ticked:** a timeline, oldest on the left. One row per section, one column per scan:
  its cheapest price and how many listings, coloured where the cheapest moved since the column
  before; a **Whole event** row, and a **Since the scan before** row (new, removed, cheaper, dearer).
  Open a section for each of its listings with its price in every scan ("—" before it was listed,
  "gone" after). **Only sections that changed** and the stand chips work here too.

Signed in, listings are paired by their ID (in the timeline, a listing that comes back after a scan
without it is still the same one). Signed out they have none, so a listing is paired with one that
looks the same (section, row, features) in the scan just before, and marked "matched by look". A
signed-in scan and a signed-out one cannot be compared on price, because viagogo shows every viewer
its own prices; the tab warns when that is the case. When a scan read some sectors only, the scans are
compared on the sections every one of them read (the tab says so): a listing elsewhere is neither new
nor removed, and estimated sales count the same way.

This PC keeps the list and the listings of the newest 2 stored scans; the listings of an older scan
are fetched when you tick it. **×** is on **every** stored scan and deletes it for the whole team,
after asking; the scan after it then has its changes worked out again against the one before, so the
daily estimated sales stay right. Deleting scans does not stop an event's scheduled scans: set its
interval to Off for that. A scan deleted or rolled up elsewhere disappears from
this PC the next time its drawer opens the event.

**Daily records.** Once a UTC day is more than 7 days (168 hours) old, a PC holding the `vgdays` lease
(on the clean-up timer) turns each event's day into **one daily record** (`vg_scan_days`) and deletes
that day's scans. A record keeps, per kind of viewer: the day's first and last listings, tickets and
prices (cheapest, quartiles, median, dearest), the cheapest and dearest price seen, listings and
tickets added, per-section figures, a point per scan, and **estimated sales**: listings gone and
tickets fewer between stored scans, with what they were listed at, so an average price per sold
ticket. *Estimated*: viagogo does not say why a listing went, so one taken down counts too, and a
small listing that came and went between two stored scans is never seen. A day with no stored scan
has no record. The app shows them per event; charts of the last 30 days come later.

**Your listings as a buyer sees them.** Signed in, **Copy for compare** copies your listings from the
scan. Open the same event signed out (an incognito window) and **Paste from clipboard**, then **Scan**:
the drawer looks for each of your listings in what a buyer sees, as Mine, Possibly mine, Hidden or Not
seen yet. A copy expires after a while; **Forget it** drops it sooner.

**Sell** opens viagogo's sell page for this event in a new tab. The **Last sales** tab shows what
viagogo's "just sold" toast showed for this event; see [viagogo last sales](#viagogo-last-sales).

**Face values from the ticket site** (eFinity and Posttick) live in their own **Face value** tab, next
to **Listings**. In the listings table they show only as multipliers and scores (below); the tab keeps
its own figures.

To link a ticket-site event, open the Face value tab and pick one of your tracked eFinity / Posttick
events, a stadium read made on this PC in the last hour, or paste a code copied with **Copy for
viagogo** on the ticket site (tracked or not: untracked, press **Read the whole stadium** first;
tracked, the button is in the sidebar's toolbar and works from the team's last scans). The link is kept
per viagogo event, so a refresh keeps it; **Change** links another.

The tab shows:

- a line for the whole event: how many listings are **below** face value, how many **above**;
- per section, grouped by face price (dearest first, each group folds on a click): the face value in
  its currency and in $, the listings, how many are below and above face value with the furthest of
  each, and the cheapest and median listing against it — in $ and as a multiple (`+$12.40 · x1.5`),
  red under face value, amber up to x1.3, green above. Open a section for every listing against it;
- the sector each section was matched to, with a picker to put a wrong guess right. viagogo often names
  a section more loosely than the ticket site (`210` for `210 RIGHT P` and `210 LEFT K`): such a
  section is **split** over several prices, shows their range, and counts a listing as below only under
  the cheapest of them and above only over the dearest. Posttick prices by category, so a block is one
  entry per category it holds (`B · CAT 2`, `B · CAT 3`);
- **Seats on eFinity / Posttick**: every sector that is not sold out, grouped by price, next to the
  cheapest viagogo price for it. The list and each price group fold; what is folded is remembered.

### Scores against face value

Whether an event is good to list on, and which sections, at a glance. Once a section has a face value,
every listing in it shows its **multiplier** (`x2.1`) in the score's colour, each section its **score**
from 0 to 100, and the top of the Listings tab the event's:

```
Score 82 · best E106 91 · N105 88 · S101 84         9 of 12 sections priced
Margin [25]% · from 3 of your listings · viagogo cut 10%
```

Tap a score for how it is made: the multiplier and its base score, then each adjustment. After every
listing's multiplier comes what it is listed at, `$80 x1.8 ($100)`; its tooltip says how the
multiplier is made (`$80 shown + 25% margin = $100 listed · less viagogo's 10% cut = $90 to the
seller · ÷ face $50 = x1.8`), then the listing's score and the margin line.

- **What the seller gets.** viagogo shows every viewer less than the listed price. A listing at price
  `p` was listed at `p × (1 + margin)`, and the seller gets that less viagogo's cut (10%). viagogo
  shows each viewer prices relative to them, so the **margin** is measured only from your own listings
  in the scan, the rows viagogo marks "Your listing" (`from 3 of your listings`, the median of them:
  yours at $90 shown at $72 is 25%, as 72 × 1.25 = 90); a teammate's listing never counts. With none,
  the last measured one from a stored scan of the same kind (`from the 4 Dec scan`); else the team
  default, 25%. It is not kept per account.
- **The margin box.** The margin line holds the margin in a box. A margin typed there is kept on this
  PC for every event and beats the measured one, which the line still shows (`set on this PC · your 2
  listings measure 24%`); **Auto**, an empty box, or the margin it would be anyway lets it go. Margins
  stored before the formula changed (2026-12-13: 1 − shown ÷ listed) are read as the same margin
  now (20% then is 25%).
- **Multiplier** = what the seller gets ÷ the face value. A section's is at the cheapest 25% of its
  tickets (each ticket counted). A section with several face prices shows it as a **range**, against
  the dearest and the cheapest (`x0.46–1.9`); the colour and the score follow the price in use. **Base score**: x0 → 0, x1 → 40, x1.5 → 65, x2 → 80, x3 → 90, x4 → 100,
  straight lines between; above x4 it shows **100+**.
- **Adjustments**, a few points each (the most each can move is a team setting: 8, 8, 6):
  **profit** (what the seller gets over face value, per ticket in $), **demand** (tickets sold over the
  last 7 days, from the stored scans; viagogo's last sales only while there are under 2 stored scans;
  nothing known counts as 0) and **competition** (tickets listed in the section, and how far its cheap
  listings undercut the median). A listing's own score uses its own multiplier and profit.
- **Event score**: the sections' scores averaged by tickets listed; **best** are the top 3. No listings:
  **Under review**. A section with no face value shows `—` and is left out (the line says how many are
  priced); one with fewer than 3 listings is marked **low data**; one with no exchange rate, **no rate**.
- **Face values only**, never what anyone paid. A section is scored with the price kept on this PC
  with **Use here**; else the team's price for the section (**Save for team** on an event with a
  ticket site); else, automatically, the dearest it is known to have: the team's price list of the
  event that links this viagogo event, then the ticket site's own price (both ends of its range), then
  a face-value code linked on this PC. Every known price is shown as a label (in the section's detail
  and the prices panel). Prices a lot taught the price list ("you paid") are left out.
- **Score** filter (**Any / 50+ / 80+ / 90+**; in By price, each listing's own score) and **Best
  score** in the sort, in both layouts, remembered like the other filters.
- **Stored scans keep the score** as it was worked out when they were stored, so the app's scans list
  can show it.

**Prices.** **Add prices** while sections are unpriced, else **Prices** (in the score line, or the
head of By price's **No price** group), opens the prices panel: a row for every section with listings,
priced or not. Its box holds the price the score uses (this PC's, the team's, else the automatic one,
converted to the panel's currency), its known prices are labels (click one to put it in the box: a
section with three prices can be scored at the middle one), and it says where the price comes from
(`automatic`, `the dearest`, `the team's`, `kept on this PC`, `no price`). A paste box (`A 30, B 45,
VIP 120` fills them; names it does not know are listed under it) and the currency (the linked event's
face-value currency, its price list's, else the venue country's, else EUR).

- **Use here** keeps on this PC, for this viagogo event, until the day after the event, the boxes that
  differ from the team's and the automatic price, and scores with them at once. A box put back to the
  automatic price keeps nothing.
- **Save for team** sends the boxes you changed and the prices kept on this PC.
  - On an event with a **ticket site**, the team's price per viagogo section, kept with the event
    (`events.extra.viagogo.faces`): every PC and the app score with it; the site's prices and the price
    list stay as they are. A box put back to the automatic price, or emptied, drops the team's.
  - On a **hand-made** event, or with no event, the team's price list: with no event linking this
    viagogo event it makes one from the page as **Create event from this page** does, asking only what
    it cannot find out (the venue). Sections the venue does not list are added to it.
  - When the drawer only guesses the event, it asks first: **Yes, it's #n …** links it and saves there,
    **No, a new event** makes one. The Use here prices for what was saved go.

**Stage.** Signed in, on a viagogo event one of your events links, the Listings tab shows that event's
stage (see [Events](#events)), with **Passed** / **Undo passed** when it has no ticket site, and a link
to where its tickets are bought: **Buy on eBileta ↗** (the ticket site's event page), or **Buy
tickets ↗** (a hand-made event's ticket link), in a new tab.

The drawer **starts closed** on every page, as a bar at the bottom with only **Scan**, **Sell** and
the arrow; its height and sorting are remembered, but whether it was open is not. It can be resized by dragging its top edge;
**Settings → On-site panels → viagogo · event page drawer** switches it off.

## The StubHub event drawer

The same drawer opens on **stubhub.ie event pages** (`/<name>/event/<number>/`), once StubHub is
turned on **on that PC**: **Settings → On-site panels → Turn on StubHub**. Chrome asks to let Seat
Tracker read stubhub.ie (an optional permission; nothing else changes); **Turn off StubHub** takes it
back. Nothing in StubHub's pages is ever clicked or typed into — the drawer only scrolls StubHub's own
list.

- **Scan.** StubHub has no Show more: its list loads 20 more each time it is scrolled to its end. Scan
  scrolls it until every listing is loaded and reads the listings **the page itself got** (StubHub
  refuses a request made outside its page, so on event pages Seat Tracker never asks StubHub for
  anything). Rows are
  sorted by StubHub's own section, and its section list feeds the [section names](#section-names).
- **Prices without fees, only.** Every stored StubHub scan is StubHub's price **without estimated
  fees**, in the event's currency (StubHub shows every viewer the same price). With *Show prices with
  estimated fees* on, Scan opens the page with `?priceWithFees=false` and scans there (the bar's
  **Prices without fees** does it by hand; StubHub then remembers it in that browser). With another
  filter on too, Scan reads the page as it is and stores nothing.
- **Your listings** are the ones StubHub marks **My Listing** — signed in to StubHub. StubHub signs you
  out now and then; the drawer's subtitle says *signed out of StubHub* then, and your rows are not
  marked until you sign in again.
- **Scopes and the schedule** work as on viagogo, with StubHub's `?sid=` filter, its own lease
  (`shscan:<event>`) and its own place in the [schedule](#scheduled-listing-scans): a StubHub page
  joins it after its own first scan by hand. Scan scrolls the list and tells it so, the way a
  person's scrolling does. A scan of some sectors also keeps StubHub's own figures for **every other
  section** (listings, tickets, cheapest, median, dearest), so the app's Market map still shows the
  whole venue without storing those listings.
- **StubHub's robot check** (never seen so far): if a page shows it, this PC's scheduled StubHub scans
  pause for **6 hours**; viagogo's go on. Seat Tracker never answers it.
- **Stored scans** are the team's, kept apart from viagogo's (`vg_scans.market = 'stubhub'`), and
  rolled up into daily records the same way. In Changes and the daily records a listing gone or fewer
  tickets is **removed**, never sold: StubHub does not say which sold.
- **Which event.** The bar offers **Create event from this page** or **Add to** the event it guesses
  (the same venue and day, or an event already linking it). **Link and save** moves the event's stored
  StubHub scans with it.
- **Both platforms in one list.** When the event's other platform (viagogo here, StubHub on viagogo's
  page) has a stored scan, **Listings** gets a **Platform** switch: **All** puts this page's scan and the
  other's newest stored one into one list by map sector (through the [section names](#section-names)),
  in dollars at the day's rate (hover a price for it as shown), with each platform's chip (**vg**,
  **SH**), your rank on each platform and the cheapest anywhere. A listing on both platforms (same
  section and row, same quantities, within 2%) counts once. The other scan is greyed when older than
  24 hours. **Changes** gets the same switch: the other platform's two newest stored scans.
- Not on StubHub: Last sales, the signed-out compare and the calculator.

## Scheduled listing scans

Every upcoming event with a viagogo or StubHub page is scanned on a schedule, by one PC of the team,
and every scan is stored for the team, so the app's charts and Changes fill up without anyone opening
the pages ([docs/plans/listing-scans.md](docs/plans/listing-scans.md); the scan PC per event:
[docs/plans/scan-devices.md](docs/plans/scan-devices.md)).

- **How often.** **Settings → Scanning → Listing scans**, for the team: Off, or every 1, 2, 3, 6, 12
  or 24 hours (every hour by default). An event can have its own interval, or be Off: its **⋯** in
  the popup, **Auto scans** in the drawer, or its page in the app.
- **What.** Each event has a **scope**, set in the same places: **Everything** (the default),
  **Sectors with listings** (where anyone on the team has a live listing), **Tribunes with listings**
  (every sector of each stand that holds one, from the venue's stands), or **Picked sectors**. Say the
  team lists in 101 and 102, tribune A is 101–105 and tribune B 201–205: Everything reads all ten with
  no filter, Sectors with listings opens the page filtered on 101 and 102, Tribunes with listings on
  101–105. A scope with nothing in it (no team listing yet, a venue with no stands) skips that turn and
  says why.
- **A page joins after its first scan by hand.** Until someone opens it, presses **Scan** in the drawer
  and the scan is stored, the schedule leaves it alone; the popup, the drawer and the app say *scan it
  once by hand to start*. Per platform page: scanning the viagogo page does not start the StubHub
  one. Pages that had stored scans or daily records before 7.17.0 are already in.
- **Who scans.** A PC with **Settings → On-site panels → Take part in scheduled viagogo listing scans**
  on (on by default; StubHub's has its own, once StubHub is on), signed in and with a Chrome window
  open, can take a turn. One PC per site at a time holds the site (the team leases `listscan:viagogo`
  and `listscan:stubhub`), so each site sees one page at a time from the team; one PC may do StubHub
  while another does viagogo.
- **A scan PC per event.** An event can have a picked PC, for the whole team: the **Scan PC** select
  in its **⋯** in the popup, in **Auto scans** in the drawer, or **Which PC scans** on its page in the
  app. Any team PC seen in the last 30 days can be picked; each option says whether it can scan now.
  The picked PC scans both the event's viagogo and StubHub pages itself, without the site's lease
  (each PC keeps its own pace), in the same queue, most overdue first. The team's PCs scan it
  meanwhile when it is due and the picked PC has been offline for 15 minutes, or at once when it is
  online but can't scan: listing scans switched off, StubHub off (only the StubHub page moves), paused
  by a bot check, or a Seat Tracker before 7.18.0. Each PC shares what it can do with its heartbeat
  (`devices.scan`). No pick: the team's PCs, as above. Taking a PC off in **Settings → Account**
  clears its picks.
- **How.** Every 30 seconds the PC holding a site takes its most overdue page (never scanned first)
  and opens it in a background tab of the last window used (with no window open, in a new minimized
  window that is closed after): filtered on the scope's section IDs when
  the event's [layout](#sector-ids-and-layouts) knows them, otherwise whole (only the scope is kept).
  The service worker paces the loading, one step every 0.6–0.9 s (viagogo's Show more, StubHub's
  scrolling), so a background tab scans as fast as one in view. The tab stores the scan and is closed;
  the next scan on that site waits 1 to 2 minutes. One taking over 25 minutes has failed. The event's
  own lease (`vgscan:<id>`, `shscan:<id>`) is held meanwhile; an event another PC is scanning is tried
  again 10 minutes later.
- **When a page is due.** Its interval after its newest stored scan that restarted its timer: every
  scheduled scan, a scan of Everything, and a scan by hand that covers the page's whole scope; a scan
  of a few sectors by hand does not. A page skipped or failed on this PC waits a turn too. The team's
  timers are read every 5 minutes.
- **Left out:** cancelled events, events that are over, and events everyone on the team archived.
- **Bot checks.** viagogo's bot check stops this PC's viagogo scans for 6 hours, StubHub's robot check
  its StubHub scans; the other site goes on. Pass the check in a tab, then **Start again now** in the
  popup's **Listing scans** to start sooner.
- **Alerts to the picked PC's owner.** **Scan PC offline** when the team's PCs take over one of its
  events (once per outage per event) and **Scheduled scan failed** when its own scheduled scan fails
  (once until the page is stored again). Both are on for desktop and phone, priority 3, and open the
  viagogo or StubHub page. See [NOTIFICATIONS.md](NOTIFICATIONS.md).
- **Where to see it.** The popup's **Listing scans** section (who scans each site, what is due, this
  PC's last tries, the picked PCs), each event's `listings every hour · … · on Home laptop` line, the
  drawer's **Auto scans**, and the app's Event page (**Automatic scans**), Scans page and the PC list
  in Settings (how many events each PC is picked for, and whether it can scan). **Scan reminder**
  still pushes when an event has no stored scan in 3 hours.
- **Stored alike.** A scheduled scan is stored like one by hand: the same summary, Changes, daily
  records and estimated sales. Scans of some sectors are compared on the sections both read.

### Sector IDs and layouts

viagogo and StubHub give every section of an event an ID, and both filter an event page on several at
once (viagogo `?sections=`, StubHub `?sid=`): one page load then reads only those sections. That is
what makes a scan of a few sectors light.

- **The IDs belong to the layout**, not to the event or the venue. A layout is the set of sections the
  site draws for an event: StubHub's venue configuration, viagogo's map. Two days of one tour share a
  layout and its IDs; another stage set-up in the same hall is another layout, where StubHub changes
  every ID and viagogo keeps most. The two sites never share an ID: only the section's name links
  them ("Section 104" on StubHub, "104" on viagogo).
- **The team keeps them.** Every PC that opens an event page, signed in, tracked event or not, sends
  the page's layout: `platform_layouts` holds each layout's sections (ID, name, StubHub's zone, and the
  name's [short name](#short-sector-names)),
  `platform_event_layouts` which layout each platform event uses. `put_layout` is the only writer and
  writes only what is new or changed. A layout seen at a venue for the first time adds its names to
  the venue's [section names](#section-names).
- **From a sector to its IDs:** our sector → the venue's section names → those names in the event's
  layout → their IDs. A sector with no mapped name has no ID, so its scan loads the whole page and
  keeps only the scope; the drawer's Listings line says which.
- **Fill.** In the app, a venue's form has **Fill from viagogo / StubHub**: the sections a layout shows
  for the venue, by their [short names](#short-sector-names), with StubHub's zones as stands, editable
  before Save.
- **Smaller rows.** Since 7.17.0 a stored scan keeps each section's name once (`labels`), not on every
  row.

## Price watch

Your viagogo listings on an event, watched against the listings around them: when a cheaper one moves
ahead of yours you get **Competitor ahead**, with the price that wins your place back and an **Update
price** button that sets it on viagogo for you ([docs/plans/price-watch.md](docs/plans/price-watch.md)).
viagogo only, and each person's own: your listings, your alerts, your PC.

- **Switching it on.** Per event and per person: **Price watch** in the event's **⋯** in the popup, in
  **Auto scans** in the drawer, or on its page in the app: Off, On at your setting, or every 10, 15, 20
  or 30 minutes for that event. Every active viagogo listing of yours on that event is watched. The line
  under it says `Price watch · 3 listings in E106, N105, S101 · on Home laptop · next 14:15`, or why it
  can't run (no price watch PC, that PC offline, no active listing).
- **Settings → Price watch** (yours): the **price watch PC** (one of your own PCs, signed in to viagogo
  as you, Chrome left open; it does the watching and the edits), **Every** (15 minutes), **Gap** (2 of the
  listing's currency) and **Max drop per update** (10%, at most 25%).
- **A round.** Your price watch PC reads your listings on the event from viagogo's My listings (one quiet
  GET), then opens the event page filtered on their sections in a background tab, paced like a
  [scheduled scan](#scheduled-listing-scans), and closes it. Nothing of it is stored in the team's scans;
  only one comparison per listing (owner-only, kept for 10 rounds) and the alerts.
- **Ahead** means: the same section, a lower **shown** price (as one viewer sees both), and able to sell
  the number of tickets a buyer of your listing takes. A teammate's listing counts too, and is named.
  Each listing that moves ahead alerts once; the first round sends one summary per listing already behind.
- **The suggestion** is the price that shows your gap below the listing that just moved, rounded down to a
  whole price, with its profit in lek (a loss says so, the button stays). Over your max drop there is no
  button: change it by hand or raise the limit.
- **Update price** (the alert's button on the desktop or phone, or the app's Inbox) asks your price watch
  PC. It opens My listings searched for that listing in a background tab, presses its **Adjust price**,
  checks the **Current price** still equals the price the alert was based on, types the new price,
  presses **Update price to US$N** only when it shows exactly that price, and reads the price back from My
  listings. Then **Price updated** (tap: My listings, searched for it) or **Price update failed** with the
  reason, never a retry. The button works until that listing's next comparison; a press while the PC is
  offline waits that long, then fails.
- **What keeps it in bounds.** The edit goes through `content/act.js` like holding seats, with a
  **price ticket** in place of a click: given by the service worker only, one per tab, for 2 minutes, for
  one listing and one lower whole price within your max drop. It opens the price box at most 3 times,
  presses Update once, and a PC makes at most 6 price changes an hour. Every press is in Settings →
  On-site panels → *What this PC clicked*. It never touches quantity, splits, delivery or delete, and it
  never raises a price.
- **Price watch PC offline** comes once per outage when that PC has not been seen for 15 minutes.
  See [NOTIFICATIONS.md](NOTIFICATIONS.md#competitor-ahead). Its alerts come through mute and quiet hours.

## Sync listings from the app

A listing you add or change on viagogo from your phone reaches Seat Tracker only when a PC reads your My
listings. **Sync listings** at the top of the app's **Inventory** tab asks one PC of yours to do it now,
so you don't have to go to a PC. viagogo only. Each person's own: your listings, your PC.

- **Settings → Sync listings** (popup, or the app's Settings): the **Listings sync PC**. Pick one of
  your own PCs that stays on, with Chrome open and signed in to viagogo as you. Left empty, your
  [Price watch PC](#price-watch) is used.
- **A press** fails at once, with a push and an Inbox row, when that PC hasn't been seen for 2 minutes.
  It never waits for the PC. One sync at a time, then 2 minutes before the next.
- **The PC** takes it on its next sync (within 30 s) and pushes **Listing sync started**. It opens My
  listings in a background tab and reads every listing of yours, in every status, from viagogo's own list
  (100 a page, nothing pressed). It saves them as one complete read, the same as the sidebar's read of
  all your listings, then closes the tab.
- **Listing sync done** says how many listings were read, how many are new, changed or no longer on
  viagogo. **Listing sync failed** says why: the PC isn't signed in to viagogo (checked only when it runs),
  it is paused after a robot check, My listings didn't load, viagogo answered with an error, or the PC
  didn't answer within 3 minutes. Nothing is changed when it fails.
- All three come through mute and quiet hours. Done and failed are also in Inbox. None pops up on a PC.
  See [NOTIFICATIONS.md](NOTIFICATIONS.md#listing-sync-started).

## StubHub My listings and My sales

Once StubHub is on (on that PC), a sidebar opens on **stubhub.ie/my/listings** and **/my/sales**. It
reads by itself when the page opens (once per load; **Scan listings** / **Scan sales** read again),
from StubHub's own lists: the three addresses the page itself uses, asked with your StubHub login, a
plain GET each, half a second or more apart, never in the background. Nothing on StubHub's page is
clicked, typed into or changed. The page script answers only on your My pages and only for those three
addresses, and drops everything about the buyer before its answer leaves the page: **no buyer data is
read or saved**.

- **Listings:** every event, then each event's listings, page by page: status (in viagogo's words:
  Active, Deactivated, Expired, Sold…), price, payout of the tickets left, tickets, section and row.
  Saved as `sh:<listing number>`, market `stubhub`: one you typed in the app with the same number
  becomes the read one and **keeps its tickets**, buy price and lot's event. The event comes from the
  event whose StubHub link names StubHub's event, else the typed one's, else the usual guess; the
  sector from the [section names](#section-names) (StubHub's). A whole read compares only StubHub
  listings: one StubHub's list no longer has is named ("Not on StubHub's list now"), never changed: end
  it in the app.
- **Sales:** every sale, newest first, 20 at a time: order number, listing, tickets, StubHub's total
  payout, status and date. Saved as `sh:<order number>`: one typed with **Sold on StubHub…** becomes
  the read one. A sale StubHub says PAID is paid (Complete); DELIVERED is not paid yet; **Paid** ticked
  in the app stays.
- **What follows from them:** profit, win rate and break-even from StubHub's payout; the double-sale
  alarm stops for a StubHub listing a read shows ended, or lowered to no more than its unsold linked
  tickets; in the drawer's Changes your own StubHub listing gone says **Sold** or **Ended**; the
  team's prices include your read StubHub listings, marked "· StubHub" (the drawer on a viagogo page
  shows them apart: "Team sets on StubHub").
- Signed out of StubHub (no `session_userGUID` cookie), the subtitle says so and nothing is asked;
  StubHub answering 401 or 403 stops the read with "StubHub says you are signed out".
- The popup's **Scan StubHub** (next to **Scan viagogo**, once StubHub is on) opens My listings.

---

## viagogo last sales

While you list tickets, viagogo's sell pages show the event's latest sale in a toast: "Tickets for
… were just purchased!", `S205 • 3 tickets`, `$82.24`. Seat Tracker saves each one for the **whole
team** (the `vg_last_sales` table). A toast has no time and no ID, so the time shown is when it was
saved, and the same sale as the newest one already saved is skipped. The price is taken as the price
for all its tickets and shown as total and per ticket: `Price: $100 | $25/pc`. Lists are grouped by
day: "Today · 6 Nov · 7 tickets · 3 sales".

**Pushed to whoever wants it.** A new last sale on an event someone ticked **Last sale** on (see
[Features per event](#features-per-event)) is pushed to them once, whichever PC saved it: `Albania
vs Serbia · Thu 25 Mar · just sold · GA · 3 tickets · $82.24 ($27.41 each)`, with **Open on viagogo**:
the event by its name and day, no #number, and the section by its short name (`General Admission` →
`GA`, *Short sector names*). The Last sales lists show the section the same way, with the full name
in the tooltip and no sector after it, and name an event `Max Amini · Sat 26 Sep`.

**Kept in dollars.** Every last sale is saved in dollars. viagogo sometimes answers the scan in lek
(most likely when the scan asks with a sell session it started by itself), so a price in lek or any
other currency is turned into dollars at the team's rate of that day before it is saved. With no rate
yet, it isn't saved, and the scan's status says *not in dollars, and no rate yet*.

**The same sale** is the same viagogo event (by its event number, so two nights of one show never mix)
and the same ticket count, and then:
- **the same listing** when both reads carry viagogo's listing number, whatever the section's wording,
  the currency or the price say (another listing is always another sale);
- otherwise (a toast has no listing): the same section, counting viagogo's `BLOCK E` and the toast's
  `E` as one, the same row when both show one, and a price within 2%. viagogo's price is a display
  price converted for you, so it moves by a few cents as rates change ($185.26, then $185.28).

One sale reaches Seat Tracker from several places (the scan asking viagogo, and any sell page someone
has open), each wording it a little differently; this is what keeps it to one row.

**Where it shows:** the drawer's **Last sales** tab, the sidebar on the sell pages, the popup's
**viagogo last sales** section, and in the app (an event's **Sold** tab, the map's **Sales** mode, and
"Just sold on viagogo" on Now).

**Per sector.** Above the sales in the drawer's **Last sales** tab and the app's **Sold** tab, a row of
sector chips (each with the tickets sold in it) narrows the list to the sectors you pick. Several can be
on at once; **All** shows every sale again. "BLOCK E" and "E" are one sector.

**Charts (in the app).** The app's **Sold** tab can show an event's sales as charts instead of a list:
the price per ticket over time with each day's median, the tickets sold per day by sector, and the
sectors ranked by price per ticket. The shared `core/lastsales.js` counts them (`overTime`,
`sectorPrices`, `topSectors`, `median`), every price per ticket in dollars, so the phone and this
extension agree on the numbers. The extension itself shows no charts.

**The scan.** One PC at a time (it takes a lease) asks viagogo for each event's latest sale, from the
service worker with the browser's own cookies: no window opens. Which events: those you or a teammate
have a listing in, every viagogo event an upcoming, not cancelled event links ("an event links it"),
plus the ones added by hand in the popup or the drawer (and minus the ones switched off there). It is
slow on purpose:

| | |
|---|---|
| Between two requests | 45–75 s, doubled for 24 h after a bot check |
| The same event | at most every *interval* minutes (team setting, 30 by default, 5 at least; one event can have its own, 5 min to 4 h) |
| By hand | **Get last sale now** (drawer, sell sidebar) or **Get now** (popup): one event, never two requests within 10 s |
| From the app | **Get last sale now** on the event's Sold tab: the PC doing the scan asks for it on its next sync (every 30 s), as by hand; with no PC doing it, any PC taking part. The app shows the answer; one no PC takes within 3 minutes says "No PC answered" |
| This PC | its own switch in the popup |

**Bot checks.** If viagogo answers with its "automated activity" page, or with 403 / 429, every PC
stops asking for **6 hours** and shows it. The popup keeps a log of each check: when, how long, which
event. **Open viagogo** takes you to that event's sell page so you can pass the check yourself; Seat
Tracker never tries to solve it. A sign-in page pauses just that PC for 6 hours.

**Reload this tab** (on a sell page) reloads that tab every 5–60 minutes (± 20 %) to catch the next
toast, never while you are typing or have touched the page in the last 90 s, and never two viagogo
reloads within 90 s across all tabs. It is off until you pick an interval, per tab.

---

## Buying

**eBileta checkout.** On the confirmation page (`trans/transazione.do`) a drawer at the bottom lists
every ticket with its last name, first name, birth date and email. Pick one of your buying accounts or
type in the **All tickets** row, then **Apply to all**, or change one ticket in its own row. **+ New
account** saves another email you buy with. It only fills eBileta's boxes: nothing is sent until you
pay. **Add purchase** records the order in the buy tracker: the account, one purchase per sector, the
order code, and the request it fills; and **each ticket** of it, with its sector as printed, row, seat
and face value, waiting for its PDF (the drawer says so). Each sector's money comes in three boxes,
read off the page and yours to type over: **Face value** (one ticket, before fees: `Price Lekë1 000,00`),
**Paid** (what the order came to for those tickets, fees in) and **Spent (L)** (what the bank took; empty,
Paid at today's rate). Under them the drawer works out the **fees** (Paid − face value × tickets, here
2 × `Booking fee Lekë48,00`) and what **a ticket cost**. A Paid under the face values is refused. The
app shows the same pieces on the lot, where you can still change them.
Its **Bought on** is eBileta. A lot anywhere else says where it was bought too (Ticketmaster, Eventim,
AXS, See Tickets, eBileta, eFinity, Posttick, Official site, or Other with a name): it defaults to the
event's ticket site, else the last one you used, and the app's Money tab adds it up as **Spent by
seller**. A lot can be on any event, a hand-made one included.

**The buy tracker** itself (accounts, lots, tickets left per account against the site's limit,
the price list, and the inventory: lots put on listings, tickets still to buy) lives in the app; see [the app's README](../seat-tracker-app/README.md#buying).
Accounts and purchases are yours alone. The limits and the price list are the team's.

**Tickets** come from their PDF, in the app (**New Lot**): one ticket per page, each with its own
private PDF, put on listings and marked sold one by one. A site that sends one PDF per ticket needs
no merging: the app takes several PDFs at once as one lot (see [the app's
Inventory](../seat-tracker-app/README.md#inventory) and [Tickets in the database](#tickets-in-the-database)).
The lots **Add purchase** makes here have their tickets from the start, each **Awaiting tickets** in
the app: when the PDF comes, **Upload PDF** on the lot puts each page on its ticket (by its number,
else its row and seat). If the tickets cannot be saved (a database that has not run the newer
`schema.sql`), the lot is saved counted and the drawer says so: **Make tickets** in the app makes them.

---

## On the sites

Every site gets the same **sidebar** docked on the right: the event's requests, the add form, Scan
and Scan all, with a search box that finds both the event's requests and its **sectors** — every
sector whose code or name matches, tracked or not, with its free seats and how many tickets are
wanted there. Clicking one opens it: the seat page on eBileta, the sector card on eFinity and
Posttick. Click anywhere on its header (or **›**) to
collapse it to a tab on the edge; it remembers open/closed per site.
**Settings → Appearance → Sidebar**: *Push page* narrows the site so the map is never covered,
*Overlay* slides over it.

| Site | Page | Extra |
|---|---|---|
| viagogo | price step (Sell/PriceDetails) | reads the event, date, tickets and section from viagogo's box, matches the tracked event and sector, and lists **the team in that section**: every open request — yours and teammates' — and listings with no request, with the price each is listed at (cheapest in green, unlisted last). No match: pick the event from a list. Then the price calculator. Nothing on the page is changed. |
| every site | sidebar | a **price calculator** at the bottom: a buy price and an ask price in any two currencies give the payout, profit, win rate and break-even **on viagogo and on StubHub**, each market's share learned from your own listings on it (with none: viagogo 90 %, StubHub 88 %). A buy price alone is enough to show what to ask for **×1.5, ×2, ×2.5 and ×3** of what the tickets cost, one line for each market Every price, rate or percentage box (here, on the cards, in the popup) takes a dot or a comma: 12,5 is 12.5, and a pasted 1.045,50 is 1045.5 |
| viagogo | my listings | a **Calculator** on each card: try another sell price and see what it would earn against the price you set |
| eBileta | sector list | a **− qty +** pill on every sector and, on the stadium map, a badge over each sector: `L2 \| 2` coloured by status for the tickets you want, `W105 \| 43` in blue for a sector that was read and has seats nobody has asked for, and a grey `E109 \| 0` for one with nothing to sell. A sector nobody has read gets none. **Clicking the number (or a badge) opens that sector's seat page.** Sectors eBileta has **removed** from the page (it drops them a few days after they sell out) stay on the tracked event, sold out, under a *Removed from the site* list with their last known price and the same pill, so tickets bought there can still be tracked. eBileta takes the sector's shape off the stadium map too; the outline is saved with the sector, so the extension draws it back (dashed) and badges it where it was — only the link to its seat page is gone. A sector lost before outlines were kept is rebuilt from your requests and listings, named and outlined from another tracked event at the same stadium. Above the free-seats strip, **price groups** (dearest first, one colour each, removed sectors included) narrow the strip and the map to one price; click it again for all. Opening a removed sector's seat page puts it back on its event if it was lost before this. |
| eBileta Kosovo | event page (`listaEventiPub.do`), seat page | the same as eBileta, switched separately in Settings |
| eBileta | seat page | the sector card at the top: free / taken / longest block and **blocks of at least N** — click a block to outline its seats |
| eFinity | seat map | badges over tracked sectors; click one for its sector card; click a block to outline the seats |
| Posttick | seat map | a badge strip under the map; click a sector to zoom the real map; click a block to spotlight it |
| viagogo | listing confirmed | reads the listing you just created (tickets, section, listing ID, event) and fills **Add a request** with it. The event is matched by date and name; the event and sector you add it to are remembered for that event's next listing, for the whole team. A listing that is already a request says so instead. |
| viagogo | event page | the drawer at the bottom: one scan of the whole listing list, every section ranked by display price with your listings, gaps and graphs. See [the viagogo event drawer](#the-viagogo-event-drawer). |
| viagogo | my listings | under the search bar, **My listings**: every listing of yours (all pages, as saved), grouped by event, one short line each — `section \| tickets \| price \| win rate \| status` (its request's status: OK, LOW, SPLIT, SHORT, not scanned, done, or *no request*), then — once that event has been scanned in the last 30 minutes — the gap to the cheapest other seller in the section: `+$15.00` above it (red), `−$5.00` the cheapest by that much (green), *alone* when nobody else sells there, *sold* when the scan saw it sold. Its own search box narrows it to a section (`e10` keeps E105 and E106), a listing number or a word of the event. Click a line to search viagogo's list for that listing number (through the address, every tab); the searched one is marked, with **Clear search**. Active and pending only until **Show all**; the box and each event fold. The search bar is found by what it is (a search field); without one the box goes above the cards. |
| viagogo | my listings | **Scan all listings** (in the sidebar, or *Scan listings* in the popup): every listing you have on viagogo, in every status (active, pending, deactivated, expired), read from viagogo's own list of your listings (`/listings/getListings`, the same way My Sales is read) — 100 a request, no page turning, nothing clicked. It is saved as one complete read and compared with what was stored: new listings, price, ticket and status changes, sold-out ones, requests whose quantity no longer matches, and stored listings that are no longer on viagogo at all (reported, never changed). "Listing performance" is not in that list, so the text a card last showed is kept. It also reads `PreDelivered` (tickets uploaded, or "Instant download pending"): the app's Inventory offers a lot for an uploaded listing no lot covers. |
| viagogo | my sales | the sales sidebar: every sale with its profit and win rate, grouped by event and section. See [Your viagogo sales](#your-viagogo-sales). |
| viagogo | sell pages | saves viagogo's "just sold" toast and shows the event's last sales, with **Get last sale now** and **Reload this tab**. See [viagogo last sales](#viagogo-last-sales). |
| eBileta | checkout | the drawer that fills the ticket holders from your buying accounts and records the purchase. See [Buying](#buying). |
| viagogo | my listings | one Seat Tracker line in every listing card (request, status, profit in lek, win rate, what teammates ask for the same sector, **Delete request**) and the sidebar list with totals; **Add as request** for cards that are not requests yet. See [viagogo, prices and profit](#viagogo-prices-and-profit). |

**Settings → On-site panels** switches the sidebar per site and page, and the badges per site, with a
master switch for everything. All on by default. It also holds this PC's **Take part in scheduled
viagogo listing scans** (on by default; see [Scheduled listing scans](#scheduled-listing-scans))
and **Let Seat Tracker select seats on eBileta** (off by default; see [Holding seats](#holding-seats)).

---

## Holding seats

Off until you turn it on: **Settings → On-site panels → Let Seat Tracker select seats**, per PC.

On **eFinity**, choosing a seat puts it straight in the Summary — there is no basket step — so Reserve
picks the shortest run that fits and presses those seats. The drawer lists what is chosen and gives
it all back with one press. eFinity keeps no sign of you in the page, so it never blocks on being
logged in; it says so instead, because Payment will ask.

On **eBileta**, while you are logged in, seats go into eBileta's own cart:

- **click a seat** on the seat map, or **Hold N** on a block in the sector card;
- **Reserve N** on a request — from the sector list it opens that sector's seat page first — which
  takes the *shortest* run of free seats that still fits, so a run of six is not spent on a pair.

What keeps it in bounds:

| | |
|---|---|
| One file | every synthetic event in the extension is dispatched from `content/act.js`; a test fails if any other site script grows one, and it catches a constructor built through a variable too (Price watch's Update price goes through it too, with a price ticket: see [Price watch](#price-watch)) |
| A real press | a write needs the click happening now, or a ticket that click left behind — readable once, by that tab, for a minute. Nothing in the background can start one |
| A ceiling | never more seats than the request asks for, and never more than 12 a minute |
| Written down | every click goes in a log on this PC: Settings → On-site panels → *What this PC clicked* |
| Scans stand aside | held seats read as taken, so while this PC holds an eBileta cart it refuses to scan that site's events and drops its lease for another PC to take |

The cart strip above eBileta's own cart shows what is held, warns when eBileta says the seats are not
together, and has **Give them back**, which presses eBileta's own Delete on each one.

**Seat Tracker never buys anything.** It presses seats and nothing else — never Payment, never
checkout, never a terms box. Finishing is yours.

---

## Notifications

Desktop and phone (ntfy) for: **Tickets available now**, **Running low**, **Back to OK**, **No longer fillable**,
**Scan failing**, **Scan working again**, **New event**, and an optional **Summary** — each with its
own desktop and phone switch, plus quiet hours, mute, cooldown, confirmation of "No longer fillable"
and action buttons. **[NOTIFICATIONS.md](NOTIFICATIONS.md)** explains every case.

Four come from the boxes you tick per event ([Features per event](#features-per-event)), each with
its own switches too: **Last sale on viagogo**, **Estimated sales** (tickets gone between two stored
scans; on StubHub "removed"), **Cheapest moved** (a section's cheapest listing, against the scan
before) and **Not scanned lately** (a Scan reminder turned stale: no stored scan, scheduled or by hand, in 3
hours), on viagogo and StubHub alike. **Sectors on sale** goes only to the people who
ticked it on the event, and **Scan failing** to the request holders and the people who ticked it.

Four come from [Price watch](#price-watch), to you alone and through mute and quiet hours: **Competitor
ahead** (with **Update price**), **Price updated**, **Price update failed** and **Price watch PC offline**.

Three come from [Sync listings](#sync-listings-from-the-app) in the app, to you alone and through mute
and quiet hours: **Listing sync started**, **Listing sync done** and **Listing sync failed** (the last two
in Inbox too, never as a pop-up on a PC).

Three more are about the tickets you bought: **No tickets yet** (a ticket with no PDF, or a mobile
transfer not received, 7 days and again 2 days before its event) and **Reservation not confirmed**
(48 hours after you marked it), each sent once and held by quiet hours and mute; and the highest
alert there is, 🚨 **Double sale risk**: a ticket sold (on viagogo, on StubHub, or elsewhere), or maybe
sold, still on another active listing. It comes **every minute** until the tickets are off that
listing: a phone push (one PC a minute, through mute and quiet hours, with **Taken off**), and on every
PC signed in as you a pop-up that stays, an alarm sound, a red **!!** badge and a red banner in the
popup and the sidebar (with **Done**). It cannot be switched off. A PC also matches a viagogo sale to
its tickets by its seats, as the app does, so the alarm does not wait for the app. StubHub listings
show in the popup marked **StubHub**, with **Sold on StubHub…** (order number and which tickets); they
are added in the app. Your tickets are yours alone, so a PC works these out only for whoever is
signed in on it.

**Shared tickets** (teammates who bought together, set up in the app) are the exception: every
partner sees them, everyone's listings of them and the sales that took them, and may list them on
their own accounts at once. A sale of them by anyone sends 🚨 **Shared tickets sold** to every partner
at once (priority 5, through mute and quiet hours, a pop-up that stays with the alarm sound on their
PCs), and the double sale risk covers every partner's listings: any partner's PC that is on pushes each
partner their own ("Call Alex: it must come off Alex's viagogo listing"), and **Done** or **Taken off**
is anyone's. The popup marks a listing holding shared tickets **Shared**, and its **Sold on StubHub…**
offers them too. See [NOTIFICATIONS.md](NOTIFICATIONS.md#-shared-tickets-sold).

Alerts are **per person**: about your own requests, to your own ntfy topic, on the PCs where you are
signed in — once each, no matter which PC ran the scan.

**Every PC starts silent.** Signing in on a machine does not make it start showing notifications,
which matters most on a shared or always-on one. Settings → Notifications → **On this PC**:

| | |
|---|---|
| **Silent** (the default) | nothing about requests appears on that PC. Your phone still gets everything, and so does any other PC you have switched on |
| **Follow mine** | that PC shows whatever your account's Desktop column says — how it behaved before |
| **Its own** | that PC has its own per-kind switches and its own quiet hours, whatever your account says, so it can show a kind your account has off, or stay quiet at night while another PC does not |

Phone pushes are untouched by any of it — a phone is not a PC, and the push goes out once from
whichever PC found the change. Trouble with a PC itself (signed out, alerts not sending) still shows
on that PC either way, because nothing else would tell whoever is sitting at it. *Scan failing* reaches everyone with an open
request in that event and whoever ticked it there; *New event* reaches the whole team.

Phone setup: install the **ntfy** app, subscribe to a long, hard-to-guess topic, paste it into
**Phone → ntfy topic**, press **Test**.

---

## Things worth knowing

- **Every time is on the 24-hour clock** (2026-12-11), in the extension and the app, whatever language
  Chrome or the phone is set to: "20:45", never "8:45 PM". A site that writes 12 hours (eBileta and
  Posttick titles, viagogo's "Sat, 26 Sep • 8:45 PM") is turned before saving (`SK.util.to24h` in
  `core/util.js`, at each place scanned text is saved), and the database turns it again on every write
  (`public.to_24h` and the `clock_24h` trigger in `supabase/schema.sql`), so a PC on an older version
  cannot store a 12-hour time. Running schema.sql turns what was stored before, once. Shown times use
  `SK.util.fmtClock` / `fmtTime` / `CLOCK`, never a bare `toLocaleString`. Time boxes (quiet hours) are
  typed `HH:MM`, not the browser's picker, which shows AM/PM in some languages; `2045` and `20.45` work too.
- **A past event's requests delete themselves** (2026-12-22): 3 days after the event's day has ended
  at its venue (the venue's time zone, none: Tirana), every request on it goes, open or done, with its
  status and its minimum profit. Lots that filled one stay, unlinked; the event and its listings and
  sales stay too. An event with no day yet, or postponed, keeps its requests. The database does it by
  itself every hour (`public.drop_past_requests`, run by pg_cron, which running `schema.sql` turns on),
  so no PC has to be on; the PCs and the app drop them at their next sync.
- **Chrome has to be running and the computer awake** — on at least one PC of the team. The others
  reuse that PC's scans. With all of them closed, nothing is scanned and nothing answers.
- **Connection problems.** If syncing keeps failing, an orange box says whether this PC is offline or
  online but blocked from Supabase (VPN, firewall, network filter, blocker extension, or a Supabase
  outage), since when, and the browser's own reason. It retries every 30 s, clears itself after the
  next good sync, and has **Retry now**. A single failure right after waking from sleep is not shown,
  and a Supabase outage never signs anyone out.
- **eBileta scans use your browser session.** If you are logged out, you get *Scan failing* once and the
  last good scan is kept. Don't scan while you're mid-checkout on eBileta in the same browser.
- **Posttick prices** come from a checked price table for the Max Amini Tirana show and from each event
  page for other shows, in the currency the page sells in (its schema.org `priceCurrency`): euro in
  Tirana, Düsseldorf (both halls) and Hamburg, dollars for Max Amini in Istanbul. The buy price and the
  face values carry that currency.
- **Posttick seats posttick sells no ticket for.** A seat counts as free only if posttick's map leaves
  it open *and* its category has a ticket on the event page. posttick's cart turns any other seat
  away with an error, even when the map lets you pick it. At Tonhalle Düsseldorf (05.01.2027), 15
  seats of **2. Parkett B links** (rows 1–4) are drawn **NO FOR SALE** but were left open; the same
  seats in 2. Parkett F rechts are booked. They are not free (before this they were counted free).
  House categories such as FOH, CAMERA & TECH, VENUE HOLDS and D are treated the same way.
- **Posttick venues.** The newer posttick titles end in the city alone (`... - Düsseldorf - Germany`),
  and both Düsseldorf shows say the same. So a posttick event takes its venue from the hall its page
  names (its schema.org `location`): **Mitsubishi Electric Halle - D.LIVE** on 04.01.2027,
  **Tonhalle Düsseldorf** on 05.01.2027, **CCH - Congress Center Hamburg** on 11.01.2027. A newly
  tracked event is placed at its venue once its page has been read, never by the title's city. An
  event placed before keeps its venue; only the venue text in the lists changes.
- **Posttick seats re-priced for one show.** posttick can move seats to another price for one event
  without redrawing the chart, and its map colours and prices them by that. Every scan reads those
  changes and prices each seat as the map does. In Düsseldorf, 73 seats of D (and some of C, 2, 3,
  22, 23) are drawn CAT 4 (130 €) but sell as CAT 5 (90 €). 360 of J (and some of 15, 35) are drawn
  CAT 9 (40 €) but sell as CAT 10 (30 €). Before 7.13.2 they were scanned at the drawn price, so the
  price dots, chips and blocks were wrong there until the next scan.
- **Posttick sections drawn in pieces.** A section can be drawn as more than one piece under one name:
  in Düsseldorf (Mitsubishi Electric Halle, 04.01.2027) each side bench, **Sperrsitz links** and
  **Sperrsitz rechts**, is two pieces (seats 91–116 and 1–90 on the left). The pieces are one sector,
  scanned whole, and the bench runs end to end, so seats together are found across both. A layout
  read before 7.13.1 is read again once. Tonhalle Düsseldorf (05.01.2027) draws two centre blocks
  that way, odd seats left of the aisle and even ones right: **3 . Parkett D rechts** is the whole of
  3. Parkett D, and **Rang D links** the whole of Rang D (posttick's own names, typos included, as
  are **3 . Parkett** and **3 . Par kett C links**). Each block is one sector, and seats together stop
  at the aisle, between seats 1 and 2.
- **Posttick halls drawn on floors.** A hall with a balcony can be drawn as floors, which posttick's map
  shows stacked. In Hamburg (CCH - Congress Center Hamburg, 11.01.2027) the **Parkett** floor holds
  Parkett Links/Mitte/Rechts and Hochparkett Links/Mitte/Rechts, and the **Rang** floor holds Rang
  Links/Mitte/Rechts and Seitenrang Links/Rechts. All 11 sections are sectors, scanned like any other.
  Before 7.15.0 a chart on floors read as no sectors at all, so its layout is read again once.
- **Posttick dates.** The older pages put the day and time in the title, day first
  (`11.12.2026 - 7:00 PM`); the newer ones only the day, month first (`12/15/2026`). So the start is read
  from the page itself (its schema.org `startDate`, on the venue's clock) and saved as the event's date.
  A title date that reads only one way is read that way (`12/15` is 15 December); one that reads both
  ways (`12/11`) gives way to the date the page states. The date is what tells the shows of one tour
  apart, on viagogo too.
- **eFinity standing areas** (PARTER, FAN PIT) publish no seat data; they stay NOT SCANNED.
- **eFinity bar tables.** Each `BARSKI STO` is its own article, so asking for "a table" would mean
  picking one of a dozen sectors and hoping. The **Bar Table** sector stands for all of them, one row
  per table, and answers the question you actually have: how many tables can take your group.
  A table counts only when **every** seat is free: eFinity will not sell fewer than four of the six,
  so the one or two left at a part-sold table cannot be bought by anyone and are not free to you.
  `6 free · 3 options` means three whole tables. Search it as `bar table`, `tables` or `sto`; a
  numbered `bs12` still means that one table.
- Storage writes all go through the service worker, so the popup, the sidebars, phone commands and
  auto-checks can never overwrite each other. Between PCs the shared database decides: the first PC
  to record a change wins, which is what keeps the same alert from being sent twice.

---

## Adding another site

A site is one adapter file in `sites/` plus one small content script. The adapter only fetches and
returns plain seats `{ row, label, x, y, free, cat, id }`; blocks, options, statuses, alerts, commands,
the popup and the sidebar all work unchanged. The contract is documented at the top of
`core/registry.js`. Register the file in `background.js` (`importScripts`) and `manifest.json`.

---

## Tests

| Command | What it checks |
|---|---|
| `node --test tests/*.test.js` | also: StubHub in Features (`features.test.js`, `features-worker.test.js`, phase 5): the Marketplace boxes on a StubHub link alone (Last sale not), Not scanned lately keyed apart from viagogo's same number, "removed" and Cheapest moved against any StubHub scan in the same currency, clicks opening StubHub, the summary's market line · both platforms in one list (`market.test.js`, `mergeScans`): sections by map sector through the names, pairs counted once and what never pairs (no sector, another row or quantity, over 2%), ranks per platform, the cheapest anywhere, dollars, no rate last, the platform filter · section names (`names.test.js`): a name's key the same in JS and SQL, matching by the usual rules (certain, a suggestion, a tribune, none), the event's own name over the venue's, `sectorFor` answering matched / zone / off from the list, the names a stored scan adds, the Sections check · the listing score (`score.test.js`, `events.test.js`, `market.test.js`, `handmade.test.js`): every point of the curve and 100+, sell price as shown × (1 + margin) less the cut, the listed price, the multiplier's breakdown, the margin measured from your own listings only (a teammate's never), one set on this PC beating it with the measured one beside it, a stored scan's (an old one's converted) or the default (25%), score settings saved before the formula change brought over, the 25th percentile per ticket, each adjustment at its points and caps, the event score, best sections, Under review, priced of, low data, no rate, a split section at its dearest, several prices as a range and a price picked, known prices as labels, learned prices left out, a listing's own score, the snapshot a stored scan keeps (and not making a scan worth saving), the price list pasted, currencies by country, the stage of every kind and Passed held and dropped, Save for team (a new event with its venue sections, a hand-made event given only the missing ones, a ticket-site event's unmatched sections reported, amounts of 0 skipped, a guessed event asked about first; on a ticket-site event the team's price per viagogo section, set, dropped back to automatic, read fresh first, the event's other viagogo memory kept), a score setting saved alone keeping the others · Features per event (`features.test.js`, `features-worker.test.js`): the 8 boxes, their states in order, whose box runs, Watch seats in the sweep timers, the load line, stale viagogo events, the market moves and their texts, the pushes claimed once per person, the summary's features lines, Save refusing a box that can't run · a ticket site on a hand-made event (phase 3): the hand-made events a site event looks like (a shared viagogo event first, then the same venue and day; Keep apart; never another site event), the question and the answers in words, Add ticket-site link loading the site event and asking with the dry run, Back taking a loaded one away, Merge with a full pull after, Keep apart written once · viagogo links pairing exactly (phase 2): a listing, sale or last sale to the event that links its viagogo event before any guess (a request still first), linked events left out of the guess, the last-sales scan list from links (cancelled, over and left out not scanned), the question before Save in words, New event filled from a viagogo event, Save asking first and Link and save moving, a link taken away moving nothing · events with no ticket site (`events.test.js`, `handmade.test.js`): titles built per type, viagogo and StubHub links, the form's checks (required fields, warnings, a taken link, a taken slot, TBA against TBA, cancelled ignored), local times in Tirana, Istanbul and Düsseldorf across a clock change, venue sections and ranges, matching a site's venue text; never scanned, swept or timed, no requests, lots with Bought on, Delete refused with what is on it, a ticket-site event given its venue and time while the slot is free; a viagogo listing paired with a hand-made event and its venue section (`listings.test.js`) · ticket statuses (each stage from its fact, when an event is over, badges, a status set by hand holding until the facts move, a reservation reserved and then sold once confirmed, a ticket come, when an event is from its title or your listings), the alerts about your tickets (none 7 days and 2 days before, worse when listed or sold, counted and frozen lots, a reservation unconfirmed after 48 hours, a sold ticket still on another listing, never from a guess, and what each says), the checkout drawer's tickets (one per seat, waiting for its PDF), sales, last sales and their scan, face values, the required version (from a Store copy only, its own version, Update now, the restart into a downloaded version), removed eBileta sectors, stored-scan rows, stored scans listed without their rows and merged with the copy that has them, three or more stored scans as a timeline (each listing followed by ID, or by look signed out) · viagogo market: your pinned listings kept out of other sections, ranks with ties, verdicts, sold listings, sections without a map id, event page addresses, viagogo's filters in the address · the team's stored scans (`tests/scandays.test.js` and `market.test.js`): a scan's kind and currency, its summary (stats, gone / fewer / new / more and their value, per section), the skip rule on both sides of each line (2 vs 3 listings, 1.9% vs 2% tickets, 2.9% vs 3% cheapest, a section come or gone, a day old, another kind), a day's record (first and last, low and high, sold from the deltas, gaps, two kinds), the UTC day; the gate (signed out, a recent scan no longer holding a scan by hand, a lease held, this PC's too, a claim lost, go), holds, and the roll-up (the 168-hour cutoff, grouping, a full page, summaries worked out for old scans, changed and exists skipped, 30 days a run) · seat rules: the status table from the original spec (both row-ordering modes), aisles, backwards seat numbers, rotated rows, price filters · viagogo: dates as each site writes them, matching a listing to its event and sector, remembered pairings · money: prices as the sites write them, eBileta's price block, rates per day, buy price per site, the profit example above · eBileta Kosovo: its own site next to eBileta, its sector list (from real markup), seat pages with euro prices |
| `node --test tests/changes.test.js tests/release-notes.test.js tests/changes-repo.test.js tests/whatsnew.test.js tests/whatsnew-worker.test.js` | versions and What's new: a note in `changes/` read (front matter, CRLF, case, its errors naming the file), the next version from the notes (feature: minor, fixes: patch, `--major`, nothing to release), the changelog entry and `core/changelog.js` written only after every note reads, a branch that changes the extension without a note failing (and `main`, a release commit and `docs/` or tests alone passing), every note in this repo reading; one list from the database and the bundled changelog (the database's copy of a version winning, newest first, the extension before the app on a day), Fixed from Notes (done shared notes only, never a personal one), headings and where labels, **Updated to** only when newer and never on a first install, the filters; the service worker sending its changelog once per version and again after a failure, `whatsNew` with the writer's names, `seenWhatsNew` keeping the rest of the settings. Also `tests/db/schema.test.mjs` (the `changelog` and `notes` tables, `changelog_add`, who may read, change and assign a note) and `tests/browser/popup.mjs` (== What's new: the line, its button, ×, the Updates card) |
| `node --test tests/listscan.test.js tests/listscan-worker.test.js` | listing scans: scopes and their labels, the team's and an event's interval, what a scope resolves to (IDs from the layout, names when there are none, nothing in scope and why), filtered addresses on both sites, the schedule (most overdue first, left-out, cancelled and over events skipped, only pages scanned by hand once), a scan by hand covering its scope or not; the service worker: one lease per site, the background tab, the pace, a filtered page with no list loading everything next time, skips, failures and the bot-check pause |
| `node --test tests/stubhub.test.js` | phase 4: My listings / My sales pages, the seller from `session_userGUID`, the three seller addresses and nothing else, your events and each one's listings (StubHub's words, the payout of what is left), your sales (order, listing, event, total payout, Delivered not paid, General Admission no seat, nothing of the buyer) · `listings.test.js`: a typed StubHub listing taken over by a read one (same ID, the lot's viagogo event kept, the event by StubHub link, the sector by StubHub's name, the unseen typed one reported), a read sale over a typed one (Paid kept), team prices by market · `ticketalerts.test.js`: H5, a lowered StubHub listing stops its alarm, viagogo's count never does · reading a StubHub event page (`core/stubhub.js`, scrubbed stand-ins of stubhub.ie): event addresses and numbers, `__INITIAL_STATE__` from its script (braces in strings), the event's name, start and venue, a listing as a row (section id, zone, row, "To Be Defined", price without fees, quantities, My Listing, face value), the pages the list loads read once each and how far they reach, StubHub's section list, filters vs the fees switch and advert keys, the fees switch (page, address, state), the address without fees, signed in or out, the robot page; a StubHub scan's market, kind `sh|<currency>` and "removed" · `scandays.test.js`: StubHub's own stored list, lease `shscan:` and hold, one daily record per platform |
| `node tests/browser/stubhub-event.mjs` | a stand-in stubhub.ie event page in Chrome (its state, the fees switch, a list that loads 20 more when scrolled, Sign Out / Sign In, the robot page): the drawer opening, Scan scrolling the list to its end (also when the list scrolls inside its box) and reading the page's own answers, Scan with the fees on opening the page without them and scanning there, another filter on = scanned as it is and not stored, Prices without fees, My Listing, the subtitle signed out of StubHub, every complete scan stored as a StubHub scan (market, kind, mine, section names) with the event held while it scans, a scheduled scan's tab scrolled step by step by the worker and stored, nothing scanned in a tab with no job, the robot check pausing for 6 hours, Create event from this page / Add to with StubHub's link, no Last sales tab; one list with the event's stored viagogo scan (platform switch, chips, dollars, ranks per platform, cheapest anywhere, the pair counted once, unmapped names, the Changes switch) |
| `node --test tests/maps.test.js` | venue maps (`core/maps.js`, also in the app): matching an event to a drawing by its sectors, venue and sites, the check a drawing must pass, the JSON surviving the trip to the database, each `supabase/maps/*.sql` holding its JSON |
| `node tests/db/schema.test.mjs` | venue maps: every drawing stored, members read and admins write, 12 bad drawings refused, a file run again changing nothing, a redraw replacing the row, a deleted venue not brought back · section names: `name_key` equal to the JS key, the copy of old viagogo picks on the creating run only, the table's rules, the team reads and writes, `sync_status`, a name added, mapped, overridden, deleted and marked Not a section reading again everyone's listings, sales and last sales, a not-mapped name filled, a rerun changing nothing · the listing score: `sector_prices.source` (typed unless it says otherwise, typed or learned only, old prices that equal a purchase marked learned), `events.stage_pin` and `pinned_over` (Passed the only pin, set over listed or review only, always with what it was set over, never on a tracked event, Undo clearing it) · Features per event: the switch-over ticking Sectors on sale once (never again after an untick), the trigger's keys and number limits, read by the team and written by its owner only, `sync_status`, merged events putting two rows together, `delete_event` with ticks, `vg_scan_latest` · handing tickets to a teammate (Transfer): `offer_transfer`, taken back, declined, accepted; the whole lot and part of one (a new lot with its share of Spent, the rest left on yours), what never goes (a frozen or shared lot, sold, reserved, listed or sold-elsewhere tickets, more than are free), one offer per lot, the teammate's own account, a ticket number they have already, the moved PDFs the new owner may read and delete, `file_in_use` for the sweep, `sync_status` · a ticket site on a hand-made event (phase 3): `merge_into_site_event` refusing the wrong pair, a stranger and a gone event; its dry run; two people's lots, tickets, listings, sales, last sales, scans, days, alerts and prices moving, sector codes mapped (unknown ones none), the number kept or swapped, links put together, archived marks and buy limits following, a third event's slot left alone · viagogo links (phase 2): the links filled in once (one found on two events skipped, a second run changing nothing), link_event_items dry run against apply across two users (sector from the section text, a held listing staying, named lots only your own), a scan stored on the event that links it · `supabase/schema.sql` on a real Postgres: runs twice without losing data, members only, numbering, leases, "alert once", commands handled once (an alert about your tickets kept sent for 60 days, a command for 2), listings, sales, accounts and purchases private to their owner, the team's stored viagogo scans (the old per-person rule, index and newest-two trigger dropped, duplicates collapsed, the currency filled from the rows, the market tables gone; read by the team, written only through `save_vg_scan`: add, automatic `recent`, replace the newest, `stale`, `older`, `duplicate`, the `bad_scan` cases; `delete_vg_scan` the newest only; `compact_vg_day`: not due, empty, changed, done with the newest scan's name, exists; `sync_status` counting the team's), team prices without payouts, tickets (frozen lots set once, a ticket number once per person, a status set by hand only from the known ones and always with what it was set over, a ticket coming as a PDF or a mobile transfer and counting as come once its PDF is in, reservations (their owner's alone, joined to their sale when it is read and is the only one, left for you to pick otherwise, gone without a trace when cancelled), one active listing per market, no more unsold tickets than a listing lists, links and PDFs their owner's alone, a private bucket with a folder each), venues (the seed, one name per city, `check_venue`), events with no ticket site (`site` null only with `site_id` null, the hand-made required fields, the slot rule with TBA and cancelled, links bad, taken and tidied, `delete_event` counting other people's lots through their privacy, the purchases key that restricts, ticket-site events given their venue and day on a rerun), cascades |
| `node tests/browser/stubhub-listings.mjs` | a stand-in stubhub.ie My listings page and StubHub's seller addresses (`tests/browser/fixtures/stubhub-my.mjs`): the sidebar reading by itself, your events then each one's listings page by page, plain GETs a moment apart, the whole list handed over as StubHub's, a typed listing taken over, one StubHub's list does not have reported and left alone, viagogo's not shown, Scan listings again, the page script refusing any other address and any page but My pages, signed out (says so, asks nothing), StubHub answering 401 |
| `node tests/browser/stubhub-sales.mjs` | the same stand-in's My sales page, every sale carrying a buyer: every sale read 20 at a time, nothing of the buyer leaving the page script or reaching the extension or the screen, PAID Complete and DELIVERED not, a sale typed with Sold on StubHub… taken over, grouped by event, Scan sales again with nothing new |
| `node tests/browser/ebileta-ks.mjs` | eBileta Kosovo's event page built from its real markup: the sidebar on `listaEventiPub.do`, Track this event as idSM 1215 with its 14 sectors, pills and map badges (`L2|2`), the sidebar's sector search, a sector opening on `eu.ebileta.al` |
| `node tests/browser/viagogo-event.mjs` | the Sections tab: the count on the tab and the bar's warning, a name mapped as a tribune (what is sent, the note), Not a section, Undo, Delete, and Use these as the venue's sections (asked first) · the listing score: multipliers on every listing with what it is listed at and the breakdown in its tooltip, the margin box (kept on this PC, Auto), the buy link of a known event, section scores, the score and margin lines, how a score is made, the Score filter and Best score in both layouts, the prices panel (a row for every section with listings, the price in use in its box, known prices as labels, paste, Use here keeping only what differs and scoring at once, Save for team per viagogo section and back to automatic, its questions), a section with several prices (multipliers as a range, the cheaper price picked and put back), the Stage line with Passed and Undo passed · Features in the bar on a page that belongs to an event (the checklist, a tick saved and shown), none signed out · the bar on a page no event has (Create event from this page filled from the page, Cancel, Add to #n asking first, Link and save), the page address filled into an event linked by number · the event drawer on a stand-in event page built from real viagogo markup: the page's layout sent once, one scan pressing "Show more" to the end with no reloads, every listing sorted into its section, ranks, gaps, verdicts, eBileta seats, profit, graphs, the table's search box, By price and its filters, stands, the scope next to Scan (the event's default, Everything, Sectors with listings, Tribunes with listings, Pick sectors…), every complete scan stored (with the tracked event and a summary, no question when nothing changed, a newer one stored meanwhile, not when partial, filtered or signed out, the first one by hand starting automatic scans; this PC keeping the listings of the newest 2), Changes (every stored scan with a box and its PC; two ticked listing by listing; three ticked as a timeline, the oldest's listings fetched once from Supabase; unticking back to two; no Reset), × on every stored scan (asking first; the list changed meanwhile), the Auto scans box (what, how often, each page's state), Pick sectors… starting from the team's listings, Everything on a filtered page opening the whole list, a section picked on the map scanned where it is, a scheduled scan's tab paced by the worker (stored as scheduled; reloaded once on its section; kept to the scope; not stored after a recent one), a scan gone from Supabase dropped here, the Last sales tab, Stop, and a refresh clearing the scan on screen |
| `node --test tests/fx.test.js` | the daily exchange rates from Iliria'98's page (a trimmed copy in `tests/fixtures`): the buy rate of USD, EUR, GBP and RSD, the time it last updated them on Tirana's clock in winter and summer, a page with no dollar rate or a rate over 25% from the last saved refused, read every 12 hours (not before, not again when another PC just read them, an hour between failed tries) and saved with its source and time, and the line under an amount in lek |
| `node --test tests/preview.test.js` | reading a stadium before tracking it: it goes through the same adapter, refuses on an event that is already tracked, skips the sold-out sectors, writes nothing at all to Supabase, and the map's three badges say wanted / free-but-unasked / nothing, with silence for a sector nobody has read |
| `node --test tests/pcnotify.test.js` | desktop alerts per PC: a fresh PC is silent for every kind and says why, "follow mine" reproduces the old behaviour exactly, "its own" overrides the account in both directions, per-PC quiet hours still let "tickets available now" through, and both places a notification can appear ask the same question |
| `node --test tests/act.test.js` | the write boundary: only the two named files may act on a ticket site (a third one appearing fails the test), holding seats is off by default and per PC, and the acting file has no fetch, no submit and no way to run without a real click · the price ticket: `viagogo-price-act.js` presses only through it, takes it from the service worker only, on my.viagogo.com only; one per tab, 2 minutes, one listing, a lower whole price within the max drop, 3 opens, 1 Update, 6 an hour, an error after Update |
| `node --test tests/pricewatch.test.js tests/pricewatch-worker.test.js` | Price watch: settings and the per-event interval, which rows count as ahead (section, shown price, quantity), the ratio from the scan or the last round, the suggestion rounded down, profit and loss, first / new / refresh, a teammate named, over max drop, the checks before an update, every text; the service worker: when a round is due, the two-phase tab, alerts with their buttons (`price cmp=`), the refresh at priority 2, a failed round, every refusal of a press, an offline PC (once per outage, a waiting press expiring), the job from running to done or failed, the `price` command |
| `node --test tests/reviews.test.js` | lot review (docs/plans/lot-review.md): the owner's 2 tickets for 50 € expecting 100 € (big, small, loss, unsold), the fixed 25% margin with no expected payout, a lot's price per day from its listings' history (cheapest live one, Inactive and Sold ending it, 30 changes = partial), a section's market per day in the listing's currency (stored scans made a day's record), r lent from the nearest day or the event, positions in listing prices (never without an r), too dear / dear and it paid / about right / maybe too cheap / no market data, selling in the first 3 days from the scans or last sales with k, price by days before the event, the four price styles (and from the price alone), bands from the quarters of your costs, group figures with the market's sell-through, the advice only from 5 lots and by the money involved. Also `market.test.js` (`shownRatio`, a day's r) and `tests/db/schema.test.mjs` (expected payout: the owner's, stamped when typed, never shown to a teammate, a transfer's two lots) |
| `node tests/browser/viagogo-price.mjs` | a stand-in My listings card and its Edit your price dialog in Chrome: Adjust price, the Current price checked, the box typed, the Update price button pressed only when it shows the new price, the read-back; refused on a changed price, no price box, a second dialog, viagogo's error, the robot check and the hourly limit |
| `node tests/browser/viagogo-minprofit.mjs` | the minimum profit's line on stand-in viagogo price screens: the section typed on Seat details kept for the tab (and nothing else), the price step's line under the box at, under and over the floor, the request picked by ticket count and by hand, the section from the "2x e-ticket" panel once opened by hand, a section with nothing of yours, no price box; the Adjust price dialog for the card pressed, a dialog no card opened, the card's Below minimum; nothing on viagogo's page set or pressed |
| `node tests/browser/popup.mjs` | Settings → viagogo score (the defaults shown, percentages saved as fractions, a weight held to 0–20, one field per save) · Features per event: Not scanned lately with Open on viagogo, Features… first in both menus, the 8 boxes in two groups, greyed boxes with their reason and fix, who else has a box, the load line, a tick and a number saved, the Features line, Sweep: Default, Add ticket-site link · Same event? (Merge… asking first, Back, Keep apart) and Add ticket-site link (Load, the question, Back taking the loaded event away, Merge) · Make this an event on a listing group no event has (filled from it; Save asks, Back, Link and save) · the popup opened in Chrome against a stand-in service worker: it loads without throwing (a name used before it is declared, or a `core/*.js` missing from its script tags, only shows when someone opens it), every listing is drawn in its own group, the Active / Pending / Deactivated / Sold chips count and filter, the search box narrows and says which reason it found nothing, **Revalidate all** asks for a sweep, a reservation shows on its listing with Confirm and Cancel (Reserved… only on active and pending ones), a listing's sales counted by stage in their colours, Events still works, a hand-made event's card and menu, Delete refused with Archive, Add → Request listing only events with a site, and **New event** (what is missing, the title built, a venue found by city, a taken slot and a taken viagogo link refused as you type, what is sent) · viagogo and StubHub listings: All / viagogo / StubHub chips with their counts, the SH pill, the filter |
| `node tests/browser/viagogo-sales.mjs` | the sales page in Chrome against a stand-in of `/sales/getSales`: the full scan, no buyer data leaving the page, sales grouped by event and section, the profit and what you get, a buy price typed on a section, each sale's stage and each event's count of them, and Scan new sales stopping at what is already saved |
| `node tests/browser/viagogo-lastsale.mjs` | a sell page in Chrome: the "just sold" toast read and saved, the price split per ticket, the same toast again skipped and a different one saved, Reload this tab staying on across reloads, and viagogo's bot page switching it off |
| `node tests/browser/ebileta-checkout.mjs` | eBileta's confirmation page in Chrome (captured, personal data replaced): every ticket's names filled from an account, one ticket edited, the order added as a purchase with its face value, what was paid (the fees apart) and each of its tickets (sector, row, seat, face value), a new buying account saved |
| `node tests/browser/viagogo-listings.mjs` | the listings page in Chrome with a real viagogo card: every field read, the line added to each card with the team's price and **Delete request** (which asks first and touches nothing on viagogo), the sidebar totals, **Add as request**, and a tab left open while the extension reloads shutting down without errors |

The database test needs PGlite once, outside the extension folder (Chrome refuses unpacked
extensions with some `node_modules` file names): `npm install --prefix ~/.cache/seat-tracker-tests @electric-sql/pglite`.
The browser test uses Chrome for Testing from Playwright's cache, or `CHROME=/path/to/chrome`.

---

## Files

```
manifest.json
background.js              service worker entry: messages, alarms, toolbar badge, UI state,
                           updates from the Chrome Web Store
release.sh                 releases on main (the version from changes/, the changelog, commit, tag),
                           then builds seat-tracker.zip (checks it first); --major, --zip-only
changes/                   one note per change since the last release (see Releasing a new version)
scripts/
  release-notes.mjs        the release's notes step: the next version, core/changelog.js, the notes deleted
  map-sql.mjs              supabase/maps/<id>.json into its .sql file (--all, --check)
  map-pull.mjs             drawings changed in Supabase back into supabase/maps/
  seatsio-map.mjs          a first drawing from a seats.io chart (posttick)
  site-check.mjs           an event's sectors and free seats, read the way a PC reads them
  site-node.mjs            the extension's site readers in Node, for the two above
  ask-pc.mjs               asks a team PC to read an event (the track command) and saves what it read
PRIVACY.md                 the privacy policy the Store listing links to
docs/
  webstore.md              the Store listing: texts, permission reasons, privacy answers, review notes
  plans/team-scans.md      the plan the team's stored scans were built from
  plans/listing-scans.md   the plan for scheduled listing scans, scopes and layouts
  plans/scan-devices.md    the plan for the scan PC picked per event
  plans/events-venues.md   the plan for events with no ticket site and venues (phase 1 built)
  plans/venue-maps.md      the plan for venue maps in the database
  maps.md                  adding a venue's map: the format, the scripts, the SQL
  plans/whats-new-and-notes.md  versions, What's new and the app's Notes
core/
  config.js                the Supabase project URL, the publishable key, the version
  util.js                  helpers
  events.js                events and venues: types, titles, links, local times, sections, the form's
                           checks (the database's rules), rows (also in the app)
  features.js              Features per event: the 8 boxes, each one's state, whose runs, the sweep
                           pace, the load line, stale viagogo events, market moves, the texts (also in the app)
  rules.js                 packing scans, blocks, options, status, the one-line format
  registry.js              the site adapter contract and sector lookup
  settings.js              defaults, validation, notification types, team/user/PC scope
  help.js                  the text behind every "?"
  viagogo.js               reading viagogo listings, matching them to an event and sector
  profit.js                money: prices as sites write them, rates, buy price, profit, win rate
  market.js                a scanned viagogo event: sections, ranks, gaps, verdicts, graph axes,
                           stored scans, what changed between two, three or more as a timeline,
                           each stored scan's summary, the skip rule, a day's record, viagogo's
                           discount r from the scanner's own listings (shownRatio, lot review)
  team.js                  what the team lists per section, and who else is in it
  sales.js                 viagogo sales: reading getSales, buy price, profit per sale and in total
  lastsales.js             viagogo's "just sold" toast: reading it, same-sale rule, price text, the scan plan
  stages.js                ticket statuses: each ticket's, a sale's money stage, when an event is
                           (and when it is over), whether a ticket has come
  ticketalerts.js          the alerts about your tickets: none yet near the event, a reservation
                           left unconfirmed, a sold ticket still listed, a shared one sold (and
                           what each says); what teammates share with you, merged in
  face.js                  face values handed from a ticket site to the viagogo drawer
  names.js                 the team's section names: keys (the same as the database's name_key),
                           matching a name, the list an event reads, the Sections check (also in the app)
  update.js                the required version, the Chrome Web Store page, version compare
  changes.js               the notes in changes/: reading one, the next version, the changelog's
                           checks, whether a branch needs a note (also in the app)
  whatsnew.js              What's new: one list from the database and the bundled changelogs, Fixed
                           from Notes, headings, the filters (also in the app)
  changelog.js             this extension's released versions (written by ./release.sh, never by hand)
  layouts.js               the marketplaces' section layouts: reading, the IDs a page is filtered
                           on, filtered addresses, Fill for a venue (also in the app)
  listscan.js              listing scans: scopes, intervals, the schedule, what a scope resolves
                           to, which PC scans an event (runnerOf), the texts (also in the app)
  pricewatch.js            Price watch: what is ahead, the ratio, the suggestion, profit, the checks
                           before an update, the texts (also in the app)
  returns.js               return on capital: days a sale's money was out (sold and deposit dates,
                           weighed), return per day, money-weighted totals, small stakes, badges,
                           the comparison (used by the app's Money → Return)
  reviews.js               lot review: a lot against its expected payout, its price per day against
                           its section's, too dear, sell at once, price styles, bands, advice
                           (used by the app's lot sheet and Money → Review)
  maps.js                  venue drawings: the check, matching an event to one (used by the app
                           and scripts/; the extension doesn't load it)
sites/
  ebileta.js  efinity.js  posttick.js   (ebileta.js registers eBileta and eBileta Kosovo)
bg/
  net.js                   the polite request queue
  supabase.js              sign in / out, tokens, the REST calls
  remote.js                pull and push the shared data, leases, the alert fan-out
  store.js                 this PC's copy of the shared data, with serialized writes
  events.js                events, requests, scanning, health, new-event check, hand-made events
                           and venues (create, edit, delete)
  alerts.js                what changed → which alert; the double-sale alarm and the shared
                           sale alert, to you and your partners; the Features pushes (last sale,
                           estimated sales, cheapest moved, not scanned lately)
  notify.js                desktop + ntfy delivery, quiet hours, mute, buttons
  commands.js              phone commands
  importer.js              export / import (new + the 3 old formats)
  fx.js                    the exchange rates to lek, every 12 hours (iliria98.com, buy rate)
  lastsalescan.js          the last-sales scan: one request at a time, leases, bot-check pauses
  scandays.js              the team's stored scans: an event's hold while it is scanned, daily records
  listscan.js              the scheduled listing scans: the site leases, the picked PC, the
                           background tab or minimized window, the pace, the scan-PC alerts
  pricewatch.js            Price watch: rounds, comparisons, its alerts, Update price jobs (the
                           price ticket handed to the tab), the PC-offline alert
  layouts.js               the layouts sent through put_layout, this PC's copy, a venue's for Fill
  names.js                 section names: added after a stored scan, the one-time build, mapping,
                           Use as the venue's sections
ui/
  app.css                  the shared look (light + dark)
  components.js            request cards, add form, sector card, help drawer, the New event / Edit
                           event form, venue picker and form
  lastsalewatch.js         one event's place in the last-sales scan (drawer tab, sell sidebar)
popup/                     popup.html / .css / .js
content/
  shell.js  sidebar.css    the sidebar for every site
  drawer.css               the viagogo event drawer
  page.css                 badges, outlines, push mode
  act.js                   the one file that presses anything on a ticket site (holding seats,
                           and Price watch's price ticket)
  checkout.css             the eBileta checkout drawer
  sites/                   ebileta-sectors.js, ebileta-seats.js, ebileta-events.js, ebileta-act.js,
                           ebileta-checkout.js, efinity.js, efinity-act.js, posttick.js, posttick-page.js,
                           viagogo.js (listings, sales, sell sidebar), viagogo-event.js (the drawer),
                           viagogo-lastsale.js (the sell pages' toast), viagogo-price-read.js (Price
                           watch: your listings from My listings), viagogo-price-act.js (Update price)
help/                      the full guide page
icons/
supabase/
  schema.sql               the shared database: tables, access rules, leases, numbering, listings,
                           sales, last sales, accounts, purchases, tickets and the listings they are
                           on, the tickets' PDF bucket, the price list, stored scans and their daily records,
                           the pages on the scan schedule, the platforms' layouts,
                           venues and events with no ticket site, venue maps
  maps/                    one drawing per venue: <id>.json and the <id>.sql to run in Supabase
  team.example.sql         who is on the team; copy to team.sql (not in git) with the real emails
tests/
  *.test.js                unit tests (node --test)
  db/schema.test.mjs       the database rules on a real Postgres
  browser/viagogo-listings.mjs   the listings page in Chrome
  browser/viagogo-event.mjs      the event drawer in Chrome (fixtures/: real viagogo row markup)
  browser/viagogo-sales.mjs      the sales page in Chrome
  browser/viagogo-lastsale.mjs   the sell pages in Chrome
  browser/viagogo-price.mjs      Update price in a stand-in Edit your price dialog
  browser/ebileta-checkout.mjs   eBileta's checkout drawer in Chrome
  browser/popup.mjs              the popup in Chrome
  browser/ebileta-ks.mjs         eBileta Kosovo's event page in Chrome
```
