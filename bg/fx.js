/* ------------------------------------------------------------------
 * Seat Tracker - exchange rates to lek (service worker)
 *
 * Lek is the base currency. Every 12 hours, whichever PC syncs first reads
 * the rates and stores them for the team, as the rates of the day it read
 * them (a second reading the same day replaces the first: a day keeps its
 * latest). Every amount converts at the rate of the day it was read. Rates by Iliria'98 Money Exchange, read from its
 * public home page (no API, no key): https://iliria98.com
 *
 * The page lists, per currency, the lek Iliria'98 pays for one unit (Blerje,
 * buy) and the lek it asks (Shitje, sell). We keep the buy rate: what a
 * foreign payout turns into in lek. Under the table it says when the rates
 * were last changed ("Përditësuar: 12:54:42 - 06.12.2026 (Tirana)"); that
 * time is kept with the day's rates.
 * ------------------------------------------------------------------ */
'use strict';

const Fx = (() => {
  const SOURCE = 'https://iliria98.com/';
  const SOURCE_NAME = 'iliria98.com';
  const WANTED = ['USD', 'EUR', 'RSD', 'GBP'];
  /* a rate this far from the last one saved is a misread page, not a market move */
  const MAX_JUMP = 0.25;
  const REFRESH_MS = 12 * 3600000;      // the team reads the rates every 12 hours
  const RETRY_MS = 60 * 60000;          // a try that found nothing to do or failed: the next one an hour later

  const num = s => Number(String(s).replace(',', '.'));

  /* Tirana wall-clock time -> ISO instant (Europe/Tirane: CET, CEST in summer) */
  function tiranaIso(y, mo, d, h, mi, s) {
    const wall = Date.UTC(y, mo - 1, d, h, mi, s);
    const offsetAt = t => {
      const p = {};
      for (const x of new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Tirane', hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
      }).formatToParts(new Date(t))) p[x.type] = x.value;
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t;
    };
    let t = wall - offsetAt(wall);
    t = wall - offsetAt(t);              // once more, in case the guess fell across a clock change
    return new Date(t).toISOString();
  }

  /* the page's HTML -> { rates: { USD: { buy, sell }, … }, updatedAt: ISO | null } */
  function parse(html) {
    const text = String(html || '');
    const rates = {};
    for (const c of WANTED) {
      const at = text.search(new RegExp(`<div class="line[^"]*"[^>]*\\bcode="${c}"`));
      if (at < 0) continue;
      const next = text.indexOf('code="', text.indexOf('code="', at) + 6);
      const row = text.slice(at, next > at ? next : at + 2000);
      /* the currency's cell holds a flag and its code; the next two only an arrow and a number */
      const cells = [...row.matchAll(/<span>\s*(?:<div[^>]*><\/div>\s*)?([0-9]+(?:[.,][0-9]+)?)\s*<\/span>/g)].map(m => num(m[1]));
      if (cells.length >= 2 && cells[0] > 0 && cells[1] > 0) rates[c] = { buy: cells[0], sell: cells[1] };
    }
    let updatedAt = null;
    const box = /<div class="updated"[^>]*>([\s\S]*?)<\/div>/.exec(text);
    const when = box && /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(box[1]);
    if (when) updatedAt = tiranaIso(+when[6], +when[5], +when[4], +when[1], +when[2], +(when[3] || 0));
    return { rates, updatedAt };
  }

  /* parsed page + the last rates saved -> lek per unit (the buy rate); throws on a misread */
  function lekPerOf(parsed, last) {
    const lekPer = {};
    for (const c of WANTED) {
      const r = parsed.rates[c];
      if (!r) continue;
      const before = Number((last || {})[c]);
      if (before > 0 && Math.abs(r.buy - before) / before > MAX_JUMP) {
        throw new Error(`exchange rates: ${c} ${r.buy} is too far from the last saved ${before}`);
      }
      lekPer[c] = r.buy;
    }
    if (!lekPer.USD) throw new Error('exchange rates: no dollar rate on iliria98.com');
    return lekPer;
  }

  /* when the team last read the rates (ms), as far as this PC knows; 0 unknown */
  function lastReadAt(m) {
    let at = 0;
    for (const v of Object.values(m.fxAt || {})) if (v && v.fetchedAt > at) at = v.fetchedAt;
    return at;
  }

  /* -> true when the rates were read and stored now. Called on every sync
   * (30 s): nothing is asked of anyone until the last reading is 12 hours
   * old; then the database says whether another PC has just read them. */
  async function ensureFresh() {
    const m = await model();
    if (!m.meId) return false;
    const now = Date.now();
    if (now - lastReadAt(m) < REFRESH_MS) return false;
    if (now - ((m.meta || {}).fxTriedAt || 0) < RETRY_MS) return false;
    await setMeta({ fxTriedAt: now });

    /* another PC may have read them since this PC last synced */
    const newest = await Remote.fxNewest();
    if (newest && newest.fetchedAt && now - newest.fetchedAt < REFRESH_MS) return false;

    const res = await fetch(SOURCE, { cache: 'no-store', credentials: 'omit' });
    if (!res.ok) throw new Error(`exchange rates: HTTP ${res.status}`);
    const parsed = parse(await res.text());
    const lastDay = Object.keys(m.fx || {}).sort().pop();
    const lekPer = lekPerOf(parsed, lastDay ? m.fx[lastDay] : null);
    await Remote.saveFx(SK.profit.dayOf(now), lekPer, SOURCE_NAME, m.device.name || m.device.id, parsed.updatedAt);
    return true;
  }

  return { ensureFresh, lastReadAt, parse, lekPerOf, SOURCE, SOURCE_NAME, REFRESH_MS };
})();
