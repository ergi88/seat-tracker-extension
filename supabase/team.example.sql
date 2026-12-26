-- The team: who may use Seat Tracker. Copy this file to team.sql (which
-- git ignores) and put the real emails in, lower case.
-- Run in Supabase's SQL editor after schema.sql, and again whenever you add
-- someone: they must have signed up (Authentication -> Users) first.
insert into public.members (user_id, email)
select id, email from auth.users
where lower(email) in ('owner@example.com', 'mate@example.com')
on conflict (user_id) do nothing;

-- shows who is on the team: every email above should be listed
select m.email, m.added_at from public.members m order by m.added_at;

-- Optional: a team admin may add and change venue maps (supabase/maps/) from
-- the app or the API later. Pasting a maps file in the SQL editor needs no role.
-- update public.members set role = 'admin' where lower(email) = 'owner@example.com';
