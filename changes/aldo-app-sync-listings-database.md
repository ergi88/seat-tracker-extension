---
type: feature
where: database
by: Aldo
---
The database keeps each person's Sync listings jobs for 7 days, read by their owner alone and changed only through request_listing_sync and set_listing_sync, which refuse a press when no PC is set, the PC has not been seen for 2 minutes, one is under way, or the last run ended less than 2 minutes ago. Run supabase/schema.sql in Supabase before this version goes out.
