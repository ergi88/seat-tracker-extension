/* ------------------------------------------------------------------
 * Read an event the way a PC's scan will, with no browser
 * (docs/plans/venue-maps.md §4a, docs/maps.md).
 *
 *   node scripts/site-check.mjs <link>                    read it all from the sites
 *   node scripts/site-check.mjs <link> --facts <file>     the page's facts from a PC
 *                                                         (scripts/ask-pc.mjs saves them)
 *   ... --json                                            the same, as JSON
 *
 * It runs the extension's own adapter (sites/<site>.js): its loadEvent and
 * its scan, so the sectors, their codes, prices and free seats are the very
 * numbers a PC will show. posttick's event page turns scripts away (a
 * Cloudflare check), so for posttick the page's few facts (seats.io keys,
 * prices, currency, hall) come from a PC with --facts; everything else is
 * seats.io's, which answers scripts. Nothing is written anywhere.
 * ------------------------------------------------------------------ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SK, ctx, eventOf } from './site-node.mjs';

/* -> { site, ev (as a PC stores it after loading), cats, sectors: [{ id, code, name, seats, free, freeByPrice, unmapped }], errors } */
export async function readEvent(link, facts) {
  const { site, ev } = eventOf(link);
  const c = ctx();
  if (facts) {
    if (facts.site && facts.site !== ev.site) throw new Error(`the facts are of a ${facts.site} event, the link is ${ev.site}`);
    Object.assign(ev, { title: facts.title || '', date: facts.date || '', extra: Object.assign({}, ev.extra, facts.extra) });
    /* the page is the PC's to read: never asked for from here */
    const page = new URL(site.origin).host;
    const text = c.net.text;
    c.net = Object.assign({}, c.net, { text: url => (new URL(url).host.endsWith(page) ? Promise.reject(new Error('the page was read by a PC')) : text(url)) });
  }
  let got;
  try {
    got = await site.loadEvent(ev, c);
  } catch (e) {
    if (/HTTP 403/.test(e.message) && !facts) {
      throw new Error(`${site.label} turned this script away (HTTP 403: its bot check). Ask a PC to read the page: `
        + `node scripts/ask-pc.mjs "${link}", then run this again with --facts <the file it saved>.`);
    }
    throw e;
  }
  const loaded = Object.assign({}, ev, {
    title: got.title || ev.title, date: got.date || ev.date, sectors: got.sectors || [],
    extra: Object.assign({}, ev.extra, got.extra), cats: got.cats || {}
  });
  const ids = loaded.sectors.map(s => s.id);
  const res = ids.length ? await site.scan(loaded, ids, c) : { results: {}, errors: [] };
  const cats = Object.assign({}, loaded.cats, res.cats || {});
  const priceOf = cat => { const k = cats[String(cat)]; return k && k.price !== null && k.price !== undefined ? k.price : null; };
  const sectors = loaded.sectors.map(s => {
    const r = (res.results || {})[s.id];
    if (!r) return { id: s.id, code: s.code, name: s.name || s.id, seats: 0, free: null, freeByPrice: {}, unmapped: false, missing: true };
    if (r.unmapped) return { id: s.id, code: s.code, name: s.name || s.id, seats: 0, free: null, freeByPrice: {}, unmapped: true, note: r.note || '' };
    const freeByPrice = {};
    let free = 0;
    for (const seat of r.seats || []) {
      if (!seat.free) continue;
      free++;
      const p = priceOf(seat.cat);
      const k = p === null ? (r.price != null ? String(r.price) : '?') : String(p);
      freeByPrice[k] = (freeByPrice[k] || 0) + 1;
    }
    return { id: s.id, code: s.code, name: s.name || s.id, seats: (r.seats || []).length, free, freeByPrice, unmapped: false };
  });
  return { site: site.id, ev: loaded, cats, sectors, errors: res.errors || [] };
}

function report(out) {
  const { ev, cats, sectors, errors } = out;
  const x = ev.extra || {};
  const cur = x.currency || (SK.site(out.site).currency ? SK.site(out.site).currency(ev) : '');
  const lines = [
    `${ev.title || ev.key}`,
    `site ${out.site} · event ${ev.siteId}${ev.date ? ` · starts ${ev.date}` : ''}${x.hall ? ` · hall "${x.hall}"` : ''}${cur ? ` · prices in ${cur}` : ''}`,
    ''
  ];
  const priced = Object.values(cats).filter(c => c && c.label);
  if (priced.length) {
    lines.push('Price categories (only priced ones are sold):');
    for (const c of priced) lines.push(`  ${String(c.label).padEnd(18)} ${c.price === null ? 'not sold (no price on the page)' : cur + c.price}`);
    lines.push('');
  }
  const w = Math.max(6, ...sectors.map(s => s.code.length));
  lines.push(`${'Sector'.padEnd(w)}  ${'Seats'.padStart(5)}  ${'Free'.padStart(5)}  Free by price`);
  for (const s of sectors) {
    const by = Object.entries(s.freeByPrice).sort((a, b) => Number(b[0]) - Number(a[0])).map(([p, n]) => `${n}×${cur}${p}`).join(', ');
    const free = s.unmapped ? 'GA' : s.missing ? '—' : String(s.free);
    lines.push(`${s.code.padEnd(w)}  ${String(s.seats).padStart(5)}  ${free.padStart(5)}  ${s.unmapped ? s.note : by}${s.code !== s.name ? `   (${s.name})` : ''}`);
  }
  const total = sectors.reduce((n, s) => n + (s.free || 0), 0);
  lines.push('', `${sectors.length} sectors · ${sectors.reduce((n, s) => n + s.seats, 0)} seats · ${total} free`);
  if (errors.length) lines.push('', 'Errors:', ...errors.map(e => '  ' + e));
  return lines.join('\n');
}

async function main(argv) {
  const link = argv.find(a => /^https?:\/\//.test(a));
  if (!link) throw new Error('node scripts/site-check.mjs <event link> [--facts <file>] [--json]');
  const fi = argv.indexOf('--facts');
  const facts = fi >= 0 ? JSON.parse(fs.readFileSync(argv[fi + 1], 'utf8')) : null;
  const out = await readEvent(link, facts);
  console.log(argv.includes('--json') ? JSON.stringify(out, null, 2) : report(out));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
}
