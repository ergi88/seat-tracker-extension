# Plan: selling tickets for someone else, and handing tickets over

Status: **phase 1 and phase 2 (Transfer) built 2026-12-05** in both repos, folded into extension 7.15.0 /
core 3.7.0 with events and venues; not committed or released (release order: 4.8: `schema.sql` first).
What phase 2 differs from section 5:
- one offer per lot at a time (`transfer_waiting`); the same offer id again changes it;
- a whole lot also drops A's notes (`notes` cleared, the order number kept) and what it was assigned to
  (listings, sales, other; its Seats note stays);
- the storage rules are `tickets_holder_read` and `tickets_holder_drop` (read and delete only): B saves
  the moved copy into B's own folder through the existing rule, never into A's;
- the offers reach the app through a `transfer_offers` view (the lot's event, section, price, how many
  tickets and their seats), counted in `sync_status`;
- taking an offer back sends no message; changing one sends one only if it goes to someone else;
- B's app moves stray PDFs after every sync too (`moveStrayPdfs`), so one that failed moves later;
- the app's helpers are in `src/lib/transfers.js` with `tests/transfers.test.js`; the Inbox tab's badge
  counts offers waiting for you; the demo has one.

What phase 1 differs from below:
- the app's tests are in `tests/selling.test.js` (not `model.test.js`), next to `lots.test.js`,
  `boundary.test.js` and `sync.test.js`;
- B's view of a sale that did not say which tickets it took is guessed from the tickets B can see (a
  ticket A named that B cannot see counts as A's, `allocate`'s `useNamed`), so it may differ from A's
  split until A picks the tickets;
- the demo (`?demo` in the app) has an example of both sides.

Written 2026-12-04. The owner of the product made the decisions in
section 1 on 2026-12-04. Section 1b lists the smaller points I settled myself because they weren't asked.
Check those before building. Don't reopen section 1 while building. Ask only if something turns out very
different from what section 0 says.

It covers both repos: this extension and `../seat-tracker-app`. The app has its own CLAUDE.md and graphify
rules. Follow those rules when working there, and ask the owner before changing either repo.

## The problem

Teammate A sometimes sells tickets that teammate B bought. B sends the tickets to A (WhatsApp or similar), A
lists them on A's own viagogo account, the sale and the payout land with A, and A then passes the money on to B
outside the app. Seat Tracker sees A's listing, A's sale and A's deposit, so it counts all of it in A's
statistics. The tickets were never A's.

Two tools fix it, each released on its own:

1. **Sell for someone (phase 1).** The tickets stay where A has them. A lists and sells them as before, but
   marks them as B's. They leave A's statistics and count in B's. The app tracks the money A has to pass on
   to B.
2. **Transfer (phase 2).** A hands a lot, or some of its tickets, over to B for good. B accepts it, and from
   then on it's B's lot, with its PDFs, in B's inventory. A no longer sees it.

## 0. Where things stand (checked 2026-12-04)

- Extension 7.15.0 (`manifest.json`) and core 3.7.0 (`core/config.js`): events and venues phase 1, built
  but not committed or released (`docs/plans/events-venues.md`). This plan comes after it.
- **Everything has one owner.** Listings, sales, lots (`purchases`), tickets, ticket links
  (`listing_tickets`), deposits, `deposit_sales` and reservations all carry `user_id`. Row-level security
  lets only that person read or write them (`own_listings`, `own_sales`, `own_rows` in
  `supabase/schema.sql`). So every number in the product counts a sale as its seller's.
- **Where the statistics are worked out:**
  - App, `src/lib/model.js` `buildView`: listing money (`moneyOf`), sale money (`saleMoneyOf`, the lot
    cost through `withLots`), the payout pipeline (`pipelineOf`), the Bank (`bank.deposits`,
    `bank.waiting`, `bank.bankedL`), Spent by seller (`spentBySeller`), and Inventory (`lotsOf` in
    `src/lib/lots.js`).
  - App screens: `src/routes/Money.svelte` (Listings: "Profit if all sell"; Sales: `SalesBook.svelte`;
    Bank: `BankBook.svelte`, Spent by seller) and `Inventory.svelte`.
  - Shared core: `core/sales.js` `groupSales` / `addTo` / `rate`, which totals sales, tickets, payout,
    profit and win rate. Both the extension's My Sales sidebar and the app's `SalesBook` use it.
  - Extension: `background.js` `salesOf` (sales with money, through the deposits) and `buildState`;
    `ui/components.js` `listingTotals` (popup and sidebar); `content/sites/viagogo.js` (listings tiles
    near line 665, My Sales tiles near line 1628); `popup/popup.js` (listing totals near line 361).
- **Shared tickets exist, but don't fit.** `shares` (schema.sql, the app's `src/lib/shares.js`) is for
  teammates who *buy together*. The lot's owner must be the buyer. Every member must hold at least 1 ticket
  (`check_share`). The cost is split by count, and sold tickets go round the members in turn. "A sells for
  B, none of it is A's" can't be expressed in it. These pieces of it can be reused:
  - the read-only `shared_*` views, which read past the owner-only rule;
  - `sees_sale` and `banked()`, which give the lek the bank credited for one sale and nothing else;
  - the "who owes whom" text (`transfersOf`, `owesText`);
  - the way both mirrors keep teammates' rows in maps of their own, never mixed into your own rows
    (`bg/remote.js` SPECS, the app's `shapes.js`).
- **Buying accounts are private** (`buy_accounts`, own rows only), and `purchases.account_id` is
  `not null`. A can't pick one of B's accounts.
- **PDFs live in the owner's folder** (`tickets/<user id>/<ticket id>.pdf`). The storage rule is
  folder-based (`tickets_own`). The app's daily sweep (`orphanFiles` in `src/lib/tickets.js`, run from
  `actions.js` `afterSync`) deletes any PDF in your folder that none of *your* tickets point at.
- **A lot that stops being yours stays in your mirror.** The `purchases` sync spec has no `idCol` on
  either side (`bg/remote.js` SPECS, the app's `src/lib/shapes.js`). Tickets, listings and deposits have
  one.
- **The extension mirrors enough to work the split out itself:** purchases, tickets, links, deposits,
  shares and the `shared_*` views (`bg/remote.js` SPECS, used by the double-sale alarm).
- **Older builds can't wipe a new column.** The extension saves listings and sales with
  `resolution=merge-duplicates` (`bg/remote.js`, near lines 546 and 566), which updates only the columns
  it sends.
- **Notifications never carry client names or prices** (product rule, README). Team messages go out
  through the app's `messageTeam` (`actions.js`) and the extension's equivalent.
- **Ticket statuses** (`core/stages.js`): the money path is sold → awaiting_payout → paid_out → done.
  `done` means the money reached the bank (a deposit). `tickets.status_pin` has a check listing every
  stage key.

## 1. The owner's decisions (2026-12-04)

| # | Question | Decision |
|---|---|---|
| 1.1 | When B's tickets reach A, who records the lot? | **A records it** in A's own inventory (A uploads the PDFs B sent), **or nobody does**: only A's viagogo listing and sale exist. B never records it. |
| 1.2 | Who can B be? | **A teammate or someone outside the team** (typed by name). For an outsider, the tickets only leave A's statistics. Nobody's statistics count them. |
| 1.3 | What happens on B's side (teammate)? | **They count in B's statistics.** B sees A's listing, sale and payout of them, read-only, the way shared tickets work. |
| 1.4 | Transfer vs "on B's account" | **Two tools.** Transfer: the lot moves to B's inventory for good, and A no longer sees it. Sell for: the tickets stay with A, and A lists and sells them, but they count as B's. |
| 1.5 | At what level can A mark something as B's? | **Any level:** a ticket, a whole lot, a listing or a single sale. A lot's mark covers its tickets, and a listing's mark covers its sales that have no tickets. The most specific mark wins, so a lot can be part A's and part B's. |
| 1.6 | Track the money A owes B? | **Yes, in lek.** The amount is the lek A's bank credited for that sale (estimated at today's rate until the deposit is entered), less any fee A types. A or B marks it handed over, with a date and an amount. |
| 1.7 | A's Bank tab | **Keep the deposit and mark B's part.** The deposit stays as it arrived. It shows "of which X L is B's, to pass on" until the money is handed over. A's own totals leave B's part out. |
| 1.8 | How a transfer happens | **B accepts it.** A sends an offer. B picks which of B's own buying accounts bought the tickets, and only then does the lot, with its PDFs, become B's. A can cancel before B accepts. |

## 1b. Smaller points I settled (not asked: say if any is wrong)

| # | Point | Default |
|---|---|---|
| D1 | Order | Phase 1 is Sell for (it fixes the wrong statistics). Phase 2 is Transfer. |
| D2 | Where you mark and transfer | **In the app only**, like lots, tickets and deposits today. The extension shows the "for B" tag and leaves B's part out of its totals, but has no buttons for it. |
| D3 | Transfer to an outsider | Not possible, because they have no app. For outsiders, use Sell for. |
| D4 | What can be transferred | A whole lot or some of its tickets (the lot is split), or a number of tickets from a lot that has no tickets yet. Only tickets that aren't sold, reserved, on an active listing or in a share. A takes them off listings first. Tickets that are already listed should use Sell for. Frozen lots can't be transferred. |
| D5 | Shared tickets | A ticket in a share can't be marked, and a marked lot can't be shared. Shares already split everything their own way. |
| D6 | Who sets a mark | Only the row's owner (A). B can't refuse a mark. B can message A. |
| D7 | Notifications | Team messages to B when A marks something as B's, when A offers a transfer, when it's accepted or declined (to A), and when money is handed over. They name the event, never an amount or a price (product rule). |
| D8 | Changing a mark | Anytime, until the money for it is in a handover. Then it's locked until that handover is deleted. |
| D9 | A sale holding both A's and B's tickets | Each ticket is worth the sale's payout ÷ its tickets (as shares do). The lek is split with `SK.profit.splitLek`, so the parts add up exactly. |
| D10 | New ticket status | `to_pass_on` ("To pass on"): the money reached the seller's bank but hasn't been handed over. `done` comes once it has. B's view words the same status as "With A". |
| D11 | Outsider names | Free text, up to 60 characters. Names are grouped ignoring case and spaces, and the names you used before are offered. |
| D12 | B leaves the team | The marks stay. B shows as "former teammate" and no longer sees anything. |
| D13 | Older PCs | Once the release is out, require it (Settings → required version), so every PC's totals agree. Older builds don't harm the data (section 0), they just count B's part as A's. |

## 2. How it behaves (for the READMEs and help)

### 2.1 Whose a ticket is

Every ticket's worth of money belongs to someone. `core/whose.js` works it out, the same on a PC and in the
app, in this order:

1. the ticket's own mark ("Mine" on a ticket beats its lot's mark, so a lot can be part A's);
2. else its lot's mark;
3. for the part of a sale or listing with no ticket or lot behind it: the sale's mark;
4. else the listing's mark;
5. else it's the seller's own.

The tickets and lots decide whenever they're known. A sale's or a listing's own mark covers only the part with
no lot behind it (the "nobody records it" case, 1.1). The app offers each mark where it applies: on a lot and
on each of its tickets, and on a listing or a sale only when no lot is behind it. Otherwise it points to the
lot.

A mark is one of: nothing (the owner's), **a teammate**, or **someone outside the team** (a name).

### 2.2 What A sees

- **Nothing disappears.** Inventory, Listings and Sales keep every row. B's part carries a tag ("for Ana",
  or the outsider's name), and its money is shown greyed out and left out of every total.
- **Totals count only A's part:** Profit if all sell, the Sales profit, win rate, sold and tickets, the
  pipeline, Spent by seller, and Inventory's counts. A mixed sale counts A's tickets only.
- **Money → "Selling for others"** (new), one row per person: tickets held, listed and sold, the money owed
  (how much is final and how much is an estimate), what was handed over, and a **Hand over** button.
- **Bank:** each deposit stays as it arrived. Under it: "of which 12,400 L is Ana's · to pass on", or
  "handed over 3 Dec". The "in the bank" total counts A's part only. A new **Handed over** list shows the
  money passed on.
- **Extension:** the popup's listing totals, the viagogo listings tiles and the My Sales tiles and rows do
  the same: B's part is tagged and left out of the totals.

### 2.3 What B sees (a teammate)

- **Inventory:** lots and tickets A holds for B, read-only, "held by A". Their cost counts in B's Spent.
- **Listings and Sales:** A's listings and sales of B's tickets, read-only, "sold by A", B's part only,
  counted in B's totals.
- **Status:** B's tickets go sold → awaiting payout → paid out → **With A** (to_pass_on) → done once
  handed over.
- **Money → "Others selling for you":** one row per seller, with what is owed to B and what B received. B
  can record a handover too ("A gave me the money").
- **Bank → "Received from teammates":** each handover, counted in B's "in the bank" total.
- B never sees A's other listings, sales or deposits, A's buying accounts, or A's bank name or notes.

### 2.4 Someone outside the team

A types their name. The tickets leave A's statistics and count in nobody's. They still show under "Selling for
others", with what A owes them and what A handed over (A records it).

### 2.5 The money owed (1.6)

Each **item** is one sale's part for one person, or one sold-elsewhere entry (`assigned.other`) for their
tickets. Its lek is:

- **final:** that sale's share of A's deposit (`SK.sales.depositShares`, the same rule as `banked()`),
  times the person's part of the sale;
- **estimate:** the payout at today's rate, times their part, until the deposit is entered;
- **sold elsewhere:** the lek it brought.

A **handover** is the money passed on: a date, the lek handed over, an optional fee A keeps (bank or transfer
costs, typed, 0 by default), notes, and the items it covers. By default it covers every item not yet covered,
oldest first, with the amount filled in as their lek less the fee. Either side can record it.

**Owed** to a person = their items' lek − every handover's (amount + fee). If it isn't zero once everything is
final, the row says so ("still owed 400 L" or "400 L too much handed over"). An item in a handover is done
(D10).

### 2.6 Transfer (phase 2)

1. A opens a lot and taps **Transfer to a teammate**. A picks the teammate and which tickets (or how many,
   for a lot with no tickets yet), then taps Send.
2. B gets a team message and an Inbox card: "A is handing you 4 tickets for <event>". B taps **Accept**,
   picks one of B's own buying accounts, and confirms. Or B taps **Decline**.
3. A can cancel the offer while it's waiting.
4. On accept, the database moves the lot, or a new lot split off it, to B: B becomes the owner, with B's
   buying account. The link to A's request goes, and the tickets go with it. B's app then moves the PDFs
   into B's folder.
5. From then on it's simply B's lot. A no longer sees it, A's statistics lose it, and B's statistics gain
   it, cost included.

Accept checks everything again (D4). If the tickets changed since the offer (sold, listed, shared), it refuses
with the reason, and the offer stays until A cancels it or B declines it.

## 3. Data model at a glance

| Where | What's new | What it's for |
|---|---|---|
| `purchases`, `tickets`, `listings`, `sales` | `for_user uuid`, `for_name text` | the mark (2.1) |
| `handovers` | new table | money passed on (2.5) |
| `handover_items` | new table | which items a handover covers |
| `held_lots`, `held_tickets`, `held_links`, `held_listings`, `held_sales` | new read-only views | what a teammate holds or sells for you (2.3) |
| `sees_sale` | extended | so `banked()` and `held_sales` work for B |
| `tickets.status_pin` check | adds `to_pass_on` | the new status (D10) |
| `transfers` | new table (phase 2) | offers waiting for B |
| storage | `holds_file()` rule and `file_in_use()` (phase 2) | moved PDFs |

## 4. Phase 1: Sell for someone

### 4.1 Database (`supabase/schema.sql`)

Idempotent like the rest of the file (`add column if not exists`, `create or replace`, guarded constraints).
New columns go at the end of their tables, and new view columns go at the end of their views.

1. **The mark** on four tables:
   ```sql
   alter table public.purchases add column if not exists for_user uuid;
   alter table public.purchases add column if not exists for_name text not null default '';
   -- the same on tickets, listings and sales
   ```
   - No foreign key to `auth.users`, so a mark outlives the person (D12).
   - Both empty: the owner's. `for_user` set: a teammate. `for_name` set: someone outside the team.
   - Never both (a check). `for_name` is trimmed and at most 60 characters.
   - On `tickets` only, `for_user = user_id` means "mine" explicitly, beating the lot's mark (2.1).
2. **`check_for()` trigger** on the four tables, when the mark changes:
   - `for_user` is in `members`;
   - `for_user <> user_id`, except on tickets;
   - a ticket with `share_id`, or a lot with a share, can't be marked (D5);
   - a row whose money is in a handover can't change its mark (D8).

   Also add the matching refusal to `save_share`: a lot or ticket with a mark can't be shared.
3. **`held_for(...)` helpers** (security definer, like `share_has`). They answer "is this ticket, lot,
   listing or sale held for this person?", following 2.1 in SQL: the ticket's mark, else its lot's; for a
   sale, the tickets it took, else the counted lots it came off (`assigned.sales`, `assigned.listings`),
   else its own mark, else its listing's.
4. **The `held_*` views**, modelled on `shared_*`, each showing only what is held for the one reading it:
   - `held_lots`: no account, order ref or notes, and `assigned` limited to what concerns them;
   - `held_tickets`, `held_links`;
   - `held_listings`: with the payout;
   - `held_sales`: with `banked_all` / `banked_on` from `banked()` and `named`, as `shared_sales` has.

   Writes are revoked on every one of them.
5. **`sees_sale`** gains "or the sale is held for me", so `banked()` answers B.
6. **`handovers`**:
   - `id`;
   - `user_id` (the one who passes the money on: the seller, A);
   - `to_user uuid` or `to_name text` (exactly one);
   - `given_on date`, `amount_all numeric >= 0`, `fee_all numeric >= 0 default 0`, `notes`;
   - `created_by uuid` (A or B), timestamps.

   **`handover_items`**:
   - `handover_id`, `user_id`;
   - `ref text`: `s:<sale id>` or `o:<lot id>:<entry id>`;
   - `to_key text`: the person, either the user id or `n:` plus the name, lower-cased;
   - `lek numeric`: its lek when it was recorded, for the record;
   - unique (`ref`, `to_key`), so an item is in one handover at most.
7. **`save_handover(p_id, p_fields jsonb, p_refs text[])`** and **`drop_handover(p_id)`**, security
   definer:
   - A may record one to anyone, over A's own items;
   - B may record one only to themselves, over items held for B;
   - nobody else may;
   - each ref must belong to that person.

   RLS on both tables: read when `user_id = auth.uid()` or `to_user = auth.uid()`. There are no write
   policies, so the functions are the only way in (as with `shares`).
8. **`tickets_status_pin_check`**: add `to_pass_on` to both lists.

### 4.2 Shared core (copied to the app)

- **`core/whose.js` (new), `SK.whose`.** Pure, with the usual IIFE plus `module.exports`. Add it to
  `FILES` in the app's `scripts/sync-core.mjs` (after `core/sales.js`) and to `src/lib/sk.js`.
  - `markOf(row)` → `null` (the owner's) | `{ user }` | `{ name }` | `'mine'`
  - `whoOfTicket(ticket, lot)`, and `keyOf(who)` / `labelOf(who, names)`, with outsider names grouped
    (D11)
  - `saleParts({ sale, tickets, counted, listing, seller })` → `{ own, parts: [{ who, units, frac }] }`:
    `tickets` are the ones the sale took, named or guessed by the caller (see below)
  - `listingParts(...)`, the same for a listing's tickets and lots
  - `scale(money, frac)`: a money object (`payoutL`, `costL`, `profitL`, `total`, …) for one part
  - `itemsOf(...)` and `owedOf({ items, handovers })` → per person
    `{ who, itemsL, finalL, estimateL, handedL, feeL, owedL, status }`
- **`core/sales.js`:** `addTo` honours `s.part`. It counts `s.part.own` of a sale's money and tickets, and
  totals the rest under `others`. `groupSales` and `rate` work on that. With no `part`, nothing changes.
- **`core/stages.js`:** the `to_pass_on` stage (D10). `saleStage` and `ticketStatus` take
  `held: { forOther, handed }`, and `MONEY` gains the stage.
- **Which tickets a sale took:** the caller passes them in. In the app they come from `lib/lots.js`
  entries (named, or guessed in page order). On a PC they come from `core/ticketalerts.js` (`namedBy` /
  `openSales`). One test must check that both give the same split for the same rows (section 6).
- **`core/help.js`** (extension only): help text for the tag and the totals.

### 4.3 Extension: service worker

- **`bg/remote.js`:**
  - `toPurchase`, `toTicket`, `toListing` and `toSale` map `forUser` / `forName`;
  - new SPECS `handovers` and `handoverItems` (optional, fetched whole);
  - new SPECS `heldLots`, `heldTickets`, `heldLinks`, `heldListings` and `heldSales` (optional, fetched
    whole, each in its own map like `shared*`).

  The PC never sends the new columns, and `merge-duplicates` keeps them (section 0).
- **`background.js`:** `salesOf` and `buildState` give each sale and listing its `part`
  (`SK.whose.saleParts` / `listingParts`), plus the names needed for the tags.

### 4.4 Extension: popup and on-site UI (no buttons, D2)

- **`ui/components.js`:** `listingTotals` counts the own part only, and listing rows show "for Ana".
- **`popup/popup.js`:** the totals near line 361 and the tag.
- **`content/sites/viagogo.js`:** the listings tiles (near line 665) and the My Sales tiles and rows (near
  line 1628). `groupSales` already handles parts (4.2). Add the tag on each row.

### 4.5 App (`seat-tracker-app`, under its own CLAUDE.md and graphify rules)

- **`src/lib/shapes.js` and `sync.js`:** the new fields, plus SPECS for `handovers`, `handover_items` and
  the `held_*` views. The views go in maps of their own, like `sharedLots` and co. Keep them out of the
  `purchases` prune at `shapes.js` line 311, which drops lots whose account you can't see.
- **`src/lib/lots.js`:** each entry gets `who`, and each lot gets its mark and counts per person.
- **`src/lib/model.js` `buildView`:**
  - give each sale and listing its part, and count only the own part in money, `pipelineOf`,
    `spentBySeller` and `bank.bankedL`;
  - add `forOthers`: A's "Selling for others" rows, through `SK.whose.owedOf`;
  - add `heldForMe`: B's rows, merged into listings, sales and inventory as read-only `heldBy` rows, like
    the partner rows;
  - `bank.deposits[].others`: the other people's part of each deposit;
  - `bank.handedOut` and `bank.received`.
- **`src/lib/actions.js`:**
  - `setWhose({ kind: 'lot' | 'ticket' | 'listing' | 'sale', ids, who })`, for your own rows only;
  - `saveHandover` / `dropHandover`, through the RPCs;
  - team messages through `messageTeam`, with no amounts (D7).
- **`tests/boundary.test.js`:** add `handovers`, `handover_items` and the `held_*` views to `NEVER`
  (functions only). Note in the header that the mark is written in `actions.js` alone.
- **UI:**
  - `ui/WhoseField.svelte` (new): Mine / each teammate / Someone else + a name, with earlier names offered;
  - `PurchaseSheet.svelte`: the lot's mark, plus a mark per ticket in its ticket list;
  - `DealSheet.svelte`: the listing's or sale's mark, only when no lot is behind it;
  - tags in `Inventory.svelte`, `SalesBook.svelte` and `Money.svelte` listing rows;
  - `ui/ForOthersCard.svelte` (new): "Selling for others" and "Others selling for you";
  - `routes/HandoverSheet.svelte` (new, modelled on `DepositSheet.svelte`);
  - `BankBook.svelte`: the "of which … is Ana's" line, Handed over, and Received from teammates;
  - an example in `src/lib/demo.js`.

### 4.6 Docs

- **Extension `README.md`:**
  - a row in "The team" table: the mark is yours, and the one you sell for can read it;
  - how the totals count;
  - where you mark things (the app).
- **`NOTIFICATIONS.md`:** the new team messages (D7).
- **`core/help.js`:** the help text (4.2).
- **App `README.md`:** the same behaviour, and a pointer to this file.

### 4.7 Tests

- **Extension unit:**
  - `tests/whose.test.js` (new): the order in 2.1, a mixed sale, a guessed sale, a listing with no lot,
    outsider names grouped, and owed amounts (final, estimate, fee, too much, still owed);
  - `tests/sales.test.js`: `groupSales` with parts;
  - `tests/stages.test.js`: `to_pass_on`.
- **DB (`tests/db/schema.test.mjs`):**
  - marks accepted, and refused when the person isn't on the team, both fields are set, the ticket is
    shared, or the mark is locked by a handover;
  - the `held_*` views show B exactly B's rows and show teammate C nothing;
  - `banked()` answers B;
  - `save_handover` works for A and for B, and is refused for C or for someone else's items;
  - `drop_handover`.
- **App:**
  - `model.test.js`: A's totals leave B's part out, B's totals count it, an outsider counts in nobody's,
    and the bank lines;
  - `lots.test.js`, `boundary.test.js` and `sync.test.js`.
- **Browser:** `tests/browser/popup.mjs` checks the tag and the totals.

### 4.8 Release

1. Run `supabase/schema.sql` in Supabase.
2. Release the extension. Raise `manifest.json` `version` and `core/config.js` `version`: the next ones
   after whatever is released by then. If 7.15.0 is still unreleased, the two go out together.
3. Require the new version (D13).
4. In the app, run `npm run sync-core`, then the three-way LF hash check (copy, extension file,
   manifest), then `npm test`.
5. Deploy the app.

## 5. Phase 2: Transfer

### 5.1 Database

1. **`transfers`**:
   - `id`;
   - `user_id` (A);
   - `to_user` (B);
   - `purchase_id`, references `purchases` with `on delete cascade`;
   - `ticket_ids text[]` (empty means the whole lot);
   - `qty int`, for a lot with no tickets;
   - `created_at`.

   Read by A or B. Writes only through the functions below.
2. **`offer_transfer`** (A), **`cancel_transfer`** (A) and **`decline_transfer`** (B). Each one checks D4.
3. **`accept_transfer(p_id, p_account, p_new_lot)`** (B, security definer). It checks D4 again, then:
   - **whole lot:**
     - `purchases`: `user_id` becomes B, `account_id` becomes `p_account` (B's own), `request_id` is
       cleared, and the mark is cleared;
     - its tickets: `user_id` becomes B, the marks and `reservation_id` are cleared, and A's ended-listing
       links of them go.
   - **part of a lot:**
     - a new lot `p_new_lot` for B, with the picked tickets (or `qty`), the same price, event, seller and
       day bought, and the matching share of `spent_all`;
     - A's lot shrinks by as much.
   - `check_ticket` passes because ticket and lot change owner in the same statement.
   - It refuses if B already has a ticket with the same serial (`tickets_serial`).
   - It returns the lot's ID.
4. **Storage:**
   - `holds_file(name)`: a ticket of yours points at this file, whatever folder it's in. It backs a new
     rule, `tickets_holder` (read, write, delete), so B can move the PDFs.
   - `file_in_use(names text[])`, for the orphan sweep (5.3).

### 5.2 Extension

- **`bg/remote.js`:** give the `purchases` spec an `idCol` and `keep`, as tickets have. Otherwise A's PC
  keeps a ghost of the moved lot (section 0). Nothing else: transfers are app-only (D2).

### 5.3 App

- **`src/lib/shapes.js`:** the same `idCol` on `purchases`, plus a `transfers` spec.
- **`src/lib/actions.js`:**
  - `offerTransfer`, `cancelTransfer` and `declineTransfer`;
  - `acceptTransfer`: the RPC, then move each PDF into B's folder (download, upload, update `file_path`,
    delete the old one);
  - the orphan sweep asks `file_in_use` before deleting anything.
- **UI:**
  - `routes/TransferSheet.svelte` (new): pick the teammate and the tickets or the count;
  - a Transfer button on `PurchaseSheet.svelte`;
  - an Inbox card for B with Accept (account picker) and Decline;
  - the offer waiting, with Cancel, on A's lot.
- **`tests/boundary.test.js`:** add `transfers` to `NEVER`.

### 5.4 Docs, tests, release

- **Docs:** both READMEs, `NOTIFICATIONS.md` and `core/help.js`.
- **DB tests:**
  - whole lot and part of a lot;
  - refusals: sold, listed, reserved, shared, frozen, serial clash, not B's account, not the offer's
    teammate;
  - cancel and decline;
  - B can reach the PDFs and C can't.
- **App tests:** the split lot's numbers and the orphan sweep keeping moved files.
- **Release:** in the same order as 4.8.

## 6. Risks and things to check while building

- **The same guess on both sides.** For a sale that hasn't said which tickets it took, the PC
  (`core/ticketalerts.js`) and the app (`lib/lots.js`) must pick the same tickets, or the two show
  different splits. Test both on one set of rows. If they differ, move the guess into core.
- **Counting twice.** If B ever also records the same purchase in B's own inventory, B's statistics count it
  twice. Per 1.1 that doesn't happen today. A later warning could match the order reference.
- **Rounding.** Parts of a sale's lek are split with `splitLek`, so A's and B's parts add up to the whole.
- **View cost.** The `held_*` views use `exists` over JSON in `assigned`. That's fine for a small team, but
  check the query plan once on the real data.
- **Old builds** count B's part as A's until updated. That's why D13 requires the new version.
- **Privacy.** B sees A's payout only for B's own items, as shares do. Notifications carry no amounts.
