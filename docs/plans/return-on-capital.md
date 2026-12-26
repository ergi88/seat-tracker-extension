# Return on capital — implementation plan

Status: **approved 2026-12-18 ("implement it entirely"), ALL STEPS BUILT 2026-12-18, uncommitted, no
database change.** Both repos were read for it (the owner allowed it on 2026-12-18).
- Extension: `core/returns.js` + `tests/returns.test.js` (15 tests), README (the sales section and the
  Files list), `changes/aldo-return-on-capital.md` (where: both).
- App: `scripts/sync-core.mjs` lists `core/returns.js`, `src/lib/sk.js` imports its copy;
  `src/lib/returns.js` + `tests/returns.test.js` (10 tests); `src/ui/ReturnBook.svelte`,
  `src/ui/CompareCard.svelte`; `src/routes/Money.svelte` (the Return tab, five tabs); README;
  `changes/aldo-return-on-capital.md`.
- Verified: extension 694 unit tests, app 321 tests (shared copy in step, identical with CR stripped),
  app build clean, and the tab checked in headless Chrome on the demo data (rank, open a row, compare,
  group by event, slider), no console errors.
- **Differences from the plan:** (1) a sale has no sheet of its own in the app, so tapping a sale row
  opens it in place (its purchase days, sold and bank days, money, days counted) with **Open lot**
  buttons; a sale with no lot opens the lot sheet to link one (as Inventory does). (2) The slider
  saves when let go, since saving a device setting rebuilds the view.

## 1. Goal

Show how hard each lek worked: the profit a sale made for the money put in **and the days that money was
locked**, so the owner sees which deals were the smartest use of money, not only which made the most.
It serves the product goal's second outcome (know what each deal earns). It is read-only, stores nothing
new, sends no notification and shows only your own deals.

### Non-goals
- A team ranking or anyone else's results (R21).
- Anything in the extension's UI: the drawer and popup stay as they are (R23).
- Advice before buying ("deals like this returned X%/day"): a later phase (R24).
- Notifications (R25), new tables (R26), compounding or yearly percentages (R3).

## 2. Decisions (owner, 2026-12-18)

| # | Decision |
|---|---|
| R1 | The headline score is **return per day**: profit ÷ cost ÷ days. |
| R2 | Shown as % a day; summaries also show % per 30 days. |
| R3 | Simple, never compounded. |
| R4 | The feature is called **Return on capital**. |
| R5 | The clock starts on the lot's purchase date (`purchases.bought_on`). |
| R6 | Two clocks, **sold date** and **deposit date**, each with its own weight in the result (§3.2). |
| R7 | A same-day sale counts as 1 day. |
| R8 | A sale with no lot is left out, with "link a lot to see its return". |
| R9 | Each sale counts on its own (its share of the lot's cost), plus a lot-level result. |
| R10 | Sold tickets come off lots oldest first, as today. |
| R11 | Cost includes fees: the lot's Spent (what the bank charged). |
| R12 | Payout as today: the deposit's lek once in the bank, today's rate until then. |
| R13 | Only your own share counts; sales that are all someone else's are left out. |
| R14 | Losing sales count, with a negative return, in red. |
| R15 | Tickets never sold count as −100%; "money locked now" shows unsold stock. |
| R16 | Two badges: **Most efficient** and **Most profit**; the list sorts by return per day. |
| R17 | Small stakes don't get ranked; the rule is the builder's recommendation (§3.5). |
| R18 | Both: a ranked list, and picking sales to compare side by side. |
| R19 | A **Group by** dropdown with every grouping as an option (§4). |
| R20 | Each sale is compared with your own average ("3.1× your average"). |
| R21 | Yours only. |
| R22 | In the app, Money gets a new tab. |
| R23 | App only. |
| R24 | Before-buying advice: later. |
| R25 | No notifications. |
| R26 | Worked out live; no new table. |
| R27 | Calendar days. |

## 3. The measures

### 3.1 One sale

- **Cost (C):** what the sale's tickets cost in lek: their lots' Spent (`purchases.spent_all`, what the
  bank charged, fees included, R11), shared per ticket exactly as `src/lib/lots.js` already does. A lot
  whose Spent was never typed counts at the rate of the day it was bought and carries an **estimate** mark.
- **Payout (P):** as the Sales tab: its share of the deposit once in the bank, else today's rate (R12).
- **Profit** = P − C. **Return (R)** = profit ÷ C.

### 3.2 The two clocks (R6)

- **Sold days (ds)** = sold date − purchase date.
- **Cash days (dc)** = deposit date − purchase date. Until the deposit comes in, the cash clock keeps
  running to today and the sale shows **still out** (its numbers are provisional).
- Both are calendar days (R27), at least 1 (R7).
- **Weighted days (d)** = ws × ds + wc × dc, with ws + wc = 100%. Default **50 / 50**, set with a slider
  in steps of 10% on the tab (§4).
- **Return per day** = R ÷ d (R1, R3). **Per 30 days** = that × 30 (R2).
- **Profit per day** = profit ÷ d (money, for the Most profit side).

Edge cases:
- **A sale that took tickets from several lots:** each part has its own purchase date; the sale's days are
  the cost-weighted average of its parts.
- **Sold before bought** (sell first, buy after, which `lots.js` allows): the sold clock counts 1 day; the
  cash clock still runs from the purchase to the deposit. Such deals rank high because they lock little
  money for little time, which is true.
- **Sold outside viagogo** (`assigned.other`): its own day and lek; the cash clock stops on its day (paid
  in hand).

### 3.3 The owner's example, in lek

A: 1,000 L → 3,000 L, sold on day 5, deposit on day 20. B: 5,000 L → 8,000 L, sold on day 11, deposit on day 15.

| | A | B |
|---|---|---|
| Profit | 2,000 L | 3,000 L |
| Return | 200% | 60% |
| Sold in / cash back in | 5 / 20 days | 11 / 15 days |
| Weighted days (50/50) | 12.5 | 13 |
| **Return per day** | **16.0%** (Most efficient) | 4.6% |
| Profit per day | 160 L | 231 L (Most profit) |

With the slider on 100% sold date, the numbers are the owner's first ones: 40% against 5.5% a day.
The compare card says: "A made 3.5× more per lek per day. B made 1,000 L more profit."

### 3.4 Totals (groups, the period, the benchmark)

Weighted by money, so a cheap ticket can't swing a group:
- return = Σ profit ÷ Σ cost
- return per day = Σ profit ÷ Σ (cost × d)
- average days = Σ (cost × d) ÷ Σ cost
- **Benchmark (R20):** a sale's or group's return per day ÷ the return per day of all your sales in the
  period shown → "3.1× your average" (or "0.4× your average").

What is counted:
- **Your share only (R13):** a sale or lot partly someone else's counts your part (`SK.whose`, as the Sales
  totals do). One that is all someone else's is left out. Teammates' sales of your tickets (`v.held.sales`)
  count your share, at their lot's cost.
- **Losing sales (R14):** a negative return, in red.
- **Never sold (R15):** once the event is over, unsold tickets show as a **Not sold** row: −100%, both
  clocks running from the purchase to the event day. They count in the totals.
- **Left out (R8):** sales with no lot, or no cost (no rate). A line at the bottom says how many, and
  opens the sale sheet to link a lot.
- **Money locked now (R15):** the cost of your unsold tickets whose event isn't over (free, listed or
  reserved) plus the cost of sold tickets whose deposit hasn't come in, with how many days, on average,
  that money has been out.

### 3.5 Small stakes (R17, the builder's recommendation)

A sale is a **small stake** when its cost is under **a third of the median cost** of the sales in the
period shown. With fewer than 5 sales in the period, the bar is a flat **1,000 L**.
- It stays in every total and in the list, with a "small stake" pill.
- It is listed after the ranked ones, under "Not ranked: small stakes".
- It never gets a badge.

The rule adapts to how big your usual deals are, so a 500 L ticket sold in a day can't top a list of
20,000 L deals.

### 3.6 Badges (R16)

- **Most efficient:** the highest return per day among ranked rows (not a small stake, profit above 0).
- **Most profit:** the highest profit.
- One row can get both. A row still out can get a badge, with its "still out" pill.
- The same badges apply within groups when grouped.

## 4. How it looks (app: Money → Return)

The tabs become **Listings · Sales · Return · Bank · Calculator** (R22). The tab's heading reads "Return on
capital". From top to bottom:

1. **The Sales tab's search box and platform filter**, working the same way.
2. **Period:** This month · This year · All time, the same buttons as "Spent by seller". A sale belongs to
   the period of its sold date; a Not sold row to its event's date.
3. **Weights:** "Sold date 50% · Deposit date 50%", a slider in steps of 10%.
4. **Hero:** return per day (and per 30 days), return, profit, money locked now.
5. **Group by** (R19): Each sale (the default) · Lot · Event · Section · Venue · Buying site · Buying
   account · Month sold.
6. **Rank by:** Return per day (the default) · Profit.
7. **The list:** one row per sale or group.
   - The title is the event, section and sale number, or the group's name.
   - The line under it reads, for example, "sold in 5 d · cash back in 20 d · 1,000 L → 3,000 L".
   - The right side shows "16.0%/day" and "×3.1 avg".
   - Pills: Most efficient, Most profit, still out, estimate, small stake, Not sold, and "for Ana" (a
     share).
   - Tapping a sale opens its sale sheet; tapping a group opens it in place, with its sales ranked inside.
8. **Compare** (R18): a button that turns on tick boxes. Tick 2 or more rows (sales or groups) and a
   compare card shows the measures side by side, with the best in each line marked, and the sentence from
   §3.3. Closing it returns to the list.
9. **Footer:** the left-out counts (§3.4).

The weights, group, rank, period and the tab itself are kept per device, like `moneyTab` today
(`store.saveDeviceSettings`), so the database is untouched (R26).

## 5. Technical choices (proposed, part of the approval)

- **T1. Pure math in the extension's core:** `core/returns.js` (`SK.returns`), copied to the app by
  sync-core. It is tested in both repos and ready for the later before-buying phase (R24). It holds:
  - `days(from, to)`: calendar days between two `YYYY-MM-DD` dates, at least 1.
  - `clocksOf({ parts: [{ boughtOn, costL }], soldOn, depositOn, today })` → `{ soldDays, cashDays, out }`.
  - `itemOf({ costL, payoutL, soldDays, cashDays }, weight)` → `{ profitL, ret, days, perDay, profitPerDay }`.
  - `totalOf(items, weight)`: the money-weighted totals of §3.4.
  - `smallStakes(items)`: the bar and the flags of §3.5.
  - `ranked(items, by)` and `badges(items)`.
  - `compareText(a, b)`.

  The extension doesn't load it at runtime yet: no manifest or service-worker change.
- **T2. App glue:** `src/lib/returns.js` builds the items from `store.view`:
  - the sales and held sales, with their lots from `view.inventory.saleLots` (each lot's `boughtOn`,
    `spentAll`, `boughtFrom`, `accountId`);
  - the deposit day (the deposit's `received_on`; `bankedOn` for held sales);
  - the lots left unsold after their event, and sales outside viagogo.

  It also holds one key function per Group by option.
- **T3. UI:** `src/routes/Money.svelte` gets the tab; the new `src/ui/ReturnBook.svelte` (like `SalesBook`
  and `BankBook`) and `src/ui/CompareCard.svelte` do the rest.
- **T4. No database change:** no `schema.sql`, no `bg/remote.js`, no new sync field. X-Client-Info is
  untouched.
- **T5. No version change:** the `changes/` notes decide the version at release.

## 6. The four sides

- **Extension logic:** `core/returns.js` and `tests/returns.test.js` (the example of §3.3, the edge cases
  of §3.2, the totals, small stakes, badges and the compare sentence).
- **Database:** none.
- **App:**
  - `scripts/sync-core.mjs` FILES gains `core/returns.js`; `src/lib/sk.js` imports
    `core-returns.js`;
  - `src/lib/returns.js` and `tests/returns.test.js`;
  - `Money.svelte`, `ReturnBook.svelte`, `CompareCard.svelte`;
  - `model.js` only if the view doesn't already hand out a lot's purchase date and seller with
    `saleLots` (it does carry `inventory`).
- **Docs:**
  - App `README.md`: the Money tab section gains "Return".
  - Extension `README.md`: one line saying Return on capital is in the app.
  - Change notes `changes/aldo-return-on-capital.md` in both repos (type: feature, where: both).

## 7. Build steps (the owner OKs each one before it starts)

1. Extension: `core/returns.js`, its tests and the change note.
2. App: sync-core (with `SK_EXTENSION=../seat-tracker-extension`), `lib/returns.js` and its tests.
3. App: the Return tab (period, weights, Group by, Rank by, list, badges, compare, footer).
4. Docs in both repos and the app's change note.
5. Verify:
   - `node --test tests/*.test.js` in the extension and `npm test` in the app;
   - the shared copy diffed with CR stripped;
   - the tab checked on the running app with real data.

## 8. Risks

- **Sales with no lot are left out (R8).** If many sales have none, the tab shows little until lots are
  linked. The footer count makes that visible.
- **Lots whose Spent was never typed** use the rate of the purchase day: close, not exact. They are marked
  "estimate".
- **A still-out sale's number drops every day until its deposit comes in.** That is intended (the money
  really is locked), and the pill says so.
- **viagogo pays after the event,** so with the deposit clock weighted in, deals for far-off events rank
  lower. That is the point of R6; the slider lets the owner see either view.
