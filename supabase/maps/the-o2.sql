-- >>> drawing (scripts/map-sql.mjs writes this block from the-o2.json: change the JSON, not this)
-- ====================================================================
-- Seat Tracker · venue map: The O2   (supabase/maps/the-o2.sql)
-- Paste in the Supabase SQL editor, after schema.sql. Safe to run again:
-- the drawing is replaced only when it changed, and the venue below only
-- filled where it is empty. docs/maps.md says how this file is made.
-- ====================================================================
insert into public.venue_maps (id, name, drawing)
values ('the-o2', $n$The O2$n$, $map${"id":"the-o2","name":"The O2","names":["The O2","The O2 Arena"],"sites":[],"viewBox":[-31,-31,1948,1840],"outline":"M -16 761 L -10 704 L -1 662 L 136 107 L 145 98 L 308 41 L 1130 -16 L 1214 -12 L 1317 7 L 1363 20 L 1416 40 L 1470 65 L 1512 88 L 1553 114 L 1619 165 L 1663 205 L 1721 269 L 1761 323 L 1811 406 L 1844 478 L 1870 554 L 1880 593 L 1894 667 L 1897 698 L 1902 765 L 1902 1014 L 1894 1110 L 1882 1176 L 1873 1213 L 1853 1276 L 1822 1350 L 1774 1436 L 1723 1506 L 1698 1536 L 1658 1578 L 1592 1635 L 1554 1663 L 1498 1698 L 1456 1720 L 1421 1736 L 1356 1760 L 1272 1781 L 1237 1787 L 1178 1793 L 1130 1794 L 290 1738 L 145 1675 L 136 1666 L -3 1105 L -14 1042 L -16 1012 Z","stage":{"x":211,"y":731,"w":147,"h":317,"label":"STAGE"},"sections":[{"code":"FS","shape":"poly","points":[[384,697],[1119,697],[1119,1082],[384,1082]],"label":{"x":752,"y":890,"size":30,"rotate":0},"stand":"Floor"},{"code":"101","shape":"poly","points":[[564,1193],[564,1180],[357,1180],[349,1200],[349,1386],[377,1391],[425,1395],[598,1395],[598,1193]],"label":{"x":473,"y":1288,"size":30,"rotate":0},"stand":"Lower"},{"code":"102","shape":"poly","points":[[610,1099],[899,1099],[899,1395],[610,1395]],"label":{"x":755,"y":1247,"size":30,"rotate":0},"stand":"Lower"},{"code":"103","shape":"poly","points":[[1158,1198],[1107,1099],[910,1099],[910,1435],[1031,1435],[1051,1434],[1110,1427],[1149,1419],[1158,1416]],"label":{"x":1030,"y":1269,"size":30,"rotate":0},"stand":"Lower"},{"code":"104","shape":"poly","points":[[1162,1180],[1170,1195],[1170,1379],[1217,1363],[1244,1351],[1278,1332],[1302,1316],[1196,1159]],"label":{"x":1216,"y":1279,"size":30,"rotate":0,"bx":1260,"by":1279},"stand":"Lower"},{"code":"105","shape":"poly","points":[[1255,1096],[1242,1115],[1217,1144],[1206,1153],[1312,1310],[1356,1273],[1394,1231],[1417,1200],[1432,1176],[1450,1142],[1276,1051],[1264,1081]],"label":{"x":1323,"y":1174,"size":30,"rotate":0},"stand":"Lower"},{"code":"106","shape":"poly","points":[[1152,1137],[1208,1137],[1235,1105],[1245,1090],[1256,1070],[1270,1035],[1455,1131],[1462,1114],[1474,1078],[1483,1042],[1488,1013],[1491,975],[1491,901],[1152,901]],"label":{"x":1359,"y":990,"size":30,"rotate":0},"stand":"Lower"},{"code":"107","shape":"poly","points":[[1266,729],[1250,697],[1232,665],[1225,656],[1211,642],[1152,642],[1152,889],[1491,889],[1491,800],[1490,780],[1483,732],[1268,732]],"label":{"x":1306,"y":812,"size":30,"rotate":0},"stand":"Lower"},{"code":"108","shape":"poly","points":[[1215,630],[1227,641],[1241,658],[1254,680],[1275,721],[1480,721],[1473,692],[1467,673],[1448,628],[1439,611],[1414,570],[1384,531],[1371,517],[1250,580]],"label":{"x":1349,"y":637,"size":30,"rotate":0},"stand":"Lower"},{"code":"109","shape":"poly","points":[[1242,571],[1364,508],[1388,484],[1352,453],[1321,431],[1288,410],[1244,388],[1155,594],[1205,624]],"label":{"x":1261,"y":501,"size":30,"rotate":0},"stand":"Lower"},{"code":"110","shape":"poly","points":[[1099,673],[1220,413],[1203,406],[1157,392],[1129,386],[1101,382],[1071,380],[910,380],[910,673]],"label":{"x":1038,"y":517,"size":30,"rotate":0},"stand":"Lower"},{"code":"111","shape":"poly","points":[[604,380],[899,380],[899,673],[604,673]],"label":{"x":752,"y":527,"size":30,"rotate":0},"stand":"Lower"},{"code":"112","shape":"poly","points":[[379,673],[592,673],[592,380],[437,380],[398,383],[361,390],[361,624]],"label":{"x":478,"y":526,"size":30,"rotate":0},"stand":"Lower"},{"code":"113","shape":"poly","points":[[262,660],[264,655],[272,643],[289,626],[301,617],[328,600],[350,588],[350,393],[322,401],[285,415],[242,437],[210,458],[173,488],[173,600]],"label":{"x":267,"y":526,"size":30,"rotate":0},"stand":"Lower"},{"code":"114","shape":"poly","points":[[127,653],[149,615],[162,599],[162,439],[133,464],[107,492],[89,514],[78,529],[58,561],[40,595],[33,613]],"label":{"x":113,"y":561,"size":30,"rotate":0,"bx":69,"by":561},"stand":"Lower"},{"code":"115","shape":"poly","points":[[98,866],[98,769],[99,747],[104,717],[109,698],[115,680],[122,664],[28,624],[14,668],[6,704],[2,732],[0,761],[0,866]],"label":{"x":53,"y":753,"size":30,"rotate":0,"bx":9,"by":753},"stand":"Lower"},{"code":"116","shape":"poly","points":[[98,1003],[98,877],[0,877],[0,1012],[1,1030],[100,1030]],"label":{"x":49,"y":954,"size":30,"rotate":0,"bx":65,"by":925},"stand":"Lower"},{"code":"117","shape":"poly","points":[[182,1206],[153,1169],[130,1130],[120,1108],[111,1083],[107,1070],[101,1042],[2,1042],[12,1099],[17,1118],[33,1163],[49,1197],[63,1222],[78,1245],[101,1275]],"label":{"x":85,"y":1148,"size":30,"rotate":0,"bx":129,"by":1148},"stand":"Lower"},{"code":"118","shape":"poly","points":[[336,1234],[325,1231],[298,1220],[276,1206],[252,1184],[234,1164],[221,1146],[174,1177],[198,1208],[135,1261],[155,1282],[176,1301],[206,1324],[222,1334],[247,1349],[291,1369],[328,1381],[338,1383],[338,1234]],"label":{"x":252,"y":1270,"size":30,"rotate":0},"stand":"Lower"},{"code":"401","shape":"poly","points":[[151,1660],[296,1660],[296,1723],[380,1728],[380,1579],[151,1579]],"label":{"x":319,"y":1626,"size":30,"rotate":0},"stand":"Upper"},{"code":"402","shape":"poly","points":[[393,1729],[562,1740],[562,1579],[393,1579]],"label":{"x":478,"y":1657,"size":30,"rotate":0},"stand":"Upper"},{"code":"403","shape":"poly","points":[[574,1741],[783,1755],[783,1579],[574,1579]],"label":{"x":680,"y":1664,"size":30,"rotate":0},"stand":"Upper"},{"code":"404","shape":"poly","points":[[796,1756],[853,1759],[853,1697],[979,1697],[979,1768],[1022,1770],[1022,1579],[796,1579]],"label":{"x":903,"y":1639,"size":30,"rotate":0},"stand":"Upper"},{"code":"405","shape":"poly","points":[[1034,1579],[1034,1771],[1130,1778],[1178,1777],[1226,1772],[1202,1571],[1184,1574],[1127,1579]],"label":{"x":1125,"y":1678,"size":30,"rotate":0},"stand":"Upper"},{"code":"406","shape":"poly","points":[[1237,1771],[1266,1766],[1323,1753],[1350,1745],[1395,1729],[1337,1533],[1301,1547],[1272,1556],[1233,1566],[1214,1569]],"label":{"x":1297,"y":1657,"size":30,"rotate":0},"stand":"Upper"},{"code":"407","shape":"poly","points":[[1406,1724],[1415,1721],[1450,1705],[1492,1683],[1548,1648],[1571,1631],[1473,1453],[1442,1476],[1409,1497],[1366,1520],[1348,1528]],"label":{"x":1453,"y":1591,"size":30,"rotate":0},"stand":"Upper"},{"code":"408","shape":"poly","points":[[1482,1445],[1581,1624],[1647,1567],[1687,1525],[1712,1495],[1573,1353],[1540,1391],[1505,1426]],"label":{"x":1592,"y":1486,"size":30,"rotate":0},"stand":"Upper"},{"code":"409","shape":"poly","points":[[1719,1485],[1737,1462],[1759,1430],[1784,1388],[1807,1344],[1827,1299],[1658,1205],[1642,1242],[1628,1269],[1603,1311],[1580,1344]],"label":{"x":1703,"y":1339,"size":30,"rotate":0},"stand":"Upper"},{"code":"410","shape":"poly","points":[[1831,1288],[1838,1270],[1858,1207],[1867,1170],[1876,1122],[1693,1069],[1689,1099],[1685,1118],[1675,1157],[1662,1194]],"label":{"x":1772,"y":1171,"size":30,"rotate":0},"stand":"Upper"},{"code":"411","shape":"poly","points":[[1695,1057],[1878,1110],[1884,1053],[1886,1014],[1886,887],[1699,887],[1699,1014]],"label":{"x":1796,"y":986,"size":30,"rotate":0},"stand":"Upper"},{"code":"412","shape":"poly","points":[[1699,875],[1886,875],[1886,765],[1882,709],[1694,709],[1699,767]],"label":{"x":1792,"y":792,"size":30,"rotate":0},"stand":"Upper"},{"code":"413","shape":"poly","points":[[1881,698],[1878,667],[1865,599],[1855,560],[1840,514],[1661,577],[1671,604],[1679,632],[1688,669],[1693,698]],"label":{"x":1778,"y":620,"size":30,"rotate":0},"stand":"Upper"},{"code":"414","shape":"poly","points":[[1836,503],[1829,484],[1796,412],[1767,361],[1746,329],[1589,442],[1605,465],[1629,506],[1642,531],[1657,566]],"label":{"x":1714,"y":456,"size":30,"rotate":0},"stand":"Upper"},{"code":"415","shape":"poly","points":[[1582,432],[1739,319],[1710,280],[1685,251],[1652,216],[1617,184],[1491,336],[1506,348],[1533,375]],"label":{"x":1613,"y":312,"size":30,"rotate":0},"stand":"Upper"},{"code":"416","shape":"poly","points":[[1608,176],[1547,129],[1506,103],[1464,80],[1447,72],[1361,251],[1387,264],[1436,294],[1460,311],[1482,329]],"label":{"x":1479,"y":200,"size":30,"rotate":0},"stand":"Upper"},{"code":"417","shape":"poly","points":[[1436,67],[1410,55],[1357,35],[1311,22],[1254,10],[1225,6],[1198,201],[1244,210],[1281,220],[1316,232],[1350,247]],"label":{"x":1305,"y":121,"size":30,"rotate":0},"stand":"Upper"},{"code":"418","shape":"poly","points":[[1186,200],[1214,4],[1158,0],[1130,0],[1036,7],[1036,195],[1137,195],[1167,197]],"label":{"x":1119,"y":96,"size":30,"rotate":0},"stand":"Upper"},{"code":"419","shape":"poly","points":[[1025,8],[977,11],[977,75],[855,75],[855,19],[802,23],[802,195],[1025,195]],"label":{"x":919,"y":125,"size":30,"rotate":0},"stand":"Upper"},{"code":"420","shape":"poly","points":[[789,24],[557,40],[557,195],[789,195]],"label":{"x":675,"y":113,"size":30,"rotate":0},"stand":"Upper"},{"code":"421","shape":"poly","points":[[544,41],[389,51],[389,195],[544,195]],"label":{"x":467,"y":120,"size":30,"rotate":0},"stand":"Upper"},{"code":"422","shape":"poly","points":[[376,52],[308,57],[308,113],[151,113],[151,195],[376,195]],"label":{"x":276,"y":150,"size":30,"rotate":0},"stand":"Upper"},{"code":"A101","shape":"poly","points":[[564,1172],[564,1129],[382,1128],[360,1172]],"label":{"x":467,"y":1151,"size":30,"rotate":0,"bx":520,"by":1151},"stand":"Premium"},{"code":"Club 101","shape":"poly","points":[[478,1395],[598,1395],[598,1435],[478,1435]],"label":{"x":538,"y":1415,"size":21,"rotate":0},"stand":"Premium"},{"code":"Deck 101","shape":"poly","points":[[471,1395],[406,1394],[377,1391],[349,1386],[349,1426],[394,1433],[422,1435],[471,1435]],"label":{"x":410,"y":1413,"size":22,"rotate":0},"stand":"Premium"},{"code":"Deck 102","shape":"poly","points":[[610,1395],[899,1395],[899,1435],[610,1435]],"label":{"x":755,"y":1415,"size":30,"rotate":0,"bx":845,"by":1415},"stand":"Premium"},{"code":"Deck 105","shape":"poly","points":[[1401,1223],[1389,1238],[1356,1273],[1342,1286],[1312,1310],[1330,1337],[1338,1332],[1374,1303],[1402,1276],[1427,1247]],"label":{"x":1370,"y":1281,"size":23,"rotate":-46,"bx":1433,"by":1279},"stand":"Premium"},{"code":"Deck 106","shape":"poly","points":[[1455,1131],[1488,1149],[1496,1131],[1511,1086],[1520,1040],[1523,1012],[1524,993],[1524,901],[1491,901],[1491,975],[1488,1013],[1483,1042],[1474,1078],[1462,1114]],"label":{"x":1502,"y":1026,"size":25,"rotate":90,"bx":1502,"by":948},"stand":"Premium"},{"code":"Deck 107","shape":"poly","points":[[1491,889],[1524,889],[1524,781],[1520,732],[1483,732],[1490,780],[1491,800]],"label":{"x":1506,"y":809,"size":24,"rotate":90,"bx":1506,"by":885},"stand":"Premium"},{"code":"Deck 109","shape":"poly","points":[[1211,375],[1164,359],[1125,350],[1119,385],[1157,392],[1175,397],[1220,413],[1234,384]],"label":{"x":1174,"y":381,"size":19,"rotate":0},"stand":"Premium"},{"code":"Deck 111","shape":"poly","points":[[707,339],[899,339],[899,380],[707,380]],"label":{"x":803,"y":360,"size":30,"rotate":0,"bx":893,"by":360},"stand":"Premium"},{"code":"Deck 112","shape":"poly","points":[[477,339],[423,339],[387,342],[361,346],[361,390],[398,383],[417,381],[477,380]],"label":{"x":418,"y":362,"size":21,"rotate":0},"stand":"Premium"},{"code":"Deck 113","shape":"poly","points":[[350,349],[330,353],[302,361],[283,368],[247,384],[221,397],[205,407],[173,430],[173,488],[210,458],[242,437],[285,415],[322,401],[350,393]],"label":{"x":251,"y":410,"size":30,"rotate":-30,"bx":329,"by":365},"stand":"Premium"},{"code":"Deck 118","shape":"poly","points":[[135,1261],[108,1284],[135,1312],[171,1343],[211,1371],[254,1394],[290,1409],[328,1421],[338,1423],[338,1383],[328,1381],[291,1369],[247,1349],[222,1334],[206,1324],[176,1301],[155,1282]],"label":{"x":219,"y":1352,"size":25,"rotate":32,"bx":285,"by":1393},"stand":"Premium"},{"code":"Lounge 104","shape":"poly","points":[[1170,1413],[1211,1400],[1264,1377],[1305,1354],[1321,1343],[1302,1316],[1278,1332],[1244,1351],[1217,1363],[1170,1379]],"label":{"x":1243,"y":1367,"size":22,"rotate":-25,"bx":1210,"by":1429},"stand":"Premium"},{"code":"Lounge 110","shape":"poly","points":[[1106,347],[1097,345],[1030,339],[910,339],[910,380],[1071,380],[1099,382]],"label":{"x":1004,"y":360,"size":27,"rotate":0},"stand":"Premium"},{"code":"Lounge 112","shape":"poly","points":[[487,339],[592,339],[592,380],[487,380]],"label":{"x":540,"y":360,"size":15,"rotate":0},"stand":"Premium"},{"code":"Suite 201","shape":"poly","points":[[226,1487],[179,1487],[152,1485],[151,1523],[226,1523]],"label":{"x":188,"y":1505,"size":11,"rotate":0},"stand":"Premium"},{"code":"Suite 248","shape":"poly","points":[[159,289],[187,287],[230,287],[230,253],[156,253]],"label":{"x":193,"y":270,"size":11,"rotate":0},"stand":"Premium"},{"code":"Suite 301","shape":"poly","points":[[226,1531],[151,1531],[150,1565],[226,1565]],"label":{"x":188,"y":1548,"size":12,"rotate":0},"stand":"Premium"},{"code":"Suite 302","shape":"poly","points":[[233,1531],[310,1531],[310,1565],[233,1565]],"label":{"x":272,"y":1548,"size":12,"rotate":0},"stand":"Premium"},{"code":"Suite 304","shape":"poly","points":[[400,1531],[477,1531],[477,1565],[400,1565]],"label":{"x":439,"y":1548,"size":12,"rotate":0},"stand":"Premium"},{"code":"Suite 318","shape":"poly","points":[[1522,1302],[1500,1329],[1482,1348],[1521,1382],[1528,1376],[1554,1348],[1566,1333]],"label":{"x":1524,"y":1342,"size":11,"rotate":0},"stand":"Premium"},{"code":"Suite 337","shape":"poly","points":[[1065,245],[1118,246],[1174,253],[1180,217],[1152,212],[1086,205],[1066,204]],"label":{"x":1120,"y":228,"size":17,"rotate":0},"stand":"Premium"},{"code":"Suite 338","shape":"poly","points":[[974,245],[1057,245],[1059,204],[1043,203],[974,203]],"label":{"x":1016,"y":224,"size":13,"rotate":0},"stand":"Premium"},{"code":"Suite 339","shape":"poly","points":[[894,203],[967,203],[967,245],[894,245]],"label":{"x":931,"y":224,"size":11,"rotate":0},"stand":"Premium"},{"code":"Suite 347","shape":"poly","points":[[237,203],[319,203],[319,245],[237,245]],"label":{"x":278,"y":224,"size":13,"rotate":0},"stand":"Premium"},{"code":"Terrace A","shape":"poly","points":[[1450,1142],[1432,1176],[1406,1216],[1433,1241],[1450,1217],[1470,1185],[1484,1159]],"label":{"x":1445,"y":1190,"size":14,"rotate":-60,"bx":1477,"by":1177},"stand":"Premium"},{"code":"Terrace B","shape":"poly","points":[[1518,721],[1510,685],[1495,641],[1484,615],[1471,590],[1451,558],[1434,535],[1416,513],[1396,492],[1371,517],[1384,531],[1414,570],[1439,611],[1448,628],[1467,673],[1473,692],[1480,721]],"label":{"x":1454,"y":602,"size":27,"rotate":62,"bx":1497,"by":683},"stand":"Premium"},{"code":"The NinetyThird - RES 1","shape":"poly","points":[[1633,1058],[1624,1097],[1609,1144],[1590,1189],[1561,1245],[1609,1271],[1624,1247],[1652,1186],[1667,1141],[1672,1122],[1683,1066]],"label":{"x":1627,"y":1164,"size":13,"rotate":-71,"bx":1634,"by":1081},"stand":"Premium"},{"code":"The NinetyThird - RES 2","shape":"poly","points":[[1644,809],[1644,953],[1642,993],[1639,1022],[1634,1050],[1684,1058],[1687,1023],[1687,750],[1683,705],[1636,713],[1642,761]],"label":{"x":1664,"y":882,"size":22,"rotate":90,"bx":1664,"by":709},"stand":"Premium"},{"code":"The NinetyThird - RES 3","shape":"poly","points":[[1608,494],[1565,522],[1584,555],[1596,581],[1610,616],[1624,660],[1631,687],[1634,706],[1682,698],[1677,668],[1670,639],[1652,583],[1632,538]],"label":{"x":1629,"y":602,"size":13,"rotate":70,"bx":1637,"by":685},"stand":"Premium"}],"offMap":[]}$map$::jsonb)
on conflict (id) do update set name = excluded.name, drawing = excluded.drawing
 where public.venue_maps.drawing is distinct from excluded.drawing or public.venue_maps.name is distinct from excluded.name;
-- <<< drawing

-- --------------------------------------------------------------- The O2, London
-- (2026-12-17) The venue the team added by hand, filled from StubHub's and
-- viagogo's own maps of it for Chase Atlantic (13 May 2027: StubHub event
-- 107686213, viagogo event 162679473). StubHub's is its "GENERIC Standing"
-- configuration 467178, which most concerts there use: the standing floor,
-- the lower tier 101-118, the upper tier 401-422 and 30 hospitality sections
-- (Club, Deck, Lounge, Suite, Terrace, A101 and The NinetyThird). A section's
-- code is the block's number in the two tiers ("Lower 101" -> 101, as viagogo
-- writes it), FS for "Floor Standing", else StubHub's name ("Deck 106"); its
-- stand Floor, Lower, Upper or Premium (StubHub's zones, which it names
-- differently from layout to layout: "Floor standing", "Premium Seat").
-- viagogo's map 789025 writes the tiers' numbers, "DECK 106", "TERRACE A" and
-- "FLOOR STANDING", which find their sections by themselves, and the lounges
-- "L104", "L110" and "L112", which the names below map. Only what is still
-- empty is filled, so running this again changes nothing, and nothing the
-- team set is changed:
--   the venue    found by its id (vmxdvcgzhi19ej) or its name (or another
--                spelling) The O2 or The O2 Arena, never made or brought back
--                here; the app's drawing ('the-o2', src/lib/venues.js),
--                London, GB and arena where not set, Europe/London while the
--                time zone is still the default Europe/Tirane, and "The O2"
--                and "The O2 Arena" (as viagogo and StubHub write it) as its
--                other spellings while it has none
--   sections     a section the venue does not have comes with its stand,
--                unless the venue already has a section in that stand (the
--                Sphere's rule): a section the team took out of a stand is not
--                brought back; a code already there (also "Block 101") keeps
--                its place and takes its stand if it has none
--   names        StubHub's 71 names and viagogo's three lounges
--                (section_names), each one its section ("Lower 101" -> 101,
--                "L110" -> Lounge 110). A name a PC added unmapped is filled;
--                a mapped one stays
--   layouts      StubHub's 467178 and viagogo's 789025 with their IDs
--                (platform_layouts, sorted and signed as put_layout does it),
--                the venue set when it has none, and Chase Atlantic's two
--                events drawn with them. A PC on the page writes them again as
--                the page has them then.
do $$
declare
  v_id text;
  -- StubHub's sections [id, name, zone] as it gives them, in the venue's order: the floor, the lower tier, the upper tier, the hospitality
  v_sh constant jsonb := '[
     ["249516","Floor Standing","Floor standing"], ["249368","Lower 101","Lower"], ["249369","Lower 102","Lower"],
     ["249370","Lower 103","Lower"], ["249374","Lower 104","Lower"], ["249375","Lower 105","Lower"],
     ["249376","Lower 106","Lower"], ["249377","Lower 107","Lower"], ["249371","Lower 108","Lower"],
     ["249372","Lower 109","Lower"], ["249373","Lower 110","Lower"], ["249382","Lower 111","Lower"],
     ["249383","Lower 112","Lower"], ["249384","Lower 113","Lower"], ["249378","Lower 114","Lower"],
     ["249379","Lower 115","Lower"], ["249380","Lower 116","Lower"], ["249381","Lower 117","Lower"],
     ["249385","Lower 118","Lower"], ["249386","Upper 401","Upper"], ["249387","Upper 402","Upper"],
     ["249388","Upper 403","Upper"], ["249489","Upper 404","Upper"], ["249490","Upper 405","Upper"],
     ["249491","Upper 406","Upper"], ["249492","Upper 407","Upper"], ["249493","Upper 408","Upper"],
     ["249494","Upper 409","Upper"], ["249495","Upper 410","Upper"], ["249496","Upper 411","Upper"],
     ["249497","Upper 412","Upper"], ["249498","Upper 413","Upper"], ["249499","Upper 414","Upper"],
     ["249500","Upper 415","Upper"], ["249501","Upper 416","Upper"], ["249502","Upper 417","Upper"],
     ["249503","Upper 418","Upper"], ["249504","Upper 419","Upper"], ["249505","Upper 420","Upper"],
     ["249506","Upper 421","Upper"], ["249507","Upper 422","Upper"], ["3510178","A101","Premium Seat"],
     ["3321209","Club 101","Premium Seat"], ["3321210","Deck 101","Premium Seat"], ["3321211","Deck 102","Premium Seat"],
     ["3321212","Deck 105","Premium Seat"], ["3321213","Deck 106","Premium Seat"], ["3321674","Deck 107","Premium Seat"],
     ["3321675","Deck 109","Premium Seat"], ["3321676","Deck 111","Premium Seat"], ["3321677","Deck 112","Premium Seat"],
     ["3321678","Deck 113","Premium Seat"], ["3321679","Deck 118","Premium Seat"], ["3321680","Lounge 104","Premium Seat"],
     ["3321681","Lounge 110","Premium Seat"], ["3321683","Lounge 112","Premium Seat"], ["3510382","Suite 201","Premium Seat"],
     ["3510387","Suite 248","Premium Seat"], ["3510388","Suite 301","Premium Seat"], ["3510380","Suite 302","Premium Seat"],
     ["3510381","Suite 304","Premium Seat"], ["3510385","Suite 318","Premium Seat"], ["3510389","Suite 337","Premium Seat"],
     ["3510176","Suite 338","Premium Seat"], ["3510386","Suite 339","Premium Seat"], ["3510384","Suite 347","Premium Seat"],
     ["3321684","Terrace A","Premium Seat"], ["3321685","Terrace B","Premium Seat"], ["3510383","The NinetyThird - RES 1","Premium Seat"],
     ["3510379","The NinetyThird - RES 2","Premium Seat"], ["3510177","The NinetyThird - RES 3","Premium Seat"]]'::jsonb;
  -- viagogo's map: its sections [sprite, label, ''] as a PC reads them (core/viagogo.js readSections)
  v_vg constant jsonb := '[
     ["59070","102",""], ["59071","109",""], ["59072","110",""], ["59073","112",""], ["59074","114",""],
     ["59075","118",""], ["59076","402",""], ["59077","409",""], ["59078","413",""], ["59079","416",""],
     ["59080","420",""], ["60843","106",""], ["60844","108",""], ["60845","113",""], ["60846","115",""],
     ["60847","401",""], ["60848","403",""], ["60849","405",""], ["60850","406",""], ["60851","410",""],
     ["60852","412",""], ["60853","414",""], ["60854","415",""], ["61230","101",""], ["61231","103",""],
     ["61232","105",""], ["61233","116",""], ["61234","117",""], ["61235","407",""], ["61236","411",""],
     ["61237","421",""], ["61238","422",""], ["99543","104",""], ["99544","107",""], ["99545","111",""],
     ["99546","404",""], ["99547","408",""], ["99548","417",""], ["99549","418",""], ["99550","419",""],
     ["1129291","DECK 101",""], ["1129292","DECK 102",""], ["1129295","DECK 105",""], ["1129296","DECK 106",""], ["1129297","DECK 107",""],
     ["1129298","DECK 108",""], ["1129299","DECK 109",""], ["1129301","DECK 111",""], ["1129302","DECK 112",""], ["1129303","DECK 113",""],
     ["1129308","DECK 118",""], ["1309681","L110",""], ["1324583","D113",""], ["1324584","W111",""], ["1324585","W108",""],
     ["1324586","W105",""], ["1324587","D102",""], ["1324588","W118",""], ["1324589","L112",""], ["1324590","L111",""],
     ["1324592","201",""], ["1324593","202",""], ["1324594","203",""], ["1324595","204",""], ["1324596","205",""],
     ["1324597","206",""], ["1324598","207",""], ["1324599","208",""], ["1324600","209",""], ["1324601","210",""],
     ["1324602","211",""], ["1324603","212",""], ["1324604","213",""], ["1324605","214",""], ["1324606","215",""],
     ["1324607","216",""], ["1324608","217",""], ["1324609","218",""], ["1324610","219",""], ["1324611","220",""],
     ["1324612","221",""], ["1324613","222",""], ["1324614","223",""], ["1324615","224",""], ["1324616","225",""],
     ["1324617","226",""], ["1324618","227",""], ["1324619","228",""], ["1324620","229",""], ["1324621","230",""],
     ["1324622","231",""], ["1324623","232",""], ["1324624","233",""], ["1324625","234",""], ["1324626","235",""],
     ["1324627","236",""], ["1324628","237",""], ["1324629","238",""], ["1324630","239",""], ["1324631","240",""],
     ["1324632","241",""], ["1324633","242",""], ["1324634","243",""], ["1324635","244",""], ["1324636","245",""],
     ["1324637","246",""], ["1324638","247",""], ["1324639","248",""], ["1324640","301",""], ["1324641","302",""],
     ["1324642","303",""], ["1324643","304",""], ["1324644","305",""], ["1324645","306",""], ["1324646","307",""],
     ["1324647","308",""], ["1324648","309",""], ["1324649","310",""], ["1324650","311",""], ["1324651","312",""],
     ["1324652","313",""], ["1324653","314",""], ["1324654","315",""], ["1324655","316",""], ["1324656","317",""],
     ["1324657","318",""], ["1324658","319",""], ["1324659","320",""], ["1324660","321",""], ["1324661","322",""],
     ["1324662","323",""], ["1324663","324",""], ["1324664","325",""], ["1324665","326",""], ["1324666","327",""],
     ["1324667","328",""], ["1324668","329",""], ["1324669","330",""], ["1324670","331",""], ["1324671","332",""],
     ["1324672","333",""], ["1324673","334",""], ["1324674","335",""], ["1324675","336",""], ["1324676","337",""],
     ["1324677","338",""], ["1324678","339",""], ["1324679","340",""], ["1324680","341",""], ["1324681","342",""],
     ["1324682","343",""], ["1324683","344",""], ["1324684","345",""], ["1324685","346",""], ["1324686","347",""],
     ["1324687","348",""], ["1324689","L104",""], ["1324690","TERRACE A",""], ["1324691","TERRACE B",""], ["1726656","FLOOR STANDING",""],
     ["2021411","W102",""]]'::jsonb;
  -- viagogo's names that do not find their section by themselves: [label, StubHub's name]
  v_vg_names constant jsonb := '[["L104", "Lounge 104"], ["L110", "Lounge 110"], ["L112", "Lounge 112"]]'::jsonb;
  v_want jsonb; v_had jsonb; v_new jsonb; v_secs jsonb; v_codes text[]; v_hit bigint; r record;
begin
  select v.id into v_id from public.venues v
   where v.id = 'vmxdvcgzhi19ej'
      or public.norm_key(v.name) in ('THEO2', 'THEO2ARENA')
      or exists (select 1 from unnest(v.aliases) a where public.norm_key(a) in ('THEO2', 'THEO2ARENA'))
   order by (v.id = 'vmxdvcgzhi19ej') desc, (lower(v.city) = 'london') desc, v.created_at, v.id
   limit 1;
  if v_id is null then return; end if;

  update public.venues v set map_id = n.map_id, city = n.city, country = n.country, kind = n.kind, tz = n.tz, aliases = n.aliases
    from (select case when o.map_id = '' then 'the-o2' else o.map_id end map_id,
                 case when o.city = '' and not exists (select 1 from public.venues t where t.id <> o.id
                        and lower(btrim(t.name)) = lower(btrim(o.name)) and lower(btrim(t.city)) = 'london')
                      then 'London' else o.city end city,
                 case when o.country = '' then 'GB' else o.country end country,
                 case when o.kind = 'other' then 'arena' else o.kind end kind,
                 case when o.tz = 'Europe/Tirane' then 'Europe/London' else o.tz end tz,
                 case when cardinality(o.aliases) = 0
                      then array(select a from unnest(array['The O2', 'The O2 Arena']) a where public.norm_key(a) <> public.norm_key(o.name))
                      else o.aliases end aliases
            from public.venues o where o.id = v_id) n
   where v.id = v_id
     and (v.map_id, v.city, v.country, v.kind, v.tz, v.aliases) is distinct from (n.map_id, n.city, n.country, n.kind, n.tz, n.aliases);

  -- the sections in v_sh's order, each with its code and stand
  select jsonb_agg(jsonb_build_object('code', x.code, 'name', '', 'stand', x.stand) order by x.o) into v_want
    from (select case when t.e ->> 1 ~ '^(Lower|Upper) \d+$' then substring(t.e ->> 1 from '\d+$')
                      else public.section_short(t.e ->> 1) end code,
                 case btrim(t.e ->> 2) when 'Floor standing' then 'Floor' when 'Premium Seat' then 'Premium'
                      else btrim(t.e ->> 2) end stand, t.o
            from jsonb_array_elements(v_sh) with ordinality t(e, o)) x;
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

  -- the names: StubHub's, and viagogo's lounges, each one its section by the venue's codes as they are now
  for r in select 'stubhub'::text mk, btrim(e ->> 1) label,
                  case when e ->> 1 ~ '^(Lower|Upper) \d+$' then substring(e ->> 1 from '\d+$')
                       else public.section_short(e ->> 1) end want
             from jsonb_array_elements(v_sh) e
           union all
           select 'viagogo'::text, btrim(n ->> 0), public.section_short(n ->> 1)
             from jsonb_array_elements(v_vg_names) n loop
    v_codes := array(select x.s ->> 'code' from public.venues v, jsonb_array_elements(v.sections) x(s)
                      where v.id = v_id and public.norm_key(public.section_short(x.s ->> 'code')) = public.norm_key(r.want)
                      order by (x.s ->> 'code') = r.want desc limit 1);
    continue when cardinality(v_codes) = 0;
    v_hit := null;
    insert into public.section_names as s (venue_id, market, name_key, label, codes, how)
    values (v_id, r.mk, public.name_key(r.label), r.label, v_codes, 'auto')
    on conflict (coalesce(venue_id, ''), coalesce(event_key, ''), market, name_key) do update
       set codes = excluded.codes
     where s.how = 'auto' and cardinality(s.codes) = 0
    returning s.id into v_hit;
    -- a name mapped now: what it covers is read again
    if v_hit is not null then perform public.rematch_by(public.name_events(v_id, null), r.mk, public.name_key(r.label)); end if;
  end loop;

  -- the two layouts, and Chase Atlantic's events drawn with them
  for r in select 'stubhub'::text mk, '467178'::text lid, 'GENERIC Standing'::text label, v_sh secs, '107686213'::text ev
           union all
           select 'viagogo', '789025', '', v_vg, '162679473' loop
    select jsonb_agg(jsonb_build_array(x.id, x.name, x.zone, public.section_short(x.name)) order by length(x.id), x.id) into v_secs
      from (select btrim(e ->> 0) id, btrim(coalesce(e ->> 1, '')) as name, btrim(coalesce(e ->> 2, '')) zone
              from jsonb_array_elements(r.secs) e) x;
    insert into public.platform_layouts as p (market, layout_id, venue_id, label, sections, sig)
    values (r.mk, r.lid, v_id, r.label, v_secs, md5(r.label || '|' || v_secs::text))
    on conflict (market, layout_id) do update set venue_id = excluded.venue_id where p.venue_id is null;
    insert into public.platform_event_layouts (market, event_id, layout_id) values (r.mk, r.ev, r.lid)
    on conflict do nothing;
  end loop;
end $$;
