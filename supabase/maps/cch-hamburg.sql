-- >>> drawing (scripts/map-sql.mjs writes this block from cch-hamburg.json: change the JSON, not this)
-- ====================================================================
-- Seat Tracker · venue map: CCH - Congress Center Hamburg   (supabase/maps/cch-hamburg.sql)
-- Paste in the Supabase SQL editor, after schema.sql. Safe to run again:
-- the drawing is replaced only when it changed, and the venue below only
-- filled where it is empty. docs/maps.md says how this file is made.
-- ====================================================================
insert into public.venue_maps (id, name, drawing)
values ('cch-hamburg', $n$CCH - Congress Center Hamburg$n$, $map${"id":"cch-hamburg","name":"CCH - Congress Center Hamburg","names":["CCH - Congress Center Hamburg","Congress Center Hamburg"],"sites":["posttick"],"viewBox":[-45,-100,1777,1360],"outline":"M -15 554 L -12 335 L -9 62 L 246 -13 L 271 -14 L 536 -15 L 561 -14 L 816 62 L 819 334 L 822 554 L 810 667 L 608 1177 L 396 1236 L 172 1175 L -6 651 Z M 865 554 L 868 335 L 871 62 L 1126 -13 L 1151 -14 L 1416 -15 L 1441 -14 L 1696 62 L 1699 334 L 1702 554 L 1690 667 L 1488 1177 L 1276 1236 L 1052 1175 L 874 651 Z","stage":[{"points":[[597,1028],[597,1165],[396,1221],[183,1163],[183,1031],[311,974],[482,975]],"label":"STAGE","lx":390,"ly":1105},{"points":[[1477,1028],[1477,1165],[1276,1221],[1063,1163],[1063,1031],[1191,974],[1362,975]],"label":"STAGE","lx":1270,"ly":1105}],"texts":[{"x":403,"y":-55,"text":"PARKETT","size":40},{"x":1283,"y":-55,"text":"RANG","size":40}],"sections":[{"code":"Parkett Links","shape":"poly","points":[[482,975],[556,573],[795,656],[597,1028]],"label":{"x":609,"y":794,"size":30,"rotate":19}},{"code":"Parkett Mitte","shape":"poly","points":[[482,975],[312,975],[244,573],[556,573]],"label":{"x":396,"y":780,"size":28,"rotate":0}},{"code":"Parkett Rechts","shape":"poly","points":[[311,974],[244,572],[9,648],[183,1031]],"label":{"x":180,"y":784,"size":30,"rotate":-19}},{"code":"Hochparkett Mitte","shape":"poly","points":[[244,573],[244,131],[555,132],[556,573]],"label":{"x":396,"y":350,"size":28,"rotate":0}},{"code":"Hochparkett Links","shape":"poly","points":[[556,580],[795,663],[770,207],[555,139]],"label":{"x":660,"y":404,"size":28,"rotate":90,"bx":600,"by":250}},{"code":"Hochparkett Rechts","shape":"poly","points":[[244,572],[9,648],[29,200],[244,132]],"label":{"x":140,"y":394,"size":28,"rotate":-90,"bx":205,"by":250}},{"code":"Rang Rechts","shape":"poly","points":[[883,335],[1015,277],[1128,253],[1151,254],[1151,1],[1128,2],[886,73]],"label":{"x":1011,"y":156,"size":30,"rotate":0}},{"code":"Rang Mitte","shape":"poly","points":[[1151,254],[1416,254],[1416,1],[1151,1]],"label":{"x":1284,"y":173,"size":30,"rotate":0}},{"code":"Rang Links","shape":"poly","points":[[1684,335],[1552,277],[1439,253],[1416,253],[1416,1],[1439,1],[1681,73]],"label":{"x":1556,"y":155,"size":30,"rotate":0}},{"code":"Seitenrang Rechts","shape":"poly","points":[[1002,817],[1065,789],[949,526],[991,499],[991,288],[883,335],[881,553]],"label":{"x":915,"y":440,"size":22,"rotate":-90,"bx":962,"by":345}},{"code":"Seitenrang Links","shape":"poly","points":[[1565,817],[1503,789],[1618,525],[1576,499],[1576,287],[1684,335],[1687,553]],"label":{"x":1652,"y":440,"size":22,"rotate":90,"bx":1605,"by":345}}],"offMap":[]}$map$::jsonb)
on conflict (id) do update set name = excluded.name, drawing = excluded.drawing
 where public.venue_maps.drawing is distinct from excluded.drawing or public.venue_maps.name is distinct from excluded.name;
-- <<< drawing

-- ------------------------------------------------------------ the venue
-- CCH - Congress Center Hamburg, Hamburg: seeded into the first venues table (schema.sql until
-- 2026-12-23), with its sections as the site spells them. Made only when no
-- venue has this id, or this name in this city: a venue the team set up or
-- changed keeps what they set, and one the team deleted stays deleted
-- (venue_seeds, schema.sql).
insert into public.venues (id, name, city, country, tz, kind, aliases, map_id, sections)
select * from (values
  ('cch-hamburg', 'CCH - Congress Center Hamburg', 'Hamburg', 'DE', 'Europe/Berlin', 'theatre', array['CCH - Congress Center Hamburg', 'Congress Center Hamburg'], 'cch-hamburg',
   '[{"code":"Parkett Links","name":""},{"code":"Parkett Mitte","name":""},{"code":"Parkett Rechts","name":""},{"code":"Hochparkett Mitte","name":""},{"code":"Hochparkett Links","name":""},{"code":"Hochparkett Rechts","name":""},{"code":"Rang Rechts","name":""},{"code":"Rang Mitte","name":""},{"code":"Rang Links","name":""},{"code":"Seitenrang Rechts","name":""},{"code":"Seitenrang Links","name":""}]'::jsonb)
) v (id, name, city, country, tz, kind, aliases, map_id, sections)
 where not exists (select 1 from public.venue_seeds s where s.id = v.id)
on conflict do nothing;
insert into public.venue_seeds (id) values ('cch-hamburg') on conflict do nothing;
