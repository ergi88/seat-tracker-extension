# Seat Tracker in the Chrome Web Store

What to fill in on the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), tab by
tab, and what to do for each release. Everything here can be pasted as it is.

## Before the first upload

- On the dashboard's **Account** page: confirm the contact email (the Store won't publish without it).
  Google also requires 2-step verification on the developer account.
- `./release.sh` → `seat-tracker.zip`. Upload it with **New item**. The item ID shown after the upload
  is Seat Tracker's ID for good; its Store page is `https://chromewebstore.google.com/detail/<ID>`.

## Package

Built by `./release.sh`: only what the extension runs, `manifest.json` at the root. Each upload needs a
higher `"version"` in `manifest.json` than the last one.

## Store listing

**Name / summary** come from `manifest.json` (summary: *Read-only seat tracker for eBileta, eFinity
and Posttick: client requests, blocks of adjacent seats, desktop and phone alerts.*).

**Description:**

> Seat Tracker is a private tool for a small ticket-resale team. Team members need an account from the
> team to use it.
>
> • Tracks client requests (N seats together in a sector) against the live seat maps of eBileta
> (Albania and Kosovo), eFinity and Posttick, and alerts the moment a request can, or can no longer,
> be filled.
> • Finds blocks of adjacent seats and shows them on the site's own map.
> • Reads your own viagogo listings and sales to show profit per sale, warns before the same ticket is
> sold twice, and compares prices on viagogo event pages.
> • Keeps a price history of the team's events on viagogo (and StubHub, once turned on): on a schedule
> the team sets, one of its computers opens each event page in a background tab, reads the listings
> and closes it. Each computer can opt out in Settings.
> • Optional, off until you turn it on (Chrome asks first): the same on StubHub (stubhub.ie) event
> pages and your own StubHub listings and sales.
> • Shares scans across the team: one computer scans, everyone's requests are checked from that scan.
> • Desktop notifications, plus phone notifications through ntfy.
>
> • Price watch, per event, off until you turn it on: compares your viagogo listings with the cheaper
> listings around them and tells you when one moves ahead, with the price that wins your place back.
>
> Seat Tracker only reads the sites. It never logs in, pays or submits anything for you. Two
> exceptions, both started by you: on eBileta it can put the seats you click into the site's own cart,
> and you finish the purchase yourself; and on viagogo, which it otherwise only reads (clicking "Show
> more"), **Update price** on a Price watch alert edits that one listing's price, through the same
> guarded file, and nothing else.

**Category:** Productivity › Workflow & Planning. **Language:** English.

**Graphics:**
- Store icon: `icons/128.png` (128 × 128).
- Screenshots: at least one, 1280 × 800 or 640 × 400, PNG or JPEG. `docs/store/screenshot-1.png` is
  ready (1280 × 800: the popup's Events and Listings with the browser tests' made-up team and data).
  Use made-up data only, never real client names or prices: the browser tests draw the popup that way
  (`node tests/browser/popup.mjs`, pictures in `%TEMP%\seat-tracker-shots`).
- Small promo tile, 440 × 280, if the dashboard asks for it.

## Privacy practices

**Single purpose:**

> Helps a ticket-resale team fill its clients' seat requests: it tracks seat availability on eBileta,
> eFinity and Posttick, reads the team member's own viagogo listings and sales (and, when they press
> Update price on a Price watch alert, changes that one listing's price), and alerts the team on
> desktop and phone.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Keeps the sign-in session, the user's settings and a local copy of the team's data between syncs. |
| `unlimitedStorage` | Seat scans of large venues and stored viagogo event scans go beyond the default 10 MB. |
| `alarms` | Syncs with the team's database every 30 seconds, re-checks tracked events on a schedule the user sets, and paces the team's scheduled listing scans (one event page at a time, in a background tab that is closed afterwards). |
| `notifications` | Desktop alerts when a client request can or can no longer be filled, and the double-sale alarm. |
| `offscreen` | Plays the double-sale alarm sound (a service worker cannot play audio). Reason: AUDIO_PLAYBACK. |
| `scripting` | Registers the StubHub panels (the event-page drawer, and the sidebar on the user's own My listings and My sales pages) only after the user turns StubHub on and Chrome grants the optional stubhub.ie permission; they are unregistered when they turn it off. |

**Host permission justification** (the dashboard has one box for all of them):

> Seat Tracker only works on the sites it tracks: al.ebileta.al and eu.ebileta.al (eBileta seat maps,
> and its sidebar on event pages), efinity.rs and findloyalty-api.oblaci.rs (eFinity's seat map and its
> seat-availability API), posttick.com and *.seatsio.net (Posttick event pages and the seats.io seat
> charts they use), www.viagogo.com, sell.viagogo.com and my.viagogo.com (the user's own listings and
> sales, and public event listings for price comparison). It also connects to
> mqnukcyvjvifvgunhtpf.supabase.co (the team's own database and sign-in), ntfy.sh (phone notifications
> and phone commands) and iliria98.com (an exchange office's public page of exchange rates, read every
> 12 hours to show prices in lek). It runs on no other site. Optional, asked only when the user presses
> "Turn on StubHub": *.stubhub.ie (public event listings, read from the page the user has open, for price
> comparison; and the user's own listings and sales, read from StubHub's own lists while the user has
> their My listings or My sales page open and is signed in, buyer details dropped inside the page and
> never stored).

**Remote code:** No. Every script is in the package; the extension only exchanges data with the
services above: JSON, and iliria98.com's public rates page, read as text for its numbers.

**Data usage** (tick these):

- Personally identifiable information: **yes** (names and emails of team members and of the buying
  accounts they enter, birthdays of buying accounts).
- Authentication information: **yes** (email and password, sent only to the team's sign-in service).
- Financial and payment information: **yes** (purchase prices, sale payouts, deposits).
- Personal communications: **yes** (messages between teammates, phone commands).
- Website content: **yes** (seat maps, the user's own viagogo listings and sales).
- Health, location, web history, user activity: **no**.

Then tick the three statements: not sold to third parties, not used for purposes unrelated to the
single purpose, not used for creditworthiness or lending.

**Privacy policy URL:** `https://github.com/ergi88/seat-tracker-extension/blob/main/PRIVACY.md`
(PRIVACY.md must be committed and pushed first).

## Distribution

**Visibility:**
- **Unlisted** (suggested): not in search; anyone with the link can install it, and only team members
  can sign in.
- **Private**: only the Google accounts you list as testers can install it. Each teammate must be
  signed in to Chrome with that account.
- Public: not needed for a team tool.

**Regions:** all, or only the countries the team works from.

## Test instructions (for the reviewer)

Seat Tracker does nothing until someone signs in, and reviewers reject what they can't test. Give them
an account:

1. In Supabase: **Authentication → Users → Add user** (e.g. a `review@…` address, auto-confirm), and
   add it to `supabase/team.sql`, then run that file.
2. Paste into **Test instructions**: the email and password, then:
   > Sign in from the toolbar popup. Open any event on https://al.ebileta.al (Events list →
   > an event with a seat map) and press "Track this event" in the Seat Tracker sidebar, then add a
   > request in the popup. The popup shows whether seats are free. viagogo features need a viagogo
   > seller account and are read-only, except Update price on a Price watch alert, which changes the
   > price of that one listing of the reviewer's own.

That account sees the team's shared data (events, scans, the price list), but not anyone's listings,
sales, accounts or purchases. Every new version is reviewed again, so keep it. To lock it out between
reviews instead: `delete from public.members where email = 'review@…';` (running `team.sql` again
never removes anyone), and run `team.sql` again before the next upload.

## Every release

1. If the database changed: run `supabase/schema.sql` in Supabase first.
2. Raise `"version"` in `manifest.json`.
3. `./release.sh`, then **Package → Upload new package** → **Submit for review**.
4. Once it is published: popup → **Updates → Update now** on your PC, then **Require** it if every PC
   must run it (see the README, *Updating to a new version*).
