# Plan: listing score — face-value multipliers, section and event scores, prices for untracked events

Status: **built 2026-12-06 in both repos (docs/plans/listing-score-build.md), not committed; rollout
pending (the list at the end).** Design approved by the owner 2026-12-06. Written 2026-12-06. Every decision marked
"owner" was made by the owner of the product on 2026-12-06; don't reopen them when building. Values
marked "builder's call" were proposed in the conversation or settled while writing; they can move if
the build shows a reason, and the change is reported to the owner.

Touches both repos (extension and app), the shared core (`npm run sync-core`) and `supabase/schema.sql`.

## 1. What the owner asked for, and why

On a viagogo event, the team needs to know at a glance **whether the event is good to list on, and
which sections**, for two decisions (owner):

- **buying** — tickets bought at face value on the ticket site to resell on viagogo;
- **deciding** — whether and where to list tickets already held.

Asked for:

1. When an event's section prices (face values) are known, **every listing shows its multiplier**.
2. From those, a **score per section** and an **overall event score**, 0–100.
3. The score is a **filter**, in the drawer and in the app.
4. The scores show **in the PWA**.
5. When the section prices are not known, a place to **type them**, so the drawer can score the event;
   they can be **saved for the team**: the venue's sectors and the event's prices, so whoever scans the
   event later has them.
6. Events the team scored but does not track appear in **sub-sections of the team's events**, with a
   **stage** that says where the team stands on them; **Under review** is one of them.

### Goals

- A number a person can trust in one glance: x2 net is 80, x3 is 90 (owner).
- The same score in the drawer and the app, from the same code.
- Prices typed once serve the whole team, and every later scan.

### Non-goals

- No buying or listing is done by the score. It informs; people decide.
- No alerts on a score crossing a line (a later step: Features per event).
- No charts of the score over time beyond what each stored scan keeps (section 5.5); the 30-day charts
  from `vg_scan_days` are a separate plan.
- The viagogo cut is not measured from `listings.payout` (a later option, section 11).

### Anti-goals (a failure even if it works)

- A confident score from too little data, or from a face price in the wrong currency.
- "What you paid" mixed into the multiplier (owner: face value only).
- The team's Events list flooded by events nobody cares about any more.

## 2. The owner's answers

| # | Question | Answer (owner) |
|---|---|---|
| 1 | What the multiplier divides by | **Face value.** |
| 2 | Where the multiplier shows | **A column on every listing in the Listings tab.** This reverses the README line "face value never appears in it". The Face value tab stays. |
| 3 | Net price | A listing at **$100** shows in the scan at **about $80**: that gap is the **margin**. Measured from the team's own listings in the scan, shown on screen; **15% default** when the team has none (changeable later). Then **viagogo's cut, 10%**, comes off. What is left is the **sell price**. |
| 4 | The default's meaning | **Like the measured one:** a $100 listing shows as $85, so a scanned price is divided by 0.85. |
| 5 | Score curve | **x1 → 40, x1.5 → 65, x2 → 80, x3 → 90, x4 → 100, above x4 shown "100+".** |
| 6 | Which listings set a section's score | **The cheapest 25% of its tickets**, plus weights for profit and more (the adjustments in 4.4, approved). |
| 7 | Adjustment sizes | **±8 profit, ±8 demand, ±6 competition**, in team settings. |
| 8 | Prices for an untracked event | **Saved for the team**: the venue's sectors and the event's prices. The event becomes a team event, shown apart from the tracked ones. |
| 9 | Where untracked events show | **Sub-sections of the team's events.** Only **Under review** is folded; the others are fully visible. |
| 10 | The stage | A new key, set by itself: **Tracked** when tracked; otherwise **Holding** (bought), **Listed** (listings), **Under review** (neither). Plus **Passed**, set by hand. |

### How it is built (owner, 2026-12-06)

| Choice | Picked | Not picked, and why |
|---|---|---|
| **A. Where the score is worked out** | **A1: shared core**, run by the drawer and the app on demand; every stored scan keeps a snapshot | A2 (extension only, app reads): a price typed in the app would not move the score until the next scan. A3 (SQL): the section matching and margin rebuilt in SQL, twice the code. |
| **B. How the stage is kept** | **B1: worked out** from tracking, lots, tickets and listings; one stored pin for the stage set by hand | B2 (stored, kept by triggers on four tables): one missed trigger puts an event in the wrong sub-section. |
| **C. What an untracked event is** | **C1: a hand-made event** (`ev:…`), made from the viagogo page with `draftFromViagogo`, with its venue, viagogo link and price list | C2 (a new viagogo-only kind of event): a third kind every screen would have to learn. |

C1's side effect, accepted: today's hand-made events are not tracked either, so they move into the stage
sub-sections too.

## 3. How it behaves (for the README and help)

**On a viagogo event page (the drawer).** Once a section has a face value, every listing in it shows
its multiplier: the sell price over the face value (`x2.1`), in the score's color. Each section shows
its score; the top of the Listings tab shows the event's:

```
Score 82 · best E106 91 · N105 88 · S101 84         9 of 12 sections priced
Margin 20% · from 3 team listings · viagogo cut 10%
```

Tapping a score shows how it is made: the multiplier and its base score, then each adjustment.

- **No listings** on the event: **Under review** in place of the score.
- **No face values** for some sections: they show `—` and are left out of the event score; the line says
  how many are priced. **Add prices** opens the prices panel (section 6).
- **Low data**: a section with fewer than 3 listings shows its score marked "low data".

**Filter and sort.** **Score** keeps sections at **Any / 50+ / 80+ / 90+**, in both layouts (By price:
by the listing's own score). **Best score** joins the sort.

**In the app.** The scans list shows each event's score and can be sorted by it; an event's scans
page shows the same line, column, section scores and filter as the drawer; the Event page shows a
score chip linking to them, and the event's stage.

**Events.** Tracked events stay where they are. Below them, **Holding** and **Listed** in their own
sub-sections, open; **Under review** folded, with **Passed** at its end.

## 4. The score (shared core)

A new core file, **`core/score.js`** (`SK.score`), pure, no `chrome.*` and no DOM, synced to the app
with `core/face.js`, which the app does not have yet (section 9).

### 4.1 Sell price

For a scanned listing at price `p` (per ticket, in the scan's currency):

```
listed = p / (1 − margin)        // the price it was listed at
sell   = listed × (1 − cut)      // what the seller gets
```

`cut` = team setting `vgCut`, default **0.10**. Example: `p` 80, margin 0.20 → listed 100 → sell 90.

### 4.2 Margin

Per event and scan kind (`SK.market.kindOf`: signed in or out see different prices):

- **Measured** from scan rows whose listing id is a team listing (`team_prices.listing_id`) on this
  viagogo event: per match `1 − p / listing.price`, both converted to one currency at the day's rate.
  The margin is the **median** of the matches. A match outside **0–50%** is noise and is skipped
  (builder's call).
- **None matched:** the newest measured margin for this event and kind (from the stored scans'
  snapshots, 5.5); else the **default**, team setting `vgMargin`, **0.15**.
- Shown with where it came from: `from 3 team listings`, `from the 4 Dec scan`, or `default`.

Stored scan rows keep every listing's id (`snapshotOf`, `scanToRow`; only the compare code strips
them), so the app can measure the margin from a stored scan the same way, against the team listings it
has synced. The snapshot (5.5) is still saved, for the fallback and for history.

**Whose margin (owner, 2026-12-06):** it may depend on whose listing it is or on who is looking; the
owner expects the difference to be small. So the margin is **not** kept per account: any team listing
seen in the scan counts, and the snapshot fallback is per event and scan kind, whoever scanned.

### 4.3 Multiplier and base score

- A section's face value comes from, in order (owner: face value only; the order is the builder's call,
  as today's `sectionCost` without "what you paid"):
  1. the team's price list (`sector_prices`) of the event linked to this viagogo event;
  2. the ticket site's own price (sector `meta.price`, or the category prices on Posttick);
  3. a face-value code linked on this PC (`SK.face`, the Face value tab).
- Sections are matched to sectors **per source** (builder's call, after review): the price list and the
  site's price through `VG.sectorFor` and the team-shared learned picks (`ev.viagogo.sectors`), as
  `sectionCost` does today, so the drawer and the app agree; a PC-linked face code through
  `SK.face.match` with that PC's picks. The split rule below then applies to face codes only, since
  `VG.sectorFor` returns one sector.
- **Prices learned from a lot are not face values.** Today the app's `afterPurchase`
  (`src/lib/actions.js`) writes a lot's purchase price into `sector_prices` when the sector has no
  price, which is always the case on a hand-made event. New column `sector_prices.source`
  (`'typed'` | `'learned'`, default `'typed'`): `afterPurchase` writes `'learned'`, the score skips
  learned rows, and the Price list shows them as "you paid", as now. Existing rows: the migration marks
  as `'learned'` those whose amount and currency equal a purchase on that event and sector (the
  migration runs as the database owner, past the owner-only rule); the rest stay `'typed'`
  (builder's call, after review).
- **A section split over several face prices** (`210` → `210 LEFT K`, `210 RIGHT P`) uses the **dearest**
  of them, so its multiplier is the lowest it could be (builder's call: careful when buying).
- Face value and sell price in one currency at the day's rate (`SK.face.convert`). No rate: the section
  shows "no rate" and has no score.
- **Listing multiplier** = `sell / face`.
- **Section multiplier** = the sell price at the **25th percentile of its tickets** (each ticket
  counted, not each listing) over the face value. One ticket: that ticket.
- **Base score**, linear between the points: x0 → 0, x1 → 40, x1.5 → 65, x2 → 80, x3 → 90, x4 → 100;
  above x4, 100 and shown **"100+"**.

### 4.4 Adjustments

Each nudges the base score; the sum is clamped to 0–100 (a "100+" stays "100+" unless an adjustment
pulls it below 100). Caps are team settings: `vgAdjProfit` 8, `vgAdjDemand` 8, `vgAdjCompetition` 6
(owner). The points inside each are the builder's starting values, in code:

| Adjustment | Measured as | Points (linear between) |
|---|---|---|
| **Profit** | sell − face per ticket at the 25th percentile, in $ | ≤ $0 → −cap · $25 → 0 · ≥ $100 → +cap |
| **Demand** | sell-through over the last 7 days: tickets sold ÷ (sold + listed now) in the section. Sold = estimated sales from the stored scans' deltas (`scanSummary`: gone + fewer). The last 7 days are always full scans (the roll-up starts after 168 h), so daily records are not read. Last sales are **not added** (they are already in the deltas); they are used **only when there are under 2 stored scans** (builder's call, after review) | 0% → −cap · 10% → 0 · ≥ 30% → +cap. **Under 2 days of stored scans and no last sales: 0** (unknown is not bad) |
| **Competition** | half from tickets listed in the section, half from the price war: (median − 25th percentile) ÷ median | tickets ≤ 10 → +cap/2 · 40 → 0 · ≥ 100 → −cap/2; war ≤ 10% → +cap/2 · 20% → 0 · ≥ 30% → −cap/2 |

**Low data:** fewer than 3 listings in a section: the score stands, marked "low data".

**A listing's own score** (the column's color, and the Score filter in By price): the curve on the
listing's own multiplier, plus its section's demand and competition adjustments, plus the profit
adjustment worked out from that listing's own profit (builder's call, after review).

### 4.5 Event score

- The **average of the priced sections' scores, weighted by tickets listed** (builder's call).
- **Best sections:** the 3 highest, ties by more tickets.
- **Under review**: the event has no listings. **No score**: no section has a face value.
- `priced` / `of`: sections with a face value, of all sections with listings.

### 4.6 Shape

```
SK.score.event(scan, ctx) -> {
  score, plus,                 // 0–100; plus: true for "100+"
  best: [k], priced, of, state: 'scored' | 'review' | 'unpriced',
  margin: { pct, from: 'measured' | 'snapshot' | 'default', n, at },
  sections: { [k]: { score, plus, lowData, mult, face, faceCur, p25, base, adj: { profit, demand, competition } } },
  listings: { [rowId or index]: { mult, score } }
}
ctx = { faces, rates, teamListings, history, settings, kind }
```

Exact names are the builder's; tests in `tests/score.test.js` cover every point of 4.1–4.5.

## 5. The drawer (`content/sites/viagogo-event.js`, `content/drawer.css`)

### 5.1 Listings tab

- A **multiplier column** on every listing, both layouts, colored like the score. A split section shows
  the listing's lowest multiplier (dearest face).
- Section rows show the **section score** (and "low data").
- The **score line** and **margin line** (section 3) at the top of the tab.
- **Score** filter chips and **Best score** sort, remembered like the other drawer filters.

### 5.2 Face value tab

Unchanged, except it reuses `SK.score` for its below/above-face counts where the numbers mean the same
thing (builder's call; if they differ, the tab keeps its own).

### 5.3 Scores update

When a scan lands, a price is saved, a face code is linked, a section is matched by hand or the team
settings change.

### 5.4 Settings

Team settings (`team_settings.data`, editable where team settings are edited today): `vgMargin` 0.15,
`vgCut` 0.10, `vgAdjProfit` 8, `vgAdjDemand` 8, `vgAdjCompetition` 6.

### 5.5 Stored scans keep a snapshot

`scanSummary` gains `score`: the event's score, state, priced/of, margin (pct, from, n) and per section
`score`, `mult`, `face`, `faceCur`. Worked out with the prices known when the scan is stored. It does
not take part in `worthSaving` (a score change alone does not make a scan worth saving).

## 6. Prices for sections with none

A **prices panel**, opened by **Add prices** in the score line, or from the "No price" group of By price
(which today exists on tracked events only).

- One row per viagogo section with listings and no face value, in the event's order; a price box each.
- **Paste a list**: `A 30, B 45, VIP 120` fills the boxes (section names matched as in 4.3).
- Currency picker, default the linked event's `face_currency`, else the venue country's currency
  (builder's call), else EUR.
- **Use here**: prices kept on this PC for this viagogo event only, like face links
  (`chrome.storage.local`), and used in the score at once. Kept until the event is over.
- **Save for team**:
  0. **Which event (builder's call, after review).** "No team event" means no event that **links** this
     viagogo event. When the drawer only guesses one (`trackedEvent()`: from your listing, or
     `VG.pickEvent`), it asks first, with the existing pairing question (viagogo links, phase 2):
     **Yes, it's <event>** links it and saves the prices there; **No, a new event** goes to step 1.
     Prices never go onto a guessed event without that answer.
  1. **No team event for this viagogo event:** make the hand-made event from the page
     (`draftFromViagogo`, as **+ New event from viagogo** does today), asking only what it cannot find
     out (the venue, when it is not known). Its stage starts as Under review.
  2. **Venue sectors:** sections not on the venue's list (`venues.sections`) are added to it, code and
     name as viagogo writes them.
  3. **Prices** go to `sector_prices` for the event's sectors, as **Set price** does today.
  4. "Use here" prices for this event are dropped once saved.
- On a tracked event, Save for team writes `sector_prices` only (as today).

## 7. The stage (B1)

Worked out, never stored, from facts the app and the drawer already load (`core/events.js`, a new
`stageOf(ev, facts)`):

| Stage | When | Order |
|---|---|---|
| **Tracked** | the event has a ticket site | first |
| **Listed** | not tracked; the team has a viagogo listing on it that is not gone or sold out (`team_prices`, which the team already sees) | 2 |
| **Holding** | not tracked; **you** have lots, purchases or tickets on it | 3 |
| **Under review** | none of the above | 4 |
| **Passed** | set by hand | — |

"Listed" goes before "Holding" because listing tickets means holding them.

**Holding is private (owner, 2026-12-06).** Lots, purchases and tickets stay readable only by their
owner; no new database function. So Holding is each person's own: an event you bought on is Holding to
you and Under review (or Listed) to the rest of the team. StubHub listings are not in `team_prices`,
so they make an event Listed only for their owner (through their own listings).

**Passed**, set by hand, on the Event page in the app and in the drawer's score line, **for the whole
team**. Stored like a ticket's pinned status: new columns `events.stage_pin text` (null or
`'passed'`) and `events.pinned_over text`. Because Holding differs per person, the pin is compared only
with what the whole team sees (builder's call, after the owner's answer): `pinned_over` is
`'listed'` or `'review'`, and the pin is dropped when that changes, i.e. the event gets tracked or a
team listing appears or goes. **Your own Holding shows over a Passed pin, for you** (your tickets are a
fact the pin can't hide). **Not on tracked events** (builder's call: a tracked event is never
"passed").

The word **"Stage" is shown to people**; in code, name it so it cannot be mixed up with
`core/stages.js` (ticket statuses), e.g. `pipeline` (builder's call).

## 8. The app

- **Events** (`src/routes/Events.svelte`): today it groups events into Coming up, Past and No date,
  with a per-person Archived fold. Builder's call, after review: **Coming up** and **No date** each
  split by stage: tracked events first as today, then **Listed** and **Holding** (open), then
  **Under review** (folded, with **Passed** at its end). **Past** and **Archived** stay as they are,
  whatever the stage, so old untracked events leave the review list once they are over. Search finds
  events in every group.
- **Event** (`src/routes/Event.svelte`): the stage, **Passed / Undo passed**, a score chip from the
  newest stored scan, linking to its scans page.
- **Scans list** (`src/routes/VgScans.svelte`, no id): the score per event from the newest stored scan,
  re-worked with today's prices (A1); **sort by score**.
- **An event's scans page** (`VgScans.svelte` with id, `src/lib/vgview.js`): score line, margin line
  (from the scan's snapshot), multiplier column, section scores, Score filter and Best score sort, the
  same as the drawer. Prices come from the team's price list; face codes linked on a PC are not seen
  by the app (stored nowhere shared), so a section priced only that way shows the snapshot's figures.
- **Price list** (`PricesSheet.svelte`): unchanged; it already works on hand-made events.
- **Settings**: the five team settings of 5.4.
- **Demo data** (`src/lib/demo.js`): scans with face prices, one event per stage.

## 9. Shared core and database

- `core/score.js` (new) and `core/face.js` are added to what `npm run sync-core` copies to the app.
- `core/market.js` `scanSummary`: the `score` snapshot (5.5).
- `core/events.js`: `stageOf`, the stage in `searchText`.
- `core/config.js` (or wherever team defaults live): the five defaults.
- `supabase/schema.sql`: `events.stage_pin`, `events.pinned_over`, `sector_prices.source` (with the
  migration of 4.3), added at the end of their tables, as new columns always are; `vg_scans.summary`
  already exists (jsonb), no change. Run in Supabase **before**
  any PC or the app updates.

## 10. Tests

- `tests/score.test.js`: the sell price; the margin (measured median, the 0–50% skip, snapshot,
  default, the scan kinds); every curve point and between them; "100+"; each adjustment at its points
  and its caps; demand unknown under 2 days; low data; split sections on the dearest; no rate; event
  score weighting, best 3, Under review, unpriced.
- `tests/face.test.js`: unchanged, and run in the app after the sync.
- Stage: each stage from its facts, the order, Passed holding and dropping, never on tracked events.
- The paste parser of the prices panel.
- The app's `vgview.test.js`: filter and sort by score.
- Browser test (`tests/browser/viagogo-event.mjs`): the column, the lines, the filter, the panel.

## 11. Later

- Measure the viagogo cut from `listings.payout ÷ listings.price` in place of the fixed 10%.
- Push alerts when an event's score crosses a line (Features per event).
- The score over the last 30 days from the daily records.

## 12. Answered after the review (owner, 2026-12-06)

1. **Whose stage:** private. Holding is each person's own (section 7).
2. **Whose margin:** unknown whether it follows the listing or the viewer, expected small; one margin
   per event and scan kind (section 4.2). If it proves large, keying it by account is a later change.

## 13. Left to the builder

The file and function names; the exact colors (score bands in the existing red / amber / green,
plus the face tiers' palette where it already shows); the layout of the panel and the lines on small
screens; where team settings are edited in the extension; README, help and SHORTCUTS updates; the
version numbers.

## 14. Rollout (owner)

Built in both working trees on 2026-12-06 and not committed. In this order:

1. **Database first.** Supabase → SQL editor → run `supabase/schema.sql`. It adds `sector_prices.source`
   (old prices equal to a purchase on that event and sector become `learned`, the rest stay `typed`),
   `events.stage_pin` and `events.pinned_over`, and the `listings_drop_pin` trigger (Passed drops when a
   team viagogo listing on the event appears or goes). Running it twice is harmless: prices are marked
   learned only in the run that adds the column. Nothing else may update
   before it: a PC or the app on the new version would write columns that are not there yet.
2. **Commit both repos** (extension: `core/score.js` and `tests/score.test.js` are new files; app:
   `src/shared/sk/core-score.js`). The app publishes itself on a push to `main`, so its commit comes
   before step 4.
3. **Every PC**: release extension 7.16.0 (`./release.sh`, Store upload, as in the README's Releasing
   a new version), then **Update now** on each PC; **Require** it once yours runs well. A PC still on
   7.15.0 keeps working but shows no scores and cannot set Passed.
4. **Deploy the app**: push `seat-tracker-app` to `main` (GitHub Actions tests, builds, publishes).
   The foot of its Settings should read "shared code from extension 3.8.0".
5. **Check one real tracked event** with face values (an eBileta or Posttick event linked to its
   viagogo event): open its viagogo page, scan; multipliers, section scores, the score and margin
   lines; then the app's scans list and the event's scans page show the same score.
6. **Check one untracked event**: a viagogo event no event links. **Add prices**, paste a few,
   **Use here** (scores at once), then **Save for team**: the new hand-made event appears in the app
   under Events → Under review with its venue sections and prices; **Passed** on its page folds it
   to the end of Under review.
7. Settings → viagogo score (popup or app): the defaults read 15 / 10 / 8 / 8 / 6.

## 15. Changes after first use (owner, 2026-12-12), branch `ergi`

What the owner saw: VIP A scored 22 (x0.46 against $165, "the dearest of the section's prices") while
his own tickets there make x2.0; and the margin read 13.75%, the median of his listing ($90 shown as
$72, 20%) and a teammate's ($80 shown as $74, 7.5%). His own measure is most of the time 20%.

1. **Margin from your own listings (owner).** viagogo's display price is relative to the viewer, so
   the margin is measured only on the scanner's own listings in the scan (rows viagogo marks "Your
   listing", matched to their real price). None in the scan: the last margin measured on this event
   (same kind of scan); else the default, now **20%** (owner). Teammates' listings no longer count.
   This replaces 4.2's "any team listing seen in the scan counts".
2. **Several prices for one section (owner).** Every price a section is known to have (the price
   list, the ticket site's price or range, a face code's entries) shows as a label. Listings and the
   section show their multiplier as a **range** against the cheapest and the dearest
   (`x0.46–x1.9`). The **score uses the price you put in**: a label picked or a price typed (the middle
   of three, say); until then, the dearest, as before.
3. **Prices editable on every event (owner).** The prices panel lists every section with listings,
   each with the price in use filled in and its known prices as labels; any can be changed. **Use
   here** keeps a change on this PC; **Save for team** keeps it **for the whole team, per viagogo
   section**, with the event (`events.extra.viagogo.faces`), and the drawer and the app score with
   it. The ticket site's prices and the event's price list stay as they are (owner). A box put back
   to the automatic price drops the change. Order for the score: Use here, then the team's, then the
   automatic price.
4. **Builder's calls.** A hand-made event keeps 6's Save for team (its price list is its face values:
   venue sections and prices); the team's per-section prices are for events with a ticket site. The
   range is shown whenever a section has several prices, picked or not; the colour and the score
   follow the price in use. A label in another currency than the panel's fills its box converted at
   the day's rate.
   - Save for team sends only the boxes you typed in or clicked a label for, and the prices kept on
     this PC; a box left at its automatic price sends nothing (a face code's price is this PC's own
     until you pick or type it). "Back to automatic" for the team means the event's own price (price
     list, else the site's), never a face code's.
   - Use here keeps only the boxes that differ from the team's price, else the automatic one.
   - The margin line reads `from 3 of your listings`.
   - The app has no price editor: it scores with the team's per-section prices and shows them (the
     price in use, why, the known prices as labels, the range). Editing stays in the drawer, where the
     scan is.
   - The app read the remembered viagogo sections from a field app events never had (`ev.viagogo`);
     it now reads `extra.viagogo` for both the sections and the team's prices.

## 16. The listed price, the margin box, the buy link (owner, 2026-12-13), branch `ergi`

1. **One formula: shown × (1 + margin) (owner).** A listing shown at `p` is listed at
   `p × (1 + margin)`, and the seller gets that less viagogo's cut. This replaces `p ÷ (1 − margin)`
   in 4.1 and 4.2 everywhere (score, measured margin, app). A margin is measured as
   `listed ÷ shown − 1` (your $90 shown at $72 is 25%), kept when 0–100%. The default is **25%**,
   which gives the same results as the old 20%.
   - Builder's call: margins stored before the change are read as the same margin under the new
     formula, `m ÷ (1 − m)`. That covers a scan's stored margin (`summary.score.v` below 2) and team
     settings saved without `vgScore.f: 2`. Both savers (the worker and the app) bring the stored
     settings over before merging a field, and mark it `f: 2`.
2. **The listed price after every multiplier (owner).** Every listing, yours and other sellers', in
   both layouts and on the app's scans page: `$80 x1.8 ($100)`. The tooltip gives the breakdown:
   `$80 shown + 25% margin = $100 listed`, `less viagogo's 10% cut = $90 to the seller`,
   `÷ face $50 = x1.8`, then the range when there is one, the listing's score, and the margin line.
   (`SK.score.listedPrice`, `SK.score.multWhy`.)
3. **The margin box (owner).** The drawer's margin line holds the margin in a box. A margin typed
   there is kept on this PC for every event (`ui.vgMargin`). It beats the measured one, which the
   line still shows ("set on this PC · your 2 listings measure 24%"). **Auto**, an empty box, or the
   margin it would be anyway lets it go. Teammates and the app are unaffected; a scan stored with it
   keeps it as `from: 'set'`.
4. **The buy link (owner: "if event is known").** On the stage line of the event this viagogo page is
   linked to: **Buy on eBileta ↗** (the ticket site's event page), or **Buy tickets ↗** (a hand-made
   event's ticket link), in a new tab. There is no link for a guessed event or one with no address.
