/* Run with:  node --test tests/
 *
 * The daily exchange rates (bg/fx.js) from Iliria'98's public page
 * (tests/fixtures/iliria98-rates.html, trimmed from https://iliria98.com/):
 * the buy rate per currency, the time Iliria'98 last updated them (Tirana's
 * clock, across a clock change), a misread refused, read every 12 hours for
 * the team (not before, not twice by two PCs, an hour between failed tries),
 * and the line the money boxes show under an amount in lek.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
require('../core/util.js');
const SK = require('../core/profit.js');
const PAGE = fs.readFileSync(path.join(__dirname, 'fixtures/iliria98-rates.html'), 'utf8');

/* bg/fx.js in a stand-in service worker: model(), setMeta, Remote and fetch */
const H = 3600000;
function world(opts) {
  const o = opts || {};
  const saved = [];
  const fetched = [];
  const meta = Object.assign({}, o.meta);
  const ctx = {
    SK, Intl, Date, Number, String, RegExp, Math, Error, Object,
    model: async () => ({ meId: 'u1', fx: o.fx || {}, fxAt: o.fxAt || {}, meta: Object.assign({}, meta), device: { id: 'pc-1', name: 'Office' } }),
    setMeta: async c => { Object.assign(meta, c); },
    Remote: {
      saveFx: async (...a) => { saved.push(a); return true; },
      fxNewest: async () => (o.newest === undefined ? null : o.newest)
    },
    fetch: async (url, init) => {
      fetched.push({ url, init });
      return { ok: (o.status || 200) === 200, status: o.status || 200, text: async () => (o.page === undefined ? PAGE : o.page) };
    }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'bg/fx.js'), 'utf8') + ';this.Fx = Fx;', ctx);
  return { Fx: ctx.Fx, saved, fetched, meta };
}

test('the buy rate of each currency, and when Iliria\'98 last updated them', () => {
  const { Fx } = world();
  const p = Fx.parse(PAGE);
  assert.deepEqual(JSON.parse(JSON.stringify(p.rates)), {
    USD: { buy: 82.1, sell: 83.1 }, EUR: { buy: 89.2, sell: 89.9 }, RSD: { buy: 0.726, sell: 0.757 }, GBP: { buy: 106.5, sell: 107.5 }
  });
  /* 12:54:42 in Tirana in December is 11:54:42 UTC (CET) */
  assert.equal(p.updatedAt, '2026-12-06T11:54:42.000Z');
  assert.deepEqual(JSON.parse(JSON.stringify(Fx.lekPerOf(p))), { USD: 82.1, EUR: 89.2, RSD: 0.726, GBP: 106.5 });
});

test('the time on Tirana\'s clock in summer (CEST), in English, and without seconds', () => {
  const { Fx } = world();
  assert.equal(Fx.parse('<div class="updated" data-lang="en">Updated: 09:05 - 15.07.2026 (Tirana)</div>').updatedAt, '2026-07-15T07:05:00.000Z');
  assert.equal(Fx.parse('<div class="updated">Përditësuar: 7:00:00 - 1.3.2026 (Tirana)</div>').updatedAt, '2026-03-01T06:00:00.000Z');
  assert.equal(Fx.parse('<div class="updated">Përditësuar:</div>').updatedAt, null);
});

test('a page without a dollar rate, or a rate far from the last one, is refused', () => {
  const { Fx } = world();
  assert.throws(() => Fx.lekPerOf(Fx.parse(PAGE.replace('code="USD"', 'code="XXX"'))), /no dollar rate/);
  assert.throws(() => Fx.lekPerOf(Fx.parse(PAGE), { USD: 130 }), /USD 82\.1 is too far/);
  assert.equal(Fx.lekPerOf(Fx.parse(PAGE), { USD: 83.36, EUR: 96.5 }).USD, 82.1);   // within a quarter
});

test('read and saved for the team with its source and time, as the rates of the day it read them', async () => {
  const w = world();
  assert.equal(await w.Fx.ensureFresh(), true);
  assert.equal(w.fetched[0].url, 'https://iliria98.com/');
  assert.equal(w.fetched[0].init.credentials, 'omit');
  const [day, lekPer, source, by, ratesAt] = w.saved[0];
  assert.equal(day, SK.profit.dayOf(Date.now()));
  assert.equal(lekPer.USD, 82.1);
  assert.equal(source, 'iliria98.com');
  assert.equal(by, 'Office');
  assert.equal(ratesAt, '2026-12-06T11:54:42.000Z');
});

test('every 12 hours: not asked before, read again after', async () => {
  const day = SK.profit.dayOf(Date.now());
  const early = world({ fx: { [day]: { USD: 82 } }, fxAt: { [day]: { fetchedAt: Date.now() - 11.9 * H } } });
  assert.equal(await early.Fx.ensureFresh(), false);
  assert.equal(early.fetched.length, 0);
  assert.equal(early.meta.fxTriedAt, undefined, 'not even the database is asked');

  const due = world({ fx: { [day]: { USD: 82 } }, fxAt: { [day]: { fetchedAt: Date.now() - 12 * H } }, newest: { day, fetchedAt: Date.now() - 12 * H } });
  assert.equal(await due.Fx.ensureFresh(), true);
  assert.equal(due.saved[0][0], day, 'the same day: its row is replaced by the later reading');
});

test('another PC read them a moment ago: this one does not read them again', async () => {
  const w = world({ fxAt: { '2026-12-05': { fetchedAt: Date.now() - 13 * H } }, newest: { day: SK.profit.dayOf(Date.now()), fetchedAt: Date.now() - 60000 } });
  assert.equal(await w.Fx.ensureFresh(), false);
  assert.equal(w.fetched.length, 0);
});

test('a page that fails is not saved, and the next try is an hour later', async () => {
  const down = world({ status: 503 });
  await assert.rejects(down.Fx.ensureFresh(), /HTTP 503/);
  assert.ok(down.meta.fxTriedAt > 0);
  const empty = world({ page: '<html>maintenance</html>' });
  await assert.rejects(empty.Fx.ensureFresh(), /no dollar rate/);
  assert.equal(empty.saved.length, 0);

  const soon = world({ meta: { fxTriedAt: Date.now() - 59 * 60000 } });
  assert.equal(await soon.Fx.ensureFresh(), false);
  assert.equal(soon.fetched.length, 0);
  const later = world({ meta: { fxTriedAt: Date.now() - 61 * 60000 } });
  assert.equal(await later.Fx.ensureFresh(), true);
});

test('the last reading known on this PC', () => {
  const { Fx } = world();
  assert.equal(Fx.lastReadAt({ fxAt: { a: { fetchedAt: 5 }, b: { fetchedAt: 9 }, c: {} } }), 9);
  assert.equal(Fx.lastReadAt({}), 0);
});

test('the line under an amount in lek names the source and its time', () => {
  const P = SK.profit;
  const at = Date.parse('2026-12-06T11:54:42Z');
  assert.equal(P.fxStamp(at), '12:54, 06.12');
  assert.equal(P.fxStamp(0), '');
  assert.equal(P.fxNote({ day: '2026-12-06', source: "Iliria'98", ratesAt: at }), "lek at Iliria'98 rates of 2026-12-06 (updated 12:54, 06.12)");
  assert.equal(P.fxNote({ day: '2026-11-01', source: 'ExchangeRate-API', ratesAt: 0 }), 'lek at ExchangeRate-API rates of 2026-11-01');
  assert.equal(P.fxNote(null), 'no rates yet');
  assert.deepEqual(P.fxSource({ source: 'iliria98.com', ratesAt: at }), { source: "Iliria'98", ratesAt: at });
  assert.deepEqual(P.fxSource({ source: 'open.er-api.com', ratesAt: 0 }), { source: 'ExchangeRate-API', ratesAt: 0 });
  assert.deepEqual(P.fxSource(undefined), { source: '', ratesAt: 0 });
});
