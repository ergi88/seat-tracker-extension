/* ------------------------------------------------------------------
 * Seat Tracker - price watch (docs/plans/price-watch.md, 7.18.0)
 *
 * A person's price watch PC scans the sections of their active viagogo
 * listings on an event, compares each listing with the cheaper listings in
 * its section, and pushes them when one moves ahead, with a price to beat it
 * and an Update price button. This file is the pure part, shared with the
 * app (src/shared/sk/core-pricewatch.js):
 *
 *   eligible(row, ctx)       a scan row that counts against the listing (T6)
 *   ratio(own, ownRow, prev) shown ÷ real, from this scan or the last (PW9, PW13)
 *   suggest(target, r, gap)  the real price that shows `gap` below the target (PW15)
 *   compare(own, rows, prev, team, opts)
 *                            one comparison row, in the database's shape
 *                            (price_comparisons), plus what to alert
 *   checks(job, live, opts)  the pure part of PW25: '' or a reason
 *   alertText / updatedText / failedText / offlineText / statusLine
 *
 * A comparison (snake_case, as stored): { listing_id, event_key, vg_event_id,
 * section, currency, tickets, own_real, own_shown, r, r_from: 'scan' | 'last',
 * rank, ahead_n, best: the listing to beat, ahead: [{ id, shown, qty, mate }]
 * cheapest first, new_ahead, first, suggest, suggest_shown, profit_lek,
 * alerted } and, not stored: alert ('first' | 'new' | 'refresh' | null),
 * drop (a share), overMax, profitWas, q.
 *
 * Prices: "real" is the price the seller set (My listings), "shown" what
 * buyers see on the event page (with fees, per viewer). r = shown ÷ real of
 * the listing itself; one viewer sees every listing scaled alike (S5).
 *
 * Uses SK.profit (formatMoney, formatLek, atPrice), SK.util (eventInfo,
 * fmtAt), SK.lastSales (eventDay, sectionKey) and SK.names (shortOf) when
 * they are loaded, at call time. No chrome.*, no DOM.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const DEFAULTS = { everyMin: 15, gap: 2, maxDrop: 0.10 };
  const EVERY_CHOICES = [10, 15, 20, 30];
  /* the button lasts until the next comparison; a press waiting for an
   * offline PC fails this long after that (T9) */
  const GRACE_MS = 5 * 60000;
  /* the PC's ceilings (§5): one save per job, 6 an hour */
  const SAVES_PER_HOUR = 6;
  const JOB_TIMEOUT_MS = 90000;

  /* why an update did not happen, in words (§3) */
  const REASONS = {
    changed: 'its price changed on viagogo since the alert',
    currency: 'its price on viagogo is in another currency',
    stale: 'out of date: a newer comparison exists',
    max_drop: 'over your max drop',
    no_suggestion: 'there was no lower price to set',
    pc_offline: 'the price watch PC is offline',
    no_pc: 'no price watch PC is set',
    signed_out: 'the price watch PC is not signed in to viagogo',
    layout: 'the edit page looked different (viagogo changed its layout)',
    site_error: 'viagogo showed an error',
    read_back: 'the price after Update was not the new one',
    not_found: 'the listing was not found on My listings',
    timeout: 'the price watch PC did not finish in time',
    limit: '6 price changes in the last hour on that PC',
    busy: 'an update of this listing is already under way',
    robot: 'viagogo asked the price watch PC to prove it is not a robot',
    other: 'something went wrong'
  };
  /* the database's refusals (request_price_update) -> a reason */
  const REFUSALS = { pw_stale: 'stale', pw_max_drop: 'max_drop', pw_no_suggestion: 'no_suggestion', pw_no_pc: 'no_pc', pw_busy: 'busy', pw_limit: 'limit', pw_not_yours: 'stale' };
  function reasonOf(err) {
    const m = /\b(pw_[a-z_]+)\b/.exec(String((err && err.message) || err || ''));
    return (m && REFUSALS[m[1]]) || 'other';
  }
  const reasonText = code => REASONS[code] || REASONS.other;

  const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const r2 = n => Math.round(n * 100) / 100;

  /* the effective settings: { device, everyMin, gap, maxDrop } (SK.settings
   * normalizes them; this is the safe read for anything half-filled) */
  function settingsOf(s) {
    const x = (s && s.priceWatch) || s || {};
    const every = Number(x.everyMin);
    const gap = Number(x.gap);
    const drop = Number(x.maxDrop);
    return {
      device: typeof x.device === 'string' ? x.device : '',
      everyMin: EVERY_CHOICES.includes(every) ? every : DEFAULTS.everyMin,
      gap: gap > 0 ? Math.min(50, gap) : DEFAULTS.gap,
      maxDrop: drop > 0 ? Math.min(0.25, Math.max(0.01, drop)) : DEFAULTS.maxDrop
    };
  }

  /* how often this event is watched, in minutes: its own number, else the person's */
  function everyOf(numbers, settings) {
    const own = Number(numbers && numbers.priceWatchMin);
    if (own >= 10 && own <= 30) return Math.round(own);
    return settingsOf(settings).everyMin;
  }
  /* how long a comparison is kept: 10 × the interval (PW19), in minutes */
  const keepMin = every => Math.min(300, Math.max(100, 10 * (Number(every) || DEFAULTS.everyMin)));

  /* a section as the scan and My listings both name it: "Section E106" = "E106" */
  function sectionKey(s) {
    if (SK.lastSales && SK.lastSales.sectionKey) return SK.lastSales.sectionKey(s);
    return String(s || '').toLowerCase().replace(/^section\s+/, '').replace(/[^a-z0-9]/g, '');
  }
  const shortSec = s => (s ? (SK.names && SK.names.shortOf ? SK.names.shortOf(s) : '') || String(s) : '');

  /* the smallest number of tickets a buyer of this listing can take (T6):
   * its own row's split on the page, else min(its tickets, 2) */
  function qtyOf(own, ownRow) {
    const q = num(ownRow && ownRow.qtyMin);
    if (q >= 1) return Math.round(q);
    const t = num(own && own.tickets);
    return t >= 1 ? Math.min(Math.round(t), 2) : 2;
  }

  /* Does this scan row count against the listing? Not the listing itself,
   * not sold, a price in the same currency, the same section, and it can
   * sell q tickets (PW6, T6). ctx = { id, section (a sectionKey), currency, q } */
  function eligible(row, ctx) {
    if (!row || !ctx) return false;
    if (String(row.id) === String(ctx.id)) return false;
    if (row.sold || !(num(row.price) > 0)) return false;
    if (ctx.currency && row.currency && row.currency !== ctx.currency) return false;
    if (sectionKey(row.section) !== ctx.section) return false;
    const most = num(row.qtyMax) >= 1 ? num(row.qtyMax) : num(row.qtyMin);
    return most >= (ctx.q || 1);
  }

  /* r = shown ÷ real (PW9): from the listing's own row in this scan, else
   * the last comparison's while the real price has not changed (PW13).
   * -> { r, from: 'scan' | 'last' } | null */
  function ratio(own, ownRow, prev) {
    const real = num(own && own.price);
    if (!(real > 0)) return null;
    const shown = num(ownRow && ownRow.price);
    if (shown > 0) return { r: Math.round((shown / real) * 10000) / 10000, from: 'scan' };
    const pr = num(prev && prev.r);
    if (prev && pr > 0 && num(prev.own_real) === real) return { r: pr, from: 'last' };
    return null;
  }

  /* the real price that shows `gap` below the target, down to a whole unit
   * (PW15) -> { price, shown } | null */
  function suggest(target, r, gap) {
    const t = num(target && target.shown);
    if (!(t > 0) || !(r > 0)) return null;
    const price = Math.floor((t - (Number(gap) > 0 ? Number(gap) : DEFAULTS.gap)) / r);
    if (!(price >= 1)) return null;
    return { price, shown: r2(price * r) };
  }

  /* what the listing would earn at a price (PW12): SK.profit.atPrice on its
   * money (profitOf: payout ratio, rates, cost) -> { total, perTicket, was } in lek | null */
  function profit(money, price) {
    if (!money || !SK.profit || !SK.profit.atPrice) return null;
    const at = SK.profit.atPrice(money, price);
    if (!at || at.total === undefined || at.total === null) return null;
    return { total: at.total, perTicket: at.perTicket, was: Number.isFinite(money.total) ? money.total : null, tickets: at.tickets };
  }

  const pick = (row, team) => ({
    id: String(row.id), shown: r2(num(row.price)),
    qty: num(row.qtyMax) >= 1 ? num(row.qtyMax) : (num(row.qtyMin) >= 1 ? num(row.qtyMin) : null),
    mate: (team && team[String(row.id)]) || ''
  });

  /* One listing's comparison.
   * own:  { id, price (real), currency, tickets, section, eventKey, vgEventId }
   *       (fresh from My listings, PW14)
   * rows: this round's scan rows (SK.viagogo.readRows)
   * prev: the listing's previous comparison (as stored), or null
   * team: { <listing id>: a teammate's name } (team_prices, PW5)
   * opts: { gap, maxDrop, money (SK.profit.profitOf of the listing), deviceId }
   * -> the comparison, or null when the listing can't be compared this round
   *    (no r: PW13, no alert) */
  function compare(own, rows, prev, team, opts) {
    const o = opts || {};
    const id = String(own && own.id || '');
    if (!id) return null;
    const list = Array.isArray(rows) ? rows : [];
    const ownRow = list.find(x => x && String(x.id) === id) || null;
    const rr = ratio(own, ownRow, prev);
    if (!rr) return null;
    const real = num(own.price);
    const currency = own.currency || (ownRow && ownRow.currency) || 'USD';
    const shown = ownRow && num(ownRow.price) > 0 ? r2(num(ownRow.price)) : r2(real * rr.r);
    const section = (ownRow && ownRow.section) || own.section || '';
    const ctx = { id, section: sectionKey(section), currency, q: qtyOf(own, ownRow) };
    const competitors = list.filter(x => eligible(x, ctx));
    const ahead = competitors.filter(x => num(x.price) < shown - 1e-9).map(x => pick(x, team))
      .sort((a, b) => a.shown - b.shown || a.id.localeCompare(b.id));
    const was = new Set(((prev && prev.ahead) || []).map(x => String(x && x.id)));
    /* first (PW16): nothing to compare with, or its own price changed since */
    const first = !prev || num(prev.own_real) !== real;
    const newAhead = first ? [] : ahead.filter(x => !was.has(x.id));

    /* the one to beat (PW8): the cheapest of those that just moved ahead;
     * on a first comparison the cheapest of all; otherwise the previous
     * alert's target while it is still ahead (PW26), else the cheapest */
    let target = null, alert = null;
    const prevTarget = prev && prev.best && prev.best.id ? ahead.find(x => x.id === String(prev.best.id)) : null;
    if (ahead.length && first) { target = ahead[0]; alert = 'first'; }
    else if (newAhead.length) { target = newAhead[0]; alert = 'new'; }
    else if (prevTarget) { target = prevTarget; alert = prev.alerted ? 'refresh' : null; }
    else if (ahead.length) target = ahead[0];

    const sug = target ? suggest(target, rr.r, o.gap) : null;
    const lower = sug && sug.price < real ? sug : null;
    const drop = lower ? (real - lower.price) / real : null;
    const maxDrop = settingsOf({ maxDrop: o.maxDrop }).maxDrop;
    const p = lower ? profit(o.money, lower.price) : null;
    return {
      listing_id: id, event_key: own.eventKey || null, vg_event_id: String(own.vgEventId || ''), section,
      device_id: o.deviceId || null, currency, tickets: num(own.tickets) >= 0 ? num(own.tickets) : null,
      own_real: real, own_shown: shown, r: rr.r, r_from: rr.from,
      rank: ahead.length + 1, ahead_n: ahead.length, best: target, ahead, new_ahead: newAhead, first,
      suggest: lower ? lower.price : null, suggest_shown: lower ? lower.shown : null,
      profit_lek: p ? Math.round(p.total) : null, alerted: !!(alert && target),
      alert: target ? alert : null, drop, overMax: drop !== null && drop > maxDrop + 1e-9,
      profitWas: p && p.was !== null ? Math.round(p.was) : null, q: ctx.q
    };
  }

  /* can this comparison's Update button be pressed? (T8: no button over max drop) */
  const canUpdate = (cmp, maxDrop) => !!cmp && !cmp.superseded_at && num(cmp.suggest) > 0 && num(cmp.suggest) < num(cmp.own_real)
    && (num(cmp.own_real) - num(cmp.suggest)) / num(cmp.own_real) <= settingsOf({ maxDrop }).maxDrop + 1e-9;

  /* when its button stops working for a press that waits (T9): the next
   * comparison's time + 5 min */
  function expiresAt(cmp, everyMin) {
    const at = Date.parse(cmp && cmp.at) || Number(cmp && cmp.at) || 0;
    return at ? at + (Number(everyMin) || DEFAULTS.everyMin) * 60000 + GRACE_MS : 0;
  }

  /* The pure part of PW25, on the edit page and before it.
   * job: { from, to }; live: the price read now (the Current price tile, or
   * My listings); opts: { maxDrop, expires, now } -> '' or a reason */
  function checks(job, live, opts) {
    const o = opts || {};
    const from = num(job && job.from), to = num(job && job.to);
    if (!(from > 0) || !(to > 0) || to >= from || to !== Math.floor(to)) return 'other';
    if (o.expires && (o.now || Date.now()) > o.expires) return 'stale';
    if (live !== undefined && live !== null && num(live) !== from) return 'changed';
    if ((from - to) / from > settingsOf({ maxDrop: o.maxDrop }).maxDrop + 1e-9) return 'max_drop';
    return '';
  }

  /* ---------------- texts (§3) ---------------------------------------- */

  /* "$125", "$92.40": whole amounts without .00 */
  function cash(n, cur) {
    const v = num(n);
    if (!Number.isFinite(v)) return '—';
    const s = SK.profit && SK.profit.formatMoney ? SK.profit.formatMoney(v, cur || 'USD') : `${v.toFixed(2)} ${cur || ''}`.trim();
    return s.replace(/\.00(?=$|\s)/, '');
  }
  const lek = (n, signed) => (SK.profit && SK.profit.formatLek ? SK.profit.formatLek(n, signed) : `${Math.round(n)} L`);
  const word = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  const pct = x => `${Math.round(x * 100)}%`;

  /* "Albania - Serbia · Tue 1 Dec 20:45" */
  function eventPart(ev, now) {
    if (!ev) return '';
    const info = SK.util && SK.util.eventInfo ? SK.util.eventInfo(ev) : {};
    const name = info.name || ev.title || ev.key || '';
    const day = info.date && SK.lastSales && SK.lastSales.eventDay ? SK.lastSales.eventDay(info.date, now) : '';
    return [name, [day, info.time || ''].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  }
  const head = (what, cmp, ev, now) => [what, shortSec(cmp && cmp.section), eventPart(ev, now)].filter(Boolean).join(' · ');
  const themOf = (t, cur) => `${cash(t.shown, cur)} shown${t.qty ? ` (${word(t.qty, 'ticket')})` : ''}`;

  /* The alert (§3) -> { title, message, button: bool }.
   * cmp: a comparison (compare's, or a stored one with alert set);
   * opts: { maxDrop, now } */
  function alertText(cmp, ev, opts) {
    const o = opts || {};
    const cur = cmp.currency;
    const lines = [];
    const t = cmp.best;
    if (cmp.alert === 'first' || (cmp.first && cmp.ahead_n > 1)) {
      const cheapest = (cmp.ahead || [])[0];
      lines.push(`${word(cmp.ahead_n, 'listing')} ahead of you in ${shortSec(cmp.section)}${cheapest ? ` · cheapest ${cash(cheapest.shown, cur)}` : ''}`);
    }
    lines.push(`Yours: ${cash(cmp.own_shown, cur)} shown (listed ${cash(cmp.own_real, cur)}${num(cmp.tickets) > 0 ? `, ${word(num(cmp.tickets), 'ticket')}` : ''})`);
    if (t) {
      const isNew = (cmp.new_ahead || []).some(x => x.id === t.id);
      const who = t.mate ? `${t.mate} (teammate)` : isNew ? 'new' : '';
      lines.push(`Them: ${themOf(t, cur)}${who ? ` · ${who}` : ''}`);
    }
    const to = num(cmp.suggest);
    let button = false;
    if (to > 0 && t) {
      const below = r2(num(t.shown) - num(cmp.suggest_shown));
      lines.push(`Set ${cash(to, cur)} → shows ≈ ${cash(cmp.suggest_shown, cur)} (${below > 0 ? `${cash(below, cur).replace(/^[^\d−]*/, '')} below them` : 'level with them'})`);
      const over = (num(cmp.own_real) - to) / num(cmp.own_real) > settingsOf({ maxDrop: o.maxDrop }).maxDrop + 1e-9;
      if (cmp.profit_lek !== null && cmp.profit_lek !== undefined) {
        const p = num(cmp.profit_lek);
        const n = num(cmp.tickets);
        lines.push(`Profit at ${cash(to, cur)}: ${p < 0 ? `LOSS ${lek(p)}` : lek(p, true)}${n > 0 ? ` (${word(n, 'ticket')})` : ''}`
          + (cmp.profitWas !== null && cmp.profitWas !== undefined ? ` · was ${lek(cmp.profitWas, true)}` : ''));
      }
      if (over) {
        lines.push(`${cash(to, cur)} is ${pct((num(cmp.own_real) - to) / num(cmp.own_real))} below ${cash(cmp.own_real, cur)}: over your ${pct(settingsOf({ maxDrop: o.maxDrop }).maxDrop)} max drop. Change it by hand or raise the limit.`);
      } else button = !cmp.superseded_at;
    } else if (t) {
      lines.push('No lower whole price shows below them.');
    }
    return { title: head('Competitor ahead', cmp, ev, o.now), message: lines.join('\n'), button };
  }

  /* "Update to $119" */
  const buttonLabel = cmp => `Update to ${cash(cmp.suggest, cmp.currency)}`;

  /* job: { listing_id, from_price, to_price, currency, read_back }, cmp: its
   * comparison (for the shown price) -> { title, message } */
  function updatedText(job, ev, cmp, now) {
    const cur = job.currency;
    const shows = cmp && num(cmp.r) > 0 ? ` (shows ≈ ${cash(r2(num(job.to_price) * num(cmp.r)), cur)})` : '';
    return {
      title: head('Price updated', cmp || { section: job.section }, ev, now),
      message: `Listing ${job.listing_id}: ${cash(job.from_price, cur)} → ${cash(job.to_price, cur)}${shows}`
    };
  }

  /* -> { title, message }; live: the price viagogo has now, when known */
  function failedText(job, ev, reason, live, cmp, now) {
    const cur = job.currency;
    const why = reasonText(reason);
    const extra = reason === 'changed' && num(live) > 0 ? ` (${cash(live, cur)})`
      : reason === 'read_back' && num(live) > 0 ? ` (it shows ${cash(live, cur)})` : '';
    return {
      title: head('Price update failed', cmp || { section: job.section }, ev, now),
      message: `Listing ${job.listing_id} stays at ${cash(job.from_price, cur)}: ${why}${extra}.`
    };
  }

  /* the Price watch PC offline alert (PW23) */
  function offlineText(deviceName, since) {
    const at = since && SK.util && SK.util.fmtAt ? SK.util.fmtAt(since) : '';
    return {
      title: 'Price watch PC offline',
      message: `${deviceName || 'Your price watch PC'} has been offline${at ? ` since ${at}` : ''}: Price watch is not scanning and Update price waits. Open Chrome on it, or pick another PC (Settings → Price watch).`
    };
  }

  /* The line under the switch (§3):
   * s = { listings: [{ section }], device: { name, online, since } | null,
   *       next (ms), every, running: bool, why: '' }
   * "Price watch · 3 listings in E106, N105, S101 · on Home laptop · next 14:15"
   * or why it can't run */
  function statusLine(s) {
    const x = s || {};
    if (!x.device) return 'Price watch · no price watch PC set — Settings';
    const at = ts => (SK.util && SK.util.fmtAt ? SK.util.fmtAt(ts) : new Date(ts).toISOString().slice(11, 16));
    if (!x.device.online) return `Price watch · ${x.device.name || 'your PC'} offline${x.device.since ? ` since ${at(x.device.since)}` : ''}`;
    const ls = x.listings || [];
    if (!ls.length) return 'Price watch · you have no active viagogo listing here';
    const secs = [...new Set(ls.map(l => shortSec(l.section)).filter(Boolean))];
    const parts = [`Price watch · ${word(ls.length, 'listing')}${secs.length ? ` in ${secs.join(', ')}` : ''}`, `on ${x.device.name || 'your PC'}`];
    if (x.why) parts.push(x.why);
    else if (x.next) parts.push(`next ${at(x.next)}`);
    return parts.join(' · ');
  }

  /* the phone command an Update button posts (T9) */
  const command = cmpId => `price cmp=${cmpId}`;

  SK.pricewatch = {
    DEFAULTS, EVERY_CHOICES, GRACE_MS, SAVES_PER_HOUR, JOB_TIMEOUT_MS, REASONS, reasonOf, reasonText,
    settingsOf, everyOf, keepMin, sectionKey, qtyOf, eligible, ratio, suggest, profit, compare, canUpdate, expiresAt, checks,
    cash, alertText, buttonLabel, updatedText, failedText, offlineText, statusLine, command
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
