# Listing score Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Face-value multipliers on every viagogo listing, 0–100 section and event scores with a filter, a
prices panel that saves venue sectors and event prices for the team, and an event "Stage", in the
extension's drawer and in the app.

**Architecture:** One new pure core module, `core/score.js` (`SK.score`), does all the arithmetic and is
copied to the app with `core/face.js` by `npm run sync-core`. The drawer and the app give it the face
values they know and draw the result; each stored scan keeps a small snapshot in `summary.score`. The
stage is worked out in `core/events.js` (`SK.events.laneOf`) from facts both sides already load, plus a
team-wide "Passed" pin stored on `events`.

**Tech Stack:** Chrome MV3 extension (plain JS, UMD core modules on `globalThis.SK`), Svelte 5 + Vite PWA,
Supabase (Postgres, `supabase/schema.sql`), `node --test`.

**Spec:** `seat-tracker-extension/docs/plans/listing-score.md` (approved 2026-12-06). Read it first;
section numbers below (§4.2 …) are the spec's.

Paths: `EXT` = `/Users/apple/APPS/seat-tracker/seat-tracker-extension`,
`APP` = `/Users/apple/APPS/seat-tracker/seat-tracker-app`.

## Global Constraints

- **Permission.** Both repos' `CLAUDE.md`: no change in either repo without the owner's permission.
  Execution starts only after the owner has allowed this plan for both repos; anything outside the plan
  needs a new ask.
- **Graph first.** Both repos' `CLAUDE.md`: before Grep/Read, consult `graphify-out/GRAPH_REPORT.md`
  (the `graphify` CLI is not installed).
- **Commits.** Both repos hold the uncommitted team-scans work. A commit step runs **only if the owner
  said to commit**, and stages **only the files named in its task** (never `git add -A`).
- **Core modules are pure**: no `chrome.*`, no DOM, the `(function (root) { … })(globalThis)` pattern
  with `if (typeof module === 'object' && module.exports) module.exports = SK;` at the end.
- **After any change under `EXT/core/`**: run `npm run sync-core` in `APP`; `npm test` in `APP` fails on
  a stale copy (`--check`).
- **Database**: new columns go at the end of their table with `add column if not exists`;
  `schema.sql` must be run in Supabase before any PC or the app updates.
- **Values (owner, verbatim from the spec):** margin default **0.15** (a $100 listing shows as $85:
  scanned ÷ 0.85); viagogo cut **0.10**; curve **x0 → 0, x1 → 40, x1.5 → 65, x2 → 80, x3 → 90,
  x4 → 100, above x4 "100+"**; section price at the **25th percentile of tickets**; adjustment caps
  **profit ±8, demand ±8, competition ±6**; low data **under 3 listings**; margin matches outside
  **0–50%** skipped; demand window **7 days**.
- **Copy:** stage labels exactly `Tracked`, `Listed`, `Holding`, `Under review`, `Passed`; the score
  shows as an integer, or `100+`; margin line `Margin 20% · from 3 team listings · viagogo cut 10%`,
  `Margin 18% · from the 4 Dec scan · viagogo cut 10%`, `Margin 15% (default) · viagogo cut 10%`.
- **Score colors:** `< 40` red (`bad`), `40–79` amber (`ok`), `≥ 80` green (`good`), using the
  drawer's and app's existing red/amber/green.
- **Face value only** in the multiplier: never `source: 'paid'` or `'learned'` prices.
- **Holding is private**: no new database function or view exposing lots, purchases or tickets.

## Review Focus

1. **A face price in another currency with no rate that day** → that section shows "no rate", is left
   out of the event score, and nothing throws. *(Task 2 test `no rate: section unscored, event still scores`.)*
2. **Sold or zero-price rows** (`forSale` false) → never counted; an event whose rows are all sold is
   Under review. *(Task 2 test `sold rows never count; all sold is review`.)*
3. **A team listing in another currency than the scan** → converted at the day's rate; with no rate the
   match is skipped, not counted as 0%. *(Task 1 test `margin: other currency converted, no rate skipped`.)*
4. **A pasted price list with unknown names, `1.500,50`-style numbers and duplicates** → unknown names
   come back in `unknown`, the number parses, the last duplicate wins. *(Task 2 test `parsePriceList`.)*
5. **The app's scans page for a viagogo event no team event links** → scores from the stored snapshot,
   no crash, no "Add prices". *(Task 10 test `scans page: no linked event uses the snapshot`.)*

---

### Task 1: Core — sell price, curve, margin, team settings

**Files:**
- Create: `EXT/core/score.js`
- Modify: `EXT/core/settings.js` (`DEFAULTS` ~l.37, `normalize` ~l.151, `TEAM_KEYS` l.265)
- Test: `EXT/tests/score.test.js` (new)

**Interfaces:**
- Consumes: `SK.profit.rateOf(rates, cur)` (lek per unit, `ALL` = 1), `SK.market.kindOf(scan)`.
- Produces:
  - `SK.score.CURVE = [[0,0],[1,40],[1.5,65],[2,80],[3,90],[4,100]]`
  - `SK.score.sellPrice(p: number, margin: number, cut: number) -> number` = `p / (1 − margin) × (1 − cut)`
  - `SK.score.baseScore(mult: number) -> { score: number, plus: boolean } | null` (unrounded, linear; `> 4` → `{100, true}`; non-finite → `null`)
  - `SK.score.band(score: number) -> 'bad' | 'ok' | 'good'`
  - `SK.score.convert(n, from, to, rates) -> number | null` (same rule as `SK.face.convert`; `score.js` must not depend on `face.js` being loaded)
  - `SK.score.marginOf({ rows, teamListings, rates, kind, snapshots, settings }) -> { pct, from: 'measured'|'snapshot'|'default', n, at }`
    - `rows`: scan rows `{ id, price, currency }`; `teamListings`: `[{ listingId, price, currency }]` already filtered to this viagogo event; `snapshots`: `[{ at, kind, margin }]` from stored scans' `summary.score`, any order.
  - `SK.settings.normalize(x).vgScore -> { margin, cut, adjProfit, adjDemand, adjCompetition }`; `'vgScore'` in `TEAM_KEYS`.

- [ ] **Step 1: Write the failing tests** in `tests/score.test.js` (load `core/util.js`, `core/settings.js`, `core/profit.js`, `core/market.js`, `core/score.js` as `tests/face.test.js` does):

```js
const r2 = n => Math.round(n * 100) / 100;
test('sell price: listed back from the margin, then the cut', () => {
  assert.equal(S.sellPrice(80, 0.20, 0.10), 90);
  assert.equal(r2(S.sellPrice(85, 0.15, 0.10)), 90);
});
test('curve: every point, between them, 100+', () => {
  for (const [m, s] of S.CURVE) assert.equal(S.baseScore(m).score, s);
  assert.equal(S.baseScore(1.25).score, 52.5);
  assert.equal(S.baseScore(2.5).score, 85);
  assert.deepEqual(S.baseScore(4), { score: 100, plus: false });
  assert.deepEqual(S.baseScore(5.2), { score: 100, plus: true });
  assert.equal(S.baseScore(NaN), null);
});
test('bands', () => {
  assert.equal(S.band(39.9), 'bad'); assert.equal(S.band(40), 'ok'); assert.equal(S.band(80), 'good');
});
test('margin: median of team listings found in the scan', () => {
  const rows = [{ id: 'a', price: 80, currency: 'USD' }, { id: 'b', price: 74, currency: 'USD' }, { id: 'c', price: 90, currency: 'USD' }, { id: 'x', price: 50, currency: 'USD' }];
  const teamListings = ['a', 'b', 'c'].map(listingId => ({ listingId, price: 100, currency: 'USD' }));
  assert.deepEqual(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF }), { pct: 0.2, from: 'measured', n: 3, at: null });
});
test('margin: a match outside 0–50% is skipped', () => {
  const m = S.marginOf({ rows: [{ id: 'a', price: 40, currency: 'USD' }, { id: 'b', price: 120, currency: 'USD' }], teamListings: [{ listingId: 'a', price: 100, currency: 'USD' }, { listingId: 'b', price: 100, currency: 'USD' }], rates: {}, kind: 'in|USD', snapshots: [], settings: DEF });
  assert.equal(m.from, 'default');
});
test('margin: other currency converted, no rate skipped', () => {
  const rows = [{ id: 'a', price: 80, currency: 'USD' }];
  const teamListings = [{ listingId: 'a', price: 10000, currency: 'ALL' }];
  assert.equal(S.marginOf({ rows, teamListings, rates: { USD: 100 }, kind: 'in|USD', snapshots: [], settings: DEF }).pct, 0.2);
  assert.equal(S.marginOf({ rows, teamListings, rates: {}, kind: 'in|USD', snapshots: [], settings: DEF }).from, 'default');
});
test('margin: newest snapshot of the same kind, else the default', () => {
  const snapshots = [{ at: 1, kind: 'in|USD', margin: { pct: 0.22, from: 'measured' } }, { at: 2, kind: 'in|USD', margin: { pct: 0.18, from: 'measured' } }, { at: 3, kind: 'out|USD', margin: { pct: 0.3, from: 'measured' } }];
  assert.deepEqual(S.marginOf({ rows: [], teamListings: [], rates: {}, kind: 'in|USD', snapshots, settings: DEF }), { pct: 0.18, from: 'snapshot', n: 0, at: 2 });
  assert.deepEqual(S.marginOf({ rows: [], teamListings: [], rates: {}, kind: 'in|EUR', snapshots, settings: DEF }), { pct: 0.15, from: 'default', n: 0, at: null });
});
test('team settings: vgScore defaults, clamps, a team key', () => {
  assert.deepEqual(SK.settings.normalize({}).vgScore, { margin: 0.15, cut: 0.10, adjProfit: 8, adjDemand: 8, adjCompetition: 6 });
  assert.equal(SK.settings.normalize({ vgScore: { margin: 0.9 } }).vgScore.margin, 0.5);
  assert.ok(SK.settings.TEAM_KEYS.includes('vgScore'));
});
```
(`DEF` = `SK.settings.normalize({}).vgScore`. Only snapshots whose `margin.from` is `'measured'` count as fallbacks. Clamps: margin and cut 0–0.5, each cap 0–20.)

- [ ] **Step 2: Run** `cd EXT && node --test tests/score.test.js` — expected: FAIL (`Cannot find module …/core/score.js`).
- [ ] **Step 3: Implement** `core/score.js` with the functions above, and `vgScore` in `core/settings.js` (`DEFAULTS.vgScore`, clamped in `normalize`, added to `TEAM_KEYS`). Load `core/score.js` in the `https://www.viagogo.com/*` content script list in `EXT/manifest.json`, after `core/face.js`.
- [ ] **Step 4: Run** `cd EXT && node --test tests/` — expected: all pass.
- [ ] **Step 5: Commit** (if allowed): `git add core/score.js core/settings.js manifest.json tests/score.test.js && git commit -m "feat(score): sell price, curve, margin, vgScore settings"`

---

### Task 2: Core — sections, listings, event score, snapshot, price-list paste

**Files:**
- Modify: `EXT/core/score.js`
- Test: `EXT/tests/score.test.js`

**Interfaces:**
- Consumes: Task 1; `SK.market.storeOf`, `SK.market.sectionsView`, `forSale` rule (a row counts when `!r.sold && r.price > 0`, as `scanSummary`), `qtyMax` as a row's tickets.
- Produces:
  - `SK.score.event(store, ctx) -> EventScore` (spec §4.6 shape). `ctx = { faceOf(section) -> { amount, currency, split: boolean } | null, rates, margin: {pct,…}, settings, demand: { [k]: { sold, days } }, scanCurrency }`. `faceOf` already returns the **dearest** price for a split section.
  - `EventScore.sections[k] = { score, plus, lowData, mult, face, faceCur, p25, base, adj: { profit, demand, competition }, noRate }`; `EventScore.listings[rowId] = { mult, score, plus }`; `state: 'scored' | 'review' | 'unpriced'`; `best: [k]` (top 3, ties by more tickets).
  - `SK.score.demandOf(summaries, k, now) -> { sold, days }` from stored scans' summaries in the last 7 days (`delta.sections[k].gone[1] + less[1]`), `days` = whole days between the oldest and newest counted scan.
  - `SK.score.demandFromLastSales(sales, label, now) -> { sold, days }` (used by callers only when fewer than 2 stored scans).
  - `SK.score.snapshotOf(eventScore) -> { v: 1, score, plus, state, priced, of, margin, sections: { [k]: { score, mult, face, faceCur } } }`
  - `SK.score.parsePriceList(text: string, labels: string[]) -> { prices: [{ label, amount }], unknown: string[] }`

Adjustment points, linear between, each × its cap from `settings` (spec §4.4):
- profit (sell − face at p25, in USD): `≤ 0 → −1`, `25 → 0`, `≥ 100 → +1`
- demand (sell-through = sold ÷ (sold + listed tickets)): `0 → −1`, `0.10 → 0`, `≥ 0.30 → +1`; `days < 2 && sold === 0` → 0
- competition: half from tickets (`≤ 10 → +0.5`, `40 → 0`, `≥ 100 → −0.5`), half from war = (median − p25) ÷ median (`≤ 0.10 → +0.5`, `0.20 → 0`, `≥ 0.30 → −0.5`)

A listing's score = `baseScore(its own mult)` + its own profit adj + its section's demand and competition adj (spec §4.4). Final scores clamp to 0–100; `plus` survives only while the clamped score is 100.

- [ ] **Step 1: Write the failing tests** (build a store with `SK.market.storeOf({ eventId: '1', at: NOW, complete: true, rows })`; `faceOf` from a map by label):

```js
test('section: 25th percentile of tickets, x2 net is 80 before adjustments', () => {
  // E106: tickets at 60, 80 (×3), 100 USD -> p25 by ticket = 80; margin 0.2, cut 0.1 -> sell 90; face 45 USD -> x2
  const e = S.event(store, ctx({ E106: { amount: 45, currency: 'USD' } }));
  const s = e.sections[k('E106')];
  assert.equal(s.p25, 80); assert.equal(s.mult, 2); assert.equal(s.base, 80);
});
test('adjustments: each at its points and caps', () => { /* profit $0 → −8, $100 → +8; demand 0% with 3 days → −8, unknown → 0; 150 tickets & 35% war → −6 */ });
test('low data under 3 listings: score stands, marked', () => { assert.equal(two.sections[k('N105')].lowData, true); });
test('split section scored on the price faceOf gives (the dearest)', () => { /* faceOf returns split:true, amount 60 → mult from 60 */ });
test('no rate: section unscored, event still scores', () => {
  // face in RSD with rates {} → sections[k].noRate true, score null; another USD section still gives event score
});
test('sold rows never count; all sold is review', () => { assert.equal(S.event(allSold, c).state, 'review'); });
test('event: ticket-weighted average, best 3, priced of', () => {
  // A: score 90, 10 tickets; B: 60, 30 tickets; C unpriced → score 67.5, best [A,B], priced 2, of 3
});
test('unpriced when no section has a face value', () => { assert.equal(S.event(store, ctx({})).state, 'unpriced'); });
test('a listing: own multiplier and profit, section demand and competition', () => {});
test('demand from stored summaries: 7 days only, gone + fewer', () => {});
test('snapshot keeps only what the app needs', () => { assert.deepEqual(Object.keys(S.snapshotOf(e)).sort(), ['margin','of','plus','priced','score','sections','state','v']); });
test('parsePriceList', () => {
  const r = S.parsePriceList('A 30, b 45\nVIP: 1.500,50; ZZZ 9, A 35', ['A', 'B', 'VIP']);
  assert.deepEqual(r.prices, [{ label: 'A', amount: 35 }, { label: 'B', amount: 45 }, { label: 'VIP', amount: 1500.5 }]);
  assert.deepEqual(r.unknown, ['ZZZ']);
});
```
Fill each stubbed test with concrete rows and the exact expected numbers worked from the points above.

- [ ] **Step 2: Run** `cd EXT && node --test tests/score.test.js` — expected: the new tests FAIL.
- [ ] **Step 3: Implement** the Produces list in `core/score.js`. Section names in `parsePriceList` match by `SK.util.normKey`; numbers accept `1,500.50`, `1.500,50`, `1500`.
- [ ] **Step 4: Run** `cd EXT && node --test tests/` — expected: all pass.
- [ ] **Step 5: Commit** (if allowed): `git add core/score.js tests/score.test.js && git commit -m "feat(score): section, listing and event scores, snapshot, price paste"`

---

### Task 3: Core + database — the Stage and the Passed pin

**Files:**
- Modify: `EXT/core/events.js` (`eventFromRow` ~l.498, `eventRow` ~l.509, `searchText` ~l.774, exports ~l.779)
- Modify: `EXT/supabase/schema.sql` (after the `events` table and its later `alter`s; and `check_event` if it lists writable columns)
- Test: `EXT/tests/events.test.js`

**Interfaces:**
- Produces:
  - `SK.events.LANES = [{ key: 'tracked', label: 'Tracked' }, { key: 'listed', label: 'Listed' }, { key: 'holding', label: 'Holding' }, { key: 'review', label: 'Under review' }, { key: 'passed', label: 'Passed' }]`
  - `SK.events.teamLaneOf(ev, { listed }) -> 'tracked' | 'listed' | 'review'` (what every team member sees)
  - `SK.events.laneOf(ev, { listed, holding }) -> lane key`: `tracked` if `ev.site`; else `listed`; else `holding`; else (`stagePin === 'passed'` and `pinnedOver === teamLaneOf(…)`) `passed`; else `review`. Own Holding beats a pin (spec §7).
  - `SK.events.pinFor(ev, { listed }) -> { stage_pin: 'passed', pinned_over } | null` (null on a tracked event)
  - `eventFromRow` gives `stagePin`, `pinnedOver`; `eventRow` writes `stage_pin`, `pinned_over` when present.
  - DB: `alter table public.events add column if not exists stage_pin text;` `… pinned_over text;` with `check (stage_pin is null or stage_pin = 'passed')`.

- [ ] **Step 1: Write the failing tests** in `tests/events.test.js`:

```js
test('stage: tracked, listed, holding, review, in that order', () => {
  const E = SK.events, hand = { key: 'ev:1', site: null };
  assert.equal(E.laneOf({ key: 'ebileta:1', site: 'ebileta' }, { listed: true, holding: true }), 'tracked');
  assert.equal(E.laneOf(hand, { listed: true, holding: true }), 'listed');
  assert.equal(E.laneOf(hand, { listed: false, holding: true }), 'holding');
  assert.equal(E.laneOf(hand, { listed: false, holding: false }), 'review');
});
test('passed holds while the team stage stays, drops when it moves, never hides your holding', () => {
  const ev = { key: 'ev:1', site: null, stagePin: 'passed', pinnedOver: 'review' };
  assert.equal(SK.events.laneOf(ev, { listed: false, holding: false }), 'passed');
  assert.equal(SK.events.laneOf(ev, { listed: true, holding: false }), 'listed');
  assert.equal(SK.events.laneOf(ev, { listed: false, holding: true }), 'holding');
});
test('no pin on a tracked event', () => { assert.equal(SK.events.pinFor({ key: 'ebileta:1', site: 'ebileta' }, { listed: false }), null); });
test('rows carry the pin both ways', () => {
  const ev = SK.events.eventFromRow({ key: 'ev:1', stage_pin: 'passed', pinned_over: 'review' });
  assert.equal(ev.stagePin, 'passed'); assert.equal(ev.pinnedOver, 'review');
});
```
- [ ] **Step 2: Run** `cd EXT && node --test tests/events.test.js` — expected: FAIL.
- [ ] **Step 3: Implement** the Produces list; add the two columns and the check to `schema.sql` (end of the events columns, `if not exists`); `searchText` includes the lane label when the caller passes one (`searchText(ev, laneLabel)`; old callers unaffected).
- [ ] **Step 4: Run** `cd EXT && node --test tests/` — expected: all pass.
- [ ] **Step 5: Commit** (if allowed): `git add core/events.js supabase/schema.sql tests/events.test.js && git commit -m "feat(events): stage and the Passed pin"`

---

### Task 4: Learned prices are not face values (both repos + database)

**Files:**
- Modify: `EXT/supabase/schema.sql` (`sector_prices`, ~l.536)
- Modify: `EXT/bg/remote.js` (`toSectorPrice` l.192), `EXT/background.js` (`sectorPriceOf` ~l.945), `EXT/bg/events.js` (`setSectorPrice` l.1087: writes `source: 'typed'`)
- Modify: `APP/src/lib/shapes.js` (`toSectorPrice` l.216), `APP/src/lib/model.js` (`sectorPriceOf` l.278), `APP/src/lib/actions.js` (`setSectorPrice` l.1354 gains `source = 'typed'`; `afterPurchase` l.1496 passes `'learned'`)
- Modify: `APP/src/routes/PricesSheet.svelte` (`SOURCE` map: `learned: 'you paid'`)
- Test: `APP/tests/model.test.js`

**Interfaces:**
- Produces: `sectorPriceOf(...)` returns `source: 'list' | 'learned' | 'site' | 'paid'`; `'learned'` = a `sector_prices` row with `source = 'learned'`. Later tasks treat only `'list'` and `'site'` as face values.
- DB:
```sql
alter table public.sector_prices add column if not exists source text not null default 'typed';
do $$ begin
  alter table public.sector_prices add constraint sector_prices_source_check check (source in ('typed', 'learned'));
exception when duplicate_object then null; end $$;
-- prices the app learned from a lot before the column: same event, sector, amount and currency as a purchase
update public.sector_prices sp set source = 'learned'
  where sp.source = 'typed' and exists (select 1 from public.purchases p
    where p.event_key = sp.event_key and p.sector_id = sp.sector_id and p.price = sp.amount and p.currency = sp.currency);
```
(Check `purchases` column names in `schema.sql` before writing this; adjust to them.)

- [ ] **Step 1: Write the failing test** in `APP/tests/model.test.js`:
```js
test('a price the app learned from a lot is not a face value', () => {
  const m = demoMirror(NOW);
  m.sectorPrices['ebileta:2160'] = { E106: { amount: 3000, currency: 'ALL', source: 'learned' } };
  const ev = buildView(m, ME, { now: NOW }).events.find(e => e.key === 'ebileta:2160');
  assert.equal(ev.sectors.find(s => s.id === 'E106').price.source, 'learned');
});
```
(Use a sector id that exists on that demo event.)
- [ ] **Step 2: Run** `cd APP && node --test tests/model.test.js` — expected: FAIL (`'list'`).
- [ ] **Step 3: Implement** in both repos as listed (`toSectorPrice` keeps `source: r.source || 'typed'`).
- [ ] **Step 4: Run** `cd APP && npm test` and `cd EXT && node --test tests/` — expected: all pass.
- [ ] **Step 5: Commit** (if allowed), each repo its own files only: `feat(prices): mark prices learned from lots`.

---

### Task 5: The app gets `face.js` and `score.js`

**Files:**
- Modify: `APP/scripts/sync-core.mjs` (`FILES`: add `'core/face.js'`, `'core/score.js'` after `'core/market.js'`)
- Modify: `APP/src/lib/sk.js` (import `../shared/sk/core-face.js`, `../shared/sk/core-score.js` after `core-market.js`)
- Generated: `APP/src/shared/sk/core-face.js`, `core-score.js`, `manifest.json`
- Test: `APP/tests/vgview.test.js`

- [ ] **Step 1: Write the failing test:** `test('the app has the score and face cores', () => { assert.equal(typeof SK.score.event, 'function'); assert.equal(typeof SK.face.match, 'function'); });`
- [ ] **Step 2: Run** `cd APP && node --test tests/vgview.test.js` — expected: FAIL.
- [ ] **Step 3:** Edit `FILES` and `sk.js`, then `cd APP && npm run sync-core`.
- [ ] **Step 4: Run** `cd APP && npm test` — expected: all pass, no `--check` complaint.
- [ ] **Step 5: Commit** (if allowed): `git add scripts/sync-core.mjs src/lib/sk.js src/shared/sk tests/vgview.test.js && git commit -m "chore(core): sync face and score"`

---

### Task 6: Drawer — scores on the Listings tab, snapshot when storing

**Files:**
- Modify: `EXT/content/sites/viagogo-event.js` (near `sectionCost` l.2978; the table renderers using `sectorPrices` ~l.3468; the store calls at l.1607 and l.1683)
- Modify: `EXT/content/drawer.css`
- Test: `EXT/tests/browser/viagogo-event.mjs`

**Interfaces:**
- Consumes: Tasks 1–2 (`SK.score.*`), Task 4 (`source`), `VG.sectorFor`, `faceOf(label)` (PC face links), `fxRates()` l.919, `state.teamPrices` l.3292, `state.team` (normalize → `vgScore`), stored scans list (`vgScans` message) for snapshots and demand.
- Produces (inside the drawer): `faceForScore(s, tracked) -> { amount, currency, split } | null` — the team price list and site price via `VG.sectorFor` when `price.source` is `'list'` or `'site'`; else the PC face link via `SK.face` (dearest of a split); `scoreNow() -> EventScore` memoized per render; `scoreLine()`, `marginLine()` elements.

- [ ] **Step 1: Write the failing browser checks** in `tests/browser/viagogo-event.mjs` with the fixture event and a linked face code: the Listings tab shows a `.dr-score-line` with `Score ` and a `.dr-margin-line` containing `viagogo cut 10%`; every listing row has a `.dr-mult` cell matching `/^x\d/` in a priced section and `—` in an unpriced one; a section row has a `.dr-sec-score`; a fixture with zero listings shows `Under review`.
- [ ] **Step 2: Run** `cd EXT && node tests/browser/viagogo-event.mjs` — expected: the new checks FAIL.
- [ ] **Step 3: Implement** the column (both layouts), section scores with "low data", the two lines, a breakdown popover on a score click (base, each adjustment, the face and p25), and the unpriced count (`9 of 12 sections priced`). The **Add prices** button is added in Task 8, with its panel. In both store paths set `scan.summary.score = SK.score.snapshotOf(scoreNow())` after `M.scanSummary(...)`. The Face value tab is left as it is (spec §5.2: its own below/above counts stay). Demand: `SK.score.demandOf` over the stored scans' summaries; under 2 stored scans, `demandFromLastSales` over this event's last sales.
- [ ] **Step 4: Run** the browser test and `node --test tests/` — expected: all pass.
- [ ] **Step 5: Commit** (if allowed): `feat(drawer): multipliers and scores on listings`.

---

### Task 7: Drawer — Score filter and Best score sort

**Files:**
- Modify: `EXT/content/sites/viagogo-event.js` (the filter bar near the `Tickets` chips ~l.2955; `view` saved via `saveView()`)
- Modify: `EXT/core/market.js` (`sectionsView` sort map l.117: add `score` taking `opts.scoreOf(section) -> number | null`, nulls last)
- Test: `EXT/tests/market.test.js`, `EXT/tests/browser/viagogo-event.mjs`

**Interfaces:**
- Produces: `view.minScore ∈ {0, 50, 80, 90}` (remembered); sort key `'score'` labelled `Best score`; By section filters sections by section score, By price filters listings by listing score. With a filter on and nothing passing: the line `No section scores 80+ yet` (number from the filter).

- [ ] **Step 1: Write the failing tests:** `market.test.js` — `sectionsView` with `sort: 'score'` orders by `scoreOf` descending, unscored last; browser — the `Score` chips exist, `80+` hides a fixture section scoring below 80, `Best score` puts the top section first.
- [ ] **Step 2: Run** both — expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test tests/` and the browser test — expected: pass. Then `cd APP && npm run sync-core && npm test`.
- [ ] **Step 5: Commit** (if allowed): `feat(drawer): score filter and sort` (+ the app's synced `core-market.js`, `manifest.json`).

---

### Task 8: Prices panel — Use here, Save for team

**Files:**
- Modify: `EXT/content/sites/viagogo-event.js` (new panel; the existing "No price" group ~l.3145 opens it too)
- Modify: `EXT/bg/events.js` (new `savePricesForTeam`), `EXT/background.js` (message `savePricesForTeam` next to `setSectorPrice` l.1421)
- Test: `EXT/tests/handmade.test.js` (worker in a vm with `Remote` fakes), `EXT/tests/browser/viagogo-event.mjs`

**Interfaces:**
- Consumes: `SK.score.parsePriceList`, `E.draftFromViagogo`, `createEvent(fields, userId, opts)` (bg/events.js l.528), `saveVenue(fields, userId)` (l.676), `setSectorPrice({ eventKey, sectorId, amount, currency })` (l.1087), the existing pairing question used before Save (viagogo links phase 2).
- Produces:
  - bg `savePricesForTeam({ eventKey: string | null, draft: object | null, vgEventId, currency, prices: [{ label, amount }] }) -> { eventKey, created: boolean, added: string[], saved: number }`
    - `eventKey` null → `createEvent(draft…)` first (the draft carries the viagogo link); a hand-made event: labels missing from its venue's `sections` are appended (code = label trimmed, name = label) through `saveVenue`; prices go through `setSectorPrice` with `sectorId` = the section code (hand-made) or `VG.sectorFor` → sector id (ticket-site event; a label with no sector is reported, not created).
  - Drawer "Use here": `chrome.storage.local` key `ui.vgPrices[vgEventId] = { currency, prices: { [label]: amount }, until }` (`until` = event start + 1 day, else 60 days), read by `faceForScore` after the team sources; dropped after a successful Save for team.

- [ ] **Step 1: Write the failing tests** in `handmade.test.js`: (a) no event → one `createEvent` with the viagogo link, venue gains the missing sections, one price row per label; (b) existing hand-made event → no `createEvent`, only missing sections added; (c) a ticket-site event → prices on matched sectors, unmatched labels in the answer, no venue write; (d) amounts ≤ 0 skipped.
- [ ] **Step 2: Run** `cd EXT && node --test tests/handmade.test.js` — expected: FAIL.
- [ ] **Step 3: Implement** bg and drawer. **Add prices** goes in the score line when sections are unpriced. The panel: one row per section with listings and no face value, a paste box (fills rows; unknown names listed under it), currency picker (default: the linked event's `faceCurrency`, else the venue country's currency via the existing country→currency helper if one exists, else EUR), **Use here**, **Save for team**. Save for team on a **guessed** event (`trackedEvent()` not linked to this viagogo id) asks the pairing question first: **Yes, it's <event>** links it then saves; **No, a new event** sends `eventKey: null` with the draft.
- [ ] **Step 4: Run** `node --test tests/` and the browser test (panel opens from Add prices, paste fills, Use here scores the section) — expected: pass.
- [ ] **Step 5: Commit** (if allowed): `feat(drawer): prices panel, save venue sectors and prices for the team`.

---

### Task 9: Passed — writing the pin (both repos)

**Files:**
- Modify: `EXT/bg/events.js` + `EXT/background.js` (message `setStagePin({ eventKey, passed: boolean })` → `Remote.patchEvent(key, SK.events.pinFor(...) or { stage_pin: null, pinned_over: null })`)
- Modify: `EXT/content/sites/viagogo-event.js` (score line: the stage, and **Passed** / **Undo passed** on an untracked linked event)
- Modify: `APP/src/lib/actions.js` (`export async function setStagePin(eventKey, passed)`, same rows via `supa.from('events').update(...)`)
- Test: `EXT/tests/handmade.test.js`, `APP/tests/events.test.js`

**Interfaces:**
- Consumes: Task 3 (`pinFor`, `teamLaneOf`). `listed` = the team has a viagogo listing on the event that is not gone or sold out (`teamPrices` rows with this `event_key` or this `vg_event_id`, status active).
- Produces: `setStagePin(eventKey, passed)` in both; refused on a tracked event with `A tracked event can't be passed.`

- [ ] **Step 1: Write the failing tests:** bg — passing writes `{ stage_pin: 'passed', pinned_over: 'review' }`, undo writes nulls, a tracked event throws; app — same through a stubbed `supa` as the existing actions tests do (if `events.test.js` has no stub harness, test the row builder `SK.events.pinFor` path instead and note it).
- [ ] **Step 2: Run** — expected: FAIL.
- [ ] **Step 3: Implement.** Confirm the `events` update policy in `schema.sql` lets a member update `stage_pin`/`pinned_over` on hand-made events; if `check_event` or a trigger restricts columns, extend it.
- [ ] **Step 4: Run** both suites — expected: pass.
- [ ] **Step 5: Commit** (if allowed), per repo: `feat(stage): Passed pin`.

---

### Task 10: App — scores on the scans pages

**Files:**
- Modify: `APP/src/lib/vgview.js` (`listingsOf` l.86: `ctx.score`, `opts.minScore`, sort `'score'`; `SORTS` l.16 adds `['score', 'Best score']`; new `export function scoreOf(scan, ctx) -> EventScore`)
- Modify: `APP/src/routes/VgScans.svelte` (`DEFAULTS` gains `minScore: 0`; score and margin lines, multiplier column, section scores, Score chips; the list view: score per event and a sort by score)
- Modify: `APP/src/lib/demo.js` (a linked event with typed face prices and team listings in its scans; one stored scan with `summary.score`)
- Test: `APP/tests/vgview.test.js`

**Interfaces:**
- Consumes: Tasks 1–2, 4, 5. `ctx = { ev, bought, rates, team, teamListings, scans }`. Face per section: `ev.sectors[...].price` with `source` `'list'` or `'site'`, through `sectorOf(ev, label)` (l.49, same matching as `VG.sectorFor`). Margin: `SK.score.marginOf` with the scan's rows (stored rows keep ids) and `v.teamListings` for this viagogo event; snapshots from `group.scans[*].summary.score`.
- Produces: `scoreOf(scan, ctx)`; with no `ev` it returns the scan's `summary.score` snapshot shaped as an `EventScore` without `listings`.

- [ ] **Step 1: Write the failing tests:**
```js
test('scans page: section and event scores from the price list', () => { /* demo event: expected score, best, priced/of */ });
test('scans page: Score 80+ keeps only sections scoring 80+', () => {});
test('scans page: Best score sort', () => {});
test('scans page: no linked event uses the snapshot', () => {
  const g = v.vgEvents.find(x => !x.eventKey && x.latest && x.latest.summary && x.latest.summary.score);
  assert.equal(scoreOf(g.latest, { ev: null }).score, g.latest.summary.score.score);
});
test('scans list: sorted by score, unscored last', () => {});
```
- [ ] **Step 2: Run** `cd APP && node --test tests/vgview.test.js` — expected: FAIL.
- [ ] **Step 3: Implement** `vgview.js`, then the Svelte screen (same layout and copy as the drawer; no Add prices on an unlinked event), then demo data.
- [ ] **Step 4: Run** `cd APP && npm test && npm run build` — expected: pass, build succeeds.
- [ ] **Step 5: Commit** (if allowed): `feat(app): scores on stored scans`.

---

### Task 11: App — Stage on Events and Event

**Files:**
- Modify: `APP/src/lib/model.js` (each event view gets `lane`, `laneLabel`; `listed` from `m.teamPrices`, `holding` from your purchases/tickets on that event — by `event_key`, **and** your lots kept only by `vg_event_id` (a viagogo event nobody tracked) when that id is one of the event's viagogo links)
- Modify: `APP/src/routes/Events.svelte` (sections l.19)
- Modify: `APP/src/routes/Event.svelte` (stage, Passed / Undo passed via `setStagePin`, score chip from `ev.vgScans.latest` linking to its scans page)
- Test: `APP/tests/model.test.js`

**Interfaces:**
- Consumes: Task 3 (`laneOf`), Task 9 (`setStagePin`), Task 10 (`scoreOf`).
- Produces: Events layout — **Coming up** and **No date** each render: tracked events (as today, no heading when alone), then `Listed`, `Holding` (open headings), then `Under review (n) ▸` folded, with `Passed` last inside the fold. **Past** and **Archived** unchanged. Search matches lane labels.

- [ ] **Step 1: Write the failing tests:** a hand-made demo event with a team listing → `lane 'listed'`; with only your lot → `'holding'`, and `'review'` in a teammate's view (build the view as another member); pinned `passed` with `pinnedOver 'review'` → `'passed'`; a ticket-site event → `'tracked'`.
- [ ] **Step 2: Run** `cd APP && node --test tests/model.test.js` — expected: FAIL.
- [ ] **Step 3: Implement** model, then the two screens.
- [ ] **Step 4: Run** `cd APP && npm test && npm run build` — expected: pass.
- [ ] **Step 5: Commit** (if allowed): `feat(app): event stage, Passed, score chip`.

---

### Task 12: Settings screens for `vgScore`

**Files:**
- Modify: `APP/src/routes/Settings.svelte` (a "viagogo score" block saving through `saveSettings({ vgScore })`, `actions.js` l.223)
- Modify: `EXT/popup/popup.js` (the same block where team settings are edited; saved through the existing settings message → `saveSettingsFor` → team part)

Fields: Default margin % (0–50), viagogo cut % (0–50), Profit weight, Demand weight, Competition weight (0–20). Stored as fractions for the two percentages.

- [ ] **Step 1:** Add the blocks; no new logic (normalize is tested in Task 1).
- [ ] **Step 2: Verify** by hand: change the margin in the app, open the drawer on the fixture event, the margin line shows the new default; `cd APP && npm run build` succeeds.
- [ ] **Step 3: Commit** (if allowed), per repo: `feat(settings): viagogo score team settings`.

---

### Task 13: Docs, versions, full verification

**Files:**
- Modify: `EXT/README.md` (the drawer section: replace "face value never appears in it"; add scores, filter, prices panel, Stage; tests table line), `EXT/core/help.js` (drawer help), `EXT/TODO.md` (note the calibration item is partly done: margin), `EXT/core/config.js` (version bump, minor), `EXT/docs/plans/listing-score.md` (status line: built, rollout pending)
- Modify: `APP/README.md` (scans page, Events stages)

- [ ] **Step 1:** Write the docs from spec §3.
- [ ] **Step 2: Run** `cd EXT && node --test tests/` — expected: all pass.
- [ ] **Step 3: Run** `cd EXT && node tests/browser/viagogo-event.mjs` — expected: all checks pass.
- [ ] **Step 4: Run** `cd APP && npm run sync-core && npm test && npm run build` — expected: pass, build succeeds.
- [ ] **Step 5:** Write the owner's rollout list at the end of `listing-score.md`: run `supabase/schema.sql` in Supabase first, then update every PC, deploy the app, check one real event with linked face values and one untracked event with Save for team, then commit both repos.
- [ ] **Step 6: Commit** (if allowed), per repo: `docs: listing score`.
