# Versions, What's new and Notes: design

Status: built on ergi, waiting for the first release (2026-12-14): run supabase/schema.sql, then ./release.sh (7.18.0) and npm run release in the app (1.0.0).
Repos: seat-tracker-extension (EXT) and seat-tracker-app (APP). Both change.

## 1. Why

Two people (Ergi and Aldo) build Seat Tracker on their own branches. On 2026-12-11 both
branches set the extension to 7.17.0 at the same time. The owner wants three things:

1. **Version numbers never clash**, and nobody has to agree on a number in advance.
2. **Every change is written down, whether anyone remembers or not**, and shown to everyone who
   uses the extension or the app. Each change says where it happened: extension, app, both or
   database.
3. **A Notes button in the app** for bugs, issues, ideas and personal notes. Shared notes can be
   given to someone to fix.

The rules must be written into both repos' CLAUDE.md files, so any AI that works there follows them.

**Goals.**
- No version number on branches.
- The version goes up only when the releaser runs a release.
- A note is forced for every change.
- "What's new" in both the extension and the app.
- Team notes with assignment.

**Non-goals.**
- No push notifications for notes. The only signal is a count on the button.
- The extension doesn't show notes, apart from the bugs listed in What's new as "fixed in".
- No automatic upload to the Chrome Web Store.

**Anti-goals: things that would make this a failure.**
- A release that needs two people to agree on a number.
- What's new written for developers. Everyone reads it, so it is plain language about what
  changed for you.
- Someone else able to read a Personal note.
- A required update that locks the app out because of its new version number (see 3.4).

## 2. Approaches considered

**Version numbers**

- **Odd/even patch numbers per person**, merged into the next minor version. Rejected:
  - both people still edit the same version line, so every merge has a conflict;
  - the Store refuses a number lower than one it already has, so uploads would have to come
    from `main` anyway.
- **No version on branches; the version is picked at release time from the notes.**
  **The owner chose this.**

**Where both changelogs are shown**

- **(A) A file in each repo.** The app gets the extension's file through sync-core, and the
  extension downloads the app's file from the app's site. Rejected:
  - the extension would need a new site permission, which Store reviewers may question;
  - the extension's private changelog would be copied into the public app repo.
- **(B) Each copy ships its own changelog and saves it to a database table on start. Both
  sides read the whole list from the database.** **The owner chose this.**

## 3. Versions

### 3.1 Notes on branches

Every change on a branch adds one file to `changes/` in the repo it changes:

```
changes/ergi-margin-box.md
---
type: feature            # feature | fix
where: extension         # extension | app | both | database
by: Ergi
---
The event page drawer has a margin box. Every multiplier shows the listed price beside it.
```

- **File name:** `changes/<who>-<short-name>.md`, lower case with dashes. Each file is
  separate, so two branches never conflict.
- **Body:** one to three sentences in plain language, about what a person using Seat Tracker
  sees. No code names.
- **Database changes** (supabase/schema.sql) are noted in EXT with `where: database`, plus the
  step someone has to take ("run schema.sql in Supabase").
- **A change that touches both repos** gets one note in each repo, describing that repo's side.
  `where: both` marks it.
- **Branches never touch the version** in manifest.json or package.json.

### 3.2 Release: only the releaser, only on `main`

One person makes the releases (Store uploads). On `main`, after merging the branches:

- **EXT:** `./release.sh`
- **APP:** `npm run release`

Both commands use the same pure module, `core/changes.js` in EXT, which sync-core copies to
APP. Each command:

1. **Checks** that it is on `main` with a clean tree, and refuses otherwise.
   - It also refuses when `changes/` is empty: "nothing to release".
2. **Reads** every note. A malformed note stops the release and names the file.
3. **Picks the next version** from the current one:
   - any `feature` raises the minor number (7.17.0 → 7.18.0);
   - only `fix` notes raise the patch number (7.17.0 → 7.17.1);
   - the major number goes up only with `--major`.
4. **Writes the version** into manifest.json (EXT) or package.json (APP).
5. **Adds the version's entry** at the top of the repo's changelog file (3.3):
   - the version and the date;
   - its items, each with type, where, by and text, features first.
6. **Deletes** the released notes.
7. **Commits** "Release 7.18.0" (EXT) or "Release app 1.1.0" (APP), and tags `v7.18.0` /
   `app-v1.1.0`.
8. **EXT only:** builds seat-tracker.zip with the existing checks. Then the releaser uploads the
   zip to the Store and requires it in Updates, as today.

- **Pushing is still done by hand.** In APP, pushing `main` publishes the site.
- **`./release.sh --zip-only`** rebuilds the zip for the current version without raising it,
  for example after the Store rejects a package.

### 3.3 The changelog files

| | File | Ships in | Copied to APP? |
|---|---|---|---|
| EXT | `core/changelog.js` sets `SK.changelog = { product: 'extension', entries: [...] }` | the zip, loaded by the worker, popup and help page | **no**: not in sync-core's FILES, so the public app repo never holds it |
| APP | `src/changelog.json`, `{ product: 'app', entries: [...] }` | the built site | n/a |

- An entry has this shape:
  `{ version: '7.18.0', date: '2026-12-15', items: [{ type, where, by, text }] }`.
- **The files are written only by the release command.** Tests check their shape.

### 3.4 Version numbers

- **EXT continues from the Store.** 7.17.0 is on the Store, so the first release under these
  rules is **7.18.0**.
- **APP starts at 1.0.0.** package.json goes from 0.1.0 to 1.0.0 in the first app release,
  whatever the notes say. Settings shows "App 1.0.0".
- **Safety:** the database decides "out of date" only for requests whose X-Client-Info starts
  with `seat-tracker-extension/` (schema.sql `client_version`). The app sends supabase-js's
  default, so its own numbers never meet the extension's required version.
  - **This must stay true.** CLAUDE.md says so, and an APP test checks that supa.js doesn't send
    that prefix.

### 3.5 Forced, in four places

1. **Tests, in both repos.**
   - Every file in `changes/` parses, and the changelog file has a valid shape.
   - EXT: the changelog's newest entry is manifest.json's version, once the first release has
     been made.
   - APP: the same with package.json.
2. **A missing note fails the tests, in both repos.** When git is available, the test compares
   the branch with `main` (`git merge-base`). It fails when files outside `changes/`, docs and
   tests changed but no note was added, and the message says what to write.
   - On `main`, and where git isn't available, it is skipped.
   - It is skipped on a release commit, because there the notes are deleted.
3. **APP's publish.** deploy.yml runs `npm run release -- --check` before building. It fails
   when `changes/` still holds notes, which means someone pushed `main` without releasing. The
   site then isn't published until a release is made.
4. **CLAUDE.md, in both repos.** These rules are written there (section 7), so AI sessions on
   either PC follow them.

## 4. The changelog in the database (option B)

New table in `supabase/schema.sql` (EXT):

```
changelog (
  product   text  check (product in ('extension','app')),
  version   text,
  released  date,
  items     jsonb,          -- [{ type, where, by, text }]
  added_by  uuid default auth.uid(),
  added_at  timestamptz default now(),
  primary key (product, version)
)
```

- **Reading:** members can read it.
- **Writing:** only through an RPC, `changelog_add(p_product text, p_entries jsonb)`.
  - It is `security definer`, needs `is_member()`, and inserts only versions not already there
    (`on conflict do nothing`). Released entries never change.
- **Who saves it:**
  - the EXT worker, on start and on sign-in;
  - the APP, after sign-in.
  - Each sends its own bundled entries. The first device on a new version adds that version;
    every later call does nothing.
- **Outdated extensions:** their requests are already refused by `is_member()`, so they can't
  add anything.

## 5. What's new: where it shows

Both sides show the full list from the database, newest first. Each version is headed
"Extension 7.18.0 · 15 Dec" or "App 1.1.0 · 15 Dec".

- **Each item:** a label (**Extension**, **App**, **Both** or **Database**), the text, and
  "by Ergi".
- **"Fixed from Notes"** under a version: the shared notes marked done with that version as
  "fixed in" (section 6).
- **Filters:** All, Extension, App.
- **Offline or signed out:** the side's own bundled list still shows.

**EXT**
- The popup's **Updates** section shows the newest version and its items, with a link,
  **All changes**.
- The link opens `help/help.html#whats-new`, a new section of the help page with the full list.

**APP**
- **Settings → What's new**, a new page at `#/whats-new`.
- Settings' version line shows "App 1.1.0 · Extension 7.18.0" (the newest extension version in
  the list).

**"Updated" message, once per device**
- Each device keeps the last version it showed:
  - EXT: `chrome.storage.local ui.seenVersion`;
  - APP: localStorage.
- When the running version is newer, it shows once:
  - EXT: a line at the top of the popup, "Updated to 7.18.0 · What's new";
  - APP: a toast, "App updated to 1.1.0 · What's new".
- Opening What's new or dismissing the message records the version.
- On a first install, the version is recorded silently.

## 6. Notes (APP)

### 6.1 The button and the sheet

- **The button:** round, bottom right, just above the tab bar, on every page.
  - It is hidden while a sheet is open and on the map page.
  - It shows a count of **open notes assigned to me**, hidden when zero.
- **Tapping it** opens a sheet, Notes, at `#/notes`.

```
┌ Notes ─────────────────────────────── ✕ ┐
│  Mine · All · Bugs · Issues · Ideas · Personal │
│ ┌──────────────────────────────────────┐ │
│ │ Write a note…                        │ │
│ │ [Bug][Issue][Idea][Personal]  Assign ▾  Save │
│ └──────────────────────────────────────┘ │
│ BUG · Aldo · 12 Dec · app 1.0.0  → Ergi  │
│ Price labels overlap on small phones     │
│                     [Assign ▾] [Mark done] │
│ IDEA · Ergi · 13 Dec · app 1.0.0         │
│ Sort sections by score                   │
│                     [Assign ▾] [Mark done] │
│ Done (4) ▸                               │
└──────────────────────────────────────────┘
```

- **Filters:**
  - **Mine:** open notes assigned to me. It is the default when the count is above zero,
    otherwise **All**.
  - **All:** every note I can see.
  - **Bugs, Issues, Ideas:** by kind.
  - **Personal:** my own personal notes.
- **Order:** open notes first, newest first. **Done** is folded at the bottom.
- **Kept with each note:**
  - who wrote it and when;
  - the app version;
  - the page it was written from (the route, for example `#/event/123`). It is shown as a link
    on the note.
- **Assign:** members by their display_name (profiles), or Nobody. Personal notes can't be
  assigned.
- **Mark done:**
  - Anyone can mark a shared note done. It records who and when.
  - It offers an optional **Fixed in** choice: "Extension 7.18.0", "App 1.1.0" and so on, from
    the changelog list, or "not yet released".
  - **Reopen** undoes it.
- **Edit and delete:** only the writer, from the note's menu.

### 6.2 Table

```
notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  kind        text not null check (kind in ('bug','issue','idea','personal')),
  body        text not null check (length(btrim(body)) between 1 and 4000),
  assignee    uuid references auth.users on delete set null,
  status      text not null default 'open' check (status in ('open','done')),
  fixed_in    text,          -- 'extension 7.18.0' | 'app 1.1.0' | null
  done_by     uuid, done_at timestamptz,
  page        text, app_version text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
)
```

**Row-level security**
- **select:** `is_member() and (kind <> 'personal' or user_id = auth.uid())`. The database keeps
  Personal notes to their writer.
- **insert:** `is_member() and user_id = auth.uid()`.
- **update:** `is_member()`, plus the select condition.
- **delete:** `is_member() and user_id = auth.uid()`.

**A `before update` trigger**
- A member who isn't the writer may change only `assignee`, `status`, `fixed_in` and
  `done_by`/`done_at`.
- `done_by`/`done_at` are set from `status`.
- `assignee` must be a member, and must be null when `kind = 'personal'`. Changing a note to
  Personal clears it.
- `updated_at` is touched.

**Elsewhere**
- The table is read by the app's regular pull (src/lib/sync.js `pull`), like the other team
  tables, so a new note shows on the other phone at the next pull without a reload.
- The demo data gets a few notes.

### 6.3 What's new link

A done note with `fixed_in` is listed under that version's "Fixed from Notes" (section 5) in
both the extension and the app. Only shared kinds are listed, because the database never returns
another member's Personal notes.

## 7. Text for CLAUDE.md (both repos, same section)

```
## Versions and changes (mandatory)

- Never change the version on a branch (manifest.json in the extension, package.json in the app).
- Every change adds one note to changes/ in the repo it changes:
  changes/<who>-<short-name>.md with front matter type (feature|fix), where
  (extension|app|both|database) and by, then one to three plain sentences about what someone
  using Seat Tracker sees. Database changes are noted in the extension with where: database.
  A change in both repos gets a note in each. The tests fail without one.
- Only the releaser makes a release, on main: ./release.sh (extension) or npm run release (app).
  It picks the version from the notes (any feature: minor, only fixes: patch, --major by hand),
  writes the changelog entry, deletes the notes and commits. Never edit core/changelog.js or
  src/changelog.json by hand.
- The app's requests must never say seat-tracker-extension/ in X-Client-Info: the database
  would judge the app's version against the extension's required version.
```

The README, not CLAUDE.md, describes the Notes feature and the release steps:
- EXT README: "Releasing" and "What's new".
- APP README: "Notes", "What's new" and "Releasing the app".

## 8. Rollout, in order

1. **Merge Aldo's work into `ergi`** in both repos:
   - EXT `origin/features/aldo` (7.17.0, 11 Dec), which isn't in `ergi`;
   - APP `origin/main`, which has PR #1.
   - `ergi`'s own 7.17.0 bump (uncommitted) is dropped, so manifest.json says 7.17.0 from Aldo's
     merge.
2. **Seed the changelog files:**
   - EXT: one entry, 7.17.0, from Aldo's commit messages. Aldo checks it.
   - APP: empty.
   - Write notes for the ergi work that isn't released (listing score follow-ups, margin box,
     listed price, buy link).
3. **Build** sections 3 to 6. Their own notes go in `changes/` too.
4. **The owner runs the new schema in Supabase:** the changelog and notes tables, the RPC and
   the trigger.
5. **First releases:** EXT 7.18.0 (upload to the Store, then require it), then APP 1.0.0 (push
   `main`).

## 9. Left to the builder

These are the builder's calls; none of them changes what the feature does:
- exact styling, using the existing UI components and tokens;
- the message wording;
- how the release scripts parse front matter (no new dependency);
- where the popup line sits in the Updates section.
