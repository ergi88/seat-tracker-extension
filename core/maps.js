/* ------------------------------------------------------------------
 * Seat Tracker - venue maps (docs/plans/venue-maps.md)
 *
 * A venue's drawing is data: one row of public.venue_maps, its source a
 * file supabase/maps/<id>.json. The app draws it (src/ui/StadiumMap.svelte);
 * this file is the pure part, shared with the app
 * (src/shared/sk/core-maps.js), and used by scripts/map-sql.mjs and the
 * tests. The extension itself draws no maps, so it never loads this file.
 *
 *   check(d)          the problems with a drawing as stored ([] = fine): the
 *                     same rules as the database's venue_maps_check
 *   revive(d)         a stored drawing as the app draws it: a grid's cells
 *                     become table(row, col), covered becomes a RegExp
 *   load(d)           check, then revive; null for a drawing that fails
 *   store(v)          the other way: a drawing as stored (plain JSON)
 *   byId(maps, id)    the drawing with that id, or null
 *   forSite(maps, s)  the drawings that may be on site s (sites [] = no site's)
 *   match(event, ms)  the drawing an event is in, known from its sectors (VM10)
 *
 * A drawing: { id, name, names, sites, viewBox: [x, y, w, h], outline,
 *   pitch: { x, y, w, h } | stage: { x, y, w, h, label } | { points, label, lx, ly } | [stage...],
 *   texts: [{ x, y, text, size, rotate }],
 *   sections: [{ code, shape: 'rect', x, y, w, h } | { code, shape: 'poly', points: [[x, y]...] } |
 *              { code, shape: 'grid', x, y, w, h, cols, rows, cells: [n...] }   (stored)
 *              { code, shape: 'grid', ..., table(row, col) }                    (revived)
 *              + label: { x, y, size, rotate, bx, by, text } + stand],
 *   offMap: [code...],                       sectors the drawing has no place for
 *   covered: { source, flags } | RegExp }    sectors drawn inside another one
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const SHAPES = ['rect', 'poly', 'grid'];
  const num = x => typeof x === 'number' && Number.isFinite(x);
  const text = x => typeof x === 'string' && x.trim() !== '';
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);

  function check(d) {
    const out = [];
    if (!isObj(d)) return ['the drawing is not an object'];
    if (!text(d.id)) out.push('no id');
    if (!Array.isArray(d.viewBox) || d.viewBox.length !== 4 || !d.viewBox.every(num)) out.push('viewBox is not 4 numbers');
    if (d.outline != null && typeof d.outline !== 'string') out.push('outline is not a path');
    for (const k of ['names', 'sites', 'offMap']) {
      if (d[k] != null && !(Array.isArray(d[k]) && d[k].every(x => typeof x === 'string'))) out.push(`${k} is not a list of words`);
    }
    if (d.covered != null) {
      if (!isObj(d.covered) || typeof d.covered.source !== 'string' || typeof (d.covered.flags || '') !== 'string') {
        out.push('covered is not { source, flags }');
      } else {
        try { new RegExp(d.covered.source, d.covered.flags || ''); } catch (e) { out.push('covered is not a valid pattern'); }
      }
    }
    if (!Array.isArray(d.sections) || !d.sections.length) { out.push('no sections'); return out; }
    d.sections.forEach((s, i) => {
      const at = `section ${i + 1}${s && text(s.code) ? ` (${s.code})` : ''}`;
      if (!isObj(s)) { out.push(`${at} is not an object`); return; }
      if (!text(s.code)) out.push(`${at} has no code`);
      if (!SHAPES.includes(s.shape)) { out.push(`${at}: shape is not rect, poly or grid`); return; }
      if (s.shape !== 'poly' && !['x', 'y', 'w', 'h'].every(k => num(s[k]))) out.push(`${at}: x, y, w, h are not numbers`);
      if (s.shape === 'poly' && !(Array.isArray(s.points) && s.points.length >= 3
          && s.points.every(p => Array.isArray(p) && p.length === 2 && p.every(num)))) out.push(`${at}: fewer than 3 [x, y] points`);
      if (s.shape === 'grid') {
        const okSize = Number.isInteger(s.cols) && Number.isInteger(s.rows) && s.cols > 0 && s.rows > 0;
        if (!okSize) out.push(`${at}: cols and rows are not whole numbers`);
        else if (!(Array.isArray(s.cells) && s.cells.length === s.cols * s.rows && s.cells.every(num))) out.push(`${at}: cells do not number cols × rows`);
      }
      if (s.label != null && !(isObj(s.label) && num(s.label.x) && num(s.label.y))) out.push(`${at}: label has no x, y`);
    });
    return out;
  }

  function revive(d) {
    const v = JSON.parse(JSON.stringify(d));
    v.sections = v.sections.map(s => {
      if (s.shape !== 'grid') return s;
      const { cells, ...rest } = s;
      return Object.assign(rest, { table: (row, col) => cells[row * s.cols + col] });
    });
    if (v.covered) v.covered = new RegExp(v.covered.source, v.covered.flags || '');
    else delete v.covered;
    return v;
  }

  function load(d) {
    try { return check(d).length ? null : revive(d); } catch (e) { return null; }
  }

  function store(v) {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === 'covered') { if (x) out.covered = { source: x.source, flags: x.flags || '' }; continue; }
      if (k === 'sections') {
        out.sections = x.map(s => {
          if (s.shape !== 'grid') return JSON.parse(JSON.stringify(s));
          const { table, ...rest } = s;
          const cells = rest.cells || [];
          if (typeof table === 'function') {
            for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) cells[r * s.cols + c] = table(r, c);
          }
          return JSON.parse(JSON.stringify(Object.assign(rest, { cells })));
        });
        continue;
      }
      if (x !== undefined && typeof x !== 'function') out[k] = JSON.parse(JSON.stringify(x));
    }
    return out;
  }

  function byId(maps, id) {
    return (id && (maps || []).find(v => v.id === id)) || null;
  }

  /* an "A1" on another site is another hall; a drawing whose sites are []
   * is for the team's own events only (no ticket site sells it) */
  function forSite(maps, site) {
    return (maps || []).filter(v => !(v.sites && site && !v.sites.includes(site)));
  }

  /* The drawing an event is in, known from its sectors. Any of these says so:
   *  - most of a drawing's section codes are among the event's sector codes,
   *    and they are not a small part of the event's own (Düsseldorf has
   *    Istanbul's A-F, but 25 more of its own: it is not Istanbul);
   *  - nearly all of the event's sectors are this drawing's (and a fair number
   *    of them): eBileta drops sectors a few days after they sell out, so a
   *    stadium half sold out no longer lists most of its drawing;
   *  - the event's venue or title names the place.
   * The first drawing that fits wins, so they are tried in the order of
   * their ids, whatever order they came in: the same answer on every phone
   * (tests/maps.test.js checks no two halls are ever taken for each other). */
  function match(event, maps) {
    if (!event || !event.sectors || !event.sectors.length) return null;
    const N = SK.util.normKey;
    const codes = new Set(event.sectors.map(s => N(s.code)));
    const info = event.info || {};
    const where = N(`${info.venue || ''} ${event.title || ''}`);
    const inOrder = [...(maps || [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const v of inOrder) {
      const drawn = new Set(v.sections.map(s => N(s.code)));
      const hit = [...codes].filter(c => drawn.has(c)).length;
      const aside = new Set((v.offMap || []).map(N));
      const own = new Set(event.sectors.filter(s => !aside.has(N(s.code)) && !(v.covered && v.covered.test(String(s.code)))).map(s => N(s.code))).size;
      if (hit >= v.sections.length * 0.6 && hit >= own * 0.5) return v;
      if (hit >= Math.max(4, v.sections.length * 0.2) && hit >= own * 0.9) return v;
      if (hit && (v.names || []).some(n => where.includes(N(n)))) return v;
    }
    return null;
  }

  SK.maps = { SHAPES, check, revive, load, store, byId, forSite, match };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
