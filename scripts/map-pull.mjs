/* ------------------------------------------------------------------
 * Drawings from the database back into supabase/maps/ (docs/plans/venue-maps.md
 * §4a): a map added straight in Supabase, from a session with no repo, gets
 * its JSON file and the drawing block of its SQL file, so git keeps it.
 *
 *   node scripts/map-pull.mjs <file>     the answer of this query in the SQL editor,
 *                                        its one cell copied into <file> (or - for stdin):
 *       select jsonb_agg(jsonb_build_object('id', id, 'drawing', drawing) order by id) from public.venue_maps;
 *   node scripts/map-pull.mjs --rest     read venue_maps over the REST API, with
 *                                        SUPABASE_URL and SUPABASE_SERVICE_KEY set in
 *                                        the environment (never in a file of this repo)
 *   ... <id>...                          only these drawings
 *
 * A drawing that fails SK.maps.check is reported and left out.
 * ------------------------------------------------------------------ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { DIR, ID, fileText } from './map-sql.mjs';

const require = createRequire(import.meta.url);
const SK = require('../core/util.js');
require('../core/maps.js');

async function rows(argv) {
  if (argv.includes('--rest')) {
    const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    const key = process.env.SUPABASE_SERVICE_KEY || '';
    if (!url || !key) throw new Error('--rest needs SUPABASE_URL and SUPABASE_SERVICE_KEY in the environment');
    const res = await fetch(`${url}/rest/v1/venue_maps?select=id,drawing&order=id`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(`Supabase HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }
  const src = argv.find(a => !a.startsWith('--') && !ID.test(a)) || argv[0];
  if (!src) throw new Error('node scripts/map-pull.mjs <file> | - | --rest  [id...]');
  let data = JSON.parse(src === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(src, 'utf8'));
  /* the editor may give the cell as text inside a row: [{ "jsonb_agg": [...] }] */
  if (Array.isArray(data) && data.length === 1 && data[0] && !data[0].id && Object.values(data[0]).length === 1) data = Object.values(data[0])[0];
  if (typeof data === 'string') data = JSON.parse(data);
  if (data && !Array.isArray(data)) data = [data.drawing ? data : { id: data.id, drawing: data }];
  return data || [];
}

async function main(argv) {
  const only = argv.filter(a => ID.test(a) && !fs.existsSync(a));
  const got = (await rows(argv)).filter(r => r && (!only.length || only.includes(r.id)));
  if (!got.length) throw new Error('no drawings in that answer');
  for (const r of got) {
    const problems = SK.maps.check(r.drawing);
    if (!ID.test(String(r.id)) || problems.length || r.drawing.id !== r.id) {
      console.error(`${r.id}: left out (${problems.join('; ') || 'its id'})`);
      continue;
    }
    const jsonFile = path.join(DIR, `${r.id}.json`);
    const had = fs.existsSync(jsonFile) ? JSON.parse(fs.readFileSync(jsonFile, 'utf8')) : null;
    fs.writeFileSync(jsonFile, JSON.stringify(r.drawing) + '\n');
    fs.writeFileSync(path.join(DIR, `${r.id}.sql`), fileText(r.id));
    console.log(`${r.id}: ${had ? (JSON.stringify(had) === JSON.stringify(r.drawing) ? 'as it was' : 'updated from the database') : 'new: write its venue\'s part in the .sql (docs/maps.md)'}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
}
