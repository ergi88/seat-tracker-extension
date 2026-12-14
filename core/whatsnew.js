/* ------------------------------------------------------------------
 * Seat Tracker - What's new (docs/plans/whats-new-and-notes.md §5)
 *
 * Every released version of the extension and the app, in one list, newest
 * first. The list comes from the team's database (the changelog table, which
 * every copy fills with its own changelog) and from the changelog this copy
 * ships with, so it shows offline too. Under each version, the shared notes
 * marked fixed in it ("Fixed from Notes"); a personal note never is.
 *
 * Pure: the popup, the help page and the phone app (scripts/sync-core.mjs).
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const PRODUCTS = { extension: 'Extension', app: 'App' };
  const WHERE = { extension: 'Extension', app: 'App', both: 'Both', database: 'Database' };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* what a note keeps as "fixed in": 'extension 7.18.0' */
  const fixedKey = (product, version) => `${product} ${version}`;

  /* rows: the database's { product, version, released, items };
   * bundled: [{ product, entries: [{ version, date, items }] }];
   * notes: [{ kind, text, status, fixedIn, by }] (by: the writer's name)
   * -> [{ product, version, date, items, fixed: [{ kind, text, by }] }] */
  function listOf({ rows, bundled, notes } = {}) {
    const all = new Map();
    for (const b of bundled || []) {
      if (!b || !PRODUCTS[b.product]) continue;
      for (const e of b.entries || []) all.set(fixedKey(b.product, e.version), { product: b.product, version: e.version, date: String(e.date || ''), items: e.items || [] });
    }
    for (const r of rows || []) {
      if (!r || !PRODUCTS[r.product]) continue;
      all.set(fixedKey(r.product, r.version), { product: r.product, version: r.version, date: String(r.released || '').slice(0, 10), items: r.items || [] });
    }
    const fixedOf = key => (notes || [])
      .filter(n => n && n.status === 'done' && n.kind !== 'personal' && n.fixedIn === key)
      .map(n => ({ kind: n.kind, text: n.text, by: n.by || '' }));
    const order = p => (p === 'extension' ? 0 : 1);
    return [...all.values()]
      .map(e => Object.assign(e, { fixed: fixedOf(fixedKey(e.product, e.version)) }))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || order(a.product) - order(b.product) || SK.update.compare(b.version, a.version));
  }

  /* 'Extension 7.18.0 · 15 Dec' */
  function heading(e) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(e.date || ''));
    const day = m ? ` · ${parseInt(m[3], 10)} ${MONTHS[parseInt(m[2], 10) - 1]}` : '';
    return `${PRODUCTS[e.product] || e.product} ${e.version}${day}`;
  }

  const whereLabel = w => WHERE[w] || '';

  /* show "Updated to …" once: only when this copy is newer than the last one
   * shown; never on a first install (nothing shown yet: recorded silently) */
  const unseen = (seen, installed) => !!seen && SK.update.compare(installed, seen) > 0;

  /* All, Extension (its versions), App (its versions) */
  const filter = (list, which) => (PRODUCTS[which] ? list.filter(e => e.product === which) : list);

  SK.whatsnew = { fixedKey, listOf, heading, whereLabel, unseen, filter };
  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
