---
type: feature
where: database
by: Aldo
---
The database keeps each lot's fees (never below 0) beside its face value, shows them on shared and held lots and on transfer offers, and splits them with the tickets when part of a lot is transferred. Lots from before have no fees. Run supabase/schema.sql in Supabase before this version goes out.
