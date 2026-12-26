# Lot review — expected payout and how each lot turned out — implementation plan

Status: **approved 2026-12-18 ("go with your recommendations and implement all the steps without
pauses"); ALL 7 STEPS BUILT 2026-12-18 in both repos, uncommitted.** O1–O4 (§9) taken as recommended:
Maybe too cheap is in, the thresholds as written, the review computed live, the lock in the app with
`expect_at`. No version change on the branch: the releaser picks it from the `changes/` notes.
Run `supabase/schema.sql` in Supabase before the app deploys.

- **Step 1 (data check), done by reading, not on live data:** the database can't be signed into from
  here, so the price bases were settled from the code and docs/research/viagogo-fees.md. Finding: scans
  keep the buyer's shown price (real × r, r 0.58–0.9 per event) and the only r stored was Price watch's
  (`price_comparisons`), deleted after 5 hours. **Beyond the plan:** each stored scan's summary now keeps
  `r` (the scanner's own listings, shown ÷ real: `SK.market.shownRatio`, set in background.js
  `saveVgScan`), and each daily record keeps the day's middle r (`dayOf` → `kinds[k].r`). One number,
  no listing id, so nothing private reaches the team. Days stored before this have none: the review
  lends the nearest day's r, else the event's (any section), else a live Price watch r, else says *no
  market data*. Market sold prices come from the daily records (÷ r); last sales are used only with a
  k measured from your own sales the market saw (`lastSalesK`), else not priced.
- **Step 2 (database):** `purchases.expect_payout` (≥ 0, to the cent) and `expect_at` (trigger
  `stamp_expect_payout`); `accept_transfer`: the new owner starts without one, the part kept keeps its
  share and its stamp (`sk.keep_expect_at`). 14 checks in `tests/db/schema.test.mjs`; note
  `changes/aldo-lot-review-database.md`.
- **Step 3 (core):** `core/reviews.js` + `tests/reviews.test.js` (13 tests); `core/market.js`
  `shownRatio` + the day's r (`tests/market.test.js`).
- **Steps 4–6 (app):** sync-core + `sk.js`; `shapes.js` (`expectPayout`, `expectAt`; last sales'
  `listingId`); `actions.js` (`expectRowOf` on a new lot, `saveLotExpect`, the old-database message);
  `lots.js expectLocked`; `src/ui/ExpectField.svelte` (New Lot, Add lot, the lot's line);
  `src/lib/reviews.js` (`reviewsOf`, `lotReview`, `reviewBook`) + `tests/reviews.test.js` (5 tests);
  `src/ui/ReviewCard.svelte` (How it went, the price chart with a table view);
  `src/ui/ReviewBook.svelte`; `Money.svelte` (6 tabs: Listings, Sales, Return, Review, Bank,
  Calculator: they fit at 390 px); `demo.js` (expected payouts, five finished Senidah lots sold for
  cash, a price history on the E106 listing). Extension `bg/remote.js` reads the two columns.
- **Step 7:** both READMEs, `changes/aldo-lot-review.md` in each repo. Verified: extension 708 unit
  tests, the database checks and `tests/browser/viagogo-event.mjs`; app 326 tests (the shared copy
  checked by `sync-core --check`) and the build; the tab, a lot's card and its chart checked in
  headless Chrome on `/?demo` (no console errors).
- **Differences from the plan:** (1) a lot's money is the lot's own figures (`costL`, `payoutL` as its
  sheet shows them), not Return on capital's rows; (2) an expected payout typed within an hour of the
  lot being made always counts, though the lot was made after its sale (you often sell first and buy
  after); (3) the days-held groups and the event price buckets use the plan's groups; venues come from
  the event's venue, else its info, else a sale's.

---

## 1. Goal

When you save a new lot, you type what you **expect it to pay out**, right after Spent. Example: 2 tickets
cost 50 €, and you'd be happy with 100 € in total from viagogo. Once the lot is done (every ticket sold, or
the event over), Seat Tracker tells you how it turned out and why. Across all your finished lots, it shows
what pays for you:

1. **Was it listed dearer than the market?** And did that win or lose?
2. **Would selling at once have paid more?** Based on this event's sales and on your own lots.
3. **Which venues do you do better at?**
4. **Do cheap or dear tickets earn you more?** In price bands, with how many sold, compared with the
   competitors in the same sections.
5. **Does holding the price high until the final days pay?** Do you keep losing, win small or win big
   when you do it?

It serves the product goal's second outcome (know what each deal earns) and protects profit by showing
which habits cost money. It is read-only toward every site and sends no notification. You only ever see
your own lots.

### Non-goals
- A team ranking, or anyone else's lots or results (LR8).
- Any extension screen. The extension gets the shared maths and the database column only (LR15).
- Notifications (LR16).
- Advice before buying ("lots like this one usually…"): possible later, on top of the same maths.
- Changing Minimum profit. It stays the floor; the expected payout is the target (LR1).

---

## 2. Decisions (owner, 2026-12-18)

| # | Decision |
|---|---|
| LR1 | A **new, separate field**, "Expected payout", on the lot. Minimum profit (docs/plans/min-profit.md) stays as it is, the floor. The review can show both. |
| LR2 | It is the **total payout for the whole lot** (2 tickets → 100). Under the box: the profit it implies (+50) and the amount per ticket. |
| LR3 | It is in **the lot's own currency**, the one Spent uses. For the analysis, it is turned into lek at the rate of the day the lot was bought, the way profit already works. viagogo's USD payouts are turned at the rate of their own day. |
| LR4 | **Optional**, and editable **until the first ticket of the lot is sold**, then locked, so the review stays honest. A lot saved without one can't get one after its first sale. Its review then skips "vs expected". |
| LR5 | A lot's review is made when the **whole lot is done**: every ticket sold, or the event over (the same clock Minimum profit locks on, `SK.stages.eventOver`). A part-sold lot shows its numbers so far, marked "in progress", with no verdict. |
| LR6 | Tickets still unsold when the event is over pay **0**: their cost is lost, as in Return on capital (R15). They are marked **Unsold**, so it's clear why. |
| LR7 | Shown in two places in the app: a **"How it went" card** on each lot sheet, and a new **Money → Review** tab with the patterns across all your lots. |
| LR8 | **Only your own** lots, sales and listings (they are owner-only today). Market figures (daily scan records, last sales) are already team data and are used as they are. |
| LR9 | Analysis 1 ("too dear?") compares the lot's price **with the market at that time**: each day it was listed, its price vs the section's cheapest and middle listing (daily scan records), plus what that section actually sold for (last sales). |
| LR10 | Analysis 2 ("sell at once?") uses **the market and your own lots**: the event's sales by days before the event (did prices rise or fall?), plus your lots grouped by days held. |
| LR11 | Analysis 4 bands are **made automatically from your own costs**: four bands, from the quarters of your lots' cost per ticket, so each band has lots in it. |
| LR12 | A pattern verdict ("you do better at X", "holding high costs you") needs **at least 5 finished lots**. With fewer, the numbers show with "too few to tell". |
| LR13 | A lot counts as **held high** when it stayed **above the section's middle price until the last 7 days** before the event. With no market data: it stayed within 10% of its first price until then. Lots get a style (§4.5), and the outcome of each style is compared. |
| LR14 | **Loss / small win / big win are judged against the expected payout.** Loss: payout under cost. Small win: profit, but under the expected payout. Big win: at or above it. A lot with no expected payout falls back to a fixed margin (small win under 25% on cost, big win 25% and up). |
| LR15 | **Extension: shared core and database only.** The maths goes in `core/reviews.js` (shared with the app, tested), the column in `schema.sql`. No extension screen for now. |
| LR16 | The Review tab speaks in **plain advice first** (short sentences), with the numbers under them. Period picker: 30 days / **90 days (default)** / all time. **No notifications.** |

---

## 3. The data (what exists, what's missing)

Nothing new is collected. Every analysis uses data Seat Tracker already keeps:

| Data | Where | Scope | Kept | Used for |
|---|---|---|---|---|
| Lot: qty, Spent, currency, day bought, event, section | `purchases` | yours | forever | every analysis |
| Where the lot's tickets went (listings, sales, sold elsewhere) | `purchases.assigned`, tickets, `lots.js` | yours | forever | which sales and listings belong to a lot |
| Sales: payout, day sold | `sales` | yours | forever | outcome, days held |
| A listing's price changes | `listings.history` | yours | **last 30 changes** | price timeline (A1, A5) |
| Daily scan records per section: cheapest, middle price, tickets sold and added that day | `vg_scan_days.summary.kinds[k].sections` | team | until further notice | market at that time (A1, A2, A4, A5) |
| Market last sales: price, when first seen | `vg_last_sales` | team | **180 days** | what the section sold for (A1, A2) |
| Price watch comparisons | `price_comparisons` | yours | **5 hours** | not usable: gone too soon |
| Exchange rates | `fx_rates` | team | forever | everything in lek |

The app already loads all of these (`vgDays` and `lastSales` in full), so the review needs no new fetch.

**Gaps the review must say out loud, never hide:**
- An event nobody scanned has no daily records, so no market picture. A1, the market half of A2 and the
  style in A5 then say "no market data for this event" (A5 falls back to the price-only rule, LR13).
- **Price bases differ.** A listing's price is the seller's price. Scans show the buyer's shown price
  (×r per event, the Price watch conversion). Market last sales are on the sales-view basis (×k, about
  1.29–1.35, docs/research/viagogo-fees.md). Every comparison must be made on one basis. Step 1 checks
  this on real data before any maths is written.
- `listings.history` keeps 30 changes. A listing repriced more than 30 times (Price watch) loses its
  oldest changes. Its timeline then starts at the oldest change kept and is marked "partial".
- Market last sales go after 180 days. In "All time", older lots keep their own numbers but lose the
  "what the section sold for" line.

---

## 4. The analyses

All money is in lek. Cost = the lot's Spent (fees included), turned at its bought day's rate. Payout =
viagogo's payout for the lot's tickets (a sale shared between lots is split per ticket, oldest lot first,
as `lots.js` already does), plus anything typed as sold elsewhere. Unsold = 0 (LR6). Only your own share
of a lot counts (as Return on capital, R13).

### 4.1 Per lot: the outcome
- **Profit** = payout − cost, and **margin** = profit ÷ cost.
- **vs expected** = payout − expected payout, in lek and %.
- **Size** (LR14): Loss / Small win / Big win.
- **Days held** = from the day bought to the day of the last sale (calendar days, same day = 1, as
  Return on capital). Return per day comes from `SK.returns`, so both tabs agree.

### 4.2 Analysis 1: listed dearer than the market? (per lot)
For each day a listing of the lot was up:
- its price that day (from `listings.history`), turned to the scans' basis;
- the section's **cheapest** and **middle** listing that day (daily record);
- a position: **under the cheapest**, **between cheapest and middle**, or **above middle**.

Plus, over the same days, **what the section sold for**: number of market sales and their middle price
(last sales, turned to the same basis).

Verdict, one of:
- **Too dear:** above the middle price on more than half of its listed days, **and** it ended as a loss
  or small win, or sold only after a cut, or didn't sell.
- **Dear and it paid:** above the middle price on more than half of its days, and a big win.
- **About right:** otherwise.
- **Maybe too cheap** *(builder's addition, for approval)*: sold within 2 days at or under the cheapest,
  and the section later sold for at least 15% more.

Example line: *"Above the section's middle price on 9 of 12 days. 14 tickets sold in the section meanwhile,
middle $82. You sold on the last day at $70, 18% under your expected payout. Too dear."*

### 4.3 Analysis 2: would selling at once have paid more?
**Per lot (on its card), from the market:** a "sell at once" estimate = the section's middle sold price
in the 3 days after the lot was bought (last sales, turned to a listing price) × qty × viagogo's keep
(0.90, `SK.profit.keepOf`). Compared with what the lot actually paid: *"Selling in the first 3 days would
have paid about 9,800 L; you got 11,200 L (+14%) by waiting 26 days."* No market sales in those 3 days →
"no sales to compare with".

**Per event (Review tab, for the events of your lots):** the event's average sold price per ticket by
**days before the event**: 60+, 30–60, 14–30, 7–14, 3–7, the last 3 (from the daily records' `sold`, and
last sales where there are no records). The tab says whether prices rose or fell toward the event.

**Your lots (Review tab):** finished lots grouped by **days held**: up to 3, 4–14, 15–30, 31+. Per group:
lots, margin, vs expected, return per day. Advice once two groups have 5+ lots each (LR12).

### 4.4 Analysis 3: venues (Review tab)
Per venue (the event's venue): finished lots, tickets sold %, total profit, average margin, % of lots at
or above expected, return per day, each compared with your own average over the period. A verdict
needs 5+ finished lots at the venue **and** a margin at least 10 points away from your average
(builder's threshold, for approval): *"You make more at Air Albania: 42% margin over 7 lots vs 24% on
average."*

### 4.5 Analysis 4 and 5: price bands, holding high (Review tab)

**Bands (LR11).** Cost per ticket in lek of your finished lots in the period. The cut points are the
quarters of those costs, rounded to 500 L, e.g. *under 4,000 / 4,000–7,000 / 7,000–12,000 / 12,000+*.
With fewer than 8 lots: two bands (under and over the middle). Under 5: "too few to tell". Per band:
- tickets bought, **sold %**, unsold %;
- profit, margin, % at or above expected, Loss / Small / Big counts;
- **vs the competitors:** the market's sell-through in the same sections over the same days
  (tickets sold ÷ tickets on offer, from the daily records) next to yours, and your middle sold price
  next to the section's middle sold price.

**Styles (LR13).** Each finished lot with a listing gets one style, from its price timeline up to
**7 days before the event**:
- **Priced to sell:** at or under the section's middle price from its first 3 days on.
- **Cut along the way:** started above the middle price and came down to it before the final 7 days.
- **Held high, cut late:** above the middle price until the final 7 days, then cut.
- **Held high to the end:** above the middle price until the end, never cut.

With no market data, the price-only rule decides (within 10% of the first price = held). Per style:
lots, Loss / Small win / Big win counts, average profit, unsold tickets. Plus **your last 10 finished
lots as a strip** (L / s / B, oldest to newest), so a run of losses or small wins shows at a glance.

### 4.6 Advice sentences (LR16)
Rules in `core/reviews.js`, each with its condition and its numbers. At most 4 are shown on top, ordered
by the money involved. Each one opens the table behind it.

| Rule | Shows when |
|---|---|
| "Holding high lost you money in 4 of 6 lots" | a held-high style has 5+ lots, and over half of them are losses or small wins |
| "Holding high paid: 5 of 7 lots beat your target" | a held-high style has 5+ lots, and over half of them are big wins |
| "Your lots sold in the first 3 days earned 12 points more" | two days-held groups have 5+ lots each and differ by 10+ margin points |
| "You make more at <venue>" / "less at <venue>" | §4.4 |
| "Cheap tickets (under 4,000 L) sell 90%, dear ones 55%" | two bands have 5+ lots each and differ by 20+ points sold % |
| "You keep missing your target by about 20%" | 5+ lots with an expected payout, and the middle "vs expected" is −10% or lower |

---

## 5. How it looks (app)

**New lot (`NewLotSheet.svelte`) and lot sheet (`PurchaseSheet.svelte`).** Under Spent: **Expected
payout** (total, in the lot's currency, the same currency picker). Under it, one line: *"+50 € profit ·
50 € per ticket · 2.0× cost"*. Once a ticket of the lot is sold, the box becomes text with a lock:
*"Expected 100 € (locked: first sale on 12 Jan)"*. A lot recorded by the extension's checkout reader has
no expected payout. Its sheet shows the empty box until the first sale.

**"How it went" card on the lot sheet.**
- *In progress* (part sold): profit so far, tickets left, vs expected so far. No verdict.
- *Done*: size badge (Loss / Small win / Big win, LR14), profit and margin, vs expected, days held, then
  one line each for A1 (verdict + reason), A2 (sell at once?), the style (A5), and a small chart of its
  price vs the section's cheapest and middle per day (when there is market data).

**Money → Review (6th tab: Listings, Sales, Return, Review, Bank, Calculator).**
1. Period picker (30 days / 90 days / all time), and the count of finished lots, e.g. *"12 lots finished,
   3 in progress"*.
2. The advice sentences (§4.6), or *"Too few finished lots to tell yet (3 of 5)."*
3. The last-10 strip and the totals: profit, margin, % at or above expected.
4. Sections, each one folded open: **Sell at once?** (days-held groups + the events' price-by-days
   lines), **Venues**, **Price bands**, **Holding high** (styles × outcome).
5. Every lot row opens its lot sheet.

The demo (`/?demo`) gets lots with expected payouts and finished outcomes, so the tab has something to
show.

---

## 6. Technical choices (proposed, part of the approval)

- **T1, database.** `purchases` gets `expect_payout numeric` (null = not typed, `check (>= 0)`) and
  `expect_at timestamptz` (when it was last set or changed, filled by a trigger). No new table, no RLS
  change: `purchases` is already owner-only (`own_rows`). The lock (LR4) is enforced in the app, because
  "first ticket sold" is worked out from listings, sales and tickets, not from one row. The review uses
  `expect_at`: an expected payout set **after** the lot's first sale is shown as "set after selling" and
  left out of the "vs expected" patterns.
- **T2, review computed live, not stored.** The review is worked out from the data each time it's
  shown, like Return on capital. It needs no new table and gets fixed when the data gets fixed. The cost:
  after 180 days the market last sales go, so old lots lose that one line (§3). *Option for later:
  freeze a done lot's review into a `purchases.review jsonb`.*
- **T3, one basis for prices.** Step 1 picks it. Expected: compare on the scans' shown basis, turning the
  listing price with the event's r (Price watch's conversion in `core/pricewatch.js`, reused, not copied)
  and last sales with the event's k where it is known. Where k is unknown, last sales show counts only.
- **T4, shared maths.** `core/reviews.js` (new, pure, no DOM), copied to the app by `npm run sync-core`:
  `outcomeOf`, `timelineOf` (listing history → price per day), `marketDays` (daily records → per-section
  cheapest and middle per day), `positionOf`, `tooDear`, `sellAtOnce`, `styleOf`, `bandsOf`,
  `groupStats`, `adviceOf`. It reuses `SK.returns` (days, return per day), `SK.profit` (keep, lek) and
  `SK.stages.eventOver`.
- **T5, the app's side.** `src/lib/reviews.js` builds the rows from the view (lots, sales, listings,
  `vgDays`, `lastSales`), like `src/lib/returns.js` does, and hands them to the core.
- **T6, section matching.** A lot's section is matched to a daily record's section key the way the
  drawer and Price watch already match them (sector IDs, then short names). An unmatched section = "no
  market data", never a guess.

---

## 7. The four sides

| Side | What changes |
|---|---|
| **Database** (`supabase/schema.sql`) | `purchases.expect_payout`, `purchases.expect_at` + trigger; `tests/db/schema.test.mjs` checks: the columns, the `>= 0` check, `expect_at` set on change only, another user can't read or write them. |
| **Extension** | `core/reviews.js` + `tests/reviews.test.js`. `bg/remote.js` `toPurchase` reads `expectPayout`, `expectAt` (the extension's model stays complete; its checkout reader leaves the column null). README: the Lot review section, the team table (Expected payout = yours), the Files list. `changes/aldo-lot-review.md` (where: both) and `changes/aldo-lot-review-database.md` (where: database). |
| **App** | `scripts/sync-core.mjs` FILES + `src/lib/sk.js` import; `src/lib/shapes.js` `toPurchase`; `src/lib/actions.js` (the lot save writes `expect_payout`; `tests/boundary.test.js` if the write boundary list needs it); `NewLotSheet.svelte`, `PurchaseSheet.svelte`, a small `src/ui/ExpectField.svelte`; `src/lib/reviews.js` + `tests/reviews.test.js`; `src/ui/ReviewCard.svelte` (lot sheet), `src/ui/ReviewBook.svelte` (tab); `src/routes/Money.svelte` (6th tab); `src/lib/demo.js`; README; `changes/aldo-lot-review.md` (where: both). |
| **Docs** | Both READMEs say the same: what Expected payout is, when it locks, what the review shows, that it's yours only, and that it needs scanned events for the market lines. |

---

## 8. Build steps (the owner OKs each one before it starts)

1. **Data check (read-only, no code kept).** On the real data, for 3–5 finished lots: does each
   listing's history cover its listed days? Do the daily records' section keys match the lots' sections?
   Which price basis does each source use (listing, scan shown, last sale), and which r and k make them
   comparable (T3)? Results are written into this plan; any change to §4 goes back to the owner.
2. **Database:** the two columns and the trigger, the schema tests, the database change note.
3. **Core:** `core/reviews.js` and its tests (the owner's 50 € → 100 € example as a test, plus loss,
   unsold, no market data, and partial history).
4. **App, the field:** sync-core, shapes, actions, `ExpectField` on the new-lot and lot sheets, the
   lock. Extension `bg/remote.js` mapping.
5. **App, the lot card:** `src/lib/reviews.js`, `ReviewCard.svelte`.
6. **App, the Review tab:** `ReviewBook.svelte`, Money's 6th tab, the demo data.
7. **Docs and verification:** READMEs, change notes in both repos; extension unit, database and browser
   tests; app tests and build; the shared copy diffed with CR stripped; the tab checked in headless
   Chrome on `/?demo`.

Rollout: run `supabase/schema.sql` in Supabase **before** the app deploys (an app without the column
saves lots without it, the way Spent was handled when it was added).

---

## 9. Risks and open points

- **Price bases (T3)** are the biggest risk: a wrong r or k makes "too dear" wrong. Step 1 settles it.
  Where the basis can't be made safe, the line shows counts and positions only, no money.
- **Small team, small samples.** The 5-lot rule (LR12) and the 10-point thresholds keep the advice
  quiet until it means something.
- **Lots across several listings or sales** (a lot split, or a sale fed by two lots): the timeline uses
  every listing that held the lot's tickets. The outcome splits sales per ticket, oldest lot first.
- **Lots sold for others or transferred** (selling-for-others): only your share counts, as in Return on
  capital.
- **The tab bar gets a 6th tab.** If it doesn't fit on a small phone, Review and Return share one tab
  with a switch (to decide on screen in step 6).

**For the owner to confirm with the plan:**
- O1: "Maybe too cheap" in A1 (§4.2), the builder's addition.
- O2: the thresholds: venue verdict 10 margin points (§4.4); bands 20 points sold % (§4.6); "Too dear" =
  above the middle price on more than half of its days.
- O3: the review computed live (T2), not frozen into the lot.
- O4: the lock enforced in the app, with `expect_at` marking late values (T1), not by the database.
