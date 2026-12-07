/* Browser test: the sidebar on StubHub's My listings page (docs/plans/stubhub.md
 * phase 4). The stand-in page and StubHub's seller addresses are in
 * fixtures/stubhub-my.mjs. Checks: it reads by itself when the page opens,
 * every event and every page of each event's listings, plain GETs a moment
 * apart and nothing else; what it hands the extension; a typed listing taken
 * over by the read one; one StubHub's list does not have is reported and
 * left alone; viagogo's never shown; the page script refuses anything but
 * the three seller addresses on My pages; signed out, and StubHub saying so.
 *
 *   node tests/browser/stubhub-listings.mjs
 *   CHROME=/path/to/chrome node tests/browser/stubhub-listings.mjs
 */
import { api, SELLER, expect, until, launch, openTab, text, all, click, rows, logOf, relay, gaps, failures } from './fixtures/stubhub-my.mjs';

const MY = 'https://www.stubhub.ie/my/listings';

(async () => {
  const b = await launch();
  try {
    const t = await openTab(b);

    console.log('\n== My listings: it reads by itself');
    await t.go(MY);
    await t.eval(`sessionStorage.clear(); true`);
    api.asks.length = 0;
    await t.go(MY);
    const head = await until(() => text(t, '.sk-head'), 8000);
    expect(!!head && /StubHub listings/.test(head), 'the sidebar opens on My listings', head);
    const done = await until(async () => (await logOf(t, 'sweepListings')).length ? true : null, 20000);
    expect(!!done, 'it reads every listing when the page opens, nothing pressed');
    const asked = api.asks.map(a => a.path);
    expect(asked.length === 4 && /events\/summary\/v1\/ABCDEF/.test(asked[0]) && /eventId=107500001&page=0/.test(asked[1]) && /eventId=107500001&page=1/.test(asked[2]) && /eventId=107500002&page=0/.test(asked[3]),
      'your events, then each event\'s listings page by page: four asks', asked);
    expect(api.asks.every(a => a.method === 'GET' && a.path.includes(SELLER)), 'plain GETs, as you', api.asks.map(a => a.method));
    expect(gaps(api.asks).every(g => g >= 400), 'a moment apart, never a burst', gaps(api.asks));
    const sweep = (await logOf(t, 'sweepListings'))[0];
    expect(sweep.market === 'stubhub' && sweep.complete === true && sweep.items.length === 26, 'the whole list goes to the extension, as StubHub\'s, complete: 26 listings', [sweep.market, sweep.complete, sweep.items.length]);
    const one = sweep.items.find(x => x.id === '3300000001');
    expect(!!one && one.shEventId === '107500001' && one.section === 'Section 101' && one.price === 200 && one.payout === 360 && one.tickets === 2 && one.status === 'Active',
      'each with its StubHub event, section, price, payout of what is left, tickets and status', one);
    expect(sweep.items.find(x => x.id === '3300000025').status === 'Deactivated', 'an ended one says so');

    console.log('\n== what it shows');
    const list = await until(async () => { const r = await rows(t); return r.length >= 27 ? r : null; }, 6000) || await rows(t);
    const byId = Object.fromEntries(list);
    expect(list.length === 27 && !byId['14000000001'], 'your StubHub listings, 26 read and one typed; never viagogo\'s', list.length);
    expect(/read on StubHub/.test(byId['sh:3300000001'] || '') && !/typed/.test(byId['sh:3300000001'] || ''), 'the one typed in the app with the same number is now the read one', byId['sh:3300000001']);
    expect(/typed in the app/.test(byId['sh:3300000999'] || ''), 'one only typed says so', byId['sh:3300000999']);
    const body = await all(t);
    expect(/Not on StubHub's list now \(1\): Floor · 3300000999 \(typed in the app\)/.test(body) && /Nothing was changed/.test(body),
      'the one StubHub\'s list does not have is named, and left as it is', body.slice(0, 300));
    expect(/Backstreet Boys Las Vegas/.test(body) && /Albania vs Serbia/.test(body), 'grouped by event');
    const sub = await text(t, '.sk-head');
    expect(/27 saved · read (just now|\d+ (s|min) ago)/.test(sub || ''), 'the header counts them and says when they were read', sub);

    console.log('\n== Scan listings again');
    api.asks.length = 0;
    expect(await click(t, /^Scan listings$/), 'Scan listings reads them again');
    await until(async () => (await logOf(t, 'sweepListings')).length === 2 ? true : null, 20000);
    expect(api.asks.length === 4, 'the same four asks', api.asks.length);

    console.log('\n== the page script asks nothing else');
    const other = await relay(t, '/bfx-mya/api/bfm/order/123/tickets?x=1');
    expect(other.error === 'not asked' && other.status === 0, 'another StubHub address: refused', other);
    const edit = await relay(t, `/bfx-mya/api/bfm/seller/listings/v2/${SELLER}/delete?x=1`);
    expect(edit.error === 'not asked', 'nor anything past the three lists', edit);
    await t.go('https://www.stubhub.ie/some-event/event/107500001/');
    const off = await relay(t, `/bfx-mya/api/bfm/seller/events/summary/v1/${SELLER}?page=0`);
    expect(off.error === 'not asked', 'and only on your My pages', off);

    console.log('\n== signed out');
    await t.go(MY + '?signedout=1');
    api.asks.length = 0;
    await t.go(MY + '?signedout=1');
    const outHead = await until(async () => { const h = await text(t, '.sk-head'); return h && /Signed out of StubHub/.test(h) ? h : null; }, 8000);
    expect(!!outHead, 'no StubHub login: the sidebar says so', await text(t, '.sk-head'));
    await new Promise(r => setTimeout(r, 2000));
    expect(api.asks.length === 0, 'and asks nothing', api.asks.length);
    await click(t, /^Scan listings$/);
    const why = await until(async () => { const x = await all(t); return /Signed out of StubHub: sign in, then Scan listings/.test(x) ? x : null; }, 5000);
    expect(!!why, 'Scan says why it cannot');

    console.log('\n== StubHub says you are signed out');
    await t.go(MY);
    api.status = 401;
    api.asks.length = 0;
    await t.go(MY);
    const said = await until(async () => { const x = await all(t); return /StubHub says you are signed out/.test(x) ? x : null; }, 12000);
    expect(!!said && api.asks.length === 1, 'the first answer is 401: it stops and says so', api.asks.length);
    api.status = 200;

    expect(!t.errors.length, 'no page errors', t.errors);
  } finally {
    b.close();
  }
  console.log(failures ? `\n✗ ${failures} failed` : '\n✓ StubHub My listings checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
