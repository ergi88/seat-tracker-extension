/* Database test: runs supabase/schema.sql on a real Postgres (PGlite, in Node)
 * with a stand-in for Supabase's auth schema, then checks who can see and
 * change what — membership, numbering, leases, "alert once", commands handled
 * once, listings kept private, the team's viagogo scans and their daily
 * records, and that the file is safe to run again.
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
await as(A, `delete from public.events where key = 'efinity:32286'`);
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
await db.exec('alter table public.purchases drop column frozen');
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
ok(tpIds.includes('14000000001') && !tpIds.includes('sh:5001'), 'the team\'s prices are viagogo\'s: a StubHub listing is not one of them', tpIds);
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
await db.query('select public.cleanup_old()');
ok((await db.query(`select count(*)::int n from public.fx_rates where day = '2020-01-02'`)).rows[0].n === 1, 'cleanup keeps old exchange rates: any day may need its rate');
const leftL = (await db.query(`select listing_id from public.listings where listing_id in ('14900000001', 'sh:7701', 'sh:7702')`)).rows.map(r => r.listing_id);
ok(leftL.join() === 'sh:7701', 'cleanup drops a viagogo listing not seen for 120 days and an ended StubHub one, never an active StubHub one (it is never read again)', leftL);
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

console.log('\n== viagogo scans: the team\'s, stored through save_vg_scan, rolled up into daily records');
/* a database from before 2026-12-01: scans one person's each (own_rows, one
 * per person and time), the newest-two trigger, and the market tables */
await db.exec(`
  drop index if exists public.vg_scans_at;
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

const delV = (who, id) => as(who, 'select public.delete_vg_scan($1::bigint) r', [id]).then(x => x.rows[0].r);
const notNewest = await delV(B, s1.id);
ok(notNewest.deleted === false && notNewest.reason === 'not_newest' && (await idsOf('161613600')).includes(Number(s1.id)), 'an older scan cannot be deleted: not_newest', notNewest);
const delNewest = await delV(B, s3.id);
ok(delNewest.deleted === true && (await idsOf('161613600')).join() === String(s1.id), 'the newest scan is deleted, by anyone on the team', delNewest);
ok((await delV(A, 987654321)).reason === 'gone', 'a scan that is not there: gone');
ok(/not_member/.test(await as(X, 'select public.delete_vg_scan($1::bigint)', [s1.id]).then(() => '', e => e.message)), 'a stranger cannot delete one');

for (const [what, sql] of [
  ['insert a scan', `insert into public.vg_scans (vg_event_id, scanned_at) values ('161600002', now())`],
  ['change a scan', `update public.vg_scans set listings = 0`],
  ['delete a scan', `delete from public.vg_scans`],
  ['insert a day', `insert into public.vg_scan_days (vg_event_id, day, summary) values ('161600002', '2026-11-01', '{}')`],
  ['change a day', `update public.vg_scan_days set scans = 0`],
  ['delete a day', `delete from public.vg_scan_days`]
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

console.log('\n== cascades');
await as(A, `insert into public.scans (event_key, sector_id, scan) values ('ebileta:2153', '1637', '{}')`);
await as(A, `insert into public.event_health (event_key, data) values ('ebileta:2153', '{}')`);
await as(A, `delete from public.events where key = 'ebileta:2153'`);
const left = (await db.query(`select (select count(*)::int from public.requests) r, (select count(*)::int from public.request_state) s,
  (select count(*)::int from public.scans) sc, (select count(*)::int from public.event_health) h,
  (select event_key from public.listings where listing_id = '13988951528') l`)).rows[0];
ok(left.r === 0 && left.s === 0 && left.sc === 0 && left.h === 0, 'deleting an event removes its requests, states, scans and health', left);
ok(left.l === null, 'a listing survives its event being deleted, unlinked from it', left);

console.log(failures ? `\n✗ ${failures} failed` : '\n✓ database checks passed');
process.exit(failures ? 1 : 0);
