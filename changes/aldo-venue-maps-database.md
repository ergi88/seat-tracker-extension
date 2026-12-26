---
type: feature
where: database
by: Aldo
---
Venue maps now live in the database, so a new venue's map reaches the app as soon as its SQL file from supabase/maps/ runs in Supabase, with no app deploy or Store upload. Only team admins can add or change a map. A broken map is refused before it is saved.
