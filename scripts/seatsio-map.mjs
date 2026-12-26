/* ------------------------------------------------------------------
 * A first drawing of a hall from its seats.io chart (docs/maps.md,
 * docs/plans/venue-maps.md §4a): what the Istanbul and Tonhalle maps were
 * drawn from by hand, as a script.
 *
 *   node scripts/seatsio-map.mjs <link> <venue-id> --facts <file> [--force]
 *
 * --facts is the page's facts a PC sent (scripts/ask-pc.mjs): the seats.io
 * keys. It writes supabase/maps/<venue-id>.json (not over one that is there,
 * without --force) and prints what to check by hand:
 *   - every section's outline as the chart draws it, in the chart's units,
 *     moved so the drawing starts near 0, 0; its code the extension's own
 *     (sites/<site>.js aliasSector: "Block A" -> "A");
 *   - the label at the roomiest point inside it, sized to fit, the badge
 *     (the free count) under it; long names get a shorter label.text to fix;
 *   - pieces of one section under one name (Tonhalle's centre blocks) as one
 *     outline round them all: flagged, look at them;
 *   - the stage (a shape named STAGE / BÜHNE / SKENA...), the hall's outline
 *     round everything, and a chart drawn on floors side by side (CCH).
 * The drawing passes SK.maps.check before it is written.
 * ------------------------------------------------------------------ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SK, ROOT, ctx, eventOf } from './site-node.mjs';

const STAGE = /^(stage|b[üu]hne|skena|scena|scene|sahne|bina|podium)$/i;
const FLOOR_GAP = 150;
const r1 = n => Math.round(n);

/* ---------------- geometry ------------------------------------------ */

function within(points, px, py) {
  let odd = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}
function edgeDist(points, px, py) {
  let best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j], [bx, by] = points[i];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best;
}
/* the point inside a polygon furthest from its edges, on a fine grid; of
 * the nearly as roomy ones (a long block, a stage), the one nearest its middle */
function roomiest(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const step = Math.max(1, Math.min(x1 - x0, y1 - y0) / 40);
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const spots = [];
  for (let x = x0; x <= x1; x += step) {
    for (let y = y0; y <= y1; y += step) {
      if (within(points, x, y)) spots.push({ x, y, d: edgeDist(points, x, y) });
    }
  }
  if (!spots.length) return { x: cx, y: cy, d: 0 };
  const most = Math.max(...spots.map(s => s.d));
  return spots.filter(s => s.d >= most * 0.9)
    .reduce((a, s) => (Math.hypot(s.x - cx, s.y - cy) < Math.hypot(a.x - cx, a.y - cy) ? s : a));
}
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
/* a hull pushed out by m from its middle */
function grow(ring, m) {
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  return ring.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / d * m, y + (y - cy) / d * m]; });
}
const ringPath = ring => 'M ' + ring.map(([x, y]) => `${r1(x)} ${r1(y)}`).join(' L ') + ' Z';

function rectPoints(s) {
  const w = Number(s.width) || 0, h = Number(s.height) || 0, a = (Number(s.rotationAngle) || 0) * Math.PI / 180;
  const cx = Number(s.center && s.center.x) || 0, cy = Number(s.center && s.center.y) || 0;
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
}
const pts = list => (list || []).map(p => [Number(p.x), Number(p.y)]);

/* ---------------- the chart ------------------------------------------ */

async function chartOf(facts) {
  const x = facts.extra || {};
  if (!x.workspaceKey || !x.eventKey) throw new Error('the facts have no seats.io keys (workspaceKey, eventKey): ask a PC first (scripts/ask-pc.mjs)');
  const c = ctx();
  const base = `https://cdn-${x.region || 'eu'}.seatsio.net/system/public/${x.workspaceKey}`;
  const info = await c.net.json(`${base}/rendering-info?event_key=${x.eventKey}`);
  const format = Number(info.format || 0);
  const buf = await c.net.buffer(`${base}/charts/${info.chartKey}/published/${info.drawingVersion}/format/${format}`);
  return SK.posttick.decodeSeatsio(buf, info.chartKey, format);
}

/* floors as [{ name, sections, shapes }]: one, unless the chart is drawn on floors */
function floorsOf(drawing) {
  const floors = Array.isArray(drawing.subChartFloors) ? drawing.subChartFloors : [];
  if (!floors.length) return [{ name: '', sections: drawing.subChart.sections || [], shapes: drawing.subChart.shapes || [] }];
  return floors.map((f, i) => {
    const sc = f.subChart || f;
    return { name: String(f.name || sc.floorName || `Floor ${i + 1}`), sections: sc.sections || f.sections || [], shapes: sc.shapes || f.shapes || [] };
  });
}

export function drawingFrom(drawing, { id, name, names, site, alias }) {
  const notes = [];
  const floors = floorsOf(drawing);
  const out = { id, name, names, sites: [site], viewBox: [0, 0, 0, 0], outline: '', sections: [], offMap: [] };
  const stages = [], rings = [], texts = [];
  let dx = 0;
  for (const f of floors) {
    /* this floor's pieces by code, and its stage */
    const byCode = new Map();
    for (const s of f.sections) {
      const p = pts(s.points);
      if (p.length < 3) continue;
      const code = alias(String(s.label || '').trim());
      if (!code) continue;
      if (!byCode.has(code)) byCode.set(code, { code, label: String(s.label), pieces: [] });
      byCode.get(code).pieces.push(p);
    }
    const stageShape = f.shapes.find(s => STAGE.test(String(s.label || '').trim()));
    const stagePts = stageShape ? (stageShape.points && stageShape.points.length >= 3 ? pts(stageShape.points) : rectPoints(stageShape)) : null;
    const all = [...[...byCode.values()].flatMap(v => v.pieces.flat()), ...(stagePts || [])];
    if (!all.length) continue;
    const minX = Math.min(...all.map(p => p[0])), minY = Math.min(...all.map(p => p[1]));
    const maxX = Math.max(...all.map(p => p[0]));
    const move = ([x, y]) => [r1(x - minX + dx), r1(y - minY)];

    for (const v of byCode.values()) {
      let poly = v.pieces[0];
      if (v.pieces.length > 1) {
        poly = hull(v.pieces.flat());
        notes.push(`${v.code}: ${v.pieces.length} pieces under one name, drawn as one outline round them; look at it (Tonhalle drew such halves by hand)`);
      }
      const p = poly.map(move);
      const spot = roomiest(p);
      const size = Math.max(10, Math.min(40, Math.round(spot.d * 0.9), Math.round(spot.d * 3.2 / Math.max(2, v.code.length) * 1.6)));
      const label = { x: r1(spot.x), y: r1(spot.y), size, rotate: 0 };
      const under = [label.x, r1(spot.y + size * 0.9)];
      if (within(p, under[0], under[1])) { label.bx = under[0]; label.by = under[1]; }
      if (v.code.length > 8) {
        label.text = v.code;
        notes.push(`${v.code}: a long name; give it a short label.text`);
      }
      out.sections.push({ code: v.code, shape: 'poly', points: p, label });
    }
    if (stagePts) {
      const sp = stagePts.map(move);
      const c = roomiest(sp);
      stages.push({ points: sp, label: String(stageShape.label).toUpperCase(), lx: r1(c.x), ly: r1(c.y) });
    } else {
      notes.push(`${f.name || 'the hall'}: no shape named STAGE on the chart; add the stage by hand`);
    }
    rings.push(grow(hull([...out.sections.slice(-byCode.size).flatMap(s => s.points), ...(stages.length ? stages[stages.length - 1].points : [])]), 20));
    if (floors.length > 1) texts.push({ x: r1(dx + (maxX - minX) / 2), y: -55, text: f.name.toUpperCase(), size: 40 });
    dx += r1(maxX - minX) + FLOOR_GAP;
  }
  if (!out.sections.length) throw new Error('the chart has no sections with outlines: it may be seats only, which needs drawing by hand');
  out.outline = rings.map(ringPath).join(' ');
  if (stages.length === 1) out.stage = stages[0];
  else if (stages.length > 1) out.stage = stages;
  if (texts.length) out.texts = texts;
  const allPts = rings.flat();
  const top = texts.length ? -100 : Math.min(...allPts.map(p => p[1])) - 30;
  const x0 = Math.min(...allPts.map(p => p[0])) - 30, y1 = Math.max(...allPts.map(p => p[1])) + 30, x1 = Math.max(...allPts.map(p => p[0])) + 30;
  out.viewBox = [r1(x0), r1(top), r1(x1 - x0), r1(y1 - top)];
  const problems = SK.maps.check(out);
  if (problems.length) throw new Error('the drawing made does not check:\n  - ' + problems.join('\n  - '));
  return { drawing: out, notes };
}

async function main(argv) {
  const link = argv.find(a => /^https?:\/\//.test(a));
  const id = argv.find(a => !/^https?:\/\//.test(a) && !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--facts');
  const fi = argv.indexOf('--facts');
  if (!link || !id || fi < 0) throw new Error('node scripts/seatsio-map.mjs <link> <venue-id> --facts <file> [--force]');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`"${id}" is not a venue id: small letters, digits and dashes (tonhalle-duesseldorf)`);
  const file = path.join(ROOT, 'supabase/maps', `${id}.json`);
  if (fs.existsSync(file) && !argv.includes('--force')) throw new Error(`supabase/maps/${id}.json is there already: --force to draw over it`);
  const facts = JSON.parse(fs.readFileSync(argv[fi + 1], 'utf8'));
  const { site } = eventOf(link);
  if (site.id !== 'posttick') throw new Error(`${site.label} has no seats.io chart: draw this hall by hand (docs/maps.md)`);
  const chart = await chartOf(facts);
  const hall = (facts.extra && facts.extra.hall) || '';
  const { drawing, notes } = drawingFrom(chart, {
    id, name: hall || id, names: hall ? [hall] : [], site: site.id, alias: s => site.aliasSector ? site.aliasSector(s) : s
  });
  fs.writeFileSync(file, JSON.stringify(drawing) + '\n');
  console.log(`supabase/maps/${id}.json: ${drawing.sections.length} sections, ${Array.isArray(drawing.stage) ? drawing.stage.length + ' floors' : drawing.stage ? 'a stage' : 'no stage'}`);
  if (notes.length) console.log('\nTo check by hand:\n' + notes.map(n => '  - ' + n).join('\n'));
  console.log('\nNext: names and stands (docs/maps.md), then node scripts/map-sql.mjs ' + id);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
}
