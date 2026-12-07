/* Browser test: the sidebar on StubHub's My sales page (docs/plans/stubhub.md
 * phase 4). The stand-in page and StubHub's seller addresses are in
 * fixtures/stubhub-my.mjs; every sale there carries a buyer (email, names,
 * phone, address, attendees). Checks: it reads every sale by itself, 20 at a
 * time, plain GETs a moment apart; nothing of the buyer leaves the page
 * script, let alone reaches the extension; a sale typed with Sold on StubHub…
 * taken over by the read one; what the rows say; Scan sales again.
 *
 *   node tests/browser/stubhub-sales.mjs
 *   CHROME=/path/to/chrome node tests/browser/stubhub-sales.mjs
 */
import { api, SELLER, expect, until, launch, openTab, text, all, click, rows, logOf, gaps, failures } from './fixtures/stubhub-my.mjs';

const MY = 'https://www.stubhub.ie/my/sales';
const BUYER = /never\.example|Nevername|Keptout|\+44 7000|Private Road|buyer|attendee/i;

(async () => {
  const b = await launch();
  try {
    const t = await openTab(b);

    console.log('\n== My sales: it reads by itself');
    await t.go(MY);
    await t.eval(`sessionStorage.clear(); true`);
    api.asks.length = 0;
    await t.go(MY);
    const head = await until(() => text(t, '.sk-head'), 8000);
    expect(!!head && /StubHub sales/.test(head), 'the sidebar opens on My sales', head);
    const done = await until(async () => (await logOf(t, 'saveSales')).length ? true : null, 20000);
    expect(!!done, 'it reads every sale when the page opens, nothing pressed');
    const asked = api.asks.map(a => a.path);
    expect(asked.length === 3 && asked.every(p => p.startsWith(`/bfx-mya/api/bfm/seller/sales/${SELLER}?`) && /sort=SALEDATE%20desc/.test(p)) && /start=0&rows=20$/.test(asked[0]) && /start=40&rows=20$/.test(asked[2]),
      'newest first, 20 at a time, until StubHub\'s count: three asks', asked);
    expect(api.asks.every(a => a.method === 'GET'), 'plain GETs');
    expect(gaps(api.asks).every(g => g >= 400), 'a moment apart', gaps(api.asks));

    console.log('\n== nothing of the buyer');
    const got = await t.eval(`window.__got.join('\\n')`);
    expect(got.length > 1000 && !BUYER.test(got), 'the page script drops the buyer before its answer leaves the page', (got.match(BUYER) || [])[0]);
    const sent = await logOf(t, 'saveSales');
    const items = sent.flatMap(m => m.items);
    expect(items.length === 45 && !BUYER.test(JSON.stringify(sent)), 'all 45 sales go to the extension, none with anything of the buyer', items.length);
    const first = items.find(x => x.id === '288700001');
    expect(!!first && first.listingId === '3300000001' && first.shEventId === '107500001' && first.amount === 160 && first.tickets === 2 && first.status === 'Complete' && first.seats === '',
      'each with its listing, StubHub event, total payout and tickets; PAID is Complete; General Admission is no seat', first);
    expect(items.find(x => x.id === '288700002').status === 'Delivered', 'DELIVERED stays Delivered (not paid yet)');

    console.log('\n== what it shows');
    const list = await until(async () => { const r = await rows(t); return r.length >= 45 ? r : null; }, 6000) || await rows(t);
    const byId = Object.fromEntries(list);
    expect(list.length === 45, 'every StubHub sale', list.length);
    expect(/^Order 288700001 Section 101 · row 10 · 2 tkt · .*160.* · Complete · sold 2026-11-30 · read on StubHub/.test(byId['sh:288700001'] || ''),
      'the one typed with Sold on StubHub… is now the read one, with StubHub\'s payout', byId['sh:288700001']);
    const body = await all(t);
    expect(/StubHub sales · 45/.test(body) && /Backstreet Boys Las Vegas/.test(body) && /Albania vs Serbia/.test(body), 'counted, grouped by event');
    expect(!BUYER.test(body), 'and nothing of the buyer on screen');

    console.log('\n== Scan sales again');
    api.asks.length = 0;
    expect(await click(t, /^Scan sales$/), 'Scan sales reads them again');
    const again = await until(async () => { const x = await all(t); return /45 StubHub sales read · 0 new or changed/.test(x) ? x : null; }, 20000);
    expect(!!again && api.asks.length === 3, 'the same three asks; nothing new to save', api.asks.length);

    expect(!t.errors.length, 'no page errors', t.errors);
  } finally {
    b.close();
  }
  console.log(failures ? `\n✗ ${failures} failed` : '\n✓ StubHub My sales checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
