-- >>> drawing (scripts/map-sql.mjs writes this block from istanbul-congress-center.json: change the JSON, not this)
-- ====================================================================
-- Seat Tracker · venue map: Istanbul Congress Center   (supabase/maps/istanbul-congress-center.sql)
-- Paste in the Supabase SQL editor, after schema.sql. Safe to run again:
-- the drawing is replaced only when it changed, and the venue below only
-- filled where it is empty. docs/maps.md says how this file is made.
-- ====================================================================
insert into public.venue_maps (id, name, drawing)
values ('istanbul-congress-center', $n$Istanbul Congress Center$n$, $map${"id":"istanbul-congress-center","name":"Istanbul Congress Center","names":["Istanbul Congress Center"],"sites":["posttick"],"viewBox":[-45,-30,1715,2220],"outline":"M 240 -15 L 1370 -15 L 1405 180 L 1582 452 L 1581 640 L 1556 838 L 1657 1118 L 1641 1383 L 1641 1989 L 1523 2093 L 1281 2117 L 1286 2152 L 1140 2164 L 1027 2169 L 862 2175 L 754 2175 L 559 2169 L 337 2153 L 350 2119 L 103 2094 L -15 1989 L -15 1384 L -32 1120 L 72 829 L 43 638 L 42 452 L 220 178 Z","stage":{"x":268,"y":1,"w":1073,"h":147,"label":"STAGE"},"sections":[{"code":"VIP C","shape":"poly","points":[[234,196],[306,207],[396,218],[481,228],[558,234],[558,866],[479,862],[387,855],[201,832],[68,632],[67,460]],"label":{"x":315,"y":543,"size":38,"rotate":0}},{"code":"VIP B","shape":"poly","points":[[558,234],[689,242],[827,244],[974,241],[1065,234],[1065,905],[962,910],[826,913],[683,911],[558,905]],"label":{"x":812,"y":553,"size":38,"rotate":0}},{"code":"VIP A","shape":"poly","points":[[1390,197],[1318,208],[1227,219],[1142,228],[1065,234],[1065,866],[1145,863],[1236,855],[1423,832],[1556,632],[1557,460]],"label":{"x":1309,"y":544,"size":38,"rotate":0}},{"code":"C","shape":"poly","points":[[534,904],[432,896],[260,878],[90,852],[-7,1122],[10,1374],[162,1398],[312,1415],[417,1424],[471,1256],[460,1217],[502,1081],[492,1045]],"label":{"x":262,"y":1140,"size":44,"rotate":0}},{"code":"B","shape":"poly","points":[[1091,904],[1041,908],[939,912],[848,913],[743,913],[635,910],[535,905],[492,1045],[502,1081],[460,1217],[471,1256],[417,1424],[517,1432],[671,1439],[831,1442],[986,1439],[1133,1431],[1208,1424],[1155,1256],[1165,1217],[1123,1081],[1133,1045]],"label":{"x":814,"y":1172,"size":44,"rotate":0}},{"code":"A","shape":"poly","points":[[1092,904],[1193,896],[1366,878],[1536,851],[1632,1121],[1616,1374],[1463,1397],[1313,1415],[1209,1424],[1155,1255],[1165,1217],[1124,1081],[1134,1045]],"label":{"x":1364,"y":1140,"size":44,"rotate":0}},{"code":"F","shape":"poly","points":[[10,1375],[10,1978],[114,2070],[379,2095],[436,1923],[432,1846],[465,1752],[452,1713],[483,1610],[473,1571],[521,1432],[432,1426],[290,1413],[128,1393]],"label":{"x":256,"y":1745,"size":44,"rotate":0}},{"code":"E","shape":"poly","points":[[519,1432],[617,1437],[745,1442],[864,1442],[955,1440],[1036,1437],[1106,1433],[1152,1571],[1142,1610],[1174,1712],[1161,1751],[1193,1846],[1190,1922],[1257,2129],[1138,2139],[1026,2144],[862,2150],[754,2150],[561,2144],[369,2130],[436,1923],[432,1846],[465,1752],[452,1713],[483,1610],[473,1571]],"label":{"x":813,"y":1795,"size":44,"rotate":0}},{"code":"D","shape":"poly","points":[[1616,1374],[1616,1978],[1511,2070],[1246,2095],[1190,1922],[1193,1846],[1161,1751],[1174,1712],[1142,1610],[1152,1571],[1106,1433],[1193,1426],[1335,1412],[1497,1392]],"label":{"x":1371,"y":1743,"size":44,"rotate":0}}],"offMap":[]}$map$::jsonb)
on conflict (id) do update set name = excluded.name, drawing = excluded.drawing
 where public.venue_maps.drawing is distinct from excluded.drawing or public.venue_maps.name is distinct from excluded.name;
-- <<< drawing

-- ------------------------------------------------------------ the venue
-- Istanbul Congress Center, Istanbul: seeded into the first venues table (schema.sql until
-- 2026-12-23), with its sections as the site spells them. Made only when no
-- venue has this id, or this name in this city: a venue the team set up or
-- changed keeps what they set, and one the team deleted stays deleted
-- (venue_seeds, schema.sql).
insert into public.venues (id, name, city, country, tz, kind, aliases, map_id, sections)
select * from (values
  ('istanbul-congress-center', 'Istanbul Congress Center', 'Istanbul', 'TR', 'Europe/Istanbul', 'theatre', array['Istanbul Congress Center'], 'istanbul-congress-center',
   '[{"code":"VIP C","name":""},{"code":"VIP B","name":""},{"code":"VIP A","name":""},{"code":"C","name":""},{"code":"B","name":""},{"code":"A","name":""},{"code":"F","name":""},{"code":"E","name":""},{"code":"D","name":""}]'::jsonb)
) v (id, name, city, country, tz, kind, aliases, map_id, sections)
 where not exists (select 1 from public.venue_seeds s where s.id = v.id)
on conflict do nothing;
insert into public.venue_seeds (id) values ('istanbul-congress-center') on conflict do nothing;
