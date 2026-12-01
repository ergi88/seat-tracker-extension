-- ====================================================================
-- Seat Tracker · Supabase schema
--
-- Supabase dashboard → SQL Editor → New query → paste this whole file → Run.
-- Safe to run again after an update: it only adds what is missing.
--
-- Who can do what
--   * Only accounts listed in public.members can read or write anything.
--     Anyone else — including someone who signs up with the public key — sees
--     nothing. The members list is filled at the bottom of this file.
--   * Members trust each other: a PC signed in as one member can scan, alert
--     and run phone commands for every member.
--   * What is yours (lots, tickets, listings, sales...) stays yours, except
--     tickets you share with teammates who bought them with you (shares): they
--     see those, and what holds or sold them, through the shared_* views.
-- ====================================================================

-- ---------------------------------------------------------------- members
create table if not exists public.members (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  email    text,
  added_at timestamptz not null default now()
);

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.members where user_id = auth.uid()) $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------- team settings
create table if not exists public.team_settings (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb,       -- autoMin, eventCheckMin
  updated_at timestamptz not null default now()
);
insert into public.team_settings (id) values (1) on conflict (id) do nothing;

-- --------------------------------------------------------------- profiles
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  settings     jsonb not null default '{}'::jsonb,     -- notifications, topics, defaults
  snooze_until timestamptz,
  updated_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------- events
-- numbers are kept per event key forever, so tracking an event again brings back its [n]
create table if not exists public.event_numbers (
  key text primary key,
  num int not null unique
);

create table if not exists public.events (
  key        text primary key,                          -- "ebileta:2153"
  num        int,
  site       text not null,
  site_id    text not null,
  title      text not null default '',
  date       text not null default '',
  sectors    jsonb not null default '[]'::jsonb,
  extra      jsonb not null default '{}'::jsonb,
  cats       jsonb not null default '{}'::jsonb,
  auto_min   int,                                       -- null = team default, 0 = off
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.assign_event_num() returns trigger
language plpgsql as $$
begin
  -- one number per key, no gaps: a lock instead of a sequence
  perform pg_advisory_xact_lock(hashtext('seat-tracker:event_numbers'));
  select num into new.num from public.event_numbers where key = new.key;
  if new.num is null then
    select coalesce(max(num), 0) + 1 into new.num from public.event_numbers;
    insert into public.event_numbers (key, num) values (new.key, new.num);
  end if;
  return new;
end $$;

-- --------------------------------------------------------------- requests
create table if not exists public.user_counters (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  next_req int not null default 1
);

create table if not exists public.requests (
  id         text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  event_key  text not null references public.events (key) on delete cascade,
  num        int,                                       -- per user, never reused
  sec        text not null,
  qty        int not null default 1 check (qty >= 1),
  cats       jsonb not null default '[]'::jsonb,
  client     text not null default '',
  listing    text not null default '',
  warn       int not null default 2,
  opts       int not null default 3,
  together   boolean not null default true,
  done       boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists requests_event_key on public.requests (event_key);
create unique index if not exists requests_user_num on public.requests (user_id, num);

create or replace function public.assign_request_num() returns trigger
language plpgsql as $$
begin
  if new.num is null then
    insert into public.user_counters as c (user_id, next_req) values (new.user_id, 2)
    on conflict (user_id) do update set next_req = c.next_req + 1
    returning next_req - 1 into new.num;
  end if;
  return new;
end $$;

-- the last evaluation of a request; `version` makes "alert once" safe across PCs
create table if not exists public.request_state (
  request_id   text primary key references public.requests (id) on delete cascade,
  status       text not null,
  options      int not null default 0,
  free         int,
  pending_gone boolean not null default false,
  alert_log    jsonb not null default '{}'::jsonb,
  scan_at      timestamptz,
  version      int not null default 0,
  updated_at   timestamptz not null default now()
);

-- ------------------------------------------------------------------ scans
-- only the latest scan of each sector, shared by every PC
create table if not exists public.scans (
  event_key  text not null references public.events (key) on delete cascade,
  sector_id  text not null,
  scan       jsonb not null,
  summary    jsonb not null default '{}'::jsonb,
  scanned_at timestamptz not null default now(),
  scanned_by text,
  primary key (event_key, sector_id)
);

create table if not exists public.event_health (
  event_key  text primary key references public.events (key) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------ site event lists (eBileta)
create table if not exists public.catalog (
  site       text not null,
  site_id    text not null,
  data       jsonb not null default '{}'::jsonb,
  first_seen timestamptz not null default now(),
  gone       boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (site, site_id)
);

create table if not exists public.catalog_sites (
  site       text primary key,
  checked_at timestamptz not null default now()
);

-- ------------------------------------------------ devices, leases, alerts
create table if not exists public.devices (
  id        text primary key,
  user_id   uuid not null references auth.users (id) on delete cascade,
  name      text not null default '',
  last_seen timestamptz not null default now(),
  version   text
);

-- "this PC scans event X until …": only one PC does a job at a time
create table if not exists public.leases (
  name       text primary key,
  device_id  text not null,
  user_id    uuid,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- desktop notifications fan out to every PC of the user they are for
create table if not exists public.alerts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  event_key  text,
  request_id text,
  type       text not null,
  title      text not null,
  message    text not null,
  click      text,
  data       jsonb not null default '{}'::jsonb,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists alerts_user_id on public.alerts (user_id, id);

-- phone commands run exactly once, whichever PC reads them
create table if not exists public.handled_commands (
  id         text primary key,
  user_id    uuid,
  handled_at timestamptz not null default now()
);

-- a price typed on a request, when the site shows none (per ticket)
alter table public.requests add column if not exists buy_price numeric;
alter table public.requests add column if not exists buy_currency text not null default 'ALL';

-- viagogo listings as last read on my.viagogo.com/listings: private to their owner
create table if not exists public.listings (
  listing_id  text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_key   text references public.events (key) on delete set null,
  sector_id   text,
  vg_event_id text not null default '',
  title       text not null default '',
  event_when  text not null default '',
  section     text not null default '',
  row_label   text not null default '',
  status      text not null default '',
  currency    text not null default 'USD',
  price       numeric,                                  -- per ticket
  payout      numeric,                                  -- "You'll get", for every ticket still listed
  tickets     int,
  recommended numeric,
  performance text not null default '',
  history     jsonb not null default '[]'::jsonb,       -- [{ at, price, tickets, status }], last 30 changes
  seen_at     timestamptz not null default now(),
  seen_by     text,
  updated_at  timestamptz not null default now()
);
create index if not exists listings_event on public.listings (event_key, sector_id);

-- v4: a listing is its own record, not half of a request.
--   track = 'auto'  scanned and alerted like any request  (the default)
--   track = 'off'   "I already have these tickets": no scans, no alerts, no badge
-- buy_price is what these tickets cost you, typed on the listing. It beats the
-- price scraped from the ticket site, and it is the only way a listing on an
-- event nobody tracks can show a profit at all.
-- Added separately so an older build, which never writes these columns, keeps
-- working against the same database.
alter table public.listings add column if not exists track         text not null default 'auto';
alter table public.listings add column if not exists last_sweep_at timestamptz;
alter table public.listings add column if not exists gone_at       timestamptz;
alter table public.listings add column if not exists buy_price     numeric;
alter table public.listings add column if not exists buy_currency  text not null default 'ALL';
alter table public.listings add column if not exists venue         text not null default '';
do $$ begin
  alter table public.listings add constraint listings_track_check check (track in ('auto', 'off'));
exception when duplicate_object then null; end $$;

-- v5: "Bought" lives on the request, so it works before anything is listed.
--   bought = true  you have these tickets: no scans, no alerts, no badge, and
--                  BOUGHT is shown in place of the scan's status
-- listings.track = 'off' is kept only for a listing with no request. A switch
-- thrown on a listing that has its owner's request moves onto the request and
-- the listing goes back to 'auto', so running this again changes nothing.
alter table public.requests add column if not exists bought boolean not null default false;
with moved as (
  update public.requests r set bought = true, updated_at = now()
  from public.listings l
  where l.listing_id = r.listing and l.user_id = r.user_id and l.track = 'off' and r.listing <> ''
  returning l.listing_id, l.user_id
)
update public.listings l set track = 'auto'
from moved where l.listing_id = moved.listing_id and l.user_id = moved.user_id;

-- gone_at is retired: nothing writes it any more. A scan session reports what
-- it did not see and leaves every record alone, because "I did not see it" and
-- "it is not there" are not the same thing, and guessing cost a whole set of
-- requests once already. The column stays so an older build still loads.
update public.listings set gone_at = null where gone_at is not null;

-- the team sees everyone's sell price per section, never the payout.
-- vg_event_id, title and event_when came later (the last-sales scan visits
-- every event the team lists on): new columns only ever go at the end.
create or replace view public.team_prices as
  select l.listing_id, l.user_id, l.event_key, l.sector_id, l.section, l.row_label, l.status,
         l.currency, l.price, l.tickets, l.seen_at,
         l.vg_event_id, l.title, l.event_when
  from public.listings l
  where public.is_member();

-- viagogo sales as read on my.viagogo.com → My Sales: private to their owner,
-- like listings. A sale is history, so nothing ever deletes it on its own.
--   amount     the money shown on the sale card, for all its tickets, in currency
--   sold_on    the "Sale date" from the card's details; newest-first is how a
--              scan knows it has reached the sales it already has
--   listing_id the listing it was sold from, when the page shows it
--   buy_price  what one ticket cost you, when no listing or request says so:
--              typed once on the section in the sidebar
create table if not exists public.sales (
  sale_id      text primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_key    text references public.events (key) on delete set null,
  sector_id    text,
  vg_event_id  text not null default '',
  listing_id   text,
  title        text not null default '',
  event_when   text not null default '',
  venue        text not null default '',
  section      text not null default '',
  row_label    text not null default '',
  tickets      int,
  currency     text not null default 'USD',
  amount       numeric,
  status       text not null default '',              -- 'Complete' = paid, 'Get Paid' = not paid yet (viagogo's own)
  sold_on      date,
  buy_price    numeric,
  buy_currency text not null default 'ALL',
  seen_at      timestamptz not null default now(),
  seen_by      text,
  updated_at   timestamptz not null default now()
);
create index if not exists sales_by_date  on public.sales (user_id, sold_on desc);
create index if not exists sales_by_event on public.sales (event_key, sector_id);
-- seats: viagogo's Seats on the sale ("1-4"), so the app can tell which of
-- the listing's tickets it took
alter table public.sales add column if not exists seats text not null default '';
-- sold_at: viagogo's own SaleDate with its time ("2026-10-04T08:17:16"),
-- as viagogo wrote it (it gives no time zone), so a sale shows when in the
-- day it sold; '' for StubHub orders typed by hand, and for sales read
-- before it was kept until My Sales is read again (Rescan all)
alter table public.sales add column if not exists sold_at text not null default '';

-- exchange rates: lek per unit of each currency, one row per day
create table if not exists public.fx_rates (
  day        date primary key,
  lek_per    jsonb not null,
  source     text not null default '',
  fetched_by text,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------ buy tracker
-- The ticket-site logins each person buys with, and what each bought. Both
-- private to their owner, like listings. An account is an email, the same
-- one on every site, so its tickets count per event whatever the site.
create table if not exists public.buy_accounts (
  id         text primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email      text not null,
  first_name text not null default '',
  last_name  text not null default '',
  birthday   date,
  notes      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists buy_accounts_email on public.buy_accounts (user_id, lower(email));

--   qty        tickets bought in this purchase
--   request_id the request it fills, when there is one: enough tickets make it Bought
--   price      per ticket, in currency
create table if not exists public.purchases (
  id         text primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id text not null references public.buy_accounts (id) on delete cascade,
  event_key  text not null references public.events (key) on delete cascade,
  request_id text references public.requests (id) on delete set null,
  sector_id  text,
  qty        int not null default 1 check (qty >= 1),
  price      numeric,
  currency   text not null default 'ALL',
  bought_on  date not null default current_date,
  order_ref  text not null default '',
  notes      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists purchases_event on public.purchases (user_id, event_key);

-- Inventory: a purchase is a lot. Only lots are stock; a listing or sale with
-- no lot behind it is a ticket still to buy.
--   assigned    where its tickets went, typed in the app:
--               { "listings": { "<listing id>": qty }, "sales": { "<sale id>": qty } }
--               a listing's sales come off its lots oldest first
--   vg_event_id a lot for a viagogo event nobody tracks (event_key empty),
--   event_title with its name and a typed section
alter table public.purchases add column if not exists assigned    jsonb not null default '{}'::jsonb;
alter table public.purchases add column if not exists vg_event_id text not null default '';
alter table public.purchases add column if not exists event_title text not null default '';
alter table public.purchases add column if not exists section     text not null default '';
alter table public.purchases alter column event_key drop not null;
do $$ begin
  alter table public.purchases add constraint purchases_event_check check (event_key is not null or vg_event_id <> '');
exception when duplicate_object then null; end $$;

-- viagogo's PreDelivered on a listing: true once the tickets are uploaded
-- (null until the extension reads it from the listings JSON)
alter table public.listings add column if not exists uploaded boolean;

-- The limits themselves (tickets one account may buy per event) are team
-- settings: buyLimits per site, eventBuyLimits for an event that differs.

-- What a ticket in each sector costs, typed by the team (or learnt from a
-- purchase) where the site's own price is missing or wrong. Shared: a price
-- is the site's, not anyone's. One per sector; it goes with its event.
create table if not exists public.sector_prices (
  event_key  text not null references public.events (key) on delete cascade,
  sector_id  text not null,
  amount     numeric not null check (amount > 0),
  currency   text not null default 'ALL',
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (event_key, sector_id)
);

-- ------------------------------------------------------- viagogo last sales

-- The "just sold" toast viagogo shows on its sell pages: an event's latest
-- sale, read off an open sell page or asked of viagogo by the last-sales scan.
-- Shared with the team: it is the market's, not anyone's.
-- The toast has no time and no ID, so the same section, tickets and price as
-- the newest row for that event is the same sale again: it is skipped and
-- nothing is written (the price may move a little: SK.lastSales.compare).
-- (last_seen and seen_count are no longer moved: they stay as first saved.)
--   vg_key      the viagogo event by its name, folded ("albaniavsfinlandnationsleague")
--   first_seen  when it was saved: the closest there is to when it sold
--   price       as the toast shows it, taken to be for all its tickets, in currency
create table if not exists public.vg_last_sales (
  id          bigint generated always as identity primary key,
  vg_key      text not null,
  vg_event_id text not null default '',
  event_key   text references public.events (key) on delete set null,
  sector_id   text,
  title       text not null default '',
  event_when  text not null default '',
  section     text not null default '',
  row_label   text not null default '',
  tickets     int,
  price       numeric,
  currency    text not null default '',
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  seen_count  int not null default 1,
  seen_by     text,
  user_id     uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);
-- listing_id: the listing it sold from, when viagogo's own answer says so
-- (the toast on the page does not). Two listings are never the same sale.
alter table public.vg_last_sales add column if not exists listing_id text not null default '';
create index if not exists vg_last_sales_event on public.vg_last_sales (vg_key, first_seen desc);
create index if not exists vg_last_sales_tracked on public.vg_last_sales (event_key, sector_id);
-- Clean-up (2026-11-29). Before core 3.4.1 the scan saved one sale again and
-- again, two ways: it told events apart by name alone (two nights of one
-- show each saved the other's latest sale on every round), and it compared
-- prices to the cent while viagogo's display price moves by a few cents with
-- the rate ($185.26, $185.28, $185.26 …). A row that repeats the row before
-- it for the same viagogo event is that sale again and goes; the first one
-- stays. A repeat has the same section, row, tickets and currency, and the
-- same listing (whatever the price) or, when either has no listing, a price
-- within 2% (SK.lastSales.PRICE_DRIFT). Rows with no viagogo event ID are
-- left as they are. Safe to run again.
with seq as (
  select id, section, row_label, tickets, currency, listing_id, price,
         lag(id) over w as p_id, lag(section) over w as p_section, lag(row_label) over w as p_row,
         lag(tickets) over w as p_tickets, lag(currency) over w as p_currency,
         lag(listing_id) over w as p_listing, lag(price) over w as p_price
  from public.vg_last_sales
  where vg_event_id <> ''
  window w as (partition by vg_event_id order by first_seen, id)
)
delete from public.vg_last_sales v using seq s
where v.id = s.id and s.p_id is not null
  and (s.section, s.row_label, s.tickets, s.currency) is not distinct from (s.p_section, s.p_row, s.p_tickets, s.p_currency)
  and case when s.listing_id <> '' and s.p_listing <> '' then s.listing_id = s.p_listing
           else abs(coalesce(s.price, 0) - coalesce(s.p_price, 0)) <= 0.02 * greatest(coalesce(s.price, 0), coalesce(s.p_price, 0)) end;

-- ------------------------------------------------ viagogo saved scans

-- A viagogo event page as read by the drawer's Scan, kept when Save is
-- pressed (or by itself, after every complete scan, on a PC with that
-- switched on): every listing of every section (rows: the drawer's
-- saved-scan rows). Every save is kept, until further notice (2026-12-01):
-- no newest-two rule and no clean-up; only Delete and Reset remove one. The
-- app and the drawer list them without their rows and fetch the rows of
-- the scans picked to compare. Their owner's alone: a signed-in scan knows
-- which listings are yours, and its prices are the ones viagogo shows you.
--   scanned_at  when the scan was read (two saves of one scan are one row)
--   listings    listings for sale in it, for the list without the rows
create table if not exists public.vg_scans (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  vg_event_id text not null,
  event_key   text references public.events (key) on delete set null,
  name        text not null default '',
  start_text  text not null default '',
  scanned_at  timestamptz not null,
  signed_in   boolean not null default false,
  complete    boolean not null default false,
  shown       int,
  total       int,
  listings    int not null default 0,
  rows        jsonb not null default '[]'::jsonb,
  saved_by    text not null default '',
  created_at  timestamptz not null default now()
);
create unique index if not exists vg_scans_one on public.vg_scans (user_id, vg_event_id, scanned_at);

-- Before 2026-12-01 a trigger kept only the newest two per person and event.
-- Gone: every saved scan stays.
drop trigger if exists vg_scans_keep_two on public.vg_scans;
drop function if exists public.keep_two_vg_scans();

-- ------------------------------------------------ viagogo market scans
-- Every complete Scan of a viagogo event page in the drawer, stored on its
-- own for the team's later analysis (charts). Separate from the saved scans
-- above: nobody presses anything, and nothing here is shown yet.
-- Shared with the team: it is the market's. Prices are viagogo's DISPLAY
-- prices, as the scanning viewer saw them, in their currency: two viewers (or
-- one signed in and out) see different numbers, so a chart groups by user_id
-- and signed_in. A scan made with viagogo's filters on is never sent.
-- At most one per event per 15 minutes per kind (signed in / out), team-wide,
-- judged on the scans' own times. Written only by save_market_scan; never
-- edited. Kept until 90 days after the event (365 days after the scan when
-- the page gave no date): cleanup_market_scans.
--   start_text      the event's start as the page's ld+json gives it
--   event_at_local  the same cut to minutes, venue-local time (no zone)
--   started_at      when Scan was pressed; scanned_at when the list was read
--   pages           how many times "Show more" was pressed
--   shown / total   viagogo's own "Showing X of Y" at the end
--   page_query      the page's query string, without lt/lg (the viewer's location)
--   device_name     the PC; ext_version / core_version what it ran
create table if not exists public.vg_market_scans (
  id             bigint generated always as identity primary key,
  user_id        uuid references auth.users (id) on delete set null,
  vg_event_id    text not null,
  event_key      text references public.events (key) on delete set null,
  name           text not null default '',
  venue          text not null default '',
  start_text     text not null default '',
  event_at_local timestamp,
  scanned_at     timestamptz not null,
  started_at     timestamptz,
  duration_ms    int,
  pages          int,
  signed_in      boolean not null,
  shown          int,
  total          int,
  listings       int not null default 0,   -- for sale (not sold, with a price)
  rows_read      int not null default 0,   -- every row stored, sold ones too
  page_query     text not null default '',
  device_name    text not null default '',
  ext_version    text not null default '',
  core_version   text not null default '',
  created_at     timestamptz not null default now()
);
create index if not exists vg_market_scans_event on public.vg_market_scans (vg_event_id, signed_in, scanned_at desc);

-- One row per listing per stored scan, in viagogo's list order (n).
--   listing_id     viagogo's, signed in only (signed out a row has none)
--   position       its place in the list as read, 1 = first
--   sector_id/code the tracked event's sector its section matched, if any
--   price          the price shown; was_price the struck-through one (null when none)
--   discount_text  the "-41%" badge as shown; discount_pct its number (41)
--   qty_text       the card's raw "1 - 6 tickets together"
--   left_count     "Only N left", when shown
--   tickets        left_count when shown, else the top of the range
--   split          DERIVED from what the card shows, never viagogo's own split
--                  setting (the buyer's card does not show it):
--                    single        one ticket
--                    all_together  "N tickets", nothing more left than N
--                    fixed         "N tickets" with more left: a buyer takes exactly N
--                    range         "1 - 6 tickets together"
--                    unknown       no quantity read
--   owner_id       whose listing it was at scan time: the scanner's or a
--                  teammate's (by listing ID), else null (always null signed out)
-- Seats are not stored: for the team's own listings a chart joins
-- listing_tickets -> tickets by listing_id.
create table if not exists public.vg_market_listings (
  scan_id       bigint not null references public.vg_market_scans (id) on delete cascade,
  n             int not null,
  listing_id    text,
  position      int,
  sprite        text not null default '',
  zone          text not null default '',
  section       text not null default '',
  row_label     text not null default '',
  sector_id     text,
  sector_code   text,
  price         numeric,
  was_price     numeric,
  currency      text not null default '',
  discount_text text not null default '',
  discount_pct  numeric,
  qty_min       int,
  qty_max       int,
  left_count    int,
  qty_text      text not null default '',
  tickets       int,
  split         text not null default 'unknown'
                check (split in ('single', 'all_together', 'fixed', 'range', 'unknown')),
  features      text[] not null default '{}',
  tags          text[] not null default '{}',
  sold          boolean not null default false,
  mine          boolean not null default false,
  owner_id      uuid references auth.users (id) on delete set null,
  primary key (scan_id, n)
);
create index if not exists vg_market_listings_listing on public.vg_market_listings (listing_id) where listing_id is not null;

-- The only way in: one call, one transaction (the header and every row, or
-- nothing). p_scan is the header, p_rows the listings in list order; who
-- scanned is the caller (auth.uid()), never what the PC says. A tracked event
-- or an owner that no longer exists is dropped, never a reason to refuse.
-- -> { "stored": true, "id": …, "listings": n }
--  | { "stored": false, "reason": "recent", "by": "<user id>", "at": "<scanned_at>" }
-- Refused (raised): not_member, bad_scan.
create or replace function public.save_market_scan(p_scan jsonb, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev text; v_in boolean; v_at timestamptz;
        v_prev record; v_id bigint; v_n int;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  v_ev := p_scan->>'vg_event_id';
  begin
    v_in := coalesce((p_scan->>'signed_in')::boolean, false);
    v_at := (p_scan->>'scanned_at')::timestamptz;
  exception when others then
    raise exception 'bad_scan: scan time or signed-in flag unreadable';
  end;
  if coalesce(v_ev, '') !~ '^\d{5,}$' or v_at is null or v_at > now() + interval '10 minutes' then
    raise exception 'bad_scan: event id or scan time missing or wrong';
  end if;
  if (case when jsonb_typeof(p_rows) = 'array' then jsonb_array_length(p_rows) else 0 end) not between 1 and 5000 then
    raise exception 'bad_scan: 1 to 5000 listings';
  end if;
  -- two PCs finishing the same event at once: one waits for the other
  perform pg_advisory_xact_lock(hashtext('market:' || v_ev || ':' || v_in::text));
  select user_id, scanned_at into v_prev from public.vg_market_scans
   where vg_event_id = v_ev and signed_in = v_in
     and scanned_at > v_at - interval '15 minutes' and scanned_at < v_at + interval '15 minutes'
   order by scanned_at desc limit 1;
  if found then
    return jsonb_build_object('stored', false, 'reason', 'recent', 'by', v_prev.user_id, 'at', v_prev.scanned_at);
  end if;
  insert into public.vg_market_scans (user_id, vg_event_id, event_key, name, venue, start_text, event_at_local,
      scanned_at, started_at, duration_ms, pages, signed_in, shown, total, listings, rows_read,
      page_query, device_name, ext_version, core_version)
  select auth.uid(), v_ev, (select e.key from public.events e where e.key = nullif(s.event_key, '')),
      coalesce(s.name, ''), coalesce(s.venue, ''), coalesce(s.start_text, ''),
      s.event_at_local, v_at, s.started_at, s.duration_ms, s.pages, v_in, s.shown, s.total,
      coalesce(s.listings, 0), jsonb_array_length(p_rows), coalesce(s.page_query, ''),
      coalesce(s.device_name, ''), coalesce(s.ext_version, ''), coalesce(s.core_version, '')
  from jsonb_populate_record(null::public.vg_market_scans, p_scan) s
  returning id into v_id;
  insert into public.vg_market_listings (scan_id, n, listing_id, position, sprite, zone, section, row_label,
      sector_id, sector_code, price, was_price, currency, discount_text, discount_pct, qty_min, qty_max,
      left_count, qty_text, tickets, split, features, tags, sold, mine, owner_id)
  select v_id, e.ord::int, nullif(r.listing_id, ''), r.position, coalesce(r.sprite, ''), coalesce(r.zone, ''),
         coalesce(r.section, ''), coalesce(r.row_label, ''), r.sector_id, r.sector_code,
         r.price, r.was_price, coalesce(r.currency, ''), coalesce(r.discount_text, ''), r.discount_pct,
         r.qty_min, r.qty_max, r.left_count, coalesce(r.qty_text, ''), r.tickets, coalesce(r.split, 'unknown'),
         coalesce(r.features, '{}'), coalesce(r.tags, '{}'), coalesce(r.sold, false), coalesce(r.mine, false),
         (select u.id from auth.users u where u.id = r.owner_id)
  from jsonb_array_elements(p_rows) with ordinality e(j, ord),
       jsonb_populate_record(null::public.vg_market_listings, e.j) r;
  get diagnostics v_n = row_count;
  return jsonb_build_object('stored', true, 'id', v_id, 'listings', v_n);
end $$;

-- Retention, called from cleanup_old(). Its own function, run as its owner:
-- nobody may delete these rows straight (see the grants), cleanup_old() runs
-- as whoever calls it, and a delete it is not allowed would stop every other
-- clean-up in it. The listing rows go with their scan (on delete cascade).
-- A member (the PC holding the cleanup lease), or the SQL editor (no user).
create or replace function public.cleanup_market_scans() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_member() then return; end if;
  delete from public.vg_market_scans
   where coalesce(event_at_local::date + 90, scanned_at::date + 365) < current_date;
end $$;

-- ------------------------------------------------------------- tickets
-- A ticket is one page of a ticket PDF, with its own file: listings link to
-- the tickets they hold, and a sale marks the tickets it took. The lot (the
-- purchase) stays the order. Tickets only ever come from a PDF uploaded in
-- the app; a lot with none stays counted (purchases.assigned, as before).
-- All of it is its owner's alone, like purchases.

-- Lots that were there when tickets came are frozen: read-only and counted
-- for good (they can still be deleted). Only the run that adds the column
-- freezes them, so running this file again never freezes a newer lot.
do $$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'purchases' and column_name = 'frozen') then
    alter table public.purchases add column frozen boolean not null default false;
    update public.purchases set frozen = true;
  end if;
end $$;

-- Which market a listing is on. viagogo is the only one read (its IDs as
-- they are); a StubHub one is typed by hand in the app, its ID "sh:<StubHub's
-- listing number>".
alter table public.listings add column if not exists market text not null default 'viagogo';
do $$ begin
  alter table public.listings add constraint listings_market_check check (market in ('viagogo', 'stubhub'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.listings add constraint listings_market_id check ((market = 'stubhub') = (listing_id like 'sh:%'));
exception when duplicate_object then null; end $$;

-- Which market a sale is on: viagogo's are read on My Sales; a StubHub one is
-- recorded by hand in the app ("Sold on StubHub"), its ID "sh:<order number>",
-- and comes from a StubHub listing. Its status is set by hand ('Complete' once
-- paid), since nothing reads StubHub.
alter table public.sales add column if not exists market text not null default 'viagogo';
do $$ begin
  alter table public.sales add constraint sales_market_check check (market in ('viagogo', 'stubhub'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.sales add constraint sales_market_id check ((market = 'stubhub') = (sale_id like 'sh:%')
    and (coalesce(listing_id, '') = '' or (market = 'stubhub') = (listing_id like 'sh:%')));
exception when duplicate_object then null; end $$;

-- The team's prices are viagogo's: a StubHub listing is no price to compare with.
create or replace view public.team_prices as
  select l.listing_id, l.user_id, l.event_key, l.sector_id, l.section, l.row_label, l.status,
         l.currency, l.price, l.tickets, l.seen_at,
         l.vg_event_id, l.title, l.event_when
  from public.listings l
  where public.is_member() and l.market = 'viagogo';

--   page         the page of the PDF it came from (1 = first)
--   sector_text  the sector as printed ("TRIBUNA E206"); sector_id: the tracked event's
--   serial       the ticket number printed on it: one per person, never twice
--   price        what it cost, bank fee included, in currency
--   event_at     when the event is, as printed: its PDF is deleted 7 days after
--   sale_id      the sale that took it: viagogo's, or a StubHub one (null: not sold on either)
--   file_path    its PDF in the private "tickets" bucket: <user id>/<ticket id>.pdf
--   file_gone_at when the app deleted that PDF, after the event
create table if not exists public.tickets (
  id           text primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchase_id  text not null references public.purchases (id) on delete cascade,
  page         int,
  sector_text  text not null default '',
  sector_id    text,
  row_label    text not null default '',
  seat         text not null default '',
  serial       text not null default '',
  price        numeric,
  currency     text not null default 'ALL',
  event_at     timestamptz,
  sale_id      text references public.sales (sale_id) on delete set null,
  file_path    text,
  file_gone_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists tickets_serial on public.tickets (user_id, serial) where serial <> '';
create index if not exists tickets_purchase on public.tickets (purchase_id);

-- the tickets a listing holds; a link stays once the listing ends, as history
create table if not exists public.listing_tickets (
  listing_id text not null references public.listings (listing_id) on delete cascade,
  ticket_id  text not null references public.tickets (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (listing_id, ticket_id)
);
create index if not exists listing_tickets_ticket on public.listing_tickets (ticket_id);

-- Shared tickets: teammates who buy together. The buyer (the lot's owner)
-- shares some of a lot's tickets with teammates; each one's share is a number
-- of them, and the cost is split by it. Sold tickets go round the members in
-- their order, the buyer first (the first sold is the buyer's, the second the
-- next one's...), skipping one whose share is full; what is left unsold is
-- the rest of each share. Who owes whom: the app's lib/shares.js.
--   members   [{ "user": "<user id>", "qty": n }], in that order, the buyer first
-- Written only by save_share / drop_share (further down): the buyer, until one
-- of its tickets sells (from then on, who gets which sold ticket must not move).
-- Everything else stays its owner's: a member sees the rest through the
-- shared_* views and changes it through the share_* functions.
create table if not exists public.shares (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchase_id text not null references public.purchases (id) on delete cascade,
  members     jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists shares_purchase on public.shares (purchase_id);
--   share_id  the share it is in (null: its owner's alone)
--   sold_at   when its sale was recorded: the order shared tickets sold in
--             (a sale says only its day); set and cleared with sale_id
alter table public.tickets add column if not exists share_id text references public.shares (id) on delete set null;
alter table public.tickets add column if not exists sold_at  timestamptz;
create index if not exists tickets_share on public.tickets (share_id) where share_id is not null;

-- is this person the buyer or a member of that share? It reads past the
-- owner-only rule, so the checks can see a teammate's share.
create or replace function public.share_has(p_share text, p_user uuid) returns boolean
language sql stable security definer set search_path = public
as $$ select p_user is not null and exists (select 1 from public.shares s where s.id = p_share
  and (s.user_id = p_user or s.members @> jsonb_build_array(jsonb_build_object('user', p_user::text)))) $$;

-- A ticket goes on its owner's own lot, never a frozen one, and is sold
-- only by its owner's sale, or, shared, by the sale of anyone in its share
-- (the same for a reservation). It runs as the database itself, so it sees
-- a teammate's lot or sale, and compares whose it is.
-- It also notes when a ticket sold: sold_at, the order shared tickets sold in.
create or replace function public.check_ticket() returns trigger
language plpgsql security definer set search_path = public as $$
declare lot record;
begin
  if tg_op = 'INSERT' or new.purchase_id is distinct from old.purchase_id then
    select user_id, frozen into lot from public.purchases where id = new.purchase_id;
    if not found or lot.user_id <> new.user_id then
      raise exception 'ticket_not_yours: lot % is not yours', new.purchase_id;
    end if;
    if lot.frozen then
      raise exception 'lot_frozen: lot % is frozen: it stays counted, with no tickets', new.purchase_id;
    end if;
  end if;
  if new.share_id is not null and (tg_op = 'INSERT' or new.share_id is distinct from old.share_id or new.purchase_id is distinct from old.purchase_id) then
    if not exists (select 1 from public.shares where id = new.share_id and purchase_id = new.purchase_id) then
      raise exception 'share_not_this_lot: share % is not of lot %', new.share_id, new.purchase_id;
    end if;
  end if;
  if new.sale_id is not null and (tg_op = 'INSERT' or new.sale_id is distinct from old.sale_id) then
    if not exists (select 1 from public.sales s where s.sale_id = new.sale_id
                   and (s.user_id = new.user_id or (new.share_id is not null and public.share_has(new.share_id, s.user_id)))) then
      raise exception 'sale_not_yours: sale % is not yours', new.sale_id;
    end if;
  end if;
  if new.reservation_id is not null and (tg_op = 'INSERT' or new.reservation_id is distinct from old.reservation_id) then
    if not exists (select 1 from public.reservations r where r.id = new.reservation_id
                   and (r.user_id = new.user_id or (new.share_id is not null and public.share_has(new.share_id, r.user_id)))) then
      raise exception 'reservation_not_yours: reservation % is not yours', new.reservation_id;
    end if;
  end if;
  if new.sale_id is null then new.sold_at := null;
  elsif tg_op = 'INSERT' or old.sale_id is null then new.sold_at := coalesce(new.sold_at, now());
  end if;
  return new;
end $$;

-- A ticket on a listing. While the listing is active (its status as
-- core/viagogo.js LISTING_STATUSES reads it: active, live, pending, draft,
-- paused, on hold), the link is refused when
--   (a) the ticket is already on another active listing of the same market,
--       of the same person (two markets at once is the point: one ticket,
--       viagogo and StubHub; and a shared ticket is on each member's own
--       listings at once, whoever sells first), or
--   (b) the listing would hold more unsold tickets than it lists.
-- An ended listing takes any link: it is history, and its unsold tickets count as free.
-- The listing is the linker's own; the ticket is too, or in a share they are in.
-- It runs as the database itself, so it sees a teammate's shared ticket.
create or replace function public.check_listing_ticket() returns trigger
language plpgsql security definer set search_path = public as $$
declare l record; t record; other text; held int;
begin
  select user_id, market, status, tickets into l from public.listings where listing_id = new.listing_id;
  if not found or l.user_id <> new.user_id then
    raise exception 'listing_not_yours: listing % is not yours', new.listing_id;
  end if;
  select user_id, sale_id, share_id into t from public.tickets where id = new.ticket_id;
  if not found or (t.user_id <> new.user_id and (t.share_id is null or not public.share_has(t.share_id, new.user_id))) then
    raise exception 'ticket_not_yours: ticket % is not yours', new.ticket_id;
  end if;
  if btrim(l.status) !~* '^(active|live|pending|draft|paused|on hold)\y' then return new; end if;

  select x.listing_id into other
  from public.listing_tickets x join public.listings o on o.listing_id = x.listing_id
  where x.ticket_id = new.ticket_id and x.listing_id <> new.listing_id and o.user_id = l.user_id
    and o.market = l.market and btrim(o.status) ~* '^(active|live|pending|draft|paused|on hold)\y'
  limit 1;
  if other is not null then
    raise exception 'ticket_double_listed: ticket % is already on listing %, on the same market', new.ticket_id, other;
  end if;

  if l.tickets is not null and t.sale_id is null then
    select count(*) into held
    from public.listing_tickets x join public.tickets k on k.id = x.ticket_id
    where x.listing_id = new.listing_id and x.ticket_id <> new.ticket_id and k.sale_id is null;
    if held + 1 > l.tickets then
      raise exception 'listing_over_count: listing % holds % tickets, % are on it already', new.listing_id, l.tickets, held;
    end if;
  end if;
  return new;
end $$;

-- ------------------------------------------------------------ money in lek
-- Money is worth lek at three moments, and two of them are kept here:
--   bought     what the bank charged for a lot (purchases.spent_all)
--   live       today's rate, for whatever is not settled yet (worked out, not kept)
--   deposited  what reached the bank for a payout (deposits), in both
--              currencies, so its rate is the bank's own
--
--   spent_all   a lot's total in lek, bank fees included; its tickets share it
--               in proportion to their own prices (null: not known, worked
--               out at the rate of the day it was bought)
--   spent_auto  true: filled at the rate of the day it was bought, and filled
--               again when the lot changes; false: typed (as charged), never
--               changed on its own
alter table public.purchases add column if not exists spent_all  numeric;
alter table public.purchases add column if not exists spent_auto boolean not null default true;

-- A payout that reached the bank, in both currencies: the amount that came
-- (in the currency viagogo paid out in) and the lek the bank credited for it.
-- Their owner's alone, like sales.
--   received_on  the day it reached the bank
--   amount       what came, in currency: the sales' payouts, less any fee
--   amount_all   the lek the bank credited
--   all_auto     true: amount_all was filled at the day's rate, not typed
--   rate         lek per unit: the bank's own rate for this payout
--   bank         which account it reached, as you name it ("BKT USD")
create table if not exists public.deposits (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  received_on date not null default current_date,
  currency    text not null,
  amount      numeric not null check (amount > 0),
  amount_all  numeric not null check (amount_all > 0),
  all_auto    boolean not null default false,
  rate        numeric generated always as (amount_all / nullif(amount, 0)) stored,
  bank        text not null default '',
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists deposits_by_day on public.deposits (user_id, received_on desc);

-- the sales a deposit paid: one deposit can pay several sales, and a sale is
-- paid into one deposit at most. Each sale's lek is its share of the deposit,
-- in proportion to its payout.
create table if not exists public.deposit_sales (
  deposit_id text not null references public.deposits (id) on delete cascade,
  sale_id    text not null references public.sales (sale_id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (deposit_id, sale_id)
);
create unique index if not exists deposit_sales_one on public.deposit_sales (sale_id);

-- A sale goes into its owner's own deposit, paid in the deposit's currency.
-- The reads see only the caller's rows (RLS), so someone else's is "not found".
create or replace function public.check_deposit_sale() returns trigger
language plpgsql as $$
declare d record; s record;
begin
  select user_id, currency into d from public.deposits where id = new.deposit_id;
  if not found or d.user_id <> new.user_id then
    raise exception 'deposit_not_yours: deposit % is not yours', new.deposit_id;
  end if;
  select user_id, currency into s from public.sales where sale_id = new.sale_id;
  if not found or s.user_id <> new.user_id then
    raise exception 'sale_not_yours: sale % is not yours', new.sale_id;
  end if;
  if s.currency <> d.currency then
    raise exception 'deposit_currency: sale % was paid in %, the deposit is in %', new.sale_id, s.currency, d.currency;
  end if;
  return new;
end $$;

-- a deposit keeps the currency its sales were paid in
create or replace function public.check_deposit() returns trigger
language plpgsql as $$
begin
  if new.currency is distinct from old.currency and exists (
    select 1 from public.deposit_sales x join public.sales s on s.sale_id = x.sale_id
    where x.deposit_id = new.id and s.currency <> new.currency) then
    raise exception 'deposit_currency: deposit % pays sales in %', new.id, old.currency;
  end if;
  return new;
end $$;

-- ------------------------------------------------------- ticket statuses
-- A ticket's status is worked out, never stored (core/stages.js): from its
-- PDF, the listings it is on, the sale that took it, viagogo's status for
-- that sale, the event's time and the deposit that paid it. Only a status
-- set by hand is kept:
--   status_pin   the status you set (null: none, the worked-out one shows)
--   pinned_over  the worked-out status when you set it: the pin holds while
--                that stays so, and goes (the app clears it) once it changes
-- The list is core/stages.js KEYS; the check is dropped and made again, so a
-- new stage only needs this file run again.
alter table public.tickets add column if not exists status_pin  text;
alter table public.tickets add column if not exists pinned_over text;
alter table public.tickets drop constraint if exists tickets_status_pin_check;
alter table public.tickets add constraint tickets_status_pin_check check (
  (status_pin is null and pinned_over is null) or (
    status_pin is not null and pinned_over is not null and
    status_pin  in ('awaiting_tickets', 'ready', 'listed', 'reserved', 'sold', 'awaiting_payout', 'paid_out', 'done', 'sold_elsewhere', 'unsold') and
    pinned_over in ('awaiting_tickets', 'ready', 'listed', 'reserved', 'sold', 'awaiting_payout', 'paid_out', 'done', 'sold_elsewhere', 'unsold')));

-- ------------------------------------------------------------ reservations
-- A buyer viagogo is still checking ("Please reserve these tickets while we
-- run our final checks on the buyer"). Marked by hand, in the app or the
-- popup, on the listing: how many of its tickets, and their seats when
-- known. Their owner's alone. While it stands, its tickets are Reserved.
-- Confirm (viagogo said yes) makes them Sold at once; once the sale itself is
-- read they go onto it and the reservation goes. Cancel deletes it, leaving
-- no trace: its tickets are listed again (viagogo puts them back on the
-- same listing).
--   tickets       how many it holds: some of a listing's tickets, or all
--   seats         its seats as viagogo gives them ("1-2"), when known
--   confirmed_at  when you confirmed it (null: the buyer is still checked)
-- tickets.reservation_id: the tickets picked for it. None picked: the
-- listing's unsold tickets in page order stand for it, as for a sale.
create table if not exists public.reservations (
  id           text primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  listing_id   text not null references public.listings (listing_id) on delete cascade,
  tickets      int not null check (tickets > 0),
  seats        text not null default '',
  confirmed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists reservations_listing on public.reservations (listing_id);
alter table public.tickets add column if not exists reservation_id text references public.reservations (id) on delete set null;

-- a reservation goes on its owner's own listing
create or replace function public.check_reservation() returns trigger
language plpgsql as $$
declare l record;
begin
  select user_id into l from public.listings where listing_id = new.listing_id;
  if not found or l.user_id <> new.user_id then
    raise exception 'listing_not_yours: listing % is not yours', new.listing_id;
  end if;
  return new;
end $$;

-- The sales a reservation may have become: on its listing, of as many
-- tickets, sold no earlier than the day before it was made, and none of
-- their tickets picked yet.
create or replace function public.reservation_sales(p_id text) returns setof text
language sql stable as $$
  select s.sale_id from public.reservations r
  join public.sales s on s.listing_id = r.listing_id and s.user_id = r.user_id and s.tickets = r.tickets
  where r.id = p_id
    and (s.sold_on is null or s.sold_on >= (r.created_at at time zone 'UTC')::date - 1)
    and not exists (select 1 from public.tickets t where t.sale_id = s.sale_id)
  order by s.sale_id
$$;

-- The one sale a confirmed reservation became: only when there is exactly
-- one, and no other confirmed reservation of its size on its listing could
-- be it. Otherwise null, and the app asks which.
create or replace function public.reservation_match(p_id text) returns text
language plpgsql stable as $$
declare r record; n int; s text;
begin
  select listing_id, user_id, tickets into r from public.reservations where id = p_id and confirmed_at is not null;
  if not found then return null; end if;
  select count(*) into n from public.reservations x
    where x.listing_id = r.listing_id and x.user_id = r.user_id and x.tickets = r.tickets and x.confirmed_at is not null;
  if n <> 1 then return null; end if;
  select count(*), min(m.sale_id) into n, s from public.reservation_sales(p_id) as m(sale_id);
  return case when n = 1 then s end;
end $$;

-- A reservation joined to its sale: the tickets picked for it go onto the
-- sale, and the reservation goes (the ones not picked are the sale's own
-- guess, from the same listing, in the same order). It runs as the database
-- itself, so a teammate's shared tickets picked for your reservation go onto
-- your sale too; so it holds you to your own reservation.
create or replace function public.join_reservation(p_id text, p_sale text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select user_id into r from public.reservations where id = p_id;
  if not found or r.user_id is distinct from auth.uid() then return false; end if;
  if not exists (select 1 from public.sales where sale_id = p_sale and user_id = r.user_id) then
    raise exception 'sale_not_yours: sale % is not yours', p_sale;
  end if;
  update public.tickets set sale_id = p_sale, reservation_id = null where reservation_id = p_id;
  delete from public.reservations where id = p_id;
  return true;
end $$;

-- Confirm: viagogo said yes. Its tickets are Sold from now; when its sale is
-- read already (and is the only one it can be), they go onto it at once.
-- -> that sale, or null (it waits for its sale)
create or replace function public.confirm_reservation(p_id text) returns text
language plpgsql as $$
declare s text;
begin
  update public.reservations set confirmed_at = coalesce(confirmed_at, now()) where id = p_id;
  if not found then return null; end if;
  s := public.reservation_match(p_id);
  if s is not null then perform public.join_reservation(p_id, s); end if;
  return s;
end $$;

-- a sale read on viagogo, of a listing with a confirmed reservation: the
-- reservation joins it when it is the one sale it can be
create or replace function public.join_reserved_sale() returns trigger
language plpgsql as $$
declare r record;
begin
  if new.listing_id is null then return new; end if;
  for r in select id from public.reservations
    where listing_id = new.listing_id and user_id = new.user_id and tickets = new.tickets and confirmed_at is not null loop
    if public.reservation_match(r.id) = new.sale_id then perform public.join_reservation(r.id, new.sale_id); end if;
  end loop;
  return new;
end $$;

-- How a ticket comes, and whether it has come. A lot bought without its PDF
-- has its tickets from the start (made in the app, or by the extension's
-- eBileta checkout drawer with their sector, row and seat): no file yet.
--   delivery     'pdf' (received once its PDF is attached) or 'mobile'
--                (a mobile transfer: received once you say so)
--   received_at  when it came (null: not yet). A ticket that has or had its
--                PDF counts as come, from when it was saved (filled once here,
--                for the tickets there were before this column)
alter table public.tickets add column if not exists delivery    text not null default 'pdf';
alter table public.tickets add column if not exists received_at timestamptz;
alter table public.tickets drop constraint if exists tickets_delivery_check;
alter table public.tickets add constraint tickets_delivery_check check (delivery in ('pdf', 'mobile'));
update public.tickets set received_at = coalesce(created_at, now())
  where received_at is null and delivery = 'pdf' and (file_path is not null or file_gone_at is not null);

-- the PDFs: a private bucket, one file per ticket under its owner's folder.
-- Skipped where there is no Storage (the PGlite test stands one in).
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('tickets', 'tickets', false)
    on conflict (id) do update set public = false;
    if exists (select 1 from information_schema.columns
               where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
      update storage.buckets set allowed_mime_types = array['application/pdf'], file_size_limit = 10485760 where id = 'tickets';
    end if;
    execute 'drop policy if exists tickets_own on storage.objects';
    execute $p$create policy tickets_own on storage.objects for all to authenticated
      using (bucket_id = 'tickets' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member())
      with check (bucket_id = 'tickets' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member())$p$;
  end if;
end $$;

-- ---------------------------------------------------------- shared tickets
-- (the shares table and tickets.share_id / sold_at are with the tickets, above)
--
-- What a member of a share sees of the others' part, read only, through the
-- shared_* views below: the lot (not its account, order or notes), its
-- shared tickets, everyone's links of them, the listings that hold them (with
-- their payout: the winnings are split), the sales that took them or sold on
-- those listings (with what the bank credited for each), and the
-- reservations on those listings. Their own rows they read as before. The
-- views read past the owner-only rule on purpose, as team_prices does, and
-- show only what is shared with the one reading.
--
-- What a member does to the others' part goes through the share_* functions,
-- which check they are in the share: mark which shared tickets their sale (or
-- reservation) took, take shared tickets off anyone's listing (the
-- double-sale alarm's Done), and record shared tickets sold outside viagogo.
-- A member puts shared tickets on listings of their own as they do their own
-- (check_listing_ticket lets them). The PDFs: read, never written (the
-- storage rule at the end of this section).

-- each sold ticket (sold_at), for tickets sold before it was kept: when they last changed
update public.tickets set sold_at = coalesce(updated_at, created_at, now()) where sale_id is not null and sold_at is null;

-- A share: on its buyer's own lot, the buyer first, then teammates, each
-- once, each with a whole number of tickets (1 or more). It stays on its lot.
create or replace function public.check_share() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_m jsonb; v_seen text[] := '{}'; v_u text; v_i int := 0;
begin
  if not exists (select 1 from public.purchases where id = new.purchase_id and user_id = new.user_id) then
    raise exception 'lot_not_yours: lot % is not yours', new.purchase_id;
  end if;
  if tg_op = 'UPDATE' and (new.purchase_id <> old.purchase_id or new.user_id <> old.user_id) then
    raise exception 'share_lot: a share stays on its lot';
  end if;
  if coalesce(jsonb_typeof(new.members), '') <> 'array' or jsonb_array_length(new.members) < 2 then
    raise exception 'share_members: a share is the buyer and at least one teammate';
  end if;
  for v_m in select value from jsonb_array_elements(new.members) loop
    v_u := v_m->>'user';
    if v_i = 0 and v_u is distinct from new.user_id::text then
      raise exception 'share_members: the buyer comes first';
    end if;
    if v_u is null or v_u = any(v_seen) then
      raise exception 'share_members: everyone is in it once';
    end if;
    if not exists (select 1 from public.members where user_id::text = v_u) then
      raise exception 'share_members: % is not on the team', v_u;
    end if;
    if coalesce(jsonb_typeof(v_m->'qty'), '') <> 'number' then
      raise exception 'share_qty: each one''s share is a number of tickets';
    end if;
    if (v_m->>'qty')::numeric < 1 or (v_m->>'qty')::numeric <> trunc((v_m->>'qty')::numeric) then
      raise exception 'share_qty: each one''s share is a whole number of tickets, 1 or more';
    end if;
    v_seen := v_seen || v_u;
    v_i := v_i + 1;
  end loop;
  return new;
end $$;

-- has a ticket of that share sold (a sale took it, or it was sold outside viagogo)?
create or replace function public.share_sold(p_share text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tickets where share_id = p_share and sale_id is not null)
      or exists (
        select 1 from public.shares s
        join public.purchases p on p.id = s.purchase_id
        cross join lateral jsonb_array_elements(case when jsonb_typeof(p.assigned->'other') = 'array' then p.assigned->'other' else '[]'::jsonb end) o
        cross join lateral jsonb_array_elements_text(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) x(id)
        join public.tickets t on t.id = x.id
        where s.id = p_share and t.share_id = p_share)
$$;

-- The buyer shares these tickets of a lot of theirs (a new share, or that
-- share changed), members as in shares.members, adding up to the tickets.
-- Refused once one of its tickets has sold. A ticket that leaves it, and a
-- member who leaves it, takes the others' links and reservations with it.
-- -> the share's id
create or replace function public.save_share(p_share text, p_purchase text, p_tickets text[], p_members jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_ids text[]; v_n int; v_sum numeric; v_old record;
begin
  if not public.is_member() then raise exception 'not_member: only the team shares tickets'; end if;
  if coalesce(btrim(p_share), '') = '' then raise exception 'share_id: a share needs its id'; end if;
  if not exists (select 1 from public.purchases where id = p_purchase and user_id = auth.uid()) then
    raise exception 'lot_not_yours: lot % is not yours', p_purchase;
  end if;
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_tickets, '{}'::text[])) x where coalesce(x, '') <> '';
  v_ids := coalesce(v_ids, '{}'::text[]);
  v_n := coalesce(array_length(v_ids, 1), 0);
  if exists (select 1 from unnest(v_ids) x(id) left join public.tickets t on t.id = x.id
             where t.id is null or t.purchase_id <> p_purchase) then
    raise exception 'share_tickets: a ticket is not of lot %', p_purchase;
  end if;
  select * into v_old from public.shares where id = p_share;
  if found then
    if v_old.user_id <> auth.uid() or v_old.purchase_id <> p_purchase then
      raise exception 'share_not_yours: share % is not yours', p_share;
    end if;
    if public.share_sold(p_share) then
      raise exception 'share_locked: a ticket of it has sold, so who gets which sold ticket stays as it is';
    end if;
  end if;
  if exists (select 1 from public.tickets where id = any(v_ids) and share_id is not null and share_id <> p_share) then
    raise exception 'share_other: a ticket is in another share already';
  end if;
  if exists (select 1 from public.tickets where id = any(v_ids) and sale_id is not null) or exists (
       select 1 from public.purchases p
       cross join lateral jsonb_array_elements(case when jsonb_typeof(p.assigned->'other') = 'array' then p.assigned->'other' else '[]'::jsonb end) o
       cross join lateral jsonb_array_elements_text(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) x(id)
       where p.id = p_purchase and x.id = any(v_ids)) then
    raise exception 'share_sold: a ticket is sold already';
  end if;
  select coalesce(sum(case when jsonb_typeof(m->'qty') = 'number' then (m->>'qty')::numeric else 0 end), 0) into v_sum
  from jsonb_array_elements(case when jsonb_typeof(p_members) = 'array' then p_members else '[]'::jsonb end) m;
  if v_sum <> v_n then
    raise exception 'share_qty: the shares add up to % tickets, and % are shared', v_sum, v_n;
  end if;
  insert into public.shares (id, user_id, purchase_id, members) values (p_share, auth.uid(), p_purchase, p_members)
    on conflict (id) do update set members = excluded.members;
  /* what leaves the share goes back to the buyer alone */
  delete from public.listing_tickets x using public.tickets t
    where t.id = x.ticket_id and t.share_id = p_share and x.user_id <> t.user_id
      and (not (t.id = any(v_ids)) or not (p_members @> jsonb_build_array(jsonb_build_object('user', x.user_id::text))));
  update public.tickets t set reservation_id = null
    where t.share_id = p_share and t.reservation_id is not null
      and exists (select 1 from public.reservations r where r.id = t.reservation_id and r.user_id <> t.user_id
                  and (not (t.id = any(v_ids)) or not (p_members @> jsonb_build_array(jsonb_build_object('user', r.user_id::text)))));
  update public.tickets set share_id = null where share_id = p_share and not (id = any(v_ids));
  update public.tickets set share_id = p_share where id = any(v_ids) and share_id is distinct from p_share;
  return p_share;
end $$;

-- The buyer stops sharing (before any of it sold): its tickets are theirs
-- alone again, off the others' listings and reservations.
create or replace function public.drop_share(p_share text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() or not exists (select 1 from public.shares where id = p_share and user_id = auth.uid()) then
    raise exception 'share_not_yours: share % is not yours', p_share;
  end if;
  if public.share_sold(p_share) then
    raise exception 'share_locked: a ticket of it has sold, so who gets which sold ticket stays as it is';
  end if;
  delete from public.listing_tickets x using public.tickets t
    where t.id = x.ticket_id and t.share_id = p_share and x.user_id <> t.user_id;
  update public.tickets t set reservation_id = null
    where t.share_id = p_share and t.reservation_id is not null
      and exists (select 1 from public.reservations r where r.id = t.reservation_id and r.user_id <> t.user_id);
  update public.tickets set share_id = null where share_id = p_share;
  delete from public.shares where id = p_share;
  return true;
end $$;

-- every one of these tickets is shared with the one asking, or nothing happens
create or replace function public.share_check(p_ids text[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if exists (select 1 from unnest(coalesce(p_ids, '{}'::text[])) x(id) left join public.tickets t on t.id = x.id
             where t.id is null or t.share_id is null or not public.share_has(t.share_id, auth.uid())) then
    raise exception 'ticket_not_shared: a ticket is not one shared with you';
  end if;
end $$;

-- A member marks which shared tickets a sale took (null: not sold after
-- all). The sale is anyone's in the share (check_ticket holds it to that).
-- -> the tickets as they are now
create or replace function public.share_sell(p_ids text[], p_sale text) returns setof public.tickets
language plpgsql security definer set search_path = public as $$
begin
  perform public.share_check(p_ids);
  return query update public.tickets set sale_id = nullif(p_sale, '') where id = any(p_ids) returning *;
end $$;

-- the same for a reservation (a buyer viagogo is checking) on a member's listing
create or replace function public.share_reserve(p_ids text[], p_reservation text) returns setof public.tickets
language plpgsql security definer set search_path = public as $$
begin
  perform public.share_check(p_ids);
  return query update public.tickets set reservation_id = nullif(p_reservation, '') where id = any(p_ids) returning *;
end $$;

-- The double-sale alarm's Done, by any member: these shared tickets are off
-- that listing (whoever's it is). -> how many links went
create or replace function public.share_unlink(p_listing text, p_ids text[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform public.share_check(p_ids);
  delete from public.listing_tickets where listing_id = p_listing and ticket_id = any(p_ids);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- A member records shared tickets sold outside viagogo (cash, a friend):
-- one entry of the lot's assigned.other, as the buyer's own (id, price,
-- currency, lek, on, where, seats), with its tickets; "by" (who has the
-- money) and "at" (when, the order they sold in) are filled here. -> the entry
create or replace function public.share_sold_elsewhere(p_purchase text, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ids text[]; v_other jsonb; v_entry jsonb;
begin
  select array_agg(distinct x) into v_ids
  from jsonb_array_elements_text(case when jsonb_typeof(p_entry->'tickets') = 'array' then p_entry->'tickets' else '[]'::jsonb end) x;
  if coalesce(array_length(v_ids, 1), 0) = 0 then raise exception 'share_tickets: say which tickets sold'; end if;
  perform public.share_check(v_ids);
  if exists (select 1 from public.tickets where id = any(v_ids) and purchase_id <> p_purchase) then
    raise exception 'share_tickets: a ticket is not of lot %', p_purchase;
  end if;
  if exists (select 1 from public.tickets where id = any(v_ids) and sale_id is not null) then
    raise exception 'share_sold: a ticket is sold already';
  end if;
  select case when jsonb_typeof(assigned->'other') = 'array' then assigned->'other' else '[]'::jsonb end into v_other
  from public.purchases where id = p_purchase for update;
  if exists (select 1 from jsonb_array_elements(v_other) o
             cross join lateral jsonb_array_elements_text(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) x(id)
             where x.id = any(v_ids)) then
    raise exception 'share_sold: a ticket is sold elsewhere already';
  end if;
  if coalesce(p_entry->>'id', '') = '' or exists (select 1 from jsonb_array_elements(v_other) o where o->>'id' = p_entry->>'id') then
    raise exception 'share_entry: a sale needs an id of its own';
  end if;
  v_entry := (p_entry - 'by' - 'at' - 'tickets' - 'qty') || jsonb_build_object(
    'tickets', to_jsonb(v_ids), 'qty', array_length(v_ids, 1),
    'by', auth.uid()::text, 'at', floor(extract(epoch from now()) * 1000)::bigint);
  update public.purchases set assigned = jsonb_set(coalesce(assigned, '{}'::jsonb), '{other}', v_other || jsonb_build_array(v_entry))
  where id = p_purchase;
  return v_entry;
end $$;

-- such a sale undone, by whoever recorded it or the buyer -> true when it went
create or replace function public.share_drop_elsewhere(p_purchase text, p_id text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_other jsonb; v_entry jsonb; v_owner uuid; v_ids text[];
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  select user_id, case when jsonb_typeof(assigned->'other') = 'array' then assigned->'other' else '[]'::jsonb end into v_owner, v_other
  from public.purchases where id = p_purchase for update;
  if not found then return false; end if;
  select o into v_entry from jsonb_array_elements(v_other) o where o->>'id' = p_id limit 1;
  if v_entry is null then return false; end if;
  select array_agg(x) into v_ids
  from jsonb_array_elements_text(case when jsonb_typeof(v_entry->'tickets') = 'array' then v_entry->'tickets' else '[]'::jsonb end) x;
  if v_owner <> auth.uid() then
    if v_entry->>'by' is distinct from auth.uid()::text then
      raise exception 'share_entry: only who recorded it, or the buyer, undoes it';
    end if;
    perform public.share_check(v_ids);
  end if;
  update public.purchases set assigned = jsonb_set(assigned, '{other}',
    coalesce((select jsonb_agg(o) from jsonb_array_elements(v_other) o where o->>'id' <> p_id), '[]'::jsonb))
  where id = p_purchase;
  return true;
end $$;

-- may the one asking see this sale: theirs, or it took a ticket shared with
-- them, or it sold on a listing that holds one
create or replace function public.sees_sale(p_sale text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() and exists (select 1 from public.sales s where s.sale_id = p_sale and (
    s.user_id = auth.uid()
    or exists (select 1 from public.tickets t where t.sale_id = s.sale_id and t.share_id is not null and public.share_has(t.share_id, auth.uid()))
    or exists (select 1 from public.listing_tickets x join public.tickets t on t.id = x.ticket_id
               where x.listing_id = s.listing_id and t.share_id is not null and public.share_has(t.share_id, auth.uid()))))
$$;

-- What the bank credited for one sale, in lek, once its payout came: its
-- share of the deposit that paid it, in proportion to its amount among that
-- deposit's sales (a sale with none counts as their average), the very rule
-- the app uses (core/sales.js depositShares, core/profit.js splitLek). Only
-- that number and the day: never the bank, the notes or the other sales.
create or replace function public.banked(p_sale text) returns table (lek numeric, received_on date)
language sql stable security definer set search_path = public as $$
  with d as (
    select d.id, d.amount_all, d.received_on
    from public.deposit_sales x join public.deposits d on d.id = x.deposit_id
    where x.sale_id = p_sale and public.sees_sale(p_sale)
  ), w as (
    select s.sale_id, case when s.amount > 0 then s.amount end as a
    from public.deposit_sales x join public.sales s on s.sale_id = x.sale_id
    where x.deposit_id in (select id from d)
  ), f as (select coalesce(avg(a), 1) as fill from w)
  select d.amount_all * coalesce((select w.a from w where w.sale_id = p_sale), f.fill)
         / nullif((select sum(coalesce(w.a, f.fill)) from w), 0),
         d.received_on
  from d, f
$$;

-- a shared ticket's PDF, for the members to read
create or replace function public.shared_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() and exists (select 1 from public.tickets t
    where t.file_path = p_name and t.share_id is not null and public.share_has(t.share_id, auth.uid()))
$$;

-- the views: the others' part of what is shared with you (yours you read as before)
create or replace view public.shared_lots as
  select p.id, p.user_id, p.event_key, p.vg_event_id, p.event_title, p.section, p.sector_id, p.qty, p.price, p.currency,
         p.bought_on, p.spent_all, p.spent_auto, p.created_at, p.updated_at,
         /* of where its tickets went, only the shared ones sold elsewhere */
         jsonb_build_object('other', coalesce((
           select jsonb_agg(o)
           from jsonb_array_elements(case when jsonb_typeof(p.assigned->'other') = 'array' then p.assigned->'other' else '[]'::jsonb end) o
           where exists (
             select 1 from jsonb_array_elements_text(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) x(id)
             join public.tickets t on t.id = x.id
             where t.share_id is not null and public.share_has(t.share_id, auth.uid()))), '[]'::jsonb)) as assigned
  from public.purchases p
  where public.is_member() and p.user_id <> auth.uid()
    and exists (select 1 from public.shares s where s.purchase_id = p.id and public.share_has(s.id, auth.uid()));

create or replace view public.shared_tickets as
  select t.id, t.user_id, t.purchase_id, t.page, t.sector_text, t.sector_id, t.row_label, t.seat, t.serial, t.price, t.currency,
         t.event_at, t.sale_id, t.file_path, t.file_gone_at, t.created_at, t.updated_at, t.status_pin, t.pinned_over,
         t.reservation_id, t.delivery, t.received_at, t.share_id, t.sold_at
  from public.tickets t
  where public.is_member() and t.user_id <> auth.uid() and t.share_id is not null and public.share_has(t.share_id, auth.uid());

create or replace view public.shared_links as
  select x.listing_id, x.ticket_id, x.user_id, x.created_at, x.updated_at
  from public.listing_tickets x join public.tickets t on t.id = x.ticket_id
  where public.is_member() and x.user_id <> auth.uid() and t.share_id is not null and public.share_has(t.share_id, auth.uid());

create or replace view public.shared_listings as
  select l.listing_id, l.user_id, l.event_key, l.sector_id, l.vg_event_id, l.title, l.event_when, l.section, l.row_label,
         l.status, l.currency, l.price, l.payout, l.tickets, l.seen_at, l.seen_by, l.updated_at, l.venue, l.uploaded, l.market
  from public.listings l
  where public.is_member() and l.user_id <> auth.uid() and exists (
    select 1 from public.listing_tickets x join public.tickets t on t.id = x.ticket_id
    where x.listing_id = l.listing_id and t.share_id is not null and public.share_has(t.share_id, auth.uid()));

create or replace view public.shared_sales as
  select s.sale_id, s.user_id, s.event_key, s.sector_id, s.vg_event_id, s.listing_id, s.title, s.event_when, s.venue,
         s.section, s.row_label, s.seats, s.tickets, s.currency, s.amount, s.status, s.sold_on, s.market, s.seen_at, s.updated_at,
         b.lek as banked_all, b.received_on as banked_on,
         /* how many tickets it names, the seller's own you do not see too: so
          * a sale that named its tickets is never a "maybe" for you */
         (select count(*)::int from public.tickets t where t.sale_id = s.sale_id) as named,
         /* added last: a view only takes new columns at its end */
         s.sold_at
  from public.sales s
  left join lateral public.banked(s.sale_id) b on true
  where s.user_id <> auth.uid() and public.sees_sale(s.sale_id);

create or replace view public.shared_reservations as
  select r.id, r.user_id, r.listing_id, r.tickets, r.seats, r.confirmed_at, r.created_at, r.updated_at
  from public.reservations r
  where public.is_member() and r.user_id <> auth.uid() and exists (
    select 1 from public.listing_tickets x join public.tickets t on t.id = x.ticket_id
    where x.listing_id = r.listing_id and t.share_id is not null and public.share_has(t.share_id, auth.uid()));

-- the PDFs of shared tickets: the members read them (only the buyer writes)
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute 'drop policy if exists tickets_shared_read on storage.objects';
    execute $p$create policy tickets_shared_read on storage.objects for select to authenticated
      using (bucket_id = 'tickets' and public.shared_file(name))$p$;
  end if;
end $$;

-- --------------------------------------------------------------- triggers
drop trigger if exists tickets_check on public.tickets;
create trigger tickets_check before insert or update on public.tickets
  for each row execute function public.check_ticket();

drop trigger if exists listing_tickets_check on public.listing_tickets;
create trigger listing_tickets_check before insert or update on public.listing_tickets
  for each row execute function public.check_listing_ticket();

drop trigger if exists deposit_sales_check on public.deposit_sales;
create trigger deposit_sales_check before insert or update on public.deposit_sales
  for each row execute function public.check_deposit_sale();

drop trigger if exists deposits_check on public.deposits;
create trigger deposits_check before update on public.deposits
  for each row execute function public.check_deposit();

drop trigger if exists reservations_check on public.reservations;
create trigger reservations_check before insert or update on public.reservations
  for each row execute function public.check_reservation();

drop trigger if exists shares_check on public.shares;
create trigger shares_check before insert or update on public.shares
  for each row execute function public.check_share();

drop trigger if exists sales_join_reservation on public.sales;
create trigger sales_join_reservation after insert or update of listing_id, tickets on public.sales
  for each row execute function public.join_reserved_sale();

drop trigger if exists events_num on public.events;
create trigger events_num before insert on public.events
  for each row execute function public.assign_event_num();

drop trigger if exists requests_num on public.requests;
create trigger requests_num before insert on public.requests
  for each row execute function public.assign_request_num();

do $$
declare t text;
begin
  foreach t in array array['team_settings', 'profiles', 'events', 'requests', 'request_state', 'event_health', 'catalog', 'leases', 'listings', 'sales', 'fx_rates', 'buy_accounts', 'purchases', 'sector_prices', 'vg_last_sales', 'tickets', 'listing_tickets', 'deposits', 'deposit_sales', 'reservations', 'shares'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- -------------------------------------------------------------- functions
create or replace function public.claim_lease(p_name text, p_device text, p_seconds int)
returns boolean language plpgsql as $$
declare ok boolean;
begin
  if not public.is_member() then return false; end if;
  insert into public.leases as l (name, device_id, user_id, expires_at)
  values (p_name, p_device, auth.uid(), now() + make_interval(secs => p_seconds))
  on conflict (name) do update
    set device_id = excluded.device_id, user_id = excluded.user_id, expires_at = excluded.expires_at
    where l.expires_at < now() or l.device_id = p_device
  returning true into ok;
  return coalesce(ok, false);
end $$;

create or replace function public.release_lease(p_name text, p_device text)
returns void language sql as $$
  delete from public.leases where name = p_name and device_id = p_device;
$$;

-- one small call tells a PC which tables changed since it last looked
create or replace function public.sync_status()
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'now',      now(),
    'member',   public.is_member(),
    'team',     (select concat(max(updated_at), '|', count(*)) from public.team_settings),
    'profiles', (select concat(max(updated_at), '|', count(*)) from public.profiles),
    'events',   (select concat(max(updated_at), '|', count(*)) from public.events),
    'requests', (select concat(max(updated_at), '|', count(*)) from public.requests),
    'state',    (select concat(max(updated_at), '|', count(*)) from public.request_state),
    'scans',    (select concat(max(scanned_at), '|', count(*)) from public.scans),
    'health',   (select concat(max(updated_at), '|', count(*)) from public.event_health),
    'catalog',  (select concat(max(updated_at), '|', count(*)) from public.catalog),
    'leases',   (select concat(max(updated_at), '|', count(*)) from public.leases),
    'listings', (select concat(max(updated_at), '|', count(*)) from public.listings),
    'sales',    (select concat(max(updated_at), '|', count(*)) from public.sales where user_id = auth.uid()),
    'teamPrices', (select concat(max(seen_at), '|', count(*)) from public.team_prices),
    'fx',       (select concat(max(updated_at), '|', count(*)) from public.fx_rates),
    'accounts', (select concat(max(updated_at), '|', count(*)) from public.buy_accounts where user_id = auth.uid()),
    'purchases', (select concat(max(updated_at), '|', count(*)) from public.purchases where user_id = auth.uid()),
    'prices',   (select concat(max(updated_at), '|', count(*)) from public.sector_prices),
    'lastSales', (select concat(max(updated_at), '|', count(*)) from public.vg_last_sales),
    'vgScans',  (select concat(max(created_at), '|', count(*)) from public.vg_scans where user_id = auth.uid()),
    'tickets',  (select concat(max(updated_at), '|', count(*)) from public.tickets where user_id = auth.uid()),
    'ticketLinks', (select concat(max(updated_at), '|', count(*)) from public.listing_tickets where user_id = auth.uid()),
    'deposits', (select concat(max(updated_at), '|', count(*)) from public.deposits where user_id = auth.uid()),
    'depositSales', (select concat(max(updated_at), '|', count(*)) from public.deposit_sales where user_id = auth.uid()),
    'reservations', (select concat(max(updated_at), '|', count(*)) from public.reservations where user_id = auth.uid()),
    -- shared tickets: the shares you are in, and the others' part of them
    -- (a sale's lek in the bank changes with no change to the sale itself)
    'shares',   (select concat(max(updated_at), '|', count(*)) from public.shares),
    'sharedLots', (select concat(max(updated_at), '|', count(*)) from public.shared_lots),
    'sharedTickets', (select concat(max(updated_at), '|', count(*)) from public.shared_tickets),
    'sharedLinks', (select concat(max(updated_at), '|', count(*)) from public.shared_links),
    'sharedListings', (select concat(max(updated_at), '|', count(*)) from public.shared_listings),
    'sharedSales', (select concat(max(updated_at), '|', round(coalesce(sum(banked_all), 0), 2), '|', count(*)) from public.shared_sales),
    'sharedReservations', (select concat(max(updated_at), '|', count(*)) from public.shared_reservations),
    'alerts',   (select coalesce(max(id), 0) from public.alerts where user_id = auth.uid())
  )
$$;

create or replace function public.cleanup_old()
returns void language sql as $$
  delete from public.alerts where created_at < now() - interval '7 days';
  -- a phone command is handled within minutes; an alert about your tickets
  -- ("once:…", bg/alerts.js tickets) is sent once, so it is kept long enough
  -- to stay sent: no tickets 7 days before an event must not come back at 5
  delete from public.handled_commands where handled_at < now() - interval '2 days' and id not like 'once:%';
  delete from public.handled_commands where handled_at < now() - interval '60 days';
  -- the double-sale alarm claims each minute it pushes ("vital:…", bg/alerts.js
  -- vital): one PC a minute; that minute is over long before an hour is
  delete from public.handled_commands where id like 'vital:%' and handled_at < now() - interval '1 hour';
  delete from public.leases where expires_at < now() - interval '1 day';
  -- exchange rates are kept for good: one small row a day, and any day a lot
  -- was bought on or a payout came may need its rate
  -- A viagogo listing not seen for 120 days is long gone from viagogo. A
  -- StubHub one is typed by hand and never read again: it goes only 120 days
  -- after it ended (while active it holds tickets the double-sale alarm watches).
  delete from public.listings where market = 'viagogo' and seen_at < now() - interval '120 days';
  delete from public.listings where market = 'stubhub' and updated_at < now() - interval '120 days'
    and btrim(status) !~* '^(active|live|pending|draft|paused|on hold)\y';
  delete from public.vg_last_sales where last_seen < now() - interval '180 days';
  -- saved viagogo scans (vg_scans) are kept until further notice (2026-12-01):
  -- no clean-up here; they went after 120 days before
  -- market scans: 90 days after the event, or 365 after the scan when the
  -- page gave no date (the delete itself runs as the owner: see the function)
  select public.cleanup_market_scans();
$$;

-- ------------------------------------------------------- row level security
do $$
declare t text;
begin
  foreach t in array array['team_settings', 'profiles', 'event_numbers', 'events', 'user_counters', 'requests',
                           'request_state', 'scans', 'event_health', 'catalog', 'catalog_sites', 'devices',
                           'leases', 'alerts', 'handled_commands', 'fx_rates', 'sector_prices', 'vg_last_sales'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_members on public.%I', t);
    execute format('create policy team_members on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

alter table public.members enable row level security;
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (public.is_member());

-- a listing, with its payout, is only ever read or written by its owner
alter table public.listings enable row level security;
drop policy if exists own_listings on public.listings;
create policy own_listings on public.listings for all to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid());

-- a sale, with what it paid, is only ever read or written by its owner
alter table public.sales enable row level security;
drop policy if exists own_sales on public.sales;
create policy own_sales on public.sales for all to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid());

-- buying accounts (names, birthdays), purchases, their tickets and the listings
-- those are on, saved viagogo scans, deposits with the sales they paid, and
-- reservations: their owner's alone
do $$
declare t text;
begin
  foreach t in array array['buy_accounts', 'purchases', 'vg_scans', 'tickets', 'listing_tickets', 'deposits', 'deposit_sales', 'reservations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid())', t);
  end loop;
end $$;

-- a share: read by its buyer and its members; written only through
-- save_share / drop_share (no rule lets anyone write it straight)
alter table public.shares enable row level security;
drop policy if exists shares_read on public.shares;
create policy shares_read on public.shares for select to authenticated
  using (public.is_member() and public.share_has(id, auth.uid()));

-- viagogo market scans: the whole team reads them; nobody writes them
-- straight (no policy for it, and the grants below take the right away):
-- only save_market_scan adds, and only cleanup_market_scans removes
do $$
declare t text;
begin
  foreach t in array array['vg_market_scans', 'vg_market_listings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_read on public.%I', t);
    execute format('create policy team_read on public.%I for select to authenticated using (public.is_member())', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ grants
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, public;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.members from authenticated;
-- the view reads past the owner-only rule on purpose (price, not payout): it must never write
revoke insert, update, delete on public.team_prices from authenticated;
-- so do the shared views (what is shared with you): they are changed only through the share_* functions
revoke insert, update, delete on public.shared_lots, public.shared_tickets, public.shared_links,
  public.shared_listings, public.shared_sales, public.shared_reservations from authenticated;
-- market scans are write-once, through save_market_scan alone (the app included)
revoke insert, update, delete on public.vg_market_scans, public.vg_market_listings from authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_member(), public.claim_lease(text, text, int), public.release_lease(text, text),
  public.sync_status(), public.cleanup_old(), public.touch_updated_at(), public.assign_event_num(),
  public.assign_request_num(), public.check_ticket(), public.check_listing_ticket(),
  public.check_deposit_sale(), public.check_deposit(), public.check_reservation(), public.reservation_sales(text),
  public.reservation_match(text), public.join_reservation(text, text), public.confirm_reservation(text),
  public.join_reserved_sale(),
  public.share_has(text, uuid), public.check_share(), public.share_sold(text), public.save_share(text, text, text[], jsonb),
  public.drop_share(text), public.share_check(text[]), public.share_sell(text[], text), public.share_reserve(text[], text),
  public.share_unlink(text, text[]), public.share_sold_elsewhere(text, jsonb), public.share_drop_elsewhere(text, text),
  public.sees_sale(text), public.banked(text), public.shared_file(text),
  public.save_market_scan(jsonb, jsonb), public.cleanup_market_scans() to authenticated;

-- ------------------------------------------------------------ the team
-- Who is on the team lives in supabase/team.sql, kept off GitHub because it
-- holds real emails. Make it once from supabase/team.example.sql, put the
-- team's emails in, and run it after this file whenever someone joins.
-- Nothing in this file removes a member, so running it again keeps the team.
