# Versions, What's new and Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Release-time version numbers picked from per-change notes. A changelog per repo, saved to Supabase and shown as "What's new" in the extension and the app. A Notes button in the app, with private personal notes and shared, assignable bug, issue and idea notes.

**Architecture:**
- Two pure core modules live in EXT `core/` and are copied to APP by sync-core:
  - `core/changes.js`: note files, version bumps, checks;
  - `core/whatsnew.js`: merging and labelling the list.
- Each repo's release command writes its own changelog file. Each client sends its bundled entries to a `changelog` table through a member-only RPC.
- A `notes` table, with RLS and a trigger, holds the notes. The app reads both tables through its normal pull. The extension reads them through Remote's pull.

**Tech Stack:**
- EXT: Chrome MV3, plain JS, `node --test`, PGlite for the DB test, puppeteer-style browser tests.
- APP: Svelte 5 + Vite, `node --test`.

**Spec:** `seat-tracker-extension/docs/plans/whats-new-and-notes.md`. Its section numbers are cited below as §N.

## Global Constraints

- **Both repos, every time.** Repo paths: EXT = `seat-tracker-extension/`, APP = `seat-tracker-app/`.
- **No commits.** The owner commits. Where a plan step would commit, record the step in the ledger instead.
- **Pure modules:** `core/changes.js` and `core/whatsnew.js` take no `chrome.*` and no DOM. They load in the order `core/update.js` → `core/changes.js` → `core/whatsnew.js`.
  - In sync-core's `FILES`, add them right after `'core/update.js'`.
  - Run `npm run sync-core` in APP after every EXT core change.
- **The changelog files are written only by the release commands.** Exception: the seed entry in Task 3.
  - `core/changelog.js` is **never** added to sync-core's FILES.
- **Note front matter values:**
  - `type`: `feature` | `fix`;
  - `where`: `extension` | `app` | `both` | `database`;
  - `by`: any name, 1 to 40 characters.
  - The body is 1 to 600 characters after trimming.
- **Version bump:** any feature raises the minor number and resets the patch; only fixes raise the patch; `--major` raises the major and resets the rest.
  - APP's first release is forced to `1.0.0` (floor).
  - EXT's first release is 7.18.0.
- **`fixed_in` format:** `'extension 7.18.0'` | `'app 1.0.0'`. Headings read `'Extension 7.18.0 · 15 Dec'`.
- **X-Client-Info:** APP must never send a value starting `seat-tracker-extension/` (§3.4).
- **Language:** plain words in every user-facing string, with no code names (§1 anti-goals).

## Review Focus

1. **Personal notes reached by another member**, through select, update (assign, mark done),
   delete, the `sync_status` fingerprint or "Fixed from Notes". The expected result: none of them
   see or change it. Pinned in Task 4's DB tests.
2. **A note written on Windows**, with CRLF line ends, a BOM, a trailing space after `---`, or
   upper-case values. It should parse the same as on a Mac. Pinned in Task 1.
3. **A release that can't finish.** Examples: one malformed note among good ones, no notes, not on
   `main`, a dirty tree. The expected result: nothing is written. No version change, no changelog
   change, no notes deleted. Pinned in Tasks 2 and 7.
4. **The missing-note check without full git history**, such as GitHub Actions' depth-1 checkout,
   no git, on `main`, or on a release commit. The expected result: it skips and never fails the
   deploy. Pinned in Tasks 3 and 7 with a fake git runner.
5. **The app's 1.x version against the extension's required 7.x.** The app must never be refused.
   Pinned by Task 7's X-Client-Info test.

---

### Task 1: `core/changes.js`: notes, bumps, checks (EXT, copied to APP)

**Files:**
- Create: `EXT/core/changes.js`
- Test: `EXT/tests/changes.test.js`

**Interfaces:**
- Produces `SK.changes`:
  - `TYPES`, `WHERE`
  - `parseNote(text: string, file: string) -> { type, where, by, text, file }`. It throws `Error('<file>: <what is wrong>')`.
  - `nextVersion(current: string, notes: Note[], opts?: { major?: boolean, floor?: string }) -> string`
  - `entryOf(version: string, date: 'YYYY-MM-DD', notes: Note[]) -> { version, date, items: [{ type, where, by, text }] }`
  - `checkEntries(entries: Entry[]) -> string[]`. An empty array means valid.
  - `needsNote(files: string[]) -> boolean`
  - `noteCheck(git: (args: string[]) => string) -> { skip: string } | { ok: true } | { missing: string[] }`
- Consumes `SK.update.compare(a, b)`.

- [ ] **Step 1: Write the failing tests** in `tests/changes.test.js`. Load them like `score.test.js` does: `core/util.js`, then `core/update.js`, then `core/changes.js`.

```js
const C = SK.changes;
const NOTE = '---\ntype: feature\nwhere: extension\nby: Ergi\n---\nThe drawer has a margin box.\n';
test('a note: its front matter and its text', () => {
  assert.deepEqual(C.parseNote(NOTE, 'changes/ergi-margin.md'),
    { type: 'feature', where: 'extension', by: 'Ergi', text: 'The drawer has a margin box.', file: 'changes/ergi-margin.md' });
});
test('a note written on Windows reads the same (CRLF, BOM, spaces, upper case)', () => {
  const win = '﻿---  \r\nType: Feature\r\nwhere: Extension \r\nby: Ergi\r\n---\r\nThe drawer has a margin box.\r\n';
  assert.deepEqual(C.parseNote(win, 'x.md'), C.parseNote(NOTE, 'x.md'));
});
test('a malformed note says which file and what', () => {
  assert.throws(() => C.parseNote('no front matter', 'changes/a.md'), /changes\/a\.md: .*front matter/);
  assert.throws(() => C.parseNote(NOTE.replace('feature', 'tweak'), 'b.md'), /b\.md: type must be feature or fix/);
  assert.throws(() => C.parseNote(NOTE.replace('extension', 'web'), 'c.md'), /c\.md: where must be/);
  assert.throws(() => C.parseNote(NOTE.replace('by: Ergi\n', ''), 'd.md'), /d\.md: by is missing/);
  assert.throws(() => C.parseNote(NOTE.replace('The drawer has a margin box.', ''), 'e.md'), /e\.md: .*text/);
});
test('the next version: a feature raises the minor, fixes the patch, --major the major, the floor first', () => {
  const f = { type: 'feature' }, x = { type: 'fix' };
  assert.equal(C.nextVersion('7.17.0', [x, f]), '7.18.0');
  assert.equal(C.nextVersion('7.17.3', [f]), '7.18.0');
  assert.equal(C.nextVersion('7.17.0', [x, x]), '7.17.1');
  assert.equal(C.nextVersion('7.9.0', [f]), '7.10.0');
  assert.equal(C.nextVersion('7.17.2', [x], { major: true }), '8.0.0');
  assert.equal(C.nextVersion('0.1.0', [x], { floor: '1.0.0' }), '1.0.0');
  assert.equal(C.nextVersion('1.0.0', [x], { floor: '1.0.0' }), '1.0.1');
  assert.throws(() => C.nextVersion('7.17.0', []), /nothing to release/);
});
test('an entry: features first, then fixes, each in file order', () => { /* entryOf over 3 notes → items order + shape */ });
test('checkEntries: version and date shapes, known types and places, newest first, no version twice', () => {
  /* [] → []; a bad date, an unknown where, 7.17.0 above 7.18.0, a repeated version → one message each */
});
test('which changes need a note', () => {
  assert.equal(C.needsNote(['README.md', 'docs/plans/x.md', 'tests/a.test.js', 'changes/e.md', 'graphify-out/g.json', '.omc/s.json', '.superpowers/l.md', 'src/shared/sk/core-util.js']), false);
  assert.equal(C.needsNote(['core/score.js']), true);
  assert.equal(C.needsNote(['src/routes/Settings.svelte']), true);
});
test('the note check: skipped without history, on main, or on a release; else a note is needed', () => {
  const git = map => args => { const k = args.join(' '); if (!(k in map)) throw new Error('no ' + k); return map[k]; };
  assert.ok(C.noteCheck(git({})).skip, 'no git or no history (a depth-1 checkout)');
  assert.ok(C.noteCheck(git({ 'rev-parse --abbrev-ref HEAD': 'main\n' })).skip);
  const base = { 'rev-parse --abbrev-ref HEAD': 'ergi\n', 'log -1 --format=%s': 'wip\n', 'merge-base HEAD origin/main': 'abc\n' };
  assert.ok(C.noteCheck(git(Object.assign({}, base, { 'log -1 --format=%s': 'Release 7.18.0\n' }))).skip);
  assert.deepEqual(C.noteCheck(git(Object.assign({}, base, { 'diff --name-only abc': 'core/score.js\n', 'ls-files --others --exclude-standard': '' }))), { missing: ['core/score.js'] });
  assert.deepEqual(C.noteCheck(git(Object.assign({}, base, { 'diff --name-only abc': 'core/score.js\n', 'ls-files --others --exclude-standard': 'changes/ergi-x.md\n' }))), { ok: true });
});
```

- [ ] **Step 2: Run and see them fail.**
  - Run: `node --test tests/changes.test.js`
  - Expected: FAIL, `Cannot read properties of undefined (reading 'parseNote')`.

- [ ] **Step 3: Implement `core/changes.js`.** Use the same IIFE as `core/update.js` (`(function (root) { … })(globalThis)`, `root.SK.changes = {…}`).
  - **Parsing:** strip the BOM, normalise `\r\n` to `\n`, trim each front matter line, lower-case keys and the `type`/`where` values, collapse the body's whitespace to single spaces.
  - **`noteCheck`, in order:**
    1. branch (`rev-parse --abbrev-ref HEAD`), then skip on `main` or `HEAD`;
    2. subject (`log -1 --format=%s`), then skip on `/^Release /`;
    3. base: `merge-base HEAD origin/main`, else `merge-base HEAD main`, else skip;
    4. files from `diff --name-only <base>` plus `ls-files --others --exclude-standard`;
    5. `ok` when a `changes/*.md` file is present or `!needsNote(files)`, else `missing` with the files that need a note.
  - Any throw from the git runner means skip.

- [ ] **Step 4: Run and see them pass.**
  - Run: `node --test tests/changes.test.js`. Expected: PASS.
  - Run: `node --test tests/*.test.js`. Expected: all pass.

- [ ] **Step 5: Checkpoint.** Ledger line. No commit.

---

### Task 2: EXT release: `scripts/release-notes.mjs` + `release.sh`

**Files:**
- Create: `EXT/scripts/release-notes.mjs`, `EXT/core/changelog.js` (seed in Task 3), `EXT/changes/.gitkeep`
- Modify: `EXT/release.sh` (before the stage copy), `EXT/background.js:16` importScripts (add `'core/changes.js', 'core/whatsnew.js', 'core/changelog.js'` after `'core/update.js'`), `EXT/popup/popup.html` and `EXT/help/help.html` script tags (`core/update.js` if missing, then `core/changelog.js`, `core/whatsnew.js`)
- Test: `EXT/tests/release-notes.test.js`

**Interfaces:**
- Consumes: `SK.changes` (Task 1).
- Produces:
  - `releaseIn(dir: string, opts: { date: string, major?: boolean }) -> { version, entry, removed: string[] }`. It is exported from the script and reads and writes `manifest.json`, `core/changelog.js` and `changes/*.md` under `dir`. It validates everything before writing anything.
  - `changelogFile(entries) -> string`. It produces the whole of `core/changelog.js`:
    `/* written by ./release.sh: never by hand */\n(function (root) {\n  'use strict';\n  const SK = root.SK = root.SK || {};\n  SK.changelog = { product: 'extension', entries: <JSON, 2-space> };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n`
  - `readChangelog(dir) -> entries`. It evaluates the file in a `vm` context.
- CLI: `node scripts/release-notes.mjs [--major]` releases in the repo root with today's date (Europe/Tirane) and prints `released <version>`. `--check` prints the next version and changes nothing.

- [ ] **Step 1: Write the failing tests.** Each test runs in a temp dir that holds a `manifest.json` (7.17.0), a `core/changelog.js` from `changelogFile([])` and notes. Load SK with the same requires as Task 1.
  - `'a release: the version from the notes, the entry on top, the notes gone'`: one feature note plus one fix note give `7.18.0`. manifest.json says 7.18.0, `readChangelog(dir)[0]` equals `entryOf('7.18.0', '2026-12-15', notes)`, `changes/` holds only `.gitkeep`.
  - `'one malformed note: nothing is written'`: a good note plus `type: tweak`. It throws `/tweak/`, and manifest.json, changelog.js and both notes are byte-identical to before.
  - `'no notes: nothing to release'`: it throws `/nothing to release/`.
  - `'--major'`: `7.17.0` becomes `8.0.0`.
  - `'the changelog file loads in the worker and in node'`: `changelogFile(e)`, evaluated, gives `SK.changelog.product === 'extension'` and deep-equal entries.

- [ ] **Step 2: Run and see them fail.**
  - Run: `node --test tests/release-notes.test.js`
  - Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement the script.** Then change `release.sh`:
  - **New flags:** `--zip-only` skips the release part; `--major` is passed through.
  - **Without `--zip-only`, refuse unless:**
    - the branch is `main`: `Stopped: releases are made on main (this is <branch>).`;
    - the tree is clean, `changes/` aside: `Stopped: commit or stash the changes first.`
  - **Then:**
    1. run `node scripts/release-notes.mjs $major`;
    2. `git add -A manifest.json core/changelog.js changes`;
    3. `git commit -m "Release $version"`;
    4. `git tag "v$version"`;
    5. continue to the zip.
  - The old line "Note: there are changes not committed" stays for `--zip-only`.
  - The last echo says that the version was raised by the release, and drops the "raise version" hint.

- [ ] **Step 4: Run.**
  - Run: `node --test tests/release-notes.test.js && node --test tests/*.test.js`. Expected: PASS.
  - Run: `sh -n release.sh`. Expected: no output.

- [ ] **Step 5: Checkpoint.** Ledger line.

---

### Task 3: EXT seed and enforcement in the test suite

**Files:**
- Create: `EXT/core/changelog.js` (seed); `EXT/changes/ergi-listing-score-followups.md`, `EXT/changes/ergi-margin-box.md` and `EXT/changes/ergi-whats-new-notes.md` (one note for this feature, `where: both`)
- Test: `EXT/tests/changes-repo.test.js`

**Interfaces:**
- Consumes: `SK.changes`, plus `readChangelog` and `changelogFile` (Task 2).

- [ ] **Step 1: Write the failing tests** in `tests/changes-repo.test.js`. The git runner is `args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })`.
  - `'every note in changes/ reads'`: `parseNote` over each `changes/*.md` throws nothing.
  - `'the changelog has a valid shape and its newest version is manifest.json\'s'`: `checkEntries(entries)` is `[]`, and `entries[0].version === manifest.version`.
  - `'a branch that changes code adds a note'`: `noteCheck(git)` is not `{ missing }`. The failure message lists the files and the note format.

- [ ] **Step 2: Run and see it fail.**
  - Run: `node --test tests/changes-repo.test.js`
  - Expected: FAIL, because `core/changelog.js` is missing.

- [ ] **Step 3: Write the seed `core/changelog.js`** with `changelogFile([{ version: '7.17.0', date: '2026-12-11', items: [...] }])`.
  - Take the items from `git log --format=%s 5a13a13..origin/features/aldo` (StubHub support, section names, sector IDs, 24h format, Wembley, listing scans), in plain words, `by: 'Aldo'`.
  - Write the three `changes/` notes:
    - the listing-score follow-ups of 2026-12-12: own-listing margin, several prices per section, team prices per section, price labels;
    - those of 2026-12-13: listed price after every multiplier with its breakdown, the margin box, the buy link;
    - this feature.

- [ ] **Step 4: Run.**
  - Run: `node --test tests/*.test.js`
  - Expected: all pass, including the note check on `ergi`.

- [ ] **Step 5: Checkpoint.** Ledger line, and a ledger note telling Aldo to check the 7.17.0 seed.

---

### Task 4: Database: `changelog`, `changelog_add`, `notes` (EXT schema)

**Files:**
- Modify: `EXT/supabase/schema.sql`:
  - new tables after `event_features`;
  - add `'notes'` to the touch-trigger array (line ~4340);
  - add `'changelog'` and `'notes'` fingerprints to `sync_status` (line ~4368);
  - grants next to the other RPCs (line ~3411);
  - RLS next to the others (line ~3290).
- Test: `EXT/tests/db/schema.test.mjs`

**Interfaces:**
- Produces:
  - table `public.changelog (product, version, released, items, added_by, added_at)` with primary key `(product, version)`;
  - RPC `public.changelog_add(p_product text, p_entries jsonb) returns int`, the number added;
  - table `public.notes` exactly as §6.2;
  - trigger function `public.check_note()`, `before insert or update`;
  - `sync_status` keys `changelog`: `max(added_at)|count`, and `notes`: `max(updated_at)|count`. `sync_status` stays invoker-rights, so a member's count never includes another member's Personal notes.

- [ ] **Step 1: Write the failing DB checks.** Append to `schema.test.mjs`, using `as(uid, sql)` and the existing members A (Ergi) and B (Aldo) and stranger X.
  - **changelog:**
    - A's `select public.changelog_add('extension', '[{"version":"7.18.0","date":"2026-12-15","items":[{"type":"feature","where":"extension","by":"Ergi","text":"x"}]}]')` returns 1. The same call again returns 0.
    - B reads 1 row.
    - X's call errors, and X reads 0 rows.
    - Product `'web'` errors. Version `'7.x'` errors.
    - A direct `insert into public.changelog` by A is refused.
  - **notes, shared:**
    - A inserts a bug, `assignee` B.
    - B reads it. B sets `status = 'done', fixed_in = 'extension 7.18.0'`, and `done_by` becomes B with `done_at` set.
    - B's `update … set body = 'x'` is refused with `/only the writer/`.
    - B's delete removes 0 rows. A's delete removes 1.
  - **notes, personal:**
    - A inserts a personal note. B's select returns 0 rows.
    - B's update and delete touch 0 rows.
    - B's `sync_status()->>'notes'` count doesn't change when A adds a personal note. A's does.
    - A setting `assignee` on it errors with `/personal/`.
    - A changing a shared assigned note to personal clears `assignee`.
  - **notes, checks:**
    - `assignee` X (not a member) errors.
    - An empty body errors.
    - `kind = 'todo'` errors.
  - **Re-runnable:** running the schema twice leaves it intact. This is the existing check; make sure the new objects are covered.

- [ ] **Step 2: Run and see them fail.**
  - Run: `node tests/db/schema.test.mjs`
  - Expected: FAIL, `relation "public.changelog" does not exist`.

- [ ] **Step 3: Implement in `schema.sql`.**
  - Use `create table if not exists` and `create or replace`, plus `drop policy if exists` before each `create policy`, so the file stays re-runnable.
  - **`changelog_add`:** `security definer`, `set search_path = public`.
    - `if not public.is_member() then raise exception 'members only'`.
    - Check `p_product in ('extension','app')`.
    - For each element: `version ~ '^\d{1,5}(\.\d{1,5}){0,3}$'`, `date` a valid date, `items` a non-empty array.
    - `insert … on conflict do nothing`, returning the row count.
  - **RLS on `changelog`:** select for `is_member()` only, no insert, update or delete policy.
  - **RLS on `notes` and `check_note()`:** as §6.2.
    - The update policy's `using` repeats the select condition.
    - The trigger compares `old` and `new` for a non-writer: only `assignee`, `status` and `fixed_in` may differ, else raise `'only the writer can change that'`.
    - It sets `done_by`/`done_at` from a change of `status`, checks the assignee with `exists (select 1 from members where user_id = new.assignee)`, and clears `assignee` when the kind is personal on update.
    - On insert, an assignee on a personal note raises `'a personal note cannot be assigned'`.

- [ ] **Step 4: Run.**
  - Run: `node tests/db/schema.test.mjs`
  - Expected: `✓ database checks passed`.

- [ ] **Step 5: Checkpoint.** Ledger line, plus a ledger reminder that the owner runs schema.sql in Supabase (§8 step 4).

---

### Task 5: `core/whatsnew.js` and the EXT worker: pull, publish, the list

**Files:**
- Create: `EXT/core/whatsnew.js`
- Modify:
  - `EXT/bg/remote.js` SPECS (line ~214): `changelog` (ts `added_at`, optional) and `notes` (ts `updated_at`, idCol `id`, optional, columns without `body` of Personal notes, which RLS hides anyway), so `m.changelog` and `m.notes`;
  - `EXT/background.js`:
    - `publishChangelog()`, called from `tick` when signed in;
    - message route `whatsNew`;
    - `onInstalled` with `reason === 'install'` sets `ui.seenVersion`.
- Test: `EXT/tests/whatsnew.test.js` and `EXT/tests/handmade.test.js` (worker)

**Interfaces:**
- Produces `SK.whatsnew`:
  - `listOf({ rows, bundled, notes }) -> [{ product, version, date, items, fixed: [{ kind, text, by }] }]`
    - `rows` are DB rows `{ product, version, released, items }`;
    - `bundled` is `[{ product, entries }]`;
    - DB rows win over bundled duplicates;
    - sorted by date descending, then `extension` before `app`, then version descending;
    - `fixed` holds notes with `status === 'done'` and `fixedIn === fixedKey(product, version)`, kind not `personal`.
  - The `notes` passed in are `{ kind, text, status, fixedIn, by }`. `by` is the writer's display name, which the caller resolves from profiles: the EXT worker from `m.profiles`, APP `buildView` from its profiles.
  - `fixedKey(product, version) -> 'extension 7.18.0'`
  - `heading(e) -> 'Extension 7.18.0 · 15 Dec'`
  - `whereLabel(w) -> 'Extension' | 'App' | 'Both' | 'Database'`
  - `unseen(seen: string|null, installed: string) -> boolean`. It is false when `seen` is null.
  - `filter(list, 'all' | 'extension' | 'app')`. A product filter keeps items whose `where` matches or is `both`/`database` (EXT only), and drops empty entries.
- Worker:
  - `publishChangelog()`: when `chrome.storage.local` `changelogSent !== installed`, call `Supa.rpc('changelog_add', { p_product: 'extension', p_entries: SK.changelog.entries })`, then store `changelogSent = installed`. Errors are swallowed and retried next tick.
  - Route `whatsNew` → `{ list: SK.whatsnew.listOf({ rows: m.changelog || [], bundled: [SK.changelog], notes: m.notes || [] }), installed, seen }`.
  - Route `seenWhatsNew` → sets `ui.seenVersion = installed`.

- [ ] **Step 1: Write the failing tests.**
  - `whatsnew.test.js`: `listOf` merge, order and dedupe; `fixed` only for done, shared, matching notes; `heading` with `'2026-12-15'` gives `'Extension 7.18.0 · 15 Dec'`; `unseen(null, '7.18.0') === false`, `unseen('7.17.0', '7.18.0') === true`, `unseen('7.18.0', '7.18.0') === false`; `filter` for `'app'` keeps `where: both` items and drops entries left empty.
  - `handmade.test.js`:
    - `withWorker` signed in: one `tick` calls `changelog_add` once with the bundled entries, and a second tick doesn't;
    - an RPC error leaves `changelogSent` unset, so it retries;
    - the `whatsNew` route returns the merged list;
    - `onInstalled({ reason: 'install' })` sets `ui.seenVersion` to the manifest version.

- [ ] **Step 2: Run and see them fail.**
  - Run: `node --test tests/whatsnew.test.js tests/handmade.test.js`
  - Expected: FAIL.

- [ ] **Step 3: Implement.** Add `'core/whatsnew.js'` to the sync-core FILES (APP `scripts/sync-core.mjs`, right after `'core/changes.js'`, which this step also adds). Run `npm run sync-core` in APP.

- [ ] **Step 4: Run.**
  - Run: `node --test tests/*.test.js`. Expected: all pass.
  - Run in APP: `npm run sync-core && npm test`. Expected: pass.

- [ ] **Step 5: Checkpoint.**

---

### Task 6: EXT screens: popup Updates, the "Updated" line, help page section

**Files:**
- Modify:
  - `EXT/popup/popup.js`: `renderUpdate` (line ~1496), plus a new `renderWhatsNewLine` near `renderUpdateBar` (line ~1485);
  - `EXT/popup/popup.html`: `<div id="whatsNewLine" hidden>` above `updateBar`;
  - `EXT/help/help.js`: after the sections loop, a `whats-new` section filled from `chrome.runtime.sendMessage({ type: 'whatsNew' })`, with the All / Extension / App chips;
  - `EXT/popup/popup.css` or `EXT/ui/app.css`: minimal styles with existing tokens.
- Test: `EXT/tests/browser/popup.mjs`

- [ ] **Step 1: Write the failing browser checks** in `popup.mjs`.
  - **Updates section:**
    - with a seeded `whatsNew` answer, it shows a card headed `Extension 7.18.0 · 15 Dec` with each item's label and text;
    - the card has a link `All changes` whose href ends `help/help.html#whats-new`.
  - **"Updated" line:**
    - with `ui.seenVersion = '7.17.0'` and manifest 7.18.0, `#whatsNewLine` shows `Updated to 7.18.0 · What's new`;
    - clicking it, or its ×, sets `ui.seenVersion = '7.18.0'` and hides it;
    - with `ui.seenVersion` unset, it stays hidden.

- [ ] **Step 2: Run and see them fail.**
  - Run: `node tests/browser/popup.mjs`
  - Expected: FAIL on the new checks.

- [ ] **Step 3: Implement**, with `ui.el` / `ui.button` as in `renderUpdate`.
  - **Help page:** renders `heading(e)`, then each item as `[label] text · by X`, then "Fixed from Notes" when `fixed.length`.
  - **Offline:** when the message fails, it renders `listOf({ rows: [], bundled: [SK.changelog], notes: [] })`.

- [ ] **Step 4: Run.**
  - Run: `node tests/browser/popup.mjs`. Expected: `✓ all popup checks passed`.
  - Run: `node --test tests/*.test.js`. Expected: pass.

- [ ] **Step 5: Checkpoint.**

---

### Task 7: APP version, changelog file, release command, enforcement

**Files:**
- Create:
  - `APP/src/changelog.json`: `{ "product": "app", "entries": [] }`;
  - `APP/changes/.gitkeep`;
  - `APP/scripts/release.mjs`;
  - `APP/src/lib/version.js`: `export const APP_VERSION = __APP_VERSION__;`
- Modify:
  - `APP/vite.config.js`: `define: { __APP_VERSION__: JSON.stringify(pkg.version) }`, with `pkg` read from package.json;
  - `APP/package.json` scripts: `"release": "node scripts/release.mjs"`;
  - `APP/.github/workflows/deploy.yml`: `- run: npm run release -- --check` before `npm test`;
  - `APP/changes/ergi-whats-new-notes.md`, the app's note for this feature.
- Test: `APP/tests/release.test.js`, `APP/tests/repo.test.js`

**Interfaces:**
- Consumes: `SK.changes` through `src/lib/sk.js`.
- Produces:
  - `releaseIn(dir, { date, major }) -> { version, entry, removed }`. It reads and writes `package.json` (version only, formatting kept), `src/changelog.json` and `changes/*.md`. It uses `floor: '1.0.0'` and validates everything before writing.
- CLI:
  - `npm run release [-- --major]` refuses off `main` or with a dirty tree outside `changes/`, using the same messages as Task 2. It then releases, `git add`s, commits `Release app <v>` and tags `app-v<v>`.
  - `npm run release -- --check` exits 1 with `Unreleased notes in changes/: run npm run release on main before pushing.` when any `changes/*.md` exists, else 0. It changes nothing.

- [ ] **Step 1: Write the failing tests.**
  - `release.test.js`, in a temp dir with package.json at 0.1.0:
    - `'the first app release is 1.0.0 whatever the notes'`;
    - then a fix gives `1.0.1`;
    - `'one malformed note: nothing written'`, byte-identical files;
    - `'no notes: nothing to release'`;
    - `'--check fails with notes and passes without'`, through `checkIn(dir) -> { ok, message }`.
  - `repo.test.js`:
    - every `changes/*.md` parses;
    - `checkEntries(changelog.entries)` is `[]`;
    - `entries.length ? entries[0].version === pkg.version : SK.update.compare(pkg.version, '1.0.0') < 0`;
    - `noteCheck(git)` is not `missing`;
    - **X-Client-Info:** the text of `src/lib/supa.js` contains no `seat-tracker-extension/`, and no global `X-Client-Info` header starting with it.

- [ ] **Step 2: Run and see them fail.**
  - Run: `npm test`
  - Expected: FAIL, release.mjs is missing.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run.**
  - Run: `npm test && npm run build`. Expected: pass; the build succeeds.
  - Run: `npm run release -- --check`. Expected: exit 1, because this feature's note is in `changes/`.

- [ ] **Step 5: Checkpoint.**

---

### Task 8: APP data: pull, model, actions for the changelog and notes

**Files:**
- Modify:
  - `APP/src/lib/shapes.js` SPECS (line ~272):
    - `{ name: 'changelog', table: 'changelog', ts: 'added_at', field: 'changelog', optional: true }`;
    - `{ name: 'notes', table: 'notes', ts: 'updated_at', idCol: 'id', field: 'notes', optional: true }`;
    - `toNote(row) -> { id, userId, kind, text, assignee, status, fixedIn, doneBy, doneAt, page, appVersion, createdAt, updatedAt }`.
  - `APP/src/lib/model.js` `buildView`:
    - `v.whatsNew = SK.whatsnew.listOf({ rows: m.changelog || [], bundled: [appChangelog], notes: m.notes || [] })`;
    - `v.notes = m.notes || []`;
    - `v.notesMine = count(open, assignee === me, not personal)`.
  - `APP/src/lib/actions.js`: the functions below.
  - `APP/src/lib/demo.js`: three notes (a bug assigned to ME, an idea, a personal note of ME) and one changelog row.
- Create: `APP/src/lib/notes.js` (pure)
- Test: `APP/tests/notes.test.js`

**Interfaces:**
- `notes.js`:
  - `FILTERS = ['mine','all','bug','issue','idea','personal']`
  - `notesView(notes, meId, filter) -> { open: Note[], done: Note[] }`: newest first; `mine` is open and assigned to me; `personal` is mine and personal.
  - `defaultFilter(notes, meId) -> 'mine' | 'all'`
  - `canEdit(note, meId) -> boolean`
  - `fixedChoices(whatsNew) -> [{ value: 'extension 7.18.0', text: 'Extension 7.18.0' }, …]`, newest first, then `{ value: '', text: 'Not yet released' }`.
- `actions.js`:
  - `addNote({ kind, text, assignee, page })`
  - `editNote(id, { kind, text })`
  - `deleteNote(id)`
  - `assignNote(id, userId | null)`
  - `setNoteDone(id, done: boolean, fixedIn: string | null)`
  - `publishChangelog()`: once per `APP_VERSION`, in localStorage `st.changelogSent`, through `db.rpc('changelog_add', { p_product: 'app', p_entries })`.
  - Each write maps database errors to plain messages (`only the writer` → `Only the person who wrote it can change that.`) and pulls after.
- The store calls `publishChangelog()` after a successful sign-in pull.

- [ ] **Step 1: Write the failing tests** in `notes.test.js`:
  - `notesView` per filter, over the demo notes;
  - `defaultFilter` gives `'mine'` with the demo, and `'all'` with no assignment to ME;
  - `canEdit` is true for the writer only;
  - `fixedChoices` order;
  - `buildView(demoMirror(NOW), ME).notesMine === 1` and `.whatsNew[0]` is the demo row;
  - `publishChangelog` with a fake db calls the RPC once per version, and not again after success.

- [ ] **Step 2: Run and see them fail.**
  - Run: `npm test`
  - Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run.**
  - Run: `npm test`. Expected: pass.

- [ ] **Step 5: Checkpoint.**

---

### Task 9: APP screens: Notes button and sheet, What's new page, Settings line, toast

**Files:**
- Create:
  - `APP/src/ui/NotesButton.svelte`;
  - `APP/src/routes/NotesSheet.svelte` (sheet kind `'notes'`);
  - `APP/src/routes/WhatsNew.svelte` (route `whatsnew`).
- Modify:
  - `APP/src/lib/router.svelte.js`: the route list comment, plus `DEPTH.whatsnew = 2`;
  - `APP/src/App.svelte`:
    - the route switch;
    - `{:else if sheet.kind === 'notes'}<NotesSheet />`;
    - `<NotesButton />` shown when `store.user && !sheet && route.name !== 'map'`, positioned above the TabBar, bottom right, z-index between TabBar (20) and Sheet (40);
    - on routes without a TabBar, it sits at the bottom edge.
  - `APP/src/routes/Settings.svelte`:
    - the version line `App {APP_VERSION} · Extension {newest extension version in v.whatsNew}`;
    - a `What's new` row linking `#/whatsnew`.
  - `APP/src/lib/store.svelte.js`: after the first ready, when `SK.whatsnew.unseen(localStorage['st.seenVersion'], APP_VERSION)`, toast `App updated to {APP_VERSION} · What's new`, with a tap opening `#/whatsnew`. Opening the page or dismissing the toast sets the seen version; first use sets it silently.
- Test: build and manual check (the app has no browser harness)

- [ ] **Step 1: Implement the screens.**
  - **NotesSheet:** the filter chips from `FILTERS`, opening on `defaultFilter`. A compose box with the kind buttons, an `Assign ▾` select (members by `display_name`, else email; hidden for Personal) and `Save` (disabled while empty). Then the open notes, then `Done (n) ▸` folded.
  - **Each note:**
    - the line `KIND · writer · 12 Dec · app 1.0.0  → assignee`, with the page as a link;
    - `Assign ▾` and `Mark done` on shared notes;
    - `Mark done` asks for **Fixed in** from `fixedChoices(v.whatsNew)`;
    - done notes show `Reopen`;
    - the writer gets a `⋯` menu with Edit and Delete (Delete asks first).
  - **WhatsNew:** All / Extension / App chips. For each entry, `heading(e)`, its items with `whereLabel` chips and `by X`, then "Fixed from Notes".
  - Use the existing `Sheet`, chip, button and pill classes and the CSS tokens.

- [ ] **Step 2: Run.**
  - Run: `npm test && npm run build`
  - Expected: pass. The build has no new Svelte warnings (compare with the build log before the task).

- [ ] **Step 3: Manual check** with `npm run dev` and demo mode:
  - the button sits above the tab bar, with a count of 1;
  - it is hidden on the map page and while a sheet is open;
  - add, assign, mark done with Fixed in, reopen, edit and delete;
  - a personal note has no Assign;
  - What's new lists the demo row, and the filters work;
  - Settings shows both versions.
  - Record what was checked in the ledger.

- [ ] **Step 4: Checkpoint.**

---

### Task 10: Rules and docs in both repos

**Files:**
- Modify:
  - `EXT/CLAUDE.md` and `APP/CLAUDE.md`: append §7's block verbatim;
  - `EXT/README.md`: "Releasing" (replaces the Store steps' "raise version" wording, plus `./release.sh`, `--zip-only`, `--major`), "What's new", and the new tests in the Tests table;
  - `APP/README.md`: "Notes", "What's new", "Releasing the app" (`npm run release`, the deploy check) and the Settings table row;
  - `EXT/core/help.js`: Updates items "What's new" and "Updated to …";
  - spec §0 status line: "built on ergi, waiting for the first release".
- Test: the suites stay green

- [ ] **Step 1: Write the docs.**

- [ ] **Step 2: Run everything.**
  - EXT: `node --test tests/*.test.js`, then `node tests/db/schema.test.mjs`, then `node tests/browser/popup.mjs`, then `node tests/browser/viagogo-event.mjs`. Expected: all pass.
  - APP: `npm run sync-core && npm test && npm run build`. Expected: pass.

- [ ] **Step 3: Checkpoint**, then the final review.
  - Remind the owner of §8 steps 4 and 5: run schema.sql in Supabase, then on `main` `./release.sh` (gives 7.18.0) and in APP `npm run release` (gives 1.0.0).
