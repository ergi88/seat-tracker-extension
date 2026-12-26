# Price watch: competitor ahead alert + one-press price update (implementation plan)

Status: **APPROVED 2026-12-17** (owner: "implement the plan"; every step in both repos approved up front,
reported after each step, no wait between steps). **Step 1 (spike) DONE 2026-12-17, all of S1–S6 answered,
the full auto-save (PW1) works.** The temporary probe (`bg/probe.js`, `content/sites/pw-probe.js` and their
lines in `background.js` / `manifest.json`) has been removed. **Steps 2–9 BUILT 2026-12-17 in both repos**
(uncommitted; run `supabase/schema.sql` first); the builder's calls are listed below the spike results.
**S1, from the owner (2026-12-17):** on My listings each listing has a green **Adjust price** button. It opens
a modal with one input titled **Price per ticket** and, under it, a green **Update price to US$<value>**
button (no "Save"). So the edit happens on my.viagogo.com itself, and the button repeats the typed price,
which gives a check before the press. The probe runs from an unpacked copy, `Downloads/seat-tracker-probe`.

**Spike results, first run (2026-12-17, listings 15305331494 and 15305347609, event 162587545):**
- **S1:** the card's **Adjust Price** button opens a `role="dialog"` titled "Edit your price"
  (`aria-labelledby="repricing-map-modal-header"`). The price box is
  `input[name="editPriceInsightsPricePerTicket_non_decimal"]` (type number, **whole units only**), with a
  hidden twin `editPriceInsightsPricePerTicket`. **It opens filled with viagogo's *Recommended* price, not
  the current one.** The current price is the tile "$75 / Current price". The button reads
  `Update price to US$<value>` (`aria-disabled`). The dialog also offers presets (Quick sell / Balanced /
  Max earnings) and a "Compare similar tickets" list. All of it is on my.viagogo.com, so **no new host
  permission is needed**, and T10's "edit page" is this dialog.
  → PW25's "price unchanged" check reads the Current price tile (and getListings), never the box.
  → PW15's whole-unit rounding matches the box exactly.
- **S2 (partial):** in a hidden background tab (`visibilityState: hidden`) the page renders, the press opens
  the dialog and every field is readable. The Save itself is not tried yet (the first probe refused,
  rightly, because the box held the recommendation).
- **S3:** getListings has `SplitOption` ("Allow the tickets to be split up in any way"), `SplitQuantity: 0`,
  `AvailableSplitTypes`, `CanEditPrice: true`, `Show30PercentPriceDropWarning: true`; payout ÷ price = 0.9.
  → the 30% warning suggests an extra confirmation above a 30% drop: max drop stays below 30%, and any
  unexpected second dialog fails as "the edit page looked different".
- **S4:** on a `sections=` filtered page **your own listings are listed on top even when they are in other
  sections** (`mine: true`, with ID and shown price). Shown prices are whole dollars. Three own listings at
  $75 all showed $53, so r = 0.707. Rows carry the buyer's quantity range (`qtyMin`–`qtyMax`, e.g. 1–5).
  → **T6 (builder's call):** q = the own row's `qtyMin` (the smallest a buyer can take); a competitor
  counts when its `qtyMax` ≥ q. Without the own row, q = min(own tickets, 2).
  → own rows outside the scanned sections are not competitors (only the same section counts, PW6).
- **S5:** own listings with the same real price show the same shown price (one viewer, uniform). A
  competitor's struck "was" price is **not** a reliable real price (36/51 = 0.71, 41/52 = 0.79), so the
  comparison stays shown vs shown, as planned.
- **S6:** not run (the test copy had no ntfy topic). Pending.

**Spike results, second run (2026-12-17, listing 15305347609):**
- **S2 (typing):** in the hidden tab the "Current price $75" check passed, the box took **74** through the
  native setter + input/change, the hidden twin followed (74), the earnings line became "$333.00"
  (74 × 5 × 0.9) and the button read "Update price to US$74", enabled. React took the value.
  **Typing 75 (= current) turns the button disabled** (`disabled`, `aria-disabled="true"`): viagogo itself
  refuses a no-op, which matches the plan's "skip when the price is already right".
  **Nothing was pressed:** the probe looked for the button only 8 levels up from the box, and it sits in a
  footer block beside the form (9 up). Fixed: the button is now searched across the whole dialog, exactly
  one match required. The press + read-back (S2's last part) needs run 3.
- **S6:** ntfy accepted both pushes with the same `sequence_id` (server echoes it, so it supports
  updates), but **the owner's phone showed two separate alerts**, not one updated in place.
  The phone app is likely older than the update feature (it came with ntfy 2.16).
  → T12 / PW26 (builder's call, within the plan's "phones that support it"): keep `sequence_id`, so an
  up-to-date app updates in place; the PW26 refresh push goes out at **priority 2 (low: no sound, no
  buzz)** so on older apps the second alert arrives quietly instead of buzzing twice. The desktop
  notification is still replaced in place by its id, as planned.

**Spike results, third run (2026-12-17, listing 15305347609): S2 passes.**
- 75 → 74: Current price tile "$75" checked, 74 typed, exactly one enabled "Update price to US$74" button in
  the dialog, its amount = 74 → pressed in the **hidden** tab. Within 2 s the dialog was gone, no second
  dialog or confirmation appeared, and the card read "$74.00". The getListings read-back returned **74 on
  the first try** (T11's 3 retries stay as a margin).
- 74 → 75 the same way: dialog gone, card "$75.00", read-back **75**. The owner saw both changes live on
  another device signed in to the same account.
- The next dialog showed "$74 Current price", so the tile follows the saved price; the box still opens with
  the Recommended price every time (never trust the box, PW25).
- A drop over 30% (the `Show30PercentPriceDropWarning` flag) was not tried. Max drop stays ≤ 10%, and any
  extra dialog after the press fails the job as "the edit page looked different".
- **Edit flow for T10 / §5 (final):** open `SK.util.viagogoUrl(listingId)` (My listings searched for the
  number) → exactly one card with that listing number → its **Adjust price** button → the "Edit your price"
  dialog → check the **Current price** tile = `from` → type `to` into `_non_decimal` → exactly one
  "Update price to <cur><n>" button with n = `to`, enabled → press → dialog closes → read back.
**Builder's calls during the build (2026-12-17):**
- **Two-phase tab (T5, PW14).** `getListings` is on my.viagogo.com, where only a content script can call it
  (no host permission for the worker). A round's tab first opens My listings searched for the first
  watched listing, `content/sites/viagogo-price-read.js` reads the event's listings fresh, then the worker
  moves the same tab (`tabs.update`) to the filtered event page for the scan. One tab, one close.
- **The edit runs on my.viagogo.com, not www / sell.viagogo.com** (§5 said the latter before S1): the
  price ticket is refused on any other host or on a My listings page not searched for that listing.
  The my.viagogo.com content script entry gained `core/pricewatch.js`, `content/act.js`,
  `viagogo-price-read.js` and `viagogo-price-act.js`; no new permission.
- **A `currency` reason** ("its price on viagogo is in another currency") for §5's currency refusal.
- **Max drop capped at 25%** in Settings and in `content/act.js` (S3's 30% warning dialog is never reached).
- **`price cmp=<n>`.** "price" was already an alias of `prices`; `bg/commands.js` keeps the word as typed,
  and `price` with `cmp=` is the Price watch command (`price event=1` still means prices). Run only by a
  PC signed in as the alert's owner, like `off`.
- **The refresh push at priority 2** (S6), same `sequence_id`; the desktop notification is replaced by its id.
- **The per-event minutes** (`priceWatchMin`) are a select (your setting / 10 / 15 / 20 / 30) in the
  Features sheets of the popup, the drawer and the app, saving null for "your setting".

Target: ships with the unreleased **ext 7.18.0 / core 3.10.0** (owner, PW33). If 7.18.0 goes out first,
this moves to 7.19.0 / 3.11.0.

viagogo only for now. Touches both repos (extension and app), the shared core (`npm run sync-core`) and
`supabase/schema.sql`. The decisions marked "owner" were made on 2026-12-17; don't reopen them while
building. "Builder's call" values can move if the build or the spike shows a reason, and each change is
reported to the owner.

---

## 1. Goal

A user has listings for event X in, say, 3 sectors. Every ~15 minutes their **price watch PC** scans those
3 sectors on viagogo and compares every listing in them with the user's own listings, using the
**shown (discounted) prices** on both sides. Each comparison is stored. When a listing that was not ahead of
one of the user's listings at the last comparison is ahead now, the user gets a notification with:

1. their listing's shown price;
2. the competitor's shown price;
3. the price to set so the listing shows **2 (dollars, euros…) below** the competitor;
4. the profit if the tickets sell at that price;
5. an **Update price** button.

Pressing it makes the price watch PC open the listing in a background tab, click **Edit listing**, type
the suggested price and **Save**. Once a read-back confirms the new price, a second notification says
"Price updated". Clicking it opens viagogo's **My listings** searched for that listing.

**Fits the product goal:** it protects profit and cuts manual watching (goal 2 and the "least manual
watching" rule), and flags teammates so the team doesn't undercut itself blindly (goal 3).

**It changes a principle.** Until now the extension never wrote anything on viagogo. PW1 makes one guarded
exception. §5 describes the boundary.

### Non-goals

- No automatic price changes without a press. Every update starts with a person pressing a button.
- No price raises. The feature only follows a competitor down.
- No StubHub (a later phase, along the same lines).
- No change to the team's stored scans (`vg_scans`). Watch scans are not stored there (PW4).

---

## 2. Decisions (owner, 2026-12-17)

### What is watched, and how often

| # | Decision |
|---|---|
| PW1 | **Full auto-save on viagogo is allowed as one exception.** Only after a person presses Update, only the **price field of that person's own listing**, through one guarded write path with tests proving nothing else is pressed (§5). The README principle is reworded to match. |
| PW2 | **Opt-in per event, per person.** The user switches **Price watch** on for an event. All of their active viagogo listings in it are watched. |
| PW3 | **Interval: 15 min by default, adjustable** (10 / 15 / 20 / 30 min) in the user's settings, with a per-event override. |
| PW4 | **Same scan engine, not stored.** Watch scans reuse the 7.17.0/7.18.0 scheduled-scan machinery: readers, SW-paced steps, the minimized window, robot-check pauses, sector-ID filtered loads. Their rows are **not** saved to `vg_scans`; only the comparisons are stored. |

### The comparison

| # | Decision |
|---|---|
| PW5 | **Teammates are included and flagged.** A competitor row whose listing ID is a teammate's (from the `team_prices` view, which already exposes every member's viagogo `listing_id` + `user_id`) is marked as "Ana (teammate)". |
| PW6 | **"Ahead" = a cheaper shown price AND it can sell the quantity** a buyer of the user's listing would want (T6). One-ticket listings don't count against a pair. Same viagogo section only. |
| PW7 | **Trigger: a new listing ahead.** A listing that was not ahead at the previous comparison (new, or it lowered its price) is ahead now. Each such competitor alerts once. |
| PW8 | **Beat the one that just passed:** the suggestion wins back the position held before (just under the mover), not necessarily #1. When several moved at once, it beats the cheapest of the movers. |
| PW9 | **Ratio r = this listing's own** shown ÷ real price, from the same scan (the user's own listing appears in the scan by ID; its real price comes from My listings). |
| PW10 | **Gap: 2 units of the listing's currency** ($2, €2, £2), a per-user setting. |
| PW11 | **Below cost: warn, still offer.** The profit line says `LOSS −X L` and the button still works. |
| PW12 | **Profit = payout at the new price − cost, in lek**, with the listing currency next to it, per ticket and in total. Payout = new price × (the listing's own payout ÷ price, about 0.9); cost = the listing's buy price, else its tickets' lots (the same rule the listings card uses today). |
| PW13 | **Own listing missing from the scan:** use the r from that listing's previous comparison, if its real price has not changed since. Otherwise skip the listing this round and send no alert. |
| PW14 | **Fresh real prices:** before comparing, the price PC re-reads the user's listings for that event from viagogo's own My listings data (`getListings` with a filter). That is one extra quiet GET per round. |
| PW15 | **Rounding: down to a whole unit** (87.63 → 87), so the shown price stays at least the gap ahead despite r's wobble. |
| PW16 | **First comparison** (just switched on, or the previous row has been pruned): **one summary alert per user listing that is already behind** ("3 listings ahead of you in E106"), with a suggestion and the button. From then on, only new movers alert. |
| PW17 | **Teammate ahead: flag + button.** "Ana (teammate) moved ahead of you", with the suggested price and the button. The user decides whether to undercut or call them. |

### Storage

| # | Decision |
|---|---|
| PW18 | **One row per watched listing per comparison**: own shown and real price, r, rank, number ahead, the best competitor, and a small jsonb list of the listings ahead (id, shown price, quantity, teammate flag). |
| PW19 | **Owner-only, short-lived.** Only the listing's owner can read a row. A row is deleted once it is older than **10 × the event's effective interval** (150 min at the 15-minute default). Each comparison only needs the one before it. |

### The notification

| # | Decision |
|---|---|
| PW20 | **Desktop + phone + app.** A desktop notification with an Update button on every PC of the user; an ntfy push with an Update action; an app Inbox row with the same button. Any of them makes the price watch PC do the edit. |
| PW21 | **Prices are allowed in this alert** (an exception to "no prices in notifications"): only the user's own listing and the competitors' public shown prices, never client names, and only to the user's own topic. It **comes through mute and quiet hours.** |

### The update

| # | Decision |
|---|---|
| PW22 | **One price watch PC per user, set in Settings.** It is one of the user's own devices (the viagogo login is personal) and does both the watch scans and the edits. |
| PW23 | **That PC offline or unable** (Chrome closed, signed out of viagogo, robot-check pause): nothing scans or edits. After 15 min the user gets one **"Price watch PC offline"** alert (like Scan PC offline). A button press while it's offline waits (T9), then fails with a notification. |
| PW24 | **Click through the page:** open the listing in a background tab, click Edit listing, replace the price, click Save, then read the price back. |
| PW25 | **Checks before Save (all four):** the current real price still equals the price the suggestion was based on; the button hasn't expired; the drop isn't over the user's max drop; and after Save, a read-back must equal the new price before "Price updated" is sent. |
| PW26 | **The button is valid until the next comparison** of that listing. If the next scan still shows the competitor ahead, the **same** alert is refreshed with the new numbers (no second buzz). |
| PW27 | **Max drop per update: 10% by default**, a user setting. Above it the update is refused (and the alert says so up front, T8). |
| PW28 | **"Price updated" opens My listings searched for that listing number**, the way the popup's My listings lines already search viagogo's list through the address. |
| PW29 | **On failure: one "Price update failed" alert, no retry.** It gives the reason in plain words and has an **Open listing** button. |

### Where it shows

| # | Decision |
|---|---|
| PW30 | **The switch** is in the popup's event ⋯ menu and the viagogo drawer's Auto scans box, plus the app's Event page. |
| PW31 | **App: everything.** The per-event switch, Settings (price PC, interval, gap, max drop), Inbox rows with the Update button, and each watched listing's latest comparison (rank, ahead by, suggestion) on the Event page. |
| PW32 | viagogo only in this release. |
| PW33 | **Version:** folded into the unreleased 7.18.0 / 3.10.0 (the one-version rule). |

---

## 3. How it behaves (for the README, NOTIFICATIONS.md and help)

**Switching it on.** In the event's ⋯ menu (popup), the drawer's Auto scans box, or the app's Event page:
**Price watch: On**, with **Every: default (15 min) / 10 / 20 / 30**. The line under it says
`Price watch · 3 listings in E106, N105, S101 · on Home laptop · next 14:15`, or why it can't run
("no price watch PC set — Settings", "Home laptop offline since 13:40").

**Settings → Price watch** (per person): **Price watch PC** (only your own PCs; each says online/offline
and whether it's signed in to viagogo), **Every** (15 min), **Gap** (2), **Max drop per update** (10%).

**The alert** (desktop, phone, app Inbox):

```
Competitor ahead · E106 · Albania - Serbia · Tue 1 Dec 20:45
Yours: $92.40 shown (listed $125, 2 tickets)
Them:  $90.10 shown (4 tickets) · new          ← or "Ana (teammate)"
Set $119 → shows ≈ $88.10 (2 below them)
Profit at $119: +4,820 L (2 tickets) · was +6,110 L
[Update to $119]   [Open listing]
```

- Summary form on the first comparison (PW16): `3 listings ahead of you in E106 · cheapest $84.30`.
- Over max drop (PW27): no Update button; the last line says
  `$119 is 15% below $140: over your 10% max drop. Change it by hand or raise the limit.`
- Below cost (PW11): `Profit at $119: LOSS −1,200 L`, and the button stays.

**After the press:** the PC doing the edit may show `Updating listing 14000000001 to $119…` in the popup.
Then one of:

```
Price updated · E106 · Albania - Serbia
Listing 14000000001: $125 → $119 (shows ≈ $88.10)
[tap: My listings, searched for 14000000001]
```

```
Price update failed · E106 · Albania - Serbia
Listing 14000000001 stays at $125: its price changed on viagogo since the alert ($130).
[Open listing]
```

Failure reasons, in words: price changed since the alert · out of date (a newer comparison exists) · over
your max drop · price watch PC offline · not signed in to viagogo · the edit page looked different
(viagogo changed its layout) · viagogo showed an error · the price after Save was not the new one.

---

## 4. Technical choices (proposed, part of the approval)

- **T1. The switch is a 9th Features box, `priceWatch`**, in `event_features` (per person, per event), with
  `numbers.priceWatchMin` as the per-event interval override. That gives the popup/app ⋯ menus, "whose box
  runs", ended/paused states and the DB trigger for free. Unlike the other boxes, **its work runs only on
  the owner's price watch PC**, never for the whole team. `check_event_features` learns the new key and
  number. Box states: `cannot` (no viagogo link), `ended`, `paused` (archived), `waiting` (no price PC set,
  or the user has no active viagogo listing in the event), `running`.
- **T2. Per-user settings** in `profiles.settings.priceWatch = { device, everyMin: 15, gap: 2, maxDrop: 0.10 }`,
  normalized in `core/settings.js`. `device` is checked against the user's own `devices` rows. Removing that
  device clears it: the `clear_device_picks()` trigger (7.18.0) is widened to also clear
  `profiles.settings.priceWatch.device`.
- **T3. One pure core file, `core/pricewatch.js` (`SK.pricewatch`)**, shared with the app:
  - `eligible(row, own, opts)`: is the competitor row in scope (same section, can sell the quantity, T6).
  - `compare(own, rows, prev, team, opts)`: the comparison row (PW18), with `newAhead` = ahead now and not
    in `prev.ahead`; `first` when `prev` is missing or the own real price changed since it.
  - `ratio(own, rowOfOwn, prev)`: PW9 + PW13 → `{ r, from: 'scan' | 'last' } | null`.
  - `suggest(target, r, gap)`: `floor((target.shown − gap) / r)` (PW15), with the expected shown price.
  - `profit(listing, newPrice, cost, fx)`: PW12, reusing `core/profit.js`.
  - `checks(job, now)`: max drop, expiry, price unchanged (the pure part of PW25).
  - `alertText(cmp, …)`, `updatedText`, `failedText`, `statusLine`: every text in §3, used by the extension
    and the app.
- **T4. Watch scans in the scheduler.** `bg/listscan.js` gets a second task kind, `watch`:
  - The queue comes from `event_features` rows with `priceWatch` running for **this user**, only on the PC
    that is this user's `priceWatch.device`. It needs no site lease and no D35 enrolment (the switch is the
    opt-in); per-PC politeness (60–120 s gaps, one scan at a time) still holds, in the same queue, most
    overdue first.
  - Scope = the sections of the user's active listings in that event. The page is loaded filtered by their
    platform section IDs (`sections=a,b,c`, D28). If an ID is unknown, the first round loads the event once
    unfiltered to learn the layout (`put_layout`), and later rounds are filtered.
  - The job runs with `{ kind: 'watch', store: false }`. The drawer's scheduled mode returns the rows to the
    worker instead of calling `save_vg_scan`. It never counts as the team's last scan, never resets the
    team schedule, never claims the event's scan gate.
  - Before comparing, the same tab GETs `listingsApiUrl(0, 50, <vg event id>)` (PW14), same origin and
    read-only, and the results go through the existing listings sync.
- **T5. The comparisons table** (owner-only RLS, like `listings`):

  ```
  price_comparisons(
    id bigint identity pk, user_id uuid default auth.uid(), listing_id text, event_key text,
    vg_event_id text, section text, device_id text, at timestamptz default now(),
    currency text, own_real numeric, own_shown numeric, r numeric, r_from text,      -- 'scan' | 'last'
    rank int, ahead_n int, best jsonb, ahead jsonb,             -- ahead: [{ id, shown, qty, mate }]
    new_ahead jsonb, first boolean, suggest numeric, suggest_shown numeric,
    profit_lek numeric, alerted boolean default false, superseded_at timestamptz)
  ```

  Written only through `save_price_comparisons(p_rows jsonb, p_keep_min int)`. That RPC inserts the rows,
  sets `superseded_at` on each listing's previous row (which expires its button, PW26) and deletes the
  user's rows older than `p_keep_min` (= 10 × interval, PW19). `mate` holds a display name only, never a
  user id.
- **T6. "Can sell the quantity" (PW6):** a competitor counts when its ticket count is at least `q`, the
  smallest number a buyer of the user's listing can take: its split rule from `getListings` if the spike
  (S3) finds one, otherwise `min(own tickets, 2)`. Builder's call, set after S3.
- **T7. Update jobs table** (owner-only), the single source of truth for the button, whichever surface it
  was pressed on:

  ```
  price_updates(
    id bigint identity pk, user_id uuid default auth.uid(), comparison_id bigint, listing_id text,
    device_id text, from_price numeric, to_price numeric, currency text, via text,  -- desktop | phone | app
    status text,     -- queued | running | done | failed
    reason text, read_back numeric, created_at, started_at, finished_at)
  ```

  `request_price_update(p_comparison bigint, p_via text)` is the **only** way in. It refuses a comparison
  that isn't the caller's, is superseded (PW26), has no suggestion, or is over max drop. It also refuses
  a listing that already has a queued/running job. It copies `from_price`/`to_price` from the comparison;
  **nobody can pass a free price**. Rows are kept 30 days as the audit log (builder's call).
- **T8. Max drop** is checked three times: in the alert (no button), in `request_price_update`, and on the
  edit page against the live price.
- **T9. How a press reaches the PC:**
  - Desktop button (any PC of the user) → the worker calls `request_price_update(…, 'desktop')`.
  - Phone: the ntfy action posts `price cmp=<comparison id>` to the user's shortcuts topic. Whichever of the
    user's PCs reads it (commands already run exactly once) calls the RPC with `'phone'`. If the shortcuts
    topic is empty, the push gets no Update action, only "Open in app".
  - App Inbox → `request_price_update(…, 'app')` (a new entry in the app's write boundary).
  - The price PC pulls `queued` jobs for its user on its 30 s tick (pull, like P8), marks one `running`
    and runs it. A queued job whose comparison is superseded before it starts fails as "out of date". If
    the price PC is offline, the job waits until the button would have expired anyway (the next comparison
    time + 5 min), then the next PC of that user to see it fails it with "price watch PC offline".
- **T10. The edit runs in `content/sites/viagogo-price-act.js`**, which decides what to press, and the
  presses go through `content/act.js` (§5). The worker opens the listing's edit page (URL from the spike)
  in a background tab (minimized window if none, P14), passes the job, and waits for a result message
  with a timeout (90 s, builder's call). Then it closes the tab.
- **T11. Read-back** uses `getListings` filtered by the listing number (read-only, layout-proof). It is
  retried up to 3 times over 30 s, because viagogo may take a moment to show the new price. Only an exact
  match sends "Price updated" (PW25); the job stores `read_back`. The listing row is updated with the new
  price and gets a history entry.
- **T12. Alerts:** new types in `core/settings.js`. All of them go to the listing's owner only and can be
  switched off like the others.

  | key | title | default | through mute/quiet | phone priority |
  |---|---|---|---|---|
  | `priceAhead` | Competitor ahead | desktop + phone on | **yes** (PW21) | 4 |
  | `priceUpdated` | Price updated | desktop + phone on | yes (answers a press) | 3 |
  | `priceUpdateFailed` | Price update failed | desktop + phone on | yes | 4 |
  | `pricePcOffline` | Price watch PC offline | desktop + phone on | no | 3 |

  `priceAhead` uses one notification id per listing (`pw:<listing id>`). The refresh in PW26 replaces the
  desktop notification in place, and the ntfy push uses the same message id/sequence so phones that
  support it update it in place (checked in the spike, S6). Each alert is written to `alerts` (the app's
  Inbox) with `data = { comparisonId, listingId, suggest }`. `pricePcOffline` is sent once per outage,
  through `markHandled('once:pwoffline:<device>:<since>')`, like T3 of scan-devices. The command
  `price` is added to `bg/commands.js` and to COMMANDS.md.

---

## 5. The write boundary on viagogo (PW1)

Today `content/act.js` is "the one file that presses anything on a ticket site". A press there must come
from a real click in that tab, and `tests/act.test.js` fails if any other file dispatches events. Price
updates are started by a click **elsewhere** (a phone, the app, another PC), so they need a second,
equally narrow kind of permission:

- **A price ticket, not a click ticket.** The worker hands the tab one job (`{ jobId, listingId, from, to }`)
  through `chrome.tabs.sendMessage`, right after the job is marked `running` in the database (so it ran
  through `request_price_update`). The act file accepts **one** price ticket per tab, valid for 2 minutes.
- **What it may press:** on the listing's own edit page, and only there (URL checked against the listing
  number), it may press Edit listing, set the **price input** (native value setter + input/change events,
  the way a React field needs), and press Save. Nothing else. No quantity, split, delivery or delete; and
  only on `www.viagogo.com` / `sell.viagogo.com`. *(Built: on `my.viagogo.com` only, My listings searched
  for that listing, its Adjust price dialog and its Update price button; see the builder's calls at the top.)*
- **Ceilings:** at most **1 save per job**, **6 price saves per hour per PC**. Every press is written to the
  existing action log (Settings).
- **It refuses** when the field's current value ≠ `from` (PW25), when `to` > `from` or the drop > max drop,
  or when the currency shown ≠ the listing's.
- **Tests** (`tests/act.test.js`): `viagogo-price-act.js` is added to the named files and goes through the
  shared press; it never `fetch`es and never submits a form; the price ticket is single-use and expires; a
  page that isn't that listing's edit page is refused. A new browser test
  (`tests/browser/viagogo-price.mjs`) uses a stand-in edit page for the happy path, every refusal, a layout
  with no price field, and an error after Save.
- **README principle**, reworded: "Read-only by default. On viagogo it only reads pages and clicks 'Show
  more', with one exception you start yourself: **Update price** on a Price watch alert edits that one
  listing's price, through the same guarded file, and nothing else." The Chrome Web Store texts
  (`docs/webstore.md`, `PRIVACY.md`) get the same sentence.

---

## 6. The four sides

**Database: `supabase/schema.sql` + `tests/db/schema.test.mjs`**
- `price_comparisons` + `save_price_comparisons` (T5); `price_updates` + `request_price_update` and a
  worker-side `set_price_update(p_id, p_status, p_reason, p_read_back)` (T7). Both tables owner-only (RLS
  like `listings`), with no direct insert/update grants beyond the RPCs.
- `check_event_features`: the `priceWatch` key and `priceWatchMin` number (T1).
- `clear_device_picks()` widened to clear `profiles.settings.priceWatch.device` (T2).
- `sync_status` gains `priceUpdates` (newest job per user), so the app and popup refresh.
- Tests: owner-only reads; pruning at 10 × interval; superseding; the RPC's refusals (not yours,
  superseded, over max drop, a job already open, no free price); the trigger; a rerun changing nothing.

**Extension**
- `core/pricewatch.js` (new, T3) + `tests/pricewatch.test.js`. `core/features.js`: the `priceWatch` box and
  its states. `core/settings.js`: `priceWatch` settings + the 4 alert types. `core/help.js`.
- `bg/listscan.js`: the `watch` task kind (T4). New `bg/pricewatch.js`: per round, fresh listings → compare
  → `save_price_comparisons` → alerts; the job runner (T9–T11); the offline alert.
  `tests/pricewatch-worker.test.js`.
- `bg/remote.js`: the RPCs + reading jobs. `bg/commands.js`: `price cmp=<id>`. `bg/notify.js`: notification
  buttons → `request_price_update`; in-place refresh (T12). `background.js`: HANDLERS
  (`setPriceWatch`, `requestPriceUpdate`, `pricePcStatus`), `buildState` gains price watch status.
- `content/act.js` (price ticket, ceilings) + new `content/sites/viagogo-price-act.js` (§5).
  `content/sites/viagogo-event.js`: the scheduled mode's `store: false` path and the listings GET (T4);
  the Price watch switch in the Auto scans box (PW30). `manifest.json`: content-script entry for the edit
  page (and a host permission, if the spike finds the edit page elsewhere).
- `popup/popup.js` + `ui/components.js`: the switch in the event ⋯ menu, the status line, Settings → Price
  watch (PC select limited to your own devices).
- Tests: `tests/act.test.js`, `tests/browser/viagogo-price.mjs` (new), `tests/browser/popup.mjs`,
  `tests/browser/viagogo-event.mjs`.

**App (`../seat-tracker-app`, under its own CLAUDE.md and graphify rules)**
- `npm run sync-core` (`SK_EXTENSION=../seat-tracker-extension`): new `core-pricewatch.js`, plus
  features/settings/help. Add `pricewatch` to sync-core + `sk.js`.
- `src/lib/shapes.js` / `sync.js`: read `price_comparisons` (latest per listing) and `price_updates`.
  `model.js` `buildView`: `ev.priceWatch` (box state, listings with rank/ahead/suggest), Inbox rows with a
  live button state (valid / out of date / running / done / failed).
- `src/lib/actions.js`: `setPriceWatch` (event_features), `requestPriceUpdate` (the RPC only),
  `savePriceWatchSettings`. `tests/boundary.test.js`: may call `request_price_update`, never writes
  `price_comparisons` or `price_updates` directly.
- Routes/UI: Event page "Price watch" block; Settings → Price watch; Inbox Update button. Demo data:
  one watched event with a competitor ahead and a finished job. App tests + `npm run build`.

**Docs**
- Extension: this plan, README (Price watch section, the reworded principle, Settings, files list),
  NOTIFICATIONS.md (4 rows + sections, the price exception under Privacy), COMMANDS.md (`price`),
  `core/help.js`, `docs/webstore.md` + `PRIVACY.md`, notes `changes/aldo-price-watch.md` (where: both) and
  `changes/aldo-price-watch-database.md`; core stays 3.10.0, `manifest.json` set by `./release.sh`.
- App: README (Event page, Settings, Inbox, writes), its `changes/` note.

---

## 7. Spike first (on the owner's Chrome, few page loads, before step 1)

viagogo's seller edit flow has never been read by the extension, so check before building:

- **S1. Edit page:** its URL from a listing number; the Edit listing control; the price input (per ticket?
  which currency? does "You'll get" recalculate?); the Save control; what success and errors look like;
  any confirmation dialog.
- **S2. In a background tab / minimized window:** does the React page render, accept the value and save
  without focus? (Same risk as T11/T12 of listing-scans.)
- **S3. `getListings` fields:** a split rule (for T6); does the price update show up immediately (T11)?
- **S4. Own listing in a filtered scan:** the user's own listing appears in a `sections=` scan with its ID
  and shown price; how stable is its r between two rounds (PW9, PW13)?
- **S5. Shown prices are per viewer** (TODO.md: "every viewer sees their own numbers"). Check that, for one
  viewer, competitors and own listings are scaled the same way, so their order is real.
- **S6. ntfy in-place update** (same message id) on the owner's phone app (T12).

If S1 or S2 fails, go back to the owner before building (the fallback is PW1's second option: fill in the
price and let the user press Save).

---

## 8. Build steps (the owner OKs each one before it starts)

1. Spike S1–S6, results written into this plan.
2. Schema + DB tests.
3. Core (`core/pricewatch.js`, features, settings) + unit tests.
4. Service worker: watch task, comparisons, alerts, commands, job runner + worker tests.
5. Write boundary: `content/act.js` + `viagogo-price-act.js` + `tests/act.test.js` + the browser test.
6. Popup + drawer + Settings + browser tests.
7. App (sync-core, lib, Event, Settings, Inbox, demo, tests, build).
8. Docs, help, store texts, release notes in both repos.
9. Verify both repos: `node --test tests/*.test.js`, the DB and browser suites, app `npm test` + build,
   shared copies diffed with CR stripped.

## 9. Rollout

1. Run `supabase/schema.sql` in Supabase (new tables and RPCs; harmless to older builds).
2. Deploy the app. Its Price watch block says "needs 7.18.0 on your price watch PC" until a device reports it.
3. Publish 7.18.0 to the Store (check that the Store review accepts the reworded principle and the edit-page
   permission), then **Require 7.18.0**.
4. Each user: Settings → Price watch → pick their PC (signed in to viagogo, Chrome left open), then switch
   Price watch on for an event and test once with a small, safe change.

## 10. Risks

- **viagogo account risk.** Automated edits could be seen as bot activity. Mitigated by a press per edit,
  6 saves/hour, human-like steps, and watch scans paced like the existing scans. Owner accepts (PW1).
- **The edit page changes.** The update fails with "the edit page looked different" and nothing is pressed
  blindly. The browser test pins the expected shape.
- **r wobbles.** The shown price after the update may land a little off the target. Rounding down
  (PW15) leans toward the safe side, and the next comparison shows the real result.
- **Load.** One filtered page + one listings GET per watched event every 15 min, per user. Ten watched
  events ≈ 80 requests/hour on one PC. The robot-check pause (6 h) stops everything on that PC and sends
  the offline alert (PW23).
- **Teammate listings not yet synced** (about 10 minutes) count as outsiders until their owner's PC syncs them.
- **Prices in notifications** (PW21) pass through ntfy. The topic must stay secret, as today.
