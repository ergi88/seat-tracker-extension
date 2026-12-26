# Minimum profit accepted — implementation plan

Status: **approved by the owner on 2026-12-18 ("yes start").** **All 7 steps built and verified in both repos (2026-12-18), uncommitted; StubHub (§8) is a later phase.**
- 2026-12-18, step 1 started: the probe is a separate, read-only extension in
  `Downloads/seat-tracker-mp-probe` (not a copy of Seat Tracker, nothing in this repo to remove). It presses
  and types nothing: it records the page while the owner types a price on the sell flow's price step and
  presses Adjust price on My listings, and its popup copies the log. Values of personal fields and the
  query string are never written. Checked on stand-in pages first (13 checks).
- 2026-12-18, first run done: **S7 answered, S8 closed without a run, one new question (S7b).** Results in
  §6. The first probe still wrote the page's visible text and hidden fields (the payout email, the card's
  last digits, viagogo's form token) into its log; nothing of it is kept in either repo. Run 2's probe keeps
  no field values and no hidden fields and blanks emails, card digits and long tokens (7 checks on
  stand-in pages, in both text encodings).
- 2026-12-18, run 2 done: the section is typed on `SeatDetails` and shown on the price step only in the
  "2x e-ticket" panel once pressed by hand. T3 settled (§6). **Step 1 done.**
- 2026-12-18, step 2 done (uncommitted): `supabase/schema.sql` adds `min_profits` (T1) with
  `check_min_profit` (a row may only name its owner's own request or listing: `min_not_yours`; the amount
  kept to the cent) and `drop_min_profit` (after delete on `requests` and `listings`, security definer, so
  a request a teammate deletes, or one deleted with its event, takes its owner's minimum with it). The
  table is in the owner-only `own_rows` loop and the `touch` loop; `sync_status` gains `minProfits`
  (the caller's own). **Beyond T1:** `sync_status` had reached Postgres's limit of 100 arguments to one
  `jsonb_build_object`, so it is now two objects joined with `||` (the same keys, the same answer).
  `tests/db/schema.test.mjs` has a new section (20 checks) and one in the cascades; 823 checks pass,
  667 unit tests pass. Change note `changes/aldo-min-profit-database.md`. Next: step 3 (core), after the
  owner's OK.
- 2026-12-18, step 3 done (uncommitted): `core/profit.js` (T2) adds `DEFAULT_WIN` (1.3), `KEEP` / `keepOf`
  (viagogo 0.90, StubHub 0.88), `minProfit` (listing, then request, then x1.3 of the cost, rounded to the
  cent; a typed 0 counts), `minFloor` (the whole listing, C2; rounded up to the cent; `missing` buy / rate /
  left; `reached` with no price), `minimumOf` (both; with no rate it still carries the minimum, so a field
  can show it), `minCheck` / `pctText`, `minLocked` (M6; part sold stays editable) and `minLine` (the words,
  one place for every screen). 8 new tests in `tests/profit.test.js`; 675 unit tests pass. No change note
  of its own: the feature's note comes with the screens. Next: step 4 (worker and editors), after the
  owner's OK.
- 2026-12-18: the owner approved the rest of the plan at once ("finish the entire plan").
- Step 4 done: `bg/remote.js` reads `min_profits` (small, fetched whole) into `m.minProfits` and
  writes it (`setMinProfit`: upsert or delete); `bg/events.js` `setMinProfit` (yours only; on a
  linked deal both rows; refused once locked); `background.js` `minStateOf` + the handler; each
  request and listing in the state carries `minProfit`. **Beyond T2:** `SK.profit.minState`, the one
  object every screen shows (the app builds it the same way), and `SK.stages.eventOver`, so "the event
  is over" is the clock Awaiting payout already uses (a site event has no `startsOn`, so
  `SK.events.isOver` alone would never lock it). A locked minimum is no longer checked: no Below
  minimum on a sold or past listing. `ui/components.js`: `minField` (request card knobs, popup listing
  cards), `minBadge`, the line in `moneyBox`; `ui/app.css`. Tests: `tests/worker.test.js`,
  `tests/profit.test.js`, `tests/stages.test.js`, `tests/browser/popup.mjs` (== minimum profit).
- Step 5 done: `VG.readPriceStep` (the price box, its "US$", the "2x e-ticket" summary, its open panel's
  section, the "you'll earn" share), `VG.sellFlowId`, `VG.adjustOf` (core/viagogo.js);
  `content/sites/viagogo.js`: the SeatDetails section kept in `sessionStorage` (section text only),
  the candidates and picker (T3), the line under the box in a shadow root (`data-sk-line="min"`),
  the sidebar's Minimum profit box, the Adjust price dialog's listing read from the click, Below
  minimum on viagogo's card line. *Listing now* (`sellTeamBox`) uses the same reader and says to open
  "2x e-ticket" when no section is known (the existing bug, fixed). New
  `tests/browser/viagogo-minprofit.mjs` (22 checks); every other browser test still passes.
- Step 6 done in the app: `sync-core`; `src/lib/shapes.js` (`minProfits` spec, `putMinProfit`),
  `model.js` (`minStateOf`, every request and listing gets `minProfit`), `actions.js`
  (`setMinProfit`), `tests/boundary.test.js` (written in lib/actions.js alone), `AddRequest.svelte`
  (under *Warnings, minimum profit…*), `DealSheet.svelte` (Money tab field and note),
  `RequestCard.svelte` and the Money listing rows (the badge), `demo.js` (W105 under its 3,000 L
  minimum), `tests/model.test.js`. **Beyond the plan:** the demo has no listing sold in parts (linking a
  demo sale to a listing sets off the demo's double-sale alarm test); the C2 case is in the model test.
- Step 7 done: README (Minimum profit, the team table, the browser test) and `core/help.js` in the
  extension; the app's README (Minimum profit, what the app writes); `changes/aldo-min-profit.md`
  (where both) in each repo. Extension 679 unit tests, 823 database checks and the browser tests pass;
  the app's 311 tests pass and it builds. Rollout: §9 (run `supabase/schema.sql` first).
The owner approves each build step (§7) before it starts, in both repos.
No version change on the branch: the releaser picks it from the `changes/` notes.

---

## 1. Goal

When a request is made, or a listing is linked (with or without tickets), you can set the **minimum
profit per ticket** you will accept. From then on, Seat Tracker warns you whenever a price would earn
less than that:

- on viagogo's **sell-flow price step** and in viagogo's **Adjust price** dialog (My listings), while you
  type, with: *"You're setting $90, 3% under $92.80, the lowest price that keeps your 2,400 L/ticket
  minimum"*;
- on the request and listing cards and the deal sheet, in the app and the extension, as a **Below
  minimum** badge when a listing's current price is under it.

It serves the "protect profit" part of the goal: a price cut below what you planned is caught before you
save it, not found later in the stats. It changes nothing on viagogo: reading only, as today.

### Non-goals

- No notification (desktop or phone) when a price is below the minimum (M7): a badge only.
- No StubHub price page yet (M9): a later phase, §8. The StubHub 12% fee goes into the shared math now,
  so the app's badges on StubHub listings are right from the start.
- No warning on Price watch's **Update price** button (M8 left it out). Price watch's own "loss = warn"
  stays as it is.
- No team-wide default setting (M12): the default is fixed at x1.3.
- Nothing is ever blocked: a warning, never a refusal (M10).

---

## 2. Decisions (owner, 2026-12-17)

| # | Question | Decision |
|---|---|---|
| M1 | Unit | **Lek per ticket.** |
| M2 | No number typed | The default minimum is **x1.3 per ticket**: a profit of 0.3 × the ticket's cost. |
| C1 | M2 vs M12 | With nothing typed, x1.3 is used **automatically**, so the check runs whenever a buy price is known. The field shows it greyed ("x1.3 default: 2,400 L"). Typing replaces it; clearing the field brings x1.3 back. No team setting. No buy price → "add a buy price to check this". |
| M3 | What the % measures | **Your price against the lowest price that keeps the minimum** (the floor): ($92.80 − $90) ÷ $92.80 = 3%. |
| M4 | Where it lives | On the **request**; a listing with no request gets its own; when both have one, the **listing's wins** (like buy price). Not per ticket. |
| M5 | Who sees it | **The owner only.** When A sells for B, the seller (A) sets it on A's listing. |
| M6 | When it locks | Only when the **whole listing is sold** (it may sell in several sales at different prices) or the **event is over**. Until then it stays editable. After it locks it stays visible, read-only. |
| C2 | A lot sold in parts | **Counted over the whole listing.** The minimum is a target for all its tickets together: what earlier sales brought in counts towards it, and the floor for the tickets left moves to match (example in §3). |
| M7 | Where else it shows | A **Below minimum** badge on request and listing cards (app + extension). No notification. |
| M8 | Which viagogo screens | The **sell-flow price step** (`sell.viagogo.com/secure/pipeline/sell/pricedetails`) and the **Adjust price dialog** on My listings. |
| M9 | StubHub | **Later phase.** StubHub keeps **12%** (viagogo keeps 10%). |
| M10 | Blocking | **Warning only**, read-only. |
| M11 | Extension editors | **Yes**: the popup's and the sidebar's request and listing editors get the field too. |
| M12 | Default setting | No team-wide setting (see C1). |
| C3 | The viagogo pages | Look at them in the owner's Chrome the way Price watch did (a temporary probe), reusing Price watch's findings for the Adjust price dialog. |

---

## 3. How it behaves (for the README, help and the app)

**Setting it.** Every request and listing has a *Minimum profit per ticket (L)* field next to its buy
price: in the app's Add request page (under More) and deal sheet, and in the extension's request card and
listing card. Empty means x1.3 of the ticket's cost, shown greyed in the box. The field stays editable
until the whole listing is sold or the event is over; then it shows the value it ended with, locked.
On a request with a linked listing, saving the field saves it on both, as the buy price does.

**The floor.** The lowest price per ticket that still keeps the minimum, in the listing's currency:

```
floor = (cost per ticket + minimum per ticket) in lek ÷ lek per unit of the listing's currency ÷ payout share
payout share = this listing's own (payout ÷ price), else what your listings say (keepRatio),
               else 0.90 on viagogo and 0.88 on StubHub
```

**A listing that sells in parts (C2).** Example: 4 tickets at 8,000 L, minimum 2,400 L each, so the
listing must bring in 4 × 10,400 = 41,600 L. Two tickets have sold and brought in 24,000 L. The two left
must bring in 17,600 L, so 8,800 L each: the floor for them drops. Had the first two brought in less, it
would rise. When earlier sales already cover the whole target, there is no floor any more and no warning
("the lot's minimum is already reached").

**The warning on viagogo.** While you type a price on the sell flow's price step or in the Adjust price
dialog, a line shows right under viagogo's price box (Seat Tracker's own, display-only) and at the top of
the sidebar:

- under the floor: *"You're setting $90, 3% under $92.80, the lowest price that keeps your 2,400 L/ticket
  minimum (#12)."* in red;
- at or over it: *"$95 keeps your minimum: 2,650 L per ticket."* in plain text.

The Adjust price dialog opens filled with viagogo's *recommended* price, so the check runs on that at once:
a recommendation under your floor is flagged before you touch it.

**Below minimum badge.** On a listing (and its request) whose current price, as last read, is under its
floor: *Below minimum −3%*. A request with no listing has no price, so no badge.

---

## 4. Technical choices (proposed, part of the approval)

- **T1. Table `min_profits` (owner-only).** `requests` is read and written by the whole team, so the
  minimum cannot be a column there (it gives away what the tickets cost you).

  ```
  min_profits(
    user_id    uuid not null default auth.uid() references auth.users on delete cascade,
    kind       text not null check (kind in ('request', 'listing')),
    ref        text not null,                       -- requests.id or listings.listing_id
    lek        numeric not null check (lek >= 0),   -- per ticket
    updated_at timestamptz not null default now(),
    primary key (user_id, kind, ref))
  ```

  RLS like `listings` (`user_id = auth.uid()` and member), the `touch` trigger, `sync_status` gains
  `min_profits` so the app and the PCs refresh. Clearing the field deletes the row (back to x1.3). Delete
  triggers on `requests` and `listings` drop a row whose request/listing is gone. The lock (§3) is
  checked in core and in both UIs, not in the database: the row only matters to its owner.
- **T2. Shared math in `core/profit.js`** (copied to the app by `sync-core`):
  - `DEFAULT_WIN = 1.3`, `KEEP = { viagogo: 0.9, stubhub: 0.88 }`.
  - `minProfit({ typed, costL })` → `{ perTicket, source: 'typed' | 'default' }` or `{ missing: 'buy' }`.
    The order is listing's typed → request's typed → x1.3.
  - `minFloor({ perTicket, costL, left, sold: [{ tickets, payoutL }], ratio, sellRate })` →
    `{ price, targetL, earnedL, needL, reached }`. `price` is rounded up to the cent, so it is really
    reached; `reached` = earlier sales already cover the target (no floor).
  - `minCheck(price, floor)` → `{ below, pct }` (pct to one decimal, shown whole from 1%).
  - `minLocked({ listing, soldTickets, event, venue, now })` → `{ locked, why: 'sold' | 'over' }`. Sold =
    status Sold, or no tickets left with at least one sale. Over = `SK.events.isOver`.
  - The cost per ticket is the one the deal already uses (listing's typed → request's typed → price list
    → site; the app passes the lots' lek when it has them, as the deal sheet does). What a sale brought in
    (`payoutL`) is the caller's: the extension converts `sales.amount` at the rates (`saleMoney`), the app
    uses the deposit's lek when it has one.
- **T3. Matching on the sell-flow price step.** The page has no listing number yet. The candidates are
  your open requests and your active/pending listings in that event and section (the same match
  `sellTeamBox` makes). Those whose ticket count equals the page's come first. If several are left, the
  **highest floor** is used, and the line says which one (#12) with a picker to change it, as `sellPick`
  does for the event. In the Adjust price dialog the listing is known (T4), so its own floor is used,
  counted over its sales (C2).
- **T4. Reading the price, never writing it.** A capture `input` listener on the document and the existing
  MutationObserver read the price box's value. Nothing is set, prevented or pressed. In the Adjust price
  dialog the box is `input[name="editPriceInsightsPricePerTicket_non_decimal"]` (Price watch spike S1:
  whole units, opens with the recommended price). The listing is the card whose **Adjust price** button
  was pressed (read from the click, not by pressing), unless the spike (S8) finds the number in the
  dialog itself. The sell-flow price box comes from spike S7. The line under the box is drawn in a shadow
  root marked `data-sk-line`, like the lines already drawn on viagogo's listing cards.
- **T5. Where the code goes in the extension.** The sell-flow step stays in `content/sites/viagogo.js`
  (`renderPrice`, mode `price`). The dialog goes in its `listings` mode (`renderListings`, my.viagogo.com).
  The editors are a `minField` beside `buyField` in `ui/components.js` (request card knobs, listing card),
  used by the popup and the sidebars. Writes go through a `setMinProfit` handler in `background.js` →
  `bg/events.js` → `bg/remote.js` (upsert or delete), and `bg/remote.js` reads the table into state like
  `listings`. Price watch's `viagogo-price-act.js` (being built) is not touched.
- **T6. Privacy.** `min_profits` is owner-only. Floors are never written to any team view or to an alert.
  `team_prices` is unchanged.

---

## 5. The four sides

**Database: `supabase/schema.sql` + `tests/db/schema.test.mjs`**
- `min_profits` + RLS + the `touch` trigger + the cleanup triggers on `requests` and `listings`;
  `sync_status` gains `min_profits`.
- Tests: owner-only read and write (a teammate sees nothing, can write nothing); `lek >= 0`; a deleted
  request or listing drops its row; a rerun of the file changes nothing.

**Extension**
- `core/profit.js`: T2 + `tests/profit.test.js` (or a new `tests/minprofit.test.js`): the defaults, the
  order, the floor at both shares, the C2 example, `reached`, the lock, the %.
- `bg/remote.js` (read + write `min_profits`), `bg/events.js` `setMinProfit`, `background.js` handler +
  state (`minProfits`), the requests' and listings' floors worked out in the state the popup and the
  sidebars get.
- `ui/components.js`: `minField`, the Below minimum badge on the request and listing cards, the line in
  `moneyBox`. `popup/popup.js` and `popup/popup.css`, `content/drawer.css`.
- `content/sites/viagogo.js`: the reader and the line (T3, T4) in `price` and `listings` modes.
- `core/help.js`: the field and the warning. `tests/worker.test.js`, `tests/browser/popup.mjs`,
  `tests/browser/viagogo-listings.mjs` (the dialog) and a new `tests/browser/viagogo-minprofit.mjs`
  (`viagogo-price.mjs` is Price watch's): stand-in pages built from
  the spike's findings (no real listing data), checking the line under, at and over the floor, a box it
  cannot find, and that nothing on the page is changed.

**App (`../seat-tracker-app`, under its own CLAUDE.md and graphify rules)**
- `npm run sync-core` (`SK_EXTENSION=../seat-tracker-extension`): the new `core-profit.js`.
- `src/lib/shapes.js` / `sync.js`: read `min_profits`. `model.js` `buildView`: each request and listing
  gets `minProfit = { typed, perTicket, source, floor, pct, below, reached, locked, why }`, with C2's
  sold part from the listing's sales.
- `src/lib/actions.js`: `setMinProfit(kind, ref, lek | null)` (upsert or delete; both rows on a linked
  deal). `tests/boundary.test.js`: the app may write `min_profits`.
- `src/routes/AddRequest.svelte` (the field under More), `src/routes/DealSheet.svelte` (the field beside
  the buy price; *Lowest price for your minimum: $92.80*, with "2 left, 24,000 L already in" when C2
  applies; locked text), `src/ui/RequestCard.svelte` and the listing rows (the badge). `src/lib/demo.js`:
  one deal under its minimum, one sold in parts.
- `tests/model.test.js`: the view's `minProfit`, the C2 case, the lock.

**Docs**
- Extension: `README.md` (the field, the warning, the table in "The team": *yours*), `core/help.js`.
  App: `README.md`. `NOTIFICATIONS.md` is unchanged (no notification).
- `changes/aldo-min-profit.md` (type feature, where both) and `changes/aldo-min-profit-database.md`
  (where database) in the extension; `changes/aldo-min-profit.md` in the app.

---

## 6. Spike first (the owner's Chrome, a temporary probe, few page loads)

Price watch's spike already mapped the Adjust price dialog (S1, S2). What is still unknown:

- **S7. The sell-flow price step** (`sell.viagogo.com/secure/pipeline/sell/pricedetails`): the price
  input (selector; per ticket or total; whole units or cents), the currency shown beside it, whether the
  quantity and section `readSellDetails` reads are on the same step, and whether React re-creates the input
  as you type (so the listener must sit on the document).
- **S8. The Adjust price dialog's listing:** does the dialog show the listing number, or only the card
  that opened it? Does the box keep its name across viagogo's locales?

The probe only reads and logs (no presses, no typing). It is removed when the spike is done, as Price
watch's was. The findings are written into this plan; the stand-in pages for the browser test are built
from them.

**Results, run 1 (2026-12-18, a 2-ticket listing for a Düsseldorf event):**
- **S7. The sell-flow price step** is `sell.viagogo.com/ww/Secure/Pipeline/Sell/PriceDetails` (capital
  letters; `VG.isPricePage` already matches it, case-blind, after the locale). The steps before it are
  `TicketDetails/Quantity`, `/ListingNotes`, `/DeliveryDetails`, `/SeatDetails`.
  - The box is **`input[name="ticketPrice"]`**: `type="text"`, `inputmode="decimal"`, label *Per ticket*,
    inside `[data-testid="input-wrapper"]` with an `aria-hidden` **"US$"** span beside it. **Per ticket,
    decimals allowed.** viagogo **prefills it with its recommended price** ("…we recommend pricing it at
    US$ 65, which we've prefilled for you"), so the check runs on that at once, as in the dialog.
  - The element stays the same while typing (not re-created). A document-level listener is still used.
  - The page shows the payout: *"If all of your tickets sell, you'll earn US$ 135.00"* at $75 × 2 and
    US$ 127.80 at $71 × 2, so **payout = price × tickets × 0.90**, which matches `KEEP.viagogo`. The line can
    read the share from the page when it is there (builder's call: the page's share wins over the
    learned one on this step).
  - Another `inputmode="decimal"` box on the same page is the **face value**
    (`data-testid="face-value-inline"`). The reader must take `name="ticketPrice"` only.
  - **The section is not on this step.** It shows only *event, venue, date · "2x e-ticket"* (a button).
    `VG.readSellDetails` needs a "Section …" line, so it finds nothing here: the existing *Listing now* box
    (`sellTeamBox`) waits forever on this layout. That is an existing bug, fixed by this plan's step 5
    with whatever S7b finds. → **S7b**, below.
- **S8. Closed without a run.** Price watch's built and live-verified `viagogo-price-act.js` goes card →
  *Adjust price* (`adjustOf`: up to 6 levels from the card, exactly one button) → the dialog
  (`aria-labelledby="repricing-map-modal-header"`) → `input[name$="PricePerTicket_non_decimal"]` and the
  *Current price* tile. The reader does the same link backwards: the *Adjust price* button you pressed is
  matched to the one card in `VG.readListingCards` whose `adjustOf` is that button. Whether the dialog
  repeats the listing number does not matter then. The browser test covers it with a stand-in dialog.

**S7b (run 2): where is the section?** One of: behind the "2x e-ticket" button on the price step; on an
earlier step (most likely `SeatDetails`), to be remembered for this tab's sell flow (`sessionStorage`);
or nowhere, in which case the match is by **event + quantity**, with the picker (T3). Run 2's probe logs,
per step, only the lines that mention a section, row or tickets and the fields' labels (no values), and
what appears when the owner presses "2x e-ticket".

**Results, run 2 (2026-12-18): the section is in two places, neither on the price step as it opens.**
- Every step's address carries one query key, **`ID`** (the sell flow's own number; only the key was
  logged, never its value).
- **`TicketDetails/SeatDetails`** asks for it: **`input[name="sectionId"]`** (`role="combobox"`, label
  *Section*), with `rowText` (*Row*), `firstSeat`, `lastSeat` and an "I am missing seat or row
  information" box.
- From `ListingNotes` on, every step has a summary button under the title: **"2x e-ticket"** (or "2x
  mobile ticket transfer"), a `button` inside a box that is the parent of an expandable panel. Pressing it
  (`aria-expanded="true"`) puts the panel into the page with **"Section 2"** and the split rule ("Sell any
  quantity of my tickets"). Until it is pressed, the panel is **not in the page at all** (not merely
  hidden), so it cannot be read without a press, and the extension never presses.

**→ T3, settled (builder's call, within M10 "read-only"):** the section on the price step comes from,
in this order:
1. **The open summary panel**, whenever it is in the page (the owner pressed "2x e-ticket" by hand): its
   "Section …" line. The MutationObserver picks it up the moment it appears.
2. **What was typed on SeatDetails in this tab**: the reader reads `input[name="sectionId"]`'s value
   (and the quantity from the summary button) as the owner leaves that step, and keeps it in
   `sessionStorage` under the flow's `ID` value. `sessionStorage` is this tab's own and ends with it.
   Only the section text and the quantity are kept, never seats or anything else.
3. **Neither**: match by **event + quantity** (the summary button's "2x"), with the picker, and the line
   says "Press *2x e-ticket* on viagogo's page to show the section, or pick the request here."
The same order fixes the *Listing now* box (`sellTeamBox`), which today waits for a section line the price
step no longer shows.

**Step 1 is done.** The probe folder and the scratch tests are deleted; nothing in this repo or the app
was changed for the spike.

---

## 7. Build steps (the owner OKs each one before it starts)

1. Spike S7–S8, results written into §6.
2. Database: `schema.sql` + `tests/db/schema.test.mjs` + the database change note.
3. Extension core: T2 in `core/profit.js` + tests.
4. Extension worker and editors: `bg/remote.js`, `bg/events.js`, `background.js`, `ui/components.js`,
   popup; badges; tests.
5. Extension viagogo pages: the sell-flow step and the Adjust price dialog (T3, T4); browser tests.
6. App: `sync-core`, lib, routes/ui, demo, tests (`npm test`), the copies diffed with CR stripped.
7. Docs, help and the change notes in both repos; the full test suites in both.

---

## 8. Later: StubHub (phase 2)

The same warning on StubHub's own price screens (its sell flow and editing a listing's price), from a
sidebar like `content/sites/stubhub.js`, registered only once a PC has turned StubHub on. It needs the
same kind of spike on stubhub.ie first. The math is already there (`KEEP.stubhub = 0.88`).

---

## 9. Rollout

1. Run `supabase/schema.sql` in Supabase. Older PCs and the old app never read `min_profits`, so nothing
   breaks before they update.
2. Release the extension (the releaser, on main). The app deploys after.
3. On day one every listing with a known buy price is checked against x1.3, so some may show *Below
   minimum* straight away. That is the default doing its job, not a fault.

---

## 10. Risks

- **viagogo changes its price box.** Then the line silently goes missing. The sidebar says "Couldn't
  read viagogo's price box" when it finds none on a price page, and the browser test pins the selectors.
- **The payout share.** viagogo's 0.9 held on every listing read so far (Price watch S3), and a listing's
  own ratio wins. A new market or fee change would move the floor: the share used is shown in the line's
  tooltip.
- **No exchange rate yet** for the listing's currency: no floor, and the line says why.
- **Price watch is being built on the same pages.** Its act file presses in the same dialog; this only
  listens there. The two must not both draw under the price box: the min-profit line takes that spot,
  Price watch keeps its own surfaces (alerts, Inbox).
- **A request with several listings or several requests in one section** (T3): the highest floor is the
  safe pick, and the line names which one it used.
