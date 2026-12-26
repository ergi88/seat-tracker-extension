-- >>> drawing (scripts/map-sql.mjs writes this block from kongreseve.json: change the JSON, not this)
-- ====================================================================
-- Seat Tracker · venue map: Pallati i Kongreseve   (supabase/maps/kongreseve.sql)
-- Paste in the Supabase SQL editor, after schema.sql. Safe to run again:
-- the drawing is replaced only when it changed, and the venue below only
-- filled where it is empty. docs/maps.md says how this file is made.
-- ====================================================================
insert into public.venue_maps (id, name, drawing)
values ('kongreseve', $n$Pallati i Kongreseve$n$, $map${"id":"kongreseve","name":"Pallati i Kongreseve","names":["Kongreseve"],"sites":["posttick"],"viewBox":[-10,150,1390,1035],"outline":"M 465 168 L 905 173 L 1032 207 L 1190 365 C 1270 540 1330 680 1358 775 C 1320 900 1260 1010 1195 1085 L 845 1168 L 510 1168 L 165 1075 C 90 990 30 880 5 765 C 60 610 120 470 180 340 L 335 198 Z","stage":{"x":522,"y":977,"w":309,"h":160,"label":"SKENA"},"sections":[{"code":"D1","shape":"poly","points":[[355,228],[473,203],[510,425],[410,442],[300,475],[225,515],[200,462],[196,420],[215,355]],"label":{"x":350,"y":348,"size":26,"rotate":0}},{"code":"D2","shape":"poly","points":[[515,218],[685,210],[852,218],[818,422],[690,413],[550,422]],"label":{"x":682,"y":305,"size":26,"rotate":0}},{"code":"D3","shape":"poly","points":[[895,208],[1015,237],[1155,375],[1170,410],[1168,462],[1140,525],[1040,488],[940,455],[857,433]],"label":{"x":1012,"y":356,"size":26,"rotate":0}},{"code":"A5","shape":"poly","points":[[551,490],[813,490],[770,670],[690,666],[594,670]],"label":{"x":681,"y":560,"size":24,"rotate":0}},{"code":"A4","shape":"poly","points":[[380,600],[463,573],[478,693],[380,728],[295,763],[318,695],[345,640]],"label":{"x":390,"y":655,"size":24,"rotate":0}},{"code":"A6","shape":"poly","points":[[892,573],[975,600],[1010,640],[1038,695],[1060,763],[972,728],[878,693]],"label":{"x":965,"y":655,"size":24,"rotate":0}},{"code":"A2","shape":"poly","points":[[535,708],[680,695],[825,708],[779,865],[680,856],[580,865]],"label":{"x":679,"y":768,"size":24,"rotate":0}},{"code":"A1","shape":"poly","points":[[267,800],[380,750],[488,716],[548,888],[450,920],[370,960],[297,1018],[270,980],[262,880]],"label":{"x":400,"y":850,"size":24,"rotate":0}},{"code":"A3","shape":"poly","points":[[862,722],[985,760],[1090,805],[1095,880],[1090,960],[1060,1022],[970,958],[880,915],[810,893]],"label":{"x":955,"y":855,"size":24,"rotate":0}},{"code":"B","shape":"poly","points":[[35,765],[110,700],[200,645],[318,587],[322,605],[270,670],[240,750],[222,860],[222,950],[235,1012],[192,1055],[140,1000],[95,930],[60,850]],"label":{"x":150,"y":820,"size":26,"rotate":0}},{"code":"C","shape":"poly","points":[[1040,598],[1110,625],[1200,680],[1325,775],[1300,860],[1260,950],[1210,1020],[1168,1065],[1125,1018],[1135,940],[1135,850],[1110,760],[1080,680],[1040,610]],"label":{"x":1215,"y":830,"size":26,"rotate":0}}],"offMap":[]}$map$::jsonb)
on conflict (id) do update set name = excluded.name, drawing = excluded.drawing
 where public.venue_maps.drawing is distinct from excluded.drawing or public.venue_maps.name is distinct from excluded.name;
-- <<< drawing

-- ------------------------------------------------------------ the venue
-- Pallati i Kongreseve, Tirana: seeded into the first venues table (schema.sql until
-- 2026-12-23), with its sections as the site spells them. Made only when no
-- venue has this id, or this name in this city: a venue the team set up or
-- changed keeps what they set, and one the team deleted stays deleted
-- (venue_seeds, schema.sql).
insert into public.venues (id, name, city, country, tz, kind, aliases, map_id, sections)
select * from (values
  ('kongreseve', 'Pallati i Kongreseve', 'Tirana', 'AL', 'Europe/Tirane', 'theatre', array['Kongreseve'], 'kongreseve',
   '[{"code":"D1","name":""},{"code":"D2","name":""},{"code":"D3","name":""},{"code":"A5","name":""},{"code":"A4","name":""},{"code":"A6","name":""},{"code":"A2","name":""},{"code":"A1","name":""},{"code":"A3","name":""},{"code":"B","name":""},{"code":"C","name":""}]'::jsonb)
) v (id, name, city, country, tz, kind, aliases, map_id, sections)
 where not exists (select 1 from public.venue_seeds s where s.id = v.id)
on conflict do nothing;
insert into public.venue_seeds (id) values ('kongreseve') on conflict do nothing;
