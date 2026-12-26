-- >>> drawing (scripts/map-sql.mjs writes this block from sphere.json: change the JSON, not this)
-- ====================================================================
-- Seat Tracker · venue map: Sphere at The Venetian Resort   (supabase/maps/sphere.sql)
-- Paste in the Supabase SQL editor, after schema.sql. Safe to run again:
-- the drawing is replaced only when it changed, and the venue below only
-- filled where it is empty. docs/maps.md says how this file is made.
-- ====================================================================
insert into public.venue_maps (id, name, drawing)
values ('sphere', $n$Sphere at The Venetian Resort$n$, $map${"id":"sphere","name":"Sphere at The Venetian Resort","names":["Sphere at The Venetian Resort","Sphere"],"sites":[],"viewBox":[-30,-30,1610,1840],"outline":"M 9 1013 L 63 516 L 88 441 L 123 371 L 167 306 L 228 235 L 295 179 L 389 117 L 721 17 L 754 11 L 788 11 L 821 15 L 1159 117 L 1244 172 L 1315 233 L 1381 306 L 1424 372 L 1459 441 L 1485 516 L 1539 1001 L 1527 1117 L 1498 1234 L 1460 1332 L 1431 1386 L 1399 1437 L 1365 1485 L 1322 1536 L 1279 1579 L 1233 1619 L 1184 1654 L 1132 1686 L 1068 1718 L 1013 1739 L 950 1759 L 890 1770 L 827 1778 L 774 1780 L 721 1778 L 664 1771 L 597 1759 L 534 1739 L 478 1717 L 419 1688 L 367 1656 L 318 1621 L 272 1582 L 228 1539 L 185 1488 L 150 1440 L 118 1388 L 89 1335 L 46 1222 L 21 1122 Z","stage":{"points":[[869,189],[889,169],[901,151],[907,131],[907,111],[901,89],[888,70],[869,53],[845,40],[818,30],[787,26],[755,26],[725,32],[698,42],[675,56],[657,74],[645,94],[640,120],[645,146],[659,169],[680,188],[659,219],[646,268],[668,271],[679,227],[699,199],[737,212],[774,215],[811,212],[849,199],[869,227],[880,271],[902,268],[889,219]],"label":"STAGE","lx":774,"ly":120},"sections":[{"code":"GA","shape":"poly","points":[[1235,184],[1153,131],[924,131],[914,161],[891,190],[909,226],[920,282],[866,289],[858,244],[844,219],[813,228],[774,232],[738,228],[704,219],[691,244],[682,289],[628,282],[639,226],[657,190],[634,161],[624,131],[395,131],[304,191],[239,246],[275,284],[315,320],[362,356],[412,387],[444,331],[536,382],[509,435],[586,461],[660,477],[741,485],[820,485],[876,479],[929,469],[984,454],[1040,434],[1011,380],[1107,330],[1137,385],[1185,353],[1253,299],[1305,244]],"label":{"x":774,"y":365,"size":40,"rotate":0},"stand":"Floor General Admission"},{"code":"101","shape":"poly","points":[[182,602],[360,360],[297,311],[234,252],[179,315],[136,379],[102,447],[78,519],[127,561]],"label":{"x":241,"y":376,"size":30,"rotate":0},"stand":"Level 100"},{"code":"102","shape":"poly","points":[[316,681],[453,416],[365,363],[187,605],[248,644]],"label":{"x":287,"y":586,"size":30,"rotate":0},"stand":"Level 100"},{"code":"103","shape":"poly","points":[[555,459],[458,419],[321,684],[389,714],[462,741]],"label":{"x":418,"y":650,"size":30,"rotate":0},"stand":"Level 100"},{"code":"104","shape":"poly","points":[[594,471],[560,461],[468,742],[535,761],[597,774],[649,484]],"label":{"x":547,"y":700,"size":30,"rotate":0},"stand":"Level 100"},{"code":"105","shape":"poly","points":[[771,495],[713,493],[655,485],[603,775],[689,786],[771,789]],"label":{"x":694,"y":709,"size":30,"rotate":0},"stand":"Level 100"},{"code":"106","shape":"poly","points":[[893,485],[835,493],[777,495],[777,789],[864,785],[945,775]],"label":{"x":854,"y":708,"size":30,"rotate":0},"stand":"Level 100"},{"code":"107","shape":"poly","points":[[954,471],[899,484],[951,774],[1018,759],[1080,742],[987,461]],"label":{"x":1001,"y":699,"size":30,"rotate":0},"stand":"Level 100"},{"code":"108","shape":"poly","points":[[1089,419],[993,459],[1086,740],[1159,714],[1227,684]],"label":{"x":1130,"y":650,"size":30,"rotate":0},"stand":"Level 100"},{"code":"109","shape":"poly","points":[[1232,681],[1294,647],[1354,609],[1178,366],[1094,416]],"label":{"x":1259,"y":591,"size":30,"rotate":0},"stand":"Level 100"},{"code":"110","shape":"poly","points":[[1314,252],[1251,310],[1183,363],[1359,606],[1416,564],[1470,519],[1445,447],[1411,379],[1369,315]],"label":{"x":1305,"y":380,"size":30,"rotate":0},"stand":"Level 100"},{"code":"201","shape":"poly","points":[[102,911],[239,726],[197,683],[160,635],[125,688],[97,739],[71,798],[52,853]],"label":{"x":165,"y":731,"size":30,"rotate":0},"stand":"Level 200"},{"code":"202","shape":"poly","points":[[190,986],[225,1009],[336,804],[288,769],[243,730],[107,915],[149,953]],"label":{"x":201,"y":905,"size":30,"rotate":0},"stand":"Level 200"},{"code":"203","shape":"poly","points":[[368,1083],[449,865],[396,839],[341,807],[230,1012],[296,1050]],"label":{"x":327,"y":984,"size":30,"rotate":0},"stand":"Level 200"},{"code":"204","shape":"poly","points":[[534,1135],[581,909],[519,891],[455,867],[373,1086],[452,1113]],"label":{"x":474,"y":1038,"size":30,"rotate":0},"stand":"Level 200"},{"code":"205","shape":"poly","points":[[712,929],[698,1158],[615,1149],[539,1136],[587,910],[649,922]],"label":{"x":628,"y":1075,"size":30,"rotate":0},"stand":"Level 200"},{"code":"206","shape":"poly","points":[[844,1158],[830,929],[718,929],[704,1158],[774,1160]],"label":{"x":774,"y":1094,"size":30,"rotate":0},"stand":"Level 200"},{"code":"207","shape":"poly","points":[[836,929],[850,1158],[932,1149],[1007,1136],[960,910],[895,922]],"label":{"x":919,"y":1076,"size":30,"rotate":0},"stand":"Level 200"},{"code":"208","shape":"poly","points":[[1171,1087],[1090,868],[1029,891],[966,909],[1013,1135],[1095,1113]],"label":{"x":1072,"y":1040,"size":30,"rotate":0},"stand":"Level 200"},{"code":"209","shape":"poly","points":[[1324,1009],[1211,804],[1153,839],[1095,866],[1176,1085],[1252,1050]],"label":{"x":1219,"y":980,"size":30,"rotate":0},"stand":"Level 200"},{"code":"210","shape":"poly","points":[[1452,904],[1314,722],[1269,761],[1216,801],[1329,1005],[1396,956]],"label":{"x":1353,"y":895,"size":30,"rotate":0},"stand":"Level 200"},{"code":"211","shape":"poly","points":[[1456,900],[1496,853],[1477,798],[1451,739],[1423,688],[1388,635],[1354,678],[1318,717]],"label":{"x":1383,"y":720,"size":30,"rotate":0},"stand":"Level 200"},{"code":"301","shape":"poly","points":[[79,943],[24,1013],[34,1110],[118,984]],"label":{"x":56,"y":1022,"size":24,"rotate":0},"stand":"Level 300"},{"code":"302","shape":"poly","points":[[128,1266],[227,1071],[175,1033],[123,988],[36,1119],[60,1218]],"label":{"x":114,"y":1133,"size":30,"rotate":0},"stand":"Level 300"},{"code":"303","shape":"poly","points":[[368,1145],[298,1112],[232,1074],[133,1269],[212,1314],[295,1353]],"label":{"x":246,"y":1235,"size":30,"rotate":0},"stand":"Level 300"},{"code":"304","shape":"poly","points":[[476,1411],[521,1195],[445,1174],[374,1148],[301,1355],[388,1387]],"label":{"x":410,"y":1304,"size":30,"rotate":0},"stand":"Level 300"},{"code":"305","shape":"poly","points":[[694,1222],[612,1213],[527,1197],[482,1412],[579,1431],[680,1442]],"label":{"x":593,"y":1338,"size":30,"rotate":0},"stand":"Level 300"},{"code":"306","shape":"poly","points":[[862,1443],[848,1222],[774,1224],[700,1222],[686,1443],[773,1446]],"label":{"x":774,"y":1363,"size":30,"rotate":0},"stand":"Level 300"},{"code":"307","shape":"poly","points":[[1020,1197],[938,1212],[854,1222],[868,1443],[968,1433],[1065,1415]],"label":{"x":955,"y":1341,"size":30,"rotate":0},"stand":"Level 300"},{"code":"308","shape":"poly","points":[[1251,1358],[1176,1147],[1100,1175],[1026,1195],[1071,1414],[1165,1388]],"label":{"x":1138,"y":1304,"size":30,"rotate":0},"stand":"Level 300"},{"code":"309","shape":"poly","points":[[1341,1317],[1419,1273],[1317,1073],[1252,1111],[1182,1144],[1257,1355]],"label":{"x":1306,"y":1239,"size":30,"rotate":0},"stand":"Level 300"},{"code":"310","shape":"poly","points":[[1423,990],[1375,1032],[1322,1070],[1424,1270],[1484,1229],[1511,1123]],"label":{"x":1435,"y":1136,"size":30,"rotate":0},"stand":"Level 300"},{"code":"311","shape":"poly","points":[[1470,942],[1428,986],[1512,1114],[1524,1001]],"label":{"x":1488,"y":1013,"size":24,"rotate":0},"stand":"Level 300"},{"code":"403","shape":"poly","points":[[293,1358],[210,1320],[130,1275],[103,1329],[131,1381],[162,1432],[197,1479],[235,1524]],"label":{"x":213,"y":1392,"size":30,"rotate":0},"stand":"Level 400"},{"code":"404","shape":"poly","points":[[386,1392],[299,1361],[239,1529],[282,1571],[327,1609],[375,1644],[421,1672],[474,1417]],"label":{"x":355,"y":1502,"size":30,"rotate":0},"stand":"Level 400"},{"code":"405","shape":"poly","points":[[480,1418],[426,1675],[484,1703],[539,1725],[601,1744],[660,1755],[679,1448],[579,1437]],"label":{"x":556,"y":1610,"size":30,"rotate":0},"stand":"Level 400"},{"code":"406","shape":"poly","points":[[779,1452],[685,1449],[666,1756],[722,1763],[774,1765],[826,1763],[882,1756],[863,1449]],"label":{"x":774,"y":1663,"size":30,"rotate":0},"stand":"Level 400"},{"code":"407","shape":"poly","points":[[869,1449],[888,1755],[946,1744],[1008,1725],[1062,1704],[1120,1676],[1066,1421],[969,1439]],"label":{"x":992,"y":1611,"size":30,"rotate":0},"stand":"Level 400"},{"code":"408","shape":"poly","points":[[1253,1363],[1167,1394],[1072,1419],[1125,1673],[1176,1642],[1224,1607],[1269,1568],[1311,1526]],"label":{"x":1193,"y":1499,"size":30,"rotate":0},"stand":"Level 400"},{"code":"409","shape":"poly","points":[[1446,1326],[1421,1279],[1343,1322],[1259,1361],[1315,1521],[1353,1476],[1387,1429],[1418,1379]],"label":{"x":1336,"y":1394,"size":30,"rotate":0},"stand":"Level 400"},{"code":"Riser A","shape":"poly","points":[[1104,337],[1022,381],[1047,428],[1130,386]],"label":{"x":1093,"y":374,"size":18,"rotate":0},"stand":"Risers"},{"code":"Riser B","shape":"poly","points":[[526,382],[447,338],[419,388],[502,429]],"label":{"x":458,"y":376,"size":18,"rotate":0},"stand":"Risers"}],"offMap":[]}$map$::jsonb)
on conflict (id) do update set name = excluded.name, drawing = excluded.drawing
 where public.venue_maps.drawing is distinct from excluded.drawing or public.venue_maps.name is distinct from excluded.name;
-- <<< drawing

-- ------------------------------ Sphere at The Venetian Resort, Las Vegas
-- (2026-12-16) The venue the team added by hand, filled from StubHub's own
-- venue configurations of it (stubhub.ie), one per show. Every show there
-- has the same seats, four levels round the stage (101-110, 201-211,
-- 301-311, 403-409, StubHub's zones Level 100-400); only the floor changes.
-- One show so far: Backstreet Boys (configuration 1802335, StubHub event
-- 107524102 on 26 December 2026), whose floor is "Floor General Admission"
-- and its two risers. Another show is one more entry in v_shows. A section's
-- code is StubHub's short name ("Section 101" -> 101, "Floor General
-- Admission" -> GA), its stand StubHub's zone (docs/plans/listing-scans.md
-- D31). Only what is still empty is filled, so running this again changes
-- nothing, and nothing the team set is changed:
--   the venue    found by its id (vmxdv1xbrfsqow) or its name (or another
--                spelling) Sphere at The Venetian Resort or Sphere, never made
--                or brought back here; the app's drawing ('sphere',
--                src/lib/venues.js), Las Vegas, US and arena where not set,
--                America/Los_Angeles while the time zone is still the default
--                Europe/Tirane, and "Sphere" (as stubhub.ie writes it) as its
--                other spelling while it has none
--   sections     a show's section the venue does not have comes with its
--                stand, unless the venue already has a section in that stand:
--                a new show's floor is added, a section the team took out of
--                a stand is not brought back; a code already there (also
--                "Section 101") keeps its place and takes its stand if it has
--                none
--   names        the venue's StubHub names (section_names), each one its
--                section ("Section 101" -> 101, "Riser A" -> Riser A). A name
--                a PC added unmapped is filled; a mapped one stays
--   layouts      each show's layout with its IDs (platform_layouts, sorted
--                and signed as put_layout does it), the venue set when it has
--                none, and the show's events drawn with it. A PC on the page
--                writes it again as the page has it then.
do $$
declare
  v_id text;
  -- [{ layout, label, events: [StubHub event IDs], sections: [[id, name, zone]] as StubHub gives them }]
  v_shows constant jsonb := '[{"layout": "1802335", "label": "Endstage Thrusts - Riser A-B, Level 100-400 - BST 2026",
    "events": ["107524102"], "sections": [
     ["3503621","Floor General Admission","Floor General Admission"], ["3322286","Section 101","Level 100"],
     ["3322287","Section 102","Level 100"], ["3322288","Section 103","Level 100"],
     ["3322289","Section 104","Level 100"], ["3322290","Section 105","Level 100"],
     ["3322291","Section 106","Level 100"], ["3322292","Section 107","Level 100"],
     ["3322293","Section 108","Level 100"], ["3322294","Section 109","Level 100"],
     ["3322295","Section 110","Level 100"], ["3322281","Section 201","Level 200"],
     ["3322282","Section 202","Level 200"], ["3322283","Section 203","Level 200"],
     ["3322285","Section 204","Level 200"], ["3322284","Section 205","Level 200"],
     ["3322296","Section 206","Level 200"], ["3322297","Section 207","Level 200"],
     ["3322298","Section 208","Level 200"], ["3322299","Section 209","Level 200"],
     ["3322300","Section 210","Level 200"], ["3322301","Section 211","Level 200"],
     ["3322302","Section 301","Level 300"], ["3322303","Section 302","Level 300"],
     ["3322304","Section 303","Level 300"], ["3322305","Section 304","Level 300"],
     ["3322306","Section 305","Level 300"], ["3322307","Section 306","Level 300"],
     ["3322308","Section 307","Level 300"], ["3322309","Section 308","Level 300"],
     ["3322310","Section 309","Level 300"], ["3322311","Section 310","Level 300"],
     ["3322312","Section 311","Level 300"], ["3322313","Section 403","Level 400"],
     ["3322314","Section 404","Level 400"], ["3322315","Section 405","Level 400"],
     ["3322316","Section 406","Level 400"], ["3322317","Section 407","Level 400"],
     ["3322318","Section 408","Level 400"], ["3322319","Section 409","Level 400"], ["3503622","Riser A","Risers"],
     ["3503623","Riser B","Risers"]]}]'::jsonb;
  v_want jsonb; v_had jsonb; v_new jsonb; v_secs jsonb; v_show jsonb; v_codes text[]; v_hit bigint; r record;
begin
  select v.id into v_id from public.venues v
   where v.id = 'vmxdv1xbrfsqow'
      or public.norm_key(v.name) in ('SPHEREATTHEVENETIANRESORT', 'SPHERE')
      or exists (select 1 from unnest(v.aliases) a where public.norm_key(a) in ('SPHEREATTHEVENETIANRESORT', 'SPHERE'))
   order by (v.id = 'vmxdv1xbrfsqow') desc, (lower(v.city) = 'las vegas') desc, v.created_at, v.id
   limit 1;
  if v_id is null then return; end if;

  update public.venues v set map_id = n.map_id, city = n.city, country = n.country, kind = n.kind, tz = n.tz, aliases = n.aliases
    from (select case when o.map_id = '' then 'sphere' else o.map_id end map_id,
                 case when o.city = '' and not exists (select 1 from public.venues t where t.id <> o.id
                        and lower(btrim(t.name)) = lower(btrim(o.name)) and lower(btrim(t.city)) = 'las vegas')
                      then 'Las Vegas' else o.city end city,
                 case when o.country = '' then 'US' else o.country end country,
                 case when o.kind = 'other' then 'arena' else o.kind end kind,
                 case when o.tz = 'Europe/Tirane' then 'America/Los_Angeles' else o.tz end tz,
                 case when cardinality(o.aliases) = 0 and public.norm_key(o.name) <> 'SPHERE' then array['Sphere'] else o.aliases end aliases
            from public.venues o where o.id = v_id) n
   where v.id = v_id
     and (v.map_id, v.city, v.country, v.kind, v.tz, v.aliases) is distinct from (n.map_id, n.city, n.country, n.kind, n.tz, n.aliases);

  -- every show's sections, each once, in StubHub's order (the first show's first), with its stand
  select jsonb_agg(jsonb_build_object('code', x.code, 'name', '', 'stand', x.zone) order by x.o) into v_want
    from (select distinct on (public.norm_key(public.section_short(t.e ->> 1)))
                 public.section_short(t.e ->> 1) code, btrim(t.e ->> 2) zone, s.n * 10000 + t.o o
            from jsonb_array_elements(v_shows) with ordinality s(sh, n),
                 jsonb_array_elements(s.sh -> 'sections') with ordinality t(e, o)
           order by public.norm_key(public.section_short(t.e ->> 1)), s.n, t.o) x;
  select v.sections into v_had from public.venues v where v.id = v_id;
  if jsonb_typeof(v_had) = 'array' then
    select jsonb_agg(x.s order by x.n) into v_new from (
      select case when w.s is not null and btrim(coalesce(o.s ->> 'stand', '')) = ''
                  then o.s || jsonb_build_object('stand', w.s ->> 'stand') else o.s end s, o.n
        from jsonb_array_elements(v_had) with ordinality o(s, n)
        left join jsonb_array_elements(v_want) w(s)
          on public.norm_key(public.section_short(o.s ->> 'code')) = public.norm_key(w.s ->> 'code')
      union all
      select w.s, 100000 + w.n from jsonb_array_elements(v_want) with ordinality w(s, n)
       where not exists (select 1 from jsonb_array_elements(v_had) o(s)
                          where public.norm_key(public.section_short(o.s ->> 'code')) = public.norm_key(w.s ->> 'code'))
         and not exists (select 1 from jsonb_array_elements(v_had) o(s)
                          where btrim(coalesce(o.s ->> 'stand', '')) = w.s ->> 'stand')) x;
    if v_new is distinct from v_had then update public.venues set sections = v_new where id = v_id; end if;
  end if;

  -- the StubHub names: each one its section, by the venue's codes as they are now
  for r in select distinct on (public.name_key(btrim(t.e ->> 1))) btrim(t.e ->> 1) label
             from jsonb_array_elements(v_shows) with ordinality s(sh, n),
                  jsonb_array_elements(s.sh -> 'sections') with ordinality t(e, o)
            order by public.name_key(btrim(t.e ->> 1)), s.n, t.o loop
    v_codes := array(select x.s ->> 'code' from public.venues v, jsonb_array_elements(v.sections) x(s)
                      where v.id = v_id
                        and public.norm_key(public.section_short(x.s ->> 'code')) = public.norm_key(public.section_short(r.label))
                      order by (x.s ->> 'code') = public.section_short(r.label) desc limit 1);
    continue when cardinality(v_codes) = 0;
    v_hit := null;
    insert into public.section_names as s (venue_id, market, name_key, label, codes, how)
    values (v_id, 'stubhub', public.name_key(r.label), r.label, v_codes, 'auto')
    on conflict (coalesce(venue_id, ''), coalesce(event_key, ''), market, name_key) do update
       set codes = excluded.codes
     where s.how = 'auto' and cardinality(s.codes) = 0
    returning s.id into v_hit;
    -- a name mapped now: what it covers is read again
    if v_hit is not null then perform public.rematch_by(public.name_events(v_id, null), 'stubhub', public.name_key(r.label)); end if;
  end loop;

  -- each show's layout, and its events drawn with it
  for v_show in select x.sh from jsonb_array_elements(v_shows) x(sh) loop
    select jsonb_agg(jsonb_build_array(x.id, x.name, x.zone, public.section_short(x.name)) order by length(x.id), x.id) into v_secs
      from (select btrim(e ->> 0) id, btrim(coalesce(e ->> 1, '')) as name, btrim(coalesce(e ->> 2, '')) zone
              from jsonb_array_elements(v_show -> 'sections') e) x;
    insert into public.platform_layouts as p (market, layout_id, venue_id, label, sections, sig)
    values ('stubhub', v_show ->> 'layout', v_id, v_show ->> 'label', v_secs, md5((v_show ->> 'label') || '|' || v_secs::text))
    on conflict (market, layout_id) do update set venue_id = excluded.venue_id where p.venue_id is null;
    insert into public.platform_event_layouts (market, event_id, layout_id)
    select 'stubhub', ev, v_show ->> 'layout' from jsonb_array_elements_text(v_show -> 'events') ev
    on conflict do nothing;
  end loop;
end $$;
