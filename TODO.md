# Seat Tracker — things to build later

Ideas that are wanted but deliberately not built yet. Each one says why it is
parked, so picking it up later does not start from nothing.

## Team prices on viagogo events that are not tracked

**What:** the event drawer shows teammates' prices only when the page belongs to
one of the team's events. Since phase 2 of events and venues (7.15.0) that is
exact: an event's viagogo links say which viagogo events are its own, and the
drawer offers **Create event from this page** or **Add to #n** on any other
page. So the gap is now only a page nobody has linked yet; there the team
column stays empty.

**Why it is parked:** small now. Linking the page (one press in the drawer's
bar) fills the column, and links the page for the rest of the team too.

**How to build it, if still wanted** (steps 1 and 2 are done: the
`team_prices` view has `l.vg_event_id`, and `bg/remote.js` `toTeamPrice`
carries `vgEventId`):

1. `background.js` → the `teamPrices` state list: carry `vgEventId`.
2. `core/team.js` → `teamAt`: when `where.vgEventId` is given, match on it
   first and fall back to `eventKey`. The section matching already works on
   viagogo's own section labels, so nothing else changes.
3. The drawer already knows its viagogo event id (`VG.eventIdOf(location)`) —
   pass it into `teamAt` next to `eventKey`.

## viagogo listings map

**What:** the viagogo market drawn on the venue's map, as the seat map is: each
section coloured by its cheapest listing and labelled with its listings count,
from the event's newest stored scan. Decided 2026-12-05 with Features per event
(docs/plans/event-features.md, 3.4): later, not built with it.

**Why it is parked:** the stored scans (`vg_scans` with their rows) and the
venue maps exist; it is a screen of its own, bigger than the checklist.

**How to build it:**

1. A "Market" mode on the app's map, from the event's newest stored scan.
2. Colour each section by its cheapest price.
3. Label it with its listings count.
4. Tap a section for its listings, with the vgview filters.
5. The same map in the drawer later.

## Undercut alert

A teammate (or an outsider) listing below you in a section you are in is the
case that costs money, and it happens far more often than "only we are here".
Needs a scan to compare against, so it belongs with the drawer, not the
service worker: after a scan, compare each of your sections with the team
prices and offer the same one-press message.

## Display ↔ real price calibration

viagogo shows your $100 listing as $74 to you, and every viewer sees their own
numbers, so display prices cannot be compared between sellers. Your own
listings give the conversion away: the listings page has the real price and
the scan has the display price for the same listing id. One ratio per event
(median over your listings) would let the drawer estimate an outsider's real
price and a teammate's display price — the missing piece for honest ranking.

**Partly done (listing score, 2026-12-06):** the drawer and the app now measure that ratio as the
**margin**, per event and kind of scan: the median of `1 − display ÷ real` over the team's listings
found in the scan, with the last measured one from a stored scan or the team default (15%) when none
is there (docs/plans/listing-score.md 4.2). Only the score uses it, to take every listing back to what
its seller gets. Rank, gap and the graphs still compare display prices, and nothing yet estimates a
teammate's display price from it.

## Message inbox in the popup

Team messages arrive as a phone push and a desktop notification, and both
vanish. Every one of them is already stored in the `alerts` table, so a
"Messages" list in the popup only needs a read of the last N rows of
`type = 'teamNote'` (`Remote.alertsSince` is close to what is needed).

## Reply from the phone

ntfy can put buttons on a push. A "Done" / "Raised" button posting to the
sender's `cmdTopic` would close the loop without opening Chrome, reusing the
command system that already exists (`bg/commands.js`). A `tell "…"` command
would let a phone start a message too.

## Team view per event

One place listing every section the team is in: who is in it, at what price,
who is cheapest, how many tickets the team holds there. Stops two people
dumping the same sector, and is the natural home for the ideas above.
