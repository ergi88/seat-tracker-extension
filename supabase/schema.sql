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
--   * An outdated Seat Tracker extension counts as no member at all: every
--     update shared in the popup's Updates section is required 10 minutes
--     after it is shared (see "Required updates" just below).
-- ====================================================================

-- ---------------------------------------------------------------- members
create table if not exists public.members (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  email    text,
  added_at timestamptz not null default now()
);

-- ------------------------------------------------------- required updates
-- A version required in the popup's Updates section (team_settings.data.update
-- = { version, url, note, at, by }; url = Seat Tracker's page in the Chrome Web
-- Store, since 2026-12-03) counts 10 minutes after it is required (the team's
-- rule, 2026-12-02). From then on an older Seat Tracker extension is refused
-- everything: is_member() says no, so its scans, alerts and saves no longer
-- count, and sync_status() (the first thing it asks every 30 s) answers with
-- an error telling it to update. The 10 minutes let every PC online fetch the
-- new version from the Store first.
-- A PC says what it runs in the X-Client-Info header of every request:
-- "seat-tracker-extension/7.13.3". Versions before 7.13.3 say nothing, so they
-- count as older only than an update at 7.13.3 or after. The phone app
-- ("supabase-js/…") and anything not asking through the data API (SQL editor,
-- scheduled clean-up, file storage without headers) are never refused.
-- Stuck (a version nobody can install)? Take it back in Updates from an
-- up-to-date PC, or run: update public.team_settings set data = data - 'update';
-- Keep the 10 minutes, 7.13.3 and the prefix as core/update.js has them.

-- "7.13.10" -> {7,13,10,0}, for comparing versions part by part
create or replace function public.version_key(v text) returns int[]
language sql immutable as $$
  select array[
    coalesce(nullif(left(regexp_replace(split_part(coalesce(v, ''), '.', 1), '\D', '', 'g'), 6), ''), '0')::int,
    coalesce(nullif(left(regexp_replace(split_part(coalesce(v, ''), '.', 2), '\D', '', 'g'), 6), ''), '0')::int,
    coalesce(nullif(left(regexp_replace(split_part(coalesce(v, ''), '.', 3), '\D', '', 'g'), 6), ''), '0')::int,
    coalesce(nullif(left(regexp_replace(split_part(coalesce(v, ''), '.', 4), '\D', '', 'g'), 6), ''), '0')::int]
$$;

-- the shared update once it is required -> { version, url, note, at } | null
create or replace function public.required_update() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  u  jsonb;
  at double precision;
begin
  select data -> 'update' into u from public.team_settings where id = 1;
  if u is null or coalesce(u ->> 'version', '') !~ '^\d{1,5}(\.\d{1,5}){0,3}$' or coalesce(u ->> 'url', '') = '' then
    return null;
  end if;
  at := case when coalesce(u ->> 'at', '') ~ '^\d{1,15}(\.\d+)?$' then (u ->> 'at')::double precision else 0 end;
  if to_timestamp(at / 1000) + interval '10 minutes' > now() then return null; end if;
  return jsonb_build_object('version', u ->> 'version', 'url', u ->> 'url', 'note', coalesce(u ->> 'note', ''), 'at', at);
end $$;

-- the Seat Tracker version this request says it runs: '' = it says nothing
-- (before 7.13.3), null = not a Seat Tracker extension (or not through the API)
create or replace function public.client_version() returns text
language plpgsql stable as $$
declare
  raw text := current_setting('request.headers', true);
  ci  text;
begin
  if coalesce(raw, '') = '' then return null; end if;
  begin
    ci := coalesce(raw::jsonb ->> 'x-client-info', '');
  exception when others then
    return null;
  end;
  if ci = '' then return ''; end if;
  if ci not like 'seat-tracker-extension/%' then return null; end if;
  return btrim(split_part(substr(ci, length('seat-tracker-extension/') + 1), ';', 1));
end $$;

-- is this request from a Seat Tracker extension older than the required update?
create or replace function public.client_outdated() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v text := public.client_version();
  u jsonb;
begin
  if v is null then return false; end if;
  u := public.required_update();
  if u is null then return false; end if;
  if v = '' then return public.version_key(u ->> 'version') >= public.version_key('7.13.3'); end if;
  return public.version_key(v) < public.version_key(u ->> 'version');
end $$;

-- sync_status() asks this first: an outdated extension gets an error saying
-- what to do (its popup shows it), with hint 'update_required' and the update
-- as JSON in the detail (newer extensions draw their Update required screen
-- from it). Anyone else: the required update, or null.
create or replace function public.check_client() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  u jsonb := public.required_update();
  v text;
begin
  if not public.client_outdated() then return u; end if;
  v := public.client_version();
  raise exception using
    message = format('Seat Tracker on this PC (%s) is out of date: the team requires %s or newer. Get it from the Chrome Web Store: %s — install it from there and sign in, then remove this old copy at chrome://extensions. Until then this PC does nothing for the team.',
      case when coalesce(v, '') = '' then 'an older version' else v end, u ->> 'version', u ->> 'url'),
    hint = 'update_required',
    detail = u::text;
end $$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public
as $$ select not public.client_outdated() and exists (select 1 from public.members where user_id = auth.uid()) $$;

-- A member's role (docs/plans/venue-maps.md VM5, 2026-12-23): 'admin' or
-- 'member'. Only admins write the venue drawings (venue_maps, VM12); nothing
-- else asks. Nobody sets it from the app or a PC (members takes no writes
-- from them): the owner sets it in the SQL editor,
--   update public.members set role = 'admin' where email = '<you>';
alter table public.members add column if not exists role text not null default 'member';
alter table public.members drop constraint if exists members_role;
alter table public.members add constraint members_role check (role in ('admin', 'member'));

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select public.is_member() and exists (select 1 from public.members where user_id = auth.uid() and role = 'admin') $$;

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

-- "TRIBUNA N105", "n 105" -> "TRIBUNAN105": SK.util.normKey, for names and codes
create or replace function public.norm_key(p text) returns text
language sql immutable as $$ select regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g') $$;

-- Accents off, letters and digits only, upper case: "Parkétt-links" =
-- "PARKETTLINKS", the key of a section name (section_names below).
-- SK.names.keyOf is the same rule with the same two strings
-- (tests/names.test.js checks they match).
create or replace function public.name_key(p text) returns text
language sql immutable as $$
  select upper(regexp_replace(translate(replace(replace(coalesce(p, ''), 'ß', 'ss'), 'ẞ', 'SS'),
    'ÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜÝàáâãäåçèéêëìíîïñòóôõöøùúûüýÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĴĵĶķĹĺĻļĽľĿŀŁłŃńŅņŇňŌōŎŏŐőŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽžƀƚƠơƯưǍǎǏǐǑǒǓǔǕǖǗǘǙǚǛǜǞǟǠǡǦǧǨǩǪǫǬǭǰǴǵǸǹǺǻȀȁȂȃȄȅȆȇȈȉȊȋȌȍȎȏȐȑȒȓȔȕȖȗȘșȚțȞȟȦȧȨȩȪȫȬȭȮȯȰȱȲȳ',
    'AAAAAACEEEEIIIINOOOOOOUUUUYaaaaaaceeeeiiiinoooooouuuuyyAaAaAaCcCcCcCcDdDdEeEeEeEeEeGgGgGgGgHhHhIiIiIiIiIiJjKkLlLlLlLlLlNnNnNnOoOoOoRrRrRrSsSsSsSsTtTtTtUuUuUuUuUuUuWwYyYZzZzZzblOoUuAaIiOoUuUuUuUuUuAaAaGgKkOoOojGgNnAaAaAaEeEeIiIiOoOoRrRrUuUuSsTtHhAaEeOoOoOoOoYy'),
    '[^A-Za-z0-9]', '', 'g'))
$$;

-- ------------------------------------------------- short sector names
-- docs/plans/sector-short-names.md section 4: a platform's section name, or a
-- venue code, with only what tells it apart. SK.names.shortOf is the same
-- rule (tests/names.test.js and tests/db/schema.test.mjs hold them together
-- on one list of cases).
--   section_strip   trimmed, runs of spaces as one, the sector words in front
--                   taken off, as many as there are ("Sector Block A" -> "A");
--                   a word counts only whole ("Sectional", "Standing" stay).
--                   The name as it was when no letter or digit is left
--                   ("Section").
--   section_rename  the fixed renames: a name's key (name_key) -> GA, FS or
--                   US; null when it has none
--   section_short   the rename, else what section_strip left, as the site
--                   writes it, 40 characters at most (a venue code's limit):
--                   "Section 101" -> "101", "Floor General Admission" -> "GA"
create or replace function public.section_strip(p text) returns text
language sql immutable as $$
  select case when public.norm_key(b) = '' then s else b end
    from (select s, btrim(regexp_replace(s,
            '^((section|sector|sektor|sektori|block|blok|tribune|tribuna|tribina|stand|zone|zona|area|sect|sec|blk|sez)\M[[:space:]:.#-]*)+', '', 'i')) b
            from (select btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')) s) x) y
$$;

create or replace function public.section_rename(p_key text) returns text
language sql immutable as $$
  select case p_key
    when 'GENERALADMISSION' then 'GA' when 'FLOORGENERALADMISSION' then 'GA' when 'GA' then 'GA'
    when 'GAFLOOR' then 'GA' when 'FLOORGA' then 'GA' when 'GENERALADMISSIONFLOOR' then 'GA'
    when 'GENERALADMISSIONSTANDING' then 'GA' when 'STANDINGGENERALADMISSION' then 'GA'
    when 'FLOORSTANDING' then 'FS' when 'STANDINGFLOOR' then 'FS' when 'PITCHSTANDING' then 'FS' when 'STANDING' then 'FS'
    when 'UNRESERVEDSEATING' then 'US' when 'GENERALADMISSIONSEATED' then 'US'
  end
$$;

create or replace function public.section_short(p text) returns text
language sql immutable as $$
  select coalesce(public.section_rename(public.name_key(b)), btrim(left(b, 40)))
    from (select public.section_strip(p) b) x
$$;

-- codes through a rename ({ "<old code, folded>": "<new code>" }), each once
-- (folded), in their order: rename_venue_sections' moves of code lists
create or replace function public.map_codes(p_codes text[], p_map jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(c order by o), '{}'::text[]) from (
    select distinct on (public.norm_key(c)) c, o from (
      select coalesce(p_map ->> public.norm_key(x), x) as c, o
        from unnest(coalesce(p_codes, '{}'::text[])) with ordinality u(x, o)) y
     order by public.norm_key(c), o) z
$$;

-- ---------------------------------------------------------------- venues
--   id        'v…' (SK.util.newId('v')); seeded ones: the app's drawing id
--   tz        the venue's time zone: an event's local day and time become a
--             real moment through it (SK.events.startsAt)
--   aliases   other spellings, as sites write the name ("AIR ALBANIA STADIUM")
--   map_id    its drawing (venue_maps.id, below), '' = none; a soft link: an
--             id with no drawing (yet) draws nothing
--   sections  [{ code, name }], in order: a hand-made event's sectors
create table if not exists public.venues (
  id         text primary key,
  name       text not null,
  city       text not null default '',
  country    text not null default '',                 -- ISO 3166 alpha-2 ('AL'), '' = not known
  tz         text not null default 'Europe/Tirane',
  kind       text not null default 'other',            -- stadium | arena | theatre | club | other
  capacity   int,
  aliases    text[] not null default '{}',
  map_id     text not null default '',
  sections   jsonb not null default '[]'::jsonb,
  notes      text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists venues_name_city on public.venues (lower(btrim(name)), lower(btrim(city)));

-- ------------------------------------------------------------ venue maps
-- (docs/plans/venue-maps.md, 2026-12-23) The drawings the app draws a venue
-- with, as data, so a new venue needs no app deploy and no extension in the
-- Store: each one's source is supabase/maps/<id>.json, put here by pasting
-- supabase/maps/<id>.sql in the SQL editor (scripts/map-sql.mjs writes its
-- drawing block). One drawing can serve several venues (venues.map_id).
-- Members read them; only admins write (is_admin, VM3); a redraw replaces
-- the row (VM14). The format is core/maps.js's; check_venue_map refuses a
-- drawing the app could not draw, with the same rules as SK.maps.check.
create table if not exists public.venue_maps (
  id         text primary key,
  name       text not null default '',
  drawing    jsonb not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

create or replace function public.check_venue_map() returns trigger
language plpgsql as $$
declare
  d jsonb := new.drawing;
  s jsonb;
  i int := 0;
  at text;
  v_cols int; v_rows int;
begin
  if jsonb_typeof(d) is distinct from 'object' then raise exception 'venue_map: the drawing is not an object'; end if;
  if btrim(coalesce(new.id, '')) = '' then raise exception 'venue_map: no id'; end if;
  if (d ->> 'id') is distinct from new.id then raise exception 'venue_map: the drawing''s id is not %', new.id; end if;
  if jsonb_typeof(d -> 'viewBox') is distinct from 'array' or jsonb_array_length(d -> 'viewBox') <> 4
     or exists (select 1 from jsonb_array_elements(d -> 'viewBox') x where jsonb_typeof(x) <> 'number') then
    raise exception 'venue_map %: viewBox is not 4 numbers', new.id;
  end if;
  if d ? 'outline' and jsonb_typeof(d -> 'outline') not in ('string', 'null') then raise exception 'venue_map %: outline is not a path', new.id; end if;
  if d ? 'covered' and jsonb_typeof(d -> 'covered') <> 'null'
     and (jsonb_typeof(d -> 'covered') <> 'object' or jsonb_typeof(d -> 'covered' -> 'source') is distinct from 'string') then
    raise exception 'venue_map %: covered is not { source, flags }', new.id;
  end if;
  if jsonb_typeof(d -> 'sections') is distinct from 'array' or jsonb_array_length(d -> 'sections') = 0 then
    raise exception 'venue_map %: no sections', new.id;
  end if;
  for s in select x from jsonb_array_elements(d -> 'sections') x loop
    i := i + 1;
    at := format('venue_map %s, section %s', new.id, i);
    if jsonb_typeof(s) <> 'object' then raise exception '%: not an object', at; end if;
    if btrim(coalesce(s ->> 'code', '')) = '' then raise exception '%: no code', at; end if;
    at := format('%s (%s)', at, s ->> 'code');
    if coalesce(s ->> 'shape', '') not in ('rect', 'poly', 'grid') then raise exception '%: shape is not rect, poly or grid', at; end if;
    if s ->> 'shape' <> 'poly' and exists (select 1 from unnest(array['x', 'y', 'w', 'h']) k where jsonb_typeof(s -> k) is distinct from 'number') then
      raise exception '%: x, y, w, h are not numbers', at;
    end if;
    if s ->> 'shape' = 'poly' and (jsonb_typeof(s -> 'points') is distinct from 'array' or jsonb_array_length(s -> 'points') < 3
       or exists (select 1 from jsonb_array_elements(s -> 'points') p
                   where jsonb_typeof(p) <> 'array' or jsonb_array_length(p) <> 2
                      or jsonb_typeof(p -> 0) <> 'number' or jsonb_typeof(p -> 1) <> 'number')) then
      raise exception '%: fewer than 3 [x, y] points', at;
    end if;
    if s ->> 'shape' = 'grid' then
      v_cols := case when jsonb_typeof(s -> 'cols') = 'number' and (s ->> 'cols') ~ '^[1-9][0-9]*$' then (s ->> 'cols')::int end;
      v_rows := case when jsonb_typeof(s -> 'rows') = 'number' and (s ->> 'rows') ~ '^[1-9][0-9]*$' then (s ->> 'rows')::int end;
      if v_cols is null or v_rows is null then raise exception '%: cols and rows are not whole numbers', at; end if;
      if jsonb_typeof(s -> 'cells') is distinct from 'array' or jsonb_array_length(s -> 'cells') <> v_cols * v_rows
         or exists (select 1 from jsonb_array_elements(s -> 'cells') c where jsonb_typeof(c) <> 'number') then
        raise exception '%: cells do not number cols × rows', at;
      end if;
    end if;
    if s ? 'label' and (jsonb_typeof(s -> 'label') <> 'object'
       or jsonb_typeof(s -> 'label' -> 'x') is distinct from 'number' or jsonb_typeof(s -> 'label' -> 'y') is distinct from 'number') then
      raise exception '%: label has no x, y', at;
    end if;
  end loop;
  new.name := coalesce(nullif(btrim(new.name), ''), d ->> 'name', '');
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

drop trigger if exists venue_maps_check on public.venue_maps;
create trigger venue_maps_check before insert or update on public.venue_maps
  for each row execute function public.check_venue_map();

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
-- What the PC can scan now (docs/plans/scan-devices.md P9, T2), written by
-- its heartbeat: { viagogo: { on, pausedUntil, since }, stubhub: { … } }.
-- on: its "Take part in scheduled listing scans" switch (StubHub: and StubHub
-- turned on there); pausedUntil: a robot-check pause (ms); since: when the
-- current can't-scan state began (ms). {} (a PC before 7.18.0) = can't scan.
alter table public.devices add column if not exists scan jsonb not null default '{}'::jsonb;

-- An event's picked PCs (events.extra.device = { <task>: "<device id>" },
-- today only listScan, P21) are cleared when that PC is taken off the list
-- (P19, T5): the event goes back to the team's PCs, and a PC that comes back
-- is not picked again. Picks of other PCs and the rest of extra are kept;
-- an empty extra.device goes. Its owner's Price watch PC (profiles.settings.
-- priceWatch.device, docs/plans/price-watch.md T2) is cleared the same way,
-- and so is their Listings sync PC (profiles.settings.listingSync.device,
-- core/listingsync.js).
create or replace function public.clear_device_picks()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.events e
     set extra = case when x.left_ = '{}'::jsonb then e.extra - 'device'
                      else jsonb_set(e.extra, '{device}', x.left_) end
    from (select k.key, coalesce((select jsonb_object_agg(d.key, d.value)
                                    from jsonb_each(k.extra -> 'device') d
                                   where d.value <> to_jsonb(old.id)), '{}'::jsonb) as left_
            from public.events k
           where jsonb_typeof(k.extra -> 'device') = 'object'
             and exists (select 1 from jsonb_each_text(k.extra -> 'device') d where d.value = old.id)) x
   where e.key = x.key;
  update public.profiles
     set settings = jsonb_set(settings, '{priceWatch}', (settings -> 'priceWatch') - 'device')
   where user_id = old.user_id and settings #>> '{priceWatch,device}' = old.id;
  update public.profiles
     set settings = jsonb_set(settings, '{listingSync}', (settings -> 'listingSync') - 'device')
   where user_id = old.user_id and settings #>> '{listingSync,device}' = old.id;
  return old;
end $$;
drop trigger if exists devices_clear_picks on public.devices;
create trigger devices_clear_picks after delete on public.devices
  for each row execute function public.clear_device_picks();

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
-- every event the team lists on): new columns only ever go at the end. Made
-- here only on a new database; its full form is further down (after the
-- listings' market and sh_event_id), so running this file again never asks a
-- view to lose the columns it has.
do $$ begin
  if not exists (select 1 from information_schema.views where table_schema = 'public' and table_name = 'team_prices') then
    create view public.team_prices as
      select l.listing_id, l.user_id, l.event_key, l.sector_id, l.section, l.row_label, l.status,
             l.currency, l.price, l.tickets, l.seen_at,
             l.vg_event_id, l.title, l.event_when
      from public.listings l
      where public.is_member();
  end if;
end $$;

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
-- when the source last changed the rates it gave (iliria98.com: its "Përditësuar" time);
-- null for a day read before 2026-12-06 (ExchangeRate-API gave none)
alter table public.fx_rates add column if not exists rates_at timestamptz;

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
-- source: 'typed' by someone, or 'learned' from what a lot cost (the app
-- fills an empty price from a new lot). Only typed prices are face values
-- for the listing score (docs/plans/listing-score.md 4.3).
-- Prices learned from a lot before the column: the same event, sector,
-- amount and currency as a lot. Only in the run that adds the column (it
-- runs as the database owner, past the owner-only rule on lots): later, a
-- face price typed that equals a lot (buying at face) is typed, not learned.
do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'sector_prices' and column_name = 'source') then
    alter table public.sector_prices add column source text not null default 'typed';
    update public.sector_prices sp set source = 'learned'
     where exists (select 1 from public.purchases p
       where p.event_key = sp.event_key and p.sector_id = sp.sector_id and p.price = sp.amount and p.currency = sp.currency);
  end if;
end $$;
do $$ begin
  alter table public.sector_prices add constraint sector_prices_source_check check (source in ('typed', 'learned'));
exception when duplicate_object then null; end $$;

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
-- Clean-up (2026-12-02): kept in dollars, and one row per sale. Safe to run again.
-- 1. Every last sale is kept in dollars: nobody in the team sells in anything
--    else. viagogo answered some reads in lek all the same, so a row in lek (or
--    any other currency) is turned into dollars at the team's rate of its day
--    (fx_rates, lek per unit: the closest earlier day, else the oldest), as the
--    scan now does before it saves (SK.lastSales.inDollars). With no rate yet
--    a row stays as it is.
update public.vg_last_sales v
   set price = round(v.price * r.from_rate / r.usd_rate, 2), currency = 'USD', updated_at = now()
  from (
    select s.id,
           case when s.currency = 'ALL' then 1 else (f.lek_per ->> s.currency)::numeric end as from_rate,
           (f.lek_per ->> 'USD')::numeric as usd_rate
      from public.vg_last_sales s
      cross join lateral (
        select coalesce(
          (select x.lek_per from public.fx_rates x where x.day <= s.first_seen::date order by x.day desc limit 1),
          (select x.lek_per from public.fx_rates x order by x.day limit 1)) as lek_per
      ) f
     where s.currency not in ('USD', '') and s.price > 0
  ) r
 where v.id = r.id and r.from_rate > 0 and r.usd_rate > 0;
-- 2. One sale was saved again and again: by name alone (two nights of one
--    show), to the cent ($185.26, $185.28 …), and as each reader wrote it
--    ("BLOCK E" in viagogo's answer to the scan, "E" in a sell page's toast;
--    dollars on one read, lek on the next). A row that repeats the row before
--    it for the same viagogo event is that sale again and goes; the first one
--    stays. A repeat has the same tickets and the same listing, whatever else
--    it says, or, when either has no listing, the same section without its
--    "Block"/"Section"/"Sector" word, the same row when both show one, and a
--    price within 2% (SK.lastSales.compare). Rows with no viagogo event ID are
--    left as they are.
with k as (
  select id, vg_event_id, first_seen, tickets, listing_id, price, currency,
         coalesce(nullif(regexp_replace(regexp_replace(lower(section), '^(section|sector|block)\s*:?\s*', ''), '[^a-z0-9]', '', 'g'), ''),
                  regexp_replace(lower(section), '[^a-z0-9]', '', 'g')) as sec,
         regexp_replace(lower(row_label), '[^a-z0-9]', '', 'g') as rw
    from public.vg_last_sales
   where vg_event_id <> ''
), seq as (
  select k.*, lag(id) over w as p_id, lag(tickets) over w as p_tickets, lag(listing_id) over w as p_listing,
         lag(sec) over w as p_sec, lag(rw) over w as p_rw, lag(price) over w as p_price, lag(currency) over w as p_currency
    from k
  window w as (partition by vg_event_id order by first_seen, id)
)
delete from public.vg_last_sales v using seq s
 where v.id = s.id and s.p_id is not null
   and s.tickets is not distinct from s.p_tickets
   and case when s.listing_id <> '' and s.p_listing <> '' then s.listing_id = s.p_listing
            else s.sec = s.p_sec
             and (s.rw = '' or s.p_rw = '' or s.rw = s.p_rw)
             -- still two currencies (no rate to turn one): the prices are not compared
             and (coalesce(nullif(s.currency, ''), 'USD') <> coalesce(nullif(s.p_currency, ''), 'USD')
                  or abs(coalesce(s.price, 0) - coalesce(s.p_price, 0)) <= 0.02 * greatest(coalesce(s.price, 0), coalesce(s.p_price, 0)))
       end;

-- ------------------------------------------------ viagogo stored scans

-- The team's stored scans of a viagogo event page, as read by the drawer's
-- Scan (since 2026-12-01; each person's own before): at most one an hour by
-- itself, when someone opens the event, plus saves by hand. Every listing of
-- every section (rows: the drawer's saved-scan rows) and a small summary
-- (summary: SK.market.scanSummary, with what changed since the stored scan
-- of its kind before it). Written only through save_vg_scan; deleted only
-- through delete_vg_scan (any scan since 7.17.0, the newest before) and
-- compact_vg_day (a day more than 168 hours old becomes one vg_scan_days
-- record). The app and the drawer
-- list them without their rows and fetch the rows of the scans picked.
-- docs/plans/team-scans.md
--   user_id     who stored it
--   scanned_at  when the scan was read (one scan per event and time)
--   listings    listings for sale in it, for the list without the rows
--   currency    the prices' currency (most rows'); with signed_in, its kind
--   market      'viagogo' or 'stubhub' (docs/plans/stubhub.md phase 2): a
--               StubHub scan keeps StubHub's event number in vg_event_id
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
alter table public.vg_scans add column if not exists currency text not null default '';
alter table public.vg_scans add column if not exists summary jsonb;
alter table public.vg_scans add column if not exists market text not null default 'viagogo';
do $$ begin
  alter table public.vg_scans add constraint vg_scans_market check (market in ('viagogo', 'stubhub'));
exception when duplicate_object then null; end $$;
-- docs/plans/listing-scans.md (7.17.0): what a scan covered and its rows'
-- section names, both null on every scan from before
--   scope   null: Everything; else { kind: listed | stands | picked, codes:
--           the sector codes, ids: the platform section IDs it covered } (T7)
--   labels  null: the rows carry their section names (old scans); else
--           { "<k>": "<section name>" }, once per section (compact rows, D34)
alter table public.vg_scans add column if not exists scope jsonb;
alter table public.vg_scans add column if not exists labels jsonb;
--   resets  this scan restarts its event's scheduled-scan timer (D23, owner
--           2026-12-10): a scheduled scan, a scan of Everything, or one by
--           hand that covered the event's whole scope. Every scan from
--           before was of Everything: true.
alter table public.vg_scans add column if not exists resets boolean not null default true;

-- one scan per platform, event and time for the team (it was one per person,
-- then one per event and time before StubHub)
drop index if exists public.vg_scans_one;
drop index if exists public.vg_scans_at;
delete from public.vg_scans a using public.vg_scans b
 where a.market = b.market and a.vg_event_id = b.vg_event_id and a.scanned_at = b.scanned_at and a.id > b.id;
create unique index if not exists vg_scans_market_at on public.vg_scans (market, vg_event_id, scanned_at);

-- the currency of scans stored before the column (their rows carry it)
update public.vg_scans s set currency = coalesce((
    select r->>'currency' from jsonb_array_elements(s.rows) r
     where coalesce(r->>'currency', '') <> '' limit 1), '')
 where s.currency = '' and jsonb_typeof(s.rows) = 'array' and jsonb_array_length(s.rows) > 0;

-- Before 2026-12-01 a trigger kept only the newest two per person and event.
drop trigger if exists vg_scans_keep_two on public.vg_scans;
drop function if exists public.keep_two_vg_scans();

-- One viagogo event's day (a UTC day), made from that day's stored scans
-- once the whole day is more than 168 hours old (compact_vg_day); the day's
-- scans go in the same step. Kept until further notice. summary: section 4.4
-- of docs/plans/team-scans.md (SK.market.dayOf). The team's, like vg_scans.
create table if not exists public.vg_scan_days (
  vg_event_id text not null,
  day         date not null,
  event_key   text references public.events (key) on delete set null,
  name        text not null default '',
  start_text  text not null default '',
  scans       int not null default 0,
  summary     jsonb not null,
  made_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (vg_event_id, day)
);
-- phase 2 of docs/plans/stubhub.md: StubHub's days too, one per platform,
-- event and day (the key moves once; safe to rerun)
alter table public.vg_scan_days add column if not exists market text not null default 'viagogo';
do $$ begin
  alter table public.vg_scan_days add constraint vg_scan_days_market check (market in ('viagogo', 'stubhub'));
exception when duplicate_object then null; end $$;
do $$
begin
  if (select array_agg(a.attname::text order by k.n)
        from pg_constraint c
        cross join lateral unnest(c.conkey) with ordinality k(attnum, n)
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
       where c.conrelid = 'public.vg_scan_days'::regclass and c.contype = 'p') is distinct from array['market', 'vg_event_id', 'day'] then
    alter table public.vg_scan_days drop constraint if exists vg_scan_days_pkey;
    alter table public.vg_scan_days add constraint vg_scan_days_pkey primary key (market, vg_event_id, day);
  end if;
end $$;

-- The platform event pages the schedule may open (docs/plans/listing-scans.md
-- D35, T13): a page joins with its first scan stored by hand (save_vg_scan,
-- p_auto false), one platform at a time. Deleting scans never takes a page
-- out (the event's interval Off does). The team reads it; only save_vg_scan
-- writes it. Made once, and only then filled from every page that already has
-- stored scans or daily records (they count as scanned); a rerun never
-- refills it.
--   since    the first manual scan's time (the oldest scan or day, for those
--            from before)
--   user_id  who stored that scan (null for those from before)
do $$
begin
  if to_regclass('public.vg_scan_enrolled') is null then
    create table public.vg_scan_enrolled (
      market      text not null check (market in ('viagogo', 'stubhub')),
      vg_event_id text not null,
      since       timestamptz not null default now(),
      user_id     uuid default auth.uid() references auth.users (id) on delete set null,
      primary key (market, vg_event_id)
    );
    insert into public.vg_scan_enrolled (market, vg_event_id, since, user_id)
    select market, vg_event_id, min(at), null
      from (select market, vg_event_id, scanned_at as at from public.vg_scans
            union all
            select market, vg_event_id, (day::timestamp at time zone 'UTC') from public.vg_scan_days) x
     group by market, vg_event_id;
  end if;
end $$;

-- the platform's lock and lease name of an event: viagogo's 'vgscan:<id>'
-- (as before), StubHub's 'shscan:<id>'
create or replace function public.scan_lock(p_market text, p_id text) returns text
language sql immutable as $$
  select case when p_market = 'stubhub' then 'shscan:' else 'vgscan:' end || coalesce(p_id, '') $$;

-- The only way a scan is stored. p_scan is SK.market.scanToRow(...), with
-- rows, summary, currency and market (none: viagogo, as older PCs send it),
-- and since 7.17.0 scope and labels (docs/plans/listing-scans.md T7, D34);
-- who stored it is the caller (auth.uid()). "The event's newest" is its
-- platform's: a viagogo and a StubHub event with the same number stay apart.
-- p_replace: the event's newest scan, deleted in the same step (a save by
-- hand that replaces it; 7.17.0 no longer sends it, kept for older PCs).
-- p_auto: stored by itself (a scheduled scan since 7.17.0), once in 50
-- minutes at most, counted from the event's newest scan that restarted its
-- timer (resets); a scan by hand is never refused as recent.
-- p_scan.resets: a scan by hand that covered the event's whole scope (the PC
-- decides, SK.listScan.covers); a scheduled scan and a scan of Everything
-- always reset the timer, whatever it says.
-- A scoped scan may have 0 listings: nobody selling in those sectors is real
-- data. An unscoped one needs 1-5000.
-- A scan by hand enrols its page in the schedule (vg_scan_enrolled, D35);
-- enrolled: true when this one did.
-- -> { stored: true, id, replaced, enrolled }
--  | { stored: false, reason, at, by }   (at / by: the event's newest scan)
--    recent     automatic, and the newest that reset the timer is less
--               than 50 minutes older (at / by: that one)
--    stale      p_replace is not the event's newest scan (any more)
--    older      not newer than the newest: storing it would break the chain
--    duplicate  the same event and time is already there
-- Refused (raised): not_member, bad_scan (event id, a time unreadable, more
-- than 10 minutes ahead or a day back, not complete, not 1-5000 rows (0-5000
-- with a scope), no summary, a summary.outside that is not an object of at
-- most 3000, a scope that is not { kind, codes, ids } with at most 3000 of
-- each, labels that are not an object of at most 3000 names of 120 at most).
-- A day back at most, so nothing lands in a day already rolled up.
create or replace function public.save_vg_scan(p_scan jsonb, p_replace bigint default null, p_auto boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ev text; v_at timestamptz; v_rows jsonb := p_scan->'rows';
        v_nid bigint; v_nat timestamptz; v_nby text; v_id bigint; v_new int := 0;
        v_mk text := coalesce(nullif(p_scan->>'market', ''), 'viagogo');
        v_scope jsonb := nullif(p_scan->'scope', 'null'::jsonb);
        v_labels jsonb := nullif(p_scan->'labels', 'null'::jsonb);
        v_resets boolean; v_rat timestamptz; v_rby text;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if v_mk not in ('viagogo', 'stubhub') then raise exception 'bad_scan: market is viagogo or stubhub'; end if;
  v_resets := v_scope is null or coalesce(p_auto, false)
              or coalesce(jsonb_typeof(p_scan->'resets') = 'boolean' and (p_scan->>'resets')::boolean, false);
  -- each shape first, then what is inside it (jsonb's functions raise on the wrong shape)
  if v_scope is not null then
    if jsonb_typeof(v_scope) is distinct from 'object' or coalesce(v_scope->>'kind', '') not in ('listed', 'stands', 'picked')
       or jsonb_typeof(v_scope->'codes') is distinct from 'array' or jsonb_typeof(v_scope->'ids') is distinct from 'array' then
      raise exception 'bad_scan: scope is { kind: listed, stands or picked, codes, ids }';
    end if;
    if jsonb_array_length(v_scope->'codes') > 3000 or jsonb_array_length(v_scope->'ids') > 3000
       or exists (select 1 from jsonb_array_elements(v_scope->'codes') c where jsonb_typeof(c) <> 'string' or char_length(c #>> '{}') > 40)
       or exists (select 1 from jsonb_array_elements(v_scope->'ids') i where jsonb_typeof(i) not in ('string', 'number') or (i #>> '{}') !~ '^\d{1,20}$') then
      raise exception 'bad_scan: a scope holds at most 3000 sector codes (40 characters each) and 3000 section IDs (digits)';
    end if;
  end if;
  if v_labels is not null then
    if jsonb_typeof(v_labels) is distinct from 'object' then raise exception 'bad_scan: labels are an object of section names'; end if;
    if (select count(*) from jsonb_each(v_labels)) > 3000
       or exists (select 1 from jsonb_each(v_labels) l where jsonb_typeof(l.value) <> 'string' or char_length(l.value #>> '{}') > 120) then
      raise exception 'bad_scan: labels hold at most 3000 section names, 120 characters each';
    end if;
  end if;
  v_ev := p_scan->>'vg_event_id';
  begin v_at := (p_scan->>'scanned_at')::timestamptz;
  exception when others then raise exception 'bad_scan: scan time unreadable'; end;
  if coalesce(v_ev, '') !~ '^\d{5,}$' or v_at is null
     or v_at > now() + interval '10 minutes' or v_at < now() - interval '1 day' then
    raise exception 'bad_scan: event id or scan time missing or wrong';
  end if;
  if not coalesce((p_scan->>'complete')::boolean, false) then raise exception 'bad_scan: only a complete scan is stored'; end if;
  if jsonb_typeof(v_rows) is distinct from 'array'
     or jsonb_array_length(v_rows) not between (case when v_scope is null then 1 else 0 end) and 5000 then
    raise exception 'bad_scan: 1 to 5000 listings (0 with a scope)';
  end if;
  if jsonb_typeof(p_scan->'summary') is distinct from 'object' then raise exception 'bad_scan: no summary'; end if;
  if p_scan->'summary' ? 'outside' then
    if jsonb_typeof(p_scan->'summary'->'outside') is distinct from 'object' then
      raise exception 'bad_scan: summary.outside is an object';
    end if;
    if (select count(*) from jsonb_each(p_scan->'summary'->'outside')) > 3000 then
      raise exception 'bad_scan: summary.outside holds 3000 sections at most';
    end if;
  end if;
  -- two PCs storing the same event at once: one waits for the other
  perform pg_advisory_xact_lock(hashtext(public.scan_lock(v_mk, v_ev)));
  select id, scanned_at, saved_by into v_nid, v_nat, v_nby from public.vg_scans
   where market = v_mk and vg_event_id = v_ev order by scanned_at desc limit 1;
  if p_auto then
    select scanned_at, saved_by into v_rat, v_rby from public.vg_scans
     where market = v_mk and vg_event_id = v_ev and resets order by scanned_at desc limit 1;
    if v_rat is not null and v_rat > v_at - interval '50 minutes' then
      return jsonb_build_object('stored', false, 'reason', 'recent', 'at', v_rat, 'by', v_rby);
    end if;
  end if;
  if p_replace is not null and v_nid is distinct from p_replace then
    return jsonb_build_object('stored', false, 'reason', 'stale', 'at', v_nat, 'by', v_nby);
  end if;
  if v_nid is not null and v_at <= v_nat then
    return jsonb_build_object('stored', false, 'reason', case when v_at = v_nat then 'duplicate' else 'older' end,
                              'at', v_nat, 'by', v_nby);
  end if;
  if p_replace is not null then delete from public.vg_scans where id = p_replace; end if;
  insert into public.vg_scans (user_id, market, vg_event_id, event_key, name, start_text, scanned_at, signed_in, complete,
      shown, total, listings, currency, rows, summary, saved_by, scope, labels, resets)
  -- the event that links this platform's event decides (phase 2); else the one the PC said
  select auth.uid(), v_mk, v_ev, coalesce(public.event_of_market(v_mk, v_ev), (select e.key from public.events e where e.key = nullif(s.event_key, ''))),
         coalesce(s.name, ''), coalesce(s.start_text, ''), v_at, coalesce(s.signed_in, false), true,
         s.shown, s.total, coalesce(s.listings, 0), coalesce(s.currency, ''), v_rows, p_scan->'summary',
         coalesce(s.saved_by, ''), v_scope, v_labels, v_resets
  from jsonb_populate_record(null::public.vg_scans, p_scan) s
  returning id into v_id;
  if not p_auto then
    insert into public.vg_scan_enrolled (market, vg_event_id, since, user_id)
    values (v_mk, v_ev, v_at, auth.uid()) on conflict do nothing;
    get diagnostics v_new = row_count;
  end if;
  return jsonb_build_object('stored', true, 'id', v_id, 'replaced', p_replace, 'enrolled', v_new > 0);
end $$;

-- Any stored scan can be deleted, by anyone on the team (docs/plans/
-- listing-scans.md D36, T14; only the newest before 7.17.0). The scan whose
-- changes were measured against it (its summary.delta.fromId) gets
-- p_next_delta in the same step: its changes against the scan before the
-- deleted one (SK.market.redelta), or null when that one isn't stored any
-- more. p_next: that scan's id as the caller saw it (null: it saw none, as a
-- 7.16.0 PC deleting the newest).
-- -> { deleted: true, next } | { deleted: false, reason, next }
--    gone        the scan is not there
--    not_newest  p_next is null but a scan depends on it (a newer one came)
--    changed     p_next is not the scan that depends on it: read again
-- Refused (raised): not_member, bad_delta (p_next_delta not an object).
drop function if exists public.delete_vg_scan(bigint);
create or replace function public.delete_vg_scan(p_id bigint, p_next bigint default null, p_next_delta jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ev text; v_mk text; v_next bigint; v_delta jsonb := nullif(p_next_delta, 'null'::jsonb);
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if v_delta is not null and jsonb_typeof(v_delta) <> 'object' then raise exception 'bad_delta: the changes are an object or null'; end if;
  select vg_event_id, market into v_ev, v_mk from public.vg_scans where id = p_id;
  if not found then return jsonb_build_object('deleted', false, 'reason', 'gone'); end if;
  perform pg_advisory_xact_lock(hashtext(public.scan_lock(v_mk, v_ev)));
  if not exists (select 1 from public.vg_scans where id = p_id) then
    return jsonb_build_object('deleted', false, 'reason', 'gone');
  end if;
  select id into v_next from public.vg_scans
   where market = v_mk and vg_event_id = v_ev and id <> p_id and summary->'delta'->>'fromId' = p_id::text
   order by scanned_at limit 1;
  if v_next is distinct from p_next then
    return jsonb_build_object('deleted', false, 'reason', case when p_next is null then 'not_newest' else 'changed' end, 'next', v_next);
  end if;
  if v_next is not null then
    update public.vg_scans set summary = jsonb_set(summary, '{delta}', coalesce(v_delta, 'null'::jsonb)) where id = v_next;
  end if;
  delete from public.vg_scans where id = p_id;
  return jsonb_build_object('deleted', true, 'next', v_next);
end $$;

-- One event's UTC day becomes its daily record, made by a PC (the one holding
-- the "vgdays" lease) from the day's scans: p_ids are the scans it read,
-- p_summary SK.market.dayOf(them). In one step: the record in, the scans out.
-- -> { done: true, scans } | { done: false, reason }
--    not_due  the day ended less than 168 hours ago
--    empty    the day has no scans
--    changed  p_ids is not exactly the day's scans (one came or went since)
--    exists   the day already has its record (the scans stay)
-- Refused (raised): not_member, bad_day (no summary, or not a platform).
-- p_market: the platform (none: viagogo, as older PCs call it).
drop function if exists public.compact_vg_day(text, date, bigint[], jsonb);
create or replace function public.compact_vg_day(p_event text, p_day date, p_ids bigint[], p_summary jsonb,
  p_market text default 'viagogo')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_from timestamptz := (p_day::timestamp at time zone 'UTC'); v_have bigint[]; v_meta record;
        v_mk text := coalesce(nullif(p_market, ''), 'viagogo');
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if jsonb_typeof(p_summary) is distinct from 'object' then raise exception 'bad_day: no summary'; end if;
  if v_mk not in ('viagogo', 'stubhub') then raise exception 'bad_day: market is viagogo or stubhub'; end if;
  if v_from + interval '1 day' > now() - interval '168 hours' then
    return jsonb_build_object('done', false, 'reason', 'not_due');
  end if;
  perform pg_advisory_xact_lock(hashtext(public.scan_lock(v_mk, p_event)));
  select array_agg(id order by id) into v_have from public.vg_scans
   where market = v_mk and vg_event_id = p_event and scanned_at >= v_from and scanned_at < v_from + interval '1 day';
  if v_have is null then return jsonb_build_object('done', false, 'reason', 'empty'); end if;
  if v_have is distinct from (select array_agg(x order by x) from unnest(p_ids) x) then
    return jsonb_build_object('done', false, 'reason', 'changed');
  end if;
  select name, start_text, event_key into v_meta from public.vg_scans
   where id = any(v_have) order by scanned_at desc limit 1;
  insert into public.vg_scan_days (market, vg_event_id, day, event_key, name, start_text, scans, summary)
  values (v_mk, p_event, p_day, v_meta.event_key, v_meta.name, v_meta.start_text, array_length(v_have, 1), p_summary)
  on conflict (market, vg_event_id, day) do nothing;
  if not found then return jsonb_build_object('done', false, 'reason', 'exists'); end if;
  delete from public.vg_scans where id = any(v_have);
  return jsonb_build_object('done', true, 'scans', array_length(v_have, 1));
end $$;

-- 2026-12-01: one team store (vg_scans) replaced the listing tables; never used in production
drop function if exists public.save_market_scan(jsonb, jsonb);
drop function if exists public.cleanup_market_scans();
drop table if exists public.vg_market_listings;
drop table if exists public.vg_market_scans;

-- ------------------------------------------------------ platform layouts
-- docs/plans/listing-scans.md D30, T1-T3 (2026-12-08). A layout is the set of
-- sections a marketplace draws for an event: StubHub's venue configuration,
-- viagogo's map. Section IDs belong to the layout, not to the event or the
-- venue: StubHub gives every section new IDs in another configuration of the
-- same hall, viagogo mostly keeps them (plan section 2.5). The team's: any PC
-- that opens an event page sends what it saw through put_layout, the only
-- writer, which writes only what is new or changed.
--   layout_id  StubHub's venueConfig.id; viagogo's map number, or 'h:' and a
--              hash of the sorted section IDs when the page shows none
--   venue_id   the venue it draws: set once, never moved
--   label      StubHub's description of the configuration; '' on viagogo
--   sections   [[id, name, zone, short]], sorted by id; zone: StubHub's zone
--              name, '' on viagogo; short: the name's short name
--              (section_short, docs/plans/sector-short-names.md T2), worked
--              out here, never taken from a PC
--   sig        md5 of label and sections: an unchanged page writes nothing
create table if not exists public.platform_layouts (
  market     text not null check (market in ('viagogo', 'stubhub')),
  layout_id  text not null,
  venue_id   text references public.venues (id) on delete set null,
  label      text not null default '',
  sections   jsonb not null,
  sig        text not null,
  updated_at timestamptz not null default now(),
  primary key (market, layout_id)
);

-- which layout a platform's event is drawn with (T2): a table of its own, so
-- a form save of events.links never drops it, two PCs never overwrite each
-- other's edit of an event, and untracked events have one too. About 80 bytes
-- an event: no cleanup.
create table if not exists public.platform_event_layouts (
  market     text not null,
  event_id   text not null,
  layout_id  text not null,
  updated_at timestamptz not null default now(),
  primary key (market, event_id),
  foreign key (market, layout_id) references public.platform_layouts (market, layout_id) on delete cascade
);

-- The only way layouts are written. p_layout: { id, label, sections:
-- [[id, name, zone]] } as SK.layouts.toArg gives it (a 4th value, the short
-- name, is ignored: it is worked out here); the sections are trimmed and
-- sorted here and the sig taken here. p_venue_id: the venue of
-- the event the page shows, when the PC knows it (an unknown one is ignored).
-- -> { layout: new | changed | same, event: new | changed | same,
--      venue: set | kept | none, venue_id, sig }
--    venue  set: this call gave the layout its venue; kept: it had one
--           already (never moved); none: it has none
-- Refused (raised): not_member, bad_layout (market, event id, a layout id
-- not 1-40 letters, digits, ':' '_' '-', a label over 120, not 1-3000
-- sections, a section that is not [id, name, zone] or [id, name, zone,
-- short], an id not 1-20 digits or there twice, a name over 120, a zone
-- over 60).
create or replace function public.put_layout(p_market text, p_event_id text, p_layout jsonb, p_venue_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_mk text := coalesce(p_market, '');
  v_lid text := btrim(coalesce(p_layout ->> 'id', ''));
  v_label text := btrim(coalesce(p_layout ->> 'label', ''));
  v_in jsonb := p_layout -> 'sections';
  v_shape int; v_badid int; v_long int; v_twice int;
  v_secs jsonb; v_sig text; v_venue text; v_old record; v_cur text;
  v_layout text; v_event text; v_vset text;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if v_mk not in ('viagogo', 'stubhub') then raise exception 'bad_layout: market is viagogo or stubhub'; end if;
  if coalesce(p_event_id, '') !~ '^\d{5,}$' then raise exception 'bad_layout: event id missing or wrong'; end if;
  if v_lid !~ '^[A-Za-z0-9:_-]{1,40}$' then raise exception 'bad_layout: the layout id is 1-40 letters, digits, : _ or -'; end if;
  if char_length(v_label) > 120 then raise exception 'bad_layout: the label is too long (120 at most)'; end if;
  if jsonb_typeof(v_in) is distinct from 'array' then raise exception 'bad_layout: sections are a list'; end if;
  if jsonb_array_length(v_in) not between 1 and 3000 then raise exception 'bad_layout: 1 to 3000 sections'; end if;
  select count(*) filter (where jsonb_typeof(e) is distinct from 'array' or jsonb_array_length(e) > 4),
         count(*) filter (where btrim(coalesce(e ->> 0, '')) !~ '^\d{1,20}$'),
         count(*) filter (where char_length(btrim(coalesce(e ->> 1, ''))) > 120 or char_length(btrim(coalesce(e ->> 2, ''))) > 60),
         count(*) - count(distinct btrim(coalesce(e ->> 0, '')))
    into v_shape, v_badid, v_long, v_twice
    from jsonb_array_elements(v_in) e;
  if v_shape > 0 then raise exception 'bad_layout: a section is [id, name, zone] or [id, name, zone, short]'; end if;
  if v_badid > 0 then raise exception 'bad_layout: a section id is 1-20 digits'; end if;
  if v_long > 0 then raise exception 'bad_layout: a section name is 120 at most, a zone 60'; end if;
  if v_twice > 0 then raise exception 'bad_layout: a section id is there twice'; end if;
  select jsonb_agg(jsonb_build_array(x.id, x.name, x.zone, public.section_short(x.name)) order by length(x.id), x.id) into v_secs
    from (select btrim(e ->> 0) id, btrim(coalesce(e ->> 1, '')) as name, btrim(coalesce(e ->> 2, '')) zone
            from jsonb_array_elements(v_in) e) x;
  v_sig := md5(v_label || '|' || v_secs::text);
  select id into v_venue from public.venues where id = nullif(btrim(coalesce(p_venue_id, '')), '');
  -- two PCs on the same layout or event at once: one waits for the other
  perform pg_advisory_xact_lock(hashtext('layout:' || v_mk || ':' || v_lid));
  perform pg_advisory_xact_lock(hashtext('layoutev:' || v_mk || ':' || p_event_id));
  select venue_id, sig into v_old from public.platform_layouts where market = v_mk and layout_id = v_lid;
  if not found then
    insert into public.platform_layouts (market, layout_id, venue_id, label, sections, sig)
    values (v_mk, v_lid, v_venue, v_label, v_secs, v_sig);
    v_layout := 'new';
    v_vset := case when v_venue is null then 'none' else 'set' end;
  else
    v_layout := case when v_old.sig = v_sig then 'same' else 'changed' end;
    v_vset := case when v_old.venue_id is not null then 'kept' when v_venue is null then 'none' else 'set' end;
    if v_layout = 'changed' then
      update public.platform_layouts set label = v_label, sections = v_secs, sig = v_sig, updated_at = now(),
             venue_id = coalesce(venue_id, v_venue)
       where market = v_mk and layout_id = v_lid;
    elsif v_vset = 'set' then
      update public.platform_layouts set venue_id = v_venue where market = v_mk and layout_id = v_lid;
    end if;
  end if;
  select layout_id into v_cur from public.platform_event_layouts where market = v_mk and event_id = p_event_id;
  if not found then
    insert into public.platform_event_layouts (market, event_id, layout_id) values (v_mk, p_event_id, v_lid);
    v_event := 'new';
  elsif v_cur is distinct from v_lid then
    update public.platform_event_layouts set layout_id = v_lid, updated_at = now() where market = v_mk and event_id = p_event_id;
    v_event := 'changed';
  else
    v_event := 'same';
  end if;
  return jsonb_build_object('layout', v_layout, 'event', v_event, 'venue', v_vset,
    'venue_id', coalesce(v_old.venue_id, v_venue), 'sig', v_sig);
end $$;

-- Every stored layout gets its short names (docs/plans/sector-short-names.md
-- T4, S12), and its sig as put_layout takes it now: rerunning this file after
-- the rule changes (a new rename) brings every layout up to date. Its time is
-- left alone: nothing a PC sees changed.
update public.platform_layouts p
   set sections = x.secs, sig = md5(p.label || '|' || x.secs::text)
  from (select l.market, l.layout_id,
               (select jsonb_agg(jsonb_build_array(e ->> 0, coalesce(e ->> 1, ''), coalesce(e ->> 2, ''), public.section_short(e ->> 1)) order by o)
                  from jsonb_array_elements(l.sections) with ordinality s(e, o)) as secs
          from public.platform_layouts l
         where jsonb_typeof(l.sections) = 'array') x
 where p.market = x.market and p.layout_id = x.layout_id and x.secs is not null
   and (p.sections is distinct from x.secs or p.sig is distinct from md5(p.label || '|' || x.secs::text));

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

-- Your StubHub listings and sales read on stubhub.ie My listings / My sales
-- (docs/plans/stubhub.md phase 4): the StubHub event they are on. vg_event_id
-- keeps meaning viagogo (a StubHub listing typed in the app carries its lot's
-- viagogo event there). '' when not known (typed in the app, or viagogo's).
alter table public.listings add column if not exists sh_event_id text not null default '';
alter table public.sales add column if not exists sh_event_id text not null default '';

-- The team's prices: viagogo's, and StubHub's read on My listings (phase 4,
-- H8: the line says StubHub). One typed in the app (seen_by 'app') is no price
-- to compare with. market and sh_event_id went at the end.
create or replace view public.team_prices as
  select l.listing_id, l.user_id, l.event_key, l.sector_id, l.section, l.row_label, l.status,
         l.currency, l.price, l.tickets, l.seen_at,
         l.vg_event_id, l.title, l.event_when,
         l.market, l.sh_event_id
  from public.listings l
  where public.is_member() and (l.market = 'viagogo' or coalesce(l.seen_by, '') not in ('', 'app'));

--   page         the page of the PDF it came from (1 = first)
--   sector_text  the sector as printed ("TRIBUNA E206"); sector_id: the tracked event's
--   serial       the ticket number printed on it: one per person, never twice
--   price        its face value, in currency: its lot's (purchases.price), one for all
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
--   price       a lot's face value, one ticket, in its currency (one for all
--               its tickets; a lot from before the fees kept what a ticket cost,
--               fees in, which now counts as its face value with no fees)
--   fees        the order's fees (booking, service: all of them), the whole
--               lot, in its currency: what was paid over the face values. The
--               order's total paid = price x tickets + fees; the app and the
--               extension work fees out from the total typed (never below 0)
--   spent_all   a lot's total in lek, what the bank took, fees included; its
--               tickets share it evenly (null: not known, worked out from the
--               total paid at the rate of the day it was bought)
--   spent_auto  true: filled at the rate of the day it was bought, and filled
--               again when the lot changes; false: typed (as charged), never
--               changed on its own
alter table public.purchases add column if not exists spent_all  numeric;
alter table public.purchases add column if not exists spent_auto boolean not null default true;
alter table public.purchases add column if not exists fees numeric not null default 0;
do $$ begin
  alter table public.purchases add constraint purchases_fees_check check (fees >= 0);
exception when duplicate_object then null; end $$;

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
    status_pin  in ('awaiting_tickets', 'ready', 'listed', 'reserved', 'sold', 'awaiting_payout', 'paid_out', 'to_pass_on', 'done', 'sold_elsewhere', 'unsold') and
    pinned_over in ('awaiting_tickets', 'ready', 'listed', 'reserved', 'sold', 'awaiting_payout', 'paid_out', 'to_pass_on', 'done', 'sold_elsewhere', 'unsold')));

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
  /* selling for someone (2026-12-05): a lot or a ticket marked as someone
   * else's is not shared; a share splits everything its own way */
  if exists (select 1 from public.purchases where id = p_purchase and (for_user is not null or for_name <> ''))
     or exists (select 1 from public.tickets where id = any(v_ids) and (for_name <> '' or (for_user is not null and for_user <> user_id))) then
    raise exception 'share_marked: it is marked as someone else''s: tickets sold for someone are not shared';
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
             where t.share_id is not null and public.share_has(t.share_id, auth.uid()))), '[]'::jsonb)) as assigned,
         /* the order's fees: they are shared with the tickets, like the face value */
         p.fees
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

-- ============================================== events and venues (2026-12-04)
-- docs/plans/events-venues.md, phase 1. An event no longer needs a ticket
-- site: anyone on the team can make one by hand (key 'ev:…'), at a venue from
-- the team's venues table, and buy tickets for it wherever they were sold.
-- A ticket-site event keeps its key ('ebileta:2153') and gets the same new
-- fields. Requests and seat scans stay on ticket-site events only.
-- Extension 7.15.0 and the app read all of it; an older extension must not
-- meet an event with no site, so 7.15.0 is required before the first one.

-- Every venue is checked and tidied here, so the extension and the app get
-- the same answers (bad_venue: …, venue_taken: …).
create or replace function public.check_venue() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_s jsonb; v_code text; v_name text; v_stand text; v_keys text[] := '{}'; v_out jsonb := '[]'::jsonb;
  v_alias text; v_aliases text[] := '{}'; v_akeys text[] := '{}'; v_other record;
begin
  new.name := btrim(coalesce(new.name, ''));
  if new.name = '' then raise exception 'bad_venue: a venue needs a name'; end if;
  if char_length(new.name) > 120 then raise exception 'bad_venue: the name is too long (120 at most)'; end if;
  new.city := btrim(coalesce(new.city, ''));
  new.country := upper(btrim(coalesce(new.country, '')));
  if new.country <> '' and new.country !~ '^[A-Z]{2}$' then
    raise exception 'bad_venue: the country is a two-letter code (AL, XK, DE…)';
  end if;
  new.tz := btrim(coalesce(new.tz, ''));
  if tg_op = 'INSERT' or new.tz is distinct from old.tz then
    if not exists (select 1 from pg_timezone_names where name = new.tz) then
      raise exception 'bad_venue: % is not a time zone (Europe/Tirane, Europe/Berlin…)', new.tz;
    end if;
  end if;
  new.kind := coalesce(nullif(btrim(new.kind), ''), 'other');
  if new.kind not in ('stadium', 'arena', 'theatre', 'club', 'other') then
    raise exception 'bad_venue: unknown venue type %', new.kind;
  end if;
  if new.capacity is not null and new.capacity <= 0 then raise exception 'bad_venue: the capacity must be above 0'; end if;
  -- other spellings: trimmed, empty and repeated ones dropped
  foreach v_alias in array coalesce(new.aliases, '{}') loop
    v_alias := btrim(coalesce(v_alias, ''));
    if v_alias = '' or public.norm_key(v_alias) = any(v_akeys) then continue; end if;
    v_akeys := v_akeys || public.norm_key(v_alias);
    v_aliases := v_aliases || v_alias;
  end loop;
  new.aliases := v_aliases;
  new.map_id := btrim(coalesce(new.map_id, ''));
  -- sections: [{ code, name, stand? }], codes unique once folded. stand: the
  -- tribune a sector belongs to (docs/plans/listing-scans.md D6, D26), free text;
  -- '' is the same as none and is left out
  if jsonb_typeof(new.sections) is distinct from 'array' then raise exception 'bad_venue: sections must be a list'; end if;
  if jsonb_array_length(new.sections) > 2000 then raise exception 'bad_venue: too many sections (2000 at most)'; end if;
  for v_s in select value from jsonb_array_elements(new.sections) loop
    if jsonb_typeof(v_s) = 'string' then v_s := jsonb_build_object('code', v_s #>> '{}'); end if;
    if jsonb_typeof(v_s) is distinct from 'object' then raise exception 'bad_venue: a section is { code, name }'; end if;
    v_code := btrim(coalesce(v_s ->> 'code', ''));
    v_name := btrim(coalesce(v_s ->> 'name', ''));
    v_stand := btrim(coalesce(v_s ->> 'stand', ''));
    if v_code = '' or public.norm_key(v_code) = '' then raise exception 'bad_venue: every section needs a code'; end if;
    if char_length(v_code) > 40 or char_length(v_name) > 80 then raise exception 'bad_venue: section % is too long', v_code; end if;
    if char_length(v_stand) > 40 then raise exception 'bad_venue: the stand of section % is too long (40 at most)', v_code; end if;
    if public.norm_key(v_code) = any(v_keys) then raise exception 'bad_venue: section % is there twice', v_code; end if;
    v_keys := v_keys || public.norm_key(v_code);
    v_out := v_out || jsonb_build_array(jsonb_build_object('code', v_code, 'name', v_name)
      || case when v_stand = '' then '{}'::jsonb else jsonb_build_object('stand', v_stand) end);
  end loop;
  new.sections := v_out;
  new.notes := btrim(coalesce(new.notes, ''));
  if char_length(new.notes) > 2000 then raise exception 'bad_venue: the notes are too long (2000 at most)'; end if;
  -- the same name in the same city: one venue
  select id, name, city into v_other from public.venues
   where id <> new.id and lower(btrim(name)) = lower(new.name) and lower(btrim(city)) = lower(new.city) limit 1;
  if found then
    raise exception 'venue_taken: % % is already a venue', v_other.name, case when v_other.city <> '' then 'in ' || v_other.city else '(no city)' end;
  end if;
  return new;
end $$;

drop trigger if exists venues_check on public.venues;
create trigger venues_check before insert or update on public.venues
  for each row execute function public.check_venue();

-- the venue a site's text names: by name or another spelling, folded; equal
-- first, then one the text contains (4 letters at least, the longest wins).
-- SK.events.matchVenue is the same rule.
create or replace function public.match_venue(p_text text) returns text
language sql stable set search_path = public as $$
  with t as (select public.norm_key(p_text) as k),
  c as (select v.id, public.norm_key(n) as nk from public.venues v cross join lateral unnest(array[v.name] || v.aliases) n)
  select c.id from c, t
   where t.k <> '' and c.nk <> '' and (c.nk = t.k or (length(c.nk) >= 4 and position(c.nk in t.k) > 0))
   order by (c.nk = t.k) desc, length(c.nk) desc, c.id
   limit 1
$$;

-- ---------------------------------------------------------------- events
-- site and site_id: both set (a ticket-site event) or both null (hand-made)
alter table public.events alter column site drop not null;
alter table public.events alter column site_id drop not null;
do $$ begin
  alter table public.events add constraint events_site_pair check ((site is null) = (site_id is null));
exception when duplicate_object then null; end $$;
create unique index if not exists events_site on public.events (site, site_id) where site is not null;
--   venue_id      the venue (venues), which gives the time zone
--   kind          football | basketball | sport | concert | festival | theatre | other
--   details       the type's fields: home, away, competition (sports), artist,
--                 tour (concert), lineup (festival)
--   title_auto    the title is built from those fields (SK.events.titleOf)
--   starts_on     the local day at the venue; starts_time: its local time, null = TBA
--   status        scheduled | postponed | cancelled
--   links         [{ market: 'viagogo' | 'stubhub', id, url }]: where it is sold on
--   ticket_url    the page the tickets are first sold on (Ticketmaster, a club's shop…)
--   face_currency what the face value is printed in: a new lot's currency
alter table public.events add column if not exists venue_id      text references public.venues (id) on delete restrict;
alter table public.events add column if not exists kind          text not null default 'other';
alter table public.events add column if not exists details       jsonb not null default '{}'::jsonb;
alter table public.events add column if not exists title_auto    boolean not null default false;
alter table public.events add column if not exists starts_on     date;
alter table public.events add column if not exists starts_time   time;
alter table public.events add column if not exists status        text not null default 'scheduled';
alter table public.events add column if not exists links         jsonb not null default '[]'::jsonb;
alter table public.events add column if not exists ticket_url    text not null default '';
alter table public.events add column if not exists face_currency text not null default '';
alter table public.events add column if not exists notes         text not null default '';
-- image_url: the event's picture (2026-12-23), any picture's address on the
-- web, shown as it is in the app's Events grid and on its page (never copied);
-- '' = the type's own art. Anyone on the team sets it.
alter table public.events add column if not exists image_url     text not null default '';
-- The Stage (docs/plans/listing-score.md, 7) is worked out, never stored;
-- only "Passed", set by hand for the whole team, is kept, as a pin over the
-- stage the team saw then (listed or review): it holds while that stays.
--   stage_pin    null or 'passed'
--   pinned_over  the team's stage when it was set: 'listed' or 'review'
alter table public.events add column if not exists stage_pin     text;
alter table public.events add column if not exists pinned_over   text;
alter table public.events drop constraint if exists events_stage_pin_check;
alter table public.events add constraint events_stage_pin_check check (
  (stage_pin is null and pinned_over is null) or
  (stage_pin = 'passed' and pinned_over is not null and pinned_over in ('listed', 'review') and site is null));
create index if not exists events_links on public.events using gin (links jsonb_path_ops);
create index if not exists events_venue on public.events (venue_id);
-- one event per venue, day and time; no time = the day's one "TBA" slot;
-- cancelled ones do not count (check_event says which event is there first)
create unique index if not exists events_slot on public.events
  (venue_id, starts_on, coalesce(starts_time::text, 'tba'))
  where venue_id is not null and starts_on is not null and status <> 'cancelled';

-- Every event is checked and tidied here (bad_event: …, bad_link: …,
-- link_taken: …, slot_taken: …), so both clients show the same words.
-- The links follow SK.events.parseLink; a viagogo event number is read as
-- SK.lastSales.eventIdFrom reads it.
create or replace function public.check_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_fields text[]; v_k text; v_v jsonb; v_details jsonb := '{}'::jsonb;
  v_l jsonb; v_links jsonb := '[]'::jsonb; v_market text; v_id text; v_url text; v_host text;
  v_other record;
begin
  if (new.site is null) <> (new.site_id is null) then raise exception 'bad_event: a ticket site needs its event number'; end if;
  new.kind := coalesce(nullif(btrim(new.kind), ''), 'other');
  if new.kind not in ('football', 'basketball', 'sport', 'concert', 'festival', 'theatre', 'other') then
    raise exception 'bad_event: unknown event type %', new.kind;
  end if;
  new.status := coalesce(nullif(btrim(new.status), ''), 'scheduled');
  if new.status not in ('scheduled', 'postponed', 'cancelled') then
    raise exception 'bad_event: unknown status %', new.status;
  end if;
  -- the type's own fields: strings of 120 at most; a field of another type
  -- (left over from a change of type) is dropped, and so is an empty one
  v_fields := case when new.kind in ('football', 'basketball', 'sport') then array['home', 'away', 'competition']
                   when new.kind = 'concert' then array['artist', 'tour']
                   when new.kind = 'festival' then array['lineup']
                   else '{}'::text[] end;
  if jsonb_typeof(coalesce(new.details, '{}'::jsonb)) is distinct from 'object' then raise exception 'bad_event: details must be an object'; end if;
  for v_k, v_v in select key, value from jsonb_each(coalesce(new.details, '{}'::jsonb)) loop
    if not (v_k = any(v_fields)) or jsonb_typeof(v_v) = 'null' then continue; end if;
    if jsonb_typeof(v_v) is distinct from 'string' then raise exception 'bad_event: % must be text', v_k; end if;
    if char_length(btrim(v_v #>> '{}')) > 120 then raise exception 'bad_event: % is too long (120 at most)', v_k; end if;
    if btrim(v_v #>> '{}') = '' then continue; end if;
    v_details := v_details || jsonb_build_object(v_k, btrim(v_v #>> '{}'));
  end loop;
  new.details := v_details;
  new.title := btrim(coalesce(new.title, ''));
  if new.site is null then
    if new.title = '' then raise exception 'bad_event: a hand-made event needs a title'; end if;
    if new.starts_on is null then raise exception 'bad_event: a hand-made event needs its date'; end if;
    if new.venue_id is null then raise exception 'bad_event: a hand-made event needs its venue'; end if;
  end if;
  new.ticket_url := btrim(coalesce(new.ticket_url, ''));
  if new.ticket_url <> '' and new.ticket_url !~* '^https?://[^\s/]+\.[^\s]*$' then
    raise exception 'bad_event: the original ticket link must be a web address';
  end if;
  if char_length(new.ticket_url) > 500 then raise exception 'bad_event: the original ticket link is too long'; end if;
  new.face_currency := upper(btrim(coalesce(new.face_currency, '')));
  if new.face_currency <> '' and new.face_currency !~ '^[A-Z]{3}$' then
    raise exception 'bad_event: the face-value currency is a three-letter code (EUR, ALL…)';
  end if;
  new.notes := btrim(coalesce(new.notes, ''));
  if char_length(new.notes) > 2000 then raise exception 'bad_event: the notes are too long (2000 at most)'; end if;
  -- the picture: a web address (SK.events.imageCheck); one that does not load still saves
  new.image_url := btrim(coalesce(new.image_url, ''));
  if new.image_url <> '' and new.image_url !~* '^https?://[^\s/]+\.[^\s]*$' then
    raise exception 'bad_event: the image link must be a web address';
  end if;
  if char_length(new.image_url) > 2000 then raise exception 'bad_event: the image link is too long (2000 at most)'; end if;

  -- links: a list of at most 20 { market, id, url }, tidied
  if jsonb_typeof(coalesce(new.links, '[]'::jsonb)) is distinct from 'array' then raise exception 'bad_link: links must be a list'; end if;
  if jsonb_array_length(coalesce(new.links, '[]'::jsonb)) > 20 then raise exception 'bad_link: 20 links at most'; end if;
  for v_l in select value from jsonb_array_elements(coalesce(new.links, '[]'::jsonb)) loop
    if jsonb_typeof(v_l) is distinct from 'object' then raise exception 'bad_link: a link is { market, id, url }'; end if;
    v_market := lower(btrim(coalesce(v_l ->> 'market', '')));
    v_url := btrim(coalesce(v_l ->> 'url', ''));
    v_id := btrim(coalesce(v_l ->> 'id', ''));
    v_host := '';
    if v_url <> '' then
      v_host := lower(coalesce((regexp_match(v_url, '^https://([^/?#:@\s]+)(?::\d+)?(?:[/?#]|$)', 'i'))[1], ''));
      if v_host = '' then raise exception 'bad_link: % is not an https:// link', v_url; end if;
      if v_market = '' then
        v_market := case when v_host ~ '(^|\.)viagogo\.[a-z]{2,3}(\.[a-z]{2})?$' then 'viagogo'
                         when v_host ~ '(^|\.)stubhub\.[a-z]{2,3}(\.[a-z]{2})?$' then 'stubhub' else '' end;
      end if;
    end if;
    if v_market not in ('viagogo', 'stubhub') then raise exception 'bad_link: only viagogo and StubHub event links'; end if;
    if v_url <> '' and v_host !~ ('(^|\.)' || v_market || '\.[a-z]{2,3}(\.[a-z]{2})?$') then
      raise exception 'bad_link: % is not a % page', v_url, case when v_market = 'viagogo' then 'viagogo' else 'StubHub' end;
    end if;
    if v_market = 'viagogo' then
      v_id := coalesce((regexp_match(v_url, '/E-(\d{5,})', 'i'))[1], (regexp_match(v_url, '[?&]EventID=(\d{5,})', 'i'))[1],
                       case when v_id ~ '^\d{5,}$' then v_id end);
      if v_id is null then raise exception 'bad_link: no viagogo event number in %', coalesce(nullif(v_url, ''), 'that link'); end if;
    else
      v_id := coalesce((regexp_match(v_url, '/event/(\d+)', 'i'))[1], case when v_id ~ '^\d+$' then v_id end, '');
    end if;
    if char_length(v_url) > 500 then raise exception 'bad_link: that link is too long'; end if;
    -- the same link twice on one event: kept once
    if v_id <> '' and v_links @> jsonb_build_array(jsonb_build_object('market', v_market, 'id', v_id)) then continue; end if;
    if v_id = '' and v_links @> jsonb_build_array(jsonb_build_object('market', v_market, 'url', v_url)) then continue; end if;
    v_links := v_links || jsonb_build_array(jsonb_build_object('market', v_market, 'id', v_id, 'url', v_url));
  end loop;
  new.links := v_links;

  -- a viagogo event (or a StubHub one with its number) belongs to one event
  if jsonb_array_length(new.links) > 0 and (tg_op = 'INSERT' or new.links is distinct from old.links) then
    perform pg_advisory_xact_lock(hashtext('event-links'));
    for v_l in select value from jsonb_array_elements(new.links) loop
      if v_l ->> 'id' = '' then continue; end if;
      select e.num, e.title into v_other from public.events e
       where e.key <> new.key and e.links @> jsonb_build_array(jsonb_build_object('market', v_l ->> 'market', 'id', v_l ->> 'id'))
       limit 1;
      if found then
        raise exception 'link_taken: % event % is already on #% %',
          case when v_l ->> 'market' = 'viagogo' then 'viagogo' else 'StubHub' end, v_l ->> 'id', v_other.num, v_other.title;
      end if;
    end loop;
  end if;

  -- one event per venue, day and time (events_slot), said in words
  if new.venue_id is not null and new.starts_on is not null and new.status <> 'cancelled'
     and (tg_op = 'INSERT' or row(new.venue_id, new.starts_on, new.starts_time, new.status)
                              is distinct from row(old.venue_id, old.starts_on, old.starts_time, old.status)) then
    perform pg_advisory_xact_lock(hashtext('event-slots'));
    select e.num, e.title into v_other from public.events e
     where e.key <> new.key and e.venue_id = new.venue_id and e.starts_on = new.starts_on
       and coalesce(e.starts_time::text, 'tba') = coalesce(new.starts_time::text, 'tba') and e.status <> 'cancelled'
     limit 1;
    if found then
      raise exception 'slot_taken: #% % is already at this venue on that day%', v_other.num, v_other.title,
        case when new.starts_time is null then ' with no time set (give one of them a time)' else ' and time' end;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists events_check on public.events;
create trigger events_check before insert or update on public.events
  for each row execute function public.check_event();

-- Requests only on an event with a ticket site: nothing else can be scanned.
create or replace function public.check_request_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.events e where e.key = new.event_key and e.site is null) then
    raise exception 'no_site: this event has no ticket site to scan';
  end if;
  return new;
end $$;

drop trigger if exists requests_event_check on public.requests;
create trigger requests_event_check before insert or update of event_key on public.requests
  for each row execute function public.check_request_event();

-- Lots never go with their event: an event with lots cannot be deleted, even
-- by an older build (it was on delete cascade before 2026-12-04).
do $$ begin
  if exists (select 1 from pg_constraint where conname = 'purchases_event_key_fkey' and confdeltype <> 'r') then
    alter table public.purchases drop constraint purchases_event_key_fkey;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchases_event_key_fkey') then
    alter table public.purchases add constraint purchases_event_key_fkey
      foreign key (event_key) references public.events (key) on delete restrict;
  end if;
end $$;

-- "Bought on": the seller of a lot (SK.events.SELLERS: ticketmaster, eventim,
-- axs, seetickets, ebileta, efinity, posttick, official) or the name typed
-- for Other. Checked in core; the database only caps the length.
alter table public.purchases add column if not exists bought_from text not null default '';
do $$ begin
  alter table public.purchases add constraint purchases_bought_from_len check (char_length(bought_from) <= 60);
exception when duplicate_object then null; end $$;

-- Deleting an event (4.3 of the plan): only when nobody on the team has an
-- open request, a lot, a listing or a sale on it. Otherwise it says what is
-- there, and whose, so the person can archive it instead. Done requests,
-- scans, health and the price list go with it; viagogo scans and last sales
-- stay, unlinked. -> { deleted: true }
--   | { deleted: false, reason: 'in_use', counts: { requests, lots, listings, sales }, by: [names] }
--   | { deleted: false, reason: 'gone' }
create or replace function public.delete_event(p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_req int; v_lots int; v_lst int; v_sal int; v_by jsonb;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  perform 1 from public.events where key = p_key for update;
  if not found then return jsonb_build_object('deleted', false, 'reason', 'gone'); end if;
  select count(*) into v_req from public.requests where event_key = p_key and not done;
  select count(*) into v_lots from public.purchases where event_key = p_key;
  select count(*) into v_lst from public.listings where event_key = p_key;
  select count(*) into v_sal from public.sales where event_key = p_key;
  if v_req + v_lots + v_lst + v_sal > 0 then
    select coalesce(jsonb_agg(distinct coalesce(nullif(p.display_name, ''), 'someone')), '[]'::jsonb) into v_by
      from (select user_id from public.requests where event_key = p_key and not done
            union select user_id from public.purchases where event_key = p_key
            union select user_id from public.listings where event_key = p_key
            union select user_id from public.sales where event_key = p_key) u
      left join public.profiles p on p.user_id = u.user_id;
    return jsonb_build_object('deleted', false, 'reason', 'in_use',
      'counts', jsonb_build_object('requests', v_req, 'lots', v_lots, 'listings', v_lst, 'sales', v_sal), 'by', v_by);
  end if;
  delete from public.events where key = p_key;
  return jsonb_build_object('deleted', true);
end $$;

-- ============================ viagogo links pair exactly (2026-12-04, phase 2)
-- docs/plans/events-venues.md section 5. A viagogo event belongs to the one
-- event whose links hold it (check_event keeps it to one): its listings,
-- sales, last sales and stored scans go there, with no guessing. Guessing is
-- left for viagogo events no event links to.

-- the viagogo event numbers of a list of links
create or replace function public.vg_ids_of(p_links jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(distinct l ->> 'id'), '{}'::text[])
    from jsonb_array_elements(case when jsonb_typeof(p_links) = 'array' then p_links else '[]'::jsonb end) l
   where l ->> 'market' = 'viagogo' and coalesce(l ->> 'id', '') ~ '^\d{5,}$'
$$;

-- the event a viagogo event belongs to, or null
create or replace function public.event_of_vg(p_vg text) returns text
language sql stable security definer set search_path = public as $$
  select e.key from public.events e
   where coalesce(p_vg, '') ~ '^\d{5,}$'
     and e.links @> jsonb_build_array(jsonb_build_object('market', 'viagogo', 'id', p_vg))
   limit 1
$$;

-- the StubHub event numbers of a list of links
create or replace function public.sh_ids_of(p_links jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(distinct l ->> 'id'), '{}'::text[])
    from jsonb_array_elements(case when jsonb_typeof(p_links) = 'array' then p_links else '[]'::jsonb end) l
   where l ->> 'market' = 'stubhub' and coalesce(l ->> 'id', '') ~ '^\d{5,}$'
$$;

-- the event a platform's event belongs to (its links hold the number), or null
create or replace function public.event_of_market(p_market text, p_id text) returns text
language sql stable security definer set search_path = public as $$
  select e.key from public.events e
   where p_market in ('viagogo', 'stubhub') and coalesce(p_id, '') ~ '^\d{5,}$'
     and e.links @> jsonb_build_array(jsonb_build_object('market', p_market, 'id', p_id))
   limit 1
$$;

-- Passed (events.stage_pin) drops when a team viagogo listing on the event
-- appears or goes (docs/plans/listing-score.md 7): a live one written, one
-- turning live or not live (sold out, deactivated), a live one deleted or
-- moved from one event to another (both). A price change is neither. On the event itself or one of its viagogo events.
-- StubHub listings are their owner's alone, so they never touch it. The
-- listing write never fails because of it.
create or replace function public.listing_drops_pin() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_was boolean := false; v_is boolean := false;
  v_old text[] := '{}'::text[]; v_new text[] := '{}'::text[];
  v_keys text[];
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_was := old.market = 'viagogo' and coalesce(nullif(old.status, ''), 'active') ~* '^(active|pending|live)';
    v_old := array_remove(array[old.event_key, public.event_of_vg(old.vg_event_id)], null);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_is := new.market = 'viagogo' and coalesce(nullif(new.status, ''), 'active') ~* '^(active|pending|live)';
    v_new := array_remove(array[new.event_key, public.event_of_vg(new.vg_event_id)], null);
  end if;
  v_keys := v_old || v_new;
  if v_was is distinct from v_is or (v_was and v_is and not (v_old @> v_new and v_new @> v_old)) then
    begin
      update public.events set stage_pin = null, pinned_over = null
       where stage_pin is not null and key = any(v_keys);
    exception when others then null;
    end;
  end if;
  return null;
end $$;
drop trigger if exists listings_drop_pin on public.listings;
create trigger listings_drop_pin after insert or update of status, market, event_key, vg_event_id or delete on public.listings
  for each row execute function public.listing_drops_pin();

-- The sector of an event a section's text names, folded ("e 106" = E106):
-- a ticket site's sectors, or a hand-made event's venue sections (the code is
-- the id); else, when none is, the one its short name is ("Floor General
-- Admission" = GA, "Section 101" = 101: section_short,
-- docs/plans/sector-short-names.md T5). null when none does.
create or replace function public.sector_of_text(p_key text, p_text text) returns text
language sql stable security definer set search_path = public as $$
  with s as (
    select coalesce(x ->> 'id', x ->> 'code') as id, public.norm_key(x ->> 'code') as k
      from public.events e, jsonb_array_elements(case when jsonb_typeof(e.sectors) = 'array' then e.sectors else '[]'::jsonb end) x
     where e.key = p_key and e.site is not null
    union all
    select x ->> 'code', public.norm_key(x ->> 'code')
      from public.events e join public.venues v on v.id = e.venue_id, jsonb_array_elements(v.sections) x
     where e.key = p_key and e.site is null
  ),
  t as (select public.norm_key(p_text) as k, public.norm_key(public.section_short(p_text)) as short)
  select id from (
    select s.id, 1 as pass from s, t where t.k <> '' and s.k = t.k
    union all
    select s.id, 2 from s, t where t.short <> '' and t.short <> t.k and s.k = t.short
  ) hit
  order by pass
  limit 1
$$;

-- What carries an event's viagogo events but is elsewhere, and moving it onto
-- the event (2.7 of the plan: "Link and save"). Everyone's lots, listings and
-- sales, the team's last sales and stored scans and days, whose viagogo event
-- is one of the event's and whose event is another one or none; plus the
-- caller's own lots in p_purchases (a group with only a typed title).
-- A listing a request on another event holds stays with its request, and so
-- do its sales: the request decides first (bg/events.js matchListing).
--   p_ids     the viagogo numbers to look for, for a dry run before the event
--             is saved (its links as the form has them); null = its links
--   p_sh_ids  the same for StubHub numbers (docs/plans/stubhub.md phase 2:
--             StubHub scans and days move too; phase 4: and the StubHub
--             listings and sales read on My listings / My sales, sh_event_id)
--   p_apply   move them, in one step: the event's own links decide then
--             (p_ids is not used). A lot's sector comes from its section text
--             (kept), its request is dropped (it was another event's);
--             a listing's, sale's or last sale's sector is read again.
-- -> { mine: { lots, listings, sales }, team: { lots, listings, sales },
--      market: { lastSales, scans, days }, from: [{ key, num, title, n }], total, applied }
drop function if exists public.link_event_items(text, boolean, text[], text[]);
create or replace function public.link_event_items(p_key text, p_apply boolean default false,
  p_purchases text[] default '{}', p_ids text[] default null, p_sh_ids text[] default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_ids text[]; v_sh text[]; v_buy text[] := coalesce(p_purchases, '{}'::text[]);
        v_out jsonb; v_lots text[];
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if p_apply then
    select public.vg_ids_of(links), public.sh_ids_of(links) into v_ids, v_sh from public.events where key = p_key for update;
    if not found then raise exception 'bad_event: that event no longer exists'; end if;
  else
    if p_ids is not null then
      select coalesce(array_agg(distinct x), '{}'::text[]) into v_ids from unnest(p_ids) x where x ~ '^\d{5,}$';
    else
      select public.vg_ids_of(links) into v_ids from public.events where key = p_key;
    end if;
    if p_sh_ids is not null then
      select coalesce(array_agg(distinct x), '{}'::text[]) into v_sh from unnest(p_sh_ids) x where x ~ '^\d{5,}$';
    elsif p_ids is not null then
      v_sh := '{}'::text[];  -- an older caller's dry run: its viagogo numbers alone
    else
      select public.sh_ids_of(links) into v_sh from public.events where key = p_key;
    end if;
  end if;
  v_ids := coalesce(v_ids, '{}'::text[]);
  v_sh := coalesce(v_sh, '{}'::text[]);
  p_key := coalesce(p_key, '');

  with held as (
    select r.listing from public.requests r where r.listing <> '' and r.event_key <> p_key
  ), items as (
    select 'lot' as kind, p.user_id, p.event_key from public.purchases p
     where (p.event_key is null or p.event_key <> p_key)
       and (p.vg_event_id = any(v_ids) or (p.id = any(v_buy) and p.user_id = v_me))
    union all
    select 'listing', l.user_id, l.event_key from public.listings l
     where (l.vg_event_id = any(v_ids) or (l.market = 'stubhub' and l.sh_event_id = any(v_sh)))
       and (l.event_key is null or l.event_key <> p_key)
       and l.listing_id not in (select listing from held)
    union all
    select 'sale', s.user_id, s.event_key from public.sales s
     where (s.vg_event_id = any(v_ids) or (s.market = 'stubhub' and s.sh_event_id = any(v_sh)))
       and (s.event_key is null or s.event_key <> p_key)
       and coalesce(s.listing_id, '') not in (select listing from held)
    union all
    select 'lastSale', null, x.event_key from public.vg_last_sales x
     where x.vg_event_id = any(v_ids) and (x.event_key is null or x.event_key <> p_key)
    union all
    select 'scan', null, x.event_key from public.vg_scans x
     where ((x.market = 'viagogo' and x.vg_event_id = any(v_ids)) or (x.market = 'stubhub' and x.vg_event_id = any(v_sh)))
       and (x.event_key is null or x.event_key <> p_key)
    union all
    select 'day', null, x.event_key from public.vg_scan_days x
     where ((x.market = 'viagogo' and x.vg_event_id = any(v_ids)) or (x.market = 'stubhub' and x.vg_event_id = any(v_sh)))
       and (x.event_key is null or x.event_key <> p_key)
  )
  select jsonb_build_object(
    'mine', jsonb_build_object(
      'lots', count(*) filter (where kind = 'lot' and user_id = v_me),
      'listings', count(*) filter (where kind = 'listing' and user_id = v_me),
      'sales', count(*) filter (where kind = 'sale' and user_id = v_me)),
    'team', jsonb_build_object(
      'lots', count(*) filter (where kind = 'lot' and user_id is distinct from v_me),
      'listings', count(*) filter (where kind = 'listing' and user_id is distinct from v_me),
      'sales', count(*) filter (where kind = 'sale' and user_id is distinct from v_me)),
    'market', jsonb_build_object(
      'lastSales', count(*) filter (where kind = 'lastSale'),
      'scans', count(*) filter (where kind = 'scan'),
      'days', count(*) filter (where kind = 'day')),
    'from', coalesce((select jsonb_agg(jsonb_build_object('key', f.event_key, 'num', e.num, 'title', e.title, 'n', f.n) order by e.num nulls last, f.event_key)
                        from (select event_key, count(*) as n from items where event_key is not null group by event_key) f
                        left join public.events e on e.key = f.event_key), '[]'::jsonb),
    'total', count(*),
    'applied', p_apply)
  into v_out from items;

  if not p_apply then return v_out; end if;

  with moved as (
    update public.purchases p
       set event_key = p_key, request_id = null, sector_id = public.sector_of_text(p_key, p.section)
     where (p.event_key is null or p.event_key <> p_key)
       and (p.vg_event_id = any(v_ids) or (p.id = any(v_buy) and p.user_id = v_me))
    returning p.id)
  select coalesce(array_agg(id), '{}'::text[]) into v_lots from moved;
  -- their tickets: the sector their own text names, else the lot's
  update public.tickets t
     set sector_id = coalesce(public.sector_of_text(p_key, nullif(t.sector_text, '')), p.sector_id)
    from public.purchases p
   where p.id = t.purchase_id and p.id = any(v_lots);
  update public.listings l set event_key = p_key, sector_id = null
   where (l.vg_event_id = any(v_ids) or (l.market = 'stubhub' and l.sh_event_id = any(v_sh)))
     and (l.event_key is null or l.event_key <> p_key)
     and l.listing_id not in (select r.listing from public.requests r where r.listing <> '' and r.event_key <> p_key);
  update public.sales s set event_key = p_key, sector_id = null
   where (s.vg_event_id = any(v_ids) or (s.market = 'stubhub' and s.sh_event_id = any(v_sh)))
     and (s.event_key is null or s.event_key <> p_key)
     and coalesce(s.listing_id, '') not in (select r.listing from public.requests r where r.listing <> '' and r.event_key <> p_key);
  update public.vg_last_sales x set event_key = p_key, sector_id = null
   where x.vg_event_id = any(v_ids) and (x.event_key is null or x.event_key <> p_key);
  update public.vg_scans x set event_key = p_key
   where ((x.market = 'viagogo' and x.vg_event_id = any(v_ids)) or (x.market = 'stubhub' and x.vg_event_id = any(v_sh)))
     and (x.event_key is null or x.event_key <> p_key);
  update public.vg_scan_days x set event_key = p_key
   where ((x.market = 'viagogo' and x.vg_event_id = any(v_ids)) or (x.market = 'stubhub' and x.vg_event_id = any(v_sh)))
     and (x.event_key is null or x.event_key <> p_key);
  return v_out;
end $$;

-- ================ a ticket site on a hand-made event (2026-12-05, phase 3)
-- docs/plans/events-venues.md section 6. A hand-made event (p_from: no site)
-- is merged into a ticket-site event a PC has added (p_into): the site
-- event's key stays, so every page of the site still finds it; the hand-made
-- row goes. In one step:
--   1. what the site event lacks comes from the hand-made one: the venue, the
--      type and its fields, the local day and time (together), the status
--      (while the site event's is still 'scheduled'), the original ticket
--      link and the face-value currency; the notes and the links are put
--      together (the hand-made row goes first, so no link is "taken"). The
--      title stays the site's.
--   2. everyone's lots (and their tickets), listings, sales, the price list,
--      last sales, stored scans and days, and alerts move onto it; so do each
--      one's "archived" mark (profiles.settings.archivedEvents) and the team's
--      buy limit for the event (team_settings eventBuyLimits). Each one's
--      Features (event_features) move too: on both events, the ticks are put
--      together and the lower number is kept.
--   3. a sector that was one of the venue's section codes becomes the site
--      event's sector with the same folded code (sector_of_text), else the
--      one its text names, else none; the text is kept. A price whose sector
--      has no match, or that the site event already has, is dropped.
--   4. the number people know: the site event takes the hand-made event's
--      #number when it has no requests, lots, listings or sales of its own.
--      The two numbers swap in event_numbers, so neither is given out again.
--   5. the hand-made event is deleted.
-- p_dry: say what it would do, change nothing (the question before Merge):
--   { merged: false, dry: true, key, num: the number it would show, own: the
--     site event has things of its own, counts: { lots, listings, sales } }
-- -> { merged: true, key, num, moved: { lots, listings, sales } }
--  | { merged: false, reason: 'gone' | 'same' | 'not_hand_made' | 'no_site' }
create or replace function public.merge_into_site_event(p_from text, p_into text, p_dry boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.events; t public.events; v_own boolean; v_num int; v_lots text[];
        v_listings int; v_sales int; v_notes text;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if p_from is not distinct from p_into then return jsonb_build_object('merged', false, 'reason', 'same'); end if;
  -- both locked, in key order: two merges at once never wait on each other in a circle
  perform 1 from public.events where key in (p_from, p_into) order by key for update;
  select * into f from public.events where key = p_from;
  if not found then return jsonb_build_object('merged', false, 'reason', 'gone'); end if;
  select * into t from public.events where key = p_into;
  if not found then return jsonb_build_object('merged', false, 'reason', 'gone'); end if;
  if f.site is not null then return jsonb_build_object('merged', false, 'reason', 'not_hand_made'); end if;
  if t.site is null then return jsonb_build_object('merged', false, 'reason', 'no_site'); end if;
  v_own := exists (select 1 from public.requests where event_key = p_into)
        or exists (select 1 from public.purchases where event_key = p_into)
        or exists (select 1 from public.listings where event_key = p_into)
        or exists (select 1 from public.sales where event_key = p_into);
  if p_dry then
    return jsonb_build_object('merged', false, 'dry', true, 'key', p_into,
      'num', case when v_own or f.num is null then t.num else f.num end, 'own', v_own,
      'counts', jsonb_build_object(
        'lots', (select count(*) from public.purchases where event_key = p_from),
        'listings', (select count(*) from public.listings where event_key = p_from),
        'sales', (select count(*) from public.sales where event_key = p_from)));
  end if;

  -- 2 and 3: everyone's rows, their sectors read against the site's
  with moved as (
    update public.purchases p
       set event_key = p_into,
           sector_id = coalesce(public.sector_of_text(p_into, p.sector_id), public.sector_of_text(p_into, p.section))
     where p.event_key = p_from
    returning p.id)
  select coalesce(array_agg(id), '{}'::text[]) into v_lots from moved;
  update public.tickets x
     set sector_id = coalesce(public.sector_of_text(p_into, x.sector_id), public.sector_of_text(p_into, nullif(x.sector_text, '')), p.sector_id)
    from public.purchases p
   where p.id = x.purchase_id and p.id = any(v_lots);
  update public.listings set event_key = p_into, sector_id = public.sector_of_text(p_into, sector_id) where event_key = p_from;
  get diagnostics v_listings = row_count;
  update public.sales set event_key = p_into, sector_id = public.sector_of_text(p_into, sector_id) where event_key = p_from;
  get diagnostics v_sales = row_count;
  update public.vg_last_sales set event_key = p_into, sector_id = public.sector_of_text(p_into, sector_id) where event_key = p_from;
  update public.vg_scans set event_key = p_into where event_key = p_from;
  update public.vg_scan_days set event_key = p_into where event_key = p_from;
  update public.alerts set event_key = p_into where event_key = p_from;
  update public.price_comparisons set event_key = p_into where event_key = p_from;
  update public.price_updates set event_key = p_into where event_key = p_from;
  update public.last_sale_asks set event_key = p_into where event_key = p_from;
  -- everyone's Features: one row each on the site event, the ticks put
  -- together (a box ticked on either stays ticked) and the lower of each
  -- number kept (a missing number counts as its default: 4 tickets, 10 %;
  -- a Price watch interval set on either side wins over none)
  update public.event_features ei
     set features = ei.features || coalesce((select jsonb_object_agg(x.k, true)
                                               from jsonb_each(eo.features) x(k, v) where x.v = 'true'::jsonb), '{}'::jsonb),
         numbers = ei.numbers || coalesce((select jsonb_object_agg(d.k, least(coalesce((ei.numbers ->> d.k)::int, d.dflt),
                                                                              coalesce((eo.numbers ->> d.k)::int, d.dflt)))
                                             from (values ('vgSalesMin', 4), ('vgPricePct', 10), ('priceWatchMin', 999)) d(k, dflt)
                                            where ei.numbers ? d.k or eo.numbers ? d.k), '{}'::jsonb)
    from public.event_features eo
   where eo.event_key = p_from and ei.event_key = p_into and ei.user_id = eo.user_id;
  delete from public.event_features eo
   where eo.event_key = p_from
     and exists (select 1 from public.event_features ei where ei.event_key = p_into and ei.user_id = eo.user_id);
  update public.event_features set event_key = p_into where event_key = p_from;
  -- now(): a PC's next pull (newer than what it has) brings them
  insert into public.sector_prices (event_key, sector_id, amount, currency, updated_by, updated_at, source)
  select p_into, x.sid, sp.amount, sp.currency, sp.updated_by, now(), sp.source
    from public.sector_prices sp cross join lateral (select public.sector_of_text(p_into, sp.sector_id) as sid) x
   where sp.event_key = p_from and x.sid is not null
  on conflict (event_key, sector_id) do nothing;
  update public.profiles
     set settings = jsonb_set(settings, '{archivedEvents}', (
           select coalesce(jsonb_agg(distinct case when a = p_from then p_into else a end), '[]'::jsonb)
             from jsonb_array_elements_text(settings -> 'archivedEvents') a))
   where jsonb_typeof(settings -> 'archivedEvents') = 'array' and settings -> 'archivedEvents' ? p_from;
  update public.team_settings
     set data = jsonb_set(data, '{eventBuyLimits}', (data -> 'eventBuyLimits') - p_from
           || case when data -> 'eventBuyLimits' ? p_into then '{}'::jsonb
                   else jsonb_build_object(p_into, data -> 'eventBuyLimits' -> p_from) end)
   where jsonb_typeof(data -> 'eventBuyLimits') = 'object' and data -> 'eventBuyLimits' ? p_from;

  -- 4: the number (nothing points at event_numbers: it is the list of numbers ever given)
  v_num := t.num;
  if not v_own and f.num is not null then
    delete from public.event_numbers where key in (p_from, p_into);
    insert into public.event_numbers (key, num) values (p_into, f.num);
    if t.num is not null then insert into public.event_numbers (key, num) values (p_from, t.num); end if;
    v_num := f.num;
  end if;

  -- 5, then 1: the hand-made row goes first, so its slot and links are free
  delete from public.events where key = p_from;
  v_notes := case when t.notes = '' then f.notes when f.notes = '' or f.notes = t.notes then t.notes
                  else left(t.notes || E'\n' || f.notes, 2000) end;
  begin
    update public.events set
      venue_id = coalesce(t.venue_id, f.venue_id),
      kind = case when t.kind = 'other' then f.kind else t.kind end,
      details = case when t.kind = 'other' then f.details else t.details end,
      starts_on = case when t.starts_on is null then f.starts_on else t.starts_on end,
      starts_time = case when t.starts_on is null then f.starts_time else t.starts_time end,
      status = case when t.status = 'scheduled' then f.status else t.status end,
      links = coalesce(t.links, '[]'::jsonb) || coalesce(f.links, '[]'::jsonb),
      ticket_url = coalesce(nullif(t.ticket_url, ''), f.ticket_url),
      face_currency = coalesce(nullif(t.face_currency, ''), f.face_currency),
      image_url = coalesce(nullif(t.image_url, ''), f.image_url),
      notes = v_notes, num = v_num
     where key = p_into;
  exception when others then
    -- the venue, day and time would clash with a third event: the site
    -- event's own stay as they were
    if sqlerrm !~ 'slot_taken' and sqlstate <> '23505' then raise; end if;
    update public.events set
      kind = case when t.kind = 'other' then f.kind else t.kind end,
      details = case when t.kind = 'other' then f.details else t.details end,
      status = case when t.status = 'scheduled' then f.status else t.status end,
      links = coalesce(t.links, '[]'::jsonb) || coalesce(f.links, '[]'::jsonb),
      ticket_url = coalesce(nullif(t.ticket_url, ''), f.ticket_url),
      face_currency = coalesce(nullif(t.face_currency, ''), f.face_currency),
      image_url = coalesce(nullif(t.image_url, ''), f.image_url),
      notes = v_notes, num = v_num
     where key = p_into;
  end;
  return jsonb_build_object('merged', true, 'key', p_into, 'num', v_num,
    'moved', jsonb_build_object('lots', coalesce(array_length(v_lots, 1), 0), 'listings', v_listings, 'sales', v_sales));
end $$;

-- ------------------------------------------- the venues and their maps
-- 1. The venues the app has drawings of, and their drawings, are not here:
--    each is supabase/maps/<id>.sql (docs/plans/venue-maps.md, 2026-12-23),
--    pasted in the SQL editor after this file. Until 2026-12-23 this step
--    seeded seven of them into an empty venues table, and the steps
--    "Wembley Stadium", "Sphere" and "The O2" below filled three more; all
--    of that now lives in those files, unchanged. A database set up before
--    keeps what it has.
--    venue_seeds: the venues a file has made once. A file makes its venue
--    only when it is not listed here, and lists it, so a venue the team
--    deleted on purpose is never brought back (as the old seed, which only
--    ever filled an empty table). A database whose venues were seeded by
--    this file before has its seven listed here at once: no file brings one
--    of those back either. (To have one made again: delete its row here.)
--    Nobody reads or writes it from the app or a PC: no policy.
create table if not exists public.venue_seeds (
  id    text primary key,
  at    timestamptz not null default now()
);
alter table public.venue_seeds enable row level security;
do $$ begin
  if exists (select 1 from public.venues) and not exists (select 1 from public.venue_seeds) then
    insert into public.venue_seeds (id)
    select unnest(array['air-albania', 'kongreseve', 'istanbul-congress-center', 'mitsubishi-electric-halle',
                        'cch-hamburg', 'tonhalle-duesseldorf', 'senidah-arena'])
    on conflict do nothing;
  end if;
end $$;

-- 2. Every venue an existing event names that no venue is yet (by name or
--    another spelling, match_venue): a venue of its own, its name as the site
--    writes it (kept as another spelling too), the default time zone, no city.
insert into public.venues (id, name, aliases)
select 'v' || substr(md5(public.norm_key(t.txt)), 1, 12), left(t.txt, 120), array[left(t.txt, 120)]
  from (select distinct on (public.norm_key(x.txt)) x.txt
          from (select btrim(e.extra -> 'info' ->> 'venue') as txt from public.events e) x
         where coalesce(x.txt, '') <> '' and public.norm_key(x.txt) <> ''
         order by public.norm_key(x.txt), x.txt) t
 where public.match_venue(t.txt) is null
on conflict do nothing;

-- 3. Ticket-site events get their venue, and their local day and time from
--    the split of their title (extra.info), while that slot is free. A day or
--    time that clashes stays empty (the venue is kept); so does one that
--    cannot be read. Only what is still empty is filled: safe to run again.
do $$
declare r record; v_venue text; v_day date; v_time time;
begin
  for r in select key, venue_id, starts_on, extra -> 'info' as info from public.events
            where site is not null and (venue_id is null or starts_on is null)
            order by num nulls last, key loop
    v_venue := coalesce(r.venue_id, public.match_venue(r.info ->> 'venue'));
    v_day := null; v_time := null;
    if r.starts_on is null and coalesce(r.info ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' then
      begin
        v_day := (r.info ->> 'date')::date;
        if coalesce(r.info ->> 'time', '') ~ '^\d{2}:\d{2}$' then v_time := (r.info ->> 'time')::time; end if;
      exception when others then v_day := null; v_time := null;
      end;
    end if;
    if v_venue is not distinct from r.venue_id and v_day is null then continue; end if;
    begin
      update public.events set venue_id = v_venue,
             starts_on = coalesce(v_day, starts_on), starts_time = case when v_day is not null then v_time else starts_time end
       where key = r.key;
    exception when others then
      begin
        update public.events set venue_id = v_venue where key = r.key and venue_id is null;
      exception when others then null;
      end;
    end;
  end loop;
end $$;

-- 4. (phase 2) Existing events get their viagogo links: every viagogo event
--    their listings, sales, last sales and stored scans are on, when no other
--    event has it. One found on two events goes on neither (the README's
--    upgrade notes list them, to add by hand). Only events with no links yet:
--    safe to run again.
do $$
declare r record;
begin
  for r in
    with found as (
      select event_key as k, vg_event_id as id from public.listings where event_key is not null and vg_event_id ~ '^\d{5,}$'
      union select event_key, vg_event_id from public.sales where event_key is not null and vg_event_id ~ '^\d{5,}$'
      union select event_key, vg_event_id from public.vg_last_sales where event_key is not null and vg_event_id ~ '^\d{5,}$'
      union select event_key, vg_event_id from public.vg_scans where market = 'viagogo' and event_key is not null and vg_event_id ~ '^\d{5,}$'
    ), one as (
      select id, min(k) as k from found group by id having count(distinct k) = 1
    )
    select o.k, jsonb_agg(jsonb_build_object('market', 'viagogo', 'id', o.id, 'url', '') order by o.id) as links
      from one o join public.events e on e.key = o.k
     where e.links = '[]'::jsonb
       and not exists (select 1 from public.events x
                        where x.links @> jsonb_build_array(jsonb_build_object('market', 'viagogo', 'id', o.id)))
     group by o.k
  loop
    begin
      update public.events set links = r.links where key = r.k and links = '[]'::jsonb;
    exception when others then null;   -- more than 20: left for the owner
    end;
  end loop;
end $$;

-- ====================================== selling for someone else (2026-12-05)
-- docs/plans/selling-for-others.md, phase 1. A sells tickets that are not
-- A's: a teammate's (B), or someone's outside the team. They stay where A
-- has them, and A lists and sells them as before, but marks them as that
-- person's: on the lot, a ticket, a listing or a sale. They leave A's
-- statistics; a teammate's part counts in theirs, and they read it through
-- the held_* views below. The money A passes on is a handover.
-- Extension 7.15.0 and the app read all of it. An older build never sends
-- these columns (merge-duplicates keeps them); it only counts B's part as A's.
--
--   for_user  the teammate it is for (no foreign key: a mark outlives them)
--   for_name  someone outside the team, by name (60 characters at most)
--   both empty: the owner's own. Never both. On a ticket, for_user = its
--   owner says "mine" outright, over its lot's mark.
-- Whose a ticket's money is, most specific first (core/whose.js, the same):
-- the ticket's mark, else its lot's. The part of a sale or a listing with no
-- lot behind it: the sale's mark, else its listing's. Else the seller's own.
do $$
declare t text;
begin
  foreach t in array array['purchases', 'tickets', 'listings', 'sales'] loop
    execute format('alter table public.%I add column if not exists for_user uuid', t);
    execute format('alter table public.%I add column if not exists for_name text not null default %L', t, '');
    begin
      execute format('alter table public.%I add constraint %I check (for_user is null or for_name = %L)', t, t || '_for_one', '');
    exception when duplicate_object then null; end;
    begin
      execute format('alter table public.%I add constraint %I check (char_length(for_name) <= 60)', t, t || '_for_name');
    exception when duplicate_object then null; end;
  end loop;
end $$;

-- a mark as one key: the teammate's id, or 'n:' and the name in lower case
-- without its spaces (names are grouped so, core/whose.js keyOf); null: nobody's
create or replace function public.mark_key(p_user uuid, p_name text) returns text
language sql immutable as $$
  select case when p_user is not null then p_user::text
              when coalesce(btrim(p_name), '') <> '' then 'n:' || lower(regexp_replace(p_name, '\s+', '', 'g'))
         end $$;

-- The helpers below answer for anyone, so they read past the owner-only
-- rule: only the functions and views here call them (execute is taken away
-- from the team at the end of this file). The views ask the held_* ones,
-- which answer only "is it held for me".

-- whose a ticket's money is: its own mark ("mine" when it names its owner),
-- else its lot's -> a key (mark_key), or null: its owner's
create or replace function public.ticket_key(p_ticket text) returns text
language sql stable security definer set search_path = public as $$
  select case when t.for_user = t.user_id then null
              when t.for_user is not null or t.for_name <> '' then public.mark_key(t.for_user, t.for_name)
              else public.mark_key(p.for_user, p.for_name) end
  from public.tickets t join public.purchases p on p.id = t.purchase_id
  where t.id = p_ticket $$;

-- a lot of tickets: some ticket of it is that person's; a counted lot (no
-- tickets yet): its own mark says so
create or replace function public.lot_for(p_lot text, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_key is not null and exists (select 1 from public.purchases p where p.id = p_lot and (
    case when exists (select 1 from public.tickets t where t.purchase_id = p.id)
         then exists (select 1 from public.tickets t where t.purchase_id = p.id and public.ticket_key(t.id) = p_key)
         else public.mark_key(p.for_user, p.for_name) = p_key end)) $$;

-- a counted lot of that person's put on this listing or this sale by hand (purchases.assigned)
create or replace function public.counted_for(p_owner uuid, p_key text, p_listing text, p_sale text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_key is not null and exists (select 1 from public.purchases p
    where p.user_id = p_owner and public.mark_key(p.for_user, p.for_name) = p_key
      and not exists (select 1 from public.tickets t where t.purchase_id = p.id)
      and ((p_listing is not null and jsonb_typeof(p.assigned->'listings') = 'object' and p.assigned->'listings' ? p_listing)
        or (p_sale is not null and jsonb_typeof(p.assigned->'sales') = 'object' and p.assigned->'sales' ? p_sale))) $$;

-- a listing holds some of that person's: a ticket of theirs on it, a counted
-- lot of theirs put on it, or its own mark (its part with no lot behind it)
create or replace function public.listing_for(p_listing text, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_key is not null and exists (select 1 from public.listings l where l.listing_id = p_listing and (
    public.mark_key(l.for_user, l.for_name) = p_key
    or exists (select 1 from public.listing_tickets x where x.listing_id = l.listing_id and public.ticket_key(x.ticket_id) = p_key)
    or public.counted_for(l.user_id, p_key, l.listing_id, null))) $$;

-- a sale is (partly) that person's: a ticket of theirs it took; or it has not
-- said which tickets it took all of, and its listing holds an unsold one of
-- theirs (maybe); a counted lot of theirs it came off; its own mark; or, with
-- no mark of its own, its listing's
create or replace function public.sale_for(p_sale text, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_key is not null and exists (select 1 from public.sales s
    left join public.listings l on l.listing_id = s.listing_id
    where s.sale_id = p_sale and (
      exists (select 1 from public.tickets t where t.sale_id = s.sale_id and public.ticket_key(t.id) = p_key)
      or (s.listing_id is not null
          and (select count(*) from public.tickets t where t.sale_id = s.sale_id) < coalesce(s.tickets, 0)
          and exists (select 1 from public.listing_tickets x join public.tickets t on t.id = x.ticket_id
                      where x.listing_id = s.listing_id and t.sale_id is null and public.ticket_key(t.id) = p_key))
      or public.counted_for(s.user_id, p_key, s.listing_id, s.sale_id)
      or public.mark_key(s.for_user, s.for_name) = p_key
      or (s.for_user is null and s.for_name = '' and l.listing_id is not null and public.mark_key(l.for_user, l.for_name) = p_key))) $$;

-- the same, asked by the one reading, for themselves only
create or replace function public.held_ticket(p_ticket text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() and public.ticket_key(p_ticket) = auth.uid()::text $$;
create or replace function public.held_lot(p_lot text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() and public.lot_for(p_lot, auth.uid()::text) $$;
create or replace function public.held_listing(p_listing text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() and public.listing_for(p_listing, auth.uid()::text) $$;
create or replace function public.held_sale(p_sale text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() and public.sale_for(p_sale, auth.uid()::text) $$;

-- may the one asking see this sale (and so its lek in the bank, banked()):
-- as above (shared tickets), or it is (partly) held for them
create or replace function public.sees_sale(p_sale text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member() and exists (select 1 from public.sales s where s.sale_id = p_sale and (
    s.user_id = auth.uid()
    or exists (select 1 from public.tickets t where t.sale_id = s.sale_id and t.share_id is not null and public.share_has(t.share_id, auth.uid()))
    or exists (select 1 from public.listing_tickets x join public.tickets t on t.id = x.ticket_id
               where x.listing_id = s.listing_id and t.share_id is not null and public.share_has(t.share_id, auth.uid()))
    or public.sale_for(s.sale_id, auth.uid()::text)))
$$;

-- The money A passes on: a handover, and the items it covers. An item is one
-- sale's part for one person ('s:<sale id>'), or one sale outside viagogo
-- ('o:<lot id>:<entry id>', purchases.assigned.other) for their tickets.
--   user_id     who passes it on: the seller (A)
--   to_user     the teammate it went to (no foreign key: it outlives them),
--   to_name     or someone outside the team (exactly one of the two)
--   amount_all  the lek handed over; fee_all: what A kept for bank or transfer costs
--   created_by  who recorded it: A, or the teammate who got it
-- handover_items.lek: the item's lek when it was recorded, for the record;
-- an item is in one handover at most.
create table if not exists public.handovers (
  id          text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  to_user     uuid,
  to_name     text not null default '',
  given_on    date not null default current_date,
  amount_all  numeric not null default 0 check (amount_all >= 0),
  fee_all     numeric not null default 0 check (fee_all >= 0),
  notes       text not null default '',
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
do $$ begin
  alter table public.handovers add constraint handovers_to_one check ((to_user is null) <> (to_name = ''));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.handovers add constraint handovers_to_name check (char_length(to_name) <= 60);
exception when duplicate_object then null; end $$;
create index if not exists handovers_by on public.handovers (user_id, given_on desc);
create index if not exists handovers_to on public.handovers (to_user) where to_user is not null;

create table if not exists public.handover_items (
  handover_id text not null references public.handovers (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  ref         text not null,
  to_key      text not null,
  lek         numeric,
  created_at  timestamptz not null default now(),
  primary key (handover_id, ref, to_key)
);
create unique index if not exists handover_items_once on public.handover_items (ref, to_key);

-- is the money of this row in a handover already (its mark is locked)?
--   kind: 'sale' | 'listing' | 'ticket' | 'lot'
create or replace function public.mark_locked(p_kind text, p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'sale' then exists (select 1 from public.handover_items i where i.ref = 's:' || p_id)
    when 'listing' then exists (select 1 from public.handover_items i join public.sales s on i.ref = 's:' || s.sale_id where s.listing_id = p_id)
    when 'ticket' then exists (select 1 from public.tickets t join public.handover_items i
                                 on i.ref = 's:' || t.sale_id or i.ref like 'o:' || t.purchase_id || ':%' where t.id = p_id)
    when 'lot' then exists (select 1 from public.handover_items i where i.ref like 'o:' || p_id || ':%')
      or exists (select 1 from public.tickets t join public.handover_items i on i.ref = 's:' || t.sale_id where t.purchase_id = p_id)
      or exists (select 1 from public.purchases p
                 cross join lateral jsonb_object_keys(case when jsonb_typeof(p.assigned->'sales') = 'object' then p.assigned->'sales' else '{}'::jsonb end) k(id)
                 join public.handover_items i on i.ref = 's:' || k.id where p.id = p_id)
      or exists (select 1 from public.purchases p
                 cross join lateral jsonb_object_keys(case when jsonb_typeof(p.assigned->'listings') = 'object' then p.assigned->'listings' else '{}'::jsonb end) k(id)
                 join public.sales s on s.listing_id = k.id join public.handover_items i on i.ref = 's:' || s.sale_id where p.id = p_id)
    else false end $$;

-- A mark, whenever it is set or changed (on the four tables): the teammate is
-- on the team; never the owner themselves, but on a ticket ("mine"); never on
-- shared tickets (a share splits everything its own way); never once its
-- money is in a handover (delete that handover first). A name is tidied.
create or replace function public.check_for() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id text; v_kind text;
begin
  new.for_name := regexp_replace(btrim(coalesce(new.for_name, '')), '\s+', ' ', 'g');
  if tg_op = 'UPDATE' and new.for_user is not distinct from old.for_user and new.for_name = old.for_name then return new; end if;
  if tg_op = 'INSERT' and new.for_user is null and new.for_name = '' then return new; end if;
  if new.for_user is not null and new.for_name <> '' then
    raise exception 'for_one: a mark is a teammate or a name, not both';
  end if;
  if char_length(new.for_name) > 60 then raise exception 'for_name: a name is 60 characters at most'; end if;
  if new.for_user = new.user_id and tg_table_name <> 'tickets' then
    raise exception 'for_self: it is yours already';
  end if;
  if new.for_user is not null and new.for_user <> new.user_id and not exists (select 1 from public.members where user_id = new.for_user) then
    raise exception 'for_not_member: % is not on the team', new.for_user;
  end if;
  /* (each table's own columns only in its own branch: plpgsql reads a field
   * of new or old only when it gets there) */
  if tg_table_name = 'tickets' then
    if new.share_id is not null and (new.for_name <> '' or (new.for_user is not null and new.for_user <> new.user_id)) then
      raise exception 'for_shared: ticket % is shared: a share splits it its own way', new.id;
    end if;
  elsif tg_table_name = 'purchases' then
    if (new.for_user is not null or new.for_name <> '') and exists (select 1 from public.shares where purchase_id = new.id) then
      raise exception 'for_shared: lot % is shared: a share splits it its own way', new.id;
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if tg_table_name = 'sales' then v_kind := 'sale'; v_id := old.sale_id;
    elsif tg_table_name = 'listings' then v_kind := 'listing'; v_id := old.listing_id;
    elsif tg_table_name = 'tickets' then v_kind := 'ticket'; v_id := old.id;
    else v_kind := 'lot'; v_id := old.id;
    end if;
    if public.mark_locked(v_kind, v_id) then
      raise exception 'for_locked: its money is in a handover: delete that handover to change whose it is';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists purchases_for on public.purchases;
create trigger purchases_for before insert or update of for_user, for_name on public.purchases
  for each row execute function public.check_for();
drop trigger if exists tickets_for on public.tickets;
create trigger tickets_for before insert or update of for_user, for_name on public.tickets
  for each row execute function public.check_for();
drop trigger if exists listings_for on public.listings;
create trigger listings_for before insert or update of for_user, for_name on public.listings
  for each row execute function public.check_for();
drop trigger if exists sales_for on public.sales;
create trigger sales_for before insert or update of for_user, for_name on public.sales
  for each row execute function public.check_for();

-- A handover, recorded (or changed) by the seller, to anyone, over the
-- seller's own items; or by the teammate who got it, to themselves only,
-- over what the seller holds for them. Nobody else.
--   p_fields  { from: the seller (when the teammate records it), to_user | to_name,
--               given_on, amount_all, fee_all, notes, lek: { <ref>: lek } }
--   p_refs    the items it covers ('s:<sale id>', 'o:<lot id>:<entry id>')
-- -> its id
create or replace function public.save_handover(p_id text, p_fields jsonb, p_refs text[]) returns text
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_seller uuid; v_to uuid; v_name text; v_key text; v_old record;
  v_ref text; v_ok boolean; v_lot text; v_entry text; v_amount numeric; v_fee numeric; v_refs text[];
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if coalesce(btrim(p_id), '') = '' then raise exception 'handover_id: a handover needs its id'; end if;
  v_seller := coalesce(nullif(p_fields->>'from', '')::uuid, v_me);
  v_to := nullif(p_fields->>'to_user', '')::uuid;
  v_name := case when v_to is null then regexp_replace(btrim(coalesce(p_fields->>'to_name', '')), '\s+', ' ', 'g') else '' end;
  if v_to is null and v_name = '' then raise exception 'handover_to: say who it went to'; end if;
  if char_length(v_name) > 60 then raise exception 'handover_to: a name is 60 characters at most'; end if;
  if v_to = v_seller then raise exception 'handover_to: not to the seller themselves'; end if;
  if v_seller <> v_me and v_to is distinct from v_me then
    raise exception 'handover_not_yours: record only money handed to you';
  end if;
  if not exists (select 1 from public.members where user_id = v_seller) then raise exception 'handover_from: % is not on the team', v_seller; end if;
  if v_to is not null and v_to <> v_me and not exists (select 1 from public.members where user_id = v_to)
     and not exists (select 1 from public.handovers where user_id = v_seller and to_user = v_to) then
    raise exception 'handover_to: % is not on the team', v_to;
  end if;
  v_key := public.mark_key(v_to, v_name);
  v_amount := round(coalesce(nullif(p_fields->>'amount_all', '')::numeric, 0), 2);
  v_fee := round(coalesce(nullif(p_fields->>'fee_all', '')::numeric, 0), 2);
  if v_amount < 0 or v_fee < 0 then raise exception 'handover_amount: an amount is 0 or more'; end if;
  select * into v_old from public.handovers where id = p_id;
  if found and (v_old.user_id <> v_seller or public.mark_key(v_old.to_user, v_old.to_name) <> v_key
                or (v_old.user_id <> v_me and v_old.to_user is distinct from v_me)) then
    raise exception 'handover_not_yours: handover % is someone else''s', p_id;
  end if;
  select coalesce(array_agg(distinct r), '{}') into v_refs from unnest(coalesce(p_refs, '{}'::text[])) r where coalesce(r, '') <> '';
  foreach v_ref in array v_refs loop
    if v_ref like 's:%' then
      v_ok := exists (select 1 from public.sales where sale_id = substr(v_ref, 3) and user_id = v_seller)
              and public.sale_for(substr(v_ref, 3), v_key);
    elsif v_ref like 'o:%:%' then
      v_lot := split_part(v_ref, ':', 2);
      v_entry := substr(v_ref, char_length(v_lot) + 4);
      v_ok := exists (
        select 1 from public.purchases p
        cross join lateral jsonb_array_elements(case when jsonb_typeof(p.assigned->'other') = 'array' then p.assigned->'other' else '[]'::jsonb end) o
        where p.id = v_lot and p.user_id = v_seller and o->>'id' = v_entry and (
          exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) x(id)
                  where public.ticket_key(x.id) = v_key)
          or (jsonb_array_length(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) = 0
              and not exists (select 1 from public.tickets t where t.purchase_id = p.id)
              and public.mark_key(p.for_user, p.for_name) = v_key)));
    else
      v_ok := false;
    end if;
    if not v_ok then raise exception 'handover_item: % is not money held for them', v_ref; end if;
  end loop;
  if exists (select 1 from public.handover_items i where i.ref = any(v_refs) and i.to_key = v_key and i.handover_id <> p_id) then
    raise exception 'handover_twice: an item is in another handover already';
  end if;
  insert into public.handovers (id, user_id, to_user, to_name, given_on, amount_all, fee_all, notes, created_by)
  values (p_id, v_seller, v_to, v_name, coalesce(nullif(p_fields->>'given_on', '')::date, current_date), v_amount, v_fee,
          left(btrim(coalesce(p_fields->>'notes', '')), 200), v_me)
  on conflict (id) do update set given_on = excluded.given_on, amount_all = excluded.amount_all,
    fee_all = excluded.fee_all, notes = excluded.notes;
  delete from public.handover_items where handover_id = p_id;
  insert into public.handover_items (handover_id, user_id, ref, to_key, lek)
  select p_id, v_seller, r, v_key,
         case when jsonb_typeof(p_fields->'lek'->r) = 'number' then round((p_fields->'lek'->>r)::numeric, 2) end
  from unnest(v_refs) r;
  return p_id;
end $$;

-- a handover deleted, by the seller or the teammate it went to: its items are
-- owed again, and their marks can change again -> true when it went
create or replace function public.drop_handover(p_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  delete from public.handovers where id = p_id and (user_id = auth.uid() or to_user = auth.uid());
  return found;
end $$;

-- What a teammate holds or sells for you, read only, like the shared_* views:
-- the lots (not their account, order or notes; of where their tickets went,
-- only what concerns you), your tickets on them, their links, the listings
-- that hold them (with the payout: what you are owed comes from it), and the
-- sales that took them (with the lek the bank credited for each). Never the
-- rest of theirs. New columns only ever go at the end of a view.
create or replace view public.held_lots as
  select p.id, p.user_id, p.event_key, p.vg_event_id, p.event_title, p.section, p.sector_id, p.qty, p.price, p.currency,
         p.bought_on, p.spent_all, p.spent_auto, p.created_at, p.updated_at, p.frozen, p.bought_from,
         jsonb_build_object(
           'listings', case when p.for_user = auth.uid() and jsonb_typeof(p.assigned->'listings') = 'object' then p.assigned->'listings' else '{}'::jsonb end,
           'sales', case when p.for_user = auth.uid() and jsonb_typeof(p.assigned->'sales') = 'object' then p.assigned->'sales' else '{}'::jsonb end,
           'other', coalesce((
             select jsonb_agg(o)
             from jsonb_array_elements(case when jsonb_typeof(p.assigned->'other') = 'array' then p.assigned->'other' else '[]'::jsonb end) o
             where exists (
               select 1 from jsonb_array_elements_text(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) x(id)
               where public.held_ticket(x.id))
               or (p.for_user = auth.uid() and jsonb_array_length(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) = 0)), '[]'::jsonb)) as assigned,
         p.for_user, p.for_name, p.fees
  from public.purchases p
  where public.is_member() and p.user_id <> auth.uid() and public.held_lot(p.id);

create or replace view public.held_tickets as
  select t.id, t.user_id, t.purchase_id, t.page, t.sector_text, t.sector_id, t.row_label, t.seat, t.serial, t.price, t.currency,
         t.event_at, t.sale_id, t.file_path, t.file_gone_at, t.created_at, t.updated_at, t.status_pin, t.pinned_over,
         t.reservation_id, t.delivery, t.received_at, t.share_id, t.sold_at, t.for_user, t.for_name
  from public.tickets t
  where public.is_member() and t.user_id <> auth.uid() and public.held_ticket(t.id);

create or replace view public.held_links as
  select x.listing_id, x.ticket_id, x.user_id, x.created_at, x.updated_at
  from public.listing_tickets x
  where public.is_member() and x.user_id <> auth.uid() and public.held_ticket(x.ticket_id);

create or replace view public.held_listings as
  select l.listing_id, l.user_id, l.event_key, l.sector_id, l.vg_event_id, l.title, l.event_when, l.section, l.row_label,
         l.status, l.currency, l.price, l.payout, l.tickets, l.seen_at, l.seen_by, l.updated_at, l.venue, l.uploaded, l.market,
         l.for_user, l.for_name
  from public.listings l
  where public.is_member() and l.user_id <> auth.uid() and public.held_listing(l.listing_id);

create or replace view public.held_sales as
  select s.sale_id, s.user_id, s.event_key, s.sector_id, s.vg_event_id, s.listing_id, s.title, s.event_when, s.venue,
         s.section, s.row_label, s.seats, s.tickets, s.currency, s.amount, s.status, s.sold_on, s.market, s.seen_at, s.updated_at,
         b.lek as banked_all, b.received_on as banked_on,
         (select count(*)::int from public.tickets t where t.sale_id = s.sale_id) as named,
         s.sold_at, s.for_user, s.for_name
  from public.sales s
  left join lateral public.banked(s.sale_id) b on true
  where public.is_member() and s.user_id <> auth.uid() and public.held_sale(s.sale_id);

-- ================================================ transfer (2026-12-05, phase 2)
-- docs/plans/selling-for-others.md, section 5. A hands a lot, or some of its
-- tickets (a lot with none yet: a number of them), to teammate B for good.
-- A offers; B accepts with one of B's own buying accounts, and the lot (or a
-- new lot split off it) becomes B's, with its tickets: A no longer sees it,
-- B's app moves the PDFs into B's folder. A can cancel before, B decline.
-- Only what is not sold, reserved, on an active listing or shared moves (D4),
-- never from a frozen lot; accept checks it all again.
--   user_id     A, who offers; to_user: B, a teammate
--   ticket_ids  the tickets offered (empty: the whole lot)
--   qty         a lot with no tickets: how many (null: the whole lot)
-- One offer a lot at a time. Written only through the functions below.
create table if not exists public.transfers (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  to_user     uuid not null references auth.users (id) on delete cascade,
  purchase_id text not null references public.purchases (id) on delete cascade,
  ticket_ids  text[] not null default '{}',
  qty         int check (qty is null or qty >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists transfers_lot on public.transfers (purchase_id);
create index if not exists transfers_to on public.transfers (to_user);

-- What a transfer would move, checked (D4): raises why it cannot, else the
-- number of tickets that go. For the functions below alone (it reads any lot).
create or replace function public.transfer_check(p_purchase text, p_tickets text[], p_qty int) returns int
language plpgsql stable security definer set search_path = public as $$
declare p record; v_all text[]; v_pick text[]; v_used numeric; v_free int; v_bad text;
begin
  select * into p from public.purchases where id = p_purchase;
  if not found then raise exception 'transfer_gone: that lot is gone'; end if;
  if p.frozen then raise exception 'transfer_frozen: lot % is frozen: it stays counted, it cannot be handed over', p.id; end if;
  if exists (select 1 from public.shares where purchase_id = p.id) then
    raise exception 'transfer_shared: lot % is shared: a share splits it its own way', p.id;
  end if;
  select coalesce(array_agg(id), '{}') into v_all from public.tickets where purchase_id = p.id;
  if cardinality(v_all) = 0 then
    /* a lot with no tickets: what it has not put on an active listing, nor sold */
    if cardinality(coalesce(p_tickets, '{}'::text[])) > 0 then raise exception 'transfer_tickets: lot % has no tickets to pick: say how many', p.id; end if;
    v_used := coalesce((select sum(case when jsonb_typeof(k.value) = 'number' then greatest(0, (k.value)::text::numeric) else 0 end)
                          from jsonb_each(case when jsonb_typeof(p.assigned->'listings') = 'object' then p.assigned->'listings' else '{}'::jsonb end) k
                          join public.listings l on l.listing_id = k.key
                          where btrim(l.status) ~* '^(active|live|pending|draft|paused|on hold)\y'), 0)
            + coalesce((select sum(case when jsonb_typeof(k.value) = 'number' then greatest(0, (k.value)::text::numeric) else 0 end)
                          from jsonb_each(case when jsonb_typeof(p.assigned->'sales') = 'object' then p.assigned->'sales' else '{}'::jsonb end) k), 0)
            + coalesce((select sum(case when jsonb_typeof(o->'qty') = 'number' then greatest(0, (o->>'qty')::numeric) else 0 end)
                          from jsonb_array_elements(case when jsonb_typeof(p.assigned->'other') = 'array' then p.assigned->'other' else '[]'::jsonb end) o), 0);
    v_free := greatest(0, p.qty - ceil(v_used)::int);
    if p_qty is null and v_free < p.qty then
      raise exception 'transfer_busy: % of lot %''s tickets are listed or sold: hand over a number of the rest', p.qty - v_free, p.id;
    end if;
    if coalesce(p_qty, p.qty) > v_free then
      raise exception 'transfer_busy: only % of lot %''s tickets are free (not listed, not sold)', v_free, p.id;
    end if;
    return coalesce(p_qty, p.qty);
  end if;
  if p_qty is not null then raise exception 'transfer_qty: lot % has its tickets: pick them', p.id; end if;
  select coalesce(array_agg(distinct x), '{}') into v_pick from unnest(coalesce(p_tickets, '{}'::text[])) x where coalesce(x, '') <> '';
  if cardinality(v_pick) = 0 then v_pick := v_all; end if;
  select x into v_bad from unnest(v_pick) x where not (x = any(v_all)) limit 1;
  if v_bad is not null then raise exception 'transfer_tickets: ticket % is not of lot %', v_bad, p.id; end if;
  select t.id into v_bad from public.tickets t
  where t.id = any(v_pick) and (t.sale_id is not null or t.reservation_id is not null or t.share_id is not null
    or t.status_pin in ('sold', 'awaiting_payout', 'paid_out', 'to_pass_on', 'done', 'sold_elsewhere'))
  limit 1;
  if v_bad is not null then raise exception 'transfer_sold: ticket % is sold, reserved or shared: only free tickets are handed over', v_bad; end if;
  select x.ticket_id into v_bad from public.listing_tickets x join public.listings l on l.listing_id = x.listing_id
  where x.ticket_id = any(v_pick) and btrim(l.status) ~* '^(active|live|pending|draft|paused|on hold)\y' limit 1;
  if v_bad is not null then
    raise exception 'transfer_listed: ticket % is on an active listing: take it off first (or sell it for them instead)', v_bad;
  end if;
  select k.id into v_bad
  from jsonb_array_elements(case when jsonb_typeof(p.assigned->'other') = 'array' then p.assigned->'other' else '[]'::jsonb end) o
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(o->'tickets') = 'array' then o->'tickets' else '[]'::jsonb end) k(id)
  where k.id = any(v_pick) limit 1;
  if v_bad is not null then raise exception 'transfer_sold: ticket % was sold outside viagogo', v_bad; end if;
  return cardinality(v_pick);
end $$;

-- A offers a lot of theirs (or some of it) to a teammate; the same id again
-- changes the offer. -> its id
create or replace function public.offer_transfer(p_id text, p_purchase text, p_to uuid, p_tickets text[], p_qty int) returns text
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_pick text[];
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if coalesce(btrim(p_id), '') = '' then raise exception 'transfer_id: an offer needs its id'; end if;
  if not exists (select 1 from public.purchases where id = p_purchase and user_id = v_me) then
    raise exception 'transfer_not_yours: lot % is not yours', p_purchase;
  end if;
  if p_to is null or p_to = v_me then raise exception 'transfer_to: hand it to a teammate'; end if;
  if not exists (select 1 from public.members where user_id = p_to) then raise exception 'transfer_to: % is not on the team', p_to; end if;
  if exists (select 1 from public.transfers where id = p_id and user_id <> v_me) then raise exception 'transfer_not_yours: offer % is someone else''s', p_id; end if;
  if exists (select 1 from public.transfers where purchase_id = p_purchase and id <> p_id) then
    raise exception 'transfer_waiting: lot % has an offer waiting already: cancel it first', p_purchase;
  end if;
  perform public.transfer_check(p_purchase, p_tickets, p_qty);
  select coalesce(array_agg(distinct x order by x), '{}') into v_pick from unnest(coalesce(p_tickets, '{}'::text[])) x where coalesce(x, '') <> '';
  insert into public.transfers (id, user_id, to_user, purchase_id, ticket_ids, qty)
  values (p_id, v_me, p_to, p_purchase, v_pick, p_qty)
  on conflict (id) do update set to_user = excluded.to_user, purchase_id = excluded.purchase_id,
    ticket_ids = excluded.ticket_ids, qty = excluded.qty;
  return p_id;
end $$;

-- A takes an offer back, B turns it down -> true when it went
create or replace function public.cancel_transfer(p_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  delete from public.transfers where id = p_id and user_id = auth.uid();
  return found;
end $$;
create or replace function public.decline_transfer(p_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  delete from public.transfers where id = p_id and to_user = auth.uid();
  return found;
end $$;

-- B accepts, with one of B's own buying accounts; checks it all again. The
-- whole lot: it becomes B's (B's account, no request, no mark, no notes; its
-- order number and Seats stay). Part of it: a new lot p_new_lot for B with
-- those tickets (or that many), the same price, event, seller and day, and
-- its share of what the lot cost (Spent); A's lot keeps the rest. The tickets
-- go with it, unmarked, unpinned, off A's listings (ended ones: history).
-- -> B's lot id
create or replace function public.accept_transfer(p_id text, p_account text, p_new_lot text) returns text
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); t record; p record; v_n int; v_all text[]; v_pick text[]; v_whole boolean;
  v_lot text; v_spent numeric; v_fees numeric; v_total int; v_serial text;
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  select * into t from public.transfers where id = p_id for update;
  if not found or t.to_user <> v_me then raise exception 'transfer_gone: that offer is gone (taken back, or not to you)'; end if;
  if not exists (select 1 from public.buy_accounts where id = p_account and user_id = v_me) then
    raise exception 'transfer_account: pick one of your own buying accounts';
  end if;
  select * into p from public.purchases where id = t.purchase_id for update;
  if not found or p.user_id <> t.user_id then raise exception 'transfer_gone: that lot is gone'; end if;
  v_n := public.transfer_check(p.id, t.ticket_ids, t.qty);
  select coalesce(array_agg(id), '{}') into v_all from public.tickets where purchase_id = p.id;
  v_pick := case when cardinality(t.ticket_ids) = 0 then v_all else t.ticket_ids end;
  v_whole := case when cardinality(v_all) > 0 then v_all <@ v_pick and p.qty <= cardinality(v_all) else v_n >= p.qty end;
  if not v_whole and (coalesce(btrim(p_new_lot), '') = '' or exists (select 1 from public.purchases where id = p_new_lot)) then
    raise exception 'transfer_lot: part of a lot becomes a new lot: it needs a new id';
  end if;
  select k.serial into v_serial from public.tickets k
  where k.id = any(v_pick) and k.serial <> '' and exists (select 1 from public.tickets m where m.user_id = v_me and m.serial = k.serial)
  limit 1;
  if v_serial is not null then raise exception 'transfer_serial: you have a ticket numbered % already', v_serial; end if;
  delete from public.listing_tickets where ticket_id = any(v_pick);
  -- expected payout (docs/plans/lot-review.md): the giver's own, so the new
  -- owner starts without one; the part the giver keeps keeps its share, and
  -- the time it was typed (it was not typed again)
  perform set_config('sk.keep_expect_at', 'on', true);
  if v_whole then
    update public.purchases set expect_payout = null where id = p.id;
    update public.purchases set user_id = v_me, account_id = p_account, request_id = null, for_user = null, for_name = '', notes = '',
      assigned = jsonb_build_object('listings', '{}'::jsonb, 'sales', '{}'::jsonb, 'other', '[]'::jsonb,
        'seats', case when jsonb_typeof(p.assigned->'seats') = 'string' then p.assigned->'seats' else '""'::jsonb end, 'notes', '{}'::jsonb)
    where id = p.id;
    v_lot := p.id;
  else
    v_total := greatest(p.qty, cardinality(v_all));
    v_spent := case when p.spent_all is null then null else round(p.spent_all * v_n / v_total, 2) end;
    -- the order's fees go with the tickets, as the Spent does (the face value is the same)
    v_fees := round(coalesce(p.fees, 0) * v_n / v_total, 2);
    insert into public.purchases (id, user_id, account_id, event_key, request_id, sector_id, qty, price, currency, bought_on, order_ref, notes,
      assigned, vg_event_id, event_title, section, spent_all, spent_auto, frozen, bought_from, fees)
    values (p_new_lot, v_me, p_account, p.event_key, null, p.sector_id, v_n, p.price, p.currency, p.bought_on, p.order_ref, '',
      '{"listings": {}, "sales": {}, "other": [], "seats": "", "notes": {}}'::jsonb, p.vg_event_id, p.event_title, p.section,
      v_spent, p.spent_auto, false, p.bought_from, v_fees);
    update public.purchases set qty = greatest(1, qty - v_n), spent_all = case when spent_all is null then null else spent_all - v_spent end,
      fees = greatest(coalesce(fees, 0) - v_fees, 0),
      expect_payout = case when expect_payout is null then null else round(expect_payout * greatest(v_total - v_n, 0) / v_total, 2) end
    where id = p.id;
    v_lot := p_new_lot;
  end if;
  update public.tickets set user_id = v_me, purchase_id = v_lot, for_user = null, for_name = '', reservation_id = null,
    status_pin = null, pinned_over = null
  where id = any(v_pick);
  delete from public.transfers where id = p_id;
  return v_lot;
end $$;

-- The offers you made and the ones made to you, with what the teammate needs
-- to decide (the lot's event, section, price and the seats): read only.
create or replace view public.transfer_offers as
  select t.id, t.user_id, t.to_user, t.purchase_id, t.ticket_ids, t.qty, t.created_at, t.updated_at,
         p.event_key, p.vg_event_id, p.event_title, p.section, p.sector_id, p.price, p.currency, p.bought_on, p.bought_from,
         case when cardinality(t.ticket_ids) > 0 then cardinality(t.ticket_ids)
              when exists (select 1 from public.tickets k where k.purchase_id = p.id)
                then (select count(*)::int from public.tickets k where k.purchase_id = p.id)
              else coalesce(t.qty, p.qty) end as tickets,
         coalesce((select string_agg(concat_ws(' ', nullif('row ' || k.row_label, 'row '), nullif('seat ' || k.seat, 'seat ')), ', ' order by k.page, k.id)
                   from public.tickets k
                   where k.purchase_id = p.id and (cardinality(t.ticket_ids) = 0 or k.id = any(t.ticket_ids))), '') as seats,
         p.fees, p.qty as lot_qty
  from public.transfers t join public.purchases p on p.id = t.purchase_id
  where public.is_member() and (t.user_id = auth.uid() or t.to_user = auth.uid());

-- PDFs of tickets handed over: a ticket's file is named after it
-- (<folder>/<ticket id>.pdf), so whoever holds the ticket now may read it and
-- delete it wherever it is, while their app moves it into their own folder
create or replace function public.holds_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_name, '/', 3) = '' and p_name ~ '/[^/]+\.pdf$' and exists (
    select 1 from public.tickets t where t.id = regexp_replace(split_part(p_name, '/', 2), '\.pdf$', '') and t.user_id = auth.uid()) $$;

-- which of these files of your folder a ticket still points at (anyone's: one
-- you handed over keeps its file with you until the new owner's app moves
-- it), so the app's sweep of PDFs none of your tickets point at keeps them
create or replace function public.file_in_use(p_names text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(n), '{}') from unnest(coalesce(p_names, '{}'::text[])) n
  where public.is_member() and split_part(n, '/', 1) = auth.uid()::text
    and exists (select 1 from public.tickets t where t.file_path = n) $$;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute 'drop policy if exists tickets_holder_read on storage.objects';
    execute $p$create policy tickets_holder_read on storage.objects for select to authenticated
      using (bucket_id = 'tickets' and public.is_member() and public.holds_file(name))$p$;
    execute 'drop policy if exists tickets_holder_drop on storage.objects';
    execute $p$create policy tickets_holder_drop on storage.objects for delete to authenticated
      using (bucket_id = 'tickets' and public.is_member() and public.holds_file(name))$p$;
  end if;
end $$;

-- ------------------------------------------------------ features per event
-- Each person's Features on an event (2026-12-05, docs/plans/event-features.md):
-- the boxes they ticked and their numbers. A tick turns a feature on for that
-- event with no request, listing or open page needed; the work it causes is
-- done for the team, its alerts go only to the people who ticked. The whole
-- team reads every row (a PC must know who watches what); each person writes
-- only their own. A missing key = unticked, a missing number = its default.
-- Rows go with their event (cascade) and move with it on Merge.
--   features  { seats, sectorsOpen, scanFailing, inSummary, vgStale, lastSale,
--               vgSales, vgPrice, priceWatch }: true / false (SK.features.FEATURES)
--   numbers   { vgSalesMin: 1-999 tickets (default 4), vgPricePct: 1-100 % (default 10),
--               priceWatchMin: 10-30 minutes (default: the person's Price watch setting) }
-- priceWatch (docs/plans/price-watch.md T1) is the one box whose work is not
-- the team's: only its owner's price watch PC scans for it.
-- The run that creates the table ticks "Sectors on sale" for every member on
-- every upcoming ticket-site event (that alert went to the whole team before);
-- a later run finds the table there and ticks nothing, so an untick stays.
do $$
declare fresh boolean := to_regclass('public.event_features') is null;
begin
  create table if not exists public.event_features (
    user_id    uuid not null references auth.users (id) on delete cascade,
    event_key  text not null references public.events (key) on delete cascade,
    features   jsonb not null default '{}'::jsonb,
    numbers    jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (user_id, event_key)
  );
  if fresh then
    insert into public.event_features (user_id, event_key, features)
    select m.user_id, e.key, '{"sectorsOpen": true}'::jsonb
      from public.members m cross join public.events e
     where e.site is not null and e.status <> 'cancelled'
       and (e.starts_on is null or e.starts_on >= current_date - 1)
    on conflict do nothing;
  end if;
end $$;
create index if not exists event_features_event on public.event_features (event_key);

-- keeps the nine boxes (each true / false: anything else is dropped) and the
-- three numbers (a whole number in range, else refused: bad_number); a null
-- number goes back to its default. The key list is SK.features.FEATURES's
-- (tests/db/schema.test.mjs checks they match).
create or replace function public.check_event_features() returns trigger
language plpgsql as $$
declare k text; v jsonb; f jsonb := '{}'::jsonb; n jsonb := '{}'::jsonb; lo int; hi int; x numeric;
begin
  if jsonb_typeof(new.features) = 'object' then
    for k, v in select * from jsonb_each(new.features) loop
      if k = any(array['seats', 'sectorsOpen', 'scanFailing', 'inSummary', 'vgStale', 'lastSale', 'vgSales', 'vgPrice', 'priceWatch'])
         and jsonb_typeof(v) = 'boolean' then
        f := f || jsonb_build_object(k, v);
      end if;
    end loop;
  end if;
  if jsonb_typeof(new.numbers) = 'object' then
    for k, v in select * from jsonb_each(new.numbers) loop
      continue when k not in ('vgSalesMin', 'vgPricePct', 'priceWatchMin') or jsonb_typeof(v) = 'null';
      lo := case k when 'priceWatchMin' then 10 else 1 end;
      hi := case k when 'vgSalesMin' then 999 when 'priceWatchMin' then 30 else 100 end;
      x := case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric end;
      if x is null or x <> trunc(x) or x < lo or x > hi then
        raise exception 'bad_number: % must be a whole number from % to %', k, lo, hi;
      end if;
      n := n || jsonb_build_object(k, x::int);
    end loop;
  end if;
  new.features := f;
  new.numbers := n;
  return new;
end $$;

-- the newest stored scan of each of these events of a platform (at most 200;
-- none said: viagogo, as older PCs ask), for the PCs' "Not scanned lately"
-- check (Features: Scan reminder). Asked as the caller: the team-read rule of
-- vg_scans applies.
drop function if exists public.vg_scan_latest(text[]);
create or replace function public.vg_scan_latest(p_ids text[], p_market text default 'viagogo')
returns table (vg_event_id text, scanned_at timestamptz, user_id uuid, saved_by text)
language sql stable as $$
  select distinct on (s.vg_event_id) s.vg_event_id, s.scanned_at, s.user_id, s.saved_by
    from public.vg_scans s
   where s.market = coalesce(nullif(p_market, ''), 'viagogo')
     and s.vg_event_id = any(coalesce((p_ids)[1:200], '{}'::text[]))
   order by s.vg_event_id, s.scanned_at desc $$;

-- the newest scan of each of these events that restarted its scheduled-scan
-- timer (resets, docs/plans/listing-scans.md D23), for the PC running the
-- schedule (bg/listscan.js): at most 500 ids, one platform. Asked as the
-- caller: the team-read rule of vg_scans applies.
create or replace function public.vg_scan_resets(p_ids text[], p_market text default 'viagogo')
returns table (vg_event_id text, scanned_at timestamptz, saved_by text)
language sql stable as $$
  select distinct on (s.vg_event_id) s.vg_event_id, s.scanned_at, s.saved_by
    from public.vg_scans s
   where s.market = coalesce(nullif(p_market, ''), 'viagogo') and s.resets
     and s.vg_event_id = any(coalesce((p_ids)[1:500], '{}'::text[]))
   order by s.vg_event_id, s.scanned_at desc $$;

-- ------------------------------------------------------------ price watch
-- docs/plans/price-watch.md (2026-12-17, 7.18.0). A person's price watch PC
-- compares each of their own active viagogo listings with the listings ahead
-- of it in the same section (price_comparisons, T5), and a press on Update
-- price (desktop, phone or app) asks that PC to change the price on viagogo
-- (price_updates, T7). Both are their owner's alone, and change only through
-- the functions below (no rule lets anyone write them straight).
--   price_comparisons: one row per watched listing per comparison. A new row
--     supersedes the listing's previous one (its Update button expires, PW26);
--     rows older than 10 x the event's interval go (PW19), and none is kept
--     past 5 hours (10 x 30 minutes, the longest interval).
--     ahead / new_ahead: [{ id, shown, qty, mate }] (mate: a teammate's name,
--     never an id); best: the cheapest of them.
--   price_updates: one job per press, kept 30 days (the log). from / to are
--     copied from the comparison: nobody can ask for a price of their own.
--     status: queued -> running -> done | failed (reason: a word the PCs and
--     the app turn into a sentence, SK.pricewatch.REASONS).
create table if not exists public.price_comparisons (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  listing_id    text not null,
  event_key     text references public.events (key) on delete cascade,
  vg_event_id   text not null default '',
  section       text not null default '',
  device_id     text,
  at            timestamptz not null default now(),
  currency      text not null default 'USD',
  tickets       int,
  own_real      numeric,
  own_shown     numeric,
  r             numeric,
  r_from        text,                                   -- 'scan' | 'last'
  rank          int,
  ahead_n       int not null default 0,
  best          jsonb,
  ahead         jsonb not null default '[]'::jsonb,
  new_ahead     jsonb not null default '[]'::jsonb,
  first         boolean not null default false,
  suggest       numeric,
  suggest_shown numeric,
  profit_lek    numeric,
  alerted       boolean not null default false,
  superseded_at timestamptz
);
create index if not exists price_comparisons_listing on public.price_comparisons (user_id, listing_id, id desc);
create index if not exists price_comparisons_event on public.price_comparisons (event_key);

create table if not exists public.price_updates (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  comparison_id bigint references public.price_comparisons (id) on delete set null,
  listing_id    text not null,
  event_key     text,
  device_id     text,
  from_price    numeric not null,
  to_price      numeric not null,
  currency      text not null default 'USD',
  via           text not null check (via in ('desktop', 'phone', 'app')),
  status        text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  reason        text,
  read_back     numeric,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  updated_at    timestamptz not null default now()
);
create index if not exists price_updates_user on public.price_updates (user_id, id desc);
-- one open job per listing at a time
create unique index if not exists price_updates_open on public.price_updates (listing_id) where status in ('queued', 'running');

-- a number from a json value, or null (a string, a bool or nothing is not one)
create or replace function public.json_num(p jsonb) returns numeric
language sql immutable as $$
  select case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric end $$;

-- the caller's Price watch settings (profiles.settings.priceWatch, T2):
-- the PC (one of their own, else null) and the max drop (a share, 0.01-0.25,
-- default 0.10: viagogo itself warns from 30 %)
create or replace function public.price_watch_pc(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select d.id from public.profiles p join public.devices d
      on d.id = p.settings #>> '{priceWatch,device}' and d.user_id = p.user_id
   where p.user_id = p_user $$;
create or replace function public.price_watch_max_drop(p_user uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select least(greatest(coalesce((select public.json_num(settings #> '{priceWatch,maxDrop}')
                                    from public.profiles where user_id = p_user), 0.10), 0.01), 0.25) $$;

-- the price watch PC saves one round's comparisons (T5) -> { listing id: row id }.
-- Each listing must be the caller's own; each new row supersedes that
-- listing's previous one; rows older than p_keep_min minutes (10 x the
-- event's interval: 100-300) of these listings go, and anything past 5 hours.
create or replace function public.save_price_comparisons(p_rows jsonb, p_keep_min int default 150)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); x jsonb; l public.listings; v_id bigint; v_out jsonb := '{}'::jsonb;
  v_keep int := least(greatest(coalesce(p_keep_min, 150), 100), 300); v_event text;
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'pw_rows: a list of comparisons'; end if;
  if jsonb_array_length(p_rows) > 100 then raise exception 'pw_rows: at most 100 at a time'; end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    select * into l from public.listings where listing_id = x ->> 'listing_id' and user_id = v_me and market = 'viagogo';
    if not found then raise exception 'pw_not_yours: listing % is not one of your viagogo listings', x ->> 'listing_id'; end if;
    select key into v_event from public.events where key = coalesce(nullif(x ->> 'event_key', ''), l.event_key);
    insert into public.price_comparisons (user_id, listing_id, event_key, vg_event_id, section, device_id, currency,
      tickets, own_real, own_shown, r, r_from, rank, ahead_n, best, ahead, new_ahead, first, suggest, suggest_shown,
      profit_lek, alerted)
    values (v_me, l.listing_id, v_event, coalesce(nullif(x ->> 'vg_event_id', ''), l.vg_event_id),
      coalesce(x ->> 'section', l.section, ''), nullif(x ->> 'device_id', ''), coalesce(nullif(x ->> 'currency', ''), l.currency),
      public.json_num(x -> 'tickets')::int, public.json_num(x -> 'own_real'), public.json_num(x -> 'own_shown'),
      public.json_num(x -> 'r'), case when x ->> 'r_from' in ('scan', 'last') then x ->> 'r_from' end,
      public.json_num(x -> 'rank')::int, coalesce(public.json_num(x -> 'ahead_n')::int, 0),
      case when jsonb_typeof(x -> 'best') = 'object' then x -> 'best' end,
      case when jsonb_typeof(x -> 'ahead') = 'array' then x -> 'ahead' else '[]'::jsonb end,
      case when jsonb_typeof(x -> 'new_ahead') = 'array' then x -> 'new_ahead' else '[]'::jsonb end,
      coalesce((x ->> 'first')::boolean, false),
      case when public.json_num(x -> 'suggest') > 0 then public.json_num(x -> 'suggest') end,
      public.json_num(x -> 'suggest_shown'), public.json_num(x -> 'profit_lek'),
      coalesce((x ->> 'alerted')::boolean, false))
    returning id into v_id;
    update public.price_comparisons set superseded_at = now()
     where user_id = v_me and listing_id = l.listing_id and superseded_at is null and id < v_id;
    v_out := v_out || jsonb_build_object(l.listing_id, v_id);
  end loop;
  delete from public.price_comparisons
   where user_id = v_me
     and (at < now() - interval '5 hours'
          or (at < now() - make_interval(mins => v_keep)
              and listing_id in (select e ->> 'listing_id' from jsonb_array_elements(p_rows) e)));
  return v_out;
end $$;

-- a press on Update price (T7, T9) -> the job's id. The only way a job starts:
-- it refuses a comparison that is not the caller's (or is gone), one a newer
-- comparison has replaced, one with no lower price to set, a drop over the
-- caller's max drop, no price watch PC, a listing with a job already open,
-- and a PC that has made 6 price changes in the last hour. A job left running
-- for 5 minutes (its PC went away) is failed first, so it does not block.
create or replace function public.request_price_update(p_comparison bigint, p_via text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); c public.price_comparisons; v_pc text; v_max numeric; v_id bigint;
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if coalesce(p_via, '') not in ('desktop', 'phone', 'app') then raise exception 'pw_via: desktop, phone or app'; end if;
  select * into c from public.price_comparisons where id = p_comparison and user_id = v_me;
  if not found then raise exception 'pw_not_yours: comparison % is not yours, or is gone', p_comparison; end if;
  if c.superseded_at is not null then raise exception 'pw_stale: listing % has a newer comparison', c.listing_id; end if;
  if c.suggest is null or c.own_real is null or c.suggest >= c.own_real then
    raise exception 'pw_no_suggestion: listing % has no lower price to set', c.listing_id;
  end if;
  v_max := public.price_watch_max_drop(v_me);
  if (c.own_real - c.suggest) / c.own_real > v_max + 0.0000001 then
    raise exception 'pw_max_drop: % to % is over your % %% max drop', c.own_real, c.suggest, round(v_max * 100);
  end if;
  v_pc := public.price_watch_pc(v_me);
  if v_pc is null then raise exception 'pw_no_pc: no price watch PC set'; end if;
  update public.price_updates set status = 'failed', reason = 'timeout', finished_at = now()
   where user_id = v_me and status = 'running' and started_at < now() - interval '5 minutes';
  if exists (select 1 from public.price_updates where listing_id = c.listing_id and status in ('queued', 'running')) then
    raise exception 'pw_busy: listing % has an update under way', c.listing_id;
  end if;
  if (select count(*) from public.price_updates where device_id = v_pc and started_at > now() - interval '1 hour') >= 6 then
    raise exception 'pw_limit: 6 price changes in the last hour on that PC';
  end if;
  insert into public.price_updates (user_id, comparison_id, listing_id, event_key, device_id, from_price, to_price, currency, via)
  values (v_me, c.id, c.listing_id, c.event_key, v_pc, c.own_real, c.suggest, c.currency, p_via)
  returning id into v_id;
  delete from public.price_updates where user_id = v_me and created_at < now() - interval '30 days';
  return v_id;
end $$;

-- the PC moves its own job on (T9-T11) -> true when it moved: queued ->
-- running | failed, running -> done | failed; a finished job stays finished.
-- done needs the price read back from viagogo, equal to the new one (PW25).
create or replace function public.set_price_update(p_id bigint, p_status text, p_reason text default null, p_read_back numeric default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare j public.price_updates;
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  select * into j from public.price_updates where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'pw_not_yours: job % is not yours', p_id; end if;
  if p_status = 'done' and p_read_back is distinct from j.to_price then
    raise exception 'pw_read_back: % read back, % asked', p_read_back, j.to_price;
  end if;
  if p_reason is not null and p_reason !~ '^[a-z_]{1,30}$' then raise exception 'pw_reason: a short word'; end if;
  if not ((j.status = 'queued' and p_status in ('running', 'failed'))
          or (j.status = 'running' and p_status in ('done', 'failed'))) then
    return false;
  end if;
  update public.price_updates
     set status = p_status,
         reason = case when p_status = 'failed' then coalesce(p_reason, 'other') end,
         read_back = coalesce(p_read_back, read_back),
         started_at = case when p_status = 'running' then now() else started_at end,
         finished_at = case when p_status in ('done', 'failed') then now() end
   where id = p_id;
  return true;
end $$;

-- ------------------------------------------- Get last sale now, from the app
-- (2026-12-22) The phone cannot ask viagogo: only a PC's browser may, with its
-- own viagogo cookies (bg/lastsalescan.js). So the app's Get last sale now
-- queues an ask here, and a PC asks viagogo for it, as the drawer's button
-- does: the PC doing the team's last-sales scan, else any PC that takes part
-- (LastSaleScan.asks). The sale itself is saved to vg_last_sales as always.
-- The whole team reads the asks; they change only through ask_last_sale,
-- claim_last_sale_ask and finish_last_sale_ask. Kept a day.
--   status: queued -> running -> done | failed
--   result: the PC's answer, a word SK.lastSales.answerText turns into a
--     sentence (sale, same, none, currency, blocked, signed-out, no-sell,
--     error), or timeout: no PC took it within 3 minutes, or finished it in 5.
create table if not exists public.last_sale_asks (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  vg_event_id   text not null check (vg_event_id ~ '^\d{5,}$'),
  event_key     text,
  title         text not null default '',
  event_when    text not null default '',
  device_id     text,
  status        text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  result        text,
  why           text,
  sale          jsonb,
  blocked_until timestamptz,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  updated_at    timestamptz not null default now()
);
create index if not exists last_sale_asks_event on public.last_sale_asks (vg_event_id, id desc);
-- one open ask per viagogo event at a time
create unique index if not exists last_sale_asks_open on public.last_sale_asks (vg_event_id) where status in ('queued', 'running');

-- asks no PC took in 3 minutes, or did not finish in 5 (its PC went away), fail
create or replace function public.expire_last_sale_asks()
returns void language sql security definer set search_path = public as $$
  update public.last_sale_asks set status = 'failed', result = 'timeout', finished_at = now()
   where (status = 'queued' and created_at < now() - interval '3 minutes')
      or (status = 'running' and started_at < now() - interval '5 minutes') $$;

-- a press on Get last sale now -> the ask's id. An event already being asked
-- about answers with that ask (one request to viagogo, whoever pressed); the
-- team asks at most 30 times an hour. The title and day come from the event.
create or replace function public.ask_last_sale(p_vg_event_id text, p_event_key text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_id text := regexp_replace(coalesce(p_vg_event_id, ''), '\D', '', 'g');
  v_title text := ''; v_when text := ''; v_key text; v_ask bigint;
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if length(v_id) < 5 then raise exception 'ls_event: that is not a viagogo event number'; end if;
  perform public.expire_last_sale_asks();
  select id into v_ask from public.last_sale_asks where vg_event_id = v_id and status in ('queued', 'running');
  if found then return v_ask; end if;
  if (select count(*) from public.last_sale_asks where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'ls_limit: 30 asks in the last hour for the team';
  end if;
  if p_event_key is not null then
    select key, title, date into v_key, v_title, v_when from public.events where key = p_event_key;
  end if;
  begin
    insert into public.last_sale_asks (user_id, vg_event_id, event_key, title, event_when)
    values (v_me, v_id, v_key, coalesce(v_title, ''), coalesce(v_when, ''))
    returning id into v_ask;
  exception when unique_violation then
    /* two presses at once: the other one's ask */
    select id into v_ask from public.last_sale_asks where vg_event_id = v_id and status in ('queued', 'running');
  end;
  delete from public.last_sale_asks where created_at < now() - interval '1 day';
  return v_ask;
end $$;

-- a PC takes an ask (queued -> running) -> true when it is this PC's to run.
-- Only one of your own PCs, and never an ask older than 3 minutes.
create or replace function public.claim_last_sale_ask(p_id bigint, p_device text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if not exists (select 1 from public.devices where id = p_device and user_id = auth.uid()) then
    raise exception 'ls_device: % is not one of your PCs', p_device;
  end if;
  perform public.expire_last_sale_asks();
  update public.last_sale_asks set status = 'running', device_id = p_device, started_at = now()
   where id = p_id and status = 'queued';
  return found;
end $$;

-- the PC that runs an ask gives viagogo's answer (running -> done | failed):
-- a sale, the same sale or none is done; anything else failed
create or replace function public.finish_last_sale_ask(p_id bigint, p_result text, p_why text default null,
  p_sale jsonb default null, p_blocked_until timestamptz default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if coalesce(p_result, '') !~ '^[a-z-]{1,20}$' then raise exception 'ls_result: a short word'; end if;
  update public.last_sale_asks
     set status = case when p_result in ('sale', 'same', 'none', 'currency') then 'done' else 'failed' end,
         result = p_result, why = left(p_why, 300),
         sale = case when jsonb_typeof(p_sale) = 'object' then p_sale end,
         blocked_until = p_blocked_until, finished_at = now()
   where id = p_id and status = 'running'
     and device_id in (select id from public.devices where user_id = auth.uid());
  return found;
end $$;

-- --------------------------------------------- Sync listings, from the app
-- (2026-12-22, core/listingsync.js) A listing added or changed on the phone
-- reaches Seat Tracker only when a PC reads My listings on viagogo. The app's
-- Sync listings asks one PC of yours to read them now: your Listings sync PC
-- (profiles.settings.listingSync.device), else your Price watch PC. Each job
-- is its owner's alone, and changes only through request_listing_sync and
-- set_listing_sync (no rule lets anyone write them straight). Kept 7 days.
--   status: queued -> running -> done | failed (reason: a word
--     SK.listingSync.REASONS turns into a sentence)
--   result: { read, added, changed, unseen, complete }, once done
create table if not exists public.listing_syncs (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  device_id   text not null,
  via         text not null default 'app' check (via in ('app', 'desktop', 'phone')),
  status      text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  reason      text,
  result      jsonb,
  created_at  timestamptz not null default now(),
  started_at  timestamptz,
  finished_at timestamptz,
  updated_at  timestamptz not null default now()
);
create index if not exists listing_syncs_user on public.listing_syncs (user_id, id desc);
-- one open job per person at a time
create unique index if not exists listing_syncs_open on public.listing_syncs (user_id) where status in ('queued', 'running');

-- a person's Listings sync PC: their own listingSync.device, else their Price
-- watch PC; whichever comes first that is one of their own PCs, else null
create or replace function public.listing_sync_pc(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select d.id from public.devices d where d.id = p.settings #>> '{listingSync,device}' and d.user_id = p.user_id),
    (select d.id from public.devices d where d.id = p.settings #>> '{priceWatch,device}' and d.user_id = p.user_id))
    from public.profiles p
   where p.user_id = p_user $$;

-- a person's jobs no PC took in 3 minutes, or did not finish in 5 (its PC
-- went away), fail
create or replace function public.expire_listing_syncs(p_user uuid)
returns void language sql security definer set search_path = public as $$
  update public.listing_syncs set status = 'failed', reason = 'timeout', finished_at = now()
   where user_id = p_user
     and ((status = 'queued' and created_at < now() - interval '3 minutes')
       or (status = 'running' and started_at < now() - interval '5 minutes')) $$;

-- a press on Sync listings -> the job's id. It refuses: no PC (lsync_no_pc),
-- a job already queued or running (lsync_busy), a run its PC ended less than
-- 2 minutes ago (lsync_cooldown; a job that timed out is no run), and a PC
-- not seen for 2 minutes (lsync_pc_offline: the press fails at once, it
-- never waits for the PC).
create or replace function public.request_listing_sync(p_via text default 'app')
returns bigint language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_pc text; v_seen timestamptz; v_end timestamptz; v_id bigint;
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  if coalesce(p_via, '') not in ('app', 'desktop', 'phone') then raise exception 'lsync_via: app, desktop or phone'; end if;
  v_pc := public.listing_sync_pc(v_me);
  if v_pc is null then raise exception 'lsync_no_pc: no Listings sync PC set'; end if;
  perform public.expire_listing_syncs(v_me);
  if exists (select 1 from public.listing_syncs where user_id = v_me and status in ('queued', 'running')) then
    raise exception 'lsync_busy: a listing sync is under way';
  end if;
  select max(finished_at) into v_end from public.listing_syncs
   where user_id = v_me and started_at is not null and status in ('done', 'failed') and reason is distinct from 'timeout';
  if v_end > now() - interval '2 minutes' then
    raise exception 'lsync_cooldown: % s to wait', ceil(extract(epoch from (v_end + interval '2 minutes' - now())));
  end if;
  select last_seen into v_seen from public.devices where id = v_pc;
  if v_seen is null or v_seen < now() - interval '2 minutes' then
    raise exception 'lsync_pc_offline: that PC was last seen %', coalesce(v_seen::text, 'never');
  end if;
  begin
    insert into public.listing_syncs (user_id, device_id, via) values (v_me, v_pc, p_via) returning id into v_id;
  exception when unique_violation then
    /* two presses at once: the other one is under way */
    raise exception 'lsync_busy: a listing sync is under way';
  end;
  delete from public.listing_syncs where user_id = v_me and created_at < now() - interval '7 days';
  return v_id;
end $$;

-- a job moves on -> true when it moved: queued -> running (only on the job's
-- own PC, p_device, and not once it waited 3 minutes) | failed; running ->
-- done (with its result) | failed. A finished job stays finished. Its owner
-- alone moves it: their PC runs it, any PC of theirs or the app times it out.
create or replace function public.set_listing_sync(p_id bigint, p_status text, p_reason text default null,
  p_result jsonb default null, p_device text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare j public.listing_syncs;
begin
  if not public.is_member() then raise exception 'not_member: only the team'; end if;
  select * into j from public.listing_syncs where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'lsync_not_yours: job % is not yours', p_id; end if;
  if p_reason is not null and p_reason !~ '^[a-z_]{1,30}$' then raise exception 'lsync_reason: a short word'; end if;
  if p_status = 'done' and jsonb_typeof(p_result) is distinct from 'object' then
    raise exception 'lsync_result: done needs what was read';
  end if;
  if not ((j.status = 'queued' and p_status in ('running', 'failed'))
          or (j.status = 'running' and p_status in ('done', 'failed'))) then
    return false;
  end if;
  if p_status = 'running' and (p_device is distinct from j.device_id or j.created_at < now() - interval '3 minutes') then
    return false;
  end if;
  update public.listing_syncs
     set status = p_status,
         reason = case when p_status = 'failed' then coalesce(p_reason, 'other') end,
         result = case when p_status = 'done' then p_result end,
         started_at = case when p_status = 'running' then now() else started_at end,
         finished_at = case when p_status in ('done', 'failed') then now() end
   where id = p_id;
  return true;
end $$;

-- --------------------------------------------------------- minimum profit
-- docs/plans/min-profit.md (2026-12-18). The least profit per ticket, in lek,
-- a person accepts on one of their requests or listings (M1, M4). Their own
-- alone (M5): requests are read and written by the whole team, so the number,
-- which gives away what the tickets cost, cannot be a column there. No row =
-- x1.3 of the cost (C1, worked out in core/profit.js, not stored). The lock
-- once the whole listing is sold or the event is over (M6) is the PCs' and
-- the app's to keep: only its owner ever reads the row.
--   kind 'request' -> ref is requests.id; 'listing' -> listings.listing_id.
-- A row may only name its owner's own request or listing (check_min_profit),
-- and goes with it when that request or listing is deleted.
create table if not exists public.min_profits (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('request', 'listing')),
  ref        text not null,
  lek        numeric not null check (lek >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);

create or replace function public.check_min_profit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'request' and not exists (select 1 from public.requests where id = new.ref and user_id = new.user_id) then
    raise exception 'min_not_yours: request % is not yours', new.ref;
  end if;
  if new.kind = 'listing' and not exists (select 1 from public.listings where listing_id = new.ref and user_id = new.user_id) then
    raise exception 'min_not_yours: listing % is not yours', new.ref;
  end if;
  new.lek := round(new.lek, 2);
  return new;
end $$;

drop trigger if exists min_profits_check on public.min_profits;
create trigger min_profits_check before insert or update on public.min_profits
  for each row execute function public.check_min_profit();

-- a request or listing deleted (by hand, by a teammate, or with its event)
-- takes its minimum with it; security definer, as the owner's row is theirs
-- alone and a teammate may delete a request
create or replace function public.drop_min_profit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'requests' then
    delete from public.min_profits where kind = 'request' and ref = old.id and user_id = old.user_id;
  else
    delete from public.min_profits where kind = 'listing' and ref = old.listing_id and user_id = old.user_id;
  end if;
  return old;
end $$;

drop trigger if exists requests_drop_min on public.requests;
create trigger requests_drop_min after delete on public.requests
  for each row execute function public.drop_min_profit();
drop trigger if exists listings_drop_min on public.listings;
create trigger listings_drop_min after delete on public.listings
  for each row execute function public.drop_min_profit();

-- ---------------------------------------------------------- expected payout
-- docs/plans/lot-review.md (2026-12-18). What the lot's owner expects the
-- whole lot to pay out, typed after Spent, in the lot's currency (purchases
-- .currency; the app turns it into lek at the rate of the day it was bought).
-- The lot review (core/reviews.js) judges the lot against it. Owner-only like
-- the rest of the lot (own_rows); the views that show a lot to a teammate
-- never carry it.
--   expect_payout  null: not typed; kept to the cent
--   expect_at      when it was last typed or changed (this trigger). The app
--                  locks the field at the lot's first sale (LR4, T1); a value
--                  set after that is judged "set after selling" by its time.
alter table public.purchases add column if not exists expect_payout numeric;
alter table public.purchases add column if not exists expect_at timestamptz;
do $$ begin
  alter table public.purchases add constraint purchases_expect_payout_min check (expect_payout is null or expect_payout >= 0);
exception when duplicate_object then null; end $$;

create or replace function public.stamp_expect_payout() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.expect_payout is not null then new.expect_payout := round(new.expect_payout, 2); end if;
  if new.expect_payout is null then
    new.expect_at := null;
  elsif tg_op = 'INSERT' then
    new.expect_at := now();
  elsif new.expect_payout is distinct from old.expect_payout
        and coalesce(current_setting('sk.keep_expect_at', true), '') <> 'on' then
    new.expect_at := now();
  end if;
  return new;
end $$;

drop trigger if exists purchases_expect on public.purchases;
create trigger purchases_expect before insert or update of expect_payout on public.purchases
  for each row execute function public.stamp_expect_payout();

-- ---------------------------------------------------------- section names
-- docs/plans/stubhub.md, phase 1 (2026-12-05). The names the marketplaces give
-- a venue's sections (viagogo now, StubHub from phase 2) and what each one is
-- on our map, as codes: one (a sector), several (a tribune: "Parkett" over
-- Parkett Links, Mitte and Rechts), none yet (not mapped) or Not a section
-- (how 'off': parking, packages). The team's: one list per venue (venue_id);
-- an event with no venue has its own, and an event can override a venue's
-- name (event_key). core/names.js reads them. The PC that stores a scan adds
-- the names it saw (add_section_names); anyone maps one (map_section_name)
-- or deletes it (drop_section_name), and the listings, sales and last sales
-- with that name are read again in the same step, everyone's (rematch_by).
--   name_key    the name folded (name_key, SK.names.keyOf)
--   label       the name as the platform first wrote it
--   codes       the sectors it covers, as the event's sectors or the venue's
--               sections write them (folded when compared); {} = not mapped
--   how         auto (today's rules matched it, or it is not mapped yet) |
--               picked (by a person) | off (Not a section)
--   first_seen, last_seen  the stored scans it was in (last_seen moves once a day at most)
-- (name_key, the key of a name, is defined next to norm_key, at the top)

-- The run that creates the table copies viagogo's old per-event picks in
-- (events.extra.viagogo.sectors, the drawer's "remembered" sectors: D10) as
-- picked names of the event's venue (of the event, with no venue); where two
-- events at one venue picked differently, the newest event's pick wins. A
-- later run finds the table there and copies nothing, so a name deleted stays
-- deleted (and on conflict do nothing makes a second copy harmless anyway).
do $$
declare fresh boolean := to_regclass('public.section_names') is null;
begin
  create table if not exists public.section_names (
    id          bigint generated always as identity primary key,
    venue_id    text references public.venues (id) on delete cascade,
    event_key   text references public.events (key) on delete cascade,
    market      text not null default 'viagogo',
    name_key    text not null,
    label       text not null default '',
    codes       text[] not null default '{}',
    how         text not null default 'auto',
    first_seen  timestamptz not null default now(),
    last_seen   timestamptz not null default now(),
    updated_by  uuid default auth.uid(),
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    constraint section_names_scope check ((venue_id is null) <> (event_key is null))
  );
  create unique index if not exists section_names_one on public.section_names
    (coalesce(venue_id, ''), coalesce(event_key, ''), market, name_key);
  if fresh then
    insert into public.section_names (venue_id, event_key, market, name_key, label, codes, how, updated_by)
    select distinct on (coalesce(e.venue_id, ''), coalesce(case when e.venue_id is null then e.key end, ''), public.name_key(p.key))
           e.venue_id, case when e.venue_id is null then e.key end, 'viagogo', public.name_key(p.key), upper(p.key),
           array[c.code], 'picked', e.created_by
      from public.events e
     cross join lateral jsonb_each_text(case when jsonb_typeof(e.extra -> 'viagogo' -> 'sectors') = 'object'
                                             then e.extra -> 'viagogo' -> 'sectors' else '{}'::jsonb end) p
     cross join lateral (
       select s.code from (
         select x ->> 'code' as code, coalesce(x ->> 'id', x ->> 'code') as id
           from jsonb_array_elements(case when jsonb_typeof(e.sectors) = 'array' then e.sectors else '[]'::jsonb end) x
         union all
         select x ->> 'code', x ->> 'code'
           from public.venues v, jsonb_array_elements(v.sections) x
          where v.id = e.venue_id and e.site is null
       ) s
        where s.id = p.value and coalesce(btrim(s.code), '') <> ''
        limit 1) c
     where public.name_key(p.key) <> ''
     order by coalesce(e.venue_id, ''), coalesce(case when e.venue_id is null then e.key end, ''), public.name_key(p.key),
              e.starts_on desc nulls last, e.updated_at desc
    on conflict do nothing;
  end if;
end $$;
-- the platform's own id of each name (platform_id, 2026-12-05) was never read: gone (2026-12-22)
alter table public.section_names drop column if exists platform_id;
create index if not exists section_names_event on public.section_names (event_key) where event_key is not null;

-- Every name is checked and tidied here (bad_name: …): the key is always the
-- label's; codes trimmed, each once (folded), 40 letters and 60 codes at most;
-- Not a section keeps none. Who mapped it last: who changed its codes or kind.
create or replace function public.check_section_name() returns trigger
language plpgsql as $$
declare v_c text; v_out text[] := '{}'; v_keys text[] := '{}';
begin
  new.label := btrim(coalesce(new.label, ''));
  if new.label = '' then new.label := coalesce(new.name_key, ''); end if;
  if char_length(new.label) > 120 then raise exception 'bad_name: the name is too long (120 at most)'; end if;
  new.name_key := public.name_key(new.label);
  if new.name_key = '' then raise exception 'bad_name: a name needs a letter or a digit'; end if;
  if (new.venue_id is null) = (new.event_key is null) then raise exception 'bad_name: a name belongs to a venue or to one event'; end if;
  new.market := coalesce(nullif(btrim(new.market), ''), 'viagogo');
  if new.market not in ('viagogo', 'stubhub') then raise exception 'bad_name: unknown marketplace %', new.market; end if;
  new.how := coalesce(nullif(btrim(new.how), ''), 'auto');
  if new.how not in ('auto', 'picked', 'off') then raise exception 'bad_name: unknown kind %', new.how; end if;
  foreach v_c in array coalesce(new.codes, '{}'::text[]) loop
    v_c := btrim(coalesce(v_c, ''));
    if v_c = '' or public.norm_key(v_c) = '' or public.norm_key(v_c) = any(v_keys) then continue; end if;
    if char_length(v_c) > 40 then raise exception 'bad_name: sector % is too long (40 at most)', left(v_c, 40); end if;
    v_keys := v_keys || public.norm_key(v_c);
    v_out := v_out || v_c;
  end loop;
  if cardinality(v_out) > 60 then raise exception 'bad_name: a name covers 60 sectors at most'; end if;
  new.codes := case when new.how = 'off' then '{}'::text[] else v_out end;
  -- a venue's codes shortened (rename_venue_sections) maps nothing anew: the
  -- name keeps who mapped it
  if (tg_op = 'INSERT' or new.codes is distinct from old.codes or new.how is distinct from old.how)
     and coalesce(current_setting('sk.renaming', true), '') <> 'on' then
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end $$;

drop trigger if exists section_names_check on public.section_names;
create trigger section_names_check before insert or update on public.section_names
  for each row execute function public.check_section_name();

-- The sector (its id) a section's text is on an event, through the names
-- list: the event's own name, else its venue's. One code: that sector; a
-- tribune or Not a section: none; not in the list or not mapped: the sector
-- whose code it is (sector_of_text). The SQL side of SK.viagogo.sectorFor,
-- without its looser guesses (those come back on the PC's next read).
create or replace function public.named_sector(p_event text, p_market text, p_section text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when n.id is null or (n.how <> 'off' and cardinality(n.codes) = 0) then public.sector_of_text(p_event, p_section)
    when n.how = 'off' or cardinality(n.codes) > 1 then null
    else coalesce(public.sector_of_text(p_event, n.codes[1]), public.sector_of_text(p_event, p_section))
  end
  from (select 1) one
  left join lateral (
    select s.id, s.how, s.codes from public.section_names s
     where s.market = coalesce(nullif(p_market, ''), 'viagogo') and s.name_key = public.name_key(p_section)
       and public.name_key(p_section) <> ''
       and (s.event_key = p_event or s.venue_id = (select e.venue_id from public.events e where e.key = p_event))
     order by (s.event_key is not null) desc
     limit 1) n on true
$$;

-- Read the sector of every listing, sale and last sale on these events with
-- this name again (D11), everyone's: a listing a request holds keeps its
-- request's sector, and so do its sales. -> { listings, sales, lastSales }
-- For the functions below alone (never asked straight).
create or replace function public.rematch_by(p_events text[], p_market text, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_l int := 0; v_s int := 0; v_x int := 0;
begin
  if coalesce(p_key, '') = '' or coalesce(cardinality(p_events), 0) = 0 then
    return jsonb_build_object('listings', 0, 'sales', 0, 'lastSales', 0);
  end if;
  with held as (select r.listing from public.requests r where r.listing <> ''),
  upd as (
    update public.listings l set sector_id = x.sid
      from (select l2.listing_id, public.named_sector(l2.event_key, p_market, l2.section) as sid
              from public.listings l2
             where l2.event_key = any(p_events) and l2.market = p_market and public.name_key(l2.section) = p_key
               and l2.listing_id not in (select listing from held)) x
     where l.listing_id = x.listing_id and l.sector_id is distinct from x.sid
    returning 1)
  select count(*) into v_l from upd;
  with held as (select r.listing from public.requests r where r.listing <> ''),
  upd as (
    update public.sales s set sector_id = x.sid
      from (select s2.sale_id, public.named_sector(s2.event_key, p_market, s2.section) as sid
              from public.sales s2
             where s2.event_key = any(p_events) and s2.market = p_market and public.name_key(s2.section) = p_key
               and coalesce(s2.listing_id, '') not in (select listing from held)) x
     where s.sale_id = x.sale_id and s.sector_id is distinct from x.sid
    returning 1)
  select count(*) into v_s from upd;
  if p_market = 'viagogo' then
    with upd as (
      update public.vg_last_sales v set sector_id = x.sid
        from (select v2.id, public.named_sector(v2.event_key, 'viagogo', v2.section) as sid
                from public.vg_last_sales v2
               where v2.event_key = any(p_events) and public.name_key(v2.section) = p_key) x
       where v.id = x.id and v.sector_id is distinct from x.sid
      returning 1)
    select count(*) into v_x from upd;
  end if;
  return jsonb_build_object('listings', v_l, 'sales', v_s, 'lastSales', v_x);
end $$;

-- the events a name speaks for: its event, or every event at its venue
create or replace function public.name_events(p_venue text, p_event text) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(e.key), '{}'::text[]) from public.events e
   where (p_event is not null and e.key = p_event) or (p_venue is not null and e.venue_id = p_venue)
$$;

-- Read again what one name covers (members only): after a change made
-- straight to the table. -> { listings, sales, lastSales }
create or replace function public.rematch_names(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n record;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  select * into n from public.section_names where id = p_id;
  if not found then return jsonb_build_object('listings', 0, 'sales', 0, 'lastSales', 0); end if;
  return public.rematch_by(public.name_events(n.venue_id, n.event_key), n.market, n.name_key);
end $$;

-- Map a name (D7): one sector, several (a tribune), none (how 'auto': not
-- mapped) or Not a section (how 'off'); made if it is not in the list yet
-- (an event's override: p_event with p_venue null). Read again in the same
-- step. -> { row, rematched }
-- (it took the platform's id too, p_platform, until 2026-12-22)
drop function if exists public.map_section_name(text, text, text, text, text[], text, text);
create or replace function public.map_section_name(p_venue text, p_event text, p_market text, p_label text,
  p_codes text[], p_how text default 'picked') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.section_names;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  insert into public.section_names as s (venue_id, event_key, market, name_key, label, codes, how)
  values (nullif(p_venue, ''), nullif(p_event, ''), coalesce(nullif(p_market, ''), 'viagogo'), public.name_key(p_label),
          left(btrim(coalesce(p_label, '')), 120), coalesce(p_codes, '{}'::text[]),
          coalesce(nullif(p_how, ''), 'picked'))
  on conflict (coalesce(venue_id, ''), coalesce(event_key, ''), market, name_key) do update
     set codes = excluded.codes, how = excluded.how
  returning * into v_row;
  return jsonb_build_object('row', to_jsonb(v_row),
    'rematched', public.rematch_by(public.name_events(v_row.venue_id, v_row.event_key), v_row.market, v_row.name_key));
end $$;

-- Delete a name (D3: a person can; a later scan may bring it back, not
-- mapped). What it covered is read again. -> { deleted, rematched }
create or replace function public.drop_section_name(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n record;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  delete from public.section_names where id = p_id returning * into n;
  if not found then return jsonb_build_object('deleted', false); end if;
  return jsonb_build_object('deleted', true,
    'rematched', public.rematch_by(public.name_events(n.venue_id, n.event_key), n.market, n.name_key));
end $$;

-- The names a stored scan saw (D2, D3), from the PC that stored it (or the
-- one-time build): p_names [{ label, codes }], codes only where
-- today's rules are certain (SK.names.addSeen). A new name is added (how
-- auto); one already there gets its last_seen (once a day) and its codes if
-- it was still not mapped by itself (what
-- those cover is read again then). A name a person mapped is never changed,
-- and nothing is removed. 500 names a call. -> { added, seen, filled }
create or replace function public.add_section_names(p_venue text, p_event text, p_market text, p_names jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_label text; v_codes text[]; v_row record; v_old record; v_added int := 0; v_seen int := 0; v_filled int := 0;
        v_market text := coalesce(nullif(p_market, ''), 'viagogo');
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  for v in select value from jsonb_array_elements(case when jsonb_typeof(p_names) = 'array' then p_names else '[]'::jsonb end) limit 500 loop
    v_label := left(btrim(coalesce(v ->> 'label', '')), 120);
    continue when public.name_key(v_label) = '';
    v_codes := coalesce((select array_agg(c) from jsonb_array_elements_text(
                 case when jsonb_typeof(v -> 'codes') = 'array' then v -> 'codes' else '[]'::jsonb end) c), '{}'::text[]);
    select s.how, s.codes into v_old from public.section_names s
     where coalesce(s.venue_id, '') = coalesce(nullif(p_venue, ''), '') and coalesce(s.event_key, '') = coalesce(nullif(p_event, ''), '')
       and s.market = v_market and s.name_key = public.name_key(v_label);
    insert into public.section_names as s (venue_id, event_key, market, name_key, label, codes, how)
    values (nullif(p_venue, ''), nullif(p_event, ''), v_market, public.name_key(v_label), v_label, v_codes, 'auto')
    on conflict (coalesce(venue_id, ''), coalesce(event_key, ''), market, name_key) do update
       set last_seen = greatest(s.last_seen, now()),
           codes = case when s.how = 'auto' and cardinality(s.codes) = 0 then excluded.codes else s.codes end
     where s.last_seen < now() - interval '1 day'
        or (s.how = 'auto' and cardinality(s.codes) = 0 and cardinality(excluded.codes) > 0)
    returning s.id, s.venue_id, s.event_key, s.name_key, s.codes into v_row;
    continue when not found;
    if v_old.how is null then v_added := v_added + 1; else v_seen := v_seen + 1; end if;
    if v_old.how = 'auto' and cardinality(v_old.codes) = 0 and cardinality(v_row.codes) > 0 then
      -- a name that was not mapped now is: what it covers is read again
      v_filled := v_filled + 1;
      perform public.rematch_by(public.name_events(v_row.venue_id, v_row.event_key), v_market, v_row.name_key);
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'seen', v_seen, 'filled', v_filled);
end $$;

-- ------------------------------------------ short sector names: a venue's codes
-- docs/plans/sector-short-names.md T8, S8-S11 (2026-12-11). Shorten a venue's
-- section codes (section_short: "Section 101" -> "101", "Floor General
-- Admission" -> "GA") and move everything that holds one of them, everyone's:
--   the venue's sections; on its hand-made events (no site: their sector id
--   is the code) lots, tickets, listings, sales, last sales, sector scans,
--   prices and requests, the picked sectors of their scheduled scans
--   (extra.listScan.codes) and of their stored scans (vg_scans.scope.codes),
--   the drawer's remembered sectors (extra.viagogo.sectors); and the codes of
--   the venue's section names and of its hand-made events' own names (they
--   keep who mapped them). Alerts are history: kept as they are.
-- Codes whose short names are the same (folded) become one: the code the
-- rule leaves as it is wins, else one equal to it once folded, else the first.
-- The others merge into it (merge: true): its description and stand win
-- (filled from theirs only where it has none), and so does its price. A code
-- that a rename made (GA, FS, US) with no description gets the old code as
-- its description (owner 2026-12-11, Q2).
--   p_dry  true: nothing changes; false: done in one step, only with the sig
--          of the preview (p_sig): a venue that changed since is not touched
--          and the answer is a new preview, with stale: true
-- -> { dry, stale, sig (md5 of the venue's sections), pairs: [{ from, to,
--      merge }], counts: { events, lots, tickets, listings, sales, lastSales,
--      prices, scans, requests, scopes, remembered, names } }
-- Any member may (a venue is the team's to edit); refused: not_member,
-- bad_venue (no such venue).
create or replace function public.rename_venue_sections(p_venue_id text, p_dry boolean, p_sig text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_venue public.venues;
  v_sig text;
  v_pairs jsonb;
  v_map jsonb;       -- { "<old code, folded>": "<new code>" }
  v_rank jsonb;      -- { "<old code, folded>": 1 for the code that stays, 2+ for one merged into it }
  v_secs jsonb;      -- the venue's sections after
  v_events text[];   -- its hand-made events
  v_counts jsonb;
  v_stale boolean;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  -- two people on one venue at once: the second waits, then finds it changed
  perform pg_advisory_xact_lock(hashtext('venue:' || coalesce(p_venue_id, '')));
  select * into v_venue from public.venues where id = p_venue_id;
  if not found then raise exception 'bad_venue: that venue no longer exists'; end if;
  v_sig := md5(v_venue.sections::text);
  v_stale := not coalesce(p_dry, true) and p_sig is distinct from v_sig;

  with s as (
    select x.o, btrim(coalesce(x.v ->> 'code', '')) as code, btrim(coalesce(x.v ->> 'name', '')) as name,
           btrim(coalesce(x.v ->> 'stand', '')) as stand, public.section_short(x.v ->> 'code') as short,
           public.section_rename(public.name_key(public.section_strip(x.v ->> 'code'))) is distinct from null
             and public.section_rename(public.name_key(public.section_strip(x.v ->> 'code'))) <> public.name_key(public.section_strip(x.v ->> 'code')) as renamed
      from jsonb_array_elements(case when jsonb_typeof(v_venue.sections) = 'array' then v_venue.sections else '[]'::jsonb end) with ordinality x(v, o)
  ),
  g as (
    select s.*, case when public.norm_key(s.short) = '' then public.norm_key(s.code) else public.norm_key(s.short) end as gk
      from s
  ),
  k as (
    select g.*, first_value(g.o) over w as keeper from g
    window w as (partition by g.gk order by (g.code = g.short) desc, (public.norm_key(g.code) = g.gk) desc, g.o)
  ),
  f as (
    select k.*, (select case when public.norm_key(k2.short) = '' then k2.code else k2.short end from k k2 where k2.o = k.keeper) as final
      from k
  ),
  kept as (
    select f.o, f.final as code,
           left(coalesce((select m.name from f m where m.gk = f.gk and m.name <> '' order by (m.o = f.keeper) desc, m.o limit 1),
                         (select m.code from f m where m.gk = f.gk and m.renamed order by m.o limit 1), ''), 80) as name,
           coalesce((select m.stand from f m where m.gk = f.gk and m.stand <> '' order by (m.o = f.keeper) desc, m.o limit 1), '') as stand
      from f where f.o = f.keeper
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('from', f.code, 'to', f.final, 'merge', f.o <> f.keeper) order by f.o), '[]'::jsonb)
            from f where f.code <> f.final),
         (select coalesce(jsonb_object_agg(public.norm_key(f.code), f.final), '{}'::jsonb) from f where f.code <> f.final),
         (select coalesce(jsonb_object_agg(public.norm_key(f.code), case when f.o = f.keeper then 1 else 1 + f.o end), '{}'::jsonb)
            from f where f.code <> f.final),
         (select coalesce(jsonb_agg(jsonb_build_object('code', kept.code, 'name', kept.name)
                   || case when kept.stand = '' then '{}'::jsonb else jsonb_build_object('stand', kept.stand) end order by kept.o), '[]'::jsonb)
            from kept)
    into v_pairs, v_map, v_rank, v_secs;

  v_events := coalesce((select array_agg(e.key) from public.events e where e.venue_id = p_venue_id and e.site is null), '{}'::text[]);
  v_counts := jsonb_build_object(
    'events', cardinality(v_events),
    'lots', (select count(*) from public.purchases x where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)),
    'tickets', (select count(*) from public.tickets t join public.purchases p on p.id = t.purchase_id
                 where p.event_key = any(v_events) and v_map ? public.norm_key(t.sector_id)),
    'listings', (select count(*) from public.listings x where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)),
    'sales', (select count(*) from public.sales x where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)),
    'lastSales', (select count(*) from public.vg_last_sales x where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)),
    'prices', (select count(*) from public.sector_prices x where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)),
    'scans', (select count(*) from public.scans x where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)),
    'requests', (select count(*) from public.requests x where x.event_key = any(v_events) and v_map ? public.norm_key(x.sec)),
    'scopes', (select count(*) from public.events e where e.key = any(v_events) and jsonb_typeof(e.extra -> 'listScan' -> 'codes') = 'array'
                  and exists (select 1 from jsonb_array_elements_text(e.extra -> 'listScan' -> 'codes') c where v_map ? public.norm_key(c)))
            + (select count(*) from public.vg_scans x where x.event_key = any(v_events) and jsonb_typeof(x.scope -> 'codes') = 'array'
                  and exists (select 1 from jsonb_array_elements_text(x.scope -> 'codes') c where v_map ? public.norm_key(c))),
    'remembered', (select count(*) from public.events e where e.key = any(v_events) and jsonb_typeof(e.extra -> 'viagogo' -> 'sectors') = 'object'
                  and exists (select 1 from jsonb_each_text(e.extra -> 'viagogo' -> 'sectors') x where v_map ? public.norm_key(x.value))),
    'names', (select count(*) from public.section_names n where (n.venue_id = p_venue_id or n.event_key = any(v_events))
                  and exists (select 1 from unnest(n.codes) c where v_map ? public.norm_key(c))));

  if coalesce(p_dry, true) or v_stale or jsonb_array_length(v_pairs) = 0 then
    return jsonb_build_object('dry', coalesce(p_dry, true) or v_stale, 'stale', v_stale, 'sig', v_sig, 'pairs', v_pairs, 'counts', v_counts);
  end if;

  update public.venues set sections = v_secs where id = p_venue_id;
  perform set_config('sk.renaming', 'on', true);

  update public.purchases x set sector_id = v_map ->> public.norm_key(x.sector_id)
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id);
  update public.tickets t set sector_id = v_map ->> public.norm_key(t.sector_id)
    from public.purchases p
   where p.id = t.purchase_id and p.event_key = any(v_events) and v_map ? public.norm_key(t.sector_id);
  update public.listings x set sector_id = v_map ->> public.norm_key(x.sector_id)
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id);
  update public.sales x set sector_id = v_map ->> public.norm_key(x.sector_id)
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id);
  update public.vg_last_sales x set sector_id = v_map ->> public.norm_key(x.sector_id)
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id);
  update public.requests x set sec = v_map ->> public.norm_key(x.sec)
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sec);

  -- one price (and one sector scan) per event and sector: where two land on
  -- one sector, the code that stays keeps its own, else the first one merged
  delete from public.sector_prices x
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)
     and exists (select 1 from public.sector_prices o
                  where o.event_key = x.event_key and o.sector_id <> x.sector_id
                    and public.norm_key(coalesce(v_map ->> public.norm_key(o.sector_id), o.sector_id)) = public.norm_key(v_map ->> public.norm_key(x.sector_id))
                    and coalesce((v_rank ->> public.norm_key(o.sector_id))::int, 0) < (v_rank ->> public.norm_key(x.sector_id))::int);
  update public.sector_prices x set sector_id = v_map ->> public.norm_key(x.sector_id)
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id);
  delete from public.scans x
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id)
     and exists (select 1 from public.scans o
                  where o.event_key = x.event_key and o.sector_id <> x.sector_id
                    and public.norm_key(coalesce(v_map ->> public.norm_key(o.sector_id), o.sector_id)) = public.norm_key(v_map ->> public.norm_key(x.sector_id))
                    and coalesce((v_rank ->> public.norm_key(o.sector_id))::int, 0) < (v_rank ->> public.norm_key(x.sector_id))::int);
  update public.scans x set sector_id = v_map ->> public.norm_key(x.sector_id)
   where x.event_key = any(v_events) and v_map ? public.norm_key(x.sector_id);

  update public.events e
     set extra = jsonb_set(e.extra, '{listScan,codes}',
           to_jsonb(public.map_codes(array(select jsonb_array_elements_text(e.extra -> 'listScan' -> 'codes')), v_map)))
   where e.key = any(v_events) and jsonb_typeof(e.extra -> 'listScan' -> 'codes') = 'array'
     and exists (select 1 from jsonb_array_elements_text(e.extra -> 'listScan' -> 'codes') c where v_map ? public.norm_key(c));
  update public.events e
     set extra = jsonb_set(e.extra, '{viagogo,sectors}',
           (select jsonb_object_agg(x.key, coalesce(v_map ->> public.norm_key(x.value), x.value))
              from jsonb_each_text(e.extra -> 'viagogo' -> 'sectors') x))
   where e.key = any(v_events) and jsonb_typeof(e.extra -> 'viagogo' -> 'sectors') = 'object'
     and exists (select 1 from jsonb_each_text(e.extra -> 'viagogo' -> 'sectors') x where v_map ? public.norm_key(x.value));
  update public.vg_scans x
     set scope = jsonb_set(x.scope, '{codes}', to_jsonb(public.map_codes(array(select jsonb_array_elements_text(x.scope -> 'codes')), v_map)))
   where x.event_key = any(v_events) and jsonb_typeof(x.scope -> 'codes') = 'array'
     and exists (select 1 from jsonb_array_elements_text(x.scope -> 'codes') c where v_map ? public.norm_key(c));
  update public.section_names n set codes = public.map_codes(n.codes, v_map)
   where (n.venue_id = p_venue_id or n.event_key = any(v_events))
     and exists (select 1 from unnest(n.codes) c where v_map ? public.norm_key(c));

  perform set_config('sk.renaming', '', true);
  return jsonb_build_object('dry', false, 'stale', false, 'sig', (select md5(v.sections::text) from public.venues v where v.id = p_venue_id),
    'pairs', v_pairs, 'counts', v_counts);
end $$;

-- ---------------------------------------------- venues filled from sites
-- Wembley Stadium, the Sphere and The O2 (2026-12-11 to 2026-12-17) were
-- filled here from StubHub's and viagogo's maps of them; since 2026-12-23
-- each is in supabase/maps/<id>.sql with its drawing (docs/plans/venue-maps.md).

-- ------------------------------------------------------- the 24-hour clock
-- The team reads every time on the 24-hour clock (2026-12-11), so a time a
-- site writes in 12 ("8:45 PM" in eBileta and Posttick titles, "Sat, 26 Sep
-- • 8:45 PM" on viagogo) is stored as "20:45". The extension and the app
-- turn it before saving (SK.util.to24h, the same rule: tests/db/schema.test.mjs
-- checks they agree); the trigger below does it again for every write, so a
-- PC on an older version cannot put a 12-hour time back.
--   "8:45 PM" -> "20:45", "9 pm" -> "21:00", "12:30 a.m." -> "00:30",
--   "20:45 PM" -> "20:45" (an hour past 12: the AM/PM goes); anything else is kept.
create or replace function public.to_24h(p text) returns text
language plpgsql immutable as $$
declare
  v  text := p;
  h  int;
  lead text;
  ap constant text := '\s*%s(?:[Mm]\y|\.\s?[Mm]\.)';
begin
  if v is null or v !~ '[0-9]\s*[AaPp](?:[Mm]\y|\.\s?[Mm]\.)' then return v; end if;
  for h in 1..12 loop
    lead := '(^|[^0-9.:])' || case when h < 10 then '0?' else '' end || h;
    v := regexp_replace(v, lead || ':([0-5][0-9])' || format(ap, '[Pp]'), '\1' || lpad((h % 12 + 12)::text, 2, '0') || ':\2', 'g');
    v := regexp_replace(v, lead || format(ap, '[Pp]'), '\1' || lpad((h % 12 + 12)::text, 2, '0') || ':00', 'g');
    v := regexp_replace(v, lead || ':([0-5][0-9])' || format(ap, '[Aa]'), '\1' || lpad((h % 12)::text, 2, '0') || ':\2', 'g');
    v := regexp_replace(v, lead || format(ap, '[Aa]'), '\1' || lpad((h % 12)::text, 2, '0') || ':00', 'g');
  end loop;
  v := regexp_replace(v, '(^|[^0-9.:])(1[3-9]|2[0-3]):([0-5][0-9])' || format(ap, '[AaPp]'), '\1\2:\3', 'g');
  v := regexp_replace(v, '(^|[^0-9.:])0?0:([0-5][0-9])' || format(ap, '[AaPp]'), '\100:\2', 'g');
  return v;
end $$;

-- the scanned text of each table that holds one, on the 24-hour clock
create or replace function public.clock_24h() returns trigger
language plpgsql as $$
begin
  case tg_table_name
    when 'events' then
      new.title := public.to_24h(new.title);
      new.date := public.to_24h(new.date);
    when 'catalog' then
      if jsonb_typeof(new.data -> 'title') = 'string' then
        new.data := jsonb_set(new.data, '{title}', to_jsonb(public.to_24h(new.data ->> 'title')));
      end if;
      if jsonb_typeof(new.data -> 'date') = 'string' then
        new.data := jsonb_set(new.data, '{date}', to_jsonb(public.to_24h(new.data ->> 'date')));
      end if;
    when 'listings', 'sales', 'vg_last_sales' then
      new.title := public.to_24h(new.title);
      new.event_when := public.to_24h(new.event_when);
    when 'purchases' then
      new.event_title := public.to_24h(new.event_title);
    when 'alerts' then
      new.title := public.to_24h(new.title);
      new.message := public.to_24h(new.message);
  end case;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['events', 'catalog', 'listings', 'sales', 'vg_last_sales', 'purchases', 'alerts'] loop
    execute format('drop trigger if exists clock_24h on public.%I', t);
    execute format('create trigger clock_24h before insert or update on public.%I for each row execute function public.clock_24h()', t);
  end loop;
end $$;

-- once: what was stored before, on the 24-hour clock (running it again finds
-- nothing). An event is done one by one: one that its own check now refuses
-- keeps its text instead of stopping this file.
do $$
declare r record;
begin
  for r in select key from public.events where title is distinct from public.to_24h(title) or date is distinct from public.to_24h(date) loop
    begin
      update public.events set title = public.to_24h(title), date = public.to_24h(date) where key = r.key;
    exception when others then
      raise notice 'event % keeps its 12-hour time: %', r.key, sqlerrm;
    end;
  end loop;
end $$;
update public.catalog set data = data
 where data ->> 'title' is distinct from public.to_24h(data ->> 'title') or data ->> 'date' is distinct from public.to_24h(data ->> 'date');
update public.listings set title = public.to_24h(title), event_when = public.to_24h(event_when)
 where title is distinct from public.to_24h(title) or event_when is distinct from public.to_24h(event_when);
update public.sales set title = public.to_24h(title), event_when = public.to_24h(event_when)
 where title is distinct from public.to_24h(title) or event_when is distinct from public.to_24h(event_when);
update public.vg_last_sales set title = public.to_24h(title), event_when = public.to_24h(event_when)
 where title is distinct from public.to_24h(title) or event_when is distinct from public.to_24h(event_when);
update public.purchases set event_title = public.to_24h(event_title)
 where event_title is distinct from public.to_24h(event_title);
update public.alerts set title = public.to_24h(title), message = public.to_24h(message)
 where title is distinct from public.to_24h(title) or message is distinct from public.to_24h(message);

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

drop trigger if exists event_features_check on public.event_features;
create trigger event_features_check before insert or update on public.event_features
  for each row execute function public.check_event_features();

do $$
declare t text;
begin
  foreach t in array array['team_settings', 'profiles', 'events', 'requests', 'request_state', 'event_health', 'catalog', 'leases', 'listings', 'sales', 'fx_rates', 'buy_accounts', 'purchases', 'sector_prices', 'vg_last_sales', 'tickets', 'listing_tickets', 'deposits', 'deposit_sales', 'reservations', 'shares', 'venues', 'handovers', 'transfers', 'event_features', 'section_names', 'price_updates', 'min_profits', 'last_sale_asks', 'listing_syncs'] loop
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

-- ------------------------------------------------- what's new and notes
-- docs/plans/whats-new-and-notes.md §4 and §6 (2026-12-14).
--
-- changelog: every released version of the extension and the app, with what
-- changed and where. Each copy ships its own changelog (core/changelog.js,
-- src/changelog.json) and sends it through changelog_add; the first device on
-- a new version adds it, every later call adds nothing. A released entry never
-- changes. Members read it; nobody writes the table straight.
create table if not exists public.changelog (
  product  text not null check (product in ('extension', 'app')),
  version  text not null,
  released date not null,
  items    jsonb not null,                 -- [{ type, where, by, text }]
  added_by uuid default auth.uid(),
  added_at timestamptz not null default now(),
  primary key (product, version)
);
alter table public.changelog enable row level security;
drop policy if exists changelog_read on public.changelog;
create policy changelog_read on public.changelog for select to authenticated using ((select public.is_member()));

create or replace function public.changelog_add(p_product text, p_entries jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  e jsonb;
  n int := 0;
  k int;
begin
  if not public.is_member() then raise exception 'not_member: not on the team'; end if;
  if coalesce(p_product, '') not in ('extension', 'app') then raise exception 'changelog: the product is extension or app'; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' then raise exception 'changelog: the entries must be a list'; end if;
  for e in select x from jsonb_array_elements(p_entries) x loop
    if coalesce(e ->> 'version', '') !~ '^\d{1,5}(\.\d{1,5}){0,3}$' then
      raise exception 'changelog: the version "%" is not like 7.18.0', e ->> 'version';
    end if;
    if coalesce(e ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'changelog: the date "%" of % is not like 2026-12-15', e ->> 'date', e ->> 'version';
    end if;
    begin
      perform (e ->> 'date')::date;
    exception when others then
      raise exception 'changelog: the date "%" of % is not a real date', e ->> 'date', e ->> 'version';
    end;
    if jsonb_typeof(e -> 'items') is distinct from 'array' or jsonb_array_length(e -> 'items') = 0 then
      raise exception 'changelog: % has no items', e ->> 'version';
    end if;
    insert into public.changelog (product, version, released, items)
      values (p_product, e ->> 'version', (e ->> 'date')::date, e -> 'items')
      on conflict do nothing;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end $$;

-- notes: the app's Notes button. bug, issue and idea notes are the team's;
-- a personal note is its writer's alone (the rules below, not the app, keep
-- it so). Anyone assigns a shared note or marks it done (fixed in a version);
-- only its writer changes its kind or text, or deletes it.
create table if not exists public.notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('bug', 'issue', 'idea', 'personal')),
  body        text not null check (length(btrim(body)) between 1 and 4000),
  assignee    uuid references auth.users (id) on delete set null,
  status      text not null default 'open' check (status in ('open', 'done')),
  fixed_in    text,                        -- 'extension 7.18.0' | 'app 1.0.0' | null
  done_by     uuid references auth.users (id) on delete set null,
  done_at     timestamptz,
  page        text,                        -- the app page it was written from (#/event/…)
  app_version text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists notes_assignee on public.notes (assignee) where status = 'open';

create or replace function public.check_note() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.user_id is distinct from auth.uid() and (new.kind is distinct from old.kind or new.body is distinct from old.body
        or new.page is distinct from old.page or new.app_version is distinct from old.app_version) then
      raise exception 'notes: only the writer can change that';
    end if;
    if new.user_id is distinct from old.user_id or new.created_at is distinct from old.created_at then
      raise exception 'notes: a note stays its writer''s';
    end if;
    if new.kind = 'personal' and old.kind = 'personal' and new.assignee is not null and new.assignee is distinct from old.assignee then
      raise exception 'notes: a personal note cannot be assigned';
    end if;
    if new.kind = 'personal' then new.assignee := null; end if;
    if new.status is distinct from old.status then
      new.done_by := case when new.status = 'done' then auth.uid() end;
      new.done_at := case when new.status = 'done' then now() end;
    else
      new.done_by := old.done_by;
      new.done_at := old.done_at;
    end if;
  else
    if new.kind = 'personal' and new.assignee is not null then
      raise exception 'notes: a personal note cannot be assigned';
    end if;
    new.done_by := case when new.status = 'done' then auth.uid() end;
    new.done_at := case when new.status = 'done' then now() end;
  end if;
  if new.assignee is not null and not exists (select 1 from public.members m where m.user_id = new.assignee) then
    raise exception 'notes: assign notes to team members only';
  end if;
  return new;
end $$;

drop trigger if exists check_note on public.notes;
create trigger check_note before insert or update on public.notes for each row execute function public.check_note();
drop trigger if exists touch on public.notes;
create trigger touch before update on public.notes for each row execute function public.touch_updated_at();

alter table public.notes enable row level security;
drop policy if exists notes_read on public.notes;
drop policy if exists notes_add on public.notes;
drop policy if exists notes_edit on public.notes;
drop policy if exists notes_drop on public.notes;
create policy notes_read on public.notes for select to authenticated
  using ((select public.is_member()) and (kind <> 'personal' or user_id = auth.uid()));
create policy notes_add on public.notes for insert to authenticated
  with check ((select public.is_member()) and user_id = auth.uid());
create policy notes_edit on public.notes for update to authenticated
  using ((select public.is_member()) and (kind <> 'personal' or user_id = auth.uid()))
  with check ((select public.is_member()) and (kind <> 'personal' or user_id = auth.uid()));
create policy notes_drop on public.notes for delete to authenticated
  using ((select public.is_member()) and user_id = auth.uid());

-- one small call tells a PC which tables changed since it last looked
-- ('update' first: an outdated extension is told to update, see check_client)
create or replace function public.sync_status()
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'update',   public.check_client(),
    'now',      now(),
    'member',   public.is_member(),
    'team',     (select concat(max(updated_at), '|', count(*)) from public.team_settings),
    'profiles', (select concat(max(updated_at), '|', count(*)) from public.profiles),
    'events',   (select concat(max(updated_at), '|', count(*)) from public.events),
    'venues',   (select concat(max(updated_at), '|', count(*)) from public.venues),
    'maps',     (select concat(max(updated_at), '|', count(*)) from public.venue_maps),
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
    'vgScans',  (select concat(max(created_at), '|', count(*)) from public.vg_scans),
    'vgDays',   (select concat(max(created_at), '|', count(*)) from public.vg_scan_days),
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
    -- selling for someone (2026-12-05): the money passed on (yours, and to you),
    -- and what a teammate holds or sells for you (a sale's lek in the bank
    -- changes with no change to the sale itself)
    'handovers', (select concat(max(updated_at), '|', count(*)) from public.handovers),
    'handoverItems', (select concat(max(created_at), '|', count(*)) from public.handover_items),
    'heldLots', (select concat(max(updated_at), '|', count(*)) from public.held_lots),
    'heldTickets', (select concat(max(updated_at), '|', count(*)) from public.held_tickets),
    'heldLinks', (select concat(max(updated_at), '|', count(*)) from public.held_links),
    'heldListings', (select concat(max(updated_at), '|', count(*)) from public.held_listings),
    'heldSales', (select concat(max(updated_at), '|', round(coalesce(sum(banked_all), 0), 2), '|', count(*)) from public.held_sales),
    -- transfer (phase 2): offers you made, and the ones made to you
    'transfers', (select concat(max(updated_at), '|', count(*)) from public.transfer_offers),
    -- features per event (2026-12-05): everyone's ticks, read by the team
    'eventFeatures', (select concat(max(updated_at), '|', count(*)) from public.event_features),
    -- section names (2026-12-05, docs/plans/stubhub.md phase 1): the team's
    'sectionNames', (select concat(max(updated_at), '|', count(*)) from public.section_names)
  )
  -- two objects: one jsonb_build_object takes at most 100 arguments (50 keys)
  || jsonb_build_object(
    -- price watch (2026-12-17): your comparisons and your price updates
    'priceComparisons', (select concat(max(id), '|', count(*)) from public.price_comparisons where user_id = auth.uid()),
    'priceUpdates', (select concat(max(updated_at), '|', count(*)) from public.price_updates where user_id = auth.uid()),
    -- minimum profit (2026-12-18): yours
    'minProfits', (select concat(max(updated_at), '|', count(*)) from public.min_profits where user_id = auth.uid()),
    -- Get last sale now from the app (2026-12-22): the team's asks of the last day
    'lastSaleAsks', (select concat(max(updated_at), '|', count(*)) from public.last_sale_asks),
    -- Sync listings from the app (2026-12-22): your own jobs
    'listingSyncs', (select concat(max(updated_at), '|', count(*)) from public.listing_syncs where user_id = auth.uid()),
    -- what's new and notes (docs/plans/whats-new-and-notes.md): sync_status runs as
    -- the caller, so a member's count never includes another member's personal notes
    'changelog', (select concat(max(added_at), '|', count(*)) from public.changelog),
    'notes',    (select concat(max(updated_at), '|', count(*)) from public.notes),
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
  -- A viagogo listing not seen for 120 days is long gone from viagogo, and so
  -- is a StubHub one a PC read on My listings (phase 4). A StubHub one typed
  -- in the app and never read goes only 120 days after it ended (while active
  -- it holds tickets the double-sale alarm watches).
  delete from public.listings where market = 'viagogo' and seen_at < now() - interval '120 days';
  delete from public.listings where market = 'stubhub' and coalesce(seen_by, '') not in ('', 'app') and seen_at < now() - interval '120 days';
  delete from public.listings where market = 'stubhub' and coalesce(seen_by, '') in ('', 'app') and updated_at < now() - interval '120 days'
    and btrim(status) !~* '^(active|live|pending|draft|paused|on hold)\y';
  delete from public.vg_last_sales where last_seen < now() - interval '180 days';
  -- stored viagogo scans (vg_scans) are rolled up into vg_scan_days by the
  -- PCs (compact_vg_day); days are kept until further notice
  -- (a past event's requests go by themselves: drop_past_requests, below)
$$;

-- Requests of a past event (2026-12-22). A request is for an event, so 3 days
-- after the event's day has ended at its venue (the venue's time zone, none:
-- Europe/Tirane, as SK.events.isOver) it is deleted, open or done, and with
-- it its state (request_state) and its minimum profit (requests_drop_min).
-- Its lots stay, unlinked (purchases.request_id: on delete set null); a
-- listing keeps its own minimum. An event with no day yet keeps its requests,
-- and so does a postponed one (its day may still be the old one). The PCs and
-- the app see them go at their next sync (sync_status counts them). pg_cron
-- runs it every hour (below); members cannot call it. -> how many went
create or replace function public.drop_past_requests() returns int
language sql security definer set search_path = public as $$
  with gone as (
    delete from public.requests r
     using public.events e left join public.venues v on v.id = e.venue_id
     where e.key = r.event_key and e.starts_on is not null and e.status <> 'postponed'
       and now() >= ((e.starts_on + 1)::timestamp at time zone coalesce(v.tz, 'Europe/Tirane')) + interval '3 days'
    returning 1)
  select count(*)::int from gone
$$;

-- The database runs it by itself, at minute 7 of every hour, with pg_cron
-- (Supabase has it: running this file turns it on). Running the file again
-- keeps one job: cron.schedule replaces the one of the same name. A database
-- without pg_cron (the tests' PGlite) skips this with a warning.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('seat-tracker-past-requests', '7 * * * *', 'select public.drop_past_requests()');
  else
    raise warning 'pg_cron is not available here: a past event''s requests are not deleted by themselves';
  end if;
exception when others then
  raise warning 'pg_cron could not be set up (%): a past event''s requests are not deleted by themselves', sqlerrm;
end $$;

-- ------------------------------------------------------- row level security
do $$
declare t text;
begin
  foreach t in array array['team_settings', 'profiles', 'event_numbers', 'user_counters', 'requests',
                           'request_state', 'scans', 'event_health', 'catalog', 'catalog_sites', 'devices',
                           'leases', 'alerts', 'handled_commands', 'fx_rates', 'sector_prices', 'vg_last_sales', 'venues',
                           'section_names'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_members on public.%I', t);
    -- (select …): asked once per query, not once per row (is_member also checks the PC's version)
    execute format('create policy team_members on public.%I for all to authenticated using ((select public.is_member())) with check ((select public.is_member()))', t);
  end loop;
end $$;

-- events: read, added and changed by the team, never deleted straight (no
-- policy for it): delete_event checks nobody's lots, listings, sales or open
-- requests are on it first (2026-12-04)
alter table public.events enable row level security;
drop policy if exists team_members on public.events;
drop policy if exists events_read on public.events;
drop policy if exists events_add on public.events;
drop policy if exists events_edit on public.events;
create policy events_read on public.events for select to authenticated using ((select public.is_member()));
create policy events_add on public.events for insert to authenticated with check ((select public.is_member()));
create policy events_edit on public.events for update to authenticated
  using ((select public.is_member())) with check ((select public.is_member()));

alter table public.members enable row level security;
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (public.is_member());

-- venue maps: every member reads them, only an admin writes (VM3). The SQL
-- editor, where supabase/maps/<id>.sql is pasted, is past these rules anyway.
alter table public.venue_maps enable row level security;
drop policy if exists venue_maps_read on public.venue_maps;
drop policy if exists venue_maps_write on public.venue_maps;
create policy venue_maps_read on public.venue_maps for select to authenticated using ((select public.is_member()));
create policy venue_maps_write on public.venue_maps for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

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
-- those are on, deposits with the sales they paid, reservations and the
-- minimum profits (docs/plans/min-profit.md): their owner's alone
do $$
declare t text;
begin
  foreach t in array array['buy_accounts', 'purchases', 'tickets', 'listing_tickets', 'deposits', 'deposit_sales', 'reservations', 'min_profits'] loop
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

-- handovers (money passed on) and what they cover: read by the seller and by
-- the teammate it went to; written only through save_handover / drop_handover
alter table public.handovers enable row level security;
drop policy if exists handovers_read on public.handovers;
create policy handovers_read on public.handovers for select to authenticated
  using (public.is_member() and (user_id = auth.uid() or to_user = auth.uid()));
alter table public.handover_items enable row level security;
drop policy if exists handover_items_read on public.handover_items;
create policy handover_items_read on public.handover_items for select to authenticated
  using (public.is_member() and (user_id = auth.uid()
    or exists (select 1 from public.handovers h where h.id = handover_id and h.to_user = auth.uid())));

-- transfer offers: read by who made them and who they are to; written only
-- through offer_transfer / cancel_transfer / decline_transfer / accept_transfer
alter table public.transfers enable row level security;
drop policy if exists transfers_read on public.transfers;
create policy transfers_read on public.transfers for select to authenticated
  using (public.is_member() and (user_id = auth.uid() or to_user = auth.uid()));

-- features per event: every member reads every row (a PC must know who
-- watches what); each person writes only their own
alter table public.event_features enable row level security;
drop policy if exists members_read on public.event_features;
drop policy if exists own_rows on public.event_features;
create policy members_read on public.event_features for select to authenticated using ((select public.is_member()));
create policy own_rows on public.event_features for all to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid());

-- price watch: comparisons and price updates are read by their owner alone,
-- and written only through save_price_comparisons, request_price_update and
-- set_price_update (no rule for it, and the grants below take the right away)
do $$
declare t text;
begin
  foreach t in array array['price_comparisons', 'price_updates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_read on public.%I', t);
    execute format('create policy own_read on public.%I for select to authenticated using (public.is_member() and user_id = auth.uid())', t);
  end loop;
end $$;

-- Get last sale now from the app: the team reads the asks (a teammate's PC
-- runs yours); only ask_last_sale, claim_last_sale_ask and
-- finish_last_sale_ask change them (the grants below take the right away)
alter table public.last_sale_asks enable row level security;
drop policy if exists team_read on public.last_sale_asks;
create policy team_read on public.last_sale_asks for select to authenticated using ((select public.is_member()));

-- Sync listings from the app: each job read by its owner alone; only
-- request_listing_sync and set_listing_sync change them (the grants below
-- take the right away)
alter table public.listing_syncs enable row level security;
drop policy if exists own_read on public.listing_syncs;
create policy own_read on public.listing_syncs for select to authenticated using (public.is_member() and user_id = auth.uid());

-- viagogo stored scans (each person's own before 2026-12-01) and their daily
-- records: the whole team reads them; nobody writes them straight (no policy
-- for it, and the grants below take the right away): only save_vg_scan,
-- delete_vg_scan and compact_vg_day change them (and vg_scan_enrolled: only
-- save_vg_scan)
drop policy if exists own_rows on public.vg_scans;
do $$
declare t text;
begin
  foreach t in array array['vg_scans', 'vg_scan_days', 'vg_scan_enrolled'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_read on public.%I', t);
    execute format('create policy team_read on public.%I for select to authenticated using (public.is_member())', t);
  end loop;
end $$;

-- platform layouts (docs/plans/listing-scans.md D30): the whole team reads
-- them; only put_layout writes them (the grants below take the right away)
do $$
declare t text;
begin
  foreach t in array array['platform_layouts', 'platform_event_layouts'] loop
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
-- viagogo stored scans and daily records change only through their functions (the app included)
revoke insert, update, delete on public.vg_scans, public.vg_scan_days, public.vg_scan_enrolled from authenticated;
-- and the platforms' layouts only through put_layout
revoke insert, update, delete on public.platform_layouts, public.platform_event_layouts from authenticated;
-- what a teammate holds for you is read only, and handovers change only through their functions
revoke insert, update, delete on public.held_lots, public.held_tickets, public.held_links,
  public.held_listings, public.held_sales, public.handovers, public.handover_items from authenticated;
-- and transfer offers only through theirs
revoke insert, update, delete on public.transfers, public.transfer_offers from authenticated;
revoke insert, update, delete on public.changelog from authenticated;
-- price watch: through its functions only
revoke insert, update, delete on public.price_comparisons, public.price_updates from authenticated;
-- Get last sale now from the app: through its functions only
revoke insert, update, delete on public.last_sale_asks from authenticated;
-- Sync listings from the app: through its functions only
revoke insert, update, delete on public.listing_syncs from authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.version_key(text), public.required_update(), public.client_version(),
  public.client_outdated(), public.check_client() to authenticated;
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
  public.save_vg_scan(jsonb, bigint, boolean), public.delete_vg_scan(bigint, bigint, jsonb),
  public.compact_vg_day(text, date, bigint[], jsonb, text), public.scan_lock(text, text),
  public.put_layout(text, text, jsonb, text) to authenticated;
grant execute on function public.norm_key(text), public.match_venue(text), public.check_venue(), public.check_event(),
  public.check_request_event(), public.delete_event(text), public.vg_ids_of(jsonb), public.event_of_vg(text),
  public.sh_ids_of(jsonb), public.event_of_market(text, text),
  public.sector_of_text(text, text), public.link_event_items(text, boolean, text[], text[], text[]),
  public.merge_into_site_event(text, text, boolean) to authenticated;
-- selling for someone: the "held for me" questions, the mark's check and the
-- handovers' functions. The helpers that answer for anyone (whose a ticket
-- is, by key) are for the functions and views above alone, never asked
-- straight (Supabase gives new functions to authenticated by default: taken back)
grant execute on function public.mark_key(uuid, text), public.held_ticket(text), public.held_lot(text), public.held_listing(text),
  public.held_sale(text), public.check_for(), public.save_handover(text, jsonb, text[]), public.drop_handover(text) to authenticated;
revoke execute on function public.ticket_key(text), public.lot_for(text, text), public.counted_for(uuid, text, text, text),
  public.listing_for(text, text), public.sale_for(text, text), public.mark_locked(text, text) from authenticated, anon, public;
-- transfer (phase 2): its four functions, and the PDF rules (who holds a
-- file, which files are still in use); the check reads any lot: for them alone
grant execute on function public.offer_transfer(text, text, uuid, text[], int), public.cancel_transfer(text),
  public.decline_transfer(text), public.accept_transfer(text, text, text), public.holds_file(text),
  public.file_in_use(text[]) to authenticated;
revoke execute on function public.transfer_check(text, text[], int) from authenticated, anon, public;
-- features per event: the check of a row, and the newest stored scan per viagogo event
grant execute on function public.check_event_features(), public.vg_scan_latest(text[], text), public.vg_scan_resets(text[], text) to authenticated;
grant execute on function public.changelog_add(text, jsonb) to authenticated;
-- section names: the key, the check, the lookup, and mapping, deleting and
-- adding names (each reads again what the name covers); the step that does
-- that reading is theirs alone
grant execute on function public.name_key(text), public.check_section_name(), public.named_sector(text, text, text),
  public.name_events(text, text), public.rematch_names(bigint),
  public.map_section_name(text, text, text, text, text[], text), public.drop_section_name(bigint),
  public.add_section_names(text, text, text, jsonb) to authenticated;
revoke execute on function public.rematch_by(text[], text, text) from authenticated, anon, public;
-- short sector names (docs/plans/sector-short-names.md): the rule, for the
-- app too, and the venue's Shorten names (members only, checked inside)
grant execute on function public.section_strip(text), public.section_rename(text), public.section_short(text),
  public.map_codes(text[], jsonb), public.rename_venue_sections(text, boolean, text) to authenticated;
-- the 24-hour clock: the rule (the app may read it too) and the trigger that keeps every write on it
grant execute on function public.to_24h(text), public.clock_24h() to authenticated;
-- venue maps (docs/plans/venue-maps.md): who is an admin, and the drawing's check
grant execute on function public.is_admin(), public.check_venue_map() to authenticated;
-- price watch (docs/plans/price-watch.md): saving a round, a press, the PC's
-- step; the settings lookups answer for anyone, so they are the functions' alone
grant execute on function public.json_num(jsonb), public.save_price_comparisons(jsonb, int),
  public.request_price_update(bigint, text), public.set_price_update(bigint, text, text, numeric) to authenticated;
-- Get last sale now from the app: a press, and the PC's two steps
grant execute on function public.ask_last_sale(text, text), public.claim_last_sale_ask(bigint, text),
  public.finish_last_sale_ask(bigint, text, text, jsonb, timestamptz) to authenticated;
revoke execute on function public.expire_last_sale_asks() from authenticated, anon, public;
-- Sync listings from the app: a press, and a job's step; the PC lookup and the
-- time-out are the functions' own
grant execute on function public.request_listing_sync(text), public.set_listing_sync(bigint, text, text, jsonb, text) to authenticated;
revoke execute on function public.listing_sync_pc(uuid), public.expire_listing_syncs(uuid) from authenticated, anon, public;
-- minimum profit (docs/plans/min-profit.md): its two triggers
grant execute on function public.check_min_profit(), public.drop_min_profit() to authenticated;
revoke execute on function public.price_watch_pc(uuid), public.price_watch_max_drop(uuid) from authenticated, anon, public;
-- a past event's requests: pg_cron's alone (it runs as the database owner)
revoke execute on function public.drop_past_requests() from authenticated, anon, public;

-- ------------------------------------------------------------ the team
-- Who is on the team lives in supabase/team.sql, kept off GitHub because it
-- holds real emails. Make it once from supabase/team.example.sql, put the
-- team's emails in, and run it after this file whenever someone joins.
-- Nothing in this file removes a member, so running it again keeps the team.
