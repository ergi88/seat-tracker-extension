/* ------------------------------------------------------------------
 * A venue's SQL file from its drawing (docs/plans/venue-maps.md, docs/maps.md).
 *
 * supabase/maps/<id>.json is the drawing, as core/maps.js stores it.
 * supabase/maps/<id>.sql is what gets pasted in the Supabase SQL editor:
 * this script writes its drawing block (between the ">>> drawing" and
 * "<<< drawing" lines), and the rest of the file, the venue with its
 * sections, names and layouts, is written by hand below it.
 *
 *   node scripts/map-sql.mjs <id>          check <id>.json, write its block
 *   node scripts/map-sql.mjs --all [file]  every venue, then all of them in one
 *                                          file to paste once (default: the
 *                                          system's temp folder)
 *   node scripts/map-sql.mjs --check       fail when a block is not its JSON's
 *
 * A drawing that fails SK.maps.check is refused, so a broken map never
 * reaches the database (whose venue_maps_check would refuse it too).
 * ------------------------------------------------------------------ */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/maps.js'));

export const DIR = path.join(ROOT, 'supabase/maps');
export const ID = /^[a-z0-9][a-z0-9-]*$/;
const BIG = 200 * 1024;                     // a phone's paste gets slow past this
const OPEN = '-- >>> drawing';
const CLOSE = '-- <<< drawing';

export const ids = () => fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();

export function readDrawing(id) {
  if (!ID.test(id)) throw new Error(`"${id}" is not a venue id (small letters, digits and dashes)`);
  const file = path.join(DIR, `${id}.json`);
  if (!fs.existsSync(file)) throw new Error(`no ${path.relative(ROOT, file)}`);
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const problems = SK.maps.check(d);
  if (d.id !== id) problems.unshift(`its id is "${d.id}", not "${id}"`);
  if (problems.length) throw new Error(`${id}.json can't be drawn:\n  - ${problems.join('\n  - ')}`);
  return d;
}

/* the block: the file's header and the drawing, put in or replaced only when it changed */
export function block(d) {
  const json = JSON.stringify(d);
  if (json.includes('$map$') || String(d.name || '').includes('$n$')) throw new Error(`${d.id}: the drawing holds a "$map$" or "$n$"`);
  return [
    OPEN + ` (scripts/map-sql.mjs writes this block from ${d.id}.json: change the JSON, not this)`,
    '-- ====================================================================',
    `-- Seat Tracker · venue map: ${d.name || d.id}   (supabase/maps/${d.id}.sql)`,
    '-- Paste in the Supabase SQL editor, after schema.sql. Safe to run again:',
    '-- the drawing is replaced only when it changed, and the venue below only',
    '-- filled where it is empty. docs/maps.md says how this file is made.',
    '-- ====================================================================',
    'insert into public.venue_maps (id, name, drawing)',
    `values ('${d.id}', $n$${d.name || ''}$n$, $map$${json}$map$::jsonb)`,
    'on conflict (id) do update set name = excluded.name, drawing = excluded.drawing',
    ' where public.venue_maps.drawing is distinct from excluded.drawing or public.venue_maps.name is distinct from excluded.name;',
    CLOSE
  ].join('\n');
}

/* the file's text with its block as the JSON says */
export function fileText(id) {
  const d = readDrawing(id);
  const file = path.join(DIR, `${id}.sql`);
  const had = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
  const a = had.indexOf(OPEN), z = had.indexOf(CLOSE);
  const rest = a >= 0 && z > a ? had.slice(z + CLOSE.length).replace(/^\n+/, '') : had.replace(/^\n+/, '')
    || '-- ------------------------------------------------------------ the venue\n-- (write the venue here: docs/maps.md, "The venue\'s part")\n';
  return `${block(d)}\n\n${rest}`;
}

function write(id) {
  const text = fileText(id);
  fs.writeFileSync(path.join(DIR, `${id}.sql`), text);
  const kb = Buffer.byteLength(text) / 1024;
  console.log(`supabase/maps/${id}.sql  ${kb.toFixed(1)} KB${kb * 1024 > BIG ? '  (big for a phone paste: copy it from the file view)' : ''}`);
  return text;
}

function main(argv) {
  if (argv.includes('--check')) {
    const stale = ids().filter(id => {
      const file = path.join(DIR, `${id}.sql`);
      return !fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== fileText(id);
    });
    if (stale.length) { console.error(`Not in step with their JSON (run node scripts/map-sql.mjs <id>): ${stale.join(', ')}`); process.exit(1); }
    console.log(`All ${ids().length} venue files are in step with their drawings.`);
    return;
  }
  if (argv[0] === '--all') {
    const out = argv[1] || path.join(os.tmpdir(), 'seat-tracker-venue-maps.sql');
    const all = ids().map(write);
    fs.writeFileSync(out, all.join('\n\n'));
    console.log(`\nAll ${all.length} venues in one file: ${out}`);
    return;
  }
  if (!argv[0]) { console.error('node scripts/map-sql.mjs <id> | --all [file] | --check'); process.exit(1); }
  write(argv[0]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
