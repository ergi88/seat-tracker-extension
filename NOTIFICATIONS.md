# Notifications

Every notification Seat Tracker can send: when it fires, what it says, where it goes and which
settings change it. The **?** next to Notifications in the popup has the short version.

- [Where notifications go](#where-notifications-go)
- [Who gets what](#who-gets-what)
- [All notifications at a glance](#all-notifications-at-a-glance)
- [The request line](#the-request-line)
- [Each notification](#each-notification)
- [Does a warning repeat?](#does-a-warning-repeat)
- [What never notifies](#what-never-notifies)
- [Settings that change delivery](#settings-that-change-delivery)
- [How one alert is delivered, step by step](#how-one-alert-is-delivered-step-by-step)
- [Timelines](#timelines)
- [Buttons](#buttons)
- [Privacy](#privacy)

---

## Where notifications go

| Channel | What you need | Notes |
|---|---|---|
| **Desktop** | nothing, on by default | Chrome's notification in the corner of the screen, on each PC where you are signed in. Clicking it opens the event's seat map. |
| **Phone** | the ntfy app + a **ntfy topic** (Settings → Phone) | Clicking it opens the event's seat map. Long messages arrive in parts `(1/2)`, `(2/2)`. |

Both only work while **Chrome is running and the computer is awake** — on any PC of the team, not
necessarily yours. There is no server sending them.

Everything below is **per person**: your switches, your topics, your quiet hours, your mute.

---

## Who gets what

A request belongs to one person, and so does every alert about it.

| Notification | Goes to |
|---|---|
| Tickets available now · Running low · Back to OK · No longer fillable | the person who owns that request |
| Scan failing · Scan working again | everyone with an open request in that event, and whoever ticked **Scan failing** on it |
| New event on a site | everyone on the team |
| A sector with no seats now has some | whoever ticked **Sectors on sale** on that event |
| Last sale on viagogo · Estimated sales · Cheapest moved · Not scanned lately | whoever ticked that box on the event (see below) |
| Scan PC offline · Scheduled scan failed | the owner of the PC picked to scan that event |
| Summary | each person, with their own requests, and the events where they ticked **In my summary** |
| No tickets yet · Reservation not confirmed | the person who bought those tickets |
| Double sale risk | the person who bought those tickets, and everyone they are **shared** with |
| Shared tickets sold | everyone in that share, the seller too |
| Command answers · Test | whoever sent it |

**Your tickets' alerts come from your own PCs.** The tickets you bought, their listings and
reservations are yours alone (a teammate's PC cannot read them), so these are worked out only
on a PC where **you** are signed in: the first two every 10 minutes after it syncs, the double sale risk
every 30 seconds. If all of your PCs are off, they wait until one is on (the app still shows the double
sale risk the moment you open it).

**Shared tickets are the exception.** Teammates who bought together (one paid, the tickets are split
between them; see the app's README) each see the shared tickets, everyone's listings of them and the
sales that took them. So **any** of their PCs that is on works out every partner's double sale risk and
pushes it to them too, and sends the shared sale alert to all of them: a partner hears it while every
PC of theirs is off. Each one is still sent once (the same keys in the shared database, whichever PC
or the app gets there first).

**Sent once, whichever PC scanned.** Any PC may run the scan. Before alerting, the PC records the new
status in the shared database; if another PC recorded the same change a moment earlier, it stays
quiet. So two PCs that are both awake never double-alert, and a PC that was asleep does not re-send
old alerts when it wakes up — it shows the ones you have not seen yet.

**Requests are never added up.** Two people watching the same sector are judged separately: 5 seats
for one and 6 for the other are two questions about the same scan, never a request for 11.

**Other people's requests are invisible to you** — not in your popup, your alerts or your summaries.
The only thing you see is that an event still has someone's open requests, so you don't delete it.

**Features per event.** Each person ticks per event what they want from it (⋯ → **Features…** in the
popup, **Features** in the viagogo drawer, the **Features** chip in the app; see
[the README](README.md#features-per-event)). A box only sends while it is **running** on that event
for that person: not over or cancelled, not archived by them, the event scanned (a request on it, or
someone's Watch seats) for the seat ones, and a viagogo link for the viagogo ones. The work runs for the
whole team; the pushes go only to the people who ticked.

---

## Warnings come back until you stop them

A problem that lasts is worse than one that starts, and the alert for it used
to be sent once, at the moment it began. **Running low**, **No longer fillable**
and **Scan failing** now come back every **15 minutes** (Settings →
Notifications → *Repeat warnings until Stop*, 0 turns it off) for as long as
the problem is there and nobody has pressed **Stop**.

| | |
|---|---|
| **Stop** | ends the reminders for that request (or that event's failing scans) — for you, not for your teammates. It does **not** mark anything done: the request is left exactly as it is. |
| It ends by itself | when the request recovers, is marked done or deleted, or when the scans work again. |
| It starts again | if the warning turns into a worse one — a *Running low* you stopped will still tell you when it becomes *No longer fillable*. |
| Mute and quiet hours | do **not** hold reminders back: a warning that is still there gets through anyway. The first alert still respects them. |
| Reminders say so | "Still: running low … Still there after 45 min · Stop ends these reminders." |

**Stop** replaces **Mark done** on the phone, and on the desktop it takes the
place of *Scan again*, next to *Open listing*. The phone's Stop needs your
**shortcuts topic** (Settings → Phone), like every other phone button.

## Messages between teammates

The only notification a person starts by hand. **Tell the team** in the viagogo
event drawer or on a listings card, and the **Team** section of the popup, send
what you type to the teammates you tick — on their phones and on every PC they
are signed in to. The section and event it was sent from are added above your
text, so "raise?" still makes sense on a phone.

**Selling for someone else** (the app) writes two of these for you, to that
one teammate only: when you mark tickets as theirs (*"I am selling 2 tickets
for you: they show in your app, held by me."*), and when a handover of their
money is recorded, by you or by them (*"I handed over the money of the tickets
I sold for you: see Money in the app."*). They name the event, never an amount
or a price. Someone outside the team gets nothing.

**Transfer** (the app: handing a lot, or some of its tickets, to a teammate for
good) writes them too, one teammate at a time: the offer to the teammate (*"I
am handing you 3 tickets: accept them in the app's Inbox, with one of your
buying accounts."*), and back to you when they decline (*"I declined the 3
tickets you offered me: they stay yours."*) or accept (*"I accepted the 3
tickets you handed me: they are mine now."*). Changing an offer sends nothing
unless it goes to someone else; taking it back sends nothing. Again the event
and how many tickets, never an amount or a price.

Nothing else about the team is ever sent on its own: no price change, no
"only us in this sector" and no scan result leaves a PC unless someone presses
send. Recipients keep control at their end — their own switch for this
notification, their mute and their quiet hours all apply.

## All notifications at a glance

| Notification | Fires when | Desktop | Phone | Phone priority | Tap opens | Buttons |
|---|---|---|---|---|---|---|
| **Tickets available now** | a request becomes fillable | on | on | 5 (max) | seat map | Open map · Scan again · Mark done¹ |
| **Running low** | a request gets tight, then every 15 min until stopped | on | on | 4 | seat map | Open map · Scan again · Mark done¹ (**Stop** on a reminder) |
| **Back to OK** | a low request is OK again | on | on | 3 | seat map | Open map · Scan again · Mark done¹ |
| **No longer fillable** | a request can't be filled any more, then every 15 min until stopped | on | on | 4 | seat map | Open map · Scan again · Mark done¹ (**Stop** on a reminder) |
| **Scan failing** | an event's scans start failing, then every 15 min until stopped | on | on | 4 | seat map | Open map · Scan again (**Stop** on a reminder) |
| **Scan working again** | a failing event scans fine again | on | on | 3 | seat map | Open map · Scan again |
| **New event on a site** | the new-event check finds an unseen event | on | on | 4 | the event | — |
| **A sector with no seats now has some** | a sweep finds a sector that was empty and is on sale, and nobody has a request in it; to whoever ticked Sectors on sale | on | on | 5 (max) | the event | — |
| **Last sale on viagogo** | a new last sale is saved for an event you ticked Last sale on | on | on | 3 | the viagogo event | Open on viagogo |
| **Estimated sales / Removed** | a newly stored viagogo or StubHub scan shows your number of tickets or more gone since the scan before | on | on | 4 | the viagogo or StubHub event | Open on viagogo / StubHub |
| **Cheapest moved** | a newly stored scan shows a section's cheapest moved your percent or more, against the scan before (viagogo: the same viewer's) | on | on | 3 | the viagogo or StubHub event | Open on viagogo / StubHub |
| **Not scanned lately** | a viagogo or StubHub event you set a Scan reminder on has no stored scan in 3 hours: once per stale stretch | on | on | 2 | the viagogo or StubHub event | Open on viagogo / StubHub |
| **Scan PC offline** | an event's scheduled scan is due and its picked PC can't do it (offline for 15 minutes, or online but can't scan), so a team PC scans it instead: once per outage per event, to the PC's owner | on | on | 3 | the viagogo or StubHub event | Open on viagogo / StubHub |
| **Scheduled scan failed** | the picked PC's scheduled scan of an event failed: once per failure streak, to the PC's owner | on | on | 3 | the viagogo or StubHub event | Open on viagogo / StubHub |
| **Competitor ahead** | Price watch: a cheaper listing that can sell your quantity moved ahead of one of your viagogo listings (or, the first time, some already are) | on | on | 4, through mute and quiet hours (a refresh: 2) | My listings, searched for your listing | Update to $N · Open listing |
| **Price updated** | Price watch: an Update price went through and viagogo shows the new price | on | on | 3, through mute and quiet hours | My listings, searched for your listing | My listings |
| **Price update failed** | Price watch: an Update price did not go through; says why | on | on | 4, through mute and quiet hours | My listings, searched for your listing | Open listing |
| **Price watch PC offline** | your price watch PC has been offline for 15 minutes while an event is watched: once per outage | on | on | 3 | the popup | — |
| **Listing sync started** | Sync listings (the app's Inventory): your Listings sync PC started reading your viagogo listings | off (no Inbox row) | on | 3, through mute and quiet hours | My listings | My listings |
| **Listing sync done** | that read ended: how many were read, new, changed and no longer on viagogo | Inbox only, never a pop-up | on | 3, through mute and quiet hours | My listings | My listings |
| **Listing sync failed** | a Sync listings did not go through (the PC offline, not signed in to viagogo, …); says why | Inbox only, never a pop-up | on | 4, through mute and quiet hours | My listings | My listings |
| **Message from a teammate** | a teammate typed one and pressed send | on | on | 4 | the event, when the message is about one | — |
| **No tickets yet** | a ticket you bought still has no PDF (or a mobile transfer is not received) 7 days, and again 2 days, before its event | on | on | 4 | — | — |
| **Reservation not confirmed** | a reservation you marked is still not confirmed 48 hours later | on | on | 4 | the listing | Viagogo listing (phone) |
| 🚨 **Double sale risk** | a ticket you sold (or maybe sold) is still on another active listing — a shared one also on a partner's: **every minute** until it is off | always | always | 5 (max), through mute and quiet hours | the listing | Viagogo listing · Taken off (phone) |
| 🚨 **Shared tickets sold** | a ticket you share with teammates sold (or maybe sold), whoever sold it: **once** per sale, to every partner | always | always | 5 (max), through mute and quiet hours | your listing, when exactly one of yours still holds them | Viagogo listing (phone) |
| **Summary** | after every auto-check, or once a day | off | on | 2 | seat map² | — |
| Command answer | you sent a phone command | — | always | 3 (4 if failed) | — | — |
| Test | you pressed a Test button | once | once | 3 | — | — |

¹ Mark done only when the alert is about exactly one request. If that request has a **Listing ID**,
**Viagogo listing** (phone) / **Open listing** (desktop) takes Open map's place; tapping the
notification still opens the map.
² Only when every open request belongs to one event.

Every row with on/off in the Desktop and Phone columns has its own switch in
**Settings → Notifications**. The defaults are shown above. **Double sale risk** and **Shared tickets
sold** have none: they are always on, on every PC signed in as you (even one set to Silent) and on
your phone.

---

## The request line

Alerts and summaries use one line per request, and nothing else:

```
🟢 A1 65€ ×4 OK — 12 options · Ana K.
```

| Part | Meaning |
|---|---|
| 🟢 🟠 🔴 ⚪ | OK · LOW · SPLIT or SHORT · NOT SCANNED |
| `A1` | the sector |
| `65€` | only on Posttick requests pinned to a price |
| `×4` | tickets |
| `OK — 12 options` | status and how many separate groups of 4 still fit |
| `Ana K.` | the client, when the request has one |

An alert's title names the sectors (`No longer fillable · E106, E107`, more than three as `+2`), and
its text starts with the event's own name, as the app's Now and Events pages show it: `Max Amini`.
No event `[n]` and no request `#n`. Command answers keep them, because they are what you type back
(`done req=2`), so there the line reads `🟢 #2 A1 65€ ×4 OK — 12 options`.

**Status, in short**

- **OK** — fillable.
- **LOW** — fillable, but options ≤ *options warn*, or only one block still fits and it has at most
  *tickets + block warn* seats.
- **SPLIT** — enough free seats, but no block big enough for the group (side by side on).
- **SHORT** — fewer free seats than tickets.
- **NOT SCANNED** — no data yet, or a sector without a seat map (standing areas).

---

## Each notification

### A sector with no seats now has some

**When:** a sector nobody has a request in goes from having nothing to sell to having something.

eBileta holds stands back and releases them as the date comes closer. It comes from two places, and
neither costs a request for a shut sector:

| Signal | Where it comes from |
|---|---|
| the site's own label stops saying **Soldout** | the event page prints every sector's availability above the map — `TRIBUNA E105 Availability Soldout` — and every scan already fetches that page |
| a listed sector that was scanned **empty** now has seats | the sector sweep, every **Settings → Scanning → Sector sweep** minutes (30 by default, eBileta only) |

The sweep leaves out the sectors the site calls sold out. On a big stadium that is most of the map —
the Egnatia event has some fifty — and reading them every half hour would cost more than everything
else the extension does, to learn what the page says for nothing on every load.

```
S104 on sale
Shqiperi - San Marino
S104 (TRIBUNA S104) · 412 free · longest block 14
No request is watching it yet.
```

It goes to **whoever ticked Sectors on sale on the event** (its Features). Until 7.15.0 it went to the
whole team; the database run that added Features ticked the box for every member on every upcoming
ticket-site event, so nobody lost it on the events of that day. New events start unticked.

**What does not fire it:**

| | |
|---|---|
| a sector nobody ever scanned | there is no "was empty" to compare against, so the first sweep of an event only learns the ground truth |
| a sector that already had seats | nothing opened |
| a sector with an open request | it already alerts through that request |
| the same opening twice | the open sectors are remembered on the event, so it is announced once, and again only if it empties and reopens |

One PC sweeps, under the same lease as a scan, so two PCs never sweep at once and a sweep never lands
on top of an auto-check. It costs one request per sector, and only on sites that ask for it — eBileta
today.

**Per event**, because matches differ: a popular one puts the whole stadium on sale at once and never
needs sweeping, while another opens the first floor and holds the rest back until days before. The
event's **⋯** menu has *Sector sweep: default / off / every 5–120 min*, shared with the team, plus
**Sweep now** to read every sector on the spot. The line under the event says which it is —
`sweep every 30 min`, or `sweep off`.

### Tickets available now

**When:** a request that was **SPLIT or SHORT** on the previous scan is **OK or LOW** now.

```
Tickets available now · A1, D2
Max Amini
🟢 A1 ×4 OK — 3 options
🟠 D2 65€ ×2 LOW — 1 option
```

- Sent at **priority 5** on the phone, so it breaks through most "do not disturb" settings.
- All requests of one event that became available in the same scan share one notification.
  Requests in two events → two notifications, so each one opens the right map.
- **Quiet hours** do not stop it while *Let "Tickets available now" through* is on.

### Running low

**When**, for a request that is still fillable:

1. it was **OK** and is now **LOW**, or
2. it was **LOW** and is still **LOW**, but its **options dropped**.

```
Running low · E105
Shqiperi - Bjellorusi
🟠 E105 ×10 LOW — 2 options
```

What makes a request LOW is set per request:

| Warn | Example (10 tickets) |
|---|---|
| **Options warn** = 3 | LOW as soon as 3 or fewer groups of 10 still fit. Every further drop (3 → 2 → 1) alerts again. |
| **Block warn** = 6 | LOW when only one block still fits and it has 16 seats or fewer. |

Options warn 0 turns that rule off.

### Back to OK

**When:** a request that was **LOW** on the previous scan is **OK** now — a warning cleared.

```
Back to OK · C TRIBINE
Senidah Cair
🟢 C TRIBINE ×12 OK — 4 options
```

Typical cause: seats that were held in someone's cart were released, or new seats were put on sale.
The cooldown stops a request that keeps flipping between LOW and OK from sending this every scan.

### No longer fillable

**When:** a request that was **OK or LOW** is now **SPLIT or SHORT**.

```
No longer fillable · G TRIBINE
SENIDAH - SC Cair
🔴 G TRIBINE ×6 SPLIT — 0 options
```

With **Confirm "No longer fillable"** on (the default) it is only sent when **two scans in a row**
agree. After the first bad scan the request's pill shows a tooltip *"waiting for the next scan to
confirm"*. If the next scan is fine again, nothing is sent. See the [timelines](#timelines).

### Scan failing

**When:** a scan of an event fails — the site is down, returns an error, you are logged out of
eBileta, or nothing at all could be read — **and the previous scan of that event worked**.

**To:** everyone with an open request in the event, and whoever ticked **Scan failing** on it.

```
Scan failing
Shqiperi - San Marino
HTTP 503 for al.ebileta.al/…/scegliPostoPub.do
Last good scan: 14.09, 10:42
```

- Sent **once**, when the problem starts — never on every failed auto-check.
- While it lasts the event shows a red line in the popup and the sidebar.
- If a sector that had a seat map suddenly comes back without one (usually a logged-out session), the
  last good scan is kept, the problem is listed, and that sector is **not** reported as NOT SCANNED.
- A scan where *some* sectors worked is not "failing"; the sectors that failed are listed in the
  popup's status line.

### Scan working again

**When:** the first successful scan after **Scan failing**.

```
Scan working again
Shqiperi - San Marino
Scans work again after 25 min.
```

### New event on a site

**When:** the new-event check (every 30 min by default) reads a site's event list and finds an event
it has never seen. Today only eBileta publishes such a list.

```
New event on eBileta
Shqiperi - Andorra · 12 Nov 20:45 · Air Albania Stadium
```

- The **very first** check only records what is already listed, so installing does not send a flood.
- Several new events in one check share one notification.

### No tickets yet

**When:** a ticket you bought has still not come (no PDF on it yet, or a mobile transfer you have not
marked **Received**) **7 days** before its event, and again **2 days** before. One notification per
event at each step; a lot bought 3 days before the event gets only the 2-day one.

```
Sold, no tickets yet · in 2 days
Albania - Serbia · Tue 1 Dec 20:45
W105 · 2 no PDF yet, 1 not received (1 sold or reserved, 1 listed)
Attach the PDF, or tap Received for a mobile transfer, on the lot in the app.
```

| Title | When | Phone priority |
|---|---|---|
| **No tickets yet** | none of the missing tickets is on sale yet | 4 |
| **Listed, no tickets yet** | some of them are on an active listing | 4 |
| **Sold, no tickets yet** | some of them are sold, or held for a buyer (reserved) | 4 |

(The top priority, 5, is kept for the double sale risk and the shared sale alert among the alerts
about your tickets.)

- **What counts:** the tickets of your lots with no PDF yet, and mobile transfers not received. Not
  the ones sold outside viagogo. A frozen lot (from before PDFs were kept) never counts. A lot with no
  tickets yet goes by its numbers; it says "(listed)" or "(its listing sold)" from the listings its
  tickets were put on.
- **When the event is:** the time printed on the ticket, else the one in the event's title, else the
  date viagogo gives on your listing or sale for it, as the app works it out. No time known: no alert.
- **What the PC knows is what is recorded.** A ticket is listed, reserved or sold when its listing, its
  reservation or its sale says so. A sale that never said which tickets it took leaves them as they
  were, so where the app guesses "sold" the PC may send the milder title.

### Reservation not confirmed

**When:** a reservation you marked on a listing (a buyer viagogo is checking; see the app's
**Reservations**) is still not confirmed **48 hours** after you marked it. viagogo has decided by then:
check its email or My Sales, then **Confirm** or **Cancel** it on the listing. Once per reservation.

```
Reservation not confirmed · W105
Albania - Serbia · Tue 1 Dec 20:45
W105 · row 5 · listing 13990000001 · 2 tickets · seats 5-6
Reserved 2 days ago, still not confirmed. Check viagogo's email or My Sales, then Confirm or Cancel it on the listing (the popup or the app).
```

Tapping it, or **Viagogo listing** on the phone, opens the listing on my.viagogo.com.

### 🚨 Double sale risk

The highest alert Seat Tracker has. **When:** a ticket of a lot of tickets, before its event, is still
on an active listing it did not sell from, and

- **sold**: a sale took it (viagogo's, read on My Sales, or a **StubHub** one recorded by hand in the
  app or the popup), a confirmed reservation holds it, or it sold outside viagogo; or
- **maybe sold**: a sale of one of its listings has not said which tickets it took (fewer tickets name
  it than it sold, after that listing's confirmed reservations): every unsold ticket of that listing may
  be one. Once it is known which sold, the others drop out.

A PC first matches a viagogo sale to its tickets by its Seats (`1-4`, in its row), the app's own rule,
so the alarm does not wait for the app to be opened. A counted lot (no tickets yet) names no tickets
and is not watched.

```
DOUBLE SALE RISK · take it off StubHub
Albania - Serbia · Tue 1 Dec 20:45
StubHub listing 4455667 (Active) still has:
W105 row 5 seat 1: sold on viagogo (sale 656096343)
Take it off StubHub now, then Done in the app or the popup (or Taken off here). This comes every minute until then.
```

- **Every minute**, one push per listing to take down, from whichever PC of yours claims that minute
  (never two). ntfy priority 5 with 🚨‼️. It goes through **mute and quiet hours** and has no switch.
- **On every PC signed in as you**, even one set to Silent: a pop-up that stays until clicked, again
  every minute with an **alarm sound**; a red **!!** on the toolbar icon (over every other badge); a red
  banner on top of the popup and of the site sidebar (whose folded tab turns red), with **Done**.
- **One row in your alerts** (the app's Inbox) per incident; the repeats are pushes and pop-ups only.
- **Buttons on the phone:** **Viagogo listing** (when the listing to take down is viagogo's; a StubHub
  one is named by its number) and **Taken off**, which sends `off listing=<id>` to your command topic:
  a PC signed in as you then does Done. Needs your command topic.
- **It stops** once the tickets are off that listing in Seat Tracker (**Done** in the app or the popup,
  or **Taken off**), once a PC reads the viagogo listing as ended, or once you end or lower the StubHub
  listing in the app. Nothing after the event.
- The app shows the very same list: a red strip on every screen, a red count on Inventory, buzzing and
  sound every minute while it is open.

**Shared tickets.** A shared ticket that sold, whoever sold it and wherever, must come off **every**
partner's listings. Each partner gets their own alarm: theirs to take down, and a partner's listing
named as that partner's, with no viagogo link (it opens only for its owner):

```
DOUBLE SALE RISK · Alex must take it off viagogo
Albania - Serbia · Tue 1 Dec 20:45
Alex's viagogo listing 14000000001 (Active) still has:
W105 row 5 seat 1: sold on StubHub (order 4455)
Call Alex: it must come off viagogo now. Done in the app or the popup (or Taken off here) once it is off. This comes every minute until then.
```

- **Any partner's PC that is on pushes it to every partner**, a minute and an Inbox row each, with the
  same keys their own PCs would claim: nobody gets it twice, and nobody waits for their own PC.
- **Done is anyone's**: any partner may press it (app, popup, or **Taken off**) for anyone's listing
  once the tickets are down, and the alarm stops for everyone.
- **Taken off** on a push a partner's PC sent goes to **that** person's command topic (their PC is on:
  it just pushed) as `off listing=<id> by=<you>`; it is done there, and the answer comes back to you.
- The popup and the sidebar banner say **Call Alex: … must come off Alex's viagogo listing**; a listing
  of yours holding shared tickets has a green **Shared** pill.

### 🚨 Shared tickets sold

Teammates who bought together list the same tickets on their own accounts at once, so a sale by any of
them must reach all of them before a buyer takes the same seats elsewhere. **When:** a ticket of a share
you are in, before its event,

- **sold**: a sale took it (anyone's: viagogo's, a StubHub one, a confirmed reservation) or it sold
  outside viagogo; or
- **maybe sold**: a sale of a listing holding it has not said which tickets it took (the same sale, once
  it says, is not sent again). A sale from a day before the share was made is not one of them.

```
SOLD · 2 shared tickets · by Alex on viagogo
Albania - Serbia · Tue 1 Dec 20:45
W105 row 5 seat 1
W105 row 5 seat 2
Alex: sold on viagogo (sale 656096343)
Still on:
StubHub listing 4455667 (yours) (Active)
Ana's viagogo listing 14000000001 (Active)
Take yours down now, and call Ana to take theirs down.
```

- **Once per sale, to every partner** (the seller too): ntfy priority 5 with 🚨🤝, through **mute and
  quiet hours**, no switch. Each one's text is their own: "yours", "Ana's", "by you".
- **On every PC of theirs**: a pop-up that stays until clicked, with the **alarm sound**, and one row in
  their alerts (the app's Inbox).
- **At once**: a sale typed in the app (StubHub, sold elsewhere, a confirmed reservation) is pushed by the
  app on the spot; one recorded in the popup by that PC; a viagogo sale by the first PC to read it on My
  Sales. Whichever gets there first claims it in the shared database, so it is never sent twice.
- **Viagogo listing** on the phone opens yours when exactly one viagogo listing of yours still holds them.
- Then the double sale risk carries on, every minute, until every listing is clear.

### Last sale on viagogo

**When:** a last sale (viagogo's "just sold", read by the scan or a sell page) is saved for an event
where you ticked **Last sale**. Once per sale per person, whichever PC saved it (claimed in
`handled_commands` as `once:lastsale:<sale>:<you>`).

```
Just sold · GA
Albania vs Serbia · Thu 25 Mar · just sold · GA · 3 tickets · $82.24 ($27.41 each)
```

The event by its name and day (no #number), the section by its short name (viagogo's `General
Admission` → `GA`, README *Short sector names*).

Not running when every viagogo event the event links is left out of the last-sales scan (the box
says so, with **Put it back**).

### Estimated sales / Removed

**When:** a PC stores a new scan of the event's viagogo or StubHub page (a scheduled scan, or one
pressed by hand) and, against the stored scan before it, about **your number** of tickets or more
are gone (**from 4 tickets** by default, 1–999). Gone is listings that went or got smaller: an
estimate, not sales viagogo confirmed. When either scan read some sectors only, only the sections both
read count. On StubHub it says **removed**: StubHub never says which sold.

```
~7 tickets gone on viagogo
[12] Albania vs Serbia · ~7 tickets gone since 14:05 (≈$540)
```

```
6 tickets removed on StubHub
[12] Albania vs Serbia · StubHub · 6 tickets removed since 14:05
```

### Cheapest moved

**When:** a newly stored scan shows a section's cheapest listing **your percent** or more cheaper or
dearer (**from 10 %** by default, 1–100) than in the stored scan before it. On viagogo only **by the
same viewer** (signed in or not, and the same person): two viewers see different prices. On StubHub
any scan before it in the same currency: StubHub shows everyone the same price.

```
Cheapest moved · E106, W101
[12] Albania vs Serbia · cheapest moved: E106 $80 → $64 (−20%), W101 $40 → $46 (+15%)
```

```
Cheapest moved on StubHub · Section 107
[12] Albania vs Serbia · StubHub · cheapest moved: Section 107 $200 → $240 (+20%)
```

The PC that stored the scan sends both, once.

### Not scanned lately

**When:** an event where you set a **Scan reminder** links a viagogo or StubHub event with no stored
scan in 3 hours (or none at all). Once per stale stretch per person (`once:stale:<you>:<viagogo id, or
sh-<StubHub id>>:<newest stored>`): a new stored scan starts a new stretch. Every PC checks every 10 minutes; the popup's
**Not scanned lately** box and the app's Now list the same rows until someone stores one.

```
Not scanned lately
[12] Albania vs Serbia · viagogo not scanned for 3 h · open it to scan
[12] Albania vs Serbia · StubHub never scanned · open it to scan
```

Stored scans come from the team's [scheduled listing scans](README.md#scheduled-listing-scans) and
from scans by hand, so this means the schedule has not stored one lately: the page was never scanned
by hand (the schedule only takes pages someone scanned once), its listing scans are Off or 3 hours
apart or more, a bot check paused the PCs, or no PC takes part. Opening it and pressing **Scan** in
the drawer stores one (and, the first time, puts the page on the schedule).

### Scan PC offline

**When:** an event has a picked scan PC (its ⋯ menu in the popup, Auto scans in the drawer, or its page in the app), a
scheduled listing scan of it is due, and that PC can't do it: offline for 15 minutes, or online with listing scans
switched off, StubHub off, paused by a robot check or running a Seat Tracker before 7.18.0 (those are taken over at
once). A team PC that takes part scans it instead, and the first one to do so tells the PC's **owner**, once per
outage per event (`once:takeover:<PC>:<event>:<since>`), whichever PC takes over.

```
Scan PC offline
[12] Albania vs Serbia · Home laptop is offline since 14:05 · Office PC scans viagogo for it meanwhile
```

### Scheduled scan failed

**When:** the picked PC's own scheduled scan of an event fails (not stored, or over 25 minutes). Once per failure streak
per event and site, to the PC's owner: the next stored scan ends the streak. A tab you closed or a page that left
the event is not a failure, and scans by a team PC taking over send nothing here.

### Competitor ahead

**When:** you switched **Price watch** on for a viagogo event (its ⋯ menu in the popup, **Auto scans** in
the drawer, or its page in the app) and your price watch PC's round finds a listing **ahead** of one of
yours: in the same section, a lower shown price, and able to sell the number of tickets a buyer of your
listing takes. Shown prices on both sides, as one viewer sees them. Each listing that moves ahead alerts
once (a new one, or one that lowered its price); the first round after switching on sends one summary per
listing that is already behind. A teammate's listing counts too, and says so. To you alone.

```
Competitor ahead · E106 · Albania - Serbia · Tue 1 Dec 20:45
Yours: $92.40 shown (listed $125, 2 tickets)
Them: $90.10 shown (4 tickets) · new          ← or "Ana (teammate)"
Set $119 → shows ≈ $88.10 (2 below them)
Profit at $119: +4,820 L (2 tickets) · was +6,110 L
```

- **Update to $119** asks your price watch PC to set that price on viagogo (desktop button, phone button,
  or the app's Inbox). The phone button posts `price cmp=<n>` to your shortcuts topic, so it needs one.
- The suggestion beats the listing that just moved by your **gap** (2 by default), rounded down to a whole
  price. Below cost the profit line says `LOSS −1,200 L` and the button stays.
- Over your **max drop** (10% by default) there is no button: `$119 is 15% below $140: over your 10% max
  drop. Change it by hand or raise the limit.`
- The button works until that listing's next comparison. If the competitor is still ahead then, the same
  notification is replaced with the new numbers (desktop in place; on the phone at priority 2, quiet, and in
  place on an ntfy app recent enough to update messages).
- This alert and the two below give prices, an exception to "no prices in notifications": only your own
  listing and the public shown prices of the others, never client names, and only to you.

### Price updated

**When:** after **Update to $N**, your price watch PC changed the price in viagogo's **Adjust price** box and
read the new price back from My listings.

```
Price updated · E106 · Albania - Serbia
Listing 14000000001: $125 → $119 (shows ≈ $88.10)
```

### Price update failed

**When:** an Update price did not go through. Nothing was changed on viagogo; there is no retry.

```
Price update failed · E106 · Albania - Serbia
Listing 14000000001 stays at $125: its price changed on viagogo since the alert ($130).
```

The reasons: its price changed on viagogo since the alert · out of date (a newer comparison exists) ·
over your max drop · the price watch PC is offline · not signed in to viagogo · the edit page looked
different (viagogo changed its layout) · viagogo showed an error · the price after Update was not the new
one · the listing was not found on My listings · its price is in another currency · 6 price changes in
the last hour on that PC · viagogo asked the PC to prove it is not a robot. A press while the PC is offline
waits until the button expires (its next comparison + 5 minutes), then fails here.

### Price watch PC offline

**When:** an event is watched and your price watch PC (Settings → Price watch) has not been seen for 15
minutes. Once per outage: nothing scans or updates until it is back.

```
Price watch PC offline
Home laptop has been offline since 14:05: Price watch is not scanning and Update price waits. Open Chrome on it, or pick another PC (Settings → Price watch).
```

### Listing sync started

**When:** you pressed **Sync listings** in the app, and your Listings sync PC (Settings → Sync listings;
none: your Price watch PC) took it, within 30 s. A push only, no Inbox row.

```
Listing sync started
Home laptop is reading your viagogo listings now.
```

### Listing sync done

**When:** that PC read every listing of yours on My listings and saved them. In Inbox too, never a pop-up
on a PC.

```
Listing sync done
24 listings read: 2 new, 1 changed, 1 not on viagogo, on Home laptop.
```

### Listing sync failed

**When:** a Sync listings did not go through. Nothing was changed; press again (2 minutes after a run).

```
Listing sync failed
Home laptop: the PC is not signed in to viagogo. Nothing was changed.
```

The reasons: no Listings sync PC is set · your Listings sync PC is offline (not seen for 2 minutes: the
press fails at once) · the PC is not signed in to viagogo · viagogo asked the PC to prove it is not a
robot · My listings didn't load on the PC · viagogo answered with an error · the PC did not answer in time
(it didn't take the job within 3 minutes, or didn't finish it in 5).

### Summary

Every open request, grouped by event. With **Once a day**, the events where you ticked **In my
summary** get a line too: `[12] Albania vs Serbia · 4 sectors on sale · 1,240 free · scanned 09:12`
(under the event's name when it also has requests of yours). An event that links viagogo or StubHub
gets one more line, when the team last stored a scan of each:
`market: viagogo scanned 2 h ago · StubHub not stored`.

| Summary setting | When |
|---|---|
| **Off** (default) | never |
| **After every auto-check** | after each event's auto-check, with that event's requests, whether anything changed or not (events with different auto-check intervals send at their own pace) |
| **Once a day** | at the time you pick; it scans first so the numbers are fresh. If the computer was asleep at that time it is sent when Chrome wakes up, once per day at most. |

```
Daily summary
Max Amini
🟢 A1 ×4 OK — 12 options
🟠 D2 65€ ×2 LOW — 1 option

Shqiperi - Bjellorusi
🔴 E105 ×10 SPLIT — 0 options
```

### Command answers

Every phone command is answered on the ntfy topic (see COMMANDS.md). Answers are **not** affected by
the per-type switches, quiet hours or mute — you asked, so you get an answer. A command that goes
wrong is answered as **Command failed** with the reason, at priority 4.

### Test messages

**Test** (Phone) and **Test desktop notification** (Notifications) send one message right away,
regardless of any other setting.

---

## Does a warning repeat?

**No.** Every alert is about a *change*:

| The request… | Next scan sends |
|---|---|
| stays **LOW** with the same (or more) options | nothing |
| stays **LOW** and its options drop, e.g. 3 → 2 | **Running low** again |
| stays **SPLIT / SHORT** | nothing |
| goes **LOW → OK** | **Back to OK** |
| goes **SPLIT / SHORT → OK / LOW** | **Tickets available now** |

The card in the popup, the sidebar and the number on the toolbar icon keep showing the warning for as
long as it lasts. If you want a regular reminder of everything, turn on **Summary** (after each
auto-check, or once a day).

**The alerts about your tickets go out once each**: **No tickets yet** once at 7 days and once at 2
days, **Reservation not confirmed** once per reservation, **Shared tickets sold** once per sale and
partner. They are never repeated, whichever PC (or the app) is on; each one is remembered for 60 days.

**Except the double sale risk, which repeats every minute** until the tickets are off the listing: one
push a minute from one PC (the minute is claimed in the database, so two PCs never both send it), and a
pop-up with the alarm sound on every PC of yours.

---

## This PC's own notices

Desktop only, about the PC itself (never sent to a phone):

| Notice | When | Click |
|---|---|---|
| **Seat Tracker X is required** | a newer version is required in Updates and this copy was **loaded unpacked**, so Chrome can't update it; again once a day until it is replaced. Says from when it counts (10 minutes after it was required). A copy from the Chrome Web Store gets no notice: it fetches the version and restarts by itself. | opens Seat Tracker in the Chrome Web Store |
| **Seat Tracker needs an update** | the required version's 10 minutes are over and the database refuses this PC: from now on it does nothing for the team. Once per required version. A copy from the Store is already fetching it. | Store copy: opens the popup (**Update now**). Unpacked copy: opens the Store page |
| **Seat Tracker: connection lost** / **back online** | syncing has failed for a minute / works again. A PC from before 7.13.3 also shows *connection lost* when it is stopped by a required update (its popup says why). | — |

## What never notifies

- **The first scan of a request.** Adding a request only records where it stands.
- **Your own edits.** Changing tickets, price, block warn, options warn, sector or side by side, or
  reopening a done request, starts from a fresh baseline. Only changes *on the site* alert.
  Example: you raise #3 from 4 to 8 tickets and the next scan finds only one block of 9 → the card
  turns **LOW**, but no "Running low" is sent, because the site did not change — your request did. If
  that block then shrinks or another one sells, you are alerted as usual.
- **Done requests.** They are not scanned.
- **NOT SCANNED.** A sector without data, or a standing area, never counts as a change.
- **Sectors that were not part of the scan.** Scanning one sector only compares requests in that sector.
- **Client names.** They are never included in any notification.
- **A competitor that was already ahead.** Price watch alerts when a listing *moves* ahead; one that stays
  ahead only refreshes the alert you already have.

---

## Settings that change delivery

| Setting | Default | Effect |
|---|---|---|
| **Desktop / Phone per type** | see the table above | switches that one notification on that channel |
| **Summary** | off | off · after every auto-check · once a day at a time |
| **Quiet hours** | off, 23:00–08:00 | no **phone** pushes in that window; desktop still shows. The alerts about your tickets wait for the end of it instead, so they still reach the phone |
| **Let "Tickets available now" through** | on | that one alert ignores quiet hours |
| **Mute** (bell in the popup, or `mute 60`) | — | silences **every alert on both channels** for a while; command answers still arrive. The alerts about your tickets wait until it ends |
| **Cooldown** | 10 min | the same alert for the same request is not repeated within this time (0 = off) |
| **Confirm "No longer fillable"** | on | needs two scans in a row before that alert |
| **Buttons on notifications** | on | adds the buttons described [below](#buttons) |
| **ntfy topic** | empty | no phone notifications without it |
| **Shortcuts topic** | empty | phone buttons that run commands need it |

---

## How one alert is delivered, step by step

1. A scan finishes — on whichever PC ran it — and each request's status is compared with the last one
   recorded in the shared database.
2. If it is the first scan, or nothing meaningful changed → stop.
3. **No longer fillable** with *confirm* on and this is the first bad scan → remember it, stop.
4. The same alert for this request within the **cooldown** → stop (the new state is still recorded).
5. The PC writes the new status back — but only if no other PC got there first. If one did, it has
   already alerted → stop.
6. **Muted** (the owner's mute) → stop.
7. That person's desktop switch on for this type → desktop notification on every PC where they are
   signed in, once each.
8. Their phone switch on, a ntfy topic is set, and it is **not quiet hours** (or it is "Tickets
   available now" with *let through* on) → one push to their ntfy topic.

---

## Timelines

Auto-check every 5 minutes, cooldown 10 minutes, confirm on, unless stated.

**A. Someone holds your seats in a cart for a few minutes**

| Time | Scan says | You get |
|---|---|---|
| 10:00 | OK, 2 options | — |
| 10:05 | SPLIT (seats held in a cart) | nothing — waiting to confirm |
| 10:10 | OK, 2 options (cart abandoned) | nothing |

**B. The block really sells out**

| Time | Scan says | You get |
|---|---|---|
| 10:00 | OK | — |
| 10:05 | SPLIT | nothing — waiting to confirm |
| 10:10 | SPLIT | **No longer fillable** |

**C. Availability keeps coming and going**

| Time | Scan says | You get |
|---|---|---|
| 10:00 | SPLIT | — |
| 10:05 | OK | **Tickets available now** |
| 10:10 | SPLIT | nothing — waiting to confirm |
| 10:15 | SPLIT | **No longer fillable** |
| 10:20 | OK | **Tickets available now** (the last one was 15 min ago, past the cooldown) |

With confirm **off**, 10:10 would send *No longer fillable* straight away; if it came back OK at
10:12 on a manual scan, *Tickets available now* would be held back until 10:15 by the cooldown.

**D. Running low, then lower**

| Time | Options (options warn 3) | You get |
|---|---|---|
| 10:00 | 5 → OK | — |
| 10:05 | 3 → LOW | **Running low** |
| 10:10 | 3 → LOW | nothing (no drop) |
| 10:15 | 2 → LOW | **Running low** |
| 10:20 | 1 → LOW | **Running low** |
| 10:25 | 1 → LOW | nothing (still low, no drop) |
| 10:30 | 5 → OK | **Back to OK** |

**E. Quiet hours 23:00–08:00, let available through**

| Time | Event | Desktop | Phone |
|---|---|---|---|
| 01:10 | Running low | yes | no |
| 03:40 | Tickets available now | yes | **yes** |
| 06:00 | Scan failing | yes | no |

**F. eBileta logs you out overnight**

| Time | Scan | You get |
|---|---|---|
| 02:00 | works | — |
| 02:05 | seat pages come back without seats | **Scan failing** (last scan kept) |
| 02:10 … 08:55 | still failing | nothing more |
| 09:00 | you log in, scan works | **Scan working again** |

---

## Buttons

With **Buttons on notifications** on:

| Button | Where | What it does |
|---|---|---|
| **Open map** | phone, desktop | opens the event's seat map |
| **Viagogo listing** / **Open listing** | phone / desktop, when the alert is about one request that has a Listing ID | opens `my.viagogo.com/listings` searched for that listing, in a new tab. It replaces Open map, because ntfy allows 3 buttons and Chrome 2; tapping the notification itself still opens the map |
| **Scan again** | phone, desktop | phone: sends `scan event=<n>` to your shortcuts topic; desktop: scans that event right away |
| **Mark done** | phone, when the alert is about one request | sends `done req=<n>` to your shortcuts topic |
| **Stop** | both, on a repeating warning | ends its reminders: `stop req=<n>` (or `stop event=<n>`) on the phone, at once on the desktop. Nothing else changes. |
| **Update to $N** | both, on **Competitor ahead** | phone: sends `price cmp=<n>` to your shortcuts topic; desktop: asks your price watch PC at once. That PC sets the price on viagogo, then **Price updated** or **Price update failed** follows |

The phone buttons post to your **shortcuts topic**, exactly as if you had opened a command link, so they
only appear when a shortcuts topic is set (the listing button is a plain link and needs no topic).

Command answers about one request — `get req=3`, `scan req=3`, `add …` — also carry the
**Viagogo listing** button when that request has a Listing ID. The answer arrives as a normal command answer within about
30–60 seconds.

---

## Privacy

- A notification contains the event title, sector codes, ticket counts, statuses and option counts —
  **never client names**. The alerts about your tickets also give their rows, seats, and listing and
  sale numbers.
- **Price watch** is the one exception about prices: its alerts give your own listing's price and the
  public shown prices of the listings ahead of it, the price to set and its profit, to you alone. Its
  **Update** button is the only thing that ever changes anything on viagogo: that one listing's price,
  through one guarded file (see the README's Price watch section).
- Anyone who knows your **ntfy topic** can read your notifications; anyone who knows your **shortcuts
  topic** can change your requests. Use long, hard-to-guess names, and different ones for the two.
- Topics are per person. Each member has their own pair, and nobody else's alerts arrive on yours.
- The shared database holds events, scans and requests. Only the emails on the members list in
  `supabase/schema.sql` can read or write any of it.
