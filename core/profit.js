/* ------------------------------------------------------------------
 * Seat Tracker - buy price, viagogo payout and profit, in lek
 *
 * Lek (ALL) is the base currency. What a lot cost and what a payout brought
 * are kept in lek as they really were; everything else converts at the rate
 * of its day, and what is not settled yet at today's (live). Pure functions,
 * shared by the service worker (which computes) and the screens (which format).
 *
 * win rate = what viagogo pays you ÷ what the tickets cost, shown as (x1.6);
 * under x1 is a loss.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const BASE = 'ALL';
  const CURRENCIES = ['ALL', 'USD', 'EUR', 'RSD', 'GBP'];
  const SIGNS = { USD: '$', EUR: '€', GBP: '£' };

  /* "$", "US$", "€", "Lekë", "RSD" … -> ISO code, or null */
  function currencyOf(token) {
    const t = String(token || '').trim().replace(/\.$/, '');
    if (!t) return null;
    if (/^(US\$|\$|USD)$/i.test(t)) return 'USD';
    if (/^(€|EUR)$/i.test(t)) return 'EUR';
    if (/^(£|GBP)$/i.test(t)) return 'GBP';
    if (/^(Lekë|Leke|Lek|L|ALL)$/i.test(t)) return 'ALL';
    if (/^(RSD|дин|din)$/i.test(t)) return 'RSD';
    return null;
  }

  /* "1,045.00", "1.045,00", "84", "84,50", "1 045" -> number, or null */
  function parseNumber(raw) {
    let s = String(raw == null ? '' : raw).replace(/[\s  ]/g, '');
    if (!/\d/.test(s)) return null;
    const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',');
    if (dot > -1 && comma > -1) {
      s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (comma > -1) {
      s = /,\d{3}$/.test(s) ? s.replace(/,/g, '') : s.replace(/,/g, '.');
    } else if ((s.match(/\./g) || []).length > 1) {
      s = s.replace(/\./g, '');
    }
    const n = Number(s.replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  /* What a price box holds, cleaned as it is typed: a comma (the decimal key
   * on an iPhone, and on many keyboards outside the US) becomes a dot, only
   * the first dot stays, and anything but digits goes: "12,5" -> "12.5",
   * "1.2.5" -> "1.25". Pasted text is read whole, so "1.045,50" and
   * "1,045.50" -> "1045.5". Always a string; '' when nothing is left. */
  function typedNumber(raw, pasted) {
    const s = String(raw == null ? '' : raw);
    if (pasted) {
      const n = parseNumber(s);
      return n === null ? '' : String(Math.abs(n));
    }
    const t = s.replace(/,/g, '.').replace(/[^\d.]/g, '');
    const i = t.indexOf('.');
    return i < 0 ? t : t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, '');
  }

  const MONEY = /(US\$|\$|€|£|Lekë|Leke|Lek|RSD|USD|EUR|GBP|ALL)?\s*(\d{1,3}(?:[.,\s ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(US\$|\$|€|£|Lekë|Leke|Lek|L\b|RSD|USD|EUR|GBP|ALL|дин\.?)?/i;

  /* "$84.00" -> { amount: 84, currency: 'USD' }; currency null when the text has no sign */
  function parseMoney(text) {
    const m = MONEY.exec(String(text == null ? '' : text).replace(/ /g, ' '));
    if (!m) return null;
    const amount = parseNumber(m[2]);
    if (amount === null) return null;
    return { amount, currency: currencyOf(m[1]) || currencyOf(m[3]) };
  }

  /* "Rates from Lekë1,045.00 to Lekë1,500.00" -> { min, max, currency } */
  function priceRange(text, currency) {
    const re = new RegExp(MONEY.source, 'gi');
    const found = [];
    let cur = null, m;
    const t = String(text == null ? '' : text).replace(/ /g, ' ');
    while ((m = re.exec(t))) {
      const n = parseNumber(m[2]);
      if (n > 0) found.push(n);
      cur = cur || currencyOf(m[1]) || currencyOf(m[3]);
      if (m[0] === '') re.lastIndex++;
    }
    if (!found.length) return null;
    return { min: Math.min(...found), max: Math.max(...found), currency: currency || cur || BASE };
  }

  /* ---------------- rates ------------------------------------------- */

  const dayOf = at => new Date(at || Date.now()).toISOString().slice(0, 10);

  /* fxByDay: { '2026-09-17': { USD: 83.36, EUR: 97.5, RSD: 0.833 } } (lek per unit).
   * The rates of the day `at` was read (else the closest earlier day, else the
   * oldest known). The team's manual rates go on top for today only (`now`,
   * else the clock): they stand for the live rate, never for a day gone by,
   * which keeps the rate saved for it. */
  function pickRates(fxByDay, override, at, now) {
    const days = Object.keys(fxByDay || {}).sort();
    const want = dayOf(at);
    let day = null;
    for (const d of days) if (d <= want) day = d;
    if (!day && days.length) day = days[0];
    const rates = Object.assign({}, day ? fxByDay[day] : {});
    const manual = [];
    if (want >= dayOf(now)) {
      for (const [k, v] of Object.entries(override || {})) {
        if (Number(v) > 0) { rates[k] = Number(v); manual.push(k); }
      }
    }
    return { rates, day, manual };
  }

  function rateOf(rates, currency) {
    if (!currency || currency === BASE) return currency === BASE ? 1 : null;
    const r = Number((rates || {})[currency]);
    return r > 0 ? r : null;
  }

  /* ---------------- money kept in lek -------------------------------
   * Money is worth lek at three moments: what the bank charged when you
   * bought (a lot's Spent, kept), today's rate for what is not settled yet
   * (live), and what reached the bank for a payout (a deposit, kept). The
   * first and last are typed as they really were; until they are, they are
   * filled at the rate of their day. */

  /* an amount in lek at the rate of the day `at`, as a lot's Spent or a
   * payout is filled before you type it: null with no price or no rate */
  function lekAt(amount, currency, fxByDay, override, at, now) {
    const n = Number(amount);
    if (!(n > 0)) return null;
    const r = rateOf(pickRates(fxByDay, override, at, now).rates, currency || BASE);
    return r ? Math.round(n * r * 100) / 100 : null;
  }

  /* A lek total shared out in proportion to weights (each ticket's price, each
   * sale's payout). A weight not above 0 counts as the others' average (1 when
   * none has one). -> [lek], adding up to the total */
  function splitLek(total, weights) {
    const t = Number(total);
    const w0 = (weights || []).map(Number);
    if (!w0.length || !Number.isFinite(t)) return w0.map(() => null);
    const good = w0.filter(w => w > 0);
    const fill = good.length ? good.reduce((a, b) => a + b, 0) / good.length : 1;
    const w = w0.map(x => (x > 0 ? x : fill));
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map(x => (t * x) / sum);
  }

  /* the rate an amount was turned into lek at: "92.86 L per €" ('' for lek) */
  function rateText(amount, lek, currency) {
    const a = Number(amount), l = Number(lek);
    if (!(a > 0) || !(l > 0) || !currency || currency === BASE) return '';
    const r = l / a;
    return `${r >= 10 ? r.toFixed(2) : r.toFixed(4)} L per ${SIGNS[currency] || currency}`;
  }

  /* ---------------- a lot's money (2026-12-24) -----------------------
   * A lot keeps three amounts, apart:
   *   price  its face value, one for all its tickets, in its currency
   *   fees   the order's fees (booking, service, all of them), for the
   *          whole lot, in its currency: what was paid over the face values
   *   Spent  what the bank took for it, in lek (purchases.spent_all): typed,
   *          it beats any rate; else the total paid at the rate of the day
   *          it was bought
   * Paid (the order's total, in its currency) = face value × tickets + fees;
   * what one ticket cost is that ÷ tickets (fees shared evenly). You type the
   * face value and the total paid: the fees are worked out (lotMoney). */
  const cents = n => Math.round(Number(n) * 100) / 100;

  /* the order's total in its currency: face × tickets + fees (null: no face value) */
  function paidOf(lot) {
    const face = Number(lot && lot.price), qty = Number(lot && lot.qty);
    if (!(face > 0) || !(qty > 0)) return null;
    return cents(face * qty + (Number(lot.fees) || 0));
  }

  /* what one ticket cost in the lot's currency, fees in (null: no face value) */
  function eachOf(lot) {
    const paid = paidOf(lot);
    return paid === null ? null : cents(paid / Number(lot.qty));
  }

  /* A lot's Spent while it is auto: its total paid at the rate of the day it
   * was bought ('YYYY-MM-DD'; none: today). null: no face value, or no rate. */
  function autoSpent(lot, fxByDay, override, now) {
    const t = now === undefined ? Date.now() : now;
    const day = String((lot && lot.boughtOn) || '');
    const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day + 'T12:00:00Z') : t;
    return lekAt(paidOf(lot), (lot && lot.currency) || BASE, fxByDay, override, at, t);
  }

  /* What the boxes typed come to: face (a ticket) and paid (the order's
   * total), both in currency, for qty tickets. Paid left empty: no fees.
   * Face left empty: the total shared over the tickets is the face value.
   * -> { price, fees, paid, problem } (problem: a total under the face
   *    values, which is refused: '' when fine) */
  function lotMoney(face, paid, qty, currency) {
    const n = Math.max(1, Math.round(Number(qty)) || 1);
    const f = Number(face) > 0 ? cents(face) : null;
    const t = Number(paid) > 0 ? cents(paid) : null;
    if (t === null) return { price: f, fees: 0, paid: f === null ? null : cents(f * n), problem: '' };
    if (f === null) {
      const each = Math.floor((t / n) * 100 + 1e-9) / 100;
      return { price: each, fees: cents(t - each * n), paid: t, problem: '' };
    }
    const fees = cents(t - f * n);
    if (fees < 0) {
      const c = currency || BASE;
      return { price: f, fees: 0, paid: t, problem: `The total paid (${formatMoney(t, c)}) is less than the face value of ${n} ticket${n === 1 ? '' : 's'} (${formatMoney(cents(f * n), c)}): check both.` };
    }
    return { price: f, fees, paid: t, problem: '' };
  }

  /* ---------------- buy price --------------------------------------- */

  /* Where a request's ticket price comes from, most specific first:
   * a price typed on the request, the event's price list (x.priceList, a
   * price the team typed for the sector), Posttick's price categories,
   * eFinity's sector price, the price range a scan read (eBileta). */
  function buyPriceOf(x) {
    const r = x.request || {};
    const l = x.listing || {};
    /* A price typed on the listing wins over everything. It is the only buy
     * price a listing on an event nobody tracks can have, and it is the one
     * you meant when you typed it there. */
    if (Number(l.buyPrice) > 0) return { amount: Number(l.buyPrice), currency: l.buyCurrency || BASE, source: 'typed on the listing' };
    if (Number(r.buyPrice) > 0) return { amount: Number(r.buyPrice), currency: r.buyCurrency || BASE, source: 'typed' };
    const pl = x.priceList;
    if (pl && Number(pl.amount) > 0) return { amount: Number(pl.amount), currency: pl.currency || BASE, source: 'price list' };
    const s = x.summary || {};
    if (x.site === 'posttick' && x.event) {
      const picked = (r.cats || []).map(String);
      const cats = picked.length ? picked : (s.cats || []).map(String);
      const prices = cats.map(k => Number(x.event.cats && x.event.cats[k] && x.event.cats[k].price)).filter(p => p > 0);
      if (prices.length) {
        /* the currency the event's page sells in ($ in Istanbul), euro before pages said */
        const cur = currencyOf(x.event.extra && x.event.extra.currency) || 'EUR';
        return {
          amount: Math.max(...prices), currency: cur, source: picked.length ? 'picked price' : 'section price',
          range: prices.length > 1 ? [Math.min(...prices), Math.max(...prices)] : null
        };
      }
    }
    const meta = (x.sector && x.sector.meta) || {};
    if (x.site === 'efinity' && Number(meta.price) > 0) return { amount: Number(meta.price), currency: 'RSD', source: 'sector price' };
    if (s.price && Number(s.price.max) > 0) {
      return {
        amount: Number(s.price.max), currency: s.price.currency || BASE, source: 'section price',
        range: Number(s.price.min) > 0 && s.price.min !== s.price.max ? [Number(s.price.min), Number(s.price.max)] : null
      };
    }
    return null;
  }

  /* ---------------- profit ------------------------------------------ */

  /* listing: { price, payout, tickets, currency } as read on viagogo.
   * -> { missing: 'listing' | 'rate' | 'buy' | null, tickets, ratio, payoutL, costL,
   *      perTicket, total, winRate, breakEven } — all money in lek,
   *      breakEven in the listing's currency */
  function profitOf(listing, buy, rates) {
    const tickets = Number(listing && listing.tickets) || 0;
    const price = Number(listing && listing.price) || 0;
    const payout = Number(listing && listing.payout) || 0;
    if (!tickets || !price || !payout) return { missing: 'listing' };
    const sellRate = rateOf(rates, listing.currency);
    if (!sellRate) return { missing: 'rate', currency: listing.currency || null };
    const ratio = payout / (price * tickets);
    const payoutL = (payout / tickets) * sellRate;
    const out = { missing: null, tickets, ratio, payoutL, sellRate, currency: listing.currency || '' };
    if (!buy) return Object.assign(out, { missing: 'buy' });
    const buyRate = rateOf(rates, buy.currency);
    if (!buyRate) return Object.assign(out, { missing: 'rate', currency: buy.currency });
    const costL = buy.amount * buyRate;
    const perTicket = payoutL - costL;
    Object.assign(out, {
      costL, perTicket, total: perTicket * tickets,
      winRate: costL > 0 ? payoutL / costL : null,
      breakEven: costL / sellRate / ratio
    });
    return out;
  }

  /* What the same listing would earn at another price, without changing it.
   * viagogo keeps back the same share whatever the price, so its payout ratio
   * carries over: payout per ticket = price x ratio.
   * -> { price, payoutPerTicket, payout, payoutL, perTicket, total, winRate } */
  function atPrice(money, price) {
    const p = Number(price);
    if (!money || money.missing === 'listing' || money.missing === 'rate' || !(p > 0) || !money.ratio || !money.sellRate) return null;
    const payoutPerTicket = p * money.ratio;
    const payoutL = payoutPerTicket * money.sellRate;
    const out = { price: p, payoutPerTicket, payout: payoutPerTicket * money.tickets, payoutL, tickets: money.tickets, currency: money.currency };
    if (money.costL === undefined || money.costL === null) return out;
    const perTicket = payoutL - money.costL;
    return Object.assign(out, {
      costL: money.costL, perTicket, total: perTicket * money.tickets,
      winRate: money.costL > 0 ? payoutL / money.costL : null
    });
  }

  /* The share of the ask a market hands over, learned from the listings of
   * yours it has already paid out on (the middle one, so one odd listing
   * cannot move it). market 'viagogo' | 'stubhub' counts only that market's
   * listings (one with no market is viagogo's); left out, every listing.
   * -> 0..1, or null when there is nothing to learn from */
  const marketOfListing = l => (l && l.market === 'stubhub' ? 'stubhub' : 'viagogo');
  function keepRatio(listings, market) {
    const rs = (listings || [])
      .filter(l => !market || marketOfListing(l) === market)
      .map(l => l && l.money && l.money.ratio)
      .filter(r => Number.isFinite(r) && r > 0 && r <= 1)
      .sort((a, b) => a - b);
    if (!rs.length) return null;
    const mid = rs.length >> 1;
    return rs.length % 2 ? rs[mid] : (rs[mid - 1] + rs[mid]) / 2;
  }

  /* A price worked out by hand, with no listing behind it: what the tickets
   * cost, what you would ask, and the share viagogo hands over. The same
   * arithmetic a real listing goes through, so the two always agree.
   * q = { buy, buyCurrency, sell, sellCurrency, tickets, keep } */
  function quote(q, rates) {
    const tickets = Math.max(1, Math.round(Number(q.tickets) || 1));
    const sell = Number(q.sell);
    const buy = Number(q.buy);
    const keep = Number(q.keep);
    const ratio = keep > 0 && keep <= 1 ? keep : 1;
    if (!(sell > 0)) return { missing: 'sell', tickets, ratio };
    const listing = { price: sell, payout: sell * ratio * tickets, tickets, currency: q.sellCurrency || BASE };
    const cost = Number.isFinite(buy) && buy > 0 ? { amount: buy, currency: q.buyCurrency || BASE } : null;
    return Object.assign(profitOf(listing, cost, rates), { tickets, ratio, sell, buy: cost ? buy : null });
  }

  /* the multiples of their cost worth asking for, as references */
  const WIN_TARGETS = [1.5, 2, 2.5, 3];

  /* The ask at which the tickets neither win nor lose, worked out from their
   * cost alone — no listing and no ask needed, so it is there as soon as a
   * buy price is. */
  function breakEvenAsk(q, rates) {
    const buy = Number(q && q.buy);
    const keep = Number(q && q.keep);
    const ratio = keep > 0 && keep <= 1 ? keep : 1;
    if (!(buy > 0)) return null;
    const buyRate = rateOf(rates, (q && q.buyCurrency) || BASE);
    const sellRate = rateOf(rates, (q && q.sellCurrency) || BASE);
    if (!buyRate || !sellRate) return null;
    return (buy * buyRate) / sellRate / ratio;
  }

  /* what to ask for a win rate of x1.5, x2 …: break-even is the same sum at
   * x1, so a target is a multiple of it, rounded up so it is really reached */
  function askFor(breakEven, winRate) {
    const b = Number(breakEven), w = Number(winRate);
    if (!(b > 0) || !(w > 0)) return null;
    return Math.ceil(b * w * 100) / 100;
  }

  /* ---------------- minimum profit (docs/plans/min-profit.md) ---------
   * The least profit per ticket, in lek, a person accepts on a request or a
   * listing. Typed on the listing, else on its request, else x1.3 of what a
   * ticket cost (C1). Its floor is the lowest price per ticket that still
   * keeps it, counted over the whole listing (C2): what earlier sales of it
   * brought in counts towards the target, so the floor for the tickets left
   * moves with them. */

  /* no number typed: a profit of 0.3 x the cost (x1.3, M2) */
  const DEFAULT_WIN = 1.3;
  /* the share a marketplace hands over when nothing better is known:
   * viagogo keeps 10 %, StubHub 12 % (M9) */
  const KEEP = { viagogo: 0.9, stubhub: 0.88 };
  const keepOf = market => KEEP[market] || KEEP.viagogo;

  const typedMin = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0;

  /* the minimum in use -> { perTicket (lek), source: 'listing' | 'request' | 'default' }
   * | { missing: 'buy' } (nothing typed and no cost, so no x1.3 either)
   * m = { listing, request: what was typed on each, costL: one ticket's cost in lek } */
  function minProfit(m) {
    const x = m || {};
    if (typedMin(x.listing)) return { perTicket: Number(x.listing), source: 'listing' };
    if (typedMin(x.request)) return { perTicket: Number(x.request), source: 'request' };
    const c = Number(x.costL);
    if (!(c > 0)) return { missing: 'buy' };
    return { perTicket: Math.round(c * (DEFAULT_WIN - 1) * 100) / 100, source: 'default' };
  }

  /* The floor, over the whole listing (C2).
   * f = { perTicket, costL (one ticket, lek), left (tickets still to sell),
   *       sold: [{ tickets, payoutL }] (its sales so far, what each brought in, lek),
   *       ratio (the share handed over), sellRate (lek per unit of the listing's currency) }
   * -> { price (per ticket, rounded up to the cent, so it is really reached),
   *      targetL, earnedL, needL (what the tickets left must still bring in), total, left, reached }
   *    | { missing: 'buy' | 'rate' | 'left' } */
  function minFloor(f) {
    const x = f || {};
    const costL = x.costL === null || x.costL === undefined || x.costL === '' ? NaN : Number(x.costL);
    if (!Number.isFinite(costL) || costL < 0 || !typedMin(x.perTicket)) return { missing: 'buy' };
    const sellRate = Number(x.sellRate);
    if (!(sellRate > 0)) return { missing: 'rate' };
    const left = Math.round(Number(x.left) || 0);
    if (!(left > 0)) return { missing: 'left' };
    const ratio = Number(x.ratio) > 0 && Number(x.ratio) <= 1 ? Number(x.ratio) : 1;
    const sold = (x.sold || []).filter(s => s && Number(s.tickets) > 0);
    const total = left + sold.reduce((n, s) => n + Math.round(Number(s.tickets)), 0);
    const targetL = (costL + Number(x.perTicket)) * total;
    const earnedL = sold.reduce((n, s) => n + (Number(s.payoutL) || 0), 0);
    const needL = targetL - earnedL;
    const out = { targetL, earnedL, needL, total, left, ratio, reached: needL <= 0 };
    if (out.reached) return Object.assign(out, { price: null });
    return Object.assign(out, { price: Math.ceil((needL / left / sellRate / ratio) * 100 - 1e-6) / 100 });
  }

  /* everything a screen needs in one go: the minimum in use and its floor
   * m = minProfit's and minFloor's fields together */
  function minimumOf(m) {
    const min = minProfit(m);
    if (min.missing) return min;
    return Object.assign({}, minFloor(Object.assign({}, m, { perTicket: min.perTicket })), min);
  }

  /* a price against the floor -> { below, pct } (pct: how far under, in %, one decimal) */
  function minCheck(price, floor) {
    const p = Number(price), f = Number(floor);
    if (!(p > 0) || !(f > 0)) return { below: false, pct: 0 };
    const below = p < f - 1e-9;
    return { below, pct: below ? Math.round(((f - p) / f) * 1000) / 10 : 0 };
  }

  /* 3 -> "3%", 0.4 -> "0.4%", 0.04 -> "under 0.1%" */
  function pctText(pct) {
    const n = Number(pct) || 0;
    if (n >= 1) return `${Math.round(n)}%`;
    if (n >= 0.1) return `${n.toFixed(1)}%`;
    return 'under 0.1%';
  }

  /* Locked once the whole listing is sold or the event is over (M6); then it
   * stays shown, read-only. l = { status (as the marketplace writes it),
   * left (tickets still listed), soldTickets, over (SK.events.isOver, the caller's) }
   * -> { locked, why: 'over' | 'sold' | '' } */
  function minLocked(l) {
    const x = l || {};
    if (x.over) return { locked: true, why: 'over' };
    const left = x.left === null || x.left === undefined ? null : Number(x.left);
    if (/^sold\b/i.test(String(x.status || '').trim()) || (left === 0 && Number(x.soldTickets) > 0)) return { locked: true, why: 'sold' };
    return { locked: false, why: '' };
  }

  /* The words, the same on viagogo's pages, in the sidebars and in the app.
   * -> { kind: 'below' | 'ok' | 'reached' | 'missing', text } */
  function minLine(price, m, currency) {
    const x = m || {};
    if (x.missing === 'buy') return { kind: 'missing', text: 'Add a buy price to check your minimum profit.' };
    if (x.missing === 'rate') return { kind: 'missing', text: `No exchange rate for ${currency || 'this currency'} yet, so the minimum profit can't be checked.` };
    if (x.missing) return { kind: 'missing', text: 'Nothing left to sell on this listing.' };
    if (x.reached) return { kind: 'reached', text: "The listing's minimum profit is already reached: any price keeps it." };
    const min = `${formatLek(x.perTicket)}/ticket minimum${x.source === 'default' ? ' (x1.3 default)' : ''}`;
    const c = minCheck(price, x.price);
    if (!(Number(price) > 0)) return { kind: 'ok', text: `Lowest price for your ${min}: ${formatMoney(x.price, currency)}.` };
    if (c.below) {
      return { kind: 'below', pct: c.pct,
        text: `You're setting ${formatMoney(Number(price), currency)}, ${pctText(c.pct)} under ${formatMoney(x.price, currency)}, the lowest price that keeps your ${min}.` };
    }
    return { kind: 'ok', text: `${formatMoney(Number(price), currency)} keeps your ${min} (the lowest is ${formatMoney(x.price, currency)}).` };
  }

  /* One request's or listing's minimum, as every screen shows it (the
   * extension's state and the app's view build it the same way).
   * x = { listing, request: what was typed on each (lek or null),
   *       costL: one ticket's cost in lek (null: not known),
   *       price, currency, market: the listing's (none for a request alone),
   *       left: tickets still to sell, sold: [{ tickets, payoutL }],
   *       ratio: the listing's own share (else keepOf(market)), sellRate,
   *       status: the listing's, over: its event is over }
   * -> { typed, typedOn, perTicket, source, missing, price (the floor), costL,
   *      left, earnedL, soldTickets, reached, below, pct, locked, why, ratio } */
  function minState(x) {
    const v = x || {};
    const typedOn = typedMin(v.listing) ? 'listing' : typedMin(v.request) ? 'request' : null;
    const sold = (v.sold || []).filter(s => s && Number(s.tickets) > 0);
    const soldTickets = sold.reduce((n, s) => n + Math.round(Number(s.tickets)), 0);
    const ratio = Number(v.ratio) > 0 && Number(v.ratio) <= 1 ? Number(v.ratio) : keepOf(v.market);
    const costL = Number.isFinite(Number(v.costL)) && v.costL !== null && v.costL !== '' ? Number(v.costL) : null;
    const m = minimumOf({ listing: v.listing, request: v.request, costL, left: v.left, sold, ratio, sellRate: v.sellRate });
    const lock = minLocked({ status: v.status, left: v.left, soldTickets, over: v.over });
    /* locked: nothing to be done any more, so no Below minimum either */
    const check = m.missing || m.reached || lock.locked ? { below: false, pct: 0 } : minCheck(v.price, m.price);
    return {
      typed: typedOn ? Number(v[typedOn]) : null, typedOn,
      perTicket: m.perTicket === undefined ? null : m.perTicket, source: m.source || null,
      missing: m.missing || null, price: m.price === undefined ? null : m.price, currency: v.currency || '',
      costL, left: Number(v.left) || 0, earnedL: m.earnedL || 0, soldTickets, sold,
      reached: !!m.reached, below: check.below, pct: check.pct, locked: lock.locked, why: lock.why, ratio
    };
  }

  /* ---------------- formatting -------------------------------------- */

  /* (x1.6); near x1 two decimals, so a small loss never reads as "x1.0" */
  function winRateText(x) {
    if (!(x > 0)) return '';
    return `(x${Math.abs(x - 1) < 0.05 ? x.toFixed(2) : x.toFixed(1)})`;
  }

  const group = n => Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  /* 13812.1 -> "13,812 L"; signed: "+13,812 L" / "−593 L" */
  function formatLek(n, signed) {
    if (!Number.isFinite(n)) return '—';
    const sign = n < 0 && Math.round(Math.abs(n)) > 0 ? '−' : signed && Math.round(n) > 0 ? '+' : '';
    return `${sign}${group(n)} L`;
  }

  function formatMoney(n, currency) {
    if (!Number.isFinite(n)) return '—';
    if (!currency || currency === BASE) return formatLek(n);
    const fixed = Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const sign = n < 0 ? '−' : '';
    return SIGNS[currency] ? `${sign}${SIGNS[currency]}${fixed}` : `${sign}${fixed} ${currency}`;
  }

  /* when a source last changed its rates (ms) -> '12:54, 06.12' on Tirana's clock, the rates' own */
  function fxStamp(ms) {
    if (!(ms > 0)) return '';
    try {
      const p = {};
      for (const x of new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Tirane', hourCycle: 'h23', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
      }).formatToParts(new Date(ms))) p[x.type] = x.value;
      return `${p.hour}:${p.minute}, ${p.day}.${p.month}`;
    } catch (e) {
      return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  /* a day's fx_rates source ({ source: 'iliria98.com', ratesAt }) -> { source: its shown name, ratesAt (ms, 0 unknown) } */
  const FX_SOURCES = { 'iliria98.com': "Iliria'98", 'open.er-api.com': 'ExchangeRate-API' };
  function fxSource(meta) {
    const m = meta || {};
    return { source: FX_SOURCES[m.source] || m.source || '', ratesAt: m.ratesAt > 0 ? m.ratesAt : 0 };
  }

  /* the state's fx ({ day, source, ratesAt, manual }) -> one line under an amount in lek */
  function fxNote(fx) {
    if (!fx || !fx.day) return 'no rates yet';
    const stamp = fxStamp(fx.ratesAt);
    return `lek at ${fx.source ? fx.source + ' ' : ''}rates of ${fx.day}${stamp ? ` (updated ${stamp})` : ''}`;
  }

  SK.profit = {
    BASE, CURRENCIES, currencyOf, parseNumber, typedNumber, parseMoney, priceRange,
    dayOf, pickRates, rateOf, lekAt, splitLek, rateText, paidOf, eachOf, autoSpent, lotMoney, buyPriceOf, profitOf, atPrice, keepRatio, quote, WIN_TARGETS, breakEvenAsk, askFor,
    DEFAULT_WIN, KEEP, keepOf, minProfit, minFloor, minimumOf, minCheck, pctText, minLocked, minLine, minState,
    winRateText, formatLek, formatMoney, fxSource, fxStamp, fxNote
  };

  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
