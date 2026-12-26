/* ------------------------------------------------------------------
 * Seat Tracker - the viagogo market of one event, as scanned
 *
 * Pure functions over the rows read on a viagogo event page. Prices are
 * viagogo's display prices: every seller sees a different "relative" price,
 * so nothing here tries to turn them back into real prices. A section is
 * ranked on every listing in it, whatever the quantity.
 *
 * store = { eventId, market, sections: { <key>: { key, sprite, zone, label,
 *           readAt, complete, rows: [row] } }, own: { <listingId>: row } }
 * market: 'viagogo', or 'stubhub' (docs/plans/stubhub.md phase 2: the same
 * drawer reads StubHub's event pages; core/stubhub.js gives rows of the same
 * shape, with StubHub's section id as the sprite).
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  /* a section's key: its map id when the row carries one, else its name */
  const keyOf = x => (x.sprite ? String(x.sprite) : 'name:' + String(x.section || x.label || '').trim().toUpperCase());

  const marketOf = x => (x && x.market === 'stubhub' ? 'stubhub' : 'viagogo');
  function emptyStore(eventId, market) {
    return { v: 1, eventId: String(eventId || ''), market: marketOf({ market }), sections: {}, own: {} };
  }

  /* The rows of one section. Your own listings are pinned into every section
   * view, so rows are filtered by their own section, never by the view. */
  function rowsOfSection(rows, section) {
    const key = keyOf(section);
    return rows.filter(r => keyOf(r) === key);
  }

  /* keep a scanned section; a re-scan replaces it whole */
  function putSection(store, section, rows, complete, at) {
    const key = keyOf(section);
    const own = rowsOfSection(rows, section);
    store.sections[key] = {
      key, sprite: section.sprite || '', zone: section.zone || '', label: section.label || (own[0] && own[0].section) || '',
      readAt: at || Date.now(), complete: !!complete, rows: own
    };
    rememberOwn(store, rows);
    return store.sections[key];
  }

  /* The whole list read in one pass (no section picked): every row goes to
   * its own section, and everything read before is replaced. */
  function putAll(store, rows, complete, at, footer) {
    at = at || Date.now();
    const byId = new Map();
    for (const r of rows) if (r && r.id && !byId.has(r.id)) byId.set(r.id, r);
    const groups = new Map();
    for (const r of byId.values()) {
      const key = keyOf(r);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    store.sections = {};
    store.own = {};
    for (const [key, list] of groups) {
      const first = list[0];
      store.sections[key] = { key, sprite: first.sprite || '', zone: first.zone || '', label: first.section || '', readAt: at, complete: !!complete, rows: list };
    }
    rememberOwn(store, [...byId.values()]);
    store.scan = { at, complete: !!complete, listings: byId.size, shown: footer ? footer.shown : null, total: footer ? footer.total : null };
    return store.scan;
  }

  /* your listings are visible in every view: keep the latest of each */
  function rememberOwn(store, rows) {
    for (const r of rows) if (r.mine) store.own[r.id] = r;
  }

  /* 1 + how many are strictly cheaper: ties share a rank */
  function rankOf(price, prices) {
    return 1 + prices.filter(p => p < price).length;
  }

  /* One section, summed up. The gap is the distance to the nearest seller who
   * is not you: above them it is what you would have to come down, and below
   * them (you are the cheapest) it is negative — the room you have to go up.
   * Tickets count each listing at its largest quantity ("1-8 together" is 8).
   * -> { listings, tickets, myTickets, prices, cheapest, cheapestOther, highest, mine: [{ row, rank, gap }], verdict, kind } */
  function summarize(section) {
    const live = section.rows.filter(r => !r.sold && r.price > 0);
    const prices = live.map(r => r.price).sort((a, b) => a - b);
    const cheapest = prices.length ? prices[0] : null;
    const others = live.filter(r => !r.mine).map(r => r.price).sort((a, b) => a - b);
    const cheapestOther = others.length ? others[0] : null;
    const mine = live.filter(r => r.mine)
      .map(r => ({ row: r, rank: rankOf(r.price, prices), gap: cheapestOther === null ? null : r.price - cheapestOther }))
      .sort((a, b) => a.row.price - b.row.price);
    let kind = 'none', verdict = '';
    if (mine.length) {
      const best = mine[0];
      if (live.length === mine.length) { kind = 'alone'; verdict = live.length === 1 ? 'only listing' : 'only your listings'; }
      else if (best.gap <= 0) {
        kind = 'cheapest';
        verdict = best.gap === 0 ? 'tied cheapest'
          : `cheapest by ${money(-best.gap, best.row.currency)}`;
      } else {
        kind = 'above';
        verdict = `${money(best.gap, best.row.currency)} above the cheapest`;
      }
    }
    const qty = r => r.qtyMax || 0;
    const tickets = live.reduce((n, r) => n + qty(r), 0);
    const myTickets = mine.reduce((n, m) => n + qty(m.row), 0);
    return { listings: live.length, tickets, myTickets, sold: section.rows.length - live.length, prices, cheapest, cheapestOther, highest: prices.length ? prices[prices.length - 1] : null, mine, kind, verdict };
  }

  function money(n, currency) {
    return SK.profit ? SK.profit.formatMoney(n, currency || 'USD') : String(n);
  }

  /* every scanned section with its summary, sorted */
  function sectionsView(store, opts) {
    opts = opts || {};
    let list = Object.values(store.sections).map(s => Object.assign({}, s, { sum: summarize(s) }));
    if (opts.onlyMine) list = list.filter(s => s.sum.mine.length);
    const by = {
      section: (a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }),
      gap: (a, b) => gapOf(b) - gapOf(a) || a.label.localeCompare(b.label, 'en', { numeric: true }),
      cheapest: (a, b) => (a.sum.cheapest === null) - (b.sum.cheapest === null) || (a.sum.cheapest || 0) - (b.sum.cheapest || 0),
      listings: (a, b) => b.sum.listings - a.sum.listings,
      /* the listing score (opts.scoreOf(section) -> number | null): best first, unscored last */
      score: (a, b) => {
        const x = scoreOf(a), y = scoreOf(b);
        return (x === null) - (y === null) || (y || 0) - (x || 0) || a.label.localeCompare(b.label, 'en', { numeric: true });
      }
    }[opts.sort || 'section'] || ((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
    const scoreOf = s => {
      const v = opts.scoreOf ? opts.scoreOf(s) : null;
      return Number.isFinite(v) ? v : null;
    };
    return list.sort(by);
  }
  const gapOf = s => (s.sum.mine.length ? s.sum.mine[0].gap : -Infinity);

  /* totals for the drawer's header */
  function totals(store) {
    const all = Object.values(store.sections);
    let listings = 0, tickets = 0, cheapestFor = 0, withMine = 0, oldest = null;
    for (const s of all) {
      const sum = summarize(s);
      listings += sum.listings;
      tickets += sum.tickets;
      if (sum.mine.length) withMine++;
      if (sum.kind === 'cheapest' || sum.kind === 'alone') cheapestFor++;
      if (oldest === null || s.readAt < oldest) oldest = s.readAt;
    }
    return { sections: all.length, listings, tickets, withMine, cheapestFor, ownListings: Object.keys(store.own).length, oldest };
  }

  /* A listing viagogo marks "Instant Download": the label shows among the
   * card's details or its tags, whichever the page puts it in. */
  const INSTANT = /instant\s*download/i;
  const isInstant = r => [...(r.features || []), ...(r.tags || [])].some(t => INSTANT.test(t));

  /* the store with only instant-download listings, plus any row `keep(r)`
   * says yes to (yours with the tickets in hand), and only the sections that
   * still have one; what you own is kept as it is */
  function onlyInstant(store, keep) {
    const sections = {};
    for (const [k, s] of Object.entries(store.sections)) {
      const rows = s.rows.filter(r => isInstant(r) || (!!keep && keep(r)));
      if (rows.length) sections[k] = Object.assign({}, s, { rows });
    }
    return Object.assign({}, store, { sections });
  }

  /* Can a buyer take `n` tickets from this listing? "1 - 10 tickets together"
   * sells any number from 1 to 10, so 2 fits; "4 tickets" sells 4 and only 4.
   * A listing whose quantity was not read never fits a number. n = 0: any.
   * Two more choices: 'single' is a listing of exactly one ticket (not a
   * "1 - 4" that also sells one), 'over10' one that sells more than 10. */
  function fitsQty(r, n) {
    if (!n) return true;
    if (r.qtyMax === null || r.qtyMax === undefined) return false;
    if (n === 'single') return r.qtyMax === 1;
    if (n === 'over10') return r.qtyMax > 10;
    const min = r.qtyMin === null || r.qtyMin === undefined ? r.qtyMax : r.qtyMin;
    return n >= min && n <= r.qtyMax;
  }

  /* the quantity choice in words: "sell 2 tickets", "are single tickets", "sell more than 10 tickets" */
  function qtyWords(n) {
    if (n === 'single') return 'are single tickets';
    if (n === 'over10') return 'sell more than 10 tickets';
    return `sell ${n} ticket${n === 1 ? '' : 's'}`;
  }

  /* Every listing still for sale, every section together, cheapest first;
   * `qty` keeps only the ones that sell that many tickets.
   * -> [{ ...row, label, sectionKey }] */
  function byPrice(sections, qty) {
    const out = [];
    for (const s of sections) {
      for (const r of s.rows) {
        if (r.sold || !(r.price > 0) || !fitsQty(r, qty)) continue;
        out.push(Object.assign({}, r, { label: s.label, sectionKey: s.key }));
      }
    }
    return out.sort((a, b) => a.price - b.price || a.label.localeCompare(b.label, 'en', { numeric: true }) || (a.index || 0) - (b.index || 0));
  }

  /* a price axis with round ticks, for the graphs */
  function axis(min, max, count) {
    if (!(max >= min)) return { min: 0, max: 1, ticks: [0, 1] };
    if (max === min) { min = Math.max(0, min - 1); max += 1; }
    const raw = (max - min) / Math.max(1, (count || 5) - 1);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw) || raw;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(Math.round(v * 100) / 100);
    return { min: lo, max: hi, ticks };
  }

  /* ---------------- one scan, compared on another page --------------- *
   *
   * A scan made while signed in to viagogo knows which listings are yours.
   * It is handed to the listings page (where each listing learns its rank)
   * and to the same event signed out (where your listings carry no ID and
   * must be recognised by what they show). It lives for COMPARE_TTL only:
   * an event page changes all the time, so an old scan would mislead.
   *
   * compare = { v, eventId, name, start, at, expiresAt, complete,
   *             sections: [{ key, label, rows: [slim row] }] }            */

  const COMPARE_TAG = 'SEAT-TRACKER-COMPARE v1';
  const COMPARE_TTL = 30 * 60000;

  const norm = s => String(s === null || s === undefined ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');

  /* What a listing shows a signed-out buyer, apart from its price — which
   * viagogo shows each viewer differently, so it can never be part of it. */
  function fingerprintOf(r) {
    const feats = (r.features || []).map(norm).filter(Boolean).sort();
    return [norm(r.section), norm(r.row), `${r.qtyMin || ''}-${r.qtyMax || ''}`, feats.join('+')].join('|');
  }

  /* only the sections you list in, and only what the other pages need */
  function compareFrom(store, info, at) {
    at = at || Date.now();
    const slim = r => ({
      id: r.mine ? String(r.id) : '', i: Number(r.index) || 0, sprite: r.sprite || '', section: r.section || '', row: r.row || '',
      price: r.price, currency: r.currency || '', qtyMin: r.qtyMin, qtyMax: r.qtyMax,
      features: (r.features || []).slice(), mine: !!r.mine, sold: !!r.sold
    });
    const sections = Object.values(store.sections || {})
      .filter(s => s.rows.some(r => r.mine))
      .map(s => ({ key: s.key, label: s.label, rows: s.rows.map(slim) }));
    return {
      v: 1, eventId: String(store.eventId || ''), name: (info && info.name) || '', start: (info && info.start) || '',
      at, expiresAt: at + COMPARE_TTL, complete: !!(store.scan && store.scan.complete), sections
    };
  }

  const compareLive = (c, now) => !!c && Number(c.expiresAt) > (now || Date.now());
  const packCompare = c => `${COMPARE_TAG}\n${JSON.stringify(c)}`;

  /* -> compare, or throws with a message that says what to do */
  function unpackCompare(text, now) {
    const t = String(text || '');
    const at = t.indexOf(COMPARE_TAG);
    if (at < 0) throw new Error('That is not a Seat Tracker event scan. Press "Copy for compare" in the event page drawer, then paste.');
    let c;
    try { c = JSON.parse(t.slice(at + COMPARE_TAG.length).trim()); } catch (e) { throw new Error('The pasted scan is cut short. Copy it again.'); }
    if (!c || c.v !== 1 || !c.eventId || !Array.isArray(c.sections)) throw new Error('The pasted scan is from another version of Seat Tracker. Scan the event again.');
    if (!compareLive(c, now)) throw new Error('That scan has expired: the event page has moved on since. Scan the event again and copy it.');
    return c;
  }

  /* every listing of yours in a compare -> [{ row, section }] */
  function compareMine(c) {
    const out = [];
    for (const s of (c && c.sections) || []) for (const r of s.rows) if (r.mine && r.id) out.push({ row: r, section: s });
    return out;
  }

  /* Where one of your listings stood in the scan: its rank among every
   * listing of its section and the gap to the cheapest seller who is not you,
   * in the display prices that scan saw. -> null when the scan never saw it */
  function compareStanding(c, listingId) {
    const id = String(listingId);
    for (const s of (c && c.sections) || []) {
      if (!s.rows.some(r => r.mine && r.id === id)) continue;
      const sum = summarize({ rows: s.rows });
      const me = sum.mine.find(m => m.row.id === id);
      if (!me) return { section: s.label, sold: true, listings: sum.listings };
      return {
        section: s.label, rank: me.rank, listings: sum.listings, gap: me.gap, price: me.row.price,
        currency: me.row.currency, cheapestOther: sum.cheapestOther, alone: sum.kind === 'alone'
      };
    }
    return null;
  }

  /* The key a confirmation is kept under on a signed-out page: what the row
   * shows, its price, and how many rows before it show exactly the same. */
  const confirmKey = (r, nth) => `${fingerprintOf(r)}|${r.price}|${nth || 0}`;

  /* Your listings, recognised on a signed-out page of the same event.
   *   rows:    what that page shows, every section
   *   confirm: { <confirmKey>: 'yes' | 'no' } — what you said by hand
   * A row is "mine" when you said so, or when its fingerprint is very strong
   * (row and quantity known) and it and one listing of yours match only each
   * other. Anything else that matches is "possible"; a listing of yours that
   * nothing matches is "hidden" (once the page was read to the end).
   * -> { rows: { <row id>: { status, key, listings: [ids] } },
   *      listings: [{ id, row, section, status, matches: [row] }] }        */
  function matchSignedOut(c, rows, confirm, complete) {
    confirm = confirm || {};
    const keys = new Set(((c && c.sections) || []).map(s => s.key));
    const page = (rows || []).filter(r => keys.has(keyOf(r)));
    const seen = new Map();
    const pageKey = new Map();
    for (const r of page) {
      const base = `${fingerprintOf(r)}|${r.price}`;
      const nth = seen.get(base) || 0;
      seen.set(base, nth + 1);
      pageKey.set(r.id, confirmKey(r, nth));
    }
    const mine = compareMine(c).map(x => ({ id: x.row.id, row: x.row, section: x.section.label, fp: fingerprintOf(x.row), status: 'hidden', matches: [], how: '' }));
    const out = {};
    const said = r => confirm[pageKey.get(r.id)] || '';
    for (const r of page) out[r.id] = { status: 'other', key: pageKey.get(r.id), listings: [] };

    /* 1. what you confirmed, and a listing ID shown as is */
    for (const r of page) {
      const fp = fingerprintOf(r);
      const byId = mine.find(l => l.id === String(r.id));
      if (said(r) === 'no') continue;
      if (byId || said(r) === 'yes') {
        const l = byId || mine.find(x => x.status === 'hidden' && x.fp === fp) || null;
        out[r.id] = { status: 'mine', key: pageKey.get(r.id), listings: l ? [l.id] : [], how: byId ? 'id' : 'you' };
        if (l) Object.assign(l, { status: 'mine', matches: [r], how: byId ? 'id' : 'you' });
      }
    }
    /* 2. the rest, by fingerprint */
    const open = page.filter(r => out[r.id].status === 'other' && said(r) !== 'no');
    for (const l of mine) {
      if (l.status !== 'hidden') continue;
      l.matches = open.filter(r => fingerprintOf(r) === l.fp);
    }
    for (const l of mine) {
      if (l.status !== 'hidden' || !l.matches.length) continue;
      const r = l.matches[0];
      const rivals = mine.filter(x => x.status === 'hidden' && x.fp === l.fp).length;
      const strong = l.matches.length === 1 && rivals === 1 && norm(l.row.row) && l.row.qtyMax;
      if (strong) {
        l.status = 'mine';
        l.how = 'fingerprint';
        out[r.id] = { status: 'mine', key: pageKey.get(r.id), listings: [l.id], how: 'fingerprint' };
      } else {
        l.status = 'possible';
        for (const m of l.matches) {
          const o = out[m.id];
          if (o.status === 'mine') continue;
          o.status = 'possible';
          if (!o.listings.includes(l.id)) o.listings.push(l.id);
        }
      }
    }
    if (!complete) for (const l of mine) if (l.status === 'hidden') l.status = 'unseen';
    return { rows: out, listings: mine };
  }

  /* Where one row stands on the page it was read from: its place in
   * viagogo's own list, its price rank in the section, and the gap to the
   * cheapest row that is neither yours nor possibly yours. */
  function placeOf(row, rows, match) {
    const sec = (rows || []).filter(r => keyOf(r) === keyOf(row) && !r.sold && r.price > 0);
    const prices = sec.map(r => r.price);
    const others = sec.filter(r => !match.rows[r.id] || match.rows[r.id].status === 'other').map(r => r.price).sort((a, b) => a - b);
    const order = (rows || []).slice().sort((a, b) => (a.index || 0) - (b.index || 0));
    return {
      position: order.indexOf(row) + 1, of: order.length,
      rank: rankOf(row.price, prices), listings: sec.length,
      gap: others.length ? row.price - others[0] : null, cheapestOther: others.length ? others[0] : null,
      unsure: sec.filter(r => match.rows[r.id] && match.rows[r.id].status === 'possible').length
    };
  }

  /* ---------------- saved scans, and what changed between two -------- *
   *
   * A scan is saved only when you press Save. Two saved scans of one event
   * (or a saved one and the scan on screen) are compared listing by listing:
   * new, removed, price moved, ticket count moved.
   *
   * Signed in, every row has its listing ID and that is what pairs them.
   * Signed out, rows have no ID: a row is paired with one that looks the
   * same (section, row, features), the same price and quantity first, then
   * in price order. Such a pair is a guess, marked how: 'look'.
   *
   * saved = { v, id, eventId, name, start, at, savedAt, complete, signedIn,
   *           shown, total, rows: [{ id, anon, k, label, row, price,
   *           currency, qtyMin, qtyMax, features, mine, sold }] }          */

  const SAVED_V = 1;
  function currencyOf(rows) {
    const n = new Map();
    for (const r of rows || []) if (r && r.currency) n.set(r.currency, (n.get(r.currency) || 0) + 1);
    let best = '', most = 0;
    for (const [c, k] of n) if (k > most) { best = c; most = k; }
    return best;
  }
  /* Display prices differ between viewers (signed in or out, currency): only
   * scans of one kind are compared, checked or chained. 'in|EUR', 'out|USD'.
   * StubHub shows everyone the same price (docs/plans/stubhub.md F-4) and is
   * stored with the fees off only: its kind is 'sh|<currency>'. */
  function kindOf(scan) {
    const c = scan && scan.currency !== undefined && scan.currency !== null ? scan.currency : currencyOf(scan && scan.rows);
    if (marketOf(scan) === 'stubhub') return 'sh|' + (c || '');
    return (scan && scan.signedIn ? 'in' : 'out') + '|' + (c || '');
  }
  const numOrNull = v => (v === null || v === undefined || v === '' ? null : Number(v));

  function snapshotOf(store, info, savedAt) {
    savedAt = savedAt || Date.now();
    const rows = [];
    for (const s of Object.values((store && store.sections) || {})) {
      for (const r of s.rows) {
        rows.push({
          id: String(r.id), anon: !!r.anon, k: s.key, label: s.label || r.section || '', row: r.row || '',
          price: r.price, currency: r.currency || '', qtyMin: numOrNull(r.qtyMin), qtyMax: numOrNull(r.qtyMax),
          features: (r.features || []).slice(), mine: !!r.mine, sold: !!r.sold,
          ...(r.tags && r.tags.length ? { tags: r.tags.slice() } : {})
        });
      }
    }
    const scan = (store && store.scan) || {};
    const at = scan.at || savedAt;
    const market = marketOf(store);
    return {
      v: SAVED_V, id: String(at), eventId: String((store && store.eventId) || ''), market,
      name: (info && info.name) || '', start: (info && info.start) || '',
      at, savedAt, complete: !!scan.complete,
      /* signed out, viagogo shows no listing ID on any row; StubHub says it
       * in its header (scan.signedIn, read by the drawer) */
      signedIn: market === 'stubhub' ? !!scan.signedIn : rows.some(r => !r.anon),
      /* the prices' currency: what most rows say ('' when none) */
      currency: currencyOf(rows),
      shown: scan.shown === undefined ? null : scan.shown, total: scan.total === undefined ? null : scan.total,
      /* what the scan covered (docs/plans/listing-scans.md T7): { kind,
       * codes, ids }, null for Everything; and on StubHub its own figures
       * per section (SK.stubhub.sectionStatsOf), for summary.outside (D33) */
      scope: (info && info.scope) || scan.scope || null,
      ...(info && info.sectionStats ? { sectionStats: info.sectionStats } : {}),
      rows
    };
  }

  /* ---------------- scopes: what two scans both covered (D14) -------- *
   * A scoped scan covered its scope's section IDs (and its rows' sections
   * without an ID); one of Everything covered every section. Two scans are
   * compared on what both covered: a listing outside that is neither "gone"
   * nor "new". */
  const isScoped = scan => !!(scan && scan.scope && scan.scope.kind && scan.scope.kind !== 'all');
  function keysOf(scan) {
    if (!isScoped(scan)) return null;
    const keys = new Set((scan.scope.ids || []).map(String));
    for (const r of scan.rows || []) if (r && !/^\d+$/.test(String(r.k))) keys.add(String(r.k));
    return keys;
  }
  /* -> the section keys every scan covered, or null when every one is of
   * Everything (all of them, as before) */
  function overlapOf(scans) {
    let out = null;
    for (const s of scans || []) {
      const k = keysOf(s);
      if (!k) continue;
      out = out ? new Set([...out].filter(x => k.has(x))) : k;
    }
    return out;
  }

  const forSale = r => !r.sold && r.price > 0;
  const lookOf = r => [r.k, norm(r.row), (r.features || []).map(norm).filter(Boolean).sort().join('+')].join('|');
  const qtyOf = r => r.qtyMax || 0;
  const sameQty = (a, b) => (a.qtyMin || null) === (b.qtyMin || null) && (a.qtyMax || null) === (b.qtyMax || null);

  /* one section on one side: listings, tickets, cheapest */
  function sideOf(rows) {
    const prices = rows.map(r => r.price).sort((a, b) => a - b);
    return { listings: rows.length, tickets: rows.reduce((n, r) => n + qtyOf(r), 0), cheapest: prices.length ? prices[0] : null };
  }

  /* -> [[a, b, how]] and what was left on each side */
  function pairRows(A, B) {
    const pairs = [];
    const usedA = new Set(), usedB = new Set();
    const idsA = new Map();
    for (const r of A) if (!r.anon && !idsA.has(r.id)) idsA.set(r.id, r);
    for (const b of B) {
      if (b.anon) continue;
      const a = idsA.get(b.id);
      if (!a || usedA.has(a)) continue;
      pairs.push([a, b, 'id']);
      usedA.add(a);
      usedB.add(b);
    }
    /* by what they show, only where a side has no ID: two IDs that differ are two listings */
    const buckets = new Map();
    const put = (r, side) => {
      const k = lookOf(r);
      if (!buckets.has(k)) buckets.set(k, { a: [], b: [] });
      buckets.get(k)[side].push(r);
    };
    for (const r of A) if (!usedA.has(r)) put(r, 'a');
    for (const r of B) if (!usedB.has(r)) put(r, 'b');
    const byPriceThenIndex = (x, y) => x.price - y.price;
    for (const { a, b } of buckets.values()) {
      if (!a.length || !b.length) continue;
      a.sort(byPriceThenIndex);
      b.sort(byPriceThenIndex);
      const can = (x, y) => (x.anon || y.anon) && !usedA.has(x) && !usedB.has(y);
      /* the same price and quantity: nothing changed */
      for (const x of a) {
        const y = b.find(z => can(x, z) && z.price === x.price && sameQty(x, z));
        if (y) { pairs.push([x, y, 'look']); usedA.add(x); usedB.add(y); }
      }
      /* the rest in price order */
      const ra = a.filter(x => !usedA.has(x)), rb = b.filter(y => !usedB.has(y));
      for (let i = 0; i < Math.min(ra.length, rb.length); i++) {
        if (!can(ra[i], rb[i])) continue;
        pairs.push([ra[i], rb[i], 'look']);
        usedA.add(ra[i]);
        usedB.add(rb[i]);
      }
    }
    return { pairs, onlyA: A.filter(r => !usedA.has(r)), onlyB: B.filter(r => !usedB.has(r)) };
  }

  /* What changed from saved scan `a` to the later scan `b`.
   * -> { comparable, warnings, from, to, totals, sections: [...], changes: [...] }
   * change = { kind: 'new' | 'gone' | 'changed', k, label, a, b, how,
   *            delta (price, b - a), qty: { from, to } | null }
   * Only listings for sale count; a sold row is as good as gone. */
  function diffScans(a, b) {
    const shared = overlapOf([a, b]);
    const inside = r => !shared || shared.has(String(r.k));
    const A = ((a && a.rows) || []).filter(forSale).filter(inside);
    const B = ((b && b.rows) || []).filter(forSale).filter(inside);
    const { pairs, onlyA, onlyB } = pairRows(A, B);
    const changes = [];
    const labelOf = r => r.label || '';
    for (const r of onlyB) changes.push({ kind: 'new', k: r.k, label: labelOf(r), a: null, b: r, how: '', delta: 0, qty: null });
    for (const r of onlyA) changes.push({ kind: 'gone', k: r.k, label: labelOf(r), a: r, b: null, how: '', delta: 0, qty: null });
    let same = 0;
    for (const [x, y, how] of pairs) {
      const delta = x.currency === y.currency || !x.currency || !y.currency ? Math.round((y.price - x.price) * 100) / 100 : 0;
      const qty = sameQty(x, y) ? null : { from: x, to: y };
      if (!delta && !qty) { same++; continue; }
      changes.push({ kind: 'changed', k: y.k, label: labelOf(y) || labelOf(x), a: x, b: y, how, delta, qty });
    }

    const keys = new Map();
    for (const r of A.concat(B)) if (!keys.has(r.k)) keys.set(r.k, labelOf(r));
    const sections = [...keys].map(([k, label]) => {
      const sa = sideOf(A.filter(r => r.k === k)), sb = sideOf(B.filter(r => r.k === k));
      const mine = changes.filter(c => c.k === k);
      return {
        key: k, label, a: sa, b: sb,
        status: !sa.listings ? 'new' : !sb.listings ? 'gone' : '',
        added: mine.filter(c => c.kind === 'new').length,
        removed: mine.filter(c => c.kind === 'gone').length,
        down: mine.filter(c => c.delta < 0).length,
        up: mine.filter(c => c.delta > 0).length,
        qty: mine.filter(c => c.qty).length,
        changes: mine.length
      };
    }).sort((x, y) => x.label.localeCompare(y.label, 'en', { numeric: true }));

    const sum = (list, f) => list.reduce((n, c) => n + f(c), 0);
    const qtyMove = c => (c.qty ? qtyOf(c.b) - qtyOf(c.a) : 0);
    const totals = {
      from: sideOf(A), to: sideOf(B),
      added: changes.filter(c => c.kind === 'new').length,
      addedTickets: sum(changes.filter(c => c.kind === 'new'), c => qtyOf(c.b)),
      removed: changes.filter(c => c.kind === 'gone').length,
      removedTickets: sum(changes.filter(c => c.kind === 'gone'), c => qtyOf(c.a)),
      down: changes.filter(c => c.delta < 0).length,
      up: changes.filter(c => c.delta > 0).length,
      qty: changes.filter(c => c.qty).length,
      /* tickets fewer on listings still there: sold, or taken off */
      qtyLess: -sum(changes.filter(c => qtyMove(c) < 0), qtyMove),
      qtyMore: sum(changes.filter(c => qtyMove(c) > 0), qtyMove),
      same,
      guessed: pairs.filter(p => p[2] === 'look').length,
      newSections: sections.filter(s => s.status === 'new').length,
      goneSections: sections.filter(s => s.status === 'gone').length
    };
    const warnings = [];
    if (a && b && marketOf(a) !== 'stubhub' && a.signedIn !== b.signedIn) warnings.push('signed');
    if (a && !a.complete) warnings.push('fromPartial');
    if (b && !b.complete) warnings.push('toPartial');
    /* overlap: the section keys both covered when either was scoped
     * ("compared 3 shared sections"), null when both were of Everything */
    return { comparable: !warnings.includes('signed'), warnings, from: a, to: b, totals, sections, changes, overlap: shared ? [...shared] : null };
  }

  /* ---------------- a saved scan, anywhere ---------------------------- *
   * Stored scans go to Supabase (vg_scans, the team's) so every PC and the
   * app see them. These turn one into a row
   * and back, and a saved scan back into a store the views above take. */

  const isoOf = ms => new Date(Number(ms) || 0).toISOString();

  /* Compact rows (docs/plans/listing-scans.md D34): a stored row leaves out
   * what the scan already says or what is empty. Its section name goes to
   * labels, once per section key; its currency when it is the scan's;
   * anon, mine and sold when false; features and tags when empty; qtyMin
   * and qtyMax when null; row when ''. Keys keep their names (Postgres
   * compresses them, and the rows stay readable).
   * -> { rows, labels: { "<k>": "<section name>" } } */
  const LABEL_MAX = 120;
  function compactRows(rows, currency) {
    const labels = {};
    const out = [];
    const cur = currency || '';
    for (const r of rows || []) {
      if (!r) continue;
      const c = {};
      for (const [key, v] of Object.entries(r)) {
        if (key === 'label') continue;
        if (key === 'currency' && (v || '') === cur) continue;
        if ((key === 'anon' || key === 'mine' || key === 'sold') && !v) continue;
        if ((key === 'features' || key === 'tags') && !(Array.isArray(v) && v.length)) continue;
        if ((key === 'qtyMin' || key === 'qtyMax') && (v === null || v === undefined)) continue;
        if (key === 'row' && !v) continue;
        c[key] = v;
      }
      const k = String(r.k === undefined || r.k === null ? '' : r.k);
      const label = String(r.label || '');
      if (!Object.prototype.hasOwnProperty.call(labels, k)) labels[k] = label.slice(0, LABEL_MAX);
      if (labels[k] !== label) c.label = label;
      out.push(c);
    }
    return { rows: out, labels };
  }

  /* Stored rows back in the shape every reader takes (snapshotOf's).
   * scan: { labels, currency } as stored; a scan from before 7.17.0 has no
   * labels and its rows pass through as they are. */
  function expandRows(rows, scan) {
    const labels = scan && scan.labels;
    if (!Array.isArray(rows) || !labels || typeof labels !== 'object') return rows;
    const cur = (scan && scan.currency) || '';
    const has = (r, k) => r[k] !== undefined && r[k] !== null;
    return rows.map(r => {
      const out = Object.assign({}, r, {
        id: String(r.id), anon: !!r.anon, k: r.k,
        label: r.label !== undefined ? String(r.label) : String(labels[String(r.k)] || ''),
        row: r.row || '', price: r.price,
        currency: r.currency !== undefined ? r.currency : cur,
        qtyMin: has(r, 'qtyMin') ? r.qtyMin : null, qtyMax: has(r, 'qtyMax') ? r.qtyMax : null,
        features: Array.isArray(r.features) ? r.features.slice() : [],
        mine: !!r.mine, sold: !!r.sold
      });
      if (Array.isArray(r.tags) && r.tags.length) out.tags = r.tags.slice();
      return out;
    });
  }

  /* a saved scan -> the vg_scans row save_vg_scan takes: compact rows, their
   * labels and the scope (7.17.0) */
  function scanToRow(saved, extra) {
    extra = extra || {};
    const currency = saved.currency !== undefined && saved.currency !== null ? saved.currency : currencyOf(saved.rows);
    const compact = compactRows(saved.rows || [], currency);
    return {
      market: marketOf(saved), vg_event_id: String(saved.eventId || ''), event_key: extra.eventKey || null,
      name: saved.name || '', start_text: saved.start || '',
      scanned_at: isoOf(saved.at), signed_in: !!saved.signedIn, complete: !!saved.complete,
      shown: saved.shown === null || saved.shown === undefined ? null : saved.shown,
      total: saved.total === null || saved.total === undefined ? null : saved.total,
      listings: (saved.rows || []).filter(forSale).length,
      currency, rows: compact.rows, labels: compact.labels, scope: isScoped(saved) ? saved.scope : null,
      /* restarts the event's scheduled-scan timer (D23): a scan of
       * Everything or a scheduled one always does (the database sees to it);
       * one by hand when it covered the event's whole scope */
      resets: !isScoped(saved) || !!saved.resets,
      summary: saved.summary || null, saved_by: extra.by || ''
    };
  }

  /* a row, with or without its rows (the app's list leaves them out). Its
   * rows come back whole (expandRows); labels stay on the scan, so rows
   * fetched later can be made whole too. */
  function scanFromRow(r) {
    const at = Date.parse(r.scanned_at) || 0;
    const labels = r.labels && typeof r.labels === 'object' ? r.labels : null;
    const rows = Array.isArray(r.rows) ? expandRows(r.rows, { labels, currency: r.currency || '' }) : null;
    return {
      v: SAVED_V, id: String(at), dbId: r.id === undefined ? null : String(r.id), market: marketOf(r), eventId: String(r.vg_event_id || ''), eventKey: r.event_key || null,
      name: r.name || '', start: r.start_text || '', at, savedAt: Date.parse(r.created_at) || at,
      complete: !!r.complete, signedIn: !!r.signed_in,
      shown: r.shown === null || r.shown === undefined ? null : Number(r.shown),
      total: r.total === null || r.total === undefined ? null : Number(r.total),
      listings: Number(r.listings) || 0, by: r.saved_by || '', userId: r.user_id || null,
      currency: r.currency || (rows ? currencyOf(rows) : ''),
      scope: r.scope && typeof r.scope === 'object' ? r.scope : null, labels, resets: r.resets !== false,
      rows,
      ...(r.summary ? { summary: r.summary } : {})
    };
  }

  /* Two lists of saved scans as one, one per scan time, oldest first: what
   * this PC kept and what Supabase has. Every save is kept (2026-12-01), so
   * a list may come without the scans' rows (rows: null, fetched when one is
   * compared): the same scan twice keeps the copy with its rows, and the
   * database id either copy has. cap: only the newest that many (0: all). */
  function mergeSaved(a, b, cap) {
    const by = new Map();
    for (const x of (a || []).concat(b || [])) {
      if (!x || !x.at) continue;
      const y = by.get(x.at);
      if (!y) { by.set(x.at, x); continue; }
      const keep = Array.isArray(y.rows) ? y : Array.isArray(x.rows) ? x : y;
      const dbId = y.dbId || x.dbId || null;
      by.set(x.at, keep.dbId === dbId ? keep : Object.assign({}, keep, { dbId }));
    }
    const list = [...by.values()].sort((x, y) => x.at - y.at);
    return cap ? list.slice(Math.max(0, list.length - cap)) : list;
  }

  /* ---------------- three or more saved scans, side by side ----------- *
   * The picked scans, oldest first, as a timeline: each section's listings,
   * tickets and cheapest in every scan, and each listing followed from scan
   * to scan. Signed in, a listing is followed by its ID (one that comes back
   * after a scan without it is still the same); signed out it has none, so
   * it is paired with the one that looks the same in the scan just before
   * (how: 'look'), as diffScans pairs two. Only listings for sale count.
   * -> { scans, cols: [side] (the whole event, per scan),
   *      sections: [{ key, label, cols: [side], status: 'new' | 'gone' | '', changed }],
   *      tracks: [{ key, label, cells: [row | null], how: 'id' | 'look' | '', changed }],
   *      steps: [diffScans(scan before, scan).totals] (one fewer than scans),
   *      warnings: ['signed'] (signed in and out mixed), ['partial'] (one stopped early),
   *      overlap: the section keys every scan covered when one was scoped, else null }
   * Scans with scopes are compared on what all of them covered (D14).
   * side = { listings, tickets, cheapest } */
  function compareScans(list) {
    const scans = (list || []).filter(x => x && Array.isArray(x.rows)).slice().sort((a, b) => a.at - b.at);
    const n = scans.length;
    const shared = overlapOf(scans);
    const live = scans.map(s => s.rows.filter(forSale).filter(r => !shared || shared.has(String(r.k))));
    const tracks = [];
    const byId = new Map();
    const trackOf = new Map();
    const fresh = how => { const t = { cells: new Array(n).fill(null), how }; tracks.push(t); return t; };
    live.forEach((rows, i) => {
      const { pairs, onlyB } = pairRows(i ? live[i - 1] : [], rows);
      for (const [a, b, how] of pairs) {
        const t = trackOf.get(a);
        t.cells[i] = b;
        if (how === 'look') t.how = 'look';
        trackOf.set(b, t);
        if (!b.anon) byId.set(b.id, t);
      }
      for (const b of onlyB) {
        const back = !b.anon ? byId.get(b.id) : null;
        const t = back && !back.cells[i] ? back : fresh(b.anon ? '' : 'id');
        t.cells[i] = b;
        trackOf.set(b, t);
        if (!b.anon) byId.set(b.id, t);
      }
    });
    for (const t of tracks) {
      const seen = t.cells.filter(Boolean);
      const last = seen[seen.length - 1];
      t.key = last.k;
      t.label = last.label || '';
      t.changed = seen.length !== n || seen.some(r => r.price !== seen[0].price || !sameQty(r, seen[0]));
    }
    const keys = new Map();
    for (const rows of live) for (const r of rows) if (!keys.has(r.k)) keys.set(r.k, r.label || '');
    const sections = [...keys].map(([key, label]) => {
      const cols = live.map(rows => sideOf(rows.filter(r => r.k === key)));
      const first = cols[0], last = cols[n - 1];
      const moved = cols.some(c => c.listings !== first.listings || c.tickets !== first.tickets || c.cheapest !== first.cheapest);
      return {
        key, label, cols,
        status: !first.listings && last.listings ? 'new' : first.listings && !last.listings ? 'gone' : '',
        changed: moved || tracks.some(t => t.key === key && t.changed)
      };
    }).sort((x, y) => x.label.localeCompare(y.label, 'en', { numeric: true }));
    tracks.sort((x, y) => {
      const p = t => (t.cells.find(Boolean) || {}).price || 0;
      return x.label.localeCompare(y.label, 'en', { numeric: true }) || p(x) - p(y);
    });
    const steps = scans.slice(1).map((s, i) => diffScans(scans[i], s).totals);
    const warnings = [];
    if (scans.every(s => marketOf(s) !== 'stubhub') && new Set(scans.map(s => !!s.signedIn)).size > 1) warnings.push('signed');
    if (scans.some(s => !s.complete)) warnings.push('partial');
    return { scans, cols: live.map(sideOf), sections, tracks, steps, warnings, overlap: shared ? [...shared] : null };
  }

  /* a saved scan as a store: sections by their key, your listings in own */
  function storeOf(saved) {
    const store = emptyStore(saved && saved.eventId, saved && saved.market);
    const at = (saved && saved.at) || 0;
    for (const r of (saved && saved.rows) || []) {
      const k = r.k || keyOf(r);
      const s = store.sections[k] || (store.sections[k] = { key: k, label: r.label || '', readAt: at, complete: !!(saved && saved.complete), rows: [] });
      const row = Object.assign({}, r, { section: r.label || '' });
      s.rows.push(row);
      if (row.mine) store.own[row.id] = row;
    }
    store.scan = { at, complete: !!(saved && saved.complete), listings: ((saved && saved.rows) || []).length,
      shown: saved ? saved.shown : null, total: saved ? saved.total : null };
    return store;
  }

  /* ---------------- the team's stored scans: summary, skip rule, days -- *
   * docs/plans/team-scans.md. Each stored scan carries a small summary, with
   * what changed since the stored scan of its kind before it; a day's scans
   * become one daily record (vg_scan_days) once the day is 168 hours old,
   * built from those summaries. Only listings for sale count; a price is per
   * ticket, as viagogo shows it; a listing's tickets are qtyOf (qtyMax). */

  const r2 = n => Math.round(n * 100) / 100;
  /* linear between the two nearest, as a spreadsheet's PERCENTILE */
  function quantile(sorted, p) {
    if (!sorted.length) return null;
    const pos = p * (sorted.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos);
    return r2(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
  }
  function statsOf(rows) {
    const p = rows.map(r => r.price).sort((a, b) => a - b);
    return { min: quantile(p, 0), p25: quantile(p, 0.25), med: quantile(p, 0.5), p75: quantile(p, 0.75), max: quantile(p, 1) };
  }
  const ticketsIn = rows => rows.reduce((n, r) => n + qtyOf(r), 0);

  /* The summary stored with a scan. prev: the latest stored scan of the same
   * kind, with its rows, or null (then delta is null: what changed before
   * this scan is unknown).
   * -> { v, kind, at, listings, tickets, price: { min, p25, med, p75, max },
   *      sections: { [k]: { label, listings, tickets, min, med, max } },
   *      delta: null | { from, fromId, gone, less, added, more, up, down, sections } }
   * gone / less: { listings, tickets, value } (value at the old price);
   * estimated sold = gone + less (a listing taken down looks the same).
   * delta.sections[k]: { gone, less, added, min? }; min = [cheapest before,
   * cheapest now], only for a section with listings in both (since 7.15.0).
   * Since 7.17.0 (docs/plans/listing-scans.md D14, D33): with a scope on
   * either scan, the delta counts only the sections both covered, and
   * says how many (delta.shared); a scoped StubHub scan keeps StubHub's own
   * figures for the sections outside its scope, numbers only:
   * outside: { [id]: [listings, tickets, min, med, max, name] }. */
  const OUTSIDE_MAX = 3000;
  function scanSummary(scan, prev) {
    const live = ((scan && scan.rows) || []).filter(forSale);
    const sections = {};
    for (const r of live) (sections[r.k] = sections[r.k] || { label: r.label || '', rows: [] }).rows.push(r);
    for (const k of Object.keys(sections)) {
      const st = statsOf(sections[k].rows);
      sections[k] = { label: sections[k].label, listings: sections[k].rows.length, tickets: ticketsIn(sections[k].rows), min: st.min, med: st.med, max: st.max };
    }
    const kind = kindOf(scan);
    let delta = null;
    if (prev && Array.isArray(prev.rows) && kindOf(prev) === kind) {
      const d = diffScans(prev, scan);
      const gone = { listings: 0, tickets: 0, value: 0 }, less = { listings: 0, tickets: 0, value: 0 };
      const added = { listings: 0, tickets: 0 }, more = { listings: 0, tickets: 0 };
      const secs = {};
      const sec = k => (secs[k] = secs[k] || { gone: [0, 0, 0], less: [0, 0, 0], added: [0, 0] });
      for (const c of d.changes) {
        if (c.kind === 'gone') {
          const t = qtyOf(c.a), v = c.a.price * t;
          gone.listings++; gone.tickets += t; gone.value += v;
          const x = sec(c.k).gone; x[0]++; x[1] += t; x[2] += v;
        } else if (c.kind === 'new') {
          const t = qtyOf(c.b);
          added.listings++; added.tickets += t;
          const x = sec(c.k).added; x[0]++; x[1] += t;
        } else if (c.qty) {
          const move = qtyOf(c.b) - qtyOf(c.a);
          if (move < 0) {
            const v = c.a.price * -move;
            less.listings++; less.tickets += -move; less.value += v;
            const x = sec(c.k).less; x[0]++; x[1] += -move; x[2] += v;
          } else if (move > 0) { more.listings++; more.tickets += move; }
        }
      }
      /* each section's cheapest in the scan before and in this one, when it
       * has listings in both (features per event: Cheapest moved) */
      const shared = d.overlap ? new Set(d.overlap) : null;
      const before = {};
      for (const r of prev.rows.filter(forSale)) (before[r.k] = before[r.k] || []).push(r);
      for (const k of Object.keys(sections)) {
        if (shared && !shared.has(String(k))) continue;
        const a = before[k] ? statsOf(before[k]).min : null, b = sections[k].min;
        if (a !== null && b !== null) sec(k).min = [a, b];
      }
      gone.value = r2(gone.value);
      less.value = r2(less.value);
      for (const x of Object.values(secs)) { x.gone[2] = r2(x.gone[2]); x.less[2] = r2(x.less[2]); }
      delta = {
        from: prev.at, fromId: prev.dbId || null, gone, less, added, more,
        up: d.totals.up, down: d.totals.down, sections: secs,
        ...(shared ? { shared: shared.size } : {})
      };
    }
    const out = { v: 1, kind, at: scan.at, listings: live.length, tickets: ticketsIn(live), price: statsOf(live), sections, delta };
    if (isScoped(scan) && scan.sectionStats && typeof scan.sectionStats === 'object') {
      const inside = new Set((scan.scope.ids || []).map(String));
      const outside = {};
      let n = 0;
      for (const [id, x] of Object.entries(scan.sectionStats)) {
        if (inside.has(String(id)) || !Array.isArray(x) || n >= OUTSIDE_MAX) continue;
        outside[id] = x.slice(0, 6);
        n++;
      }
      if (n) out.outside = outside;
    }
    return out;
  }

  /* viagogo's discount on this event for this viewer (docs/plans/lot-review.md
   * T3): r = shown ÷ real price of the scanner's own listings in the scan
   * (rows marked mine, with their id; real = My listings' price, in the same
   * currency). r is the same for every listing of the event in one view
   * (price-watch S5), so one listing is enough; the middle one of several.
   * Only viagogo (StubHub shows the seller's price). Rounded to 4 places.
   * listings: { [id]: { price, currency } } -> r | null */
  function shownRatio(scan, listings) {
    if (!scan || marketOf(scan) === 'stubhub') return null;
    const out = [];
    for (const r of scan.rows || []) {
      if (!r || !r.mine || !r.id || !(Number(r.price) > 0)) continue;
      const l = (listings || {})[String(r.id)];
      if (!l || !(Number(l.price) > 0)) continue;
      if (r.currency && l.currency && String(r.currency).toUpperCase() !== String(l.currency).toUpperCase()) continue;
      const x = Number(r.price) / Number(l.price);
      if (x > 0.2 && x < 3) out.push(x);
    }
    if (!out.length) return null;
    out.sort((a, b) => a - b);
    const mid = out.length % 2 ? out[(out.length - 1) / 2] : (out[out.length / 2 - 1] + out[out.length / 2]) / 2;
    return Math.round(mid * 10000) / 10000;
  }

  /* Deleting a stored scan (docs/plans/listing-scans.md D36, T14): the scan
   * whose changes were measured against it gets them measured again, against
   * the scan before it. From the event's stored list (no rows needed):
   * -> { next, before }
   *   next    the scan whose summary.delta.fromId is that scan's database id,
   *           or null (none depends on it)
   *   before  the newest scan of next's kind older than the deleted one, or
   *           null (next's changes are cleared) */
  const kindSaid = x => (x && x.summary && x.summary.kind) || kindOf(x);
  function afterDelete(list, dbId) {
    const id = String(dbId);
    const all = (list || []).filter(Boolean);
    const gone = all.find(x => String(x.dbId) === id) || null;
    const next = all.filter(x => String(x.dbId) !== id && x.summary && x.summary.delta && String(x.summary.delta.fromId) === id)
      .sort((a, b) => a.at - b.at)[0] || null;
    if (!next) return { next: null, before: null };
    const kind = kindSaid(next);
    const until = gone ? gone.at : next.at;
    const before = all.filter(x => String(x.dbId) !== id && x !== next && x.at < until && kindSaid(x) === kind)
      .sort((a, b) => b.at - a.at)[0] || null;
    return { next, before };
  }
  /* the changes `next` has against `before` (both with their rows), as
   * scanSummary measures them; null with no `before`, or one of another kind */
  function redelta(next, before) {
    if (!next || !Array.isArray(next.rows) || !before || !Array.isArray(before.rows)) return null;
    if (kindOf(next) !== kindOf(before)) return null;
    return scanSummary(next, before).delta;
  }

  /* "40 min ago", "3 h ago", "2 days ago" */
  function agoText(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h} h ago`;
    return `${Math.round(h / 24)} days ago`;
  }

  /* The skip rule ("Balanced"): is a new scan worth storing, against the
   * latest stored scan of its kind (with rows)? Always the first of its kind,
   * and always a day after the last stored, so every day has a point.
   * Otherwise any of: a section came or went; a section's cheapest moved 3%;
   * more than 2 listings changed in any way; tickets for sale moved 2%.
   * Nothing is lost by skipping: the next stored scan's delta is taken
   * against the latest stored one, so slow drift adds up and is caught.
   * -> { worth, why, changed, ticketsMove } */
  const WORTH = { listings: 2, tickets: 0.02, cheapest: 0.03, maxAge: 24 * 3600e3 };
  const EPS = 1e-9;
  function worthSaving(prev, scan, now) {
    if (!prev || !Array.isArray(prev.rows) || kindOf(prev) !== kindOf(scan)) {
      return { worth: true, why: 'the first of its kind', changed: null, ticketsMove: null };
    }
    if (scan.at - prev.at >= WORTH.maxAge) return { worth: true, why: 'a day since the last stored', changed: null, ticketsMove: null };
    const d = diffScans(prev, scan);
    const changed = d.changes.length;
    const from = d.totals.from.tickets, to = d.totals.to.tickets;
    const ticketsMove = Math.abs(to - from) / Math.max(1, from);
    const since = ` since the scan stored ${agoText((now || scan.at) - prev.at)}`;
    const many = n => `${n} ${n === 1 ? 'listing' : 'listings'} changed`;
    const out = (worth, why) => ({ worth, why, changed, ticketsMove });
    const came = d.sections.find(x => x.status === 'new' || x.status === 'gone');
    if (came) return out(true, `section ${came.label} ${came.status === 'new' ? 'came' : 'went'}${since}`);
    const moved = d.sections.find(x => !x.status && x.a.cheapest > 0 && x.b.cheapest !== null
      && Math.abs(x.b.cheapest - x.a.cheapest) / x.a.cheapest >= WORTH.cheapest - EPS);
    if (moved) return out(true, `the cheapest in ${moved.label} moved ${Math.round(Math.abs(moved.b.cheapest - moved.a.cheapest) / moved.a.cheapest * 100)}%${since}`);
    if (changed > WORTH.listings) return out(true, many(changed) + since);
    if (ticketsMove >= WORTH.tickets - EPS) return out(true, `tickets for sale moved ${Math.round(ticketsMove * 100)}%${since}`);
    return out(false, (changed ? many(changed) : 'nothing changed') + since);
  }

  /* a scoped scan's section keys: its scope's ids, and the keys of its
   * summary's sections (rows without an ID); [] for Everything */
  const keysOfScope = s => (isScoped(s) ? [...new Set((s.scope.ids || []).map(String).concat(Object.keys((s.summary && s.summary.sections) || {})))] : []);

  /* the UTC day of a time: '2026-11-24' */
  const dayKey = at => new Date(Number(at) || 0).toISOString().slice(0, 10);

  /* One event's scans of one UTC day, oldest first, each with its summary,
   * as the day's record (vg_scan_days.summary).
   * -> { v, day, main (the kind with the most scans), kinds: { [kind]: {
   *      scans, first, last ({ at, listings, tickets, price }), low, high,
   *      sold: { listings, tickets, value, partial }, added, up, down, gaps,
   *      sections: { [k]: { label, last: [listings, tickets, min, med], low,
   *                         sold: [listings, tickets, value], added: [listings, tickets],
   *                         covered, seen } },
   *      points: [[at, listings, tickets, min, med, scoped?]],
   *      r?: the middle of its scans' summary.r (docs/plans/lot-review.md) } } }
   * Since 7.17.0 (docs/plans/listing-scans.md D21, D33): covered counts the
   * scans that read a section's rows (a scan of Everything reads every
   * section; a scoped one its scope's), seen the scoped StubHub scans that
   * only had StubHub's figures for it (summary.outside). Sales come from
   * the rows alone. A section's last is the last scan that saw it; a
   * point of a scoped scan ends in 1 (its totals are its scope's).
   * sold sums the day's deltas (gone + less; partial = the less listings);
   * gaps counts scans with no delta (what changed before them is unknown).
   * Average price per sold ticket = sold.value / sold.tickets. */
  function dayOf(scans) {
    const list = (scans || []).filter(s => s && s.summary).slice().sort((a, b) => a.at - b.at);
    const kinds = {};
    for (const s of list) {
      const sum = s.summary;
      const kind = sum.kind || kindOf(s);
      const k = kinds[kind] || (kinds[kind] = {
        scans: 0, first: null, last: null, low: null, high: null,
        sold: { listings: 0, tickets: 0, value: 0, partial: 0 }, added: { listings: 0, tickets: 0 }, up: 0, down: 0, gaps: 0,
        sections: {}, points: [], rs: []
      });
      const at = sum.at !== undefined ? sum.at : s.at;
      const price = sum.price || {};
      const point = { at, listings: sum.listings || 0, tickets: sum.tickets || 0, price };
      k.scans++;
      if (Number(sum.r) > 0) k.rs.push(Number(sum.r));
      if (!k.first) k.first = point;
      k.last = point;
      if (price.min !== null && price.min !== undefined) k.low = k.low === null ? price.min : Math.min(k.low, price.min);
      if (price.max !== null && price.max !== undefined) k.high = k.high === null ? price.max : Math.max(k.high, price.max);
      k.points.push([at, point.listings, point.tickets, price.min === undefined ? null : price.min, price.med === undefined ? null : price.med].concat(isScoped(s) ? [1] : []));
      const sec = (key, label) => (k.sections[key] = k.sections[key] || { label: label || '', last: [0, 0, null, null], low: null, sold: [0, 0, 0], added: [0, 0], covered: 0, seen: 0 });
      for (const [key, x] of Object.entries(sum.sections || {})) {
        const t = sec(key, x.label);
        if (x.label) t.label = x.label;
        if (x.min !== null && x.min !== undefined) t.low = t.low === null ? x.min : Math.min(t.low, x.min);
      }
      for (const [key, x] of Object.entries(sum.outside || {})) {
        if (!Array.isArray(x)) continue;
        const t = sec(key, x[5]);
        if (!t.label && x[5]) t.label = String(x[5]);
        if (x[2] !== null && x[2] !== undefined) t.low = t.low === null ? x[2] : Math.min(t.low, x[2]);
      }
      for (const key of keysOfScope(s)) sec(key);
      const d = sum.delta;
      if (!d) { k.gaps++; continue; }
      k.sold.listings += d.gone.listings + d.less.listings;
      k.sold.tickets += d.gone.tickets + d.less.tickets;
      k.sold.value += d.gone.value + d.less.value;
      k.sold.partial += d.less.listings;
      k.added.listings += d.added.listings;
      k.added.tickets += d.added.tickets;
      k.up += d.up || 0;
      k.down += d.down || 0;
      for (const [key, x] of Object.entries(d.sections || {})) {
        const t = sec(key);
        t.sold[0] += x.gone[0] + x.less[0];
        t.sold[1] += x.gone[1] + x.less[1];
        t.sold[2] += x.gone[2] + x.less[2];
        t.added[0] += x.added[0];
        t.added[1] += x.added[1];
      }
    }
    for (const k of Object.values(kinds)) {
      k.sold.value = r2(k.sold.value);
      /* the day's r (shownRatio): the middle one of its scans', when any had one */
      const rs = k.rs.sort((a, b) => a - b);
      delete k.rs;
      if (rs.length) k.r = Math.round((rs.length % 2 ? rs[(rs.length - 1) / 2] : (rs[rs.length / 2 - 1] + rs[rs.length / 2]) / 2) * 10000) / 10000;
      for (const t of Object.values(k.sections)) t.sold[2] = r2(t.sold[2]);
    }
    /* each section as the kind's last scan that read it had it, and how
     * many scans read it (covered) or only had StubHub's figures (seen) */
    for (const s of list) {
      const kind = s.summary.kind || kindOf(s);
      const secs = kinds[kind].sections;
      const scope = isScoped(s) ? new Set(keysOfScope(s)) : null;
      for (const [key, t] of Object.entries(secs)) {
        if (scope && !scope.has(key) && !(s.summary.sections || {})[key]) continue;
        t.last = [0, 0, null, null];
        t.covered++;
      }
      for (const [key, x] of Object.entries(s.summary.sections || {})) secs[key].last = [x.listings, x.tickets, x.min, x.med];
      for (const [key, x] of Object.entries(s.summary.outside || {})) {
        if (!Array.isArray(x) || !secs[key] || (scope && scope.has(key))) continue;
        secs[key].last = [Number(x[0]) || 0, Number(x[1]) || 0, x[2] === undefined ? null : x[2], x[3] === undefined ? null : x[3]];
        secs[key].seen++;
      }
    }
    let main = '';
    for (const [kind, k] of Object.entries(kinds)) {
      if (!main || k.scans > kinds[main].scans || (k.scans === kinds[main].scans && k.last.at > kinds[main].last.at)) main = kind;
    }
    return { v: 1, day: list.length ? dayKey(list[0].at) : '', main, kinds };
  }

  /* a vg_scan_days row, as the app takes it */
  function dayFromRow(r) {
    return {
      market: marketOf(r), eventId: String(r.vg_event_id || ''), day: String(r.day || ''), eventKey: r.event_key || null,
      name: r.name || '', start: r.start_text || '', scans: Number(r.scans) || 0,
      summary: r.summary || null, at: Date.parse(r.created_at) || 0
    };
  }

  /* The words for a listing gone or tickets fewer: viagogo's are an
   * estimate of sales; on StubHub they are only removed (G1-G3: it may as
   * well be taken down or sold elsewhere) */
  const goneWord = market => (marketOf({ market }) === 'stubhub' ? 'removed' : 'sold');
  const MARKET_LABELS = { viagogo: 'viagogo', stubhub: 'StubHub' };
  const marketLabel = market => MARKET_LABELS[marketOf({ market })];
  /* the short chips (F3) */
  const MARKET_CHIPS = { viagogo: 'vg', stubhub: 'SH' };
  const marketChip = market => MARKET_CHIPS[marketOf({ market })];

  /* ---------------- one list, both platforms (docs/plans/stubhub.md phase 3) ---- */

  const MERGE_STALE = 24 * 3600e3;   // F2: another platform's scan older than this is greyed
  const PAIR_GAP = 0.02;             // 1b.9: a look-alike's dollar price within 2 %
  const normRow = s => String(s || '').toUpperCase().replace(/^ROW\s*/, '').replace(/[^A-Z0-9]/g, '');
  const normName = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  /* Where a section name sits on the event: the map sector it is mapped to,
   * or a tribune (several sectors); null when not mapped. Through the names
   * list and the event's sectors (SK.viagogo.sectorFor), never a guess (D4). */
  function placeOnEvent(ev, label, market) {
    if (!ev || !SK.viagogo || !SK.viagogo.sectorFor) return null;
    const r = SK.viagogo.sectorFor(ev, label, market);
    if (r && (r.how === 'matched' || r.how === 'remembered') && r.code) return { key: 'sec:' + normName(r.code), label: String(r.code), codes: [String(r.code)] };
    if (r && r.how === 'zone' && Array.isArray(r.codes) && r.codes.length) {
      const codes = r.codes.map(String).slice().sort();
      return { key: 'zone:' + codes.map(normName).join('+'), label: `${String(label).trim()} (${codes.join(', ')})`, codes };
    }
    return null;
  }

  /* Several platforms' scans of one event as one list (F1-F6).
   * parts: [{ market, rows (a snapshot's rows: SK.market.snapshotOf), at,
   *   own (the page's own scan: listed first, counted in a pair), complete }]
   * ctx: { ev (the tracked event: its sectors and names map the sections),
   *   toUsd(amount, currency, at) -> dollars | null, now, only ('viagogo' |
   *   'stubhub': that platform's rows only) }
   * -> { platforms: [{ market, at, own, complete, stale, listings }],
   *      sections: [{ key, label, codes, mapped, markets: { <market>: { listings, tickets, cheapest, currency, cheapestUsd } },
   *                   cheapestUsd, listings, tickets, rows }],
   *      totals: { sections, listings, tickets, pairs, byMarket: { <market>: { listings, tickets } } } }
   * A row: the platform's own row plus { market, at, usd (null: no rate), rank (in its section, on its platform,
   *   ties share), anywhere (the cheapest in dollars on any platform), pair ({ market, id } of its look-alike),
   *   counted (false for the other half of a pair) }. Rows with no rate sort last. */
  function mergeScans(parts, ctx) {
    ctx = ctx || {};
    const now = ctx.now || Date.now();
    const toUsd = ctx.toUsd || ((n, c) => (c === 'USD' ? n : null));
    const list = (parts || []).filter(p => p && Array.isArray(p.rows));
    const ordered = list.slice().sort((a, b) => (b.own ? 1 : 0) - (a.own ? 1 : 0));
    const groups = new Map();
    const places = new Map();
    const placeOf = (label, market) => {
      const k = market + '|' + label;
      if (!places.has(k)) places.set(k, placeOnEvent(ctx.ev, label, market));
      return places.get(k);
    };
    const platforms = [];
    for (const p of ordered) {
      const market = marketOf(p);
      let n = 0;
      for (const r of p.rows) {
        if (!r || r.sold || !(r.price > 0)) continue;
        n++;
        const label = String(r.label || r.section || '').trim();
        const place = placeOf(label, market);
        const key = place ? place.key : `name:${market}:${normName(label) || '?'}`;
        if (!groups.has(key)) {
          groups.set(key, { key, label: place ? place.label : label, codes: place ? place.codes : [], mapped: !!place, market: place ? null : market, rows: [] });
        }
        const usd = toUsd(r.price, r.currency, p.at);
        groups.get(key).rows.push(Object.assign({}, r, {
          label, market, at: p.at, usd: usd > 0 ? Math.round(usd * 100) / 100 : null, rank: 0, anywhere: false, pair: null, counted: true
        }));
      }
      platforms.push({ market, at: p.at || 0, own: !!p.own, complete: p.complete !== false, stale: !p.own && !!p.at && now - p.at > MERGE_STALE, listings: n });
    }
    const ownMarket = ordered.length ? marketOf(ordered[0]) : 'viagogo';
    let pairs = 0;
    for (const g of groups.values()) {
      /* ranks per platform, by the platform's own price */
      const byM = {};
      for (const r of g.rows) (byM[r.market] = byM[r.market] || []).push(r.price);
      for (const r of g.rows) r.rank = rankOf(r.price, byM[r.market]);
      const usds = g.rows.map(r => r.usd).filter(x => x !== null);
      const low = usds.length ? Math.min(...usds) : null;
      for (const r of g.rows) r.anywhere = low !== null && r.usd === low;
      /* look-alikes (F6, 1b.9): mapped sections only, the same row and
       * quantities, dollars within 2 %; the closest first, each once */
      if (g.mapped) {
        const mine = g.rows.filter(r => r.market === ownMarket && r.usd !== null);
        const others = g.rows.filter(r => r.market !== ownMarket && r.usd !== null);
        const cands = [];
        for (const a of mine) for (const b of others) {
          if (normRow(a.row) !== normRow(b.row)) continue;
          if ((a.qtyMin || null) !== (b.qtyMin || null) || (a.qtyMax || null) !== (b.qtyMax || null)) continue;
          const gap = Math.abs(a.usd - b.usd) / Math.max(a.usd, b.usd);
          if (gap <= PAIR_GAP) cands.push({ a, b, gap });
        }
        cands.sort((x, y) => x.gap - y.gap);
        for (const c of cands) {
          if (c.a.pair || c.b.pair) continue;
          c.a.pair = { market: c.b.market, id: String(c.b.id) };
          c.b.pair = { market: c.a.market, id: String(c.a.id) };
          c.b.counted = false;
          pairs++;
        }
      }
    }
    const only = ctx.only ? marketOf({ market: ctx.only }) : null;
    const byMarket = {};
    const sections = [];
    for (const g of groups.values()) {
      let rows = only ? g.rows.filter(r => r.market === only) : g.rows;
      if (!rows.length) continue;
      /* a pair with one half filtered out counts its shown half */
      rows = rows.map(r => (!r.counted && only ? Object.assign({}, r, { counted: true }) : r));
      rows.sort((a, b) => (a.usd === null) - (b.usd === null) || (a.usd || 0) - (b.usd || 0) || a.price - b.price || (a.market === ownMarket ? -1 : 1));
      const markets = {};
      for (const r of rows) {
        const s = markets[r.market] = markets[r.market] || { listings: 0, tickets: 0, cheapest: null, currency: r.currency || '', cheapestUsd: null };
        s.listings++;
        s.tickets += r.qtyMax || 0;
        if (s.cheapest === null || r.price < s.cheapest) { s.cheapest = r.price; s.currency = r.currency || ''; }
        if (r.usd !== null && (s.cheapestUsd === null || r.usd < s.cheapestUsd)) s.cheapestUsd = r.usd;
        const t = byMarket[r.market] = byMarket[r.market] || { listings: 0, tickets: 0 };
        t.listings++;
        t.tickets += r.qtyMax || 0;
      }
      const counted = rows.filter(r => r.counted);
      const usds = rows.map(r => r.usd).filter(x => x !== null);
      sections.push({
        key: g.key, label: g.label, codes: g.codes, mapped: g.mapped, markets, rows,
        cheapestUsd: usds.length ? Math.min(...usds) : null,
        listings: counted.length, tickets: counted.reduce((n, r) => n + (r.qtyMax || 0), 0)
      });
    }
    sections.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
    return {
      platforms, sections,
      totals: {
        sections: sections.length,
        listings: sections.reduce((n, s) => n + s.listings, 0),
        tickets: sections.reduce((n, s) => n + s.tickets, 0),
        pairs: only ? 0 : pairs, byMarket
      }
    };
  }

  SK.market = {
    marketOf, goneWord, marketLabel, marketChip, mergeScans, MERGE_STALE, PAIR_GAP,
    scanToRow, scanFromRow, mergeSaved, storeOf, compactRows, expandRows, isScoped, overlapOf,
    kindOf, scanSummary, shownRatio, afterDelete, redelta, worthSaving, WORTH, agoText, dayKey, dayOf, dayFromRow,
    keyOf, emptyStore, rowsOfSection, putSection, putAll, rememberOwn, rankOf, summarize, sectionsView, totals, axis, isInstant, onlyInstant, fitsQty, qtyWords, byPrice,
    COMPARE_TTL, fingerprintOf, compareFrom, compareLive, packCompare, unpackCompare, compareMine, compareStanding, confirmKey, matchSignedOut, placeOf,
    snapshotOf, diffScans, compareScans
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
