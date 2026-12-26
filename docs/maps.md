# Venue maps: how a venue gets into Seat Tracker

Since 2026-12-23 ([plans/venue-maps.md](plans/venue-maps.md)) a venue's map is data in Supabase, not
code in the app. Adding a venue needs **no Chrome Web Store release and no app deploy**. You paste one SQL
file into the Supabase SQL editor, and the app shows the map at its next sync. This guide is for whoever
makes that file: Claude on a PC, Claude on a phone (the `/add-venue` skill), or a person.

## The files

Each venue has two files in `supabase/maps/`:

| File | What it is | Written by |
|---|---|---|
| `<id>.json` | The drawing ([format below](#the-drawing)), one line of JSON | `scripts/seatsio-map.mjs` or by hand |
| `<id>.sql` | What gets pasted: the drawing block, then the venue's part | `scripts/map-sql.mjs` (the block), by hand (the rest) |

- `<id>` uses small letters, digits and dashes. Use the hall, plus its city when the name alone isn't
  clear: `tonhalle-duesseldorf`, `the-o2`.
- After any change to the JSON, run `node scripts/map-sql.mjs <id>`. It checks the drawing with
  `SK.maps.check` (the same rules as the database's `venue_maps_check`) and rewrites the block.
  `tests/maps.test.js` fails if a block is out of step with its JSON.
- To set up an empty database, run `node scripts/map-sql.mjs --all <file>`: every venue in one file, to
  paste once after `schema.sql`.

## Reading the event

- **posttick (seats.io):** the event page sits behind Cloudflare's bot check, so no script, Claude's
  included, can read it. Never disguise a script as a browser to get past it. A team PC reads it in
  Chrome instead:
  ```
  SK_CMD_TOPIC=… SK_NTFY_TOPIC=… node scripts/ask-pc.mjs "<link>"
  ```
  This sends the phone command `track <link> ref=<id>` ([COMMANDS.md](../COMMANDS.md#track)). The PC
  holding the commands lease tracks the event, reads its page and answers on your ntfy topic with the
  page's facts: the seats.io keys, prices, currency, start and hall. The script saves them to a file.
  - The two topics are in the popup, under Settings → Phone. Give them to a cloud session as
    environment secrets, never in a file.
  - It needs one team PC online with Chrome open.
  - Everything else comes from seats.io, which answers scripts.
- `node scripts/site-check.mjs "<link>" --facts <file>` reads the event with the extension's own adapter
  and its scan. It prints the sectors, their codes, the price categories and each sector's free seats by
  price, which are the numbers a PC's scan will show.
- **eBileta and eFinity:** `site-check.mjs "<link>"` works without facts if the site answers scripts.
  If it gets an HTTP 403, use `ask-pc.mjs` as for posttick.
- **viagogo and StubHub** refuse scripts. They're read on a PC, in the browser.

## The drawing

The format comes from `core/maps.js`, which the app also uses:

```
{ id, name, names: [...], sites: [...], viewBox: [x, y, w, h], outline: "M … Z",
  pitch: { x, y, w, h }  |  stage: { x, y, w, h, label } | { points, label, lx, ly } | [stage, …],
  texts: [{ x, y, text, size, rotate }],
  sections: [{ code, shape: "rect", x, y, w, h, label, stand }
           | { code, shape: "poly", points: [[x, y], …], label, stand }
           | { code, shape: "grid", x, y, w, h, cols, rows, cells: [n, …], label }],
  offMap: [code, …],
  covered: { source, flags } }
```

- **`names`**: the venue as the sites write it ("Tonhalle Düsseldorf"). A few sectors plus the name are
  enough to find the drawing.
- **`sites`**: the ticket sites that sell this venue. Use `[]` for the team's own events only
  (Wembley, Sphere, The O2). An "A1" on another site is another hall.
- **`label`**: `{ x, y, size, rotate, bx, by, text }`.
  - `bx`/`by` set where the badge (the free count) goes. Every turned label needs them.
  - `text` is a shorter name to write than the code ("3A Podium").
- **`offMap`**: sectors the site sells that have no place on the drawing (VIP, SKYBOX, MEDIA).
- **`covered`**: sectors drawn inside another section, such as Senidah's "BARSKI STO n" inside the Bar
  Table grid.
- A **grid**'s `cells` hold the table number of each cell, row by row (`cells[row * cols + col]`).

### Section codes, by site

A section's `code` must be the **sector code the extension stores**. If it isn't, nothing lines up.

- **posttick:** the seats.io section label, with only a leading "Block " dropped (`shortSec`).
  - Odd spellings stay exactly as posttick writes them: "3 . Par kett C links".
  - Pieces of one section drawn under one name are **one** sector, so draw them as one outline.
- **eBileta:** the sector code as eBileta writes it ("E106", "V VIP").
- **eFinity:** the sector name ("A TRIBINE", "FAN PIT LEVO"). The bar tables are one grid.
- **StubHub and viagogo:** the block number for numbered blocks ("Lower 101" → `101`), `FS` for floor
  standing, `GA` for general admission, else the platform's name ("Deck 106"). See
  [plans/sector-short-names.md](plans/sector-short-names.md).

`node scripts/site-check.mjs` prints the codes the extension makes. Copy them from there.

## The venue's part (in `<id>.sql`, under the block)

The venue's part must be **safe to run again**, and must **only fill what's empty**: what the team set
is never changed. For a new venue:

```sql
-- the venue: made once (venue_seeds), unless the team already has it under a name it goes by
update public.venues set map_id = '<id>'
 where id = public.match_venue('<Name as the site writes it>') and map_id = '';
insert into public.venues (id, name, city, country, tz, kind, aliases, map_id, sections)
select * from (values
  ('<id>', '<Name>', '<City>', '<CC>', '<Area/City>', '<stadium|arena|theatre|club|other>',
   array['<Name as the site writes it>'], '<id>',
   '[{"code":"A","name":"","stand":"Floor"}, …]'::jsonb)
) v (id, name, city, country, tz, kind, aliases, map_id, sections)
 where not exists (select 1 from public.venue_seeds s where s.id = v.id)
   and public.match_venue('<Name as the site writes it>') is null
on conflict do nothing;
insert into public.venue_seeds (id) values ('<id>') on conflict do nothing;
```

- `country` is the ISO code (`DE`), `tz` the IANA zone (`Europe/Berlin`).
- `sections` lists every code, in the venue's order, each with its `stand`.
- When StubHub or viagogo also sell the venue, add their section names (`section_names`) and layouts
  (`platform_layouts`), as `the-o2.sql` and `wembley.sql` do. A PC on those pages writes them as well.
- `venue_seeds` remembers that a file made this venue, so a venue the team deleted on purpose is never
  brought back. To have it made again, delete its row from `venue_seeds`.

## Checklist

1. Every sector `site-check.mjs` lists is a section, sits in `offMap`, or matches `covered`.
2. `node scripts/map-sql.mjs <id>` passes.
3. `tests/maps.test.js` has a test for the venue:
   - every sector is drawn exactly once;
   - `match()` finds the drawing from the event's sectors;
   - it's never taken for another hall;
   - labels and badges sit inside their sections.

   Then `node --test tests/*.test.js` passes.
4. If the database test can run (it needs PGlite), `node tests/db/schema.test.mjs` passes. It runs every
   `supabase/maps/*.sql`.
5. Add a change note: `changes/<who>-<id>-venue.md` (`type: feature`, `where: database`).
6. Paste `<id>.sql` in the Supabase SQL editor. The map shows in the app at its next sync.

A drawing added straight in the database, without this repo, goes back into git with
`node scripts/map-pull.mjs`.
