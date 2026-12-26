---
name: add-venue
description: Add a new event's venue to Seat Tracker from a link, from a phone with no browser — a team PC reads the event page through the track phone command, then the extension's own site reader runs here, count its free seats as a PC would, draw its map into supabase/maps/, and hand over one SQL file to paste into Supabase. Use when the user gives a ticket-site event link (posttick.com and other supported sites) and wants Seat Tracker to recognise, count and map it, for example "/add-venue <link>", "add this event", "make the map for this venue".
---

# Add a venue from an event link

Seat Tracker is a browser extension, in this repo. It counts the free seats (the dots) on ticket-site
event pages, such as posttick's seats.io maps, for a ticket-resale team. Its phone app draws each
venue's map. Since the venue-maps change (docs/plans/venue-maps.md), a venue's map, sections and names
are **data in Supabase**. Adding one needs no Chrome Web Store release and no app deploy, only one SQL
file that the user pastes into the Supabase SQL editor.

You may be running on a phone, in a cloud session with only this repo:
- There is no browser and no extension here. A team PC with Chrome open reads the event page for you
  (step 2).
- You can't look at the page as a person sees it.
- Everything you know about the event comes from the scripts below, which run the extension's own code
  in Node.

The user gives the link as the argument. Strip tracking query strings (`?_gl=...`, `utm_...`): the
site's own URL rule ignores them.

## Rules that always apply

- Follow this repo's `CLAUDE.md`. Graph first: run `graphify query`/`explain`. If graphify isn't
  installed in this session, read `graphify-out/wiki/index.md`. Fall back to Grep and Read only after
  that.
- Never change `manifest.json`'s version, and never edit `core/changelog.js`.
- Every change adds one note: `changes/<who>-<venue-id>-venue.md`, with front matter `type: feature`,
  `where: database` and `by: <who>`, then one to three plain sentences about what a Seat Tracker user
  sees. `<who>` is `git config user.name`.
- Never commit, branch or push unless the user asks. If they ask you to keep the work, commit to a
  branch, not to main.
- Store and show every time on the 24-hour clock.
- The app repo (`../seat-tracker-app`) is usually **not** here. A venue added this way needs nothing in
  it. If you find the app needs a code change, stop and say so; don't guess at it.

## Steps

### 1. Learn how this site is read
Read `docs/maps.md`, the authoring guide (format, code rules, checklist). Then read the README section
for the site, and `sites/<site>.js` with its tests. For posttick, also read the README's "Posttick …"
known-issue notes and the venue memory notes they mention.

Compare the new event with the ones already supported: same organiser, same hall, floors, odd
categories, a new URL shape?

### 2. Read the event the way a PC will
posttick's event page sits behind Cloudflare's bot check, so no script can read it, yours included.
**Never disguise a request as a browser to get past it.** Ask a team PC to read the page instead:
```
node scripts/ask-pc.mjs "<link>"
```
This needs `SK_CMD_TOPIC` and `SK_NTFY_TOPIC` (the user's shortcuts and ntfy topics) in the environment.
- If they're missing, ask the user to add them as this environment's secrets. Never write them into a
  file.
- The script sends the phone command `track <link>`. A team PC with Chrome open tracks the event and
  answers with the page's facts, which the script saves to a file. That also means the event is tracked.
- If no PC answers within 4 minutes, say so and stop. Someone has to open Chrome on a team PC, or track
  the link there and run the script again.

Then read seats.io with the extension's own reader:
```
node scripts/site-check.mjs "<link>" --facts <the file ask-pc saved>
```
It prints the title, the start (24h), the hall the page names, the currency, the price list and every
sector with its free seats and price. These are the numbers a PC's scan will show. eBileta and eFinity
may work without `--facts`. Try it, and use `ask-pc.mjs` if the site answers 403.

Check them:
- Free seats are only seats in a category the page has a price for (posttick's rule).
- Re-priced seats take this event's category.
- The hall is the page's own (`venueOnPage`), not the city in the title.
- Every sector code is what the site's `shortSec`/naming makes of it.

If the script fails or a number looks wrong, the extension needs a code fix (step 6). Don't draw a map
over a wrong reading.

viagogo and StubHub refuse scripts and have no `track` command. Say that this site can't be read from a
phone and stop. Tell the user it needs the PC flow, with Claude in Chrome.

### 3. Is the venue new?
Look in `supabase/maps/*.json` (`names`, `sites`) and `supabase/maps/*.sql` for the hall.
- **Known venue, same sections:** nothing to draw. Go to step 5 and say the event already maps.
- **Known venue, sectors the drawing lacks:** add them to the drawing or to its `offMap`.
- **New venue:** draw it (step 4).

Pick the venue id in kebab case: the hall plus the city when the name alone is unclear
(`tonhalle-duesseldorf`).

### 4. Draw the map
For a seats.io site (posttick):
```
node scripts/seatsio-map.mjs "<link>" <venue-id> --facts <the same file>
```
It writes `supabase/maps/<venue-id>.json` from the chart's own outlines, seats, stage and floors.
Then improve it by hand, following `docs/maps.md`:
- give `name`, `names` (the hall exactly as the page writes it) and `sites`;
- give each section its `stand`;
- add short `label.text` where codes are long;
- give turned labels their own `bx`/`by`;
- add `offMap` for sectors with no place on the drawing.

For a site with no outlines in its data, draw from what the user can send, such as a screenshot of the
site's map. Say plainly that the drawing is approximate.

### 5. Write the venue's SQL file and check it
Write the hand part of `supabase/maps/<venue-id>.sql`, using the newest file in `supabase/maps/` as
the pattern:
- the venue (city, ISO country, IANA time zone, kind, aliases, `map_id`);
- its sections with stands;
- section names other platforms use;
- layouts, if known.

It must only fill what is empty, so running it twice changes nothing. Then:
```
node scripts/map-sql.mjs <venue-id>
node --test tests/maps.test.js tests/<site>.test.js
```
`map-sql.mjs` writes the drawing block at the top of the file and refuses a drawing that fails
`SK.maps.check`. Add a test for this venue to `tests/maps.test.js`: the event's sectors map onto the
drawing and `match()` finds it. Every test must pass.

If the database test can run in this session (`tests/db/`, which needs Postgres), run it as well.
Otherwise say it was not run.

### 6. Only when the extension itself must change
Sometimes reading the event needed new code: a new URL shape, a new seats.io format, a rule like "a seat
with no priced category isn't free", or a hall-matching rule. In that case:
- make the smallest change in `sites/`, `core/` or `bg/`;
- add tests for it;
- update the README's notes for the site;
- add a `type: fix` or `type: feature` note with `where: extension`.

Then **tell the user clearly**: PCs only read this event correctly after the releaser publishes a new
version to the Chrome Web Store. The map and venue can still be pasted now.

### 7. Hand over
Finish with a short message that has:
- the event's free seats by sector, from step 2 (a compact table);
- what you drew or changed, and anything approximate;
- **the full contents of `supabase/maps/<venue-id>.sql`** in one code block, ready to copy, or, if it's
  very long, its path and size, with the advice to copy it from the file view;
- what the user does next:
  1. paste it into the Supabase SQL editor and run it;
  2. the app shows the map at its next sync, with no deploy needed;
  3. the event is already tracked, since step 2's `track` command did it, so PCs scan it from now on;
  4. if step 6 changed code, wait for the Store release.

If the session has no repo at all, still follow `docs/maps.md` from GitHub if you can read it. Tell the
user to run `node scripts/map-pull.mjs` on a PC later, so the drawing gets into git.
