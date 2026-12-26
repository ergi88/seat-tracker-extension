/* Run with:  node --test tests/
 *
 * Seat Tracker reads the ticket sites. The exceptions are holding seats on
 * eBileta and eFinity, only from a real click and never more times than you
 * asked for, and Price watch's Update price on viagogo, only from a price
 * ticket the service worker hands one tab (docs/plans/price-watch.md §5).
 * Both happen in one file. These check the parts of that which can be
 * checked without a browser — above all that the exception stays one file.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const plain = x => JSON.parse(JSON.stringify(x));

const ROOT = path.join(__dirname, '..');

/* Every script that reaches into a ticket site's own DOM. The panel's own
 * buttons live in ui/ and content/shell.js and are not in question. */
const siteScripts = () => {
  const out = ['content/act.js', 'content/shell.js'];
  for (const f of fs.readdirSync(path.join(ROOT, 'content/sites'))) {
    if (f.endsWith('.js')) out.push('content/sites/' + f);
  }
  return out;
};

/* Every place the extension is allowed to press something on a site, and why.
 * A third one appearing is what this test exists to catch. */
const ALLOWED = {
  'content/act.js': 'the one press primitive, behind a real click, a budget and an audit log',
  'content/sites/viagogo-event.js': 'pressing viagogo\'s own "Show more" to load the listing list'
};

test('only the named files may act on a ticket site', () => {
  const found = {};
  for (const f of siteScripts()) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const [i, line] of src.split('\n').entries()) {
      if (/^\s*(\/\*|\*|\/\/)/.test(line)) continue;
      /* Matching the constructor by name alone is not enough: building it
       * through a variable (new Kind(type, ...)) would slip past, which is
       * exactly how someone would hide one. Any dispatchEvent counts, except
       * a plain new Event — window.dispatchEvent(new Event('resize')) tells
       * the page to re-lay-out and presses nothing. */
      const dispatches = /\.dispatchEvent\s*\(/.test(line) && !/new Event\s*\(/.test(line);
      if (dispatches || /new (Mouse|Pointer|Keyboard|Touch)Event\s*\(/.test(line) || /\w\.click\s*\(\s*\)/.test(line)) {
        (found[f] = found[f] || []).push(i + 1);
      }
    }
  }
  const unexpected = Object.keys(found).filter(f => !ALLOWED[f]);
  assert.deepEqual(unexpected, [],
    'these would also act on a site, and nothing says they may:\n  ' + unexpected.map(f => f + ' line ' + found[f]).join('\n  '));
  for (const f of Object.keys(ALLOWED)) {
    assert.ok(found[f], `${f} no longer acts on a site — drop it from the list (${ALLOWED[f]})`);
  }
});

test('a site\'s own act file only decides what to press, never presses', () => {
  /* eBileta and eFinity differ on what a seat is and how a chosen one looks,
   * but neither dispatches anything: they hand the element to content/act.js,
   * which is where the real click, the ceiling and the log live. */
  for (const f of ['content/sites/ebileta-act.js', 'content/sites/efinity-act.js', 'content/sites/viagogo-price-act.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(/SK\.act|A\.pressAndCheck/.test(src), `${f} goes through the shared press`);
    const code = src.split('\n').filter(l => !/^\s*(\/\*|\*|\/\/)/.test(l)).join('\n');
    assert.ok(!/\.dispatchEvent\s*\(/.test(code) && !/new (Mouse|Pointer)Event/.test(code),
      `${f} dispatches nothing of its own`);
  }
});

test('holding seats is off until it is switched on, and only on this PC', () => {
  const SK = require(path.join(ROOT, 'core/util.js'));
  require(path.join(ROOT, 'core/settings.js'));
  const d = SK.settings.normalize({});
  assert.equal(d.selectSeats, false, 'off by default: the extension only reads until you say otherwise');
  assert.equal(SK.settings.normalize({ selectSeats: true }).selectSeats, true);
  assert.equal(SK.settings.normalize({ selectSeats: 'yes' }).selectSeats, false, 'and only a real yes counts');
  assert.equal(SK.settings.scopeOf('selectSeats'), 'device', 'it is this PC that would be clicking');
});

test('the act file says what it will not do', () => {
  const src = fs.readFileSync(path.join(ROOT, 'content/act.js'), 'utf8');
  assert.ok(/TICKETS_PER_MIN\s*=\s*\d+/.test(src), 'a ceiling on how fast seats can be taken');
  assert.ok(/isTrusted|sessionStorage/.test(src), 'a write is tied to a real click');
  assert.ok(!/fetch\s*\(|XMLHttpRequest/.test(src), 'it never talks to the site behind your back');
  assert.ok(!/submit\s*\(|\.form\.submit/.test(src), 'and never submits anything');
});

test('Update price on viagogo: its file presses through the shared press, never fetches, never submits', () => {
  const src = fs.readFileSync(path.join(ROOT, 'content/sites/viagogo-price-act.js'), 'utf8');
  const code = src.split('\n').filter(l => !/^\s*(\/\*|\*|\/\/)/.test(l)).join('\n');
  assert.ok(/A\.pressPriceOpen\(/.test(code) && /A\.typePrice\(/.test(code) && /A\.pressPriceSave\(/.test(code), 'every press and the typing through content/act.js');
  assert.ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon/.test(code), 'it never talks to viagogo itself');
  assert.ok(!/submit\s*\(|requestSubmit/.test(code), 'and never submits a form');
  assert.ok(!/\.value\s*=[^=]/.test(code), 'it sets no field itself');
  assert.ok(/sender\.id !== chrome\.runtime\.id \|\| sender\.tab/.test(code), 'it listens to the worker only');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const entry = manifest.content_scripts.find(c => c.js.includes('content/sites/viagogo-price-act.js'));
  assert.deepEqual(entry.matches, ['https://my.viagogo.com/*'], 'loaded on My listings only');
  assert.ok(entry.js.indexOf('content/act.js') < entry.js.indexOf('content/sites/viagogo-price-act.js'));
});

/* content/act.js in a stand-in page: a tab on my.viagogo.com */
function actIn(href, o) {
  const opts = o || {};
  let now = Date.UTC(2027, 0, 5, 12);
  const store = Object.assign({}, opts.store || {});
  const log = [];
  class FakeEvent { constructor(type) { this.type = type; } }
  const sandbox = {
    SK: {}, location: new URL(href), URLSearchParams,
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
    setTimeout: (fn, ms) => { now += ms || 0; return setTimeout(fn, 0); },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: {}, Event: FakeEvent, MouseEvent: FakeEvent, PointerEvent: FakeEvent,
    HTMLInputElement: { prototype: { set value(v) { this._v = String(v); }, get value() { return this._v; } } },
    chrome: {
      runtime: { id: 'ext' },
      storage: { local: {
        get: async k => ({ [k]: store[k] }),
        set: async v => { Object.assign(store, JSON.parse(JSON.stringify(v))); if (v.actionLog) log.splice(0, log.length, ...v.actionLog); }
      } }
    }
  };
  sandbox.globalThis = sandbox;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'content/act.js'), 'utf8'), vm.createContext(sandbox));
  const el = () => {
    const e = { events: [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) };
    e.dispatchEvent = ev => { e.events.push(ev.type); return true; };
    return e;
  };
  const input = () => { const e = el(); e.tagName = 'INPUT'; e.focus = () => {}; Object.defineProperty(e, 'value', { get() { return this._v; }, set(v) { this._v = v; } }); return e; };
  return { A: sandbox.SK.act, store, log, el, input, clock: { add: ms => { now += ms; } } };
}
const PAGE = 'https://my.viagogo.com/listings/?search=15305347609&activeTab=ACTIVE';
const WORKER = { id: 'ext' };
const T = o => Object.assign({ jobId: 3, listingId: '15305347609', from: 75, to: 74, currency: 'USD', maxDrop: 0.1 }, o);

test('a price ticket: from the worker only, on that listing\'s My listings only, one per tab', () => {
  assert.equal(actIn(PAGE).A.holdPriceTicket(T(), { id: 'ext', tab: { id: 4 } }), 'other', 'a page or another tab cannot hand one');
  assert.equal(actIn(PAGE).A.holdPriceTicket(T(), { id: 'someone-else' }), 'other', 'nor another extension');
  assert.equal(actIn('https://www.viagogo.com/listings/?search=15305347609').A.holdPriceTicket(T(), WORKER), 'other', 'not on www.viagogo.com');
  assert.equal(actIn('https://my.viagogo.com/listings/?search=15305331494').A.holdPriceTicket(T(), WORKER), 'other', 'not on another listing\'s search');
  assert.equal(actIn(PAGE).A.holdPriceTicket(T({ to: 76 }), WORKER), 'other', 'never up');
  assert.equal(actIn(PAGE).A.holdPriceTicket(T({ to: 74.5 }), WORKER), 'other', 'whole units only');
  assert.equal(actIn(PAGE).A.holdPriceTicket(T({ to: 60 }), WORKER), 'max_drop', 'within the max drop');
  assert.equal(actIn(PAGE).A.holdPriceTicket(T({ from: 100, to: 70, maxDrop: 0.5 }), WORKER), 'max_drop', 'never over 25%, whatever it says');
  const { A } = actIn(PAGE);
  assert.equal(A.holdPriceTicket(T(), WORKER), '');
  assert.equal(A.priceTicket().to, 74);
  assert.equal(A.holdPriceTicket(T({ jobId: 4 }), WORKER), 'other', 'a second ticket in the same tab: refused');
});

test('under the ticket: the price typed, one save; it expires after 2 minutes; 6 saves an hour on the PC', async () => {
  const w = actIn(PAGE);
  const { A } = w;
  assert.equal(A.typePrice(w.input()), false, 'no ticket: nothing typed');
  assert.equal(A.pressPriceOpen(w.el()), false, 'nor pressed');
  A.holdPriceTicket(T(), WORKER);
  const box = w.input();
  assert.equal(A.typePrice(box), true);
  assert.equal(box.value, '74');
  assert.deepEqual(box.events, ['input', 'change'], 'the way a React field needs it');
  const open = w.el();
  assert.equal(A.pressPriceOpen(open), true);
  assert.deepEqual(open.events, ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
  const save = w.el();
  assert.deepEqual(plain(await A.pressPriceSave(save, () => true)), { ok: true });
  assert.equal(save.events.filter(e => e === 'click').length, 1);
  assert.deepEqual(plain(await A.pressPriceSave(w.el(), () => true)), { ok: false, reason: 'other' }, 'one save per ticket');
  assert.equal(w.store.priceSaves.length, 1, 'counted on the PC');
  assert.match(w.store.actionLog.map(x => x.what).join(','), /price: save/);
  assert.match(w.store.actionLog[0].seat, /15305347609 75 → 74 USD/);

  const late = actIn(PAGE);
  late.A.holdPriceTicket(T(), WORKER);
  late.clock.add(121000);
  assert.equal(late.A.typePrice(late.input()), false, 'expired');
  assert.deepEqual(plain(await late.A.pressPriceSave(late.el(), () => true)), { ok: false, reason: 'timeout' });

  const at = Date.UTC(2027, 0, 5, 12);
  const full = actIn(PAGE, { store: { priceSaves: [1, 2, 3, 4, 5, 6].map(i => at - i * 60000) } });
  full.A.holdPriceTicket(T(), WORKER);
  const btn = full.el();
  assert.deepEqual(plain(await full.A.pressPriceSave(btn, () => true)), { ok: false, reason: 'limit' });
  assert.equal(btn.events.length, 0, 'not pressed');
  const old = actIn(PAGE, { store: { priceSaves: [1, 2, 3, 4, 5, 6].map(i => at - 3600000 - i * 60000) } });
  old.A.holdPriceTicket(T(), WORKER);
  assert.deepEqual(plain(await old.A.pressPriceSave(old.el(), () => true)), { ok: true }, 'saves over an hour ago do not count');

  const dead = actIn(PAGE);
  dead.A.holdPriceTicket(T(), WORKER);
  assert.deepEqual(plain(await dead.A.pressPriceSave(dead.el(), () => false)), { ok: false, reason: 'site_error' }, 'the dialog never closed');
});

test('a reserve goes to the request\'s own sector, never the open one', () => {
  /* The bug this replaces: pressing Reserve on a request for E105 while
   * looking at S103 held ten seats in S103. The sector a request names is
   * the only sector it can be filled from. */
  const src = fs.readFileSync(path.join(ROOT, 'content/sites/ebileta-seats.js'), 'utf8');
  const fn = /onReserve:\s*\(r, qty\)\s*=>\s*\{([\s\S]*?)\n    \},/.exec(src);
  assert.ok(fn, 'the seat page still decides where a reserve goes');
  assert.ok(/String\(r\.sec\) === String\(idSett\)/.test(fn[1]),
    'it compares the request\'s sector with the open one before holding anything');
  assert.ok(/leaveTicket|location\.href/.test(fn[1]),
    'and sends it to that sector\'s page when they differ');

  const sectors = fs.readFileSync(path.join(ROOT, 'content/sites/ebileta-sectors.js'), 'utf8');
  assert.ok(/sections\.find\(x => x\.id === String\(r\.sec\)\)/.test(sectors),
    'the sector list opens the request\'s own sector too');
});

test('a quantity may be smaller than the request', () => {
  /* ten wanted, four already sold: hold four */
  const src = fs.readFileSync(path.join(ROOT, 'ui/components.js'), 'utf8');
  assert.ok(/reserve-line/.test(src), 'the card carries its own quantity box');
  assert.ok(/Math\.max\(1, parseInt\(qty\.value, 10\) \|\| r\.qty\)/.test(src),
    'what is typed wins, and the request is only the starting point');
  assert.ok(/ctx\.canReserve \|\| ctx\.canReserve\(r\)|!ctx\.canReserve \|\| ctx\.canReserve\(r\)/.test(src),
    'and the button is not drawn where it could not work');
});

test('seats can be held in a sector with no request at all', () => {
  const src = fs.readFileSync(path.join(ROOT, 'content/sites/ebileta-seats.js'), 'utf8');
  const fn = /function holdBox\(ctx, ev\) \{([\s\S]*?)\n  \}/.exec(src);
  assert.ok(fn, 'the seat page offers a Hold box of its own');
  assert.ok(/reserve\(n, 'no request'\)/.test(fn[1]), 'which reserves without needing one');
  assert.ok(/actState\(\)/.test(fn[1]), 'still only where the page may act');
  assert.ok(/go\.disabled = !can/.test(fn[1]), 'and says so instead of failing when it may not');
});
