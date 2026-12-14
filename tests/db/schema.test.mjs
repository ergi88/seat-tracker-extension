/* Database test: runs supabase/schema.sql on a real Postgres (PGlite, in Node)
 * with a stand-in for Supabase's auth schema, then checks who can see and
 * change what — membership, numbering, leases, "alert once", commands handled
 * once, listings kept private, the team's viagogo scans and their daily
 * records, venues and events with no ticket site (2026-12-04: check_venue,
 * check_event, the slot and link rules, delete_event, the purchases key that
 * restricts; phase 2: the viagogo links filled in once, link_event_items, a
 * scan stored to the event that links it; phase 3: merge_into_site_event),
 * selling for someone else (2026-12-05: the marks and check_for, the held_*
 * views, banked() for the teammate, save_handover / drop_handover, the lock;
 * phase 2, transfer: offer / cancel / decline / accept_transfer, the whole lot
 * and part of one, the refusals, the PDFs the new owner may move, file_in_use),
 * features per event (2026-12-05: event_features, its check and switch-over,
 * who reads and writes, Merge, Delete event, vg_scan_latest), section names
 * (docs/plans/stubhub.md phase 1: name_key, the copy of extra.viagogo.sectors,
 * check_section_name, map / drop / add_section_names reading again what a
 * name covers), listing scans (docs/plans/listing-scans.md, 7.17.0: a stand per
 * venue section and Air Albania's filled in, put_layout and the platforms'
 * layouts, a scan's scope and labels, 0 listings with a scope), Wembley
 * filled from StubHub (its blocks, stands, names and layout), and that the
 * file is safe to run again.
 *
 *   npm install --prefix ~/.cache/seat-tracker-tests @electric-sql/pglite   (once)
 *   node tests/db/schema.test.mjs
 *
 * PGlite lives outside the extension folder on purpose: Chrome will not load an
 * unpacked extension whose files include node_modules names starting with "_".
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCHEMA = fs.readFileSync(path.join(EXT, 'supabase/schema.sql'), 'utf8');
/* the team list, as team.sql holds it: the example one, with made-up emails */
const TEAM = fs.readFileSync(path.join(EXT, 'supabase/team.example.sql'), 'utf8');

async function loadPGlite() {
  try { return (await import('@electric-sql/pglite')).PGlite; } catch (e) { /* not next to the tests: look in the cache */ }
  const dir = process.env.PGLITE_DIR || path.join(os.homedir(), '.cache', 'seat-tracker-tests');
  try {
    /* the package does not export its package.json, so read it from its folder */
    const pkgFile = path.join(dir, 'node_modules', '@electric-sql', 'pglite', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    const entry = pkg.exports['.'].import;
    const file = typeof entry === 'string' ? entry : entry.default;
    return (await import(pathToFileURL(path.join(path.dirname(pkgFile), file)).href)).PGlite;
  } catch (e) {
    console.log(`This test needs PGlite (a real Postgres that runs in Node). Install it once:\n  npm install --prefix ${dir} @electric-sql/pglite`);
    process.exit(2);
  }
}

const A = '11111111-1111-1111-1111-111111111111';     // Ergi
const B = '22222222-2222-2222-2222-222222222222';     // Aldo
const X = '33333333-3333-3333-3333-333333333333';     // signed up, not a member

const PGlite = await loadPGlite();
const db = new PGlite();
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  insert into auth.users values ('${A}', 'Owner@Example.com'), ('${B}', 'mate@example.com'), ('${X}', 'stranger@example.com');
`);
/* and for Supabase Storage: its buckets, its files (row-level security on,
 * as Supabase has it) and storage.foldername(), as Supabase defines it */
await db.exec(`
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id bigint generated always as identity primary key, bucket_id text references storage.buckets (id), name text not null, unique (bucket_id, name));
  create function storage.foldername(name text) returns text[] language plpgsql as $$
    declare _parts text[];
    begin
      select string_to_array(name, '/') into _parts;
      return _parts[1:array_length(_parts, 1) - 1];
    end $$;
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated, anon;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant select on storage.buckets to authenticated;
  insert into storage.buckets (id, name) values ('other', 'other');
`);

let failures = 0;
const ok = (cond, label, extra) => {
  console.log(cond ? '  ✓' : '  ✗', label, cond || extra === undefined ? '' : JSON.stringify(extra));
  if (!cond) failures++;
};
/* run SQL as a signed-in user (or anonymous, uid null), the way PostgREST does */
async function as(uid, sql, params) {
  return db.transaction(async tx => {
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    if (uid) await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    return tx.query(sql, params || []);
  });
}
async function fails(uid, sql, params) {
  try { await as(uid, sql, params); return ''; } catch (e) { return e.message; }
}
const one1 = async sql => (await db.query(sql)).rows[0];

console.log('== the schema runs, and runs again');
await db.exec(SCHEMA);
await db.exec(TEAM);
await as(A, `insert into public.events (key, site, site_id, title) values ('ebileta:2153', 'ebileta', '2153', 'Shqiperi - Bjellorusi')`);
await db.exec(SCHEMA);
ok((await db.query('select count(*)::int n from public.events')).rows[0].n === 1, 'running schema.sql a second time keeps the data');
const members = (await db.query('select email from public.members order by email')).rows.map(r => r.email);
ok(members.length === 2 && !members.includes('stranger@example.com'), 'members = the two emails team.sql lists (case-insensitive), kept when schema.sql runs again', members);

console.log('\n== who can see what');
ok(/permission denied/.test(await fails(null, 'select * from public.events')), 'anonymous (public key only): permission denied');
ok((await as(X, 'select * from public.events')).rows.length === 0, 'a signed-up stranger sees no events');
ok(/row-level security/.test(await fails(X, `insert into public.events (key, site, site_id) values ('x:1', 'x', '1')`)), 'a stranger cannot insert');
ok((await as(B, 'select * from public.events')).rows.length === 1, 'Aldo sees the event Ergi added');
ok(/permission denied/.test(await fails(A, `insert into public.members (user_id) values ('${X}')`)), 'members cannot add members from the extension');

console.log('\n== numbering');
await as(A, `insert into public.events (key, site, site_id) values ('efinity:32286', 'efinity', '32286')`);
ok((await as(A, `select num from public.events where key = 'efinity:32286'`)).rows[0].num === 2, 'events get [1], [2]');
ok((await as(A, `delete from public.events where key = 'efinity:32286' returning 1`)).rows.length === 0, 'nobody deletes an event straight (delete_event is the way)');
ok((await as(A, `select public.delete_event('efinity:32286') d`)).rows[0].d.deleted === true, 'delete_event deletes an event nothing is on');
await as(B, `insert into public.events (key, site, site_id) values ('efinity:32286', 'efinity', '32286')`);
ok((await as(A, `select num from public.events where key = 'efinity:32286'`)).rows[0].num === 2, 'an event tracked again gets its old number back');
const addReq = (who, id, user) => as(who, `insert into public.requests (id, user_id, event_key, sec, qty) values ($1, $2, 'ebileta:2153', '1637', 4) returning num`, [id, user]);
ok((await addReq(A, 'ra1', A)).rows[0].num === 1 && (await addReq(A, 'ra2', A)).rows[0].num === 2, 'Ergi #1, #2');
ok((await addReq(A, 'rb1', B)).rows[0].num === 1, 'Aldo\'s first request is his own #1');
await as(A, `delete from public.requests where id = 'ra2'`);
ok((await addReq(A, 'ra3', A)).rows[0].num === 3, 'a deleted number is never reused');

console.log('\n== leases, alert once, commands once');
ok((await as(A, `select public.claim_lease('scan:ebileta:2153', 'pc1', 60) c`)).rows[0].c === true, 'PC1 claims the scan lease');
ok((await as(B, `select public.claim_lease('scan:ebileta:2153', 'pc2', 60) c`)).rows[0].c === false, 'PC2 cannot take it while it is held');
await db.query(`update public.leases set expires_at = now() - interval '1 second'`);
ok((await as(B, `select public.claim_lease('scan:ebileta:2153', 'pc2', 60) c`)).rows[0].c === true, 'PC2 takes it once it expires');
ok((await as(X, `select public.claim_lease('x', 'pcx', 60) c`)).rows[0].c === false, 'a stranger cannot claim a lease');
await as(A, `insert into public.request_state (request_id, status, options) values ('ra1', 'OK', 5)`);
const cas = () => as(B, `update public.request_state set status = 'LOW', version = version + 1 where request_id = 'ra1' and version = 0 returning 1`);
ok((await cas()).rows.length === 1 && (await cas()).rows.length === 0, 'one status change is recorded once, whichever PC gets there first');
const handle = () => as(A, `insert into public.handled_commands (id, user_id) values ('cmd-1', '${A}') on conflict do nothing returning id`);
ok((await handle()).rows.length === 1 && (await handle()).rows.length === 0, 'a phone command is handled once');
const once = () => as(A, `insert into public.handled_commands (id, user_id) values ('once:${A}:notix:ebileta:2153:7', '${A}') on conflict do nothing returning id`);
ok((await once()).rows.length === 1 && (await once()).rows.length === 0, 'an alert about your tickets is sent once, whichever PC finds it');
await db.query(`update public.handled_commands set handled_at = now() - interval '10 days'`);
await db.query(`insert into public.handled_commands (id, user_id, handled_at) values ('once:old', '${A}', now() - interval '61 days')`);
/* the double-sale alarm claims each minute it pushes: one PC a minute */
const minute = () => as(A, `insert into public.handled_commands (id, user_id) values ('vital:${A}:sh:1:29000000', '${A}') on conflict do nothing returning id`);
ok((await minute()).rows.length === 1 && (await minute()).rows.length === 0, 'the double-sale alarm goes out once a minute, whichever PC claims that minute');
await db.query(`update public.handled_commands set handled_at = now() - interval '2 hours' where id like 'vital:%'`);
await db.query(`insert into public.handled_commands (id, user_id, handled_at) values ('vital:${A}:sh:1:29000100', '${A}', now() - interval '10 minutes')`);
await db.query('select public.cleanup_old()');
const handledKept = (await db.query('select id from public.handled_commands order by id')).rows.map(r => r.id);
ok(handledKept.length === 2 && handledKept[0].startsWith('once:') && handledKept[0] !== 'once:old' && handledKept[1] === `vital:${A}:sh:1:29000100`,
  'cleanup forgets handled commands after 2 days, keeps a sent alert about your tickets for 60, and the alarm\'s minute claims for an hour', handledKept);
await db.query('delete from public.handled_commands');

console.log('\n== viagogo listings: payout private, price shared');
await as(A, `insert into public.listings (listing_id, user_id, event_key, sector_id, section, price, payout, tickets, currency)
  values ('13988951528', $1, 'ebileta:2153', '1637', 'E106', 84, 453.60, 6, 'USD')`, [A]);
ok((await as(A, 'select payout from public.listings')).rows.length === 1, 'the owner reads their listing and its payout');
ok((await as(B, 'select * from public.listings')).rows.length === 0, 'a teammate cannot read someone else\'s listing');
const tp = (await as(B, 'select * from public.team_prices')).rows;
ok(tp.length === 1 && Number(tp[0].price) === 84 && !('payout' in tp[0]), 'the team sees the sell price per section, without the payout', tp);
ok((await as(X, 'select * from public.team_prices')).rows.length === 0, 'a stranger sees no prices');
ok(/permission denied/.test(await fails(B, 'update public.team_prices set price = 1')), 'the team view cannot be written through');
ok((await as(B, `update public.listings set price = 1 where listing_id = '13988951528' returning 1`)).rows.length === 0 &&
  Number((await db.query('select price from public.listings')).rows[0].price) === 84, 'a teammate cannot change someone else\'s listing');
ok(/row-level security/.test(await fails(B, `insert into public.listings (listing_id, user_id) values ('999', $1)`, [A])), 'nobody can file a listing under someone else');
await as(B, `insert into public.fx_rates (day, lek_per, source) values ('2026-09-17', '{"USD": 83.36}', 'test')`);
ok((await as(A, 'select lek_per from public.fx_rates')).rows[0].lek_per.USD === 83.36, 'exchange rates are shared by the team');
ok((await as(X, 'select * from public.fx_rates')).rows.length === 0, 'a stranger sees no rates');
await as(B, `insert into public.fx_rates (day, lek_per, source, rates_at) values ('2026-09-18', '{"USD": 82.1}', 'test', '2026-09-18T07:30:00Z')`);
ok(new Date((await as(A, `select rates_at from public.fx_rates where day = '2026-09-18'`)).rows[0].rates_at).toISOString() === '2026-09-18T07:30:00.000Z', 'a day keeps when its source last updated the rates');
ok((await as(A, `select rates_at from public.fx_rates where day = '2026-09-17'`)).rows[0].rates_at === null, 'a day read without that time has none');
const firstRead = (await as(A, `select updated_at from public.fx_rates where day = '2026-09-18'`)).rows[0].updated_at;
await as(A, `insert into public.fx_rates (day, lek_per, source, rates_at) values ('2026-09-18', '{"USD": 82.4}', 'test', '2026-09-18T19:30:00Z')
  on conflict (day) do update set lek_per = excluded.lek_per, source = excluded.source, rates_at = excluded.rates_at`);
const reread = (await as(B, `select lek_per, updated_at from public.fx_rates where day = '2026-09-18'`)).rows[0];
ok(reread.lek_per.USD === 82.4 && new Date(reread.updated_at) >= new Date(firstRead), 'a teammate\'s reading 12 hours later replaces the day\'s rates, and the team sees when');
await db.query(`delete from public.fx_rates where day = '2026-09-18'`);
ok((await db.query(`select count(*)::int n from information_schema.columns where table_name = 'requests' and column_name in ('buy_price', 'buy_currency')`)).rows[0].n === 2,
  'requests have a buy price and currency');

console.log('\n== bought');
await as(A, `update public.requests set listing = '13988951528' where id = 'ra1'`);
await as(A, `update public.listings set track = 'off' where listing_id = '13988951528'`);
await as(A, `insert into public.listings (listing_id, user_id, track) values ('13900000002', $1, 'off')`, [A]);
await db.exec(SCHEMA);
const ra1 = (await db.query(`select bought from public.requests where id = 'ra1'`)).rows[0];
const tracks = Object.fromEntries((await db.query(`select listing_id, track from public.listings`)).rows.map(r => [r.listing_id, r.track]));
ok(ra1.bought === true && tracks['13988951528'] === 'auto', 'a listing switched off moves onto its request as bought', { ra1, tracks });
ok(tracks['13900000002'] === 'off', 'a listing with no request keeps its own switch');
ok((await db.query(`select bought from public.requests where id = 'ra3'`)).rows[0].bought === false, 'every other request starts not bought');
await as(A, `update public.requests set bought = false where id = 'ra1'`);
await db.exec(SCHEMA);
ok((await db.query(`select bought from public.requests where id = 'ra1'`)).rows[0].bought === false, 'running schema.sql again never switches it back on');
await db.query(`delete from public.listings where listing_id = '13900000002'`);

console.log('\n== buy tracker: accounts and purchases are their owner\'s alone');
await as(A, `insert into public.buy_accounts (id, user_id, email, first_name, birthday) values ('acc1', $1, 'buyer.one@example.com', 'Ergi', '1990-05-01')`, [A]);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, request_id, qty, price) values ('pu1', $1, 'acc1', 'ebileta:2153', 'ra1', 4, 4000)`, [A]);
ok((await as(A, 'select * from public.buy_accounts')).rows.length === 1 && (await as(A, 'select * from public.purchases')).rows.length === 1, 'the owner reads their accounts and purchases');
ok((await as(B, 'select * from public.buy_accounts')).rows.length === 0 && (await as(B, 'select * from public.purchases')).rows.length === 0, 'a teammate sees neither');
ok(/row-level security/.test(await fails(B, `insert into public.buy_accounts (id, user_id, email) values ('acc2', $1, 'x@y.z')`, [A])), 'nobody files an account under someone else');
ok(/duplicate key/.test(await fails(A, `insert into public.buy_accounts (id, user_id, email) values ('acc3', $1, 'BUYER.ONE@example.com')`, [A])), 'one email once per person, whatever its case');
const st = (await as(A, 'select public.sync_status() s')).rows[0].s;
ok(/\|1$/.test(st.accounts) && /\|1$/.test(st.purchases) && (await as(B, 'select public.sync_status() s')).rows[0].s.accounts === '|0', 'sync status counts only your own', { ergi: st.accounts, purchases: st.purchases });
/* inventory lots: a viagogo event nobody tracks, and where the tickets went */
await as(A, `insert into public.purchases (id, user_id, account_id, vg_event_id, event_title, section, qty, assigned) values ('pu2', $1, 'acc1', '161600003', 'Kosovo vs Sweden', 'Lindore', 3, '{"listings":{"14289737262":2},"sales":{}}')`, [A]);
const lot = (await as(A, `select event_key, assigned from public.purchases where id = 'pu2'`)).rows[0];
ok(lot.event_key === null && lot.assigned.listings['14289737262'] === 2, 'a lot for an untracked viagogo event keeps where its tickets went');
ok(/purchases_event_check/.test(await fails(A, `insert into public.purchases (id, user_id, account_id, qty) values ('pu3', $1, 'acc1', 1)`, [A])), 'a lot belongs to some event');
ok((await as(A, `select assigned from public.purchases where id = 'pu1'`)).rows[0].assigned && true, 'an older purchase gets an empty "assigned"');
await as(A, `delete from public.buy_accounts where id = 'acc1'`);
ok((await db.query(`select count(*)::int n from public.purchases`)).rows[0].n === 0, 'deleting an account deletes its purchases');

console.log('\n== tickets: one per PDF page, their owner\'s alone');
const err = p => p.then(() => '', e => e.message);
/* a lot that was there before tickets came is frozen, once */
await as(A, `insert into public.buy_accounts (id, user_id, email) values ('acc9', $1, 'tickets@example.com')`, [A]);
/* (a database that old had no held_lots view either: it reads frozen) */
await db.exec('drop view if exists public.held_lots; alter table public.purchases drop column frozen');
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty) values ('pold', $1, 'acc9', 'ebileta:2153', 2)`, [A]);
await db.exec(SCHEMA);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty, price) values ('pt1', $1, 'acc9', 'ebileta:2153', 4, 2575)`, [A]);
await db.exec(SCHEMA);
const fz = Object.fromEntries((await db.query('select id, frozen from public.purchases')).rows.map(r => [r.id, r.frozen]));
ok(fz.pold === true && fz.pt1 === false, 'a lot from before tickets is frozen; a newer one is not, and running schema.sql again changes neither', fz);

const tk = (who, id, n, lot = 'pt1', serial) => as(who, `insert into public.tickets (id, purchase_id, page, sector_text, row_label, seat, serial, price, event_at)
  values ($1, $2, $3, 'TRIBUNA E206', 'O', $4, $5, 2575, '2026-11-20T19:45:00Z')`, [id, lot, n, String(n), serial ?? `ALB 10000${n}`]);
for (const n of [1, 2, 3, 4]) await tk(A, 't' + n, n);
ok((await as(A, 'select * from public.tickets')).rows.length === 4, 'the owner reads the lot\'s four tickets');
ok((await as(B, 'select * from public.tickets')).rows.length === 0, 'a teammate sees none of them');
ok(/duplicate key/.test(await err(tk(A, 't5', 5, 'pt1', 'ALB 100001'))), 'a ticket number is saved once per person');
await tk(A, 'tn1', 7, 'pt1', '');
await tk(A, 'tn2', 8, 'pt1', '');
ok((await as(A, `select count(*)::int n from public.tickets where serial = ''`)).rows[0].n === 2, 'tickets with no number printed are not held to that');
await as(A, `delete from public.tickets where id in ('tn1', 'tn2')`);
await as(B, `insert into public.buy_accounts (id, user_id, email) values ('accb', $1, 'mate.buys@example.com')`, [B]);
await as(B, `insert into public.purchases (id, user_id, account_id, event_key, qty) values ('pb1', $1, 'accb', 'ebileta:2153', 1)`, [B]);
await tk(B, 'tb1', 1, 'pb1', 'ALB 100001');
ok((await as(B, 'select * from public.tickets')).rows.length === 1, 'someone else may hold the same number: unique per person');
ok(/ticket_not_yours/.test(await err(tk(B, 'tb2', 2, 'pt1', 'X 2'))), 'nobody puts a ticket on someone else\'s lot');
/* the trigger speaks first (before triggers run ahead of the row-level check) */
ok(/row-level security|ticket_not_yours/.test(await fails(B, `insert into public.tickets (id, user_id, purchase_id) values ('tb3', $1, 'pt1')`, [A])), 'nobody files a ticket under someone else');
ok(/lot_frozen/.test(await err(tk(A, 'tf1', 1, 'pold', 'F 1'))), 'a frozen lot takes no tickets');

const lst = (id, status, tickets, market = 'viagogo') => as(A, `insert into public.listings (listing_id, user_id, event_key, status, tickets, market)
  values ($1, $2, 'ebileta:2153', $3, $4, $5)`, [id, A, status, tickets, market]);
await lst('14000000001', 'Active', 3);
await lst('14000000002', 'Pending', 4);
await lst('sh:5001', 'Active', 4, 'stubhub');
await lst('14000000003', 'Expired', 0);
ok((await as(A, `select market from public.listings where listing_id = '13988951528'`)).rows[0].market === 'viagogo', 'a listing read before markets is on viagogo');
ok(/listings_market_check/.test(await err(lst('14000000009', 'Active', 1, 'ebay'))), 'a listing is on viagogo or StubHub');
ok(/listings_market_id/.test(await err(lst('sh:5002', 'Active', 1))), 'an "sh:" ID is a StubHub listing\'s, never viagogo\'s');
ok(/listings_market_id/.test(await err(lst('14000000008', 'Active', 1, 'stubhub'))), 'and a StubHub listing\'s ID starts "sh:"');
const tpIds = (await as(B, 'select listing_id from public.team_prices')).rows.map(r => r.listing_id);
ok(tpIds.includes('14000000001') && !tpIds.includes('sh:5001'), 'a StubHub listing typed in the app is no team price: nobody reads it again', tpIds);
/* phase 4 (docs/plans/stubhub.md): one read on StubHub's My listings page is a price like viagogo's */
await as(A, `insert into public.listings (listing_id, user_id, event_key, status, tickets, market, price, currency, seen_by, sh_event_id)
  values ('sh:5003', $1, 'ebileta:2153', 'Active', 2, 'stubhub', 80, 'EUR', 'Office PC', '107500001')`, [A]);
await as(A, `insert into public.listings (listing_id, user_id, event_key, status, tickets, market, seen_by) values ('sh:5004', $1, 'ebileta:2153', 'Active', 2, 'stubhub', 'app')`, [A]);
const tpm = Object.fromEntries((await as(B, 'select listing_id, market, sh_event_id from public.team_prices')).rows.map(r => [r.listing_id, r]));
ok(tpm['sh:5003'] && tpm['sh:5003'].market === 'stubhub' && tpm['sh:5003'].sh_event_id === '107500001' && tpm['14000000001'].market === 'viagogo' && !tpm['sh:5004'],
  'phase 4: a StubHub listing read on StubHub is a team price, with its market and StubHub event; one typed in the app is not', tpm);
ok((await db.query(`select sh_event_id from public.listings where listing_id = '14000000001'`)).rows[0].sh_event_id === '', 'sh_event_id is empty unless StubHub says it');
await db.query(`delete from public.listings where listing_id in ('sh:5003', 'sh:5004')`);
const link = (who, l, t) => as(who, 'insert into public.listing_tickets (listing_id, ticket_id) values ($1, $2)', [l, t]);
for (const t of ['t1', 't2', 't3']) await link(A, '14000000001', t);
ok((await as(A, `select count(*)::int n from public.listing_tickets where listing_id = '14000000001'`)).rows[0].n === 3, 'three tickets go on a listing of three');
ok(/listing_over_count/.test(await err(link(A, '14000000001', 't4'))), 'a fourth is refused: the listing holds 3');
ok(/ticket_double_listed/.test(await err(link(A, '14000000002', 't1'))), 'a ticket on an active viagogo listing goes on no other viagogo one (pending counts as active)');
ok((await err(link(A, 'sh:5001', 't1'))) === '', 'the same ticket goes on a StubHub listing too');
ok((await err(link(A, '14000000003', 't4'))) === '', 'an ended listing takes any link, as history');
ok(/listing_not_yours|ticket_not_yours/.test(await err(link(B, '14000000002', 't4'))), 'nobody links someone else\'s tickets');
ok(/ticket_not_yours/.test(await err(as(B, `insert into public.listings (listing_id, user_id, status, tickets) values ('14100000001', $1, 'Active', 2)`, [B])
  .then(() => link(B, '14100000001', 't4')))), 'nor puts them on a listing of their own');
ok((await as(B, 'select * from public.listing_tickets')).rows.length === 0, 'a teammate sees none of the links');

await as(A, `insert into public.sales (sale_id, user_id, listing_id, tickets, seats) values ('7001', $1, '14000000001', 1, '1')`, [A]);
await as(A, `update public.tickets set sale_id = '7001' where id = 't1'`);
await as(A,`update public.listings set tickets = 2 where listing_id = '14000000001'`);
ok(/listing_over_count/.test(await err(link(A, '14000000001', 't4'))), 'viagogo now lists 2 (one sold): t4 is refused');
await as(A, `update public.listings set tickets = 3 where listing_id = '14000000001'`);
ok((await err(link(A, '14000000001', 't4'))) === '', 'a sold ticket no longer counts: three unsold on a listing of three');
ok((await as(A, `select seats from public.sales where sale_id = '7001'`)).rows[0].seats === '1', 'a sale keeps viagogo\'s seats');
ok((await as(A, `select sold_at from public.sales where sale_id = '7001'`)).rows[0].sold_at === '', 'a sale read with no time has none');
await as(A, `update public.sales set sold_at = '2026-10-04T08:17:16' where sale_id = '7001'`);
ok((await as(A, `select sold_at from public.sales where sale_id = '7001'`)).rows[0].sold_at === '2026-10-04T08:17:16', 'and keeps viagogo\'s sale time as viagogo wrote it');
await as(B, `insert into public.sales (sale_id, user_id, tickets) values ('8001', $1, 1)`, [B]);
ok(/sale_not_yours/.test(await err(as(A, `update public.tickets set sale_id = '8001' where id = 't2'`))), 'a ticket is sold only by its owner\'s sale');

/* a StubHub sale: recorded by hand in the app, from a StubHub listing */
const sale = (id, listing, market) => as(A, `insert into public.sales (sale_id, user_id, listing_id, tickets, market) values ($1, $2, $3, 1, $4)`, [id, A, listing, market]);
ok((await as(A, `select market from public.sales where sale_id = '7001'`)).rows[0].market === 'viagogo', 'a sale is viagogo\'s unless it says otherwise');
ok((await err(sale('sh:9001', 'sh:5001', 'stubhub'))) === '', 'a StubHub sale, from its StubHub listing');
await as(A, `update public.tickets set sale_id = 'sh:9001' where id = 't2'`);
ok((await as(A, `select sale_id from public.tickets where id = 't2'`)).rows[0].sale_id === 'sh:9001', 'takes its ticket like a viagogo sale');
await as(A, `update public.tickets set sale_id = null where id = 't2'`);
ok(/sales_market_id/.test(await err(sale('sh:9002', '14000000001', 'stubhub'))), 'a StubHub sale never comes from a viagogo listing');
ok(/sales_market_id/.test(await err(sale('9003', null, 'stubhub'))), 'its ID starts "sh:"');
ok(/sales_market_id/.test(await err(sale('sh:9004', null, 'viagogo'))), 'and a viagogo sale never has one');
ok(/sales_market_id/.test(await err(sale('9005', 'sh:5001', 'viagogo'))), 'nor comes from a StubHub listing');
ok(/sales_market_check/.test(await err(sale('9006', null, 'ebay'))), 'a sale is on viagogo or StubHub');

/* a status set by hand: kept with what the facts said when it was set */
await as(A, `update public.tickets set status_pin = 'sold', pinned_over = 'listed' where id = 't2'`);
const pin = (await as(A, `select status_pin, pinned_over from public.tickets where id = 't2'`)).rows[0];
ok(pin.status_pin === 'sold' && pin.pinned_over === 'listed', 'a ticket keeps a status set by hand, and what it was set over', pin);
ok(/tickets_status_pin_check/.test(await err(as(A, `update public.tickets set status_pin = 'lost' where id = 't2'`))), 'only a known status can be set');
ok(/tickets_status_pin_check/.test(await err(as(A, `update public.tickets set pinned_over = null where id = 't2'`))), 'a pin always says what it was set over');
await as(B, `update public.tickets set status_pin = null, pinned_over = null where id = 't2'`);
ok((await as(A, `select status_pin from public.tickets where id = 't2'`)).rows[0].status_pin === 'sold', 'a teammate cannot clear it (not even see it)');
await as(A, `update public.tickets set status_pin = null, pinned_over = null where id = 't2'`);
ok((await as(A, `select status_pin from public.tickets where id = 't2'`)).rows[0].status_pin === null, 'cleared: the worked-out status shows again');

/* how a ticket comes, and whether it has */
const dv = (await as(A, `select delivery, received_at from public.tickets where id = 't3'`)).rows[0];
ok(dv.delivery === 'pdf' && dv.received_at === null, 'a ticket comes as a PDF by default, and has not come until it is attached', dv);
await as(A, `update public.tickets set delivery = 'mobile', received_at = now() where id = 't3'`);
ok((await as(A, `select delivery from public.tickets where id = 't3'`)).rows[0].delivery === 'mobile', 'a ticket can come by mobile transfer, received once you say so');
ok(/tickets_delivery_check/.test(await err(as(A, `update public.tickets set delivery = 'post' where id = 't3'`))), 'only a PDF or a mobile transfer');
await as(A, `update public.tickets set delivery = 'pdf', received_at = null, file_path = $1 where id = 't4'`, [`${A}/t4.pdf`]);
await db.exec(SCHEMA);
ok((await as(A, `select received_at from public.tickets where id = 't4'`)).rows[0].received_at !== null, 'running schema.sql again: a ticket with its PDF counts as come');
ok((await as(A, `select received_at from public.tickets where id = 't2'`)).rows[0].received_at === null, 'one with no PDF yet does not');
await as(A, `update public.tickets set file_path = null, received_at = null where id = 't4'`);

console.log('\n== reservations: a buyer viagogo is still checking');
const resv = (who, id, listing, n, seats = '') => as(who, 'insert into public.reservations (id, listing_id, tickets, seats) values ($1, $2, $3, $4)', [id, listing, n, seats]);
await resv(A, 'rz1', '14000000001', 2, '2-3');
await as(A, `update public.tickets set reservation_id = 'rz1' where id in ('t2', 't3')`);
ok((await as(A, `select count(*)::int n from public.tickets where reservation_id = 'rz1'`)).rows[0].n === 2, 'a reservation holds the tickets picked for it');
ok((await as(B, 'select * from public.reservations')).rows.length === 0, 'a teammate sees none');
ok(/listing_not_yours|row-level security/.test(await err(resv(B, 'rzb', '14000000001', 1))), 'nobody reserves on someone else\'s listing');
await resv(B, 'rzB', '14100000001', 1);
ok(/reservation_not_yours/.test(await err(as(A, `update public.tickets set reservation_id = 'rzB' where id = 't4'`))), 'a ticket goes only on its owner\'s reservation');
ok((await as(A, `select public.confirm_reservation('rz1') s`)).rows[0].s === null, 'confirmed with no sale read yet: it waits for its sale');
ok((await as(A, `select confirmed_at from public.reservations where id = 'rz1'`)).rows[0].confirmed_at !== null, 'and says when it was confirmed');
await as(A, `insert into public.sales (sale_id, user_id, listing_id, tickets, sold_on) values ('7002', $1, '14000000001', 2, current_date)`, [A]);
const joined = (await as(A, `select id, sale_id, reservation_id from public.tickets where id in ('t2', 't3') order by id`)).rows;
ok(joined.every(t => t.sale_id === '7002' && t.reservation_id === null), 'its sale read: the tickets go onto it', joined);
ok((await as(A, `select count(*)::int n from public.reservations where id = 'rz1'`)).rows[0].n === 0, 'and the reservation goes');
/* two confirmed reservations of one ticket each on a listing, one sale of one: which? the app asks */
await resv(A, 'rz2', '14000000002', 1);
await resv(A, 'rz3', '14000000002', 1);
await as(A, `select public.confirm_reservation('rz2'), public.confirm_reservation('rz3')`);
await as(A, `insert into public.sales (sale_id, user_id, listing_id, tickets, sold_on) values ('7003', $1, '14000000002', 1, current_date)`, [A]);
ok((await as(A, `select count(*)::int n from public.reservations where id in ('rz2', 'rz3')`)).rows[0].n === 2, 'two reservations one sale could be: neither joins on its own');
ok((await as(A, `select public.join_reservation('rz2', '7003') j`)).rows[0].j === true, 'joined when you say which');
/* cancel: no trace, the tickets are free again */
await as(A, `update public.tickets set reservation_id = 'rz3' where id = 't4'`);
await as(A, `delete from public.reservations where id = 'rz3'`);
ok((await as(A, `select reservation_id from public.tickets where id = 't4'`)).rows[0].reservation_id === null, 'cancelled: the reservation is gone and its ticket holds nothing');
ok(/\|0$/.test((await as(A, 'select public.sync_status() s')).rows[0].s.reservations), 'sync status counts your reservations');
await as(A, `delete from public.sales where sale_id in ('7002', '7003')`);
await as(B, `delete from public.reservations where id = 'rzB'`);

const sst = (await as(A, 'select public.sync_status() s')).rows[0].s;
const sbt = (await as(B, 'select public.sync_status() s')).rows[0].s;
ok(/\|4$/.test(sst.tickets) && /\|6$/.test(sst.ticketLinks) && /\|1$/.test(sbt.tickets) && sbt.ticketLinks === '|0',
  'sync status counts only your own tickets and links', { ergi: [sst.tickets, sst.ticketLinks], aldo: [sbt.tickets, sbt.ticketLinks] });

await as(A, `delete from public.sales where sale_id = '7001'`);
ok((await as(A, `select sale_id from public.tickets where id = 't1'`)).rows[0].sale_id === null, 'a deleted sale leaves its ticket, unsold');
await as(A, `delete from public.listings where listing_id = '14000000003'`);
ok((await as(A, 'select count(*)::int n from public.listing_tickets')).rows[0].n === 5 && (await as(A, 'select count(*)::int n from public.tickets')).rows[0].n === 4,
  'a deleted listing takes its links with it, never the tickets');
await as(A, `delete from public.purchases where id = 'pt1'`);
ok((await as(A, 'select count(*)::int n from public.tickets')).rows[0].n === 0 && (await as(A, 'select count(*)::int n from public.listing_tickets')).rows[0].n === 0,
  'deleting a lot deletes its tickets and their links');

console.log('\n== ticket PDFs: a private bucket, each person\'s own folder');
const bucket = (await db.query(`select public, allowed_mime_types from storage.buckets where id = 'tickets'`)).rows[0];
ok(bucket && bucket.public === false && String(bucket.allowed_mime_types) === 'application/pdf', 'the tickets bucket is private and takes PDFs only', bucket);
const put = (who, name, b = 'tickets') => as(who, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [b, name]);
await put(A, `${A}/t1.pdf`);
ok((await as(A, 'select name from storage.objects')).rows.length === 1, 'the owner saves and reads a PDF in their own folder');
ok((await as(B, 'select name from storage.objects')).rows.length === 0, 'a teammate sees none of it');
ok(/row-level security/.test(await err(put(B, `${A}/t2.pdf`))), 'nobody saves into someone else\'s folder');
ok(/row-level security/.test(await err(put(X, `${X}/t3.pdf`))), 'a stranger saves nothing, even in a folder of their own');
ok(/row-level security/.test(await err(put(A, `${A}/t4.pdf`, 'other'))), 'the rule opens the tickets bucket only');
ok((await as(A, `delete from storage.objects where name = '${A}/t1.pdf' returning 1`)).rows.length === 1, 'the owner deletes their own PDF');

/* what these checks added goes, so the counts further down are as before */
await db.query(`delete from public.listings where listing_id in ('14000000001', '14000000002', 'sh:5001', '14100000001')`);
await db.query(`delete from public.sales where sale_id in ('8001', 'sh:9001')`);
await db.query(`delete from public.buy_accounts where id in ('acc9', 'accb')`);

console.log('\n== money in lek: what a lot cost, and deposits in both currencies');
await as(A, `insert into public.buy_accounts (id, user_id, email) values ('accm', $1, 'money@example.com')`, [A]);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty, price, currency) values ('pm1', $1, 'accm', 'ebileta:2153', 3, 70, 'EUR')`, [A]);
const pm1 = (await as(A, `select spent_all, spent_auto from public.purchases where id = 'pm1'`)).rows[0];
ok(pm1.spent_all === null && pm1.spent_auto === true, 'a new lot starts with no stored lek, marked auto', pm1);
await as(A, `update public.purchases set spent_all = 19500, spent_auto = false where id = 'pm1'`);
await db.exec(SCHEMA);
const pm1b = (await as(A, `select spent_all, spent_auto from public.purchases where id = 'pm1'`)).rows[0];
ok(Number(pm1b.spent_all) === 19500 && pm1b.spent_auto === false, 'what the bank charged, typed, stays when schema.sql runs again', pm1b);
ok((await as(B, `select * from public.purchases where id = 'pm1'`)).rows.length === 0, 'a teammate never sees what you spent');

await as(A, `insert into public.sales (sale_id, user_id, tickets, currency, amount, status) values ('9101', $1, 2, 'USD', 200, 'Complete'), ('9102', $1, 1, 'USD', 100, 'Complete'), ('9103', $1, 1, 'EUR', 90, 'Complete')`, [A]);
await as(A, `insert into public.deposits (id, user_id, received_on, currency, amount, amount_all, bank) values ('d1', $1, '2026-11-20', 'USD', 295, 24190, 'BKT USD')`, [A]);
const d1 = (await as(A, `select rate, all_auto from public.deposits where id = 'd1'`)).rows[0];
ok(Number(d1.rate) === 82 && d1.all_auto === false, 'a deposit keeps both amounts, and its rate is the bank\'s own (24,190 L for $295 = 82)', d1);
ok(/generated|cannot insert/i.test(await fails(A, `insert into public.deposits (id, user_id, currency, amount, amount_all, rate) values ('dx', $1, 'USD', 1, 80, 99)`, [A])), 'the rate is worked out, never typed');
const dlink = (who, d, s) => as(who, 'insert into public.deposit_sales (deposit_id, sale_id) values ($1, $2)', [d, s]);
await dlink(A, 'd1', '9101');
await dlink(A, 'd1', '9102');
ok((await as(A, `select count(*)::int n from public.deposit_sales where deposit_id = 'd1'`)).rows[0].n === 2, 'one deposit pays several sales');
ok(/deposit_currency/.test(await err(dlink(A, 'd1', '9103'))), 'a sale paid in EUR goes into no USD deposit');
await as(A, `insert into public.deposits (id, user_id, currency, amount, amount_all) values ('d2', $1, 'USD', 100, 8200)`, [A]);
ok(/duplicate key/.test(await err(dlink(A, 'd2', '9101'))), 'a sale is paid into one deposit at most');
ok(/check/.test(await fails(A, `insert into public.deposits (id, user_id, currency, amount, amount_all) values ('d3', $1, 'USD', 0, 1)`, [A])), 'a deposit\'s amounts are above 0');
ok(/deposit_currency/.test(await err(as(A, `update public.deposits set currency = 'EUR' where id = 'd1'`))), 'a deposit keeps the currency its sales were paid in');
ok((await err(as(A, `update public.deposits set amount_all = 24200, bank = 'BKT' where id = 'd1'`))) === '', 'its amounts and bank can be corrected');
ok((await as(B, 'select * from public.deposits')).rows.length === 0 && (await as(B, 'select * from public.deposit_sales')).rows.length === 0, 'a teammate sees neither your deposits nor the sales they paid');
ok(/row-level security/.test(await fails(B, `insert into public.deposits (id, user_id, currency, amount, amount_all) values ('db1', $1, 'USD', 1, 80)`, [A])), 'nobody files a deposit under someone else');
await as(B, `insert into public.sales (sale_id, user_id, tickets, currency, amount) values ('9201', $1, 1, 'USD', 50)`, [B]);
ok(/deposit_not_yours/.test(await err(dlink(B, 'd2', '9201'))), 'nobody puts a sale into someone else\'s deposit');
await as(B, `insert into public.deposits (id, user_id, currency, amount, amount_all) values ('db2', $1, 'USD', 50, 4100)`, [B]);
ok(/sale_not_yours/.test(await err(dlink(B, 'db2', '9101'))), 'nor someone else\'s sale into their own');
const dsa = (await as(A, 'select public.sync_status() s')).rows[0].s;
const dsb = (await as(B, 'select public.sync_status() s')).rows[0].s;
ok(/\|2$/.test(dsa.deposits) && /\|2$/.test(dsa.depositSales) && /\|1$/.test(dsb.deposits) && dsb.depositSales === '|0',
  'sync status counts only your own deposits and their sales', { ergi: [dsa.deposits, dsa.depositSales], aldo: [dsb.deposits, dsb.depositSales] });
await as(A, `delete from public.sales where sale_id = '9102'`);
ok((await as(A, `select count(*)::int n from public.deposit_sales where deposit_id = 'd1'`)).rows[0].n === 1, 'a deleted sale leaves the deposit, with the rest of its sales');
await as(A, `delete from public.deposits where id = 'd1'`);
ok((await as(A, `select count(*)::int n from public.deposit_sales`)).rows[0].n === 0 && (await as(A, `select count(*)::int n from public.sales where sale_id = '9101'`)).rows[0].n === 1,
  'deleting a deposit deletes what it paid, never the sales');

await db.query(`insert into public.fx_rates (day, lek_per, source) values ('2020-01-02', '{"EUR": 123}', 'test-old')`);
/* listings 121 days old: viagogo's not seen, a StubHub one still active, a StubHub one that ended */
const old = `now() - interval '121 days'`;
await db.query(`insert into public.listings (listing_id, user_id, status, market, seen_at, updated_at) values
  ('14900000001', '${A}', 'Active', 'viagogo', ${old}, ${old}), ('sh:7701', '${A}', 'Active', 'stubhub', ${old}, ${old}), ('sh:7702', '${A}', 'Ended', 'stubhub', ${old}, ${old})`);
/* phase 4: read on StubHub, last seen 121 days ago: it goes like a viagogo one; read a day ago, it stays */
await db.query(`insert into public.listings (listing_id, user_id, status, market, seen_by, seen_at, updated_at) values
  ('sh:7703', '${A}', 'Active', 'stubhub', 'Office PC', ${old}, now()), ('sh:7704', '${A}', 'Active', 'stubhub', 'Office PC', now() - interval '1 day', ${old})`);
await db.query('select public.cleanup_old()');
ok((await db.query(`select count(*)::int n from public.fx_rates where day = '2020-01-02'`)).rows[0].n === 1, 'cleanup keeps old exchange rates: any day may need its rate');
const leftL = (await db.query(`select listing_id from public.listings where listing_id in ('14900000001', 'sh:7701', 'sh:7702')`)).rows.map(r => r.listing_id);
ok(leftL.join() === 'sh:7701', 'cleanup drops a viagogo listing not seen for 120 days and an ended StubHub one, never an active typed StubHub one (it is never read again)', leftL);
const leftR = (await db.query(`select listing_id from public.listings where listing_id in ('sh:7703', 'sh:7704')`)).rows.map(r => r.listing_id);
ok(leftR.join() === 'sh:7704', 'phase 4: a StubHub listing read on StubHub goes 120 days after it was last seen, whatever its status', leftR);
await db.query(`delete from public.listings where listing_id = 'sh:7704'`);
await db.query(`delete from public.listings where listing_id = 'sh:7701'`);
await db.query(`delete from public.fx_rates where source = 'test-old'`);
await db.query(`delete from public.sales where sale_id in ('9101', '9103', '9201')`);
await db.query(`delete from public.deposits where id in ('d2', 'db2')`);
await db.query(`delete from public.buy_accounts where id = 'accm'`);

console.log('\n== price list: shared by the team');
await as(A, `insert into public.sector_prices (event_key, sector_id, amount, currency) values ('ebileta:2153', '1637', 4000, 'ALL')`);
ok(Number((await as(B, `select amount from public.sector_prices where sector_id = '1637'`)).rows[0].amount) === 4000, 'a teammate reads a price someone typed');
await as(B, `update public.sector_prices set amount = 4500 where sector_id = '1637'`);
ok(Number((await as(A, `select amount from public.sector_prices`)).rows[0].amount) === 4500, 'and can correct it');
ok((await as(X, 'select * from public.sector_prices')).rows.length === 0, 'a stranger sees no prices');
ok(/check/.test(await fails(A, `insert into public.sector_prices (event_key, sector_id, amount) values ('ebileta:2153', '1638', 0)`)), 'a price must be above 0');
ok(/\|1$/.test((await as(B, 'select public.sync_status() s')).rows[0].s.prices), 'sync status counts the list for everyone');
/* typed or learned (docs/plans/listing-score.md 4.3): only typed prices are face values */
ok((await as(A, `select source from public.sector_prices where sector_id = '1637'`)).rows[0].source === 'typed', 'a price is typed unless it says otherwise');
ok(/sector_prices_source_check/.test(await fails(A, `insert into public.sector_prices (event_key, sector_id, amount, source) values ('ebileta:2153', '1639', 10, 'guessed')`)), 'a price is typed or learned');
await db.query(`insert into public.buy_accounts (id, user_id, email) values ('acc-learn', $1, 'learn@example.com')`, [A]);
await db.query(`insert into public.purchases (id, user_id, account_id, event_key, sector_id, qty, price, currency) values ('pu-learn', $1, 'acc-learn', 'ebileta:2153', '1640', 1, 3000, 'ALL')`, [A]);
/* a database from before the column: the prices it already holds */
await db.exec(`alter table public.sector_prices drop column source`);
await db.query(`insert into public.sector_prices (event_key, sector_id, amount, currency) values ('ebileta:2153', '1640', 3000, 'ALL'), ('ebileta:2153', '1641', 3000, 'ALL')`);
await db.exec(SCHEMA);
const learnt = Object.fromEntries((await db.query(`select sector_id, source from public.sector_prices where sector_id in ('1637', '1640', '1641')`)).rows.map(r => [r.sector_id, r.source]));
ok(learnt['1640'] === 'learned' && learnt['1641'] === 'typed' && learnt['1637'] === 'typed',
  'the run that adds the column marks a price that equals a lot on its sector as learned, and leaves the others typed', learnt);
/* buying at face value is the point: a price typed later that equals a lot stays typed */
await db.query(`insert into public.purchases (id, user_id, account_id, event_key, sector_id, qty, price, currency) values ('pu-learn2', $1, 'acc-learn', 'ebileta:2153', '1642', 1, 2500, 'ALL')`, [A]);
await as(A, `insert into public.sector_prices (event_key, sector_id, amount, currency) values ('ebileta:2153', '1642', 2500, 'ALL')`);
await db.exec(SCHEMA);
const again = Object.fromEntries((await db.query(`select sector_id, source from public.sector_prices where sector_id in ('1640', '1642')`)).rows.map(r => [r.sector_id, r.source]));
ok(again['1642'] === 'typed' && again['1640'] === 'learned', 'running schema.sql again changes no price: one typed since stays typed, a learned one stays learned', again);
await db.query(`delete from public.sector_prices where sector_id in ('1640', '1641', '1642')`);
await db.query(`delete from public.purchases where id in ('pu-learn', 'pu-learn2')`);
await db.query(`delete from public.buy_accounts where id = 'acc-learn'`);

console.log('\n== viagogo scans: the team\'s, stored through save_vg_scan, rolled up into daily records');
/* a database from before 2026-12-01: scans one person's each (own_rows, one
 * per person and time), the newest-two trigger, and the market tables */
await db.exec(`
  drop index if exists public.vg_scans_at;
  drop index if exists public.vg_scans_market_at;
  alter table public.vg_scans drop column if exists market;
  alter table public.vg_scan_days drop constraint if exists vg_scan_days_pkey;
  alter table public.vg_scan_days drop column if exists market;
  alter table public.vg_scan_days add primary key (vg_event_id, day);
  create unique index if not exists vg_scans_one on public.vg_scans (user_id, vg_event_id, scanned_at);
  drop policy if exists team_read on public.vg_scans;
  drop policy if exists own_rows on public.vg_scans;
  create policy own_rows on public.vg_scans for all to authenticated
    using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());
  create or replace function public.keep_two_vg_scans() returns trigger language plpgsql as $$ begin return null; end $$;
  create trigger vg_scans_keep_two after insert on public.vg_scans for each row execute function public.keep_two_vg_scans();
  create table if not exists public.vg_market_scans (id bigint primary key);
  create table if not exists public.vg_market_listings (scan_id bigint references public.vg_market_scans (id));
  create or replace function public.save_market_scan(p_scan jsonb, p_rows jsonb) returns jsonb language sql as $$ select null::jsonb $$;
  create or replace function public.cleanup_market_scans() returns void language sql as $$ select $$;
`);
const listing = (id, price, qtyMax, cur = 'EUR') => ({ id, k: '9', label: 'E106', row: 'B', price, currency: cur, qtyMin: 1, qtyMax, features: [], mine: false, sold: false });
const oldScan = (who, ev, at, cur) => db.query(`insert into public.vg_scans (user_id, vg_event_id, event_key, name, scanned_at, signed_in, complete, listings, rows)
  values ($1, $2, 'ebileta:2153', 'Albania vs Serbia', $3, true, true, 1, $4::jsonb)`, [who, ev, at, JSON.stringify([listing('1', 80, 2, cur)])]);
await oldScan(A, '161613530', '2026-11-10T10:00:00Z', '');
await oldScan(A, '161613530', '2026-11-11T10:00:00Z', 'EUR');
await oldScan(B, '161613530', '2026-11-11T10:00:00Z', 'EUR');   // the same scan, saved by two people
await oldScan(B, '161613531', '2026-11-12T10:00:00Z', 'USD');
await db.exec(SCHEMA);
const one = async sql => (await db.query(sql)).rows[0];
ok((await one(`select count(*)::int n from pg_policies where tablename = 'vg_scans' and policyname = 'own_rows'`)).n === 0
  && (await one(`select count(*)::int n from pg_indexes where indexname = 'vg_scans_one'`)).n === 0,
  'running schema.sql drops the per-person rule and the per-person index');
ok((await one(`select count(*)::int n from pg_trigger where tgname = 'vg_scans_keep_two'`)).n === 0
  && (await one(`select count(*)::int n from pg_proc where proname = 'keep_two_vg_scans'`)).n === 0, 'and the old newest-two rule');
ok((await one(`select count(*)::int n from public.vg_scans where vg_event_id = '161613530' and scanned_at = '2026-11-11T10:00:00Z'`)).n === 1
  && (await one(`select count(*)::int n from public.vg_scans`)).n === 3, 'the same scan saved by two people becomes one: one scan per event and time for the team');
const curs = (await db.query(`select vg_event_id, scanned_at, currency from public.vg_scans order by scanned_at`)).rows.map(r => r.currency);
ok(curs.join() === ',EUR,USD', 'a scan stored before the currency column gets it from its rows (none when its rows have none)', curs);
ok((await one(`select to_regclass('public.vg_market_scans') a, to_regclass('public.vg_market_listings') b`)).a === null
  && (await one(`select count(*)::int n from pg_proc where proname in ('save_market_scan', 'cleanup_market_scans')`)).n === 0,
  'the market tables and their functions are gone');
const snap = async () => JSON.stringify((await db.query(`select id, vg_event_id, scanned_at, currency, user_id from public.vg_scans order by id`)).rows);
const beforeTwice = await snap();
await db.exec(SCHEMA);
ok(beforeTwice === await snap(), 'running schema.sql again changes nothing');
ok((await one(`select string_agg(market, ',') m from public.vg_scans`)).m === 'viagogo,viagogo,viagogo', 'scans stored before StubHub are viagogo\'s');
const pkCols = async () => (await one(`select string_agg(a.attname, ',' order by k.n) c from pg_constraint c
  cross join lateral unnest(c.conkey) with ordinality k(attnum, n) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.vg_scan_days'::regclass and c.contype = 'p'`)).c;
ok(await pkCols() === 'market,vg_event_id,day', 'the daily records\' key moves to (market, event, day)', await pkCols());

ok((await as(B, `select count(*)::int n from public.vg_scans where user_id = $1`, [A])).rows[0].n === 2, 'a teammate reads the scans someone else stored');
ok((await as(X, 'select * from public.vg_scans')).rows.length === 0, 'a stranger reads none');

const ago = m => new Date(Date.now() - m * 60000).toISOString();
const vRow = over => JSON.stringify(Object.assign({
  vg_event_id: '161613600', event_key: 'ebileta:2153', name: 'Albania vs Serbia', start_text: '2026-12-20T20:45:00',
  scanned_at: ago(120), signed_in: true, complete: true, shown: 2, total: 2, listings: 2, currency: 'EUR',
  rows: [listing('1', 80, 2), listing('2', 90, 4)], summary: { v: 1, kind: 'in|EUR', listings: 2, tickets: 6 }, saved_by: 'PC 1'
}, over));
const saveV = (who, row, replace = null, auto = false) =>
  as(who, 'select public.save_vg_scan($1::jsonb, $2::bigint, $3::boolean) r', [row, replace, auto]).then(x => x.rows[0].r);
const errV = (...a) => saveV(...a).then(() => '', e => e.message);
const idsOf = async ev => (await db.query(`select id from public.vg_scans where vg_event_id = $1 order by scanned_at`, [ev])).rows.map(r => Number(r.id));

const s1 = await saveV(A, vRow());
const r1 = (await db.query(`select * from public.vg_scans where id = $1`, [s1.id])).rows[0];
ok(s1.stored === true && r1 && r1.user_id === A && r1.currency === 'EUR' && r1.summary.kind === 'in|EUR' && r1.saved_by === 'PC 1'
  && r1.event_key === 'ebileta:2153' && r1.complete === true && r1.rows.length === 2, 'a member adds a scan: who stored it, its currency, its summary and rows', { s1, r1 });
const recentV = await saveV(B, vRow({ scanned_at: ago(80), saved_by: 'PC 2' }), null, true);
ok(recentV.stored === false && recentV.reason === 'recent' && recentV.by === 'PC 1', 'an automatic save 40 minutes after the newest is not stored, and says who stored that one', recentV);
const s2 = await saveV(B, vRow({ scanned_at: ago(70), saved_by: 'PC 2' }), null, true);
ok(s2.stored === true, 'an automatic save 50 minutes after the newest is stored', s2);
const t3 = ago(60);
const s3 = await saveV(A, vRow({ scanned_at: t3 }), s2.id);
/* 7.17.0 (docs/plans/listing-scans.md D35): a scan by hand enrols its page in the schedule */
const enrolledRow = async (ev, market = 'viagogo') => one(`select * from public.vg_scan_enrolled where market = '${market}' and vg_event_id = '${ev}'`);
{
  const e = await enrolledRow('161613600');
  ok(s1.enrolled === true && e && e.user_id === A && new Date(e.since).getTime() === new Date(r1.scanned_at).getTime(),
    'the first scan stored by hand enrols its page: who and when', { s1, e });
  ok(s2.enrolled === false && s3.enrolled === false, 'later stores answer enrolled: false (already in)', { s2, s3 });
  const autoOnly = await saveV(B, vRow({ vg_event_id: '161613640', scanned_at: ago(30) }), null, true);
  ok(autoOnly.stored === true && autoOnly.enrolled === false && !(await enrolledRow('161613640')),
    'a scheduled store never enrols a page', autoOnly);
  ok((await as(B, 'select count(*)::int n from public.vg_scan_enrolled')).rows[0].n >= 1 && (await as(X, 'select * from public.vg_scan_enrolled')).rows.length === 0,
    'the team reads the enrolled pages, a stranger does not');
}
ok(s3.stored === true && Number(s3.replaced) === Number(s2.id) && (await idsOf('161613600')).join() === [s1.id, s3.id].join(),
  'a save that replaces the newest deletes it and adds itself, in one step', { s3, ids: await idsOf('161613600') });
const staleV = await saveV(A, vRow({ scanned_at: ago(50) }), s1.id);
ok(staleV.stored === false && staleV.reason === 'stale', 'replacing a scan that is no longer the newest is refused: stale', staleV);
const staleNone = await saveV(A, vRow({ vg_event_id: '161613601', scanned_at: ago(50) }), s1.id);
ok(staleNone.stored === false && staleNone.reason === 'stale', 'and so is replacing on an event with no scan stored', staleNone);
const olderV = await saveV(A, vRow({ scanned_at: ago(100) }));
ok(olderV.stored === false && olderV.reason === 'older', 'a scan older than the newest stored one is not stored: older', olderV);
const dupV = await saveV(B, vRow({ scanned_at: t3 }));
ok(dupV.stored === false && dupV.reason === 'duplicate', 'the same event and time twice is stored once: duplicate', dupV);
ok(/bad_scan/.test(await errV(A, vRow({ vg_event_id: '161613602', complete: false }))), 'a partial scan is refused');
ok(/bad_scan/.test(await errV(A, vRow({ vg_event_id: '161613602', rows: [] }))), 'so is one with no listings');
ok(/bad_scan/.test(await errV(A, vRow({ vg_event_id: '161613602', summary: null }))), 'or no summary');
ok(/bad_scan/.test(await errV(A, vRow({ vg_event_id: '161613602', scanned_at: ago(25 * 60) }))), 'or a scan more than a day old');
ok(/bad_scan/.test(await errV(A, vRow({ vg_event_id: '161613602', scanned_at: ago(-15) }))), 'or one 15 minutes in the future');
ok(/bad_scan/.test(await errV(A, vRow({ vg_event_id: '1234', scanned_at: ago(5) }))), 'or no real event ID');
ok(/not_member/.test(await errV(X, vRow({ vg_event_id: '161613602', scanned_at: ago(5) }))), 'a stranger cannot store one');
const unk = await saveV(A, vRow({ vg_event_id: '161613603', event_key: 'ebileta:9999', scanned_at: ago(5) }));
ok(unk.stored === true && (await one(`select event_key from public.vg_scans where id = ${Number(unk.id)}`)).event_key === null,
  'an event key that is not tracked is stored as none, never a reason to refuse', unk);

/* 7.17.0 (docs/plans/listing-scans.md T7, D34): a scan's scope and labels */
{
  const scope = { kind: 'picked', codes: ['E106'], ids: ['1777148', 1777149] };
  ok((await one(`select scope, labels from public.vg_scans where id = ${Number(s1.id)}`)).scope === null, 'a scan sent without a scope stores none: Everything');
  const z = await saveV(A, vRow({ vg_event_id: '161613620', scanned_at: ago(30), rows: [], listings: 0, shown: 0, total: 0, scope }));
  const zRow = z.stored ? await one(`select scope, labels, listings from public.vg_scans where id = ${Number(z.id)}`) : {};
  ok(z.stored === true && zRow.scope && zRow.scope.kind === 'picked' && zRow.scope.ids.length === 2 && zRow.labels === null && zRow.listings === 0,
    'a scoped scan with 0 listings is stored: nobody selling in those sectors is real data', { z, zRow });
  ok(/bad_scan: 1 to 5000 listings/.test(await errV(A, vRow({ vg_event_id: '161613621', scanned_at: ago(30), rows: [] }))), 'an unscoped one with 0 is still refused');
  const compactRows = [{ id: '1', k: '9', price: 80, qtyMin: 1, qtyMax: 2 }, { id: '2', k: '9', price: 90, qtyMax: 4 }];
  const c = await saveV(A, vRow({ vg_event_id: '161613622', scanned_at: ago(30), rows: compactRows, labels: { 9: 'E106' }, scope,
    summary: { v: 1, kind: 'in|EUR', listings: 2, tickets: 6, outside: { 1777150: { listings: 3, min: 70 } } } }));
  const cRow = c.stored ? await one(`select rows, labels, summary from public.vg_scans where id = ${Number(c.id)}`) : {};
  ok(c.stored === true && cRow.labels['9'] === 'E106' && cRow.rows[0].label === undefined && cRow.summary.outside['1777150'].listings === 3,
    'compact rows are stored with their labels, and the summary with the sections outside the scope', { c, cRow });
  const manual = await saveV(B, vRow({ vg_event_id: '161613622', scanned_at: ago(25), scope }));
  ok(manual.stored === true, 'a scan by hand 5 minutes after the newest is stored (never refused as recent)', manual);
  const flags = async ev => (await db.query(`select resets from public.vg_scans where vg_event_id = $1 order by scanned_at`, [ev])).rows.map(r => r.resets);
  ok(JSON.stringify(await flags('161613622')) === '[false,false]', 'scoped scans by hand do not restart the timer unless they say so (D23)');
  const sched = await saveV(B, vRow({ vg_event_id: '161613622', scanned_at: ago(20), scope }), null, true);
  ok(sched.stored === true && JSON.stringify(await flags('161613622')) === '[false,false,true]',
    'so a scheduled one 5 minutes after them is stored, and restarts it', sched);
  const again = await saveV(A, vRow({ vg_event_id: '161613622', scanned_at: ago(15), scope }), null, true);
  ok(again.stored === false && again.reason === 'recent' && again.by === 'PC 1', 'a scheduled one within 50 minutes of the one that restarted the timer is not: recent', again);
  const covering = await saveV(A, vRow({ vg_event_id: '161613624', scanned_at: ago(40), scope, resets: true }));
  const afterCover = await saveV(B, vRow({ vg_event_id: '161613624', scanned_at: ago(30), scope }), null, true);
  ok(covering.stored === true && afterCover.reason === 'recent', 'a scan by hand that covered the whole scope restarts it (resets: true)', afterCover);
  await saveV(A, vRow({ vg_event_id: '161613625', scanned_at: ago(40), resets: false }));
  ok(JSON.stringify(await flags('161613625')) === '[true]', 'a scan of Everything always restarts it, whatever it says');
  const due = Object.fromEntries((await as(B, `select * from public.vg_scan_resets('{161613622,161613624,161613625,161613626}')`)).rows.map(r => [r.vg_event_id, r]));
  ok(Object.keys(due).sort().join() === '161613622,161613624,161613625', 'vg_scan_resets: the newest scan of each event that restarted the timer; none for one never scanned', due);
  ok(Math.abs(Date.parse(due['161613622'].scanned_at) - (Date.now() - 20 * 60000)) < 5 * 60000, 'the scheduled one, not the scans by hand around it', due['161613622']);
  ok((await as(X, `select * from public.vg_scan_resets('{161613622}')`)).rows.length === 0, 'a stranger gets nothing');
  ok((await as(A, `select * from public.vg_scan_resets('{161613622}', 'stubhub')`)).rows.length === 0, 'one platform at a time');
  const badScan = (over) => errV(A, vRow(Object.assign({ vg_event_id: '161613623', scanned_at: ago(10) }, over)));
  for (const [what, over, re] of [
    ['a scope of another kind', { scope: { kind: 'all', codes: [], ids: [] } }, /bad_scan: scope is/],
    ['a scope that is no object', { scope: ['E106'] }, /bad_scan: scope is/],
    ['a scope without its ids', { scope: { kind: 'picked', codes: ['E106'] } }, /bad_scan: scope is/],
    ['a section ID that is no number', { scope: { kind: 'picked', codes: [], ids: ['17a'] } }, /bad_scan: a scope holds/],
    ['3001 section IDs', { scope: { kind: 'stands', codes: [], ids: Array.from({ length: 3001 }, (_, i) => String(i + 1)) } }, /bad_scan: a scope holds/],
    ['a sector code over 40', { scope: { kind: 'listed', codes: ['x'.repeat(41)], ids: [] } }, /bad_scan: a scope holds/],
    ['labels that are no object', { labels: ['E106'] }, /bad_scan: labels are an object/],
    ['a label over 120', { labels: { 9: 'x'.repeat(121) } }, /bad_scan: labels hold/],
    ['a label that is no text', { labels: { 9: 5 } }, /bad_scan: labels hold/],
    ['a summary.outside that is no object', { summary: { v: 1, outside: [1] } }, /bad_scan: summary.outside is an object/]
  ]) ok(re.test(await badScan(over)), `save_vg_scan refuses ${what}`);
  ok((await saveV(A, vRow({ vg_event_id: '161613623', scanned_at: ago(10), scope: null }))).stored === true, 'a scope of null is Everything');
}

/* 7.17.0 (D36, T14): any scan can be deleted; the scan measured against it gets its changes again */
const delV = (who, id, next = null, delta = null) =>
  as(who, 'select public.delete_vg_scan($1::bigint, $2::bigint, $3::jsonb) r', [id, next, delta === null ? null : JSON.stringify(delta)]).then(x => x.rows[0].r);
const delOld = (who, id) => as(who, 'select public.delete_vg_scan($1::bigint) r', [id]).then(x => x.rows[0].r);
const delNewest = await delOld(B, s3.id);
ok(delNewest.deleted === true && (await idsOf('161613600')).join() === String(s1.id), 'a 7.16.0 PC\'s call deletes the newest scan, by anyone on the team', delNewest);
ok((await delV(A, 987654321)).reason === 'gone', 'a scan that is not there: gone');
ok(/not_member/.test(await as(X, 'select public.delete_vg_scan($1::bigint)', [s1.id]).then(() => '', e => e.message)), 'a stranger cannot delete one');
{
  const ev = '161613630';
  const sum = (fromId, gone) => ({ v: 1, kind: 'in|EUR', listings: 2, tickets: 6,
    delta: fromId ? { from: 1, fromId: String(fromId), gone: { listings: gone, tickets: gone, value: 0 } } : null });
  const c1 = await saveV(A, vRow({ vg_event_id: ev, scanned_at: ago(40), summary: sum(null) }));
  const c2 = await saveV(A, vRow({ vg_event_id: ev, scanned_at: ago(30), summary: sum(c1.id, 5) }));
  const c3 = await saveV(A, vRow({ vg_event_id: ev, scanned_at: ago(20), summary: sum(c2.id, 7) }));
  const summaryOf = async id => (await one(`select summary from public.vg_scans where id = ${Number(id)}`)).summary;
  const nn = await delOld(B, c2.id);
  ok(nn.deleted === false && nn.reason === 'not_newest' && Number(nn.next) === Number(c3.id) && (await idsOf(ev)).length === 3,
    'a scan another depends on, sent with no next (a 7.16.0 PC): not_newest, and nothing goes', nn);
  const ch = await delV(B, c2.id, c1.id, { fromId: String(c1.id) });
  ok(ch.deleted === false && ch.reason === 'changed' && Number(ch.next) === Number(c3.id) && (await idsOf(ev)).length === 3,
    'the wrong next scan: changed, and nothing goes', ch);
  ok(/bad_delta/.test(await delV(B, c2.id, c3.id, [1]).then(() => '', e => e.message)), 'changes that are no object are refused');
  const mid = await delV(B, c2.id, c3.id, { from: 1, fromId: String(c1.id), gone: { listings: 9, tickets: 9, value: 0 } });
  const s3sum = await summaryOf(c3.id);
  ok(mid.deleted === true && Number(mid.next) === Number(c3.id) && (await idsOf(ev)).join() === [c1.id, c3.id].map(Number).join()
    && s3sum.delta.fromId === String(c1.id) && s3sum.delta.gone.listings === 9 && s3sum.listings === 2 && s3sum.kind === 'in|EUR',
    'a scan in the middle is deleted, by anyone, and the next one\'s changes now run from the one before (the rest of its summary kept)', { mid, s3sum });
  const first = await delV(A, c1.id, c3.id, null);
  ok(first.deleted === true && (await summaryOf(c3.id)).delta === null && (await summaryOf(c3.id)).listings === 2,
    'the oldest goes too: the next one\'s changes are cleared (nothing stored before it)', first);
  const last = await delV(A, c3.id);
  ok(last.deleted === true && last.next === null && (await idsOf(ev)).length === 0, 'and the last one, with nothing after it', last);
  ok(!!(await enrolledRow(ev)), 'deleting every scan of a page leaves it enrolled (its interval Off stops it)');
}

for (const [what, sql] of [
  ['insert a scan', `insert into public.vg_scans (vg_event_id, scanned_at) values ('161600002', now())`],
  ['change a scan', `update public.vg_scans set listings = 0`],
  ['delete a scan', `delete from public.vg_scans`],
  ['insert a day', `insert into public.vg_scan_days (vg_event_id, day, summary) values ('161600002', '2026-11-01', '{}')`],
  ['change a day', `update public.vg_scan_days set scans = 0`],
  ['delete a day', `delete from public.vg_scan_days`],
  ['enrol a page', `insert into public.vg_scan_enrolled (market, vg_event_id) values ('viagogo', '161600002')`],
  ['change an enrolled page', `update public.vg_scan_enrolled set since = now()`],
  ['take a page out', `delete from public.vg_scan_enrolled`]
]) ok(/permission denied/.test(await fails(A, sql)), `nobody, a member neither, may ${what} straight`);

/* daily records: one UTC day 8 days back is due, 7 days back is not */
const dayIso = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const D7 = dayIso(7), D8 = dayIso(8), D9 = dayIso(9);
const putScan = async (at, name) => Number((await db.query(`insert into public.vg_scans (user_id, vg_event_id, event_key, name, start_text, scanned_at, signed_in, complete, listings, currency, rows, summary)
  values ($1, '161613700', 'ebileta:2153', $2, '2026-12-20T20:45:00', $3, true, true, 1, 'EUR', $4::jsonb, '{"v":1}') returning id`,
  [A, name, at, JSON.stringify([listing('1', 80, 2)])])).rows[0].id);
const d8 = [await putScan(`${D8}T00:00:00Z`, 'Old name'), await putScan(`${D8}T12:00:00Z`, 'Old name'), await putScan(`${D8}T23:59:59.999Z`, 'Newest name')];
const d7 = await putScan(`${D7}T00:00:00Z`, 'Next day');
const daySum = JSON.stringify({ v: 1, day: D8, main: 'in|EUR', kinds: {} });
const compactV = (who, day, ids, sum = daySum) =>
  as(who, 'select public.compact_vg_day($1, $2::date, $3::bigint[], $4::jsonb) r', ['161613700', day, ids, sum]).then(x => x.rows[0].r);
ok((await compactV(A, D7, [d7])).reason === 'not_due', 'a day that ended less than 168 hours ago is not rolled up: not_due');
ok((await compactV(A, D9, [])).reason === 'empty', 'a day with no scans: empty');
ok((await compactV(A, D8, d8.slice(0, 2))).reason === 'changed', 'the ids the PC read miss one of the day\'s scans: changed');
ok((await compactV(A, D8, d8.concat(d7))).reason === 'changed', 'or hold one more: changed');
ok(/not_member/.test(await compactV(X, D8, d8).then(() => '', e => e.message)), 'a stranger cannot roll a day up');
ok(/bad_day/.test(await compactV(A, D8, d8, 'null').then(() => '', e => e.message)), 'a day with no summary is refused');
const done = await compactV(A, D8, d8.slice().reverse());
const dayRow = (await db.query(`select * from public.vg_scan_days where vg_event_id = '161613700' and day = $1`, [D8])).rows[0];
ok(done.done === true && done.scans === 3 && dayRow && dayRow.scans === 3 && dayRow.name === 'Newest name' && dayRow.event_key === 'ebileta:2153'
  && dayRow.start_text === '2026-12-20T20:45:00' && dayRow.made_by === A && dayRow.summary.main === 'in|EUR',
  'done: the day\'s record is made, with the name, start and event of its newest scan', { done, dayRow });
ok((await idsOf('161613700')).join() === String(d7), 'and the day\'s scans are gone; the next day\'s stays');
const late = await putScan(`${D8}T13:00:00Z`, 'Late');
const exists = await compactV(A, D8, [late]);
ok(exists.done === false && exists.reason === 'exists' && (await idsOf('161613700')).includes(late), 'a day that already has its record: exists, and its scans stay', exists);
await db.query(`delete from public.vg_scans where id = $1`, [late]);
ok((await as(B, 'select count(*)::int n from public.vg_scan_days')).rows[0].n === 1 && (await as(X, 'select * from public.vg_scan_days')).rows.length === 0,
  'the team reads the daily records, a stranger does not');
await as(A, 'select public.cleanup_old()');
ok((await one(`select count(*)::int n from public.vg_scans where scanned_at < '2026-11-13'`)).n === 3, 'cleanup_old() leaves scans alone: days roll them up');

console.log('\n== StubHub scans (docs/plans/stubhub.md phase 2): the same tables, by market');
{
  const shRow = over => vRow(Object.assign({ market: 'stubhub', vg_event_id: '161613600', currency: 'USD', summary: { v: 1, kind: 'sh|USD', listings: 2, tickets: 6 } }, over));
  const vgNewest = (await idsOf('161613600')).slice(-1)[0];
  const vgAt = (await one(`select scanned_at from public.vg_scans where id = ${vgNewest}`)).scanned_at;
  const sh1 = await saveV(A, shRow({ scanned_at: new Date(vgAt).toISOString() }));
  ok(sh1.stored === true && (await one(`select market from public.vg_scans where id = ${Number(sh1.id)}`)).market === 'stubhub',
    'a StubHub scan with the same number and time as a viagogo one is stored apart', sh1);
  ok(sh1.enrolled === true && !!(await enrolledRow('161613600', 'stubhub')), 'a StubHub page is enrolled on its own (D35: per platform)', sh1);
  const shAuto = await saveV(B, shRow({ scanned_at: ago(5) }), null, true);
  ok(shAuto.stored === true, 'the hour\'s rule counts the platform\'s own scans only (viagogo stored one 5 minutes before)', shAuto);
  const shRecent = await saveV(B, shRow({ scanned_at: ago(1) }), null, true);
  ok(shRecent.stored === false && shRecent.reason === 'recent', 'and stops a second automatic StubHub save within 50 minutes', shRecent);
  const oldCall = await saveV(A, vRow({ vg_event_id: '161613610', scanned_at: ago(4) }));
  ok(oldCall.stored && (await one(`select market from public.vg_scans where id = ${Number(oldCall.id)}`)).market === 'viagogo',
    'an older PC\'s save (no market) is viagogo\'s', oldCall);
  ok(/bad_scan/.test(await errV(A, shRow({ market: 'ebay', vg_event_id: '161613611', scanned_at: ago(3) }))), 'a market that is not a platform is refused');
  const vgOfIt = (await idsOf('161613600')).length;
  const olderSh = await delV(B, sh1.id);
  ok(olderSh.deleted === true && (await idsOf('161613600')).length === vgOfIt - 1, 'an older StubHub scan can go too (D36), and only it', olderSh);
  ok((await delV(B, shAuto.id)).deleted === true && (await idsOf('161613600')).length === vgOfIt - 2, 'and the newest: deleting is its platform\'s alone');
  await db.query(`delete from public.vg_scans where market = 'stubhub'`);
  /* a StubHub day rolls up into its own record, next to viagogo's of the same number and day */
  const D10 = dayIso(10);
  const putSh = async at => Number((await db.query(`insert into public.vg_scans (user_id, market, vg_event_id, name, scanned_at, complete, listings, currency, rows, summary)
    values ($1, 'stubhub', '161613700', 'Sh name', $2, true, 1, 'USD', '[]', '{"v":1}') returning id`, [A, at])).rows[0].id);
  const vgD10 = await putScan(`${D10}T10:00:00Z`, 'Vg name');
  const shD10 = [await putSh(`${D10}T09:00:00Z`), await putSh(`${D10}T11:00:00Z`)];
  const compactM = (day, ids, market) => as(A, 'select public.compact_vg_day($1, $2::date, $3::bigint[], $4::jsonb, $5) r', ['161613700', day, ids, daySum, market]).then(x => x.rows[0].r);
  ok((await compactM(D10, shD10.concat(vgD10), 'stubhub')).reason === 'changed', 'a StubHub day is its StubHub scans alone');
  const shDone = await compactM(D10, shD10, 'stubhub');
  ok(shDone.done === true && shDone.scans === 2 && (await idsOf('161613700')).includes(vgD10), 'StubHub\'s day becomes its record; viagogo\'s scan of that day stays', shDone);
  const vgDone = await compactV(A, D10, [vgD10]);
  const days = (await db.query(`select market, name from public.vg_scan_days where vg_event_id = '161613700' and day = $1 order by market`, [D10])).rows;
  ok(vgDone.done === true && days.map(d => d.market + ':' + d.name).join() === 'stubhub:Sh name,viagogo:Vg name',
    'and viagogo\'s (an older PC\'s call, no market) its own, the same number and day', days);
  await db.query(`delete from public.vg_scan_days where day = $1`, [D10]);
}

const vsA = (await as(A, 'select public.sync_status() s')).rows[0].s, vsB = (await as(B, 'select public.sync_status() s')).rows[0].s;
const teamCount = (await one(`select count(*)::int n from public.vg_scans`)).n;
ok(vsA.vgScans === vsB.vgScans && vsA.vgScans.endsWith(`|${teamCount}`) && /\|1$/.test(vsA.vgDays),
  'sync status counts the team\'s scans for everyone, and its daily records', { a: vsA.vgScans, b: vsB.vgScans, days: vsA.vgDays, teamCount });

console.log('\n== viagogo last sales: the repeats the scan saved before core 3.4.1 go');
/* two nights of one show (one name): the old scan saved each one's sale again every round */
const lastSale = (ev, at, section, tickets, price, listing) => as(A, `insert into public.vg_last_sales
  (vg_key, vg_event_id, title, section, tickets, price, currency, listing_id, first_seen, last_seen)
  values ('dualiparadicaloptimismtour', $1, 'Dua Lipa - Radical Optimism Tour', $2, $3, $4, 'USD', $5, $6, $6)`,
  [ev, section, tickets, price, listing, at]);
await lastSale('161613530', '2026-11-28T09:00:00Z', 'N207', 2, 120, '14514628268');
await lastSale('161613531', '2026-11-28T09:01:00Z', 'S105', 4, 300, '14514699999');
await lastSale('161613530', '2026-11-28T09:30:00Z', 'N207', 2, 120, '14514628268');
await lastSale('161613531', '2026-11-28T09:31:00Z', 'S105', 4, 300, '14514699999');
await lastSale('161613530', '2026-11-28T10:00:00Z', 'N207', 2, 120, '14514628268');
/* real sales: a new one, then the first look again from another listing */
await lastSale('161613530', '2026-11-28T10:30:00Z', 'E106', 1, 80, '14514600001');
await lastSale('161613530', '2026-11-28T11:00:00Z', 'N207', 2, 120, '14514600002');
/* a toast with no event ID is left alone, repeat or not */
await lastSale('', '2026-11-28T11:00:00Z', 'N207', 2, 120, '');
await lastSale('', '2026-11-28T11:30:00Z', 'N207', 2, 120, '');
/* one sale whose display price moved with the rate: the same listing, whatever the cents */
await lastSale('161613532', '2026-11-28T12:00:00Z', 'N207', 2, 185.26, '14514628300');
await lastSale('161613532', '2026-11-28T12:30:00Z', 'N207', 2, 185.28, '14514628300');
await lastSale('161613532', '2026-11-28T13:00:00Z', 'N207', 2, 185.26, '14514628300');
/* toasts with no listing: within 2% is a repeat, more is another sale */
await lastSale('161613532', '2026-11-28T13:30:00Z', 'E106', 1, 90, '');
await lastSale('161613532', '2026-11-28T14:00:00Z', 'E106', 1, 90.5, '');
await lastSale('161613532', '2026-11-28T14:30:00Z', 'E106', 1, 99, '');
await db.exec(SCHEMA);
const lastSales = (await as(B, `select vg_event_id, section, listing_id, price from public.vg_last_sales order by vg_event_id, first_seen`)).rows
  .map(r => `${r.vg_event_id || '-'}:${r.section}:${r.listing_id || '-'}:${Number(r.price)}`);
ok(lastSales.join() === ['-:N207:-:120', '-:N207:-:120', '161613530:N207:14514628268:120', '161613530:E106:14514600001:80', '161613530:N207:14514600002:120',
  '161613531:S105:14514699999:300', '161613532:N207:14514628300:185.26', '161613532:E106:-:90', '161613532:E106:-:99'].join(),
  'each night keeps its sale once, a drifting price once; real sales and rows with no event ID stay', lastSales);
await db.exec(SCHEMA);
ok((await db.query('select count(*)::int n from public.vg_last_sales')).rows[0].n === 9, 'running schema.sql again removes nothing more');

console.log('\n== viagogo last sales: kept in dollars, one row per sale whoever read it (2026-12-02)');
/* the team's rate that day: 82 lek a dollar */
await db.query(`insert into public.fx_rates (day, lek_per, source) values ('2026-12-01', '{"USD": 82, "EUR": 95.6}', 'test')`);
const read = (ev, at, section, tickets, price, currency, listing) => as(A, `insert into public.vg_last_sales
  (vg_key, vg_event_id, title, section, tickets, price, currency, listing_id, first_seen, last_seen)
  values ('x', $1, 'x', $2, $3, $4, $5, $6, $7, $7)`, [ev, section, tickets, price, currency, listing, at]);
/* Max Amini, as the screenshots showed it: viagogo's answer "BLOCK E", a sell page's toast "E" */
await read('161700018', '2026-12-01T17:39:00Z', 'BLOCK E', 2, 116.93, 'USD', '14600000001');
await read('161700018', '2026-12-01T18:39:00Z', 'E', 2, 116.93, 'USD', '');
await read('161700018', '2026-12-01T18:58:00Z', 'BLOCK E', 2, 116.93, 'USD', '14600000001');
await read('161700018', '2026-12-01T20:43:00Z', 'BLOCK E', 2, 65.98, 'USD', '14600000002');
await read('161700018', '2026-12-01T22:51:00Z', 'E', 2, 65.98, 'USD', '');
await read('161700018', '2026-12-01T23:14:00Z', 'BLOCK E', 2, 65.98, 'USD', '14600000002');
/* a sale read in lek first, then in dollars by a toast and by the scan */
await read('161700018', '2026-12-01T23:38:00Z', 'BLOCK E', 2, 8722, 'ALL', '14600000003');
await read('161700018', '2026-12-01T23:53:00Z', 'E', 2, 106.35, 'USD', '');
await read('161700018', '2026-12-01T23:59:00Z', 'BLOCK E', 2, 106.35, 'USD', '14600000003');
await read('161700018', '2026-12-02T00:10:00Z', 'BLOCK B', 2, 196.08, 'USD', '14600000004');
/* Backstreet Boys: one listing, dollars and lek taking turns */
await read('161700099', '2026-12-01T20:34:00Z', '201', 6, 2937.08, 'USD', '14600000005');
await read('161700099', '2026-12-01T20:58:00Z', '201', 6, 240867, 'ALL', '14600000005');
await read('161700099', '2026-12-01T21:15:00Z', '201', 6, 2937.08, 'USD', '14600000005');
await db.exec(SCHEMA);
const kept = (await as(B, `select vg_event_id, section, listing_id, price, currency from public.vg_last_sales
  where vg_event_id in ('161700018', '161700099') order by vg_event_id, first_seen`)).rows
  .map(r => `${r.vg_event_id}:${r.section}:${r.listing_id || '-'}:${Number(r.price)} ${r.currency}`);
ok(kept.join() === ['161700018:BLOCK E:14600000001:116.93 USD', '161700018:BLOCK E:14600000002:65.98 USD', '161700018:BLOCK E:14600000003:106.37 USD',
  '161700018:BLOCK B:14600000004:196.08 USD', '161700099:201:14600000005:2937.08 USD'].join(),
  'one row per sale whoever read it, and the lek one in dollars at the day\'s rate', kept);
ok((await db.query(`select count(*)::int n from public.vg_last_sales where currency not in ('USD', '')`)).rows[0].n === 0, 'no last sale left in another currency');
await db.exec(SCHEMA);
ok((await db.query('select count(*)::int n from public.vg_last_sales')).rows[0].n === 14, 'running schema.sql again changes nothing more');
await db.query(`delete from public.fx_rates where day = '2026-12-01'`);

console.log('\n== shared tickets: teammates who buy together');
await as(A, `insert into public.buy_accounts (id, user_id, email) values ('accs', $1, 'shared@example.com')`, [A]);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty, price, spent_all) values ('ps1', $1, 'accs', 'ebileta:2153', 5, 3000, 15000)`, [A]);
for (const n of [1, 2, 3, 4, 5]) await as(A, `insert into public.tickets (id, purchase_id, page, row_label, seat, serial, price) values ($1, 'ps1', $2, 'P', $3, $4, 3000)`, ['s' + n, n, String(n), 'SH ' + n]);
const lstOf = (who, id, market = 'viagogo', payout = null) => as(who, `insert into public.listings (listing_id, user_id, event_key, status, tickets, market, price, payout, currency)
  values ($1, $2, 'ebileta:2153', 'Active', 4, $3, 100, $4, 'USD')`, [id, who, market, payout]);
await lstOf(A, '15000000001', 'viagogo', 360);
await lstOf(A, 'sh:6001', 'stubhub');
await lstOf(B, '15000000002', 'viagogo', 350);
await lstOf(B, 'sh:6002', 'stubhub');
await lstOf(B, '15000000003');
const linkS = (who, l, t) => as(who, 'insert into public.listing_tickets (listing_id, ticket_id) values ($1, $2)', [l, t]);
const shareIt = (who, id, ids, members) => as(who, `select public.save_share($1, 'ps1', $2::text[], $3::jsonb) s`, [id, `{${ids.join(',')}}`, JSON.stringify(members)]);
const AB = [{ user: A, qty: 2 }, { user: B, qty: 2 }];
const four = ['s1', 's2', 's3', 's4'];

ok(/ticket_not_yours/.test(await err(linkS(B, '15000000002', 's1'))), 'before it is shared, a teammate cannot put the ticket on their listing');
ok(/lot_not_yours/.test(await err(shareIt(B, 'g1', four, AB))), 'only the buyer shares a lot');
ok(/row-level security/.test(await fails(A, `insert into public.shares (id, purchase_id, members) values ('gx', 'ps1', $1::jsonb)`, [JSON.stringify(AB)])), 'a share is written only through save_share');
ok(/share_members/.test(await err(shareIt(A, 'g1', four, [{ user: B, qty: 2 }, { user: A, qty: 2 }]))), 'the buyer comes first');
ok(/share_members/.test(await err(shareIt(A, 'g1', four, [{ user: A, qty: 2 }, { user: X, qty: 2 }]))), 'only teammates are in a share');
ok(/share_qty/.test(await err(shareIt(A, 'g1', four, [{ user: A, qty: 2 }, { user: B, qty: 1 }]))), 'the shares add up to the tickets shared');
ok(/share_qty/.test(await err(shareIt(A, 'g1', four, [{ user: A, qty: 3.5 }, { user: B, qty: 0.5 }]))), 'each share is a whole number, 1 or more');

/* shared, put on B's listing, then given up: B's link goes with it */
await shareIt(A, 'g0', four, AB);
await linkS(B, '15000000002', 's1');
ok((await as(A, `select public.drop_share('g0') d`)).rows[0].d === true, 'the buyer stops sharing before anything sold');
ok((await db.query(`select count(*)::int n from public.listing_tickets where ticket_id = 's1'`)).rows[0].n === 0 &&
  (await db.query(`select count(*)::int n from public.tickets where share_id is not null`)).rows[0].n === 0,
  'its tickets are the buyer\'s alone again, off the teammate\'s listing');

ok((await shareIt(A, 'g1', four, AB)).rows[0].s === 'g1', 'the buyer shares 4 of the lot\'s 5 tickets, 2 each');
ok((await as(B, 'select id from public.shares')).rows.length === 1 && (await as(X, 'select id from public.shares')).rows.length === 0, 'the member reads the share, a stranger does not');
const sl = (await as(B, 'select * from public.shared_lots')).rows;
ok(sl.length === 1 && Number(sl[0].spent_all) === 15000 && !('account_id' in sl[0]) && !('notes' in sl[0]), 'the member sees the lot and what it cost, not its account or notes', sl);
const stB = (await as(B, 'select id from public.shared_tickets order by id')).rows.map(r => r.id);
ok(stB.join() === four.join(), 'the member sees the 4 shared tickets, not the 5th', stB);
ok((await as(A, 'select * from public.shared_tickets')).rows.length === 0, 'the buyer reads their own tickets as before, not through the view');
ok((await as(B, 'select * from public.tickets')).rows.length === 0, 'the tickets table itself stays its owner\'s');
ok(/permission denied/.test(await fails(B, `update public.shared_tickets set seat = 'x'`)), 'the shared views cannot be written through');

for (const t of four) { await linkS(A, '15000000001', t); await linkS(A, 'sh:6001', t); }
for (const t of four) { await linkS(B, '15000000002', t); await linkS(B, 'sh:6002', t); }
ok((await as(B, `select count(*)::int n from public.listing_tickets where user_id = $1`, [B])).rows[0].n === 8,
  'the member puts the shared tickets on their own viagogo and StubHub listings, while they are on the buyer\'s too');
ok(/ticket_double_listed/.test(await err(linkS(B, '15000000003', 's1'))), 'but not on two active viagogo listings of their own');
ok(/ticket_not_yours/.test(await err(linkS(B, '15000000003', 's5'))), 'nor the ticket not shared');
const slA = (await as(A, 'select listing_id, payout from public.shared_listings order by listing_id')).rows;
ok(slA.map(r => r.listing_id).join() === '15000000002,sh:6002' && Number(slA[0].payout) === 350, 'the buyer sees the member\'s listings of them, with their payout', slA);
ok((await as(B, 'select listing_id from public.shared_listings')).rows.length === 2, 'and the member sees the buyer\'s');
ok((await as(A, `select listing_id from public.shared_listings where listing_id = '15000000003'`)).rows.length === 0, 'never a listing holding nothing shared');
ok((await as(A, 'select * from public.shared_links')).rows.length === 8 && (await as(B, 'select * from public.shared_links')).rows.length === 8, 'each sees the other\'s links of the shared tickets');

/* the member sells on their own viagogo listing */
await as(B, `insert into public.sales (sale_id, user_id, listing_id, tickets, currency, amount, sold_on, sold_at, status) values ('7700', $1, '15000000002', 2, 'USD', 300, current_date, '2026-10-04T21:14:00', 'Complete')`, [B]);
await as(B, `insert into public.sales (sale_id, user_id, tickets, currency, amount, status) values ('7701', $1, 1, 'USD', 100, 'Complete')`, [B]);
ok((await as(A, 'select sale_id from public.shared_sales')).rows.map(r => r.sale_id).join() === '7700', 'the buyer sees the member\'s sale on a listing holding shared tickets (maybe sold), not their other sales');
ok((await as(A, `select named from public.shared_sales where sale_id = '7700'`)).rows[0].named === 0, 'it names no tickets yet');
ok((await as(A, `select sold_at from public.shared_sales where sale_id = '7700'`)).rows[0].sold_at === '2026-10-04T21:14:00', 'with the time it sold');
ok((await as(B, `update public.tickets set sale_id = '7700' where id = 's1' returning 1`)).rows.length === 0, 'the member cannot change the buyer\'s ticket straight');
const sold = (await as(B, `select id, sale_id, sold_at from public.share_sell('{s1,s2}', '7700') order by id`)).rows;
ok(sold.length === 2 && sold.every(t => t.sale_id === '7700' && t.sold_at), 'the member marks which shared tickets their sale took; when they sold is kept', sold);
ok((await as(A, `select named from public.shared_sales where sale_id = '7700'`)).rows[0].named === 2, 'now the sale names two');
ok(/not_member/.test(await err(as(X, `select * from public.share_sell('{s3}', '7700')`))), 'a stranger marks nothing');
ok(/ticket_not_shared/.test(await err(as(B, `select * from public.share_sell('{s5}', '7700')`))), 'nor does the member, on a ticket not shared');
await db.query(`insert into public.sales (sale_id, user_id, tickets) values ('7799', '${X}', 1)`);
ok(/sale_not_yours/.test(await err(as(B, `select * from public.share_sell('{s3}', '7799')`))), 'a sale of someone outside the share takes no shared ticket');
ok(/share_locked/.test(await err(shareIt(A, 'g1', four, [{ user: A, qty: 3 }, { user: B, qty: 1 }]))) &&
  /share_locked/.test(await err(as(A, `select public.drop_share('g1')`))), 'once one has sold, the share stays as it is');

/* the double-sale alarm's Done, by the member, on the buyer's listing */
ok((await as(B, `select public.share_unlink('15000000001', '{s1,s2}') n`)).rows[0].n === 2, 'the member takes the sold tickets off the buyer\'s listing (Done)');
ok((await db.query(`select count(*)::int n from public.listing_tickets where listing_id = '15000000001'`)).rows[0].n === 2, 'the buyer\'s other two stay on it');

/* sold elsewhere, by the member */
const entry = (await as(B, `select public.share_sold_elsewhere('ps1', '{"id":"o1","tickets":["s3"],"price":50,"currency":"EUR","on":"2026-11-20","by":"someone"}') e`)).rows[0].e;
ok(entry.by === B && entry.qty === 1 && entry.at > 0 && entry.tickets[0] === 's3', 'the member records a shared ticket sold elsewhere: by them, and when', entry);
const otherA = (await as(A, `select assigned->'other' o from public.purchases where id = 'ps1'`)).rows[0].o;
ok(otherA.length === 1 && otherA[0].id === 'o1', 'it is on the buyer\'s lot', otherA);
ok((await as(B, `select assigned->'other' o from public.shared_lots`)).rows[0].o[0].id === 'o1', 'and the member sees it');
ok(/share_sold/.test(await err(as(B, `select public.share_sold_elsewhere('ps1', '{"id":"o2","tickets":["s3"]}')`))), 'a ticket sold elsewhere is not sold again');
ok(/ticket_not_shared/.test(await err(as(B, `select public.share_sold_elsewhere('ps1', '{"id":"o3","tickets":["s5"]}')`))), 'nor one not shared');
ok((await as(B, `select public.share_drop_elsewhere('ps1', 'o1') d`)).rows[0].d === true, 'who recorded it undoes it');

/* what the bank credited: only that sale's share of the deposit */
await as(B, `insert into public.deposits (id, user_id, received_on, currency, amount, amount_all) values ('dS', $1, '2026-11-25', 'USD', 390, 31980)`, [B]);
await as(B, `insert into public.deposit_sales (deposit_id, sale_id) values ('dS', '7700'), ('dS', '7701')`);
const bk = (await as(A, `select banked_all, banked_on from public.shared_sales where sale_id = '7700'`)).rows[0];
ok(Math.abs(Number(bk.banked_all) - 31980 * 300 / 400) < 1e-6 && new Date(bk.banked_on).toISOString().slice(0, 10) === '2026-11-25',
  'the buyer reads the lek the bank credited for that sale (its share of the deposit, by amount)', bk);
ok((await as(A, `select * from public.banked('7701')`)).rows.length === 0, 'never for a sale not shared with them');
ok((await as(A, 'select * from public.deposits')).rows.length === 0, 'and never the deposit itself');

/* a reservation on the member's listing */
await as(B, `insert into public.reservations (id, listing_id, tickets) values ('rzS', '15000000002', 1)`);
ok((await as(B, `select id from public.share_reserve('{s4}', 'rzS')`)).rows.length === 1, 'the member picks a shared ticket for their reservation');
ok((await as(A, 'select id from public.shared_reservations')).rows.map(r => r.id).join() === 'rzS', 'the buyer sees it');
ok((await as(A, `select public.join_reservation('rzS', '7700') j`)).rows[0].j === false, 'nobody joins someone else\'s reservation');
await as(B, `select public.confirm_reservation('rzS')`);
await as(B, `insert into public.sales (sale_id, user_id, listing_id, tickets, sold_on) values ('7702', $1, '15000000002', 1, current_date)`, [B]);
const sj = (await db.query(`select sale_id, reservation_id from public.tickets where id = 's4'`)).rows[0];
ok(sj.sale_id === '7702' && sj.reservation_id === null, 'confirmed, its sale read: the buyer\'s shared ticket goes onto the member\'s sale', sj);

/* the PDFs */
await as(A, `update public.tickets set file_path = $1 where id = 's1'`, [`${A}/s1.pdf`]);
await as(A, `update public.tickets set file_path = $1 where id = 's5'`, [`${A}/s5.pdf`]);
await put(A, `${A}/s1.pdf`);
await put(A, `${A}/s5.pdf`);
ok((await as(B, 'select name from storage.objects')).rows.map(r => r.name).join() === `${A}/s1.pdf`, 'the member reads a shared ticket\'s PDF, not the others');
ok((await as(B, `delete from storage.objects where name = '${A}/s1.pdf' returning 1`)).rows.length === 0, 'and cannot delete it');

const ssB = (await as(B, 'select public.sync_status() s')).rows[0].s;
const ssX = (await as(X, 'select public.sync_status() s')).rows[0].s;
ok(/\|1$/.test(ssB.shares) && /\|1$/.test(ssB.sharedLots) && /\|4$/.test(ssB.sharedTickets) && /\|2$/.test(ssB.sharedListings) &&
  /\|6$/.test(ssB.sharedLinks) && /\|0$/.test(ssB.sharedSales) && ssX.shares === '|0' && ssX.sharedTickets === '|0',
  'sync status counts what is shared with you', { aldo: ssB, stranger: [ssX.shares, ssX.sharedTickets] });
ok(/\|23985\.00\|2$/.test((await as(A, 'select public.sync_status() s')).rows[0].s.sharedSales), 'the shared sales\' count moves with what the bank credited',
  (await as(A, 'select public.sync_status() s')).rows[0].s.sharedSales);
await db.exec(SCHEMA);
ok((await db.query(`select count(*)::int n from public.tickets where share_id = 'g1'`)).rows[0].n === 4, 'running schema.sql again keeps the share');

/* gone, so the counts below are as before */
await db.query(`delete from storage.objects where name like '${A}/s%'`);
await db.query(`delete from public.sales where sale_id in ('7700', '7701', '7702', '7799')`);
await db.query(`delete from public.deposits where id = 'dS'`);
await db.query(`delete from public.listings where listing_id in ('15000000001', 'sh:6001', '15000000002', 'sh:6002', '15000000003')`);
await db.query(`delete from public.buy_accounts where id = 'accs'`);
ok((await db.query('select count(*)::int n from public.shares')).rows[0].n === 0, 'deleting the lot deletes its share');

console.log('\n== sync status');
const sa = (await as(A, 'select public.sync_status() s')).rows[0].s;
const sb = (await as(B, 'select public.sync_status() s')).rows[0].s;
const sx = (await as(X, 'select public.sync_status() s')).rows[0].s;
ok(sa.member === true && /\|1$/.test(sa.listings) && sb.listings === '|0' && /\|1$/.test(sb.teamPrices) && /\|1$/.test(sb.fx),
  'each person counts only their own listings; team prices and rates for everyone', { ergi: sa.listings, aldo: sb.listings });
ok(sx.member === false && sx.events === '|0' && sx.teamPrices === '|0', 'a stranger\'s status shows nothing', sx);

console.log('\n== required updates: an outdated extension counts for nothing (2026-12-02)');
/* a request the way PostgREST makes it: its headers in request.headers (client null = no X-Client-Info) */
async function asClient(uid, client, sql, params) {
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    const headers = Object.assign({ accept: 'application/json' }, client === null ? {} : { 'x-client-info': client });
    await tx.query(`select set_config('request.headers', $1, true)`, [JSON.stringify(headers)]);
    return tx.query(sql, params || []);
  });
}
const failsAs = async (uid, client, sql) => { try { await asClient(uid, client, sql); return null; } catch (e) { return e; } };
const OLD = null;                                        // an extension from before 7.13.3: it says nothing
const extV = v => `seat-tracker-extension/${v}`;
const APP = 'supabase-js/2.117.3; runtime=web';          // what the phone app's supabase-js says
const teamBefore = (await db.query('select data from public.team_settings where id = 1')).rows[0].data;
const shareUpdate = (version, minsAgo) => db.query(`update public.team_settings set data = jsonb_set(data, '{update}', $1::jsonb) where id = 1`,
  [JSON.stringify({ version, url: 'https://chromewebstore.google.com/detail/abcdefghijklmnopabcdefghijklmnop', note: '', at: Date.now() - minsAgo * 60000, by: 'Ergi' })]);
const isMember = async client => (await asClient(A, client, 'select public.is_member() m')).rows[0].m;
const eventsSeen = async client => (await asClient(A, client, 'select count(*)::int n from public.events')).rows[0].n;

ok(await isMember(OLD) && await isMember(extV('7.13.3')) && await isMember(APP), 'no update shared: every client counts');
await shareUpdate('7.13.0', 60);
ok(await isMember(OLD), 'an update from before 7.13.3: an extension that says nothing is not judged by it');
await shareUpdate('7.13.3', 5);
ok(await isMember(OLD) && await isMember(extV('7.13.2')), 'shared 5 minutes ago: not required yet (10 minutes to fetch the link)');
await shareUpdate('7.13.3', 11);
ok(!(await isMember(OLD)), 'shared 11 minutes ago: an extension from before 7.13.3 counts as no member');
ok(!(await isMember(extV('7.13.2'))), 'nor an older one that says its version');
ok(await isMember(extV('7.13.3')) && await isMember(extV('7.14.0')), 'the required version and newer are fine');
ok(await isMember(APP), 'the phone app is never refused');
ok((await as(A, 'select public.is_member() m')).rows[0].m === true, 'nor a request with no headers (SQL editor, scheduled clean-up, storage)');
ok(await eventsSeen(OLD) === 0 && await eventsSeen(extV('7.13.3')) > 0, 'an outdated extension reads nothing; an up-to-date one reads the team\'s events');
const write = await failsAs(A, OLD, `insert into public.events (key, site, site_id) values ('efinity:1', 'efinity', '1')`);
ok(write && /row-level security/.test(write.message), 'and it cannot write', write && write.message);
const told = await failsAs(A, extV('7.13.2'), 'select public.sync_status() s');
ok(told && /\(7\.13\.2\) is out of date: the team requires 7\.13\.3 or newer/.test(told.message)
  && /Get it from the Chrome Web Store: https:\/\/chromewebstore\.google\.com\/detail\//.test(told.message),
  'its sync status tells it to update, with the Store link', told && told.message);
const oldTold = await failsAs(A, OLD, 'select public.sync_status() s');
ok(oldTold && /an older version/.test(oldTold.message) && oldTold.hint === 'update_required' && JSON.parse(oldTold.detail).version === '7.13.3',
  'hint update_required, and the update as JSON in the detail', oldTold && { message: oldTold.message, hint: oldTold.hint, detail: oldTold.detail });
const fresh = (await asClient(A, extV('7.13.3'), 'select public.sync_status() s')).rows[0].s;
ok(fresh.member === true && fresh.update && fresh.update.version === '7.13.3', 'an up-to-date extension is a member and sees the required update', fresh.update);
ok((await asClient(A, APP, 'select public.sync_status() s')).rows[0].s.member === true, 'the app syncs as always');
await shareUpdate('7.13.10', 11);
ok(!(await isMember(extV('7.13.9'))) && await isMember(extV('7.13.10')), 'versions compare part by part: 7.13.9 is older than 7.13.10');
ok(!(await isMember('seat-tracker-extension/x')), 'a version it cannot read counts as old');
await db.query('update public.team_settings set data = $1::jsonb where id = 1', [JSON.stringify(teamBefore)]);
ok(await isMember(OLD), 'the link taken back: every PC counts again');

console.log('\n== venues (2026-12-04)');
const seeded = (await db.query(`select id, name, city, country, tz, kind, map_id, aliases, sections from public.venues order by id`)).rows;
const DRAWN = ['air-albania', 'cch-hamburg', 'istanbul-congress-center', 'kongreseve', 'mitsubishi-electric-halle', 'senidah-arena'];
ok(DRAWN.every(id => seeded.some(v => v.id === id)), 'the six drawn venues are in the table', seeded.map(v => v.id));
const airV = seeded.find(v => v.id === 'air-albania') || {};
ok(airV.sections && airV.sections.length === 60 && airV.map_id === 'air-albania' && airV.tz === 'Europe/Tirane' && airV.city === 'Tirana'
  && airV.aliases.includes('Air Albania') && airV.sections.some(x => x.code === 'SKYBOX'), 'with their sections (off-map sectors too), drawing, city, time zone and other spellings', airV.sections && airV.sections.length);
const airStands = Object.fromEntries((airV.sections || []).map(x => [x.code, x.stand || '']));
ok(airStands.E203 === 'E' && airStands.N106 === 'Corners' && airStands.E202 === 'Corners' && airStands.SKYBOX === ''
  && Object.values(airStands).filter(Boolean).length >= 40, 'Air Albania\'s sections come with their stands: the letter, the corners their own, none for the rest', airStands);
const senV = seeded.find(v => v.id === 'senidah-arena') || {};
ok(senV.name === 'Senidah arena' && senV.tz === 'Europe/Belgrade' && senV.aliases.includes('Štark Arena'), 'Belgrade keeps the drawing\'s name, Štark Arena as another spelling', senV);
const cchV = seeded.find(v => v.id === 'cch-hamburg') || {};
ok(cchV.map_id === 'cch-hamburg' && cchV.city === 'Hamburg' && cchV.tz === 'Europe/Berlin' && cchV.sections && cchV.sections.length === 11
  && cchV.sections.some(x => x.code === 'Seitenrang Links'), 'Hamburg: both floors\' 11 sections, in Berlin time', cchV);
ok((await as(B, 'select count(*)::int n from public.venues')).rows[0].n === seeded.length
  && (await as(X, 'select count(*)::int n from public.venues')).rows[0].n === 0, 'the team reads the venues; a stranger reads none');
await as(A, `insert into public.venues (id, name, city, country, sections, aliases) values ('v1', '  Arena Kombetare ', 'Tirana', 'al',
  '[{"code":"A1"}, "A2", {"code":" B ", "name": "Lower"}]', array['', 'Kombetare', 'KOMBETARE'])`);
const v1 = (await as(B, `select * from public.venues where id = 'v1'`)).rows[0];
ok(v1.name === 'Arena Kombetare' && v1.country === 'AL' && v1.tz === 'Europe/Tirane' && v1.kind === 'other'
  && JSON.stringify(v1.sections) === '[{"code":"A1","name":""},{"code":"A2","name":""},{"code":"B","name":"Lower"}]'
  && JSON.stringify(v1.aliases) === '["Kombetare"]', 'a new venue is tidied: name trimmed, country upper case, default time zone, sections as { code, name }, other spellings once each', v1);
ok(/venue_taken: Arena Kombetare in Tirana/.test(await fails(B, `insert into public.venues (id, name, city) values ('v2', 'arena kombetare', 'TIRANA')`)), 'the same name in the same city is refused, in words');
ok(await fails(B, `insert into public.venues (id, name, city) values ('v2', 'Arena Kombetare', 'Durres')`) === '', 'the same name in another city is another venue');
const badVenue = async (cols, vals) => fails(A, `insert into public.venues (id, ${cols}) values ('vx', ${vals})`);
ok(/bad_venue: .*name/.test(await badVenue('name', `'  '`)), 'a venue needs a name');
ok(/bad_venue: Mars\/Olympus is not a time zone/.test(await badVenue('name, tz', `'X', 'Mars/Olympus'`)), 'an unknown time zone is refused');
ok(/bad_venue: unknown venue type/.test(await badVenue('name, kind', `'X', 'pitch'`)), 'an unknown venue type is refused');
ok(/bad_venue: the capacity/.test(await badVenue('name, capacity', `'X', 0`)), 'a capacity of 0 is refused');
ok(/bad_venue: section a 1 is there twice/.test(await badVenue('name, sections', `'X', '[{"code":"A1"},{"code":"a 1"}]'`)), 'two sections that fold the same are refused');
ok(/bad_venue: every section needs a code/.test(await badVenue('name, sections', `'X', '[{"code":"  ","name":"Lower"}]'`)), 'a section needs a code');
ok(/bad_venue: the country/.test(await badVenue('name, country', `'X', 'Albania'`)), 'the country is a two-letter code');
await as(A, `insert into public.venues (id, name, city, sections) values ('v3', 'Stand Hall', 'Tirana',
  '[{"code":"A1","stand":" North "},{"code":"A2","stand":"  "},{"code":"A3"}]')`);
const v3 = (await as(B, `select sections from public.venues where id = 'v3'`)).rows[0];
ok(JSON.stringify(v3.sections) === '[{"code":"A1","name":"","stand":"North"},{"code":"A2","name":""},{"code":"A3","name":""}]',
  'a section keeps its stand, trimmed; an empty one is left out (docs/plans/listing-scans.md D6)', v3);
ok(/bad_venue: the stand of section A1 is too long/.test(await badVenue('name, sections', `'X', '[{"code":"A1","stand":"${'x'.repeat(41)}"}]'`)),
  'a stand over 40 characters is refused');
await db.query(`update public.venues set sections = (select jsonb_agg(case when s ->> 'code' = 'E203' then s || '{"stand": "Lindje"}' else s end)
  from jsonb_array_elements(sections) s) where id = 'air-albania'`);
await db.exec(SCHEMA);
const airAgain = Object.fromEntries((await one1(`select sections from public.venues where id = 'air-albania'`)).sections.map(x => [x.code, x.stand || '']));
ok(airAgain.E203 === 'Lindje' && airAgain.E204 === 'E', 'running schema.sql again keeps a stand the team changed', airAgain);

console.log('\n== platform layouts (docs/plans/listing-scans.md D30): put_layout writes, the team reads');
{
  const put = (who, market, ev, layout, venue = null) =>
    as(who, 'select public.put_layout($1, $2, $3::jsonb, $4) r', [market, ev, JSON.stringify(layout), venue]).then(x => x.rows[0].r);
  const putErr = (...a) => put(...a).then(() => '', e => e.message);
  const layoutRow = async (market, id) => (await as(B, 'select * from public.platform_layouts where market = $1 and layout_id = $2', [market, id])).rows[0];
  const eventLayout = async (market, ev) => ((await as(B, 'select layout_id from public.platform_event_layouts where market = $1 and event_id = $2', [market, ev])).rows[0] || {}).layout_id;
  const L1 = { id: '1802335', label: 'Sphere end stage', sections: [['3322290', ' Section 105 ', 'Lower Bowl'], ['3322289', 'Section 104', 'Lower Bowl']] };
  const p1 = await put(A, 'stubhub', '107524102', L1, 'v1');
  const r1 = await layoutRow('stubhub', '1802335');
  ok(p1.layout === 'new' && p1.event === 'new' && p1.venue === 'set' && p1.venue_id === 'v1' && await eventLayout('stubhub', '107524102') === '1802335',
    'a new layout and its event are written, with the venue the PC knows', p1);
  ok(r1 && JSON.stringify(r1.sections) === '[["3322289","Section 104","Lower Bowl","104"],["3322290","Section 105","Lower Bowl","105"]]'
    && r1.label === 'Sphere end stage' && r1.sig === p1.sig && r1.venue_id === 'v1', 'its sections trimmed and sorted by id, each with its short name; a teammate reads it', r1);
  /* docs/plans/sector-short-names.md T1: the short name is the database's, never a PC's */
  const told = await put(A, 'stubhub', '107524102', Object.assign({}, L1, { sections: L1.sections.map(s => s.concat('made up')) }));
  ok(told.layout === 'same' && JSON.stringify((await layoutRow('stubhub', '1802335')).sections) === JSON.stringify(r1.sections),
    'a 4th value a PC sends is ignored: the same layout, nothing written', told);
  const p2 = await put(B, 'stubhub', '107524102', Object.assign({}, L1, { sections: L1.sections.slice().reverse() }), 'v3');
  const r2 = await layoutRow('stubhub', '1802335');
  ok(p2.layout === 'same' && p2.event === 'same' && p2.venue === 'kept' && p2.venue_id === 'v1'
    && String(r2.updated_at) === String(r1.updated_at), 'the same layout in another order writes nothing, and its venue never moves', p2);
  const L1b = Object.assign({}, L1, { sections: L1.sections.concat([['3322291', 'Section 106', 'Lower Bowl']]) });
  const p3 = await put(A, 'stubhub', '107524102', L1b);
  ok(p3.layout === 'changed' && p3.event === 'same' && p3.sig !== p1.sig && (await layoutRow('stubhub', '1802335')).sections.length === 3,
    'a section more: changed, and written', p3);
  const p4 = await put(A, 'stubhub', '107524102', Object.assign({}, L1b, { label: 'Sphere end stage (B)' }));
  ok(p4.layout === 'changed' && (await layoutRow('stubhub', '1802335')).label === 'Sphere end stage (B)', 'so is another label', p4);
  const p5 = await put(A, 'stubhub', '107524103', Object.assign({}, L1b, { label: 'Sphere end stage (B)' }));
  ok(p5.layout === 'same' && p5.event === 'new', 'another event on the same layout: the layout the same, the event new', p5);
  const L2 = { id: '1810587', label: 'Sphere in the round', sections: [['3329938', 'Section 104', 'Lower Bowl']] };
  const p6 = await put(A, 'stubhub', '107524103', L2);
  ok(p6.layout === 'new' && p6.event === 'changed' && p6.venue === 'none' && await eventLayout('stubhub', '107524103') === '1810587',
    'an event moved to another layout: changed, and no venue known', p6);
  const p7 = await put(B, 'stubhub', '107524103', L2, 'v1');
  ok(p7.layout === 'same' && p7.venue === 'set' && (await layoutRow('stubhub', '1810587')).venue_id === 'v1', 'a layout without a venue gets one later, once', p7);
  const p8 = await put(A, 'stubhub', '107524104', L2, 'no-such-venue');
  ok(p8.venue === 'kept' && p8.venue_id === 'v1', 'a venue that is not there is ignored', p8);
  const p9 = await put(A, 'viagogo', '107524102', { id: 'h:abc123', sections: [['1777148', '309', '']] });
  ok(p9.layout === 'new' && p9.event === 'new' && await eventLayout('stubhub', '107524102') === '1802335',
    'viagogo\'s event with the same number is apart, and a hash key is a layout id', p9);
  const sec = (n, name = 'S', zone = '') => [String(n), name, zone];
  for (const [what, args, re] of [
    ['a market that is no platform', ['ebay', '107524102', L1], /bad_layout: market/],
    ['an event id that is not one', ['stubhub', '1234', L1], /bad_layout: event id/],
    ['a layout id over 40', ['stubhub', '107524102', { id: 'x'.repeat(41), sections: [sec(1)] }], /bad_layout: the layout id/],
    ['a layout id with a space', ['stubhub', '107524102', { id: 'a b', sections: [sec(1)] }], /bad_layout: the layout id/],
    ['a label over 120', ['stubhub', '107524102', { id: '1', label: 'x'.repeat(121), sections: [sec(1)] }], /bad_layout: the label/],
    ['no sections', ['stubhub', '107524102', { id: '1', sections: [] }], /bad_layout: 1 to 3000 sections/],
    ['3001 sections', ['stubhub', '107524102', { id: '1', sections: Array.from({ length: 3001 }, (_, i) => sec(i + 1)) }], /bad_layout: 1 to 3000 sections/],
    ['sections that are no list', ['stubhub', '107524102', { id: '1', sections: { a: 1 } }], /bad_layout: sections are a list/],
    ['a section that is no [id, name, zone]', ['stubhub', '107524102', { id: '1', sections: [{ id: '1' }] }], /bad_layout: a section is \[id, name, zone\] or \[id, name, zone, short\]/],
    ['a section of 5 values', ['stubhub', '107524102', { id: '1', sections: [['1', 'S', '', 'S', 'x']] }], /bad_layout: a section is \[id, name, zone\]/],
    ['a section id with a letter', ['stubhub', '107524102', { id: '1', sections: [sec('12a')] }], /bad_layout: a section id is 1-20 digits/],
    ['a section id of 21 digits', ['stubhub', '107524102', { id: '1', sections: [sec('1'.repeat(21))] }], /bad_layout: a section id is 1-20 digits/],
    ['a section id twice', ['stubhub', '107524102', { id: '1', sections: [sec(1, 'A'), sec(' 1', 'B')] }], /bad_layout: a section id is there twice/],
    ['a name over 120', ['stubhub', '107524102', { id: '1', sections: [sec(1, 'x'.repeat(121))] }], /bad_layout: a section name/],
    ['a zone over 60', ['stubhub', '107524102', { id: '1', sections: [sec(1, 'S', 'z'.repeat(61))] }], /bad_layout: a section name/]
  ]) ok(re.test(await putErr(A, ...args)), `put_layout refuses ${what}`);
  const big = await put(A, 'viagogo', '107524105', { id: '887602', sections: Array.from({ length: 3000 }, (_, i) => sec(i + 1)) });
  ok(big.layout === 'new' && (await layoutRow('viagogo', '887602')).sections.length === 3000, 'and takes 3000 sections', big);
  ok(/not_member/.test(await putErr(X, 'stubhub', '107524102', L1)), 'a stranger cannot write a layout');
  ok((await as(X, 'select * from public.platform_layouts')).rows.length === 0 && (await as(X, 'select * from public.platform_event_layouts')).rows.length === 0,
    'and reads none');
  for (const [what, sql] of [
    ['insert a layout', `insert into public.platform_layouts (market, layout_id, sections, sig) values ('viagogo', '9', '[]', 'x')`],
    ['change a layout', `update public.platform_layouts set label = 'x'`],
    ['delete a layout', `delete from public.platform_layouts`],
    ['insert an event\'s layout', `insert into public.platform_event_layouts (market, event_id, layout_id) values ('stubhub', '107524109', '1802335')`],
    ['change an event\'s layout', `update public.platform_event_layouts set layout_id = '1802335'`],
    ['delete an event\'s layout', `delete from public.platform_event_layouts`]
  ]) ok(/permission denied/.test(await fails(A, sql)), `nobody, a member neither, may ${what} straight`);
  const before = (await one1(`select count(*)::int n from public.platform_layouts`)).n;
  /* T4: a layout stored before short names (3 values, its old sig) gets them when schema.sql runs */
  const old = [['3329938', 'Floor General Admission', 'Floor'], ['3329939', 'Block A', 'Floor']];
  await db.query(`insert into public.platform_layouts (market, layout_id, label, sections, sig, updated_at) values ('stubhub', '1810600', 'Old', $1::jsonb, md5('Old|' || $1::jsonb::text), '2026-12-01T00:00:00Z')`,
    [JSON.stringify(old)]);
  await db.exec(SCHEMA);
  const filled = await layoutRow('stubhub', '1810600');
  ok((await one1(`select count(*)::int n from public.platform_layouts`)).n === before + 1 && await eventLayout('stubhub', '107524102') === '1802335',
    'running schema.sql again keeps the layouts');
  ok(JSON.stringify(filled.sections) === '[["3329938","Floor General Admission","Floor","GA"],["3329939","Block A","Floor","A"]]'
    && new Date(filled.updated_at).toISOString() === '2026-12-01T00:00:00.000Z', 'a stored layout gets its short names, its time left alone', filled);
  const again = await put(A, 'stubhub', '107524110', { id: '1810600', label: 'Old', sections: old });
  ok(again.layout === 'same' && again.sig === filled.sig, 'and its sig as put_layout takes it now: the same page writes nothing', { again, filled });
  const once = JSON.stringify(await layoutRow('stubhub', '1810600'));
  await db.exec(SCHEMA);
  ok(JSON.stringify(await layoutRow('stubhub', '1810600')) === once && JSON.parse(once).sig === filled.sig, 'a rerun changes nothing more');
}

console.log('\n== events with no ticket site (2026-12-04)');
const CASTS = { details: '::jsonb', links: '::jsonb', starts_on: '::date', starts_time: '::time', extra: '::jsonb' };
const addEvent = (who, ev) => {
  const cols = Object.keys(ev);
  return as(who, `insert into public.events (${cols.join(', ')}) values (${cols.map((c, i) => `$${i + 1}${CASTS[c] || ''}`).join(', ')}) returning *`,
    cols.map(c => (ev[c] !== null && typeof ev[c] === 'object' ? JSON.stringify(ev[c]) : ev[c])));
};
const addFails = async (who, ev) => { try { await addEvent(who, ev); return ''; } catch (e) { return e.message; } };
const game = (key, extra) => Object.assign({ key, title: 'Albania vs Serbia', venue_id: 'air-albania', starts_on: '2027-03-25', starts_time: '20:45', kind: 'football' }, extra);
const ev1 = (await addEvent(A, game('ev:1', {
  details: { home: 'Albania', away: 'Serbia', artist: 'not a football field', competition: '  ' },
  links: [{ url: 'https://www.viagogo.com/Sports-Tickets/Albania-vs-Serbia/E-161600001' },
          { market: 'stubhub', url: 'https://www.stubhub.com/albania-tickets/event/155555/' },
          { market: 'viagogo', id: '161600001' }]
}))).rows[0];
ok(ev1.site === null && ev1.site_id === null && ev1.num > 0 && ev1.status === 'scheduled', 'anyone on the team makes an event with no ticket site; it gets its #number', { num: ev1.num, site: ev1.site });
ok(JSON.stringify(ev1.details) === '{"away":"Serbia","home":"Albania"}', 'the details keep only the type\'s own fields, filled ones', ev1.details);
ok(ev1.links.length === 2 && ev1.links[0].market === 'viagogo' && ev1.links[0].id === '161600001' && ev1.links[0].url.endsWith('/E-161600001')
  && ev1.links[1].market === 'stubhub' && ev1.links[1].id === '155555', 'links: the market and number read from the address, the same viagogo event once', ev1.links);
ok(/bad_event: .*title/.test(await addFails(A, game('ev:x', { title: ' ' }))), 'a hand-made event needs a title');
ok(/bad_event: .*date/.test(await addFails(A, game('ev:x', { starts_on: null }))), 'and a date');
ok(/bad_event: .*venue/.test(await addFails(A, game('ev:x', { venue_id: null }))), 'and a venue');
ok(/bad_event: unknown event type/.test(await addFails(A, game('ev:x', { kind: 'chess' }))), 'an unknown type is refused');
ok(/bad_event: unknown status/.test(await addFails(A, game('ev:x', { status: 'maybe' }))), 'an unknown status is refused');
ok(/events_site_pair|bad_event/.test(await addFails(A, { key: 'ebileta:9', site: 'ebileta', title: 'X' })), 'a ticket site needs its event number');
ok(/bad_link: only viagogo and StubHub/.test(await addFails(A, game('ev:x', { starts_on: '2027-01-01', links: [{ url: 'https://www.ticketmaster.com/event/123456' }] }))), 'a link that is not viagogo or StubHub is refused');
ok(/bad_link: .*https/.test(await addFails(A, game('ev:x', { starts_on: '2027-01-01', links: [{ url: 'http://www.viagogo.com/E-1234567' }] }))), 'a link must be https');
ok(/bad_link: no viagogo event number/.test(await addFails(A, game('ev:x', { starts_on: '2027-01-01', links: [{ url: 'https://www.viagogo.com/Concert-Tickets' }] }))), 'a viagogo link needs its event number');
ok(/bad_link: .*is not a viagogo page/.test(await addFails(A, game('ev:x', { starts_on: '2027-01-01', links: [{ market: 'viagogo', url: 'https://viagogo.evil.com/E-1234567' }] }))), 'a look-alike host is refused');
const taken = await addFails(B, game('ev:2', { venue_id: 'kongreseve', links: [{ market: 'viagogo', id: '161600001' }] }));
ok(new RegExp(`link_taken: viagogo event 161600001 is already on #${ev1.num} Albania vs Serbia`).test(taken), 'a viagogo event already on another event is refused, naming it', taken);
ok(/link_taken: StubHub event 155555/.test(await addFails(B, game('ev:2', { venue_id: 'kongreseve', links: [{ url: 'https://www.stubhub.de/event/155555' }] }))), 'so is a StubHub event with its number');
const slot = await addFails(B, game('ev:3', { title: 'Albania vs Andorra' }));
ok(new RegExp(`slot_taken: #${ev1.num} Albania vs Serbia is already at this venue on that day and time`).test(slot), 'a second event at the same venue, day and time is refused, naming the first', slot);
ok(await addFails(B, game('ev:3', { title: 'Albania U21 vs Serbia U21', starts_time: '17:00' })) === '', 'another time that day is fine');
ok(await addFails(B, game('ev:4', { title: 'Kosovo vs Sweden', venue_id: 'kongreseve' })) === '', 'and so is the same time at another venue');
await addEvent(A, { key: 'ev:5', title: 'Max Amini', venue_id: 'kongreseve', starts_on: '2027-04-01', kind: 'theatre' });
const tba = await addFails(B, { key: 'ev:6', title: 'Jerry Seinfeld', venue_id: 'kongreseve', starts_on: '2027-04-01', kind: 'theatre' });
ok(/slot_taken: .*Max Amini.*no time set/.test(tba), 'two events at one venue on one day, both with no time, are the same slot', tba);
ok(await addFails(B, { key: 'ev:6', title: 'Jerry Seinfeld', venue_id: 'kongreseve', starts_on: '2027-04-01', starts_time: '21:00', kind: 'theatre' }) === '', 'giving one of them a time saves it');
ok(await addFails(B, game('ev:7', { title: 'Albania vs Serbia (old date)', status: 'cancelled' })) === '', 'a cancelled event does not take its slot');
ok(/slot_taken/.test(await fails(B, `update public.events set status = 'scheduled' where key = 'ev:7'`)), 'putting it back on is refused while the slot is taken');
ok((await as(B, `update public.events set notes = ' Gates open 19:00 ', status = 'postponed' where key = 'ev:1' returning notes`)).rows[0].notes === 'Gates open 19:00', 'anyone on the team edits any event');
/* the Stage's one stored part (docs/plans/listing-score.md, 7): Passed, over the team's stage then */
ok((await as(B, `update public.events set stage_pin = 'passed', pinned_over = 'review' where key = 'ev:4' returning stage_pin, pinned_over`)).rows[0].pinned_over === 'review',
  'anyone on the team marks a hand-made event Passed, with the stage it was set over');
ok(/events_stage_pin_check/.test(await fails(B, `update public.events set stage_pin = 'maybe', pinned_over = 'review' where key = 'ev:4'`)), 'Passed is the only pin');
ok(/events_stage_pin_check/.test(await fails(B, `update public.events set stage_pin = 'passed', pinned_over = 'holding' where key = 'ev:4'`)), 'set over listed or review only: holding is private');
ok(/events_stage_pin_check/.test(await fails(B, `update public.events set pinned_over = null where key = 'ev:4'`)), 'a pin always says what it was set over');
ok(/events_stage_pin_check/.test(await fails(A, `update public.events set stage_pin = 'passed', pinned_over = 'review' where key = 'ebileta:2153'`)), 'a tracked event is never Passed');
ok((await as(B, `update public.events set stage_pin = null, pinned_over = null where key = 'ev:4' returning stage_pin`)).rows[0].stage_pin === null, 'Undo passed clears it');
/* the pin drops when a team viagogo listing on the event appears or goes, whoever's PC writes it */
const pinOf = async () => (await db.query(`select stage_pin from public.events where key = 'ev:4'`)).rows[0].stage_pin;
const pinOver = over => as(B, `update public.events set stage_pin = 'passed', pinned_over = '${over}' where key = 'ev:4'`);
await as(B, `update public.events set links = '[{"url":"https://www.viagogo.com/Sports-Tickets/Kosovo-vs-Sweden/E-161600044"}]'::jsonb where key = 'ev:4'`);
await pinOver('review');
await as(A, `insert into public.listings (listing_id, user_id, event_key, market, status, price, currency) values ('sh:pin-1', $1, 'ev:4', 'stubhub', 'Active', 90, 'EUR')`, [A]);
ok(await pinOf() === 'passed', 'a StubHub listing is its owner\'s alone: Passed stays');
await as(A, `insert into public.listings (listing_id, user_id, event_key, status, price, currency) values ('vg-pin-1', $1, 'ev:4', 'Active', 90, 'EUR')`, [A]);
ok(await pinOf() === null, 'a team viagogo listing appearing on a Passed event drops the pin');
await pinOver('listed');
await as(A, `update public.listings set price = 95 where listing_id = 'vg-pin-1'`);
ok(await pinOf() === 'passed', 'a price change is neither appearing nor going: Passed stays');
await as(A, `update public.listings set status = 'Sold' where listing_id = 'vg-pin-1'`);
ok(await pinOf() === null, 'the listing selling out drops it too, so it does not come back once the stage returns');
await pinOver('review');
await as(A, `insert into public.listings (listing_id, user_id, vg_event_id, status, price, currency) values ('vg-pin-2', $1, '161600044', 'Pending', 90, 'EUR')`, [A]);
ok(await pinOf() === null, 'a listing on one of its viagogo events counts as on it');
await pinOver('listed');
await as(A, `delete from public.listings where listing_id = 'vg-pin-2'`);
ok(await pinOf() === null, 'a live listing deleted is a listing gone');
await as(A, `insert into public.listings (listing_id, user_id, event_key, status, price, currency) values ('vg-pin-3', $1, 'ev:1', 'Active', 90, 'EUR')`, [A]);
await pinOver('review');
await as(A, `update public.listings set event_key = 'ev:4' where listing_id = 'vg-pin-3'`);
ok(await pinOf() === null, 'a live listing moved onto it (Link and save) appears on it');
await db.query(`delete from public.listings where listing_id = 'vg-pin-3'`);
await db.query(`delete from public.listings where listing_id in ('sh:pin-1', 'vg-pin-1')`);
await as(B, `update public.events set links = '[]'::jsonb where key = 'ev:4'`);
ok((await as(B, `update public.events set details = '{"artist":"x"}', kind = 'concert' where key = 'ev:1' returning details`)).rows[0].details.artist === 'x', 'a new type takes its own fields');
await as(B, `update public.events set details = '{"home":"Albania","away":"Serbia"}', kind = 'football', status = 'scheduled' where key = 'ev:1'`);
ok(/no_site: this event has no ticket site to scan/.test(await fails(A, `insert into public.requests (id, user_id, event_key, sec) values ('rq-ev', $1, 'ev:1', 'E106')`, [A])), 'no request on an event with no ticket site');
ok(/no_site/.test(await fails(A, `update public.requests set event_key = 'ev:1' where id = 'ra1'`)), 'nor moved onto one');
ok((await as(A, 'select public.sync_status() s')).rows[0].s.venues.endsWith(`|${seeded.length + 3}`), 'sync status tells the PCs and the app when venues change');

console.log('\n== deleting events and venues');
await db.query(`insert into public.profiles (user_id, display_name) values ($1, 'Ergi'), ($2, 'Aldo') on conflict (user_id) do update set display_name = excluded.display_name`, [A, B]);
await as(B, `insert into public.buy_accounts (id, user_id, email) values ('acc-ev', $1, 'aldo.buys@example.com')`, [B]);
await as(B, `insert into public.purchases (id, user_id, account_id, event_key, qty, price, currency, section, bought_from) values ('p-ev', $1, 'acc-ev', 'ev:1', 2, 80, 'EUR', 'E106', 'ticketmaster')`, [B]);
ok((await as(B, `select bought_from from public.purchases where id = 'p-ev'`)).rows[0].bought_from === 'ticketmaster', 'a lot says where it was bought ("Bought on")');
ok(/purchases_bought_from_len/.test(await fails(B, `update public.purchases set bought_from = repeat('x', 61) where id = 'p-ev'`)), '60 characters at most');
const inUse = (await as(A, `select public.delete_event('ev:1') d`)).rows[0].d;
ok(inUse.deleted === false && inUse.reason === 'in_use' && inUse.counts.lots === 1 && inUse.counts.requests === 0 && JSON.stringify(inUse.by) === '["Aldo"]',
  'a teammate\'s lot keeps the event: delete_event says what is there and whose (it sees past their privacy only to count)', inUse);
ok(/purchases_event_key_fkey/.test(await db.query(`delete from public.events where key = 'ev:1'`).then(() => '', e => e.message)), 'even a straight delete cannot take lots with it');
ok((await as(A, `select public.delete_event('ev:5') d`)).rows[0].d.deleted === true && (await as(A, `select public.delete_event('ev:5') d`)).rows[0].d.reason === 'gone',
  'an event nothing is on is deleted; asked again, it is gone');
ok(/not_member/.test(await fails(X, `select public.delete_event('ev:4')`)), 'a stranger cannot delete events');
ok(/events_venue_id_fkey|foreign key/.test(await fails(A, `delete from public.venues where id = 'kongreseve'`)), 'a venue an event uses cannot be deleted');
ok((await as(A, `delete from public.venues where id = 'v2' returning 1`)).rows.length === 1, 'one nothing uses can');

console.log('\n== viagogo links pair exactly (phase 2)');
/* existing events get the viagogo events their items are on, once */
await addEvent(A, { key: 'posttick:7001', site: 'posttick', site_id: '7001', title: 'Show Seven' });
await addEvent(A, { key: 'posttick:7002', site: 'posttick', site_id: '7002', title: 'Show Eight' });
const vgLst = (id, user, ev, vg) => as(user, `insert into public.listings (listing_id, user_id, event_key, vg_event_id, tickets, status) values ($1, $2, $3, $4, 2, 'Active')`, [id, user, ev, vg]);
const vgSale = (id, user, ev, vg, listing = null) => as(user, `insert into public.sales (sale_id, user_id, event_key, vg_event_id, listing_id, tickets) values ($1, $2, $3, $4, $5, 1)`, [id, user, ev, vg, listing]);
const vgLast = (key, vg, ev, sector = null) => db.query(`insert into public.vg_last_sales (vg_key, vg_event_id, event_key, tickets, price, sector_id) values ($1, $2, $3, 2, 90, $4)`, [key, vg, ev, sector]);
const vgScan = (vg, ev) => db.query(`insert into public.vg_scans (user_id, vg_event_id, event_key, scanned_at, rows) values ($1, $2, $3, now() - interval '3 hours', '[]')`, [A, vg, ev]);
await vgLst('L7001a', A, 'posttick:7001', '170000001');
await vgSale('S7001b', B, 'posttick:7001', '170000001');
await vgLast('k7', '170000002', 'posttick:7001');
await vgLst('L7001c', A, 'posttick:7001', '170000003');
await vgSale('S7002', B, 'posttick:7002', '170000003');
await vgScan('170000004', 'posttick:7002');
await db.exec(SCHEMA);
const lk = Object.fromEntries((await db.query(`select key, links from public.events where key like 'posttick:700%'`)).rows.map(r => [r.key, r.links]));
ok(JSON.stringify(lk['posttick:7001'].map(l => l.id)) === '["170000001","170000002"]' && lk['posttick:7001'].every(l => l.market === 'viagogo'),
  'an event with no links gets the viagogo events its listings, sales and last sales are on', lk['posttick:7001']);
ok(JSON.stringify(lk['posttick:7002'].map(l => l.id)) === '["170000004"]', 'one found on two events goes on neither (170000003); a stored scan counts too', lk['posttick:7002']);
const lkAt = (await db.query('select max(updated_at)::text t from public.events')).rows[0].t;
await db.exec(SCHEMA);
ok((await db.query('select max(updated_at)::text t from public.events')).rows[0].t === lkAt, 'filling the links again changes nothing');

/* link_event_items: what a new link would move, then moving it */
await addEvent(A, { key: 'ev:20', title: 'Albania vs Spain', venue_id: 'air-albania', starts_on: '2027-06-01', starts_time: '20:45', kind: 'football' });
await as(A, `insert into public.buy_accounts (id, user_id, email) values ('acc-a2', $1, 'ergi.buys@example.com')`, [A]);
const vgLot = (who, id, acc, vg, section) => as(who, `insert into public.purchases (id, user_id, account_id, event_key, vg_event_id, event_title, section, qty) values ($1, $2, $3, null, $4, 'Albania - Spain', $5, 2)`, [id, who, acc, vg, section]);
await vgLot(A, 'pv-a', 'acc-a2', '180000001', 'e 106');
await vgLot(B, 'pv-b', 'acc-ev', '180000001', 'Block X');
await vgLot(A, 'pv-own', 'acc-a2', '190000009', 'N101');       // another viagogo event: moved only when named
await vgLot(B, 'pv-theirs', 'acc-ev', '190000009', 'N101');
await as(A, `insert into public.tickets (id, purchase_id, page, sector_text) values ('tv-1', 'pv-a', 1, 'W101'), ('tv-2', 'pv-a', 2, '')`);
await vgLst('Lv-a', A, 'posttick:7002', '180000001');           // guessed onto another event
await vgLst('Lv-held', A, 'ebileta:2153', '180000001');         // a request holds it
await as(A, `insert into public.requests (id, user_id, event_key, sec, qty, listing) values ('rq-held', $1, 'ebileta:2153', '1637', 2, 'Lv-held')`, [A]);
await vgSale('Sv-b', B, null, '180000001');
await vgSale('Sv-held', A, 'ebileta:2153', '180000001', 'Lv-held');
await vgLast('k8', '180000001', null, '9');
await vgScan('180000001', null);
await db.query(`insert into public.vg_scan_days (vg_event_id, day, summary) values ('180000001', '2026-11-01', '{}')`);
const dry = (await as(A, `select public.link_event_items('ev:20', false, '{pv-own,pv-theirs}', '{180000001}') r`)).rows[0].r;
ok(dry.mine.lots === 2 && dry.team.lots === 1 && dry.mine.listings === 1 && dry.team.listings === 0 && dry.mine.sales === 0 && dry.team.sales === 1
  && dry.market.lastSales === 1 && dry.market.scans === 1 && dry.market.days === 1 && dry.total === 8 && dry.applied === false,
  'a dry run counts your lots (and your own ones named), the team\'s, listings, sales, last sales, scans and days, for the links the form has', dry);
ok(dry.from.length === 1 && dry.from[0].key === 'posttick:7002' && dry.from[0].title === 'Show Eight' && dry.from[0].n === 1, 'and names the events they leave', dry.from);
ok((await db.query(`select event_key from public.listings where listing_id = 'Lv-a'`)).rows[0].event_key === 'posttick:7002', 'a dry run moves nothing');
await as(B, `update public.events set links = '[{"market":"viagogo","id":"180000001"}]' where key = 'ev:20'`);
const moved = (await as(B, `select public.link_event_items('ev:20', true) r`)).rows[0].r;
ok(moved.applied === true && moved.mine.lots === 1 && moved.team.lots === 1 && moved.mine.sales === 1 && moved.team.listings === 1 && moved.total === 7, 'Link and save: a teammate moves everything the link carries, everyone\'s', moved);
const vlot = id => db.query('select event_key, sector_id, section, vg_event_id, request_id from public.purchases where id = $1', [id]).then(r => r.rows[0]);
const pva = await vlot('pv-a'), pvb = await vlot('pv-b');
ok(pva.event_key === 'ev:20' && pva.sector_id === 'E106' && pva.section === 'e 106' && pva.vg_event_id === '180000001',
  'a lot gets the event, and its sector from its section text matched to the venue\'s sections (the text is kept)', pva);
ok(pvb.event_key === 'ev:20' && pvb.sector_id === null, 'a section the venue does not have stays typed', pvb);
const tvs = Object.fromEntries((await db.query(`select id, sector_id from public.tickets where id in ('tv-1', 'tv-2')`)).rows.map(r => [r.id, r.sector_id]));
ok(tvs['tv-1'] === 'W101' && tvs['tv-2'] === 'E106', 'its tickets: their own section, else the lot\'s', tvs);
const where = async (t, col, id) => (await db.query(`select event_key, sector_id from public.${t} where ${col} = $1`, [id])).rows[0];
ok((await where('listings', 'listing_id', 'Lv-a')).event_key === 'ev:20' && (await where('sales', 'sale_id', 'Sv-b')).event_key === 'ev:20',
  'listings and sales move, from another event or from none');
ok((await where('listings', 'listing_id', 'Lv-held')).event_key === 'ebileta:2153' && (await where('sales', 'sale_id', 'Sv-held')).event_key === 'ebileta:2153',
  'a listing a request holds stays with its request, and so do its sales');
const ls8 = await where('vg_last_sales', 'vg_key', 'k8');
ok(ls8.event_key === 'ev:20' && ls8.sector_id === null, 'a last sale moves, its sector to be read again', ls8);
ok((await db.query(`select count(*)::int n from public.vg_scans where vg_event_id = '180000001' and event_key = 'ev:20'`)).rows[0].n === 1
  && (await db.query(`select event_key from public.vg_scan_days where vg_event_id = '180000001'`)).rows[0].event_key === 'ev:20', 'stored scans and days move too');
ok((await vlot('pv-own')).event_key === null, 'a lot of another viagogo event is not moved unless named');
ok((await as(B, `select public.link_event_items('ev:20', true) r`)).rows[0].r.total === 0, 'once moved, nothing is left to move');
const named = (await as(A, `select public.link_event_items('ev:20', true, '{pv-own,pv-theirs}') r`)).rows[0].r;
ok(named.mine.lots === 1 && named.team.lots === 0 && (await vlot('pv-own')).event_key === 'ev:20' && (await vlot('pv-theirs')).event_key === null,
  'lots named by the caller move only when they are the caller\'s own', named);
const vs = await saveV(A, vRow({ vg_event_id: '180000001', event_key: 'posttick:7002', scanned_at: new Date().toISOString() }));
ok(vs.stored && (await db.query('select event_key from public.vg_scans where id = $1', [vs.id])).rows[0].event_key === 'ev:20',
  'a scan stored now goes to the event that links its viagogo event, whatever the PC said', vs);
ok((await as(A, `select public.event_of_vg('180000001') k`)).rows[0].k === 'ev:20' && (await as(A, `select public.event_of_vg('999999999') k`)).rows[0].k === null,
  'event_of_vg: the event a viagogo event belongs to');
/* StubHub (docs/plans/stubhub.md phase 2): its scans and days move with the event's StubHub links */
await db.query(`insert into public.vg_scans (user_id, market, vg_event_id, scanned_at, complete, rows) values ($1, 'stubhub', '107524102', now() - interval '2 hours', true, '[]'),
  ($1, 'viagogo', '107524102', now() - interval '2 hours', true, '[]')`, [A]);
await db.query(`insert into public.vg_scan_days (market, vg_event_id, day, summary) values ('stubhub', '107524102', '2026-11-01', '{}')`);
const shDry = (await as(A, `select public.link_event_items('ev:20', false, '{}', '{}', '{107524102}') r`)).rows[0].r;
ok(shDry.market.scans === 1 && shDry.market.days === 1 && shDry.total === 2, 'a dry run with the form\'s StubHub numbers counts StubHub\'s scans and days only (not viagogo\'s of the same number)', shDry);
const oldDry = (await as(A, `select public.link_event_items('ev:20', false, '{}', '{107524102}') r`)).rows[0].r;
ok(oldDry.market.scans === 1 && oldDry.market.days === 0, 'an older caller\'s dry run (viagogo numbers only) counts viagogo\'s', oldDry);
await as(B, `update public.events set links = '[{"market":"viagogo","id":"180000001"},{"market":"stubhub","id":"107524102","url":""}]' where key = 'ev:20'`);
const shMoved = (await as(B, `select public.link_event_items('ev:20', true) r`)).rows[0].r;
ok(shMoved.market.scans === 1 && shMoved.market.days === 1
  && (await db.query(`select market from public.vg_scans where vg_event_id = '107524102' and event_key = 'ev:20'`)).rows.map(r => r.market).join() === 'stubhub',
  'Link and save moves the StubHub scans and days onto the event', shMoved);
/* phase 4: your StubHub listings and sales read on StubHub carry its event number: they move with the link too */
await as(A, `insert into public.listings (listing_id, user_id, event_key, market, status, tickets, seen_by, sh_event_id) values ('sh:7801', $1, 'posttick:7002', 'stubhub', 'Active', 2, 'Office PC', '107524102')`, [A]);
await as(B, `insert into public.sales (sale_id, user_id, event_key, market, listing_id, tickets, seen_by, sh_event_id) values ('sh:7901', $1, null, 'stubhub', 'sh:7802', 1, 'Office PC', '107524102')`, [B]);
await as(A, `insert into public.listings (listing_id, user_id, event_key, market, status, tickets, seen_by, vg_event_id) values ('sh:7803', $1, 'posttick:7002', 'stubhub', 'Active', 2, 'app', '')`, [A]);
const shLs = (await as(A, `select public.link_event_items('ev:20', true) r`)).rows[0].r;
ok(shLs.mine.listings === 1 && shLs.team.sales === 1 && shLs.total === 2, 'phase 4: Link and save moves StubHub listings and sales by their StubHub event', shLs);
ok((await where('listings', 'listing_id', 'sh:7801')).event_key === 'ev:20' && (await where('sales', 'sale_id', 'sh:7901')).event_key === 'ev:20'
  && (await where('listings', 'listing_id', 'sh:7803')).event_key === 'posttick:7002', 'and leaves one with no StubHub event where it is');
await db.query(`delete from public.listings where listing_id in ('sh:7801', 'sh:7803')`);
await db.query(`delete from public.sales where sale_id = 'sh:7901'`);
ok((await as(A, `select public.event_of_market('stubhub', '107524102') k`)).rows[0].k === 'ev:20'
  && (await as(A, `select public.event_of_market('viagogo', '107524102') k`)).rows[0].k === null, 'event_of_market: by the platform\'s links');
const shSaved = await saveV(A, vRow({ market: 'stubhub', vg_event_id: '107524102', event_key: null, scanned_at: new Date().toISOString(), summary: { v: 1, kind: 'sh|USD' } }));
ok((await db.query('select event_key from public.vg_scans where id = $1', [shSaved.id])).rows[0].event_key === 'ev:20', 'a StubHub scan stored now goes to the event its StubHub link names', shSaved);
ok(/not_member/.test(await fails(X, `select public.link_event_items('ev:20', false)`)), 'a stranger cannot look or move');
ok(/bad_event/.test(await fails(A, `select public.link_event_items('ev:nope', true)`)), 'moving onto an event that is gone is refused');

console.log('\n== a ticket site on a hand-made event (phase 3)');
CASTS.sectors = '::jsonb';
/* the hand-made event, with two people's things on it */
await addEvent(B, { key: 'ev:30', title: 'Albania vs Italy', venue_id: 'air-albania', starts_on: '2027-09-01', starts_time: '20:45', kind: 'football',
  details: { home: 'Albania', away: 'Italy' }, status: 'postponed', face_currency: 'EUR', notes: 'Gate 4',
  ticket_url: 'https://www.ticketmaster.com/event/30', links: [{ market: 'viagogo', id: '300000001' }] });
/* the eBileta event a PC added for it: same venue, its day and time empty (the slot was taken), its sectors loaded */
await addEvent(A, { key: 'ebileta:5001', site: 'ebileta', site_id: '5001', title: 'SHQIPERI - ITALI', venue_id: 'air-albania',
  sectors: [{ id: '1637', code: 'E106', name: 'Lindje 106' }, { id: '1638', code: 'W101', name: 'Perendim 101' }],
  links: [{ market: 'viagogo', id: '300000002' }] });
const numsOf = async keys => Object.fromEntries((await db.query(`select key, num from public.events where key = any($1)`, [keys])).rows.map(r => [r.key, r.num]));
const n30 = await numsOf(['ev:30', 'ebileta:5001']);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty, section, sector_id) values
  ('pm-a', $1, 'acc-a2', 'ev:30', 2, 'E106', 'E106'), ('pm-a2', $1, 'acc-a2', 'ev:30', 1, 'Block Q', 'N999')`, [A]);
await as(B, `insert into public.purchases (id, user_id, account_id, event_key, qty, section) values ('pm-b', $1, 'acc-ev', 'ev:30', 2, 'w 101')`, [B]);
await as(A, `insert into public.tickets (id, purchase_id, page, sector_text, sector_id) values ('tm-1', 'pm-a', 1, 'W101', 'W101'), ('tm-2', 'pm-a', 2, '', 'E106')`);
await as(A, `insert into public.listings (listing_id, user_id, event_key, vg_event_id, tickets, status, sector_id) values ('Lm-a', $1, 'ev:30', '300000001', 2, 'Active', 'E106')`, [A]);
await as(B, `insert into public.sales (sale_id, user_id, event_key, vg_event_id, tickets, sector_id) values ('Sm-b', $1, 'ev:30', '300000001', 1, 'Z9')`, [B]);
await db.query(`insert into public.vg_last_sales (vg_key, vg_event_id, event_key, tickets, price, sector_id) values ('k30', '300000001', 'ev:30', 2, 90, 'W101')`);
await vgScan('300000001', 'ev:30');
await db.query(`insert into public.vg_scan_days (vg_event_id, day, event_key, summary) values ('300000001', '2026-11-02', 'ev:30', '{}')`);
await db.query(`insert into public.alerts (user_id, event_key, type, title, message) values ($1, 'ev:30', 'team', 'Albania vs Italy', 'x')`, [B]);
await as(A, `insert into public.sector_prices (event_key, sector_id, amount, currency) values ('ev:30', 'E106', 50, 'EUR'), ('ev:30', 'N999', 10, 'EUR'),
  ('ev:30', 'W101', 60, 'EUR'), ('ebileta:5001', '1638', 4000, 'ALL')`);
await db.query(`update public.profiles set settings = settings || '{"archivedEvents":["ev:30","ev:4"]}'::jsonb where user_id = $1`, [B]);
await db.query(`update public.team_settings set data = jsonb_set(data, '{eventBuyLimits}', '{"ev:30":{"max":4}}'::jsonb) where id = 1`);

const merge = (who, from, into) => as(who, 'select public.merge_into_site_event($1, $2) r', [from, into]).then(r => r.rows[0].r);
const dryRun = (await as(A, 'select public.merge_into_site_event($1, $2, true) r', ['ev:30', 'ebileta:5001'])).rows[0].r;
ok(dryRun.dry === true && dryRun.merged === false && dryRun.num === n30['ev:30'] && dryRun.own === false
  && dryRun.counts.lots === 3 && dryRun.counts.listings === 1 && dryRun.counts.sales === 1,
  'a dry run says the number it would show and what would move (everyone\'s), for the question before Merge', dryRun);
ok((await db.query(`select count(*)::int n from public.purchases where event_key = 'ev:30'`)).rows[0].n === 3, 'and moves nothing');
ok((await merge(A, 'ebileta:5001', 'ev:30')).reason === 'not_hand_made', 'a ticket-site event is never the one merged away');
ok((await merge(A, 'ev:30', 'ev:20')).reason === 'no_site', 'a hand-made event is never the one merged into');
ok((await merge(A, 'ev:nope', 'ebileta:5001')).reason === 'gone' && (await merge(A, 'ev:30', 'ev:30')).reason === 'same', 'an event that is gone, or the same one twice, merges nothing');
ok(/not_member/.test(await fails(X, `select public.merge_into_site_event('ev:30', 'ebileta:5001')`)), 'a stranger cannot merge');
ok((await db.query(`select count(*)::int n from public.events where key = 'ev:30'`)).rows[0].n === 1, 'a refused merge changes nothing');

const mg = await merge(A, 'ev:30', 'ebileta:5001');
ok(mg.merged === true && mg.key === 'ebileta:5001' && mg.num === n30['ev:30'] && mg.moved.lots === 3 && mg.moved.listings === 1 && mg.moved.sales === 1,
  'a teammate merges B\'s event into the eBileta event: it says what moved and the number kept', mg);
const into = (await db.query(`select * , starts_on::text d, starts_time::text t from public.events where key = 'ebileta:5001'`)).rows[0];
ok((await db.query(`select count(*)::int n from public.events where key = 'ev:30'`)).rows[0].n === 0, 'the hand-made event is gone');
ok(into.site === 'ebileta' && into.title === 'SHQIPERI - ITALI' && into.kind === 'football' && into.details.home === 'Albania' && into.details.away === 'Italy'
  && into.d === '2027-09-01' && into.t === '20:45:00' && into.status === 'postponed' && into.face_currency === 'EUR' && into.notes === 'Gate 4'
  && into.ticket_url === 'https://www.ticketmaster.com/event/30',
  'what the site event lacked comes over: type, fields, day and time (its slot is free now), status, currency, notes, ticket link; the title stays the site\'s', into);
ok(JSON.stringify(into.links.map(l => l.id)) === '["300000002","300000001"]', 'the links are put together, with no link_taken', into.links);
ok(into.num === n30['ev:30'], 'nothing was on the site event yet: it takes the number people know');
const numRows = Object.fromEntries((await db.query(`select key, num from public.event_numbers where key in ('ev:30', 'ebileta:5001')`)).rows.map(r => [r.key, r.num]));
ok(numRows['ebileta:5001'] === n30['ev:30'] && numRows['ev:30'] === n30['ebileta:5001'], 'the two numbers swap: neither is free to be given again', numRows);
const ev39 = (await addEvent(A, { key: 'ev:39', title: 'Fresh one', venue_id: 'kongreseve', starts_on: '2028-01-01', kind: 'other' })).rows[0];
ok(ev39.num !== n30['ev:30'] && ev39.num !== n30['ebileta:5001'], 'a new event gets a number never used', ev39.num);
await db.query(`delete from public.events where key = 'ev:39'`);
const pm = Object.fromEntries((await db.query(`select id, event_key, sector_id, section from public.purchases where id like 'pm-%'`)).rows.map(r => [r.id, r]));
ok(pm['pm-a'].event_key === 'ebileta:5001' && pm['pm-a'].sector_id === '1637' && pm['pm-b'].event_key === 'ebileta:5001' && pm['pm-b'].sector_id === '1638' && pm['pm-b'].section === 'w 101',
  'everyone\'s lots move; a venue section code becomes the site\'s sector with the same code, else the one the text names (the text is kept)', pm);
ok(pm['pm-a2'].event_key === 'ebileta:5001' && pm['pm-a2'].sector_id === null && pm['pm-a2'].section === 'Block Q', 'a code the site does not have becomes none, its text kept', pm['pm-a2']);
const tm = Object.fromEntries((await db.query(`select id, sector_id from public.tickets where id in ('tm-1', 'tm-2')`)).rows.map(r => [r.id, r.sector_id]));
ok(tm['tm-1'] === '1638' && tm['tm-2'] === '1637', 'tickets: their own sector code mapped the same way', tm);
ok((await where('listings', 'listing_id', 'Lm-a')).event_key === 'ebileta:5001' && (await where('listings', 'listing_id', 'Lm-a')).sector_id === '1637', 'listings move, sector mapped');
const smb = await where('sales', 'sale_id', 'Sm-b');
ok(smb.event_key === 'ebileta:5001' && smb.sector_id === null, 'sales move; a sector the site does not have is read again', smb);
const k30 = await where('vg_last_sales', 'vg_key', 'k30');
ok(k30.event_key === 'ebileta:5001' && k30.sector_id === '1638', 'last sales move, sector mapped', k30);
ok((await db.query(`select count(*)::int n from public.vg_scans where vg_event_id = '300000001' and event_key = 'ebileta:5001'`)).rows[0].n === 1
  && (await db.query(`select event_key from public.vg_scan_days where vg_event_id = '300000001'`)).rows[0].event_key === 'ebileta:5001'
  && (await db.query(`select count(*)::int n from public.alerts where event_key = 'ebileta:5001'`)).rows[0].n === 1, 'stored scans, days and alerts move');
const sp = Object.fromEntries((await db.query(`select event_key || '/' || sector_id k, amount::int a, currency c from public.sector_prices where event_key in ('ev:30', 'ebileta:5001')`)).rows.map(r => [r.k, `${r.a} ${r.c}`]));
ok(sp['ebileta:5001/1637'] === '50 EUR' && sp['ebileta:5001/1638'] === '4000 ALL' && Object.keys(sp).length === 2,
  'the price list moves to the mapped sectors; one with no sector, or one the site event has already, is dropped', sp);
const archB = (await db.query('select settings -> $2 a from public.profiles where user_id = $1', [B, 'archivedEvents'])).rows[0].a;
ok(archB.includes('ebileta:5001') && archB.includes('ev:4') && !archB.includes('ev:30'), 'whoever archived the hand-made event has the merged one archived', archB);
const lim = (await db.query(`select data -> 'eventBuyLimits' l from public.team_settings where id = 1`)).rows[0].l;
ok(lim['ebileta:5001'] && lim['ebileta:5001'].max === 4 && !lim['ev:30'], 'the team\'s buy limit for the event follows it', lim);

/* a site event already in use keeps its own number; a TBA time comes over as TBA */
await addEvent(B, { key: 'ev:31', title: 'Albania vs Malta', venue_id: 'kongreseve', starts_on: '2027-10-01', kind: 'football' });
await addEvent(A, { key: 'ebileta:5002', site: 'ebileta', site_id: '5002', title: 'SHQIPERI - MALTA' });
await as(A, `insert into public.requests (id, user_id, event_key, sec, qty) values ('rq-5002', $1, 'ebileta:5002', '1637', 1)`, [A]);
const n31 = await numsOf(['ev:31', 'ebileta:5002']);
const dry2 = (await as(B, 'select public.merge_into_site_event($1, $2, true) r', ['ev:31', 'ebileta:5002'])).rows[0].r;
ok(dry2.own === true && dry2.num === n31['ebileta:5002'], 'the dry run knows the site event keeps its own number', dry2);
const mg2 = await merge(B, 'ev:31', 'ebileta:5002');
const into2 = (await db.query(`select num, venue_id, starts_on::text d, starts_time from public.events where key = 'ebileta:5002'`)).rows[0];
ok(mg2.merged && mg2.num === n31['ebileta:5002'] && into2.num === n31['ebileta:5002'], 'a site event with requests of its own keeps its number', { mg2, into2 });
ok((await db.query(`select num from public.event_numbers where key = 'ev:31'`)).rows[0].num === n31['ev:31'], 'and the hand-made one\'s stays taken');
ok(into2.venue_id === 'kongreseve' && into2.d === '2027-10-01' && into2.starts_time === null, 'a site event with no venue gets the venue and day; no time stays TBA', into2);

/* a day and time that would clash with a third event at the site event's own venue are left out */
await addEvent(B, { key: 'ev:32', title: 'Albania vs Chile', venue_id: 'kongreseve', starts_on: '2027-11-01', starts_time: '21:00', kind: 'football', notes: 'From the club' });
await addEvent(B, { key: 'ev:33', title: 'Another one', venue_id: 'air-albania', starts_on: '2027-11-01', starts_time: '21:00', kind: 'other' });
await addEvent(A, { key: 'ebileta:5003', site: 'ebileta', site_id: '5003', title: 'SHQIPERI - KILI', venue_id: 'air-albania', notes: 'Site note' });
const mg3 = await merge(A, 'ev:32', 'ebileta:5003');
const into3 = (await db.query(`select venue_id, starts_on, kind, notes from public.events where key = 'ebileta:5003'`)).rows[0];
ok(mg3.merged && into3.venue_id === 'air-albania' && into3.starts_on === null && into3.kind === 'football' && into3.notes === 'Site note\nFrom the club',
  'a clash with a third event leaves the site event\'s venue and day as they were; the rest merges, both notes kept', into3);
await db.exec(SCHEMA);
ok((await db.query(`select count(*)::int n from public.events where key in ('ev:30', 'ev:31', 'ev:32')`)).rows[0].n === 0, 'running schema.sql again brings nothing back');
await db.query(`delete from public.requests where id = 'rq-5002'`);   // the cascade checks below count every request

console.log('\n== ticket-site events get their venue and time (schema.sql run again)');
const info = (venue, date, time) => ({ info: { name: 'x', venue, date, time } });
await addEvent(A, { key: 'posttick:9001', site: 'posttick', site_id: '9001', title: 'Show One', extra: info('Pallati i Kongreseve, Tirana', '2027-05-01', '21:30') });
await addEvent(A, { key: 'posttick:9002', site: 'posttick', site_id: '9002', title: 'Show Two', extra: info('KONGRESEVE', '2027-05-01', '21:30') });
await addEvent(A, { key: 'efinity:77', site: 'efinity', site_id: '77', title: 'SENIDAH - SC Cair', extra: info('SC Cair', '2027-05-02', '') });
await addEvent(A, { key: 'ebileta:9100', site: 'ebileta', site_id: '9100', title: 'No date here', extra: info('', '', '') });
await db.exec(SCHEMA);
const site = Object.fromEntries((await db.query(`select key, venue_id, starts_on::text d, starts_time::text t from public.events where site is not null`)).rows.map(r => [r.key, r]));
ok(site['posttick:9001'].venue_id === 'kongreseve' && site['posttick:9001'].d === '2027-05-01' && site['posttick:9001'].t === '21:30:00',
  'a site event gets the venue its text names (another spelling, inside the text) and its local day and time', site['posttick:9001']);
ok(site['posttick:9002'].venue_id === 'kongreseve' && site['posttick:9002'].d === null, 'one whose slot is taken keeps the venue and leaves the day empty', site['posttick:9002']);
const cair = (await db.query(`select v.name, v.aliases, v.tz, v.city from public.events e join public.venues v on v.id = e.venue_id where e.key = 'efinity:77'`)).rows[0];
ok(cair && cair.name === 'SC Cair' && cair.aliases[0] === 'SC Cair' && cair.tz === 'Europe/Tirane' && cair.city === '' && site['efinity:77'].d === '2027-05-02' && site['efinity:77'].t === null,
  'a venue nobody knows yet becomes one, named as the site writes it; no time = TBA', { cair, ev: site['efinity:77'] });
ok(site['ebileta:9100'].venue_id === null && site['ebileta:9100'].d === null, 'an event with no venue or date in its text stays as it was');
const before2 = (await db.query(`select (select count(*)::int from public.venues) v, (select max(updated_at)::text from public.events) e`)).rows[0];
await db.exec(SCHEMA);
const after2 = (await db.query(`select (select count(*)::int from public.venues) v, (select max(updated_at)::text from public.events) e`)).rows[0];
ok(before2.v === after2.v && before2.e === after2.e, 'running it once more changes nothing', { before2, after2 });
await db.query(`delete from public.venues where id = 'senidah-arena'`);
await db.exec(SCHEMA);
ok((await db.query(`select count(*)::int n from public.venues where id = 'senidah-arena'`)).rows[0].n === 0, 'a drawn venue deleted on purpose is not brought back');

console.log('\n== selling for someone else: marks, what the teammate reads, handovers (2026-12-05)');
/* a third member, who must see nothing of it */
const C = '44444444-4444-4444-4444-444444444444';
await db.exec(`insert into auth.users values ('${C}', 'third@example.com'); insert into public.members (user_id, email) values ('${C}', 'third@example.com')`);
await as(A, `insert into public.buy_accounts (id, user_id, email, notes) values ('accf', $1, 'for@example.com', 'my login')`, [A]);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty, price, spent_all, notes, order_ref) values ('pf1', $1, 'accf', 'ebileta:2153', 4, 3000, 12000, 'from Aldo', 'ORD-1')`, [A]);
for (const n of [1, 2, 3, 4]) await as(A, `insert into public.tickets (id, purchase_id, page, row_label, seat, serial, price) values ($1, 'pf1', $2, 'F', $3, $4, 3000)`, ['f' + n, n, String(n), 'FOR ' + n]);
await as(A, `insert into public.listings (listing_id, user_id, event_key, status, tickets, price, payout, currency) values ('15100000001', $1, 'ebileta:2153', 'Active', 4, 120, 400, 'USD')`, [A]);
for (const n of [1, 2, 3, 4]) await linkS(A, '15100000001', 'f' + n);
await as(A, `insert into public.sales (sale_id, user_id, listing_id, tickets, currency, amount, sold_on, status) values ('7800', $1, '15100000001', 2, 'USD', 200, current_date, 'Complete')`, [A]);
const mark = (who, table, idCol, id, user, name = '') => as(who, `update public.${table} set for_user = $1, for_name = $2 where ${idCol} = $3 returning for_user, for_name`, [user, name, id]);

ok((await mark(A, 'purchases', 'id', 'pf1', B)).rows.length === 1, 'the seller marks a lot as a teammate\'s');
ok((await mark(A, 'tickets', 'id', 'f4', A)).rows.length === 1, 'and one ticket of it "mine", over the lot\'s mark');
ok(/for_one/.test(await err(as(A, `update public.listings set for_user = $1, for_name = 'Tom' where listing_id = '15100000001'`, [B]))), 'a mark is a teammate or a name, not both');
ok(/for_not_member/.test(await err(mark(A, 'listings', 'listing_id', '15100000001', X))), 'only a teammate (or a typed name)');
ok(/for_self/.test(await err(mark(A, 'listings', 'listing_id', '15100000001', A))), 'a listing is never marked as its own owner\'s');
ok(/for_name|_for_name/.test(await err(mark(A, 'listings', 'listing_id', '15100000001', null, 'x'.repeat(61)))), 'a name is 60 characters at most');
ok((await mark(B, 'purchases', 'id', 'pf1', null)).rows.length === 0, 'only the owner marks a row (the teammate changes nothing)');
/* a lot of A's, two of its three tickets shared with B */
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty, price) values ('pf2', $1, 'accf', 'ebileta:2153', 3, 3000)`, [A]);
for (const n of [1, 2, 3]) await as(A, `insert into public.tickets (id, purchase_id, page, price) values ($1, 'pf2', $2, 3000)`, ['g2' + n, n]);
await as(A, `select public.save_share('gf2', 'pf2', '{g21,g22}', $1::jsonb)`, [JSON.stringify([{ user: A, qty: 1 }, { user: B, qty: 1 }])]);
ok(/for_shared/.test(await err(mark(A, 'purchases', 'id', 'pf2', C))), 'a shared lot is never marked');
ok(/for_shared/.test(await err(mark(A, 'tickets', 'id', 'g21', C))), 'nor a ticket in a share');
ok((await mark(A, 'tickets', 'id', 'g23', C)).rows.length === 1, 'its ticket not in the share may be');
await mark(A, 'tickets', 'id', 'g23', null);
ok(/share_marked/.test(await err(as(A, `select public.save_share('gf', 'pf1', '{f1,f2}', $1::jsonb)`, [JSON.stringify([{ user: A, qty: 1 }, { user: B, qty: 1 }])]))),
  'and a marked lot is never shared');

const heldOf = async who => {
  const ids = async (view, col) => (await as(who, `select ${col} id from public.${view} order by 1`)).rows.map(r => r.id).join();
  return { lots: await ids('held_lots', 'id'), tickets: await ids('held_tickets', 'id'), links: (await as(who, 'select * from public.held_links')).rows.length,
    listings: await ids('held_listings', 'listing_id'), sales: await ids('held_sales', 'sale_id') };
};
let hb = await heldOf(B);
ok(hb.lots === 'pf1' && hb.tickets === 'f1,f2,f3' && hb.links === 3 && hb.listings === '15100000001' && hb.sales === '7800',
  'the teammate reads the lot, their 3 tickets (not the one marked "mine"), their links, the listing and its sale that has not said which tickets it took', hb);
const hl = (await as(B, 'select * from public.held_lots')).rows[0];
ok(!('account_id' in hl) && !('notes' in hl) && !('order_ref' in hl) && Number(hl.spent_all) === 12000 && hl.for_user === B, 'the lot without its account, order or notes, with what it cost', hl);
ok(Number((await as(B, 'select payout from public.held_listings')).rows[0].payout) === 400, 'the listing with its payout');
const hc = await heldOf(C);
ok(!hc.lots && !hc.tickets && !hc.links && !hc.listings && !hc.sales, 'another teammate reads none of it', hc);
const ha = await heldOf(A);
ok(!ha.lots && !ha.tickets && !ha.listings && !ha.sales, 'the seller reads their own rows as before, not through the views', ha);
ok((await as(B, `select * from public.tickets where purchase_id = 'pf1'`)).rows.length === 0, 'the tables themselves stay the seller\'s');
ok(/permission denied/.test(await fails(B, `update public.held_tickets set seat = 'x'`)), 'the held views cannot be written through');
ok(/permission denied/.test(await fails(B, `select public.ticket_key('f1')`)) && /permission denied/.test(await fails(B, `select public.sale_for('7800', 'n:tom')`)),
  'nobody asks whose someone else\'s ticket or sale is straight');

/* a sale that named its one ticket, the seller's own: not the teammate's */
await as(A, `insert into public.sales (sale_id, user_id, listing_id, tickets, currency, amount, sold_on, status) values ('7801', $1, '15100000001', 1, 'USD', 80, current_date, 'Complete')`, [A]);
await as(A, `update public.tickets set sale_id = '7801' where id = 'f4'`);
await as(A, `update public.tickets set sale_id = '7800' where id in ('f1', 'f2')`);
ok((await heldOf(B)).sales === '7800', 'a sale that took only the seller\'s own ticket is not the teammate\'s');
await as(A, `insert into public.deposits (id, user_id, received_on, currency, amount, amount_all) values ('dF', $1, '2026-12-03', 'USD', 280, 22400)`, [A]);
await as(A, `insert into public.deposit_sales (deposit_id, sale_id) values ('dF', '7800'), ('dF', '7801')`);
const bF = (await as(B, `select banked_all, named from public.held_sales where sale_id = '7800'`)).rows[0];
ok(Math.abs(Number(bF.banked_all) - 22400 * 200 / 280) < 1e-6 && bF.named === 2, 'the teammate reads the lek the bank credited for that sale, and how many tickets it names', bF);
ok((await as(B, `select * from public.banked('7801')`)).rows.length === 0 && (await as(B, 'select * from public.deposits')).rows.length === 0,
  'never for a sale that is not theirs, nor the deposit itself');

/* no lot behind them: a listing for someone outside the team, a sale for another teammate */
await as(A, `insert into public.listings (listing_id, user_id, event_key, status, tickets, payout, currency) values ('15100000002', $1, 'ebileta:2153', 'Active', 2, 180, 'USD')`, [A]);
ok((await mark(A, 'listings', 'listing_id', '15100000002', null, '  Uncle   Tom ')).rows[0].for_name === 'Uncle Tom', 'someone outside the team, by name (tidied)');
await as(A, `insert into public.sales (sale_id, user_id, listing_id, tickets, currency, amount, sold_on, status) values ('7802', $1, '15100000002', 2, 'USD', 180, current_date, 'Get Paid')`, [A]);
await as(A, `insert into public.sales (sale_id, user_id, tickets, currency, amount, sold_on, status, for_user) values ('7803', $1, 1, 'USD', 90, current_date, 'Get Paid', $2)`, [A, C]);
ok((await heldOf(C)).sales === '7803' && (await heldOf(B)).sales === '7800', 'a sale marked as a teammate\'s is theirs to read, nobody else\'s');
/* an older build saves the sale again, with the columns it knows: the mark stays */
await as(A, `insert into public.sales (sale_id, user_id, tickets, amount, status) values ('7803', $1, 1, 95, 'Complete')
  on conflict (sale_id) do update set amount = excluded.amount, status = excluded.status`, [A]);
ok((await db.query(`select for_user from public.sales where sale_id = '7803'`)).rows[0].for_user === C, 'an older build saving the sale keeps its mark');
ok((await as(A, `update public.tickets set status_pin = 'to_pass_on', pinned_over = 'done' where id = 'f1' returning 1`)).rows.length === 1,
  'To pass on is a status that can be set by hand');
await as(A, `update public.tickets set status_pin = null, pinned_over = null where id = 'f1'`);

/* handovers */
const hand = (who, id, fields, refs) => as(who, `select public.save_handover($1, $2::jsonb, $3::text[]) h`, [id, JSON.stringify(fields), `{${refs.join(',')}}`]);
ok((await hand(A, 'h1', { to_user: B, given_on: '2026-12-04', amount_all: 15000, fee_all: 0, lek: { 's:7800': 16000 } }, ['s:7800'])).rows[0].h === 'h1',
  'the seller records money handed to the teammate, over a sale of theirs');
ok(/handover_twice/.test(await err(hand(A, 'h9', { to_user: B, amount_all: 1 }, ['s:7800']))), 'an item is in one handover at most');
ok(/handover_item/.test(await err(hand(A, 'h9', { to_user: B, amount_all: 1 }, ['s:7801']))), 'only money held for them');
ok(/handover_item/.test(await err(hand(A, 'h9', { to_user: B, amount_all: 1 }, ['s:7802']))), 'not someone else\'s');
ok((await hand(A, 'h3', { to_name: 'uncle tom', amount_all: 14000 }, ['s:7802'])).rows[0].h === 'h3', 'to someone outside the team, over a sale of a listing marked as theirs (names match whatever their case)');
await as(A, `update public.purchases set assigned = '{"other": [{"id": "of1", "qty": 1, "tickets": ["f3"], "lek": 5000}]}' where id = 'pf1'`);
ok((await hand(B, 'h2', { from: A, to_user: B, amount_all: 5000 }, ['o:pf1:of1'])).rows[0].h === 'h2', 'the teammate records what they got (a ticket sold outside viagogo)');
ok(/handover_not_yours/.test(await err(hand(C, 'h8', { from: A, to_user: B, amount_all: 1 }, []))), 'nobody records money handed to someone else');
ok(/handover_not_yours/.test(await err(hand(B, 'h3', { from: A, to_name: 'uncle tom', amount_all: 1 }, []))), 'nor changes someone else\'s');
ok((await as(B, 'select id, created_by from public.handovers order by id')).rows.map(r => `${r.id}:${r.created_by === B ? 'B' : 'A'}`).join() === 'h1:A,h2:B',
  'the teammate reads the handovers to them, and who recorded each');
ok((await as(B, 'select ref from public.handover_items order by ref')).rows.map(r => r.ref).join() === 'o:pf1:of1,s:7800', 'and what they cover');
ok((await as(C, 'select * from public.handovers')).rows.length === 0 && (await as(C, 'select * from public.handover_items')).rows.length === 0, 'another teammate reads none');
ok((await as(A, `select to_key, lek from public.handover_items where handover_id = 'h3'`)).rows.map(r => r.to_key).join() === 'n:uncletom', 'a name is kept as one key');
ok(/row-level security|permission denied/.test(await fails(A, `insert into public.handovers (id, user_id, to_name) values ('hx', '${A}', 'x')`)), 'written only through save_handover');

/* a mark is locked while its money is in a handover */
ok(/for_locked/.test(await err(mark(A, 'purchases', 'id', 'pf1', C))), 'the lot\'s mark is locked while its money is in a handover');
ok(/for_locked/.test(await err(mark(A, 'sales', 'sale_id', '7802', null, 'Someone'))), 'so is a sale\'s');
ok((await as(C, `select public.drop_handover('h1') d`)).rows[0].d === false, 'nobody else deletes a handover');
ok((await as(B, `select public.drop_handover('h1') d`)).rows[0].d === true && (await as(A, `select public.drop_handover('h2') d`)).rows[0].d === true,
  'the teammate it went to, or the seller, deletes one');
ok((await mark(A, 'purchases', 'id', 'pf1', B)).rows.length === 1, 'and the mark can change again');
const ssF = (await as(B, 'select public.sync_status() s')).rows[0].s;
ok(/\|3$/.test(ssF.heldTickets) && /\|1$/.test(ssF.heldLots) && /\|1$/.test(ssF.heldSales) && /\|0$/.test(ssF.handovers), 'sync status counts what is held for you', ssF);

console.log('\n== transfer: a lot (or some of it) handed to a teammate for good (2026-12-05, phase 2)');
await as(B, `insert into public.buy_accounts (id, user_id, email) values ('accB', $1, 'aldo.transfers@example.com')`, [B]);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, request_id, qty, price, spent_all, notes, order_ref, assigned)
  values ('pt1', $1, 'accf', 'ebileta:2153', 'ra1', 4, 2500, 10000, 'my note', 'ORD-T', '{"seats": "row T, 1-4"}')`, [A]);
for (const n of [1, 2, 3, 4]) {
  await as(A, `insert into public.tickets (id, purchase_id, page, row_label, seat, serial, price, file_path, status_pin, pinned_over) values ($1, 'pt1', $2, 'T', $3, $4, 2500, $5, $6, $7)`,
    ['tt' + n, n, String(n), 'TR ' + n, `${A}/tt${n}.pdf`, n === 1 ? 'ready' : null, n === 1 ? 'awaiting_tickets' : null]);
  await put(A, `${A}/tt${n}.pdf`);
}
await as(A, `insert into public.listings (listing_id, user_id, event_key, status, tickets, payout, currency) values ('15200000001', $1, 'ebileta:2153', 'Active', 2, 200, 'USD'),
  ('15200000002', $1, 'ebileta:2153', 'Inactive', 1, 100, 'USD')`, [A]);
await linkS(A, '15200000001', 'tt4');
await linkS(A, '15200000002', 'tt3');
const offer = (who, id, lot, to, tickets = [], qty = null) => as(who, `select public.offer_transfer($1, $2, $3, $4::text[], $5) o`, [id, lot, to, `{${tickets.join(',')}}`, qty]);
const accept = (who, id, account, lot = '') => as(who, `select public.accept_transfer($1, $2, $3) l`, [id, account, lot]);

ok(/transfer_not_yours/.test(await err(offer(B, 'x1', 'pt1', B))), 'only the lot\'s owner offers it');
ok(/transfer_to/.test(await err(offer(A, 'x1', 'pt1', X))) && /transfer_to/.test(await err(offer(A, 'x1', 'pt1', A))), 'to a teammate, never to themselves');
ok(/transfer_listed/.test(await err(offer(A, 'x1', 'pt1', B))), 'not the whole lot while a ticket of it is on an active listing');
ok(/transfer_listed/.test(await err(offer(A, 'x1', 'pt1', B, ['tt4']))), 'nor that ticket');
ok(/transfer_tickets/.test(await err(offer(A, 'x1', 'pt1', B, ['f1']))), 'only tickets of that lot');
ok(/transfer_qty/.test(await err(offer(A, 'x1', 'pt1', B, [], 2))), 'a lot with tickets picks them, not a number');
ok(/transfer_shared/.test(await err(offer(A, 'x1', 'pf2', B, ['g23']))), 'never from a shared lot');
ok((await offer(A, 'tr1', 'pt1', B, ['tt1', 'tt2', 'tt3'])).rows[0].o === 'tr1', 'the owner offers three free tickets (one on an ended listing) to a teammate');
ok(/transfer_waiting/.test(await err(offer(A, 'tr2', 'pt1', C, ['tt1']))), 'one offer a lot at a time');
const ofB = (await as(B, 'select * from public.transfer_offers')).rows;
ok(ofB.length === 1 && ofB[0].tickets === 3 && ofB[0].seats === 'row T seat 1, row T seat 2, row T seat 3' && ofB[0].event_key === 'ebileta:2153' && !('notes' in ofB[0]),
  'the teammate reads the offer: the event, how many, the seats (never the notes)', ofB[0]);
ok((await as(C, 'select * from public.transfer_offers')).rows.length === 0 && (await as(C, 'select * from public.transfers')).rows.length === 0, 'another teammate reads none of it');
ok(/row-level security|permission denied/.test(await fails(A, `insert into public.transfers (id, user_id, to_user, purchase_id) values ('tx', '${A}', '${B}', 'pt1')`)),
  'offers are written only through their functions');
ok(/transfer_account/.test(await err(accept(B, 'tr1', 'accf', 'pB1'))), 'accepted only with one of the teammate\'s own buying accounts');
ok(/transfer_gone/.test(await err(accept(C, 'tr1', 'accB', 'pB1'))), 'only by the teammate it is offered to');
await linkS(A, '15200000001', 'tt2');
ok(/transfer_listed/.test(await err(accept(B, 'tr1', 'accB', 'pB1'))), 'accept checks again: a ticket listed since is refused');
ok((await as(B, 'select count(*)::int n from public.transfer_offers')).rows[0].n === 1, 'and the offer stays');
await as(A, `delete from public.listing_tickets where listing_id = '15200000001' and ticket_id = 'tt2'`);
await as(B, `insert into public.purchases (id, user_id, account_id, event_key, qty) values ('pBx', $1, 'accB', 'ebileta:2153', 1)`, [B]);
await as(B, `insert into public.tickets (id, purchase_id, serial) values ('tbx', 'pBx', 'TR 2')`);
ok(/transfer_serial/.test(await err(accept(B, 'tr1', 'accB', 'pB1'))), 'refused when the teammate has a ticket with the same number already');
await as(B, `update public.tickets set serial = 'TR 22' where id = 'tbx'`);
ok(/transfer_lot/.test(await err(accept(B, 'tr1', 'accB', 'pt1'))), 'part of a lot needs a new lot id');
ok((await accept(B, 'tr1', 'accB', 'pB1')).rows[0].l === 'pB1', 'the teammate accepts: part of the lot becomes a new lot of theirs');
const newLot = (await as(B, `select * from public.purchases where id = 'pB1'`)).rows[0] || {};
ok(newLot.qty === 3 && Number(newLot.spent_all) === 7500 && newLot.account_id === 'accB' && newLot.order_ref === 'ORD-T' && newLot.notes === '' && newLot.request_id === null
  && Number(newLot.price) === 2500 && newLot.event_key === 'ebileta:2153', 'three tickets, three quarters of what it cost, their account, the order number (never the notes)', newLot);
const oldLot = (await as(A, `select qty, spent_all from public.purchases where id = 'pt1'`)).rows[0];
ok(oldLot.qty === 1 && Number(oldLot.spent_all) === 2500, 'the giver\'s lot keeps the rest', oldLot);
const movedT = (await as(B, `select id, purchase_id, status_pin from public.tickets where id like 'tt%' order by id`)).rows;
ok(movedT.map(t => `${t.id}:${t.purchase_id}`).join() === 'tt1:pB1,tt2:pB1,tt3:pB1' && movedT.every(t => t.status_pin === null), 'the tickets go with it, unpinned', movedT);
ok((await as(A, `select id from public.tickets where purchase_id = 'pt1'`)).rows.map(r => r.id).join() === 'tt4', 'the giver keeps the ticket on their listing');
ok((await db.query(`select count(*)::int n from public.listing_tickets where ticket_id = 'tt3'`)).rows[0].n === 0, 'the giver\'s ended listing lets go of it (history)');
ok((await db.query(`select count(*)::int n from public.transfers`)).rows[0].n === 0, 'and the offer is done');

/* the PDFs: the teammate reads and deletes the files of their tickets in the giver's folder, and saves them in their own */
const objs = async who => (await as(who, `select name from storage.objects where name like '%/tt%' order by name`)).rows.map(r => r.name.replace(A, 'A').replace(B, 'B')).join();
ok(await objs(B) === 'A/tt1.pdf,A/tt2.pdf,A/tt3.pdf', 'the teammate reads their tickets\' PDFs where they are, not the giver\'s own', await objs(B));
ok(await objs(C) === '', 'another teammate reads none');
ok(/row-level security/.test(await err(put(B, `${A}/tt5.pdf`))), 'never saves into the giver\'s folder');
await put(B, `${B}/tt2.pdf`);
await as(B, `update public.tickets set file_path = $1 where id = 'tt2'`, [`${B}/tt2.pdf`]);
ok((await as(B, `delete from storage.objects where name = '${A}/tt2.pdf' returning 1`)).rows.length === 1, 'moves one: saves it in their own folder, then deletes the old one');
ok((await as(B, `delete from storage.objects where name = '${A}/tt4.pdf' returning 1`)).rows.length === 0, 'never the giver\'s own ticket\'s file');
const usedF = (await as(A, `select public.file_in_use($1::text[]) u`, [`{${A}/tt1.pdf,${A}/tt3.pdf,${A}/tt4.pdf,${A}/gone.pdf,${B}/tt2.pdf}`])).rows[0].u;
ok(usedF.map(n => n.replace(A, 'A')).sort().join() === 'A/tt1.pdf,A/tt3.pdf,A/tt4.pdf', 'the giver\'s sweep keeps the files a ticket (theirs or the teammate\'s) still points at; asks only of their own folder', usedF);

/* a lot with no tickets: a number of what is free */
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty, price, spent_all, assigned) values ('pt3', $1, 'accf', 'ebileta:2153', 3, 1000, 3000, '{"listings": {"15200000001": 1, "15200000002": 1}}')`, [A]);
ok(/transfer_busy/.test(await err(offer(A, 'tr3', 'pt3', B))), 'not the whole lot while some of it is listed');
ok(/transfer_busy/.test(await err(offer(A, 'tr3', 'pt3', B, [], 3))), 'nor more than is free (an ended listing\'s count is free again)');
ok(/transfer_tickets/.test(await err(offer(A, 'tr3', 'pt3', B, ['tt4']))), 'and it has no tickets to pick');
ok((await offer(A, 'tr3', 'pt3', B, [], 2)).rows[0].o === 'tr3', 'two of the three, offered');
ok((await as(C, `select public.decline_transfer('tr3') d`)).rows[0].d === false && (await as(B, `select public.decline_transfer('tr3') d`)).rows[0].d === true,
  'the teammate (nobody else) declines it');
await offer(A, 'tr3', 'pt3', B, [], 2);
ok((await as(B, `select public.cancel_transfer('tr3') d`)).rows[0].d === false && (await as(A, `select public.cancel_transfer('tr3') d`)).rows[0].d === true,
  'the giver (nobody else) takes it back');
await offer(A, 'tr3', 'pt3', B, [], 2);
ok((await accept(B, 'tr3', 'accB', 'pB3')).rows[0].l === 'pB3', 'accepted: a new lot of two');
const counted = (await db.query(`select id, user_id, qty, spent_all from public.purchases where id in ('pt3', 'pB3') order by id`)).rows;
ok(counted.map(r => `${r.id}:${r.user_id === B ? 'B' : 'A'}:${r.qty}:${Number(r.spent_all)}`).join() === 'pB3:B:2:2000,pt3:A:1:1000', 'two thirds of it, and of its cost, are the teammate\'s', counted);
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty) values ('pt4', $1, 'accf', 'ebileta:2153', 2)`, [A]);
await db.query(`update public.purchases set frozen = true where id = 'pt4'`);
ok(/transfer_frozen/.test(await err(offer(A, 'tr4', 'pt4', B, [], 1))), 'never from a frozen lot');

/* the whole lot: it becomes theirs, marks and request and notes gone, its Seats kept */
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, request_id, qty, price, spent_all, notes, assigned, for_user)
  values ('pt5', $1, 'accf', 'ebileta:2153', 'ra1', 2, 1500, 3000, 'mine to know', '{"seats": "row W, 1-2"}', $2)`, [A, C]);
for (const n of [1, 2]) await as(A, `insert into public.tickets (id, purchase_id, page, serial) values ($1, 'pt5', $2, $3)`, ['tw' + n, n, 'W ' + n]);
await as(A, `update public.tickets set for_user = $1 where id = 'tw2'`, [A]);
ok((await offer(A, 'tr5', 'pt5', B)).rows[0].o === 'tr5', 'the whole lot, offered');
ok((await accept(B, 'tr5', 'accB')).rows[0].l === 'pt5', 'accepted: the same lot, now theirs');
const whole = (await as(B, `select * from public.purchases where id = 'pt5'`)).rows[0] || {};
ok(whole.user_id === B && whole.account_id === 'accB' && whole.request_id === null && whole.for_user === null && whole.notes === '' && whole.assigned.seats === 'row W, 1-2' && whole.qty === 2,
  'its owner, account, request, mark and notes change; its seats stay', whole);
ok((await as(B, `select count(*)::int n from public.tickets where purchase_id = 'pt5' and user_id = $1 and for_user is null`, [B])).rows[0].n === 2, 'its tickets are theirs, unmarked');
ok((await as(A, `select count(*)::int n from public.purchases where id = 'pt5'`)).rows[0].n === 0, 'and the giver no longer sees it');
await as(A, `insert into public.purchases (id, user_id, account_id, event_key, qty) values ('pt6', $1, 'accf', 'ebileta:2153', 1)`, [A]);
await offer(A, 'tr6', 'pt6', B, [], 1);
const ssT = async who => (await as(who, 'select public.sync_status() s')).rows[0].s.transfers;
ok(/\|1$/.test(await ssT(A)) && /\|1$/.test(await ssT(B)) && /\|0$/.test(await ssT(C)), 'sync status counts the offers you made and the ones made to you');
await as(A, `select public.cancel_transfer('tr6')`);

console.log('\n== features per event (2026-12-05): each one\'s ticks, read by the team');
await addEvent(A, { key: 'ebileta:6001', site: 'ebileta', site_id: '6001', title: 'SHQIPERI - SERBI' });                     // upcoming, no day known
await addEvent(A, { key: 'ebileta:6002', site: 'ebileta', site_id: '6002', title: 'OLD ONE', starts_on: '2020-01-01' });     // long over
await addEvent(A, { key: 'ebileta:6003', site: 'ebileta', site_id: '6003', title: 'CALLED OFF', status: 'cancelled' });
await addEvent(A, { key: 'ev:60', title: 'Hand-made', venue_id: 'kongreseve', starts_on: '2027-12-01', kind: 'other' });
/* the switch-over: the run that creates the table, with the team already on the list (as the release's run) */
await db.exec('drop table public.event_features cascade');
await db.exec(SCHEMA);
const ticksOn = async key => (await db.query(`select user_id, features from public.event_features where event_key = $1 order by user_id`, [key])).rows;
const t6001 = await ticksOn('ebileta:6001');
ok(t6001.length === 3 && t6001.every(r => JSON.stringify(r.features) === '{"sectorsOpen":true}'),
  'the run that creates the table ticks "Sectors on sale" for every member on an upcoming ticket-site event', t6001);
ok((await ticksOn('ebileta:6002')).length === 0 && (await ticksOn('ebileta:6003')).length === 0 && (await ticksOn('ev:60')).length === 0,
  'but not on one that is over, cancelled or hand-made');
await as(A, `update public.event_features set features = '{"sectorsOpen": false}' where event_key = 'ebileta:6001' and user_id = $1`, [A]);
await db.exec(SCHEMA);
ok((await db.query(`select features from public.event_features where event_key = 'ebileta:6001' and user_id = $1`, [A])).rows[0].features.sectorsOpen === false,
  'running schema.sql again ticks nothing: an untick stays');

/* the check: the eight keys, true / false; the numbers in range */
const putF = (who, key, features, numbers) => as(who, `insert into public.event_features (user_id, event_key, features, numbers) values ($1, $2, $3::jsonb, $4::jsonb)
  on conflict (user_id, event_key) do update set features = excluded.features, numbers = excluded.numbers returning features, numbers`,
  [who, key, JSON.stringify(features), JSON.stringify(numbers || {})]).then(r => r.rows[0]);
const fA = await putF(A, 'ebileta:6001', { seats: true, lastSale: true, vgSales: 'yes', bogus: true, scanFailing: false }, { vgSalesMin: 7, other: 3, vgPricePct: null });
ok(Object.keys(fA.features).sort().join() === 'lastSale,scanFailing,seats' && fA.features.seats === true && fA.features.lastSale === true
  && fA.features.scanFailing === false && JSON.stringify(fA.numbers) === '{"vgSalesMin":7}',
  'only the eight keys, each true or false, and the two numbers are kept (a null number goes back to its default)', fA);
ok(/bad_number/.test(await err(putF(A, 'ebileta:6001', {}, { vgPricePct: 101 }))) && /bad_number/.test(await err(putF(A, 'ebileta:6001', {}, { vgSalesMin: 2.5 })))
  && /bad_number/.test(await err(putF(A, 'ebileta:6001', {}, { vgSalesMin: '4' }))) && /bad_number/.test(await err(putF(A, 'ebileta:6001', {}, { vgSalesMin: 0 }))),
  'a number out of range, not whole or not a number is refused: bad_number');
const SKF = (await import(pathToFileURL(path.join(EXT, 'core/features.js')).href)).default.features;
const trigKeys = /array\['seats'[^\]]*\]/.exec(SCHEMA)[0].match(/'([a-zA-Z]+)'/g).map(s => s.slice(1, -1));
ok(JSON.stringify(trigKeys) === JSON.stringify(SKF.KEYS), 'the trigger keeps the same keys as core/features.js FEATURES', { trigKeys, keys: SKF.KEYS });
ok(JSON.stringify(Object.fromEntries(Object.entries(SKF.NUMBERS).map(([k, d]) => [k, [d.min, d.max]]))) === '{"vgSalesMin":[1,999],"vgPricePct":[1,100]}'
  && /'vgSalesMin' then 999 else 100/.test(SCHEMA), 'and the same number limits');

/* who reads and writes */
ok((await as(B, `select features from public.event_features where user_id = $1 and event_key = 'ebileta:6001'`, [A])).rows[0].features.seats === true,
  'a teammate reads someone else\'s ticks');
ok(/row-level security/.test(await fails(B, `insert into public.event_features (user_id, event_key) values ($1, 'ev:60')`, [A])), 'but cannot add a row for them');
await as(B, `update public.event_features set features = '{}' where user_id = $1`, [A]);
await as(B, `delete from public.event_features where user_id = $1`, [A]);
ok((await db.query(`select features from public.event_features where user_id = $1 and event_key = 'ebileta:6001'`, [A])).rows[0].features.seats === true,
  'nor change or delete theirs');
ok((await as(X, 'select * from public.event_features')).rows.length === 0, 'a stranger reads none');
ok(/\|\d+$/.test((await as(A, 'select public.sync_status() s')).rows[0].s.eventFeatures), 'sync status counts them');

/* Merge: the ticks are put together, the lower number kept */
await addEvent(B, { key: 'ev:61', title: 'Albania vs Andorra', venue_id: 'air-albania', starts_on: '2027-12-12', kind: 'football' });
await addEvent(A, { key: 'ebileta:6004', site: 'ebileta', site_id: '6004', title: 'SHQIPERI - ANDORRA' });
await putF(A, 'ev:61', { seats: true, vgSales: true }, { vgSalesMin: 6 });
await putF(A, 'ebileta:6004', { seats: false, lastSale: true }, { vgSalesMin: 9, vgPricePct: 20 });
await putF(B, 'ev:61', { vgPrice: true }, { vgPricePct: 15 });
ok((await merge(A, 'ev:61', 'ebileta:6004')).merged === true, 'merged');
const fm = Object.fromEntries((await db.query(`select user_id, features, numbers from public.event_features where event_key in ('ev:61', 'ebileta:6004')`)).rows
  .map(r => [r.user_id === A ? 'A' : 'B', r]));
ok(Object.keys(fm).length === 2 && fm.A.features.seats === true && fm.A.features.lastSale === true && fm.A.features.vgSales === true
  && fm.A.numbers.vgSalesMin === 6 && fm.A.numbers.vgPricePct === 10,
  'two rows of one person become one: a box ticked on either stays ticked, each number the lower (a missing one counts as its default)', fm.A);
ok(fm.B.features.vgPrice === true && fm.B.numbers.vgPricePct === 15, 'a row on the hand-made event alone moves to the site event', fm.B);

/* Delete event: ticks don't block, and go with it */
const delF = (await as(A, `select public.delete_event('ebileta:6004') d`)).rows[0].d;
ok(delF.deleted === true && (await ticksOn('ebileta:6004')).length === 0, 'ticks don\'t stop an event being deleted, and go with it', delF);

/* the newest stored scan of each viagogo event, for "Not scanned lately" */
await db.query(`insert into public.vg_scans (user_id, vg_event_id, scanned_at, rows, saved_by) values
  ($1, '600000001', now() - interval '5 hours', '[]', 'PC old'), ($2, '600000001', now() - interval '1 hour', '[]', 'PC new'),
  ($1, '600000002', now() - interval '4 hours', '[]', 'PC two')`, [A, B]);
const latest = Object.fromEntries((await as(A, `select * from public.vg_scan_latest('{600000001,600000002,600000003}')`)).rows.map(r => [r.vg_event_id, r]));
ok(Object.keys(latest).length === 2 && latest['600000001'].saved_by === 'PC new' && latest['600000001'].user_id === B && latest['600000002'].saved_by === 'PC two',
  'vg_scan_latest: the newest stored scan of each, who stored it; none for one never scanned', latest);
ok((await as(X, `select * from public.vg_scan_latest('{600000001}')`)).rows.length === 0, 'a stranger gets nothing');
await db.query(`insert into public.vg_scans (user_id, market, vg_event_id, scanned_at, rows, saved_by) values ($1, 'stubhub', '600000003', now(), '[]', 'PC sh')`, [A]);
ok((await as(A, `select * from public.vg_scan_latest('{600000003}')`)).rows.length === 0
  && (await as(A, `select * from public.vg_scan_latest('{600000003}', 'stubhub')`)).rows[0].saved_by === 'PC sh', 'by platform: viagogo\'s unless StubHub is asked');
ok(/permission denied/.test(await fails(null, `select * from public.vg_scan_latest('{600000001}')`)), 'anonymous: permission denied');

console.log('\n== section names (2026-12-05, docs/plans/stubhub.md phase 1)');
{
  const require = (await import('node:module')).createRequire(import.meta.url);
  const SKN = require(path.join(EXT, 'core/util.js'));
  require(path.join(EXT, 'core/names.js'));
  /* the key: the same rule and the same strings in JS and SQL */
  const fold = /translate\(replace\(replace\(coalesce\(p, ''\), 'ß', 'ss'\), 'ẞ', 'SS'\),\s*'([^']+)',\s*'([^']+)'\)/.exec(SCHEMA);
  ok(fold && fold[1] === SKN.names.FOLD_FROM && fold[2] === SKN.names.FOLD_TO, 'name_key() folds with the same two strings as SK.names.keyOf');
  const samples = ['Parkett links', 'PARKETT-LINKS', 'Parkétt Links', 'Großer Saal', 'Shqipëri – Čair', 'Đ ł ı Ø', 'E 106', ' sector 103 ', 'Ärger_Über', 'é', '!!', '', 'ﬁ', 'İstanbul'];
  const sqlKeys = (await db.query(`select public.name_key(x) k from unnest($1::text[]) with ordinality t(x, i) order by i`, [samples])).rows.map(r => r.k);
  ok(JSON.stringify(sqlKeys) === JSON.stringify(samples.map(SKN.names.keyOf)), 'name_key() = SK.names.keyOf on every sample', { sql: sqlKeys, js: samples.map(SKN.names.keyOf) });

  /* the one-time copy of viagogo's old picks: the run that creates the table */
  const evSectors = [{ id: '1597', code: 'S103', name: 'TRIBUNA S103' }, { id: '1600', code: 'N103', name: 'TRIBUNA N103' }, { id: '1601', code: 'E105', name: 'TRIBUNA E105' }];
  await addEvent(A, { key: 'ebileta:7001', site: 'ebileta', site_id: '7001', title: 'SHQIPERI - ANDORRA', venue_id: 'air-albania', starts_on: '2027-09-05',
    sectors: evSectors, extra: { viagogo: { events: ['x'], sectors: { s103: '1600', e105: '1601', gone: '9999' } } } });
  await addEvent(A, { key: 'ebileta:7003', site: 'ebileta', site_id: '7003', title: 'SHQIPERI - LETONI', venue_id: 'air-albania', starts_on: '2027-10-01',
    sectors: evSectors, extra: { viagogo: { sectors: { s103: '1597' } } } });
  await addEvent(A, { key: 'ebileta:7002', site: 'ebileta', site_id: '7002', title: 'NO VENUE', sectors: [{ id: '9', code: 'E106', name: 'E106' }],
    extra: { viagogo: { sectors: { e106: '9' } } } });
  await addEvent(A, { key: 'ev:70', title: 'Comedy', venue_id: 'kongreseve', starts_on: '2027-11-01', kind: 'theatre', extra: { viagogo: { sectors: { a1: 'A1' } } } });
  await db.exec('drop table public.section_names cascade');
  await db.exec(SCHEMA);
  const names = async () => (await db.query(`select id, venue_id, event_key, market, name_key, label, codes, how from public.section_names order by venue_id nulls last, event_key, name_key`)).rows;
  const copied = await names();
  const pick = (v, e, k) => copied.find(r => (r.venue_id || null) === v && (r.event_key || null) === e && r.name_key === k);
  ok(pick('air-albania', null, 'S103') && JSON.stringify(pick('air-albania', null, 'S103').codes) === '["S103"]' && pick('air-albania', null, 'S103').how === 'picked',
    'old picks come in as picked names of the venue; where two events at it picked differently, the newer event wins', copied);
  ok(pick('air-albania', null, 'E105') && pick('air-albania', null, 'E105').codes[0] === 'E105' && !copied.some(r => r.name_key === 'GONE'),
    'a pick of a sector the event no longer has is left out');
  ok(pick(null, 'ebileta:7002', 'E106') && pick(null, 'ebileta:7002', 'E106').codes[0] === 'E106', 'an event with no venue gets its own list');
  ok(pick('kongreseve', null, 'A1') && pick('kongreseve', null, 'A1').codes[0] === 'A1', 'a hand-made event\'s pick is a code of its venue\'s sections');
  await db.query(`delete from public.section_names where name_key = 'E105'`);
  await db.exec(SCHEMA);
  ok((await names()).length === copied.length - 1, 'a later run copies nothing: a name deleted stays deleted');

  /* the rules */
  const badName = async (cols, vals) => fails(A, `insert into public.section_names (${cols}) values (${vals})`);
  ok(/bad_name: a name needs a letter/.test(await badName('venue_id, label', `'air-albania', ' -- '`)), 'a name needs a letter or a digit');
  ok(/bad_name: a name belongs to a venue or to one event/.test(await badName('venue_id, event_key, label', `'air-albania', 'ev:70', 'X'`)), 'a venue or an event, not both');
  ok(/bad_name: a name belongs/.test(await badName('label', `'X'`)), 'and not neither');
  ok(/bad_name: unknown marketplace/.test(await badName('venue_id, label, market', `'air-albania', 'X', 'ebay'`)), 'viagogo or StubHub only');
  ok(/bad_name: a name covers 60/.test(await badName('venue_id, label, codes', `'air-albania', 'X', (select array_agg('C' || i) from generate_series(1, 61) i)`)), '60 sectors at most');
  ok(/bad_name: the name is too long/.test(await badName('venue_id, label', `'air-albania', repeat('x', 121)`)), 'a name of 120 letters at most');
  const tidy = (await as(A, `insert into public.section_names (venue_id, label, codes, how, name_key) values ('air-albania', '  Sector 210  ', '{" 210 RIGHT P ", "210 right p", "", "210 LEFT K"}', 'picked', 'ignored') returning *`)).rows[0];
  ok(tidy.label === 'Sector 210' && tidy.name_key === 'SECTOR210' && JSON.stringify(tidy.codes) === '["210 RIGHT P","210 LEFT K"]' && tidy.updated_by === A,
    'the label trimmed, the key always the label\'s, codes trimmed and each once (folded), who mapped it', tidy);
  ok(/duplicate key/.test(await badName('venue_id, label', `'air-albania', 'sector-210'`)), 'one row per venue, marketplace and name');
  await as(A, `insert into public.section_names (venue_id, label, market) values ('air-albania', 'sector 210', 'stubhub')`);
  ok(true, 'the same name on StubHub is a row of its own');
  const off = (await as(B, `update public.section_names set how = 'off' where id = $1 returning codes, updated_by`, [tidy.id])).rows[0];
  ok(off.codes.length === 0 && off.updated_by === B, 'Not a section keeps no codes; the teammate who changed it is who mapped it last', off);

  /* who reads and writes: the team */
  ok((await as(B, 'select * from public.section_names')).rows.length === (await names()).length, 'the team reads every name');
  ok((await as(X, 'select * from public.section_names')).rows.length === 0, 'a stranger reads none');
  ok(/row-level security/.test(await fails(X, `insert into public.section_names (venue_id, label) values ('air-albania', 'Y')`)), 'nor adds one');
  ok(/permission denied/.test(await fails(null, 'select * from public.section_names')), 'anonymous: permission denied');
  ok(/\|\d+$/.test((await as(A, 'select public.sync_status() s')).rows[0].s.sectionNames), 'sync status counts them');
  ok(/not_member/.test(await fails(X, `select public.map_section_name('air-albania', null, 'viagogo', 'Z', '{E105}')`)), 'a stranger cannot map a name');
  ok(/permission denied/.test(await fails(A, `select public.rematch_by('{ebileta:7001}', 'viagogo', 'S103')`)), 'the step that reads again is not asked straight');

  /* adding what a scan saw */
  const addSeen = (who, venue, ev, list) => as(who, 'select public.add_section_names($1, $2, $3, $4::jsonb) r', [venue, ev, 'viagogo', JSON.stringify(list)]).then(r => r.rows[0].r);
  const seen1 = await addSeen(B, 'air-albania', null, [{ label: 'W 101', platform_id: '' }, { label: 'S 103', platform_id: '204', codes: ['N103'] }, { label: ' ', platform_id: '1' }, { label: 'E106', codes: ['E106'] }]);
  const byKey = async k => (await db.query(`select * from public.section_names where venue_id = 'air-albania' and market = 'viagogo' and name_key = $1`, [k])).rows[0];
  ok(seen1.added === 2 && (await byKey('W101')).how === 'auto' && (await byKey('W101')).codes.length === 0 && (await byKey('E106')).codes[0] === 'E106',
    'a new name is added: matched (codes) or not mapped; an empty one is skipped', seen1);
  ok(JSON.stringify((await byKey('S103')).codes) === '["S103"]' && (await byKey('S103')).platform_id === '204' && (await byKey('S103')).label === 'S103',
    'a picked name keeps its codes and label; it gets the platform id it had not', await byKey('S103'));
  const seen2 = await addSeen(B, 'air-albania', null, [{ label: 'W 101' }, { label: 'E106', codes: ['E106'] }]);
  ok(seen2.added === 0 && seen2.seen === 0, 'seen again the same day: nothing is written', seen2);

  /* mapping reads again everyone's listings, sales and last sales with the name */
  const listing = (who, id, ev, sector, section) => as(who, `insert into public.listings (listing_id, user_id, event_key, sector_id, section, status, tickets)
    values ($1, $2, $3, $4, $5, 'Active', 2)`, [id, who, ev, sector, section]);
  await listing(A, 'Ln-1', 'ebileta:7001', null, 'W 101');
  await listing(B, 'Ln-2', 'ebileta:7003', null, 'w101');
  await listing(A, 'Ln-3', 'ebileta:7001', '1597', 'W101');          // its request decides
  await as(A, `insert into public.requests (id, user_id, event_key, sec, qty, listing) values ('rq-names', $1, 'ebileta:7001', '1597', 2, 'Ln-3')`, [A]);
  await as(B, `insert into public.sales (sale_id, user_id, event_key, section, tickets) values ('Sn-1', $1, 'ebileta:7001', 'W-101', 2)`, [B]);
  await as(A, `insert into public.vg_last_sales (vg_key, event_key, section, tickets, price) values ('k', 'ebileta:7003', 'W 101', 2, 80)`);
  const sectorOf = async () => Object.fromEntries((await db.query(`select listing_id k, sector_id s from public.listings where listing_id like 'Ln-%'
    union all select sale_id, sector_id from public.sales where sale_id = 'Sn-1' union all select 'last', sector_id from public.vg_last_sales where vg_key = 'k'`)).rows.map(r => [r.k, r.s]));
  const mapped = (await as(B, `select public.map_section_name('air-albania', null, 'viagogo', 'W 101', '{N103}') r`)).rows[0].r;
  let at = await sectorOf();
  ok(mapped.row.how === 'picked' && mapped.rematched.listings === 2 && mapped.rematched.sales === 1 && mapped.rematched.lastSales === 1
    && at['Ln-1'] === '1600' && at['Ln-2'] === '1600' && at['Sn-1'] === '1600' && at.last === '1600',
    'mapping a name reads again every listing, sale and last sale with it on the venue\'s events, everyone\'s', { mapped, at });
  ok(at['Ln-3'] === '1597', 'a listing a request holds keeps its request\'s sector', at);
  await as(A, `select public.map_section_name('air-albania', null, 'viagogo', 'W 101', '{N103,S103}')`);
  at = await sectorOf();
  ok(at['Ln-1'] === null && at['Ln-2'] === null && at.last === null, 'a tribune: no one sector', at);
  await as(A, `select public.map_section_name(null, 'ebileta:7001', 'viagogo', 'W 101', '{E105}')`);
  at = await sectorOf();
  ok(at['Ln-1'] === '1601' && at['Sn-1'] === '1601' && at['Ln-2'] === null, 'an event\'s own name overrides its venue\'s, on that event only', at);
  const override = (await db.query(`select id from public.section_names where event_key = 'ebileta:7001' and name_key = 'W101'`)).rows[0].id;
  const dropped = (await as(B, 'select public.drop_section_name($1) r', [override])).rows[0].r;
  at = await sectorOf();
  ok(dropped.deleted === true && at['Ln-1'] === null && at['Sn-1'] === null, 'deleting the override: the venue\'s name applies again', { dropped, at });
  await as(A, `select public.map_section_name('air-albania', null, 'viagogo', 'W 101', '{}', 'off')`);
  ok((await byKey('W101')).codes.length === 0 && (await sectorOf())['Ln-2'] === null, 'Not a section: no sector');
  await as(A, `select public.map_section_name('air-albania', null, 'viagogo', 'S 103', '{}', 'auto')`);
  await listing(A, 'Ln-4', 'ebileta:7001', '1600', 'S 103');
  await as(A, `select public.rematch_names($1)`, [(await byKey('S103')).id]);
  ok((await sectorOf())['Ln-4'] === '1597', 'not mapped: the sector whose code it is (S 103 = S103)');

  /* a name that was not mapped is filled by a scan once the sectors match: read again */
  const fill = await addSeen(A, 'air-albania', null, [{ label: 'S 103', codes: ['S103'] }]);
  ok(fill.filled === 1 && JSON.stringify((await byKey('S103')).codes) === '["S103"]', 'a not-mapped name is filled when today\'s rules now match it', fill);

  const before = (await names()).length;
  await db.exec(SCHEMA);
  ok((await names()).length === before && JSON.stringify((await byKey('S103')).codes) === '["S103"]', 'running schema.sql again changes no name');
  /* names go with their venue or event */
  await db.query(`delete from public.listings where listing_id like 'Ln-%'`);
  await db.query(`delete from public.requests where id = 'rq-names'`);
  await db.query(`delete from public.events where key = 'ebileta:7002'`);
  ok((await db.query(`select count(*)::int n from public.section_names where event_key = 'ebileta:7002'`)).rows[0].n === 0, 'an event\'s own names go with it');
}

console.log('\n== short sector names (docs/plans/sector-short-names.md, 2026-12-11)');
{
  const require = (await import('node:module')).createRequire(import.meta.url);
  const SKS = require(path.join(EXT, 'core/util.js'));
  require(path.join(EXT, 'core/names.js'));
  /* one rule in JS and SQL, on one list of cases */
  const CASES = JSON.parse(fs.readFileSync(path.join(EXT, 'tests/fixtures/short-names.json'), 'utf8')).cases;
  const shorts = (await db.query(`select public.section_short(x) s from unnest($1::text[]) with ordinality t(x, i) order by i`, [CASES.map(c => c[0])])).rows.map(r => r.s);
  const wrongSql = CASES.map((c, i) => [c[0], c[1], shorts[i]]).filter(x => x[1] !== x[2]);
  ok(!wrongSql.length, 'section_short() gives every short name on the list', wrongSql);
  const wrongJs = CASES.filter(c => SKS.names.shortOf(c[0]) !== c[1]).map(c => [c[0], c[1], SKS.names.shortOf(c[0])]);
  ok(!wrongJs.length, 'and so does SK.names.shortOf', wrongJs);

  /* a venue whose codes came from the platforms' names, two hand-made events and a ticket-site one at it */
  const SECS = [{ code: 'Section 101' }, { code: 'Floor General Admission' }, { code: 'General Admission', name: 'Standing area', stand: 'Floor' },
    { code: 'A', name: 'Alpha' }, { code: 'Block A', name: 'Block A seats', stand: 'East' }, { code: 'N101' }, { code: 'Standing' }];
  await as(A, `insert into public.venues (id, name, city, sections) values ('v-short', 'Short Hall', 'Tirana', $1::jsonb)`, [JSON.stringify(SECS)]);
  await addEvent(A, { key: 'ev:short1', title: 'Show one', venue_id: 'v-short', starts_on: '2027-11-02', kind: 'theatre',
    extra: { listScan: { scope: 'picked', codes: ['Block A', 'A', 'Section 101'] }, viagogo: { events: ['x'], sectors: { blocka: 'Block A', n101: 'N101' } } } });
  await addEvent(A, { key: 'ev:short2', title: 'Show two', venue_id: 'v-short', starts_on: '2027-11-03', kind: 'theatre' });
  await addEvent(A, { key: 'ebileta:7101', site: 'ebileta', site_id: '7101', title: 'SITE SHOW', venue_id: 'v-short', starts_on: '2027-11-04',
    sectors: [{ id: '55', code: 'Section 101', name: 'Section 101' }] });
  const sectorText = async (key, text) => (await as(A, 'select public.sector_of_text($1, $2) s', [key, text])).rows[0].s;
  ok(await sectorText('ev:short1', 'general admission') === 'General Admission' && await sectorText('ev:short1', 'Sec 101') === null,
    'before: a text finds the code it is, and a short name no code has finds nothing');

  /* what the venue's codes are on: everyone's */
  await as(A, `insert into public.buy_accounts (id, user_id, email) values ('accS', $1, 'short@example.com')`, [A]);
  await as(A, `insert into public.purchases (id, user_id, account_id, event_key, sector_id, qty) values ('pS1', $1, 'accS', 'ev:short1', 'Section 101', 2)`, [A]);
  await as(A, `insert into public.tickets (id, purchase_id, page, sector_text, sector_id) values ('tS1', 'pS1', 1, 'Section 101', 'Section 101')`);
  await as(B, `insert into public.listings (listing_id, user_id, event_key, sector_id, section, status, tickets) values ('LS-1', $1, 'ev:short1', 'Block A', 'Block A', 'Active', 2)`, [B]);
  await as(B, `insert into public.listings (listing_id, user_id, event_key, sector_id, section, status, tickets) values ('LS-2', $1, 'ebileta:7101', '55', 'Section 101', 'Active', 2)`, [B]);
  await as(B, `insert into public.sales (sale_id, user_id, event_key, sector_id, section, tickets) values ('SS-1', $1, 'ev:short1', 'General Admission', 'GA', 2)`, [B]);
  await db.query(`insert into public.vg_last_sales (vg_key, event_key, tickets, price, sector_id) values ('kS', 'ev:short2', 2, 90, 'Standing')`);
  await as(A, `insert into public.sector_prices (event_key, sector_id, amount, currency) values
    ('ev:short1', 'A', 100, 'ALL'), ('ev:short1', 'Block A', 200, 'ALL'), ('ev:short1', 'Floor General Admission', 300, 'ALL'),
    ('ev:short1', 'General Admission', 400, 'ALL'), ('ev:short1', 'Section 101', 50, 'ALL')`);
  await db.query(`insert into public.vg_scans (user_id, vg_event_id, event_key, scanned_at, listings, rows, scope)
    values ($1, '170000001', 'ev:short1', '2026-12-10T10:00:00Z', 0, '[]', '{"kind": "picked", "codes": ["General Admission", "Floor General Admission"], "ids": ["1", "2"]}')`, [A]);
  await as(A, `insert into public.section_names (venue_id, label, codes, how) values ('v-short', 'Block A', '{Block A,N101}', 'picked'),
    ('v-short', 'GA', '{General Admission,Floor General Admission}', 'picked')`);
  await as(B, `insert into public.section_names (event_key, label, codes, how) values ('ev:short1', 'Standing', '{Standing}', 'picked'),
    ('ebileta:7101', 'Section 101', '{Section 101}', 'picked')`);

  const rename = (who, dry, sig) => as(who, 'select public.rename_venue_sections($1, $2, $3) r', ['v-short', dry, sig]).then(r => r.rows[0].r);
  const venueNow = async () => (await one1(`select sections, md5(sections::text) sig from public.venues where id = 'v-short'`));
  const was = await venueNow();
  /* (jsonb keeps an object's keys in its own order: compared as lists) */
  const pairsOf = r => JSON.stringify(r.pairs.map(p => [p.from, p.to, p.merge]));
  const sorted = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
  const dry = await rename(B, true);
  ok(dry.dry === true && dry.stale === false && dry.sig === was.sig && pairsOf(dry) === JSON.stringify([
    ['Section 101', '101', false], ['Floor General Admission', 'GA', false], ['General Admission', 'GA', true], ['Block A', 'A', true], ['Standing', 'FS', false]]),
  'the preview: each code the rule changes, and the ones that merge into a code the venue has or gets', dry);
  ok(sorted(dry.counts) === sorted({ events: 2, lots: 1, tickets: 1, listings: 1, sales: 1, lastSales: 1, prices: 4, scans: 0, requests: 0, scopes: 2, remembered: 1, names: 3 }),
    'and what moves, everyone\'s, on the venue\'s hand-made events only', dry.counts);
  ok((await venueNow()).sig === was.sig, 'a preview changes nothing');
  const stale = await rename(B, false, 'not-the-sig');
  ok(stale.stale === true && stale.dry === true && (await venueNow()).sig === was.sig && pairsOf(stale) === pairsOf(dry),
    'a sig that is not the venue\'s now: refused as stale, with a new preview', stale);
  ok(/not_member/.test(await fails(X, `select public.rename_venue_sections('v-short', false, '${was.sig}')`)), 'a stranger cannot rename');
  ok(/bad_venue/.test(await fails(A, `select public.rename_venue_sections('no-such', true)`)), 'nor anyone a venue that is not there');

  const done = await rename(A, false, dry.sig);
  const after = await venueNow();
  ok(done.dry === false && done.sig === after.sig && JSON.stringify(after.sections.map(s => [s.code, s.name, s.stand || ''])) === JSON.stringify([
    ['101', '', ''], ['GA', 'Standing area', 'Floor'], ['A', 'Alpha', 'East'], ['N101', '', ''], ['FS', 'Standing', '']]),
  'the venue\'s codes are short; a merge keeps the code that stays and its description, filled where it had none; a rename (FS) gets the old code as its description', after.sections);
  const val = async sql => (await db.query(sql)).rows[0];
  ok((await val(`select sector_id s from public.purchases where id = 'pS1'`)).s === '101' && (await val(`select sector_id s from public.tickets where id = 'tS1'`)).s === '101'
    && (await val(`select sector_id s from public.listings where listing_id = 'LS-1'`)).s === 'A' && (await val(`select sector_id s from public.sales where sale_id = 'SS-1'`)).s === 'GA'
    && (await val(`select sector_id s from public.vg_last_sales where vg_key = 'kS'`)).s === 'FS',
  'lots, tickets, listings, sales and last sales move with their sector, everyone\'s');
  const prices = Object.fromEntries((await db.query(`select sector_id, amount from public.sector_prices where event_key = 'ev:short1'`)).rows.map(r => [r.sector_id, Number(r.amount)]));
  ok(prices.A === 100 && prices.GA === 300 && prices['101'] === 50 && Object.keys(prices).length === 3,
    'prices move; where two land on one sector, the code that stays keeps its own', prices);
  const ev1 = (await val(`select extra from public.events where key = 'ev:short1'`)).extra;
  ok(JSON.stringify(ev1.listScan.codes) === '["A","101"]' && ev1.viagogo.sectors.blocka === 'A' && ev1.viagogo.sectors.n101 === 'N101' && ev1.viagogo.events[0] === 'x',
    'the picked sectors of its scheduled scans (each once) and the drawer\'s remembered sectors move', ev1);
  ok(JSON.stringify((await val(`select scope from public.vg_scans where vg_event_id = '170000001'`)).scope.codes) === '["GA"]', 'and a stored scan\'s picked sectors');
  const nm = Object.fromEntries((await db.query(`select coalesce(venue_id, event_key) || ':' || name_key k, codes, updated_by from public.section_names
    where venue_id = 'v-short' or event_key in ('ev:short1', 'ebileta:7101')`)).rows.map(r => [r.k, r]));
  ok(JSON.stringify(nm['v-short:BLOCKA'].codes) === '["A","N101"]' && JSON.stringify(nm['v-short:GA'].codes) === '["GA"]'
    && JSON.stringify(nm['ev:short1:STANDING'].codes) === '["FS"]' && nm['ev:short1:STANDING'].updated_by === B,
  'the venue\'s names and its hand-made events\' own names point at the new codes, each once, and keep who mapped them', nm);
  ok((await val(`select sector_id s from public.listings where listing_id = 'LS-2'`)).s === '55' && JSON.stringify(nm['ebileta:7101:SECTION101'].codes) === '["Section 101"]',
    'a ticket-site event at the venue keeps its own sectors and names');
  ok(await sectorText('ev:short1', 'Sec 101') === '101' && await sectorText('ev:short1', 'Floor General Admission') === 'GA' && await sectorText('ev:short2', 'GA') === 'GA',
    'a text now finds its sector by its short name too');
  const twice = await rename(A, true);
  ok(twice.pairs.length === 0 && (await rename(A, false, was.sig)).stale === true, 'nothing more to shorten; the old preview is stale');
  await db.exec(SCHEMA);
  ok(JSON.stringify((await venueNow()).sections) === JSON.stringify(after.sections), 'running schema.sql again leaves the venue as it is');
  await db.query(`delete from public.section_names where venue_id = 'v-short' or event_key in ('ev:short1', 'ev:short2', 'ebileta:7101')`);
  await db.query(`delete from public.vg_scans where vg_event_id = '170000001'`);
  await db.query(`delete from public.listings where listing_id in ('LS-1', 'LS-2')`);
  await db.query(`delete from public.sales where sale_id = 'SS-1'`);
  await db.query(`delete from public.vg_last_sales where vg_key = 'kS'`);
  await db.query(`delete from public.purchases where id = 'pS1'`);
  await db.query(`delete from public.buy_accounts where id = 'accS'`);
  await db.query(`delete from public.events where key in ('ev:short1', 'ev:short2', 'ebileta:7101')`);
  await db.query(`delete from public.venues where id = 'v-short'`);
}

console.log('\n== enrolled pages from before 7.17.0 (docs/plans/listing-scans.md D35)');
{
  const pages = async () => (await db.query(`select market || ':' || vg_event_id k, since, user_id from public.vg_scan_enrolled order by 1`)).rows;
  const expected = (await db.query(`select market || ':' || vg_event_id k, min(at) since from (
      select market, vg_event_id, scanned_at at from public.vg_scans
      union all select market, vg_event_id, (day::timestamp at time zone 'UTC') from public.vg_scan_days) x group by 1 order by 1`)).rows;
  await db.exec('drop table public.vg_scan_enrolled');
  await db.exec(SCHEMA);
  const got = await pages();
  ok(got.length === expected.length && got.length > 0 && got.every((r, i) => r.k === expected[i].k
      && new Date(r.since).getTime() === new Date(expected[i].since).getTime() && r.user_id === null),
    'made once, the table takes every page with stored scans or daily records, from its oldest', { got, expected });
  ok(got.some(r => r.k === 'viagogo:161613700'), 'a page with only daily records counts as scanned');
  await db.query(`delete from public.vg_scan_enrolled where vg_event_id = '161613700'`);
  await db.exec(SCHEMA);
  ok((await pages()).length === got.length - got.filter(r => r.k.endsWith(':161613700')).length, 'a rerun of schema.sql never fills it again');
}

console.log('\n== the 24-hour clock (2026-12-11)');
{
  const require = (await import('node:module')).createRequire(import.meta.url);
  const SKC = require(path.join(EXT, 'core/util.js'));
  const samples = ['Shqiperi - Finlande - November 12, 2026, 8:45 PM - Air Albania Stadium', 'Max Amini - 01/04/2027 7:00 PM - Düsseldorf',
    'Sat, 26 Sep • 8:45 PM', '9 pm', '8:45PM', '12 PM', '12 AM', '12:30 a.m.', '7:05 am', '07:05 AM', '10:15 PM', '11 pm', '20:45 PM', '0:15 AM',
    '00:15 am', 'at 9 PM.', '20:45', 'Section 2 AMBASADOR', 'Row 101 PM2', '25 PM', '8:65 PM', '123 PM', '1.5 PM', '2026-12-15 19:30',
    'p.m. 9', '8 PM and 9:30 AM', ''];
  const sql = (await db.query(`select s, public.to_24h(s) t from unnest($1::text[]) s`, [samples])).rows;
  const off = sql.filter(r => r.t !== SKC.util.to24h(r.s)).map(r => ({ s: r.s, sql: r.t, js: SKC.util.to24h(r.s) }));
  ok(off.length === 0, 'public.to_24h and SK.util.to24h turn the same text the same way', off);
  ok((await one1(`select public.to_24h(null) t`)).t === null, 'null stays null');

  await as(A, `insert into public.events (key, site, site_id, title, date) values ('posttick:clock', 'posttick', 'clock', 'Max Amini - 27.11.2026 - 9:30 PM - Tirana', 'November 12, 2026, 8:45 PM')`);
  const ev = await one1(`select title, date from public.events where key = 'posttick:clock'`);
  ok(ev.title === 'Max Amini - 27.11.2026 - 21:30 - Tirana' && ev.date === 'November 12, 2026, 20:45', 'an event written in 12 hours is saved in 24 (a PC on an older version)', ev);
  await as(A, `update public.events set title = 'Max Amini - 27.11.2026 - 6 PM' where key = 'posttick:clock'`);
  ok((await one1(`select title from public.events where key = 'posttick:clock'`)).title === 'Max Amini - 27.11.2026 - 18:00', 'and so is a change to it');
  await as(A, `insert into public.listings (listing_id, user_id, title, event_when) values ('13900000777', $1, 'Albania vs Serbia', 'Sat, 26 Sep • 8:45 PM')`, [A]);
  ok((await one1(`select event_when from public.listings where listing_id = '13900000777'`)).event_when === 'Sat, 26 Sep • 20:45', 'a listing\'s event time too');
  await db.query(`insert into public.catalog (site, site_id, data) values ('ebileta', 'clock', '{"title": "X", "date": "September 24, 2026, 8:45 PM", "status": "high"}')`);
  const cat = await one1(`select data from public.catalog where site = 'ebileta' and site_id = 'clock'`);
  ok(cat.data.date === 'September 24, 2026, 20:45' && cat.data.status === 'high', 'a catalog entry\'s date too, the rest of it kept', cat.data);

  /* what was stored before the trigger: turned by the next run of schema.sql, once */
  for (const t of ['events', 'listings', 'catalog']) await db.exec(`alter table public.${t} disable trigger clock_24h`);
  await db.query(`update public.events set title = 'Old - 1:00 PM' where key = 'posttick:clock'`);
  await db.query(`update public.listings set event_when = 'Sun, 4 Oct • 6:00 PM' where listing_id = '13900000777'`);
  await db.query(`update public.catalog set data = data || '{"date": "October 4, 2026, 6:00 PM"}' where site = 'ebileta' and site_id = 'clock'`);
  for (const t of ['events', 'listings', 'catalog']) await db.exec(`alter table public.${t} enable trigger clock_24h`);
  await db.exec(SCHEMA);
  const after = await one1(`select (select title from public.events where key = 'posttick:clock') e,
    (select event_when from public.listings where listing_id = '13900000777') l, (select data ->> 'date' from public.catalog where site_id = 'clock') c`);
  ok(after.e === 'Old - 13:00' && after.l === 'Sun, 4 Oct • 18:00' && after.c === 'October 4, 2026, 18:00', 'rows saved in 12 hours before are turned when schema.sql runs', after);

  await db.query(`delete from public.listings where listing_id = '13900000777'`);
  await db.query(`delete from public.catalog where site = 'ebileta' and site_id = 'clock'`);
  await db.query(`delete from public.events where key = 'posttick:clock'`);
}

console.log('\n== Wembley Stadium filled from StubHub (2026-12-11)');
{
  /* the team's venue, made by hand with two sections of its own; a PC already
   * added two StubHub names: one unmapped, one the team marked Not a section */
  await as(A, `insert into public.venues (id, name, sections) values ('vwem', 'Wembley Stadium', '[{"code":"Block 101"},{"code":"VIP"}]')`);
  await as(A, `insert into public.section_names (venue_id, market, label, codes, how) values
    ('vwem', 'stubhub', 'Club Level 201', '{}', 'auto'), ('vwem', 'stubhub', 'Club Level 202', '{}', 'off')`);
  await db.exec(SCHEMA);
  const wv = await one1(`select map_id, city, country, kind, tz, sections from public.venues where id = 'vwem'`);
  ok(wv.map_id === 'wembley' && wv.city === 'London' && wv.country === 'GB' && wv.kind === 'stadium' && wv.tz === 'Europe/London',
    'the venue gets its drawing, London, GB, stadium and London time (it had the default zone)', wv);
  const byCode = Object.fromEntries(wv.sections.map(s => [s.code, s.stand || '']));
  ok(wv.sections.length === 149 && wv.sections[0].code === 'Block 101' && wv.sections[1].code === 'VIP' && wv.sections[2].code === '102'
    && wv.sections[148].code === '552' && !('101' in byCode), 'its 148 blocks: the codes it had keep their place ("Block 101" is 101), the rest follow in order', wv.sections.slice(0, 4));
  ok(byCode['Block 101'] === 'Longside Lower' && byCode['106'] === 'Shortside Lower' && byCode['140'] === 'Longside Lower'
    && byCode['201'] === 'Club Level' && byCode['501'] === 'Longside Upper' && byCode['506'] === 'Shortside Upper' && byCode.VIP === '',
    'each block\'s stand is StubHub\'s zone; a section that is no block has none', byCode);
  const nm = Object.fromEntries((await db.query(`select label, codes, how, platform_id from public.section_names
    where venue_id = 'vwem' and market = 'stubhub'`)).rows.map(r => [r.label, r]));
  ok(Object.keys(nm).length === 153 && !nm['Away Fan Section'], 'StubHub\'s 148 block names and 5 zone names are listed; the away fans\' section is left to the team', Object.keys(nm).length);
  ok(JSON.stringify(nm['Longside Lower 101'].codes) === '["Block 101"]' && nm['Longside Lower 101'].platform_id === '3338279'
    && JSON.stringify(nm['Shortside Upper 544'].codes) === '["544"]' && nm['Shortside Upper 544'].how === 'auto',
    'a block\'s name is that block, by the venue\'s own code, with StubHub\'s section ID', nm['Longside Lower 101']);
  ok(nm['Club Level'].codes.length === 52 && nm['Club Level'].codes[0] === '201' && nm['Longside Lower'].codes.length === 20
    && nm['Longside Lower'].codes[0] === 'Block 101', 'a zone\'s own name is its stand\'s blocks', nm['Longside Lower'].codes);
  ok(JSON.stringify(nm['Club Level 201'].codes) === '["201"]' && nm['Club Level 202'].how === 'off' && nm['Club Level 202'].codes.length === 0,
    'a name a PC added unmapped is filled; one the team marked stays as it is', [nm['Club Level 201'], nm['Club Level 202']]);
  const wl = await one1(`select venue_id, label, sections, sig from public.platform_layouts where market = 'stubhub' and layout_id = '1815837'`);
  ok(wl.venue_id === 'vwem' && wl.sections.length === 154 && wl.sections.some(s => s[0] === '3338279' && s[1] === 'Longside Lower 101' && s[2] === 'Longside Lower')
    && (await one1(`select layout_id from public.platform_event_layouts where market = 'stubhub' and event_id = '107683069'`)).layout_id === '1815837',
    'StubHub\'s layout is stored with all 154 IDs and the venue, and the event drawn with it', wl.sections.length);
  const raw = JSON.parse(SCHEMA.match(/v_raw constant jsonb := '(\[[\s\S]*?\])'::jsonb/)[1]);
  const same = (await as(B, 'select public.put_layout($1, $2, $3::jsonb, $4) r', ['stubhub', '107683069',
    JSON.stringify({ id: '1815837', label: wl.label, sections: raw }), 'vwem'])).rows[0].r;
  ok(same.layout === 'same' && same.event === 'same' && same.sig === wl.sig, 'a PC on the page writes nothing new: the stored layout is the one put_layout makes', same);
  /* run again, after the team changed a stand and the time zone */
  await db.query(`update public.venues set tz = 'Europe/Dublin', sections = (select jsonb_agg(case when s ->> 'code' = '102' then s || '{"stand": "North"}' else s end)
    from jsonb_array_elements(sections) s) where id = 'vwem'`);
  await db.query(`update public.section_names set codes = '{102}', how = 'picked' where venue_id = 'vwem' and label = 'Longside Lower 103'`);
  const snap = async () => JSON.stringify([await one1(`select map_id, city, tz, sections from public.venues where id = 'vwem'`),
    (await db.query(`select label, codes, how from public.section_names where venue_id = 'vwem' order by label`)).rows,
    await one1(`select sig, venue_id from public.platform_layouts where market = 'stubhub' and layout_id = '1815837'`)]);
  const before = await snap();
  await db.exec(SCHEMA);
  ok(await snap() === before && before.includes('"North"') && before.includes('Europe/Dublin'),
    'running schema.sql again changes nothing, and keeps what the team set (a stand, the time zone, a name)');
  await db.query(`delete from public.platform_layouts where market = 'stubhub' and layout_id = '1815837'`);
  await db.query(`delete from public.venues where id = 'vwem'`);
}

console.log('\n== the changelog (docs/plans/whats-new-and-notes.md §4)');
{
  const entry = v => JSON.stringify([{ version: v, date: '2026-12-15', items: [{ type: 'feature', where: 'extension', by: 'Ergi', text: 'x' }] }]);
  ok((await as(A, `select public.changelog_add('extension', $1::jsonb) n`, [entry('7.18.0')])).rows[0].n === 1, 'a member adds a version');
  ok((await as(A, `select public.changelog_add('extension', $1::jsonb) n`, [entry('7.18.0')])).rows[0].n === 0, 'the same version again adds nothing');
  ok((await as(B, `select public.changelog_add('extension', $1::jsonb) n`, [JSON.stringify(JSON.parse(entry('7.18.0')).concat(JSON.parse(entry('7.17.0'))))])).rows[0].n === 1,
    'another PC sends the whole list: only the missing version is added');
  ok((await as(B, `select * from public.changelog where product = 'extension'`)).rows.length === 2, 'every member reads it');
  ok(/not_member/.test(await fails(X, `select public.changelog_add('extension', $1::jsonb)`, [entry('7.19.0')])), 'a stranger adds nothing');
  ok((await as(X, `select * from public.changelog`)).rows.length === 0, 'and reads nothing');
  ok(/product/.test(await fails(A, `select public.changelog_add('web', $1::jsonb)`, [entry('1.0.0')])), 'only extension or app');
  ok(/version/.test(await fails(A, `select public.changelog_add('app', $1::jsonb)`, [entry('7.x')])), 'a version like 7.18.0 only');
  ok(/date/.test(await fails(A, `select public.changelog_add('app', $1::jsonb)`, [entry('1.0.0').replace('2026-12-15', '15 Dec')])), 'a real date only');
  ok(/items/.test(await fails(A, `select public.changelog_add('app', '[{"version":"1.0.0","date":"2026-12-15","items":[]}]'::jsonb)`)), 'a version with no items is refused');
  ok((await fails(A, `insert into public.changelog (product, version, released, items) values ('app', '9.9.9', '2026-12-15', '[]')`)) !== '', 'nobody writes the table straight');
  ok((await fails(A, `update public.changelog set items = '[]'`)) !== '' && (await fails(A, `delete from public.changelog`)) !== ''
    && (await db.query(`select count(*)::int n from public.changelog`)).rows[0].n === 2, 'a released entry never changes or goes');
}

console.log('\n== notes (docs/plans/whats-new-and-notes.md §6)');
{
  const fp = async uid => (await as(uid, `select public.sync_status() ->> 'notes' n`)).rows[0].n;
  const bug = (await as(A, `insert into public.notes (kind, body, assignee, page, app_version) values ('bug', 'Labels overlap', $1, '#/vg', '1.0.0') returning id, user_id`, [B])).rows[0];
  ok(bug.user_id === A, 'a note is its writer\'s');
  ok((await as(B, `select * from public.notes where id = $1`, [bug.id])).rows.length === 1, 'a shared note: every member reads it');
  ok((await as(X, `select * from public.notes`)).rows.length === 0, 'a stranger reads none');
  await as(B, `update public.notes set status = 'done', fixed_in = 'extension 7.18.0' where id = $1`, [bug.id]);
  const done = (await db.query(`select status, fixed_in, done_by, done_at from public.notes where id = $1`, [bug.id])).rows[0];
  ok(done.status === 'done' && done.fixed_in === 'extension 7.18.0' && done.done_by === B && done.done_at, 'another member marks it done, fixed in a version; who and when kept', done);
  await as(B, `update public.notes set status = 'open', fixed_in = null where id = $1`, [bug.id]);
  const reopened = (await db.query(`select done_by, done_at from public.notes where id = $1`, [bug.id])).rows[0];
  ok(reopened.done_by === null && reopened.done_at === null, 'reopened: who and when cleared', reopened);
  await as(B, `update public.notes set assignee = $2 where id = $1`, [bug.id, A]);
  ok((await one1(`select assignee from public.notes where id = '${bug.id}'`)).assignee === A, 'another member reassigns it');
  ok(/only the writer/.test(await fails(B, `update public.notes set body = 'x' where id = $1`, [bug.id])), 'only the writer changes its text');
  ok(/only the writer/.test(await fails(B, `update public.notes set kind = 'idea' where id = $1`, [bug.id])), 'or its kind');
  ok((await as(B, `delete from public.notes where id = $1 returning 1`, [bug.id])).rows.length === 0, 'only the writer deletes it');
  ok(/member/.test(await fails(A, `update public.notes set assignee = $2 where id = $1`, [bug.id, X])), 'assigned to members only');
  ok((await fails(A, `insert into public.notes (kind, body) values ('bug', '   ')`)) !== '', 'an empty note is refused');
  ok((await fails(A, `insert into public.notes (kind, body) values ('todo', 'x')`)) !== '', 'an unknown kind is refused');
  ok((await fails(A, `insert into public.notes (user_id, kind, body) values ($1, 'idea', 'x')`, [B])) !== '', 'nobody writes a note as someone else');

  const bBefore = await fp(B), aBefore = await fp(A);
  const mine = (await as(A, `insert into public.notes (kind, body) values ('personal', 'Call the bank') returning id`)).rows[0];
  ok((await as(B, `select * from public.notes where id = $1`, [mine.id])).rows.length === 0, 'a personal note: nobody else reads it');
  ok(await fp(B) === bBefore && await fp(A) !== aBefore, 'not even its count in sync_status', { bBefore, b: await fp(B) });
  ok((await as(B, `update public.notes set status = 'done' where id = $1 returning 1`, [mine.id])).rows.length === 0, 'nor marks it done');
  ok((await as(B, `delete from public.notes where id = $1 returning 1`, [mine.id])).rows.length === 0, 'nor deletes it');
  ok(/personal/.test(await fails(A, `update public.notes set assignee = $2 where id = $1`, [mine.id, B])), 'a personal note is never assigned');
  ok(/personal/.test(await fails(A, `insert into public.notes (kind, body, assignee) values ('personal', 'x', $1)`, [B])), 'not even when written');
  await as(A, `update public.notes set kind = 'personal' where id = $1`, [bug.id]);
  ok((await one1(`select assignee from public.notes where id = '${bug.id}'`)).assignee === null, 'a shared note made personal loses its assignee');
  ok((await as(B, `select * from public.notes where id = $1`, [bug.id])).rows.length === 0, 'and the others no longer see it');
  ok((await as(A, `delete from public.notes where id = $1 returning 1`, [bug.id])).rows.length === 1, 'its writer deletes it');
  const before = JSON.stringify((await db.query(`select id, kind, body from public.notes order by id`)).rows);
  await db.exec(SCHEMA);
  ok(JSON.stringify((await db.query(`select id, kind, body from public.notes order by id`)).rows) === before
    && (await db.query(`select count(*)::int n from public.changelog`)).rows[0].n === 2, 'running schema.sql again keeps the notes and the changelog');
}

console.log('\n== cascades');
await as(A, `insert into public.scans (event_key, sector_id, scan) values ('ebileta:2153', '1637', '{}')`);
await as(A, `insert into public.event_health (event_key, data) values ('ebileta:2153', '{}')`);
const busy = (await as(A, `select public.delete_event('ebileta:2153') d`)).rows[0].d;
ok(busy.deleted === false && busy.counts.requests > 0 && busy.counts.listings > 0 && busy.by.includes('Aldo') && busy.by.includes('Ergi'),
  'an event with the team\'s open requests and listings is not deleted, naming whose', busy);
/* the cascades themselves, once the lots are gone (as the database owner) */
await db.query(`delete from public.purchases where event_key = 'ebileta:2153'`);
await db.query(`delete from public.events where key = 'ebileta:2153'`);
const left = (await db.query(`select (select count(*)::int from public.requests) r, (select count(*)::int from public.request_state) s,
  (select count(*)::int from public.scans) sc, (select count(*)::int from public.event_health) h,
  (select event_key from public.listings where listing_id = '13988951528') l`)).rows[0];
ok(left.r === 0 && left.s === 0 && left.sc === 0 && left.h === 0, 'deleting an event removes its requests, states, scans and health', left);
ok(left.l === null, 'a listing survives its event being deleted, unlinked from it', left);

console.log(failures ? `\n✗ ${failures} failed` : '\n✓ database checks passed');
process.exit(failures ? 1 : 0);
