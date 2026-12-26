# Scan PC per event — implementation plan

Status: **approved by the owner on 2026-12-17; built (steps 1–7), uncommitted; roll out per §6.** Target: ext **7.18.0** / core **3.10.0**.
- 2026-12-17, step 1 done (uncommitted): `supabase/schema.sql` adds `devices.scan` and
  `clear_device_picks()` + the `devices_clear_picks` trigger. Built slightly wider than T5: taking a PC
  off clears **every** task pick in `extra.device` that names it, not only `listScan` (P19 "clears its
  picks"). `tests/db/schema.test.mjs` has a new section with 11 checks; the whole DB suite passes.
- 2026-12-17, step 2 done (uncommitted): `core/listscan.js` adds `TASK`, `OFFLINE_MS`, `PICKABLE_MS`,
  `PC_WHY`, `pcName`, `deviceOf`, `deviceValue`, `canScan`, `runnerOf`, `split`, `byDue` (plan's order,
  now shared), `pickable`, `pickLabel`, `runnerText` and `assignedCounts`. `core/settings.js` adds
  `scanTakeover` ("Scan PC offline") and `scanFailedPc` ("Scheduled scan failed"). Beyond T2: the StubHub
  state carries `site: false` when StubHub itself is off on that PC, so the texts can say "StubHub off"
  rather than "listing scans off". A PC whose row has no state (`{}`, before 7.18.0) reads as `old`
  ("needs 7.18.0") and counts as unable to scan. 7 new tests in `tests/listscan.test.js`; 585 unit tests pass.
  The core version stays 3.9.0 until step 6.
- 2026-12-17, step 3 done (uncommitted): `bg/listscan.js` (`stateHere`, `devicesNow`, the split tick,
  the minimized window, `alertTakeover` / `alertFailed`, `job.viaLease` / `job.runner` / `job.windowId`,
  status `pc` / `pcs` / `runner`), `bg/remote.js` (heartbeat `scan`, `fetchDevices` maps it),
  `bg/events.js` `setEventScanDevice`, `background.js` (heartbeat with `ListScan.stateHere`, the
  `setEventScanDevice` handler, devices `scanWhy` + `assigned`). Tests: 9 in `tests/listscan-worker.test.js`,
  1 in `tests/worker.test.js`; 595 unit tests pass. Decisions and details from building it:
  - **Owner, 2026-12-17:** tapping either alert opens the due viagogo / StubHub page with an "Open on …"
    button, like "Not scanned lately". The extension doesn't know the app's address.
  - If the database has no `devices.scan` yet (schema.sql not rerun), the heartbeat is sent again
    without it, so the PC never looks offline to the team.
  - A failure streak (T4) ends when a scan of that page is stored on this PC, by schedule or by hand.
    A tab someone closed or navigated away from is not counted as a failure of the PC.
  - A takeover's own failure doesn't alert. Only scans on the picked PC do.
  - Every PC with its switch on now reads the due list on each tick, even when another PC holds the
    site lease, because its own picked events may be due. The team's marks are still read at most
    every 5 minutes.
  - Fixed on the way: `getLog` dropped `waiting`, so the status never showed "no Chrome window is open".
- 2026-12-17, step 4 done (uncommitted): `ui.scanPcSelect` (`ui/components.js`), used by the popup's ⋯ menu
  (`lsMenu`: `lsPcs`, `lsSetPc`) and the drawer's Auto scans box (`setScanPc`, `.dr-auto-pc`). The popup's
  event line adds "· on Home laptop", or the takeover as a warning. Its Listing scans box adds
  "Picked PCs: Home laptop (1 event)", one warning line per taken-over event, and "This PC: picked for N
  events, but it doesn't take part…" when its switch is off. `buildState` events carry `scanDevice`;
  devices carry `scan`. The drawer shows no status line (P22); the select's labels say online, offline or
  why it can't scan. In the popup, this PC's own label comes from its device row, which can be up to
  2 minutes old. The drawer's comes from the worker, so it is current. Browser tests: `popup.mjs` +4
  checks, `viagogo-event.mjs` +4; both pass, and so do `stubhub-event.mjs` and the 595 unit tests.
- 2026-12-17, before step 5, with the owner's OK: the app had been synced from the extension's `origin/main`,
  which holds 4 commits by ergi that local `features/aldo` lacked (listing score follow-ups; What's new and
  release notes: `core/changes.js`, `core/whatsnew.js`, `changes/`, the changelog). Syncing from the
  branch would have rolled those back in the app, and the first try was undone. The work in progress was
  stashed, `features/aldo` fast-forwarded to `origin/main` (no commit made), and the work re-applied. Two
  conflicts were both additions, and both sides were kept: `background.js` (heartbeat + `publishChangelog`)
  and `tests/db/schema.test.mjs` (changelog/notes checks + Sphere + scan PC). Unit, DB and the three
  browser suites pass. `main`'s new rule ("a branch that changes code adds a note" in `changes/`) fails
  in both repos until step 6 adds the notes. The manifest version must change through `./release.sh` only.
- 2026-12-17, step 5 done (uncommitted, seat-tracker-app): `sync-core` (only `core-listscan.js` and
  `core-settings.js` changed; LF hashes checked three ways). `toDevice` reads `scan`; `buildView`: devices
  gain `scanWhy` + `assigned`, `ev.listScan` gains `device`, `pc`, `pcs`. `actions.js`
  `setEventScanDevice`; Event page "Which PC scans" select + "Scans run on Office PC" or the takeover as a
  warning; Settings → PCs: "picked to scan N events · can run listing scans now" or why not. Demo: Albania
  vs Serbia picked on the Office PC, with each PC's scan state. Only one demo event has a platform page, so
  the takeover is covered by the tests, not the demo. 5 tests in `tests/listscan.test.js`; 298 of 299 pass
  (the `changes/` note). The build passes, and the demo Event and Settings pages were rendered in headless Chrome.
- 2026-12-17, step 6 done (uncommitted, both repos): notes signed Aldo, `changes/aldo-scan-pc-per-event.md`
  (where: both, in each repo) and `changes/aldo-scan-pc-database.md` (extension, where: database). README
  (Scheduled listing scans, Settings → Account, popup Listing scans, file and docs lists), NOTIFICATIONS.md
  (2 rows, who gets them, 2 sections), `core/help.js` (Scan PC of an event, 2 notifications, Devices, Auto
  scans, Scheduled listing scans), the app README (Settings → PCs, Automatic scans, On a schedule, writes).
  `core/config.js` 3.10.0, synced to the app; `manifest.json` stays 7.17.0 (release.sh sets 7.18.0 from the notes).
- 2026-12-17, step 7 done: extension 633/633 unit, the DB suite (schema.sql run twice), all 10 browser suites;
  the app 299/299 tests, the build, `sync-core --check` and the 28 hashes against the extension's files (LF).
  Both repos read `devices` with `select=*`, so `scan` arrives; the app diff holds no secret, email or schema.
## 1. Goal

An event's scheduled listing scans (viagogo and StubHub) run on **one PC the team picks for that event**,
for example the always-on home laptop. When a scan is due, that PC opens the page in a background tab
(or a minimized window), scans it, stores the scan and closes the tab, with nobody clicking anything.
If that PC can't do it, the PCs that take part in team scans step in, and the PC's owner is told.

Today (7.17.0) the scheduler in `bg/listscan.js` already opens, scans, stores and closes. Any PC that
wins the site's team lease (`listscan:viagogo`, `listscan:stubhub`) runs it. You can't choose which
PC scans which event. This plan adds that choice.

## 2. Decisions (owner, 2026-12-17)

| # | Decision |
|---|---|
| P1 | **Picked PC first, team fallback.** An event with a picked PC is scanned only by that PC while it is available. Events with no pick keep today's lease behaviour. |
| P2 | **Takeover when offline:** the scan is due and the picked PC has not been seen for **15 minutes**. Then the lease PCs scan it. |
| P3 | **One pick per event, team-wide.** Stored with the event, like the interval and scope. Any member can change it. |
| P4 | **No default PC.** An event gets a PC only when someone picks one. |
| P5 | **Any team PC** seen in the last 30 days can be picked (any member's). |
| P6 | **Its switch must be on.** A picked PC whose "Take part in scheduled listing scans" switch is off does nothing for it. It counts as unavailable, and the picker warns about it. |
| P7 | **One PC for both platforms.** If StubHub is off (or paused) on that PC, only the event's StubHub page falls back to the lease PCs. |
| P8 | **Pull, not push.** The picked PC's own 30 s tick sees "this due event is mine" from the synced events. No message is sent. |
| P9 | **The PC's scan state is on the `devices` row.** The heartbeat (every 30 s) writes it: the switches, StubHub on, robot-check pauses. |
| P10 | **Online but unable to scan** (switch off, StubHub off for a StubHub page, robot-check pause): the lease PCs take the scan **as soon as it is due**, with no 15-minute wait. |
| P11 | **The PC is picked in three places:** the app's Event page (Automatic scans), the popup's event ⋯ menu, and the drawer's Auto scans box. |
| P12 | **Politeness is per PC.** Each PC runs one scan at a time with 60–120 s gaps per site. A picked PC does not need the site lease, so two PCs may scan the same site at once. |
| P13 | **D35 stays.** A page is opened only after someone has scanned it by hand once. The picker says "scan once by hand to start" until then. |
| P14 | **No Chrome window open:** a **minimized window** is opened for the tab and closed afterwards. This applies to **every scheduled scan**, picked or lease. |
| P15 | **The Scan reminder stays as it is.** |
| P16 | **New alert "Scan PC offline":** the lease PCs took over an event. Sent to the **picked PC's owner** (`devices.user_id`), **once per outage per event**. It fires again only after the picked PC has been available again. |
| P17 | **New alert "Scheduled scan failed":** a scan on the picked PC failed. Sent to the PC's owner, **once per failure streak per event**: nothing more until a scan of it is stored again. A robot-check pause gives one alert. |
| P18 | Both alerts are on for desktop and phone by default, phone priority 3, and can be switched off like the others. |
| P19 | **Removing a PC** (Settings → Account ×, or "not seen for 30 days") **clears its picks**. Those events go back to the team. If it comes back, it is not picked again. |
| P20 | **Order on a picked PC that also holds a site lease:** one queue, most overdue first. |
| P21 | **Listing scans only for now, stored task-ready:** `events.extra.device = { listScan: "<device id>" }`, so later tasks can get their own PC without a migration. |
| P22 | **Status shown in:** the app's Event page, the popup's event line and Listing scans section, and the app's Settings device list (events per PC, can it scan now). |
| P23 | **Version 7.18.0 / 3.10.0**, on top of the pushed 7.17.0 / 3.9.0. |

## 3. Technical choices (proposed, part of the approval)

- **T1. Who scans** is one pure function in `core/listscan.js` that the scheduler, the popup and the app all use:
  `runnerOf(ev, market, devices, now)` returns `{ mode: 'team' | 'picked' | 'takeover', deviceId, why, since }`.
  - no pick, or the picked id is not in the device list → `team`
  - picked PC last seen more than 15 min ago → `takeover`, why `offline`, since = its `lastSeen`
  - picked PC's `scan[market]` is off, StubHub off, or paused → `takeover`, why `off` / `stubhub-off` / `paused`, since = `scan[market].since`
  - otherwise → `picked`
- **T2. `devices.scan jsonb`** (new column, default `{}`), written by every heartbeat:
  `{ viagogo: { on, pausedUntil, since }, stubhub: { on, pausedUntil, since } }`.
  `since` is when the current can't-scan state began, tracked on the PC in `chrome.storage.local`.
  Old PCs leave it `{}`, which counts as "can't scan". Once 7.18.0 is required, every PC writes it.
- **T3. Once per outage (P16)** uses the existing team-wide send-once claim
  `Remote.markHandled('once:takeover:<deviceId>:<eventKey>:<since>', ownerId)`, the same as "Not scanned lately".
  A new outage has a new `since`, so it alerts again. **No new table.**
- **T4. Once per failure streak (P17)** is tracked on the picked PC itself (`log.events[k].failAlerted`, in
  `chrome.storage.local "listScan"`). It is cleared when that page's next scan is stored.
- **T5. Clearing picks (P19)** is a DB trigger, `after delete on devices`. It removes `extra.device.listScan`
  (and an empty `extra.device`) from every event that names the PC. It works for both the extension and the app.
- **T6. The scheduler tick, per site:** queue = due items (`plan()` as today, D35 kept).
  `mine` = runner `picked` and this PC. `team` = runner `team` or `takeover`.
  If `team` is not empty and this PC can claim the site lease, it runs `mine ∪ team`. Otherwise it runs only `mine`.
  Either way, most overdue first (P20). The event lease (`vgscan:<id>` / `shscan:<id>`) is still held while
  scanning, so a hand scan on another PC never collides. `watch()` renews the site lease only for a job
  taken under it (`job.viaLease`). A PC with its switch off runs nothing (P6), as today.
- **T7. Minimized window (P14):** `chrome.windows.create({ url, state: 'minimized', focused: false })`,
  with `job.windowId`. `finish()` closes that window instead of the tab. If that fails, it falls back to
  today's "no window" wait. Risk: Chrome may throttle a minimized window like a background tab. The spike
  (T11/T12) showed both sites still load there.
- **T8. Writing the pick:** `setEventScanDevice(key, deviceId | null)` in `bg/events.js` (HANDLER in
  background.js) and in the app's `actions.js`. Both write `events.extra` the same way `setEventListScan`
  does, and refuse an id that isn't a team PC seen in the last 30 days.

## 4. The four sides

**Database: `supabase/schema.sql` + `tests/db/schema.test.mjs`**
- `alter table public.devices add column if not exists scan jsonb not null default '{}'::jsonb`
- the trigger function `clear_device_picks()` + trigger `devices_clear_picks` (T5)
- tests: the column, the trigger clears only that PC's picks, other `extra` keys are kept, RLS unchanged

**Extension**
- `core/listscan.js`: `TASK`, `deviceOf(ev)`, `deviceValue(extra, id)`, `OFFLINE_MS`, `canScan(device, market, now)`,
  `runnerOf` (T1), `split(items, events, devices, meId, now)` (T6, pure), `runnerText(...)` for the status lines.
  `tests/listscan.test.js`.
- `core/settings.js`: two notification types, `scanTakeover` ("Scan PC offline") and `scanFailedPc`
  ("Scheduled scan failed"), priority 3, desktop + phone on (P18).
- `bg/remote.js`: `heartbeat(device, userId, scan)`, and `fetchDevices` maps `scan`.
- `background.js`: the heartbeat passes this PC's scan state (from `ListScan.stateHere()`). The HANDLER is
  `setEventScanDevice`. `buildState` devices gain `scan`, `canScan`, and `assigned` (the count of events).
- `bg/events.js`: `setEventScanDevice` (T8).
- `bg/listscan.js`: `stateHere()` (switches, StubHub, pauses, `since`), the split tick (T6), the minimized
  window (T7), the takeover alert (T3) when it starts a `takeover` item, the failure alert (T4) in `finish()`,
  `status()` events gain `runner`. `tests/listscan-worker.test.js`.
- `ui/components.js`: `ui.scanPcSelect` (None – team PCs / each PC: name · owner · online or offline ·
  ⚠ "listing scans off"), used by the popup and the drawer.
- `popup/popup.js`: the event ⋯ menu's "Scan PC" select; the event line "listings every 3 h · on Home laptop"
  or "Home laptop offline since 14:02 · team PCs scanning"; the Listing scans section lists picked PCs and
  takeovers.
- `content/sites/viagogo-event.js`: the Auto scans box gets the select (P11; no status line, per P22).
- Browser tests: `tests/browser/popup.mjs`, `tests/browser/viagogo-event.mjs` (the select is there and saves).

**App (`../seat-tracker-app`, under its own CLAUDE.md and graphify rules)**
- `npm run sync-core` (`SK_EXTENSION=../seat-tracker-extension`): core-listscan, core-settings.
- `src/lib/shapes.js` `toDevice`: `scan`. `src/lib/model.js`: `ev.listScan.device`, `ev.listScan.runner`;
  devices gain `canScan` and `assigned`.
- `src/lib/actions.js`: `setEventScanDevice` (T8). `tests/boundary.test.js`: still never writes `devices`.
- `src/routes/Event.svelte`: a "Scan PC" select in Automatic scans, plus the status line.
- `src/routes/Settings.svelte`: device list shows "3 events · can scan now" or "listing scans off".
- `src/lib/demo.js`: one picked event, one PC in takeover. App tests + `npm run build`.

**Docs**
- Extension: this plan as `docs/plans/scan-devices.md`, README (Listing scans + Device management),
  NOTIFICATIONS.md (2 rows + a section), `core/help.js`, the release note in `changes/`, `manifest.json` 7.18.0, core 3.10.0.
- App: README (Event page, Settings).

## 5. Build steps (the owner OKs each one before it starts)

1. Schema + DB tests.
2. Core (`core/listscan.js`, `core/settings.js`) + unit tests.
3. Service worker (heartbeat, pick, split tick, minimized window, alerts, status) + worker tests.
4. Popup + drawer + browser tests.
5. App (sync-core, lib, Event, Settings, demo, tests, build).
6. Docs, help, release notes, version 7.18.0 / 3.10.0 in both repos.
7. Verify both repos: `node --test tests/*.test.js`, the DB and browser tests, app `npm test` + build,
   shared copies diffed with CR stripped.

## 6. Rollout

1. Run `supabase/schema.sql` in Supabase (column + trigger; harmless to 7.17.0).
2. Deploy the app.
3. Publish 7.18.0 to the Store, then **Require 7.18.0**. Until every PC runs it, a 7.17.0 PC that holds a
   site lease ignores picks and may scan a picked event too. That's harmless (one extra stored scan), but
   the pick isn't exclusive until then.
4. On the always-on PC: make sure "Take part in scheduled listing scans" is on, give it a clear name,
   then pick it on the events.

## 7. Risks

- A cached old app (or 7.17.0 popup) that rewrites `events.extra` keeps `device` (both copy `extra` whole), so
  the pick survives. Checked in steps 3 and 5.
- A minimized window may be throttled harder than a background tab on some PCs (battery saver). The failure
  alert (P17) makes that visible.
- Several picked PCs can hit viagogo at once (P12). Each PC is still paced and has its own browser.
