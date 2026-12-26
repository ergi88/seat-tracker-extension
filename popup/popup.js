/* ------------------------------------------------------------------
 * Seat Tracker - popup
 * Also opens as a full tab (popup.html?page=1), used by the sidebar's
 * Settings button and for importing a file.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';
  const SK = globalThis.SK;
  const U = SK.util;
  const P = SK.profit;
  const ui = SK.ui;
  const $ = id => document.getElementById(id);
  const asPage = new URLSearchParams(location.search).has('page');
  if (asPage) document.body.classList.add('as-page');

  const local = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* not important */ } }
  };

  const collapsed = new Set(local.get('sk.collapsed', []));
  let showArchived = false;
  let mainView = local.get('sk.mainView', 'listings');   // listings | events, this PC
  let statusFilter = local.get('sk.listingStatus', 'all');   // all | active | pending | deactivated | sold | other
  let platFilter = local.get('sk.listingPlat', 'all');      // all | viagogo | stubhub (docs/plans/stubhub.md phase 3)
  let search = '';            // the header search: sector or listing ID
  let menuFor = null;
  let addTab = local.get('sk.addTab', 'request');   // request | event: the Add box's tab, this PC
  let editing = null;         // the event whose Edit event form is open
  let inUse = null;           // { key, text }: Delete event was refused (delete_event in_use)
  let siteLinkFor = null;     // the hand-made event whose Add ticket-site link box is open (phase 3)
  let featuresFor = null;     // the event whose Features checklist is open (core/features.js)
  let siteLinkText = '';      // what is typed in it, kept across redraws
  let merging = null;         // the question before Merge: { from, into, created, text, where: 'card' | 'pairs' }
  let muteMenu = false;
  let dirty = false;
  let notice = null;
  let cmdText = '';
  let cmdOut = '';
  const signIn = { email: local.get('sk.lastEmail', ''), password: '', device: '' };

  const ctx = {
    state: null,
    expanded: new Set(),
    addDraft: null,
    idPrefix: 'pop',
    refresh: force => refresh(force),
    rerender: () => render(),
    notice(text, isError) {
      notice = { text, isError, at: Date.now() };
      renderStatus();
      setTimeout(renderStatus, 6100);
    },
    openUrl: url => openUrl(url),
    /* Only eBileta can hold seats, and only a request whose sector has a seat
     * page to open. Everywhere else the button would be a lie, so it is not
     * drawn at all. */
    canReserve(r) {
      const st = ctx.state;
      const ev = st && ui.eventOf(st, r.eventKey);
      return !!(r.sectorUrl && ev && ui.siteOf(st, ev.site).can.hold && st.settings.selectSeats);
    },
    onReserve(r, qty) {
      const n = Math.max(1, Number(qty) || r.qty);
      ctx.openUrl(`${r.sectorUrl}#sk-reserve=${n}`);
    }
  };

  /* Opening a listing while you are already looking at your viagogo listings
   * should change that page, not stack another tab on top of it. Same page
   * means the same origin and the same path — a different query is what
   * picking a listing changes. Anything else still opens its own tab. */
  function samePage(a, b) {
    try {
      const x = new URL(a), y = new URL(b);
      return x.origin === y.origin && x.pathname.replace(/\/+$/, '') === y.pathname.replace(/\/+$/, '');
    } catch (e) {
      return false;
    }
  }

  async function openUrl(url) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      /* tab.url needs a host permission for that address; we have viagogo's */
      if (tab && tab.url && samePage(tab.url, url)) {
        await chrome.tabs.update(tab.id, { url });
        window.close();
        return;
      }
    } catch (e) { /* no permission to see it: open a tab, as before */ }
    await chrome.tabs.create({ url });
  }

  async function refresh(force) {
    try {
      ctx.state = await ui.send('state', { scansFor: 'priced' });
    } catch (e) {
      ctx.notice(e.message, true);
      return;
    }
    if (!force && ui.typingIn(document)) { dirty = true; return; }
    render();
    if (ctx.state.auth.signedIn) loadListScan();
    loadWhatsNew();
  }

  /* WHAT'S NEW (docs/plans/whats-new-and-notes.md §5): the worker's list (the
   * team's and this copy's); offline, this copy's own changelog */
  let whatsNew = null;
  async function loadWhatsNew() {
    try {
      whatsNew = await ui.send('whatsNew');
    } catch (e) {
      whatsNew = { list: SK.whatsnew.listOf({ bundled: [SK.changelog] }), installed: SK.update.installed(), seen: null };
    }
    renderWhatsNewLine();
    if (ctx.state && ctx.state.auth.signedIn) renderUpdate();
  }

  function seenWhatsNew() {
    if (whatsNew) whatsNew.seen = whatsNew.installed;
    renderWhatsNewLine();
    return ui.send('seenWhatsNew').catch(() => {});
  }

  /* "Updated to 7.18.0 · What's new": once, after an update (never on a first install) */
  function renderWhatsNewLine() {
    const bar = $('whatsNewLine');
    bar.textContent = '';
    bar.hidden = !(whatsNew && SK.whatsnew.unseen(whatsNew.seen, whatsNew.installed));
    if (bar.hidden) return;
    bar.append(ui.el('span', 'txt', `Updated to ${whatsNew.installed}`), ui.el('span', 'spacer'),
      ui.button("What's new", 'mini primary', () => { seenWhatsNew(); ui.send('openPage', { path: 'help/help.html#whats-new' }).catch(() => {}); }, 'What changed in this version and the ones before'),
      ui.button('×', 'mini', () => { seenWhatsNew(); }, "Don't show again"));
  }

  /* the extension's newest version, in Updates: each change with where and who, and the bugs fixed in it */
  function whatsNewCard() {
    const e = whatsNew && (whatsNew.list || []).find(x => x.product === 'extension');
    if (!e) return null;
    const W = SK.whatsnew;
    const card = ui.el('div', 'ls-card wn-card');
    card.append(ui.el('p', 'ls-line wn-head', `What's new · ${W.heading(e)}`));
    for (const it of e.items || []) {
      const p = ui.el('p', 'ls-line');
      p.append(ui.el('span', 'pill wn-where', W.whereLabel(it.where)), document.createTextNode(it.text + (it.by ? ` · by ${it.by}` : '')));
      card.append(p);
    }
    if ((e.fixed || []).length) {
      card.append(ui.el('p', 'ls-line wn-fixed', 'Fixed from Notes: ' + e.fixed.map(n => n.text + (n.by ? ` (${n.by})` : '')).join(' · ')));
    }
    const all = ui.el('a', 'wn-all', 'All changes');
    all.href = chrome.runtime.getURL('help/help.html#whats-new');
    all.addEventListener('click', ev => { ev.preventDefault(); ui.send('openPage', { path: 'help/help.html#whats-new' }).catch(() => {}); });
    card.append(all);
    return card;
  }

  function render() {
    const st = ctx.state;
    if (!st) return;
    dirty = false;
    ui.applyTheme(document.body, st.settings.theme);
    const signedIn = st.auth.signedIn;
    $('login').hidden = signedIn;
    $('main').hidden = !signedIn;
    $('muteBtn').hidden = !signedIn;
    $('scanBtn').hidden = !signedIn;
    $('search').hidden = !signedIn;
    renderHeader();
    renderStatus();
    renderUpdateBar();
    renderVital();
    if (!signedIn) { renderLogin(); return; }
    if (renderBlocked()) return;
    renderMain();
    renderAdd();
    renderLastSales();
    renderListScan();
    renderTeam();
    renderUpdate();
    renderSettings();
    renderPhone();
    renderBackup();
  }

  /* THE DOUBLE-SALE ALARM, on top of everything (ui/components.js vitalBanner) */
  function renderVital() {
    let slot = $('vital');
    if (!slot) {
      slot = ui.el('div');
      slot.id = 'vital';
      $('main').before(slot);
    }
    slot.textContent = '';
    const st = ctx.state;
    const b = st && st.auth.signedIn ? ui.vitalBanner(st.vital, ctx) : null;
    if (b) slot.append(b);
  }

  /* A REQUIRED UPDATE: the team requires a newer Seat Tracker and the
   * database refuses this one, so the popup shows only how to update. */
  function renderBlocked() {
    let slot = $('blocked');
    if (!slot) {
      slot = ui.el('div');
      slot.id = 'blocked';
      $('main').before(slot);
    }
    slot.textContent = '';
    const info = ui.updateRequiredOf(ctx.state);
    $('main').hidden = !!info;
    if (!info) return false;
    for (const id of ['updateBar', 'scanBtn', 'search', 'muteBtn']) if ($(id)) $(id).hidden = true;
    slot.append(ui.updateRequiredCard(info, ctx));
    return true;
  }

  /* ---------------- sign in ----------------------------------------- */

  function renderLogin() {
    const box = $('login');
    box.textContent = '';
    box.append(ui.el('h2', 'login-title', 'Sign in to your team'));
    box.append(ui.el('p', 'note', 'Events and scans are shared with your team; your requests, numbers and alerts stay yours. Use the email and password you were given.'));

    const email = ui.textInput(signIn.email, null, 'you@example.com');
    email.type = 'email';
    email.addEventListener('input', () => { signIn.email = email.value; });
    const pass = ui.textInput(signIn.password, null, 'password');
    pass.type = 'password';
    pass.addEventListener('input', () => { signIn.password = pass.value; });
    const device = ui.textInput(signIn.device || ctx.state.device.name || '', null, 'e.g. Ergi laptop');
    device.addEventListener('input', () => { signIn.device = device.value; });

    const form = ui.el('div', 'form');
    form.append(
      ui.labelled('Email', email, 'wide'),
      ui.labelled('Password', pass, 'wide'),
      ui.labelled('Name for this PC', device, 'wide')
    );
    const go = ui.button('Sign in', 'primary wide', () => ui.busy(go, async () => {
      if (!signIn.email.trim() || !signIn.password) throw new Error('Type your email and password.');
      await ui.send('signIn', { email: signIn.email, password: signIn.password, deviceName: signIn.device || device.value });
      local.set('sk.lastEmail', signIn.email.trim());
      signIn.password = '';
      ctx.notice('Signed in.');
      await refresh(true);
    }, ctx));
    pass.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    form.append(go);
    box.append(form);
  }

  /* ---------------- header, mute, status ---------------------------- */

  function renderHeader() {
    const st = ctx.state;
    if (!st.auth.signedIn) {
      $('sub').textContent = 'not signed in on this PC';
      return;
    }
    const open = st.requests.filter(r => !r.done).length;
    const synced = st.meta.lastSyncAt ? `synced ${U.ago(st.meta.lastSyncAt)}` : 'not synced yet';
    $('sub').textContent = `${st.auth.displayName || st.auth.email} · ${U.plural(open, 'open request')} · ${synced}`;

    const muted = st.snoozeUntil > Date.now();
    const mb = $('muteBtn');
    mb.textContent = muted ? '🔕' : '🔔';
    mb.title = muted ? `Muted until ${U.fmtClock(st.snoozeUntil)} — click to change` : 'Mute your alerts for a while';
    mb.classList.toggle('on', muted);

    const menu = $('muteMenu');
    menu.hidden = !muteMenu;
    menu.textContent = '';
    if (muteMenu) {
      menu.append(ui.el('span', 'muted', muted ? `Muted until ${U.fmtClock(st.snoozeUntil)} ·` : 'Mute your alerts for'));
      for (const [label, mins] of [['30 min', 30], ['1 h', 60], ['3 h', 180], ['8 h', 480]]) {
        menu.append(ui.button(label, 'mini', () => snooze(mins)));
      }
      if (muted) menu.append(ui.button('Unmute', 'mini primary', () => snooze(0)));
    }
  }

  async function snooze(minutes) {
    muteMenu = false;
    try {
      await ui.send('snooze', { minutes });
      ctx.notice(minutes ? `Your alerts are muted for ${minutes >= 60 ? minutes / 60 + ' h' : minutes + ' min'}. Phone commands still answer.` : 'Your alerts are on again.');
    } catch (e) {
      ctx.notice(e.message, true);
    }
    refresh(true);
  }

  function renderStatus() {
    const bar = $('statusbar');
    const st = ctx.state;
    let text = '', cls = 'statusbar';
    const conn = st && ui.connectionNote(st, b => ui.retrySync(b, ctx));
    if (notice && Date.now() - notice.at < 6000) { text = notice.text; cls += notice.isError ? ' err' : ' ok'; }
    else if (st && st.auth.problem) { text = st.auth.problem; cls += ' err'; }
    else if (conn) {
      bar.className = 'statusbar conn-wrap';
      bar.textContent = '';
      bar.append(conn);
      bar.hidden = false;
      return;
    }
    else if (st && ui.recentError(st.meta)) { text = ui.recentError(st.meta); cls += ' err'; }
    bar.className = cls;
    bar.textContent = text;
    bar.hidden = !text;
  }

  /* ---------------- events and their requests ----------------------- */

  async function scanNow(eventKey, scope) {
    const r = await ui.send('scan', eventKey ? { eventKey, scope } : {});
    if (r.errors && r.errors.length) ctx.notice(r.errors[0], true);
    else ctx.notice(eventKey ? `Scanned ${U.plural(r.scanned, 'sector')}.` : `Scanned ${U.plural(r.scanned, 'sector')} in ${U.plural(r.events, 'event')}.`);
    refresh(true);
  }

  /* ---------------- listings vs events ------------------------------- */

  /* Seat Tracker follows viagogo listings first, so that is the view the popup
   * opens on. Events is the old list, one click away and remembered per PC. */
  function renderMain() {
    const st = ctx.state;
    const box = $('viewswitch');
    box.textContent = '';
    box.append(ui.segmented(
      [{ value: 'listings', label: `Listings${st.listings.length ? ' · ' + st.listings.length : ''}` },
        { value: 'events', label: `Events${st.events.filter(e => e.total > 0).length ? ' · ' + st.events.filter(e => e.total > 0).length : ''}` }],
      mainView,
      v => { mainView = v; local.set('sk.mainView', v); renderMain(); }
    ));
    $('listings').hidden = mainView !== 'listings';
    $('events').hidden = mainView === 'listings';
    if (mainView === 'listings') renderListings(); else renderEvents();
  }

  function renderListings() {
    const st = ctx.state;
    const box = $('listings');
    box.textContent = '';

    /* viagogo is only ever read from a tab you can see, never in the background,
     * so revalidating means opening the page and letting it walk itself. */
    const sweepHref = SK.viagogo.sweepUrl(null);
    const openListingsPage = () => ctx.openUrl(sweepHref);
    const revalidate = () => ctx.openUrl(sweepHref + '#sk-scan');

    /* StubHub turned on on this PC (docs/plans/stubhub.md phase 4): its My
     * listings page reads your StubHub listings by itself when it opens */
    const shOn = !!(st.stubhub && st.stubhub.on);
    const scanStubhub = () => ctx.openUrl('https://www.stubhub.ie/my/listings');

    const head = ui.el('div', 'list-head');
    head.append(ui.el('span', 'list-title', 'My listings'), ui.el('span', 'spacer'));
    if (st.listings.length) {
      head.append(ui.button(shOn ? 'Scan viagogo' : 'Scan listings', 'mini primary', revalidate,
        'Opens your viagogo listings page and reads every listing you have there — every status, from viagogo\'s own list, no page turning'));
      if (shOn) head.append(ui.button('Scan StubHub', 'mini', scanStubhub, 'Opens your StubHub My listings page, which reads every StubHub listing of yours from StubHub\'s own list'));
    }
    head.append(ui.helpButton('requests', document.body));
    box.append(head);

    if (!st.listings.length) {
      box.append(ui.el('p', 'empty', 'No listings read yet.'));
      box.append(ui.el('p', 'note', 'Seat Tracker never contacts viagogo on its own. Open your listings page and every card is read as it scrolls into view.'));
      box.append(ui.button('Read my viagogo listings ↗', 'primary', openListingsPage));
      if (shOn) box.append(ui.button('Read my StubHub listings ↗', '', scanStubhub));
      return;
    }

    /* when viagogo was last read. A full sweep is what proves a listing is
     * gone; until one has run, this only says how fresh the numbers are. */
    const seen = st.listings.map(l => l.seenAt || 0).filter(Boolean);
    const swept = st.listings.map(l => l.lastSweepAt || 0).filter(Boolean);
    const top = ui.el('div', 'list-top');
    top.append(ui.el('span', 'note', seen.length
      ? `Read on viagogo ${U.ago(Math.max(...seen))}${swept.length ? ` · last full check ${U.ago(Math.max(...swept))}` : ''}.`
      : 'Not read from viagogo yet.'));
    top.append(ui.button('Read my listings ↗', 'mini', openListingsPage,
      'Opens your viagogo listings page, where every card is read as it appears'));
    top.append(ui.forgetListingsButton(st, ctx, () => refresh(true)));
    box.append(top);

    /* the four states viagogo's own listings page filters by */
    const counts = {};
    for (const l of st.listings) counts[l.statusKind || 'other'] = (counts[l.statusKind || 'other'] || 0) + 1;
    const chips = ui.el('div', 'chips filter-chips');
    const chip = (key, label, n) => {
      const b = ui.button(n === null ? label : `${label} ${n}`, 'chip-btn' + (statusFilter === key ? ' on' : ''),
        () => { statusFilter = statusFilter === key ? 'all' : key; local.set('sk.listingStatus', statusFilter); renderListings(); });
      b.title = key === 'all' ? 'Show every listing' : `Show only listings viagogo calls ${label}`;
      return b;
    };
    chips.append(chip('all', 'All', st.listings.length));
    for (const s of SK.viagogo.LISTING_STATUSES) {
      if (counts[s.key]) chips.append(chip(s.key, s.label, counts[s.key]));
    }
    box.append(chips);

    /* the platform (docs/plans/stubhub.md phase 3, F3): shown once a StubHub listing is there */
    const shCount = st.listings.filter(l => l.market === 'stubhub').length;
    if (!shCount && platFilter !== 'all') platFilter = 'all';
    if (shCount) {
      const plats = ui.el('div', 'chips filter-chips plat-chips');
      for (const [key, label, n] of [['all', 'All', st.listings.length], ['viagogo', 'viagogo', st.listings.length - shCount], ['stubhub', 'StubHub', shCount]]) {
        const b = ui.button(`${label} ${n}`, 'chip-btn' + (platFilter === key ? ' on' : ''),
          () => { platFilter = key; local.set('sk.listingPlat', platFilter); renderListings(); });
        b.title = key === 'all' ? 'viagogo and StubHub listings' : `Only your ${label} listings`;
        plats.append(b);
      }
      box.append(plats);
    }

    const q = search.trim().toLowerCase();
    const matches = l =>
      (platFilter === 'all' || (l.market === 'stubhub' ? 'stubhub' : 'viagogo') === platFilter)
      && (statusFilter === 'all' || (l.statusKind || 'other') === statusFilter)
      && (!q || [l.id, l.code, l.section, l.eventTitle, l.title].some(v => String(v || '').toLowerCase().includes(q)));

    let shown = 0;
    for (const g of ui.listingGroups(st)) {
      const items = g.items.filter(matches);
      if (!items.length) continue;
      shown += items.length;
      const gh = ui.el('div', 'group-head');
      gh.append(ui.el('span', 'group-title', g.title));
      if (g.sub) gh.append(ui.el('span', 'group-sub', g.sub));
      /* a viagogo event no event has (plan 2.7): New event, filled from it;
       * Save then moves these listings (and the team's) onto it */
      if (!g.event && g.key !== 'ignored') {
        gh.append(ui.button('Make this an event', 'mini', () => makeEvent(g.items),
          'New event filled from these listings: name, date, venue and the viagogo link. Its listings, sales and last sales move onto it.'));
      }
      box.append(gh);
      /* what this event is worth: tickets, what they cost, what they earn */
      const t = g.totals;
      const sum = ui.el('div', 'group-sum');
      sum.append(ui.el('span', null, `${items.length} listing${items.length === 1 ? '' : 's'} · ${U.plural(t.tickets, 'ticket')}`));
      if (t.priced) {
        sum.append(ui.el('span', null, `cost ${P.formatLek(t.cost)}`));
        sum.append(ui.el('span', t.total >= 0 ? 'up' : 'dn', `${P.formatLek(t.total, true)} ${P.winRateText(t.winRate)}`));
      } else {
        sum.append(ui.el('span', 'muted', 'no buy price yet'));
      }
      /* tickets sold for someone else: theirs, left out of the money above */
      if (t.others && t.others.tickets) {
        const o = ui.el('span', 'muted', `+ ${U.plural(t.others.tickets, 'ticket')} for others`);
        o.title = 'Tickets these listings sell for someone else (marked in the app). Their money is theirs: it is not in the cost and profit here.';
        sum.append(o);
      }
      box.append(sum);
      const ul = ui.el('ul', 'reqs');
      for (const l of ui.sortListings(items, st.settings.listSort)) {
        ul.append(ui.listingCard(l, ctx, {
          /* buyers viagogo is checking: Reserved…, Confirm, Cancel */
          reservations: true,
          /* its sales' stages: Sold, Awaiting payout, Paid out, Done */
          stages: true,
          onOpen: x => ctx.openUrl(U.viagogoUrl(x.id)),
          onBuy: async (x, price, currency) => {
            try {
              await ui.send('setListingBuy', { id: x.id, price, currency });
              await refresh(true);
            } catch (e) { ctx.notice(e.message, true); }
          },
          onTrackEvent: () => ctx.notice('Open the event on viagogo and press "Track this event" in the drawer, or paste its link into Add → Request.'),
          onLink: () => ctx.notice('Open my.viagogo.com/listings and press "Add as request" on that card — the sector is matched for you there.')
        }));
      }
      box.append(ul);
    }
    if (!shown) {
      const why = [q ? `nothing matches "${search.trim()}"` : '', statusFilter === 'all' ? '' : `none are ${statusFilter}`, platFilter === 'all' ? '' : `none are on ${platFilter === 'stubhub' ? 'StubHub' : 'viagogo'}`].filter(Boolean);
      box.append(ui.el('p', 'empty', why.length
        ? `Of your ${st.listings.length} listings, ${why.join(' and ')}.`
        : `None of your ${st.listings.length} listings could be grouped — turn Seat Tracker off and on at chrome://extensions (or restart Chrome), then reopen this.`));
    }

  }

  function renderEvents() {
    const st = ctx.state;
    const box = $('events');
    box.textContent = '';

    if (st.legacy) {
      const card = ui.el('div', 'legacy-card');
      card.append(ui.el('strong', null, 'Requests from the old version are still on this PC'));
      card.append(ui.el('p', 'note', 'They were kept when this PC moved to the shared version. Import them into your account to keep using them.'));
      const go = ui.button('Import them into my account', 'primary mini', () => ui.busy(go, async () => {
        const r = await ui.send('importLegacy');
        ctx.notice(`Imported ${U.plural(r.added, 'request')} from this PC.`);
        await refresh(true);
      }, ctx));
      card.append(go);
      box.append(card);
    }

    const head = ui.el('div', 'list-head');
    head.append(ui.el('span', 'list-title', 'Events'), ui.el('span', 'spacer'), ui.helpButton('events', document.body));
    box.append(head);
    const pairs = search.trim() ? null : pairsBox(st);
    if (pairs) box.append(pairs);
    const stale = search.trim() ? null : staleBox(st);
    if (stale) box.append(stale);

    /* your events: a request of yours, or a Features box of yours ticked (a ticket-site event) */
    const withRequests = st.events.filter(e => e.total > 0 || (e.yours && e.hasSite !== false));
    /* made with New event: no ticket site, so no requests; a list of their own */
    const made = st.events.filter(e => e.hasSite === false).sort((a, b) => (a.startsAt || 9e15) - (b.startsAt || 9e15) || a.num - b.num);

    /* searching: every event with a match, archived or collapsed or not, and only the matches */
    const q = search.trim();
    if (q) {
      const hits = withRequests.filter(ev => st.requests.some(r => r.eventKey === ev.key && ui.requestMatches(r, ev, q)));
      const madeHits = made.filter(ev => U.normKey(SK.events.searchText(ev)).includes(U.normKey(q)));
      if (!hits.length && !madeHits.length) box.append(ui.el('p', 'empty', `No request or event matches "${q}".`));
      for (const ev of hits) box.append(eventBlock(ev, q));
      for (const ev of madeHits) box.append(handCard(ev));
      return;
    }
    const shown = withRequests.filter(e => showArchived || !e.archived);
    if (!shown.length) {
      box.append(ui.el('p', 'empty', st.events.length
        ? 'You have no requests yet. Add one below.'
        : 'No events yet. Open an event page on eBileta, eFinity or Posttick and press "Track this event", or paste its link under "Add". An event with no ticket site: Add → New event.'));
    }
    for (const ev of shown) box.append(eventBlock(ev));

    const madeShown = made.filter(e => showArchived || !e.archived);
    if (madeShown.length) {
      const mh = ui.el('div', 'list-head');
      mh.append(ui.el('span', 'list-title', 'Events with no ticket site'), ui.el('span', 'spacer'),
        ui.button('+ New event', 'mini', () => openNewEvent(null)));
      box.append(mh);
      for (const ev of madeShown) box.append(handCard(ev));
    }

    /* ticket-site events nobody has requests in or Features on: safe to delete */
    const idle = st.events.filter(e => e.teamTotal === 0 && e.hasSite !== false && !(e.features && e.features.who));
    if (idle.length) {
      const det = ui.el('details', 'idle-events');
      det.open = local.get('sk.idleOpen', false);
      det.addEventListener('toggle', () => local.set('sk.idleOpen', det.open));
      det.append(ui.el('summary', null, `${U.plural(idle.length, 'event')} without requests`));
      for (const ev of idle) {
        const row = ui.el('div', 'idle-row');
        const title = ui.el('span', 'event-title', `[${ev.num}] ${infoOf(ev).name}`);
        title.title = ev.title;
        row.append(
          title, ui.el('span', 'chip site', ev.siteLabel), ui.el('span', 'spacer'),
          ui.button('Edit', 'mini', () => startEdit(ev), 'Edit event info: type, venue, day and time, status, links, notes'),
          ui.button('Open ↗', 'mini', () => ctx.openUrl(ev.url)),
          ui.button('Delete', 'mini danger', () => deleteEvent(ev))
        );
        det.append(row);
        const extra = eventExtras(ev);
        if (extra) det.append(extra);
      }
      box.append(det);
    }

    const archived = withRequests.filter(e => e.archived).length + made.filter(e => e.archived).length;
    if (archived) {
      box.append(ui.button(showArchived ? 'Hide archived events' : `Show ${U.plural(archived, 'archived event')}`, 'ghost mini', () => {
        showArchived = !showArchived;
        render();
      }));
    }
  }

  function eventBlock(ev, q) {
    const st = ctx.state;
    const isCollapsed = !q && collapsed.has(ev.key);
    const sec = ui.el('section', `event${isCollapsed ? ' collapsed' : ''}${ev.archived ? ' archived' : ''}`);

    const toggle = () => {
      if (collapsed.has(ev.key)) collapsed.delete(ev.key); else collapsed.add(ev.key);
      local.set('sk.collapsed', [...collapsed]);
      render();
    };

    /* caret, the day as a calendar tile, then the name, when and where */
    const head = ui.el('div', 'event-head');
    const main = ui.el('div', 'event-main');
    const line = ui.el('div', 'event-line');
    const info = infoOf(ev);
    const title = ui.el('span', 'event-title', `[${ev.num}] ${info.name}`);
    title.title = ev.title;
    title.addEventListener('click', toggle);
    const scan = ui.button('↻', 'ghost icon', () => ui.busy(scan, () => scanNow(ev.key, 'tracked'), ctx), 'Scan the sectors with open requests');
    const more = ui.button('⋯', 'ghost icon', () => { menuFor = menuFor === ev.key ? null : ev.key; render(); }, 'More');
    line.append(ui.dot(ev.worst), title, ui.el('span', 'chip site', ev.siteLabel));
    main.append(line);
    const where = whereLine(info);
    if (where) main.append(where);
    head.append(
      ui.button(isCollapsed ? '▸' : '▾', 'ghost mini caret', toggle, isCollapsed ? 'Show requests' : 'Hide requests'),
      dateTile(info), main, scan, more
    );
    sec.append(head);

    const scanned = ev.lastScanAt ? `scanned ${U.ago(ev.lastScanAt)}${ev.lastScanBy ? ' by ' + ev.lastScanBy : ''}` : 'not scanned yet';
    const sub = ui.el('div', 'event-sub', [`${ev.open} open`, scanned].join(' · ') + ' · ');
    const auto = ui.el('span', ev.autoMin !== null ? 'auto own' : 'auto', ev.autoEvery ? `auto every ${ev.autoEvery} min` : 'auto-check off');
    auto.title = ev.autoMin !== null ? 'This event has its own auto-check (shared with the team) — click to change' : 'Follows the team default — click to give this event its own';
    auto.addEventListener('click', () => { menuFor = ev.key; render(); });
    sub.append(auto);
    const lsl = lsLine(ev);
    if (lsl) sub.append(' · ', lsl);
    const pwl = pwLine(ev);
    if (pwl) sub.append(' · ', pwl);
    main.append(sub);
    const fl = ui.featuresLine(ev);
    if (fl) main.append(fl);

    if (ev.health && ev.health.failing) {
      main.append(ui.el('div', 'event-health', `Scans failing since ${U.fmtClock(ev.health.firstFailAt)}${ev.health.failedBy ? ' (' + ev.health.failedBy + ')' : ''} — ${ev.health.lastError}`));
    }

    if (menuFor === ev.key) {
      const m = ui.el('div', 'event-menu');
      const all = ui.button('Scan all sectors', 'mini', () => ui.busy(all, () => scanNow(ev.key, 'all'), ctx));

      /* every sector, right now — the same read the timer does */
      const sweepBtn = ui.button('Sweep now', 'mini', () => ui.busy(sweepBtn, async () => {
        const r = await ui.send('sweepNow', { eventKey: ev.key });
        ctx.notice(r.opened && r.opened.length
          ? `${r.opened.map(o => o.code).join(', ')} went on sale — the team has been told.`
          : `Read ${U.plural(r.swept, 'sector')}. Nothing new on sale.`);
        await refresh(true);
      }, ctx), 'Read every sector of this event now, including the ones the site calls sold out');
      const autoSel = ui.el('select', 'auto-select');
      autoSel.title = 'How often this event is scanned automatically (shared with the team)';
      const choices = [['', `Auto-check: team default (${st.settings.autoMin ? st.settings.autoMin + ' min' : 'off'})`], ['0', 'Auto-check: off']]
        .concat([1, 2, 3, 5, 10, 15, 30, 60].map(n => [String(n), `Auto-check: every ${n} min`]));
      if (ev.autoMin !== null && !choices.some(c => c[0] === String(ev.autoMin))) choices.push([String(ev.autoMin), `Auto-check: every ${ev.autoMin} min`]);
      const current = ev.autoMin === null ? '' : String(ev.autoMin);
      for (const [value, label] of choices) {
        const o = ui.el('option', null, label);
        o.value = value;
        o.selected = value === current;
        autoSel.append(o);
      }
      const sweepSel = ui.el('select', 'auto-select');
      sweepSel.title = 'How often every sector of this event is read, including the ones nobody has a request in (shared with the team)';
      const dflt = ev.canSweep ? (st.settings.sweepMin ? st.settings.sweepMin + ' min' : 'off') : 'off for this site';
      const sweepChoices = [['', `Sector sweep: default (${dflt})`], ['0', 'Sector sweep: off']]
        .concat([5, 10, 15, 30, 60, 120].map(n => [String(n), `Sector sweep: every ${n} min`]));
      if (ev.sweepMin !== null && !sweepChoices.some(c => c[0] === String(ev.sweepMin))) {
        sweepChoices.push([String(ev.sweepMin), `Sector sweep: every ${ev.sweepMin} min`]);
      }
      const sweepNow = ev.sweepMin === null ? '' : String(ev.sweepMin);
      for (const [value, label] of sweepChoices) {
        const o = ui.el('option', null, label);
        o.value = value;
        o.selected = value === sweepNow;
        sweepSel.append(o);
      }
      sweepSel.addEventListener('change', async () => {
        try {
          await ui.send('setEventSweep', { key: ev.key, minutes: sweepSel.value === '' ? null : Number(sweepSel.value) });
          ctx.notice(sweepSel.value === '0'
            ? 'This event is not swept — only the sectors with requests are read.'
            : 'Saved. A sector that had no seats and goes on sale will be announced to the team.');
          await refresh(true);
        } catch (e) {
          ctx.notice(e.message, true);
        }
      });

      autoSel.addEventListener('change', async () => {
        try {
          await ui.send('setEventAuto', { key: ev.key, minutes: autoSel.value === '' ? null : Number(autoSel.value) });
          ctx.notice('Saved.');
        } catch (e) {
          ctx.notice(e.message, true);
        }
        autoSel.blur();
        refresh(true);
      });

      m.append(
        featuresButton(ev),
        all,
        autoSel,
        sweepSel,
        ...lsMenu(ev),
        ...pwMenu(ev),
        sweepBtn,
        ui.button('Open event page ↗', 'mini', () => ctx.openUrl(ev.url)),
        ui.button('Edit event info', 'mini', () => startEdit(ev), 'Type, venue, day and time, status, links, notes (the site\'s title stays)'),
        ui.button(ev.archived ? 'Unarchive' : 'Archive', 'mini', async () => {
          menuFor = null;
          try { await ui.send('archiveEvent', { key: ev.key, archived: !ev.archived }); } catch (e) { ctx.notice(e.message, true); }
          refresh(true);
        })
      );
      if (ev.teamOpen === 0) m.append(ui.button('Delete event', 'mini danger', () => deleteEvent(ev)));
      else if (ev.otherOwners.length) m.append(ui.el('span', 'note', `${ev.otherOwners.join(', ')} still has open requests here`));
      main.append(m);
    }
    const extra = eventExtras(ev);
    if (extra) sec.append(extra);

    if (!isCollapsed) sec.append(ui.requestList(ctx, st.requests.filter(r => r.eventKey === ev.key && (!q || ui.requestMatches(r, ev, q)))));
    return sec;
  }

  /* An event made with New event: type, venue, local day and time (or time
   * TBA), status, its links (a missing one in the warning colour). No scan
   * or auto controls: it has no ticket site. */
  function handCard(ev) {
    const E = SK.events;
    const sec = ui.el('section', `event hand${ev.archived ? ' archived' : ''}${ev.status === 'cancelled' ? ' cancelled' : ''}`);
    const head = ui.el('div', 'event-head');
    const main = ui.el('div', 'event-main');
    const line = ui.el('div', 'event-line');
    const title = ui.el('span', 'event-title', `[${ev.num}] ${ev.title}`);
    title.title = ev.title;
    line.append(title, ui.el('span', 'chip site', ev.kindLabel));
    if (ev.status && ev.status !== 'scheduled') line.append(ui.el('span', `chip status ${ev.status}`, E.statusLabel(ev.status)));
    main.append(line);
    const when = ui.el('div', 'event-when');
    if (ev.whenText) when.append(ui.el('b', null, ev.whenText.replace(/^\w+ \d+ \w+ \d+ · /, '')));
    if (ev.venue) {
      const v = ui.el('span', 'venue', E.venueLabel(ev.venue));
      v.title = `${E.venueLabel(ev.venue)} · ${ev.venue.tz}`;
      when.append(v);
    }
    const d = dayOf({ date: ev.startsOn });
    if (d) { const rel = fromToday(d); when.append(ui.el('span', /ago|yesterday/.test(rel) ? 'rel past' : 'rel', rel)); }
    if (when.childNodes.length) main.append(when);
    main.append(ui.linkChips(ctx, ev));
    const lsl = lsLine(ev);
    const pwl = pwLine(ev);
    if (lsl || pwl) {
      const sub = ui.el('div', 'event-sub');
      if (lsl) sub.append(lsl);
      if (pwl) sub.append(...(lsl ? [' · ', pwl] : [pwl]));
      main.append(sub);
    }
    const fl = ui.featuresLine(ev);
    if (fl) main.append(fl);
    const more = ui.button('⋯', 'ghost icon', () => { menuFor = menuFor === ev.key ? null : ev.key; render(); }, 'More');
    head.append(dateTile({ date: ev.startsOn }), main, more);
    sec.append(head);
    if (menuFor === ev.key) {
      const m = ui.el('div', 'event-menu');
      m.append(featuresButton(ev), ...lsMenu(ev), ...pwMenu(ev));
      m.append(ui.button('Edit event', 'mini', () => startEdit(ev)));
      m.append(ui.button('Add ticket-site link', 'mini', () => { siteLinkFor = ev.key; merging = null; menuFor = null; render(); },
        'Its eBileta, Posttick or eFinity page: then it can have requests and seat scans'));
      if (ev.ticketUrl) m.append(ui.button('Open ticket link ↗', 'mini', () => ctx.openUrl(ev.ticketUrl)));
      m.append(archiveButton(ev), ui.button('Delete event', 'mini danger', () => deleteEvent(ev)));
      main.append(m);
    }
    const extra = eventExtras(ev);
    if (extra) sec.append(extra);
    return sec;
  }

  /* ⋯ → Features…: your checklist for the event, under it */
  function featuresButton(ev) {
    return ui.button('Features…', 'mini', () => { featuresFor = featuresFor === ev.key ? null : ev.key; menuFor = null; render(); },
      'What you want from this event: watch its seats, its alerts, marketplace reminders and pushes');
  }

  /* Not scanned lately (Features: Scan reminder): your ticked events' viagogo
   * and StubHub pages with no stored scan in 3 hours (docs/plans/stubhub.md
   * I3). Opening one lets the drawer scan it. */
  function staleBox(st) {
    const rows = st.stale || [];
    if (!rows.length) return null;
    const card = ui.el('div', 'stale-card');
    const head = ui.el('div', 'list-head');
    head.append(ui.el('span', 'list-title', 'Not scanned lately'), ui.el('span', 'spacer'), ui.helpButton('features', document.body));
    card.append(head);
    for (const r of rows) {
      const row = ui.el('div', 'stale-row');
      row.append(ui.el('span', 'stale-text', r.text), ui.el('span', 'spacer'), ui.button(`Open on ${r.market === 'stubhub' ? 'StubHub' : 'viagogo'} ↗`, 'mini', () => ctx.openUrl(r.url),
        'Press Scan in the drawer there: every complete scan is stored for the team, and starts its scheduled scans'));
      card.append(row);
    }
    return card;
  }

  function archiveButton(ev) {
    return ui.button(ev.archived ? 'Unarchive' : 'Archive', 'mini', async () => {
      menuFor = null;
      if (inUse && inUse.key === ev.key) inUse = null;
      try { await ui.send('archiveEvent', { key: ev.key, archived: !ev.archived }); } catch (e) { ctx.notice(e.message, true); }
      refresh(true);
    }, 'Hides the event for you only');
  }

  /* under an event: why Delete was refused (with Archive), and its Edit form */
  function eventExtras(ev) {
    const box = ui.el('div', 'event-extras');
    if (inUse && inUse.key === ev.key) {
      const warn = ui.el('div', 'event-health');
      warn.append(ui.el('span', null, inUse.text + ' '), archiveButton(ev), ui.button('OK', 'mini ghost', () => { inUse = null; render(); }));
      box.append(warn);
    }
    if (lsPick && lsPick.key === ev.key) box.append(lsPickBox(ev));
    if (featuresFor === ev.key) {
      box.append(ui.featuresForm(ctx, {
        event: ev, host: document.body,
        onClose: () => { featuresFor = null; render(); },
        /* the popup's own flows: a ticket site (phase 3), and Edit event for a viagogo link */
        onFix: (kind, e) => {
          featuresFor = null;
          if (kind === 'pricePc') return openPriceWatchSettings();
          if (kind === 'addSite') { siteLinkFor = e.key; merging = null; render(); } else startEdit(e);
        }
      }));
    }
    if (merging && merging.where === 'card' && merging.from === ev.key) box.append(mergeConfirm());
    else if (siteLinkFor === ev.key) box.append(siteLinkBox(ev));
    if (editing === ev.key && ctx.editDraft) {
      box.append(ui.eventForm(ctx, {
        draft: ctx.editDraft, event: ev,
        onSaved: () => { editing = null; ctx.editDraft = null; menuFor = null; },
        onCancel: () => { editing = null; ctx.editDraft = null; render(); }
      }));
    }
    return box.childNodes.length ? box : null;
  }

  /* ---------------- a ticket site on a hand-made event (phase 3) ----- */

  /* Add ticket-site link: paste the site's page; the PC loads the event
   * there (with its sectors), then asks before anything is merged */
  function siteLinkBox(ev) {
    const box = ui.el('div', 'merge-link');
    const input = ui.el('input', 'merge-url');
    input.type = 'url';
    input.placeholder = 'https://…';
    input.value = siteLinkText;
    input.addEventListener('input', () => { siteLinkText = input.value; });
    const load = ui.button('Load', 'mini primary', () => ui.busy(load, async () => {
      merging = Object.assign({ where: 'card' }, await ui.send('mergePreview', { from: ev.key, url: input.value }));
      siteLinkText = '';
      render();
    }, ctx), 'Loads the event from the site, then asks before anything is merged');
    input.addEventListener('keydown', e => { if (e.key === 'Enter') load.click(); });
    const cancel = ui.button('Cancel', 'mini ghost', () => { siteLinkFor = null; siteLinkText = ''; render(); });
    box.append(ui.el('span', 'note', 'This event\'s page on eBileta, Posttick or eFinity:'), input, load, cancel);
    return box;
  }

  /* A ticket-site event that looks like a hand-made one (the same venue and
   * day, or the same viagogo event: the worker's twins) asks whether they are
   * the same: Merge… (the question with what moves and which number stays)
   * or Keep apart (remembered for the whole team) */
  function pairsBox(st) {
    const pairs = [];
    for (const ev of st.events) if (!ev.archived) for (const t of ev.twins || []) pairs.push({ ev, t });
    if (!pairs.length) return null;
    const box = ui.el('div', 'merge-pairs');
    box.append(ui.el('div', 'merge-title', 'Same event?'));
    for (const { ev, t } of pairs) {
      if (merging && merging.where === 'pairs' && merging.from === t.key && merging.into.key === ev.key) {
        box.append(mergeConfirm());
        continue;
      }
      const row = ui.el('div', 'merge-ask');
      const go = ui.button('Merge…', 'mini primary', () => ui.busy(go, async () => {
        merging = Object.assign({ where: 'pairs' }, await ui.send('mergePreview', { from: t.key, into: ev.key }));
        render();
      }, ctx), 'Says first what moves and which number stays');
      const apart = ui.button('Keep apart', 'mini', () => ui.busy(apart, async () => {
        await ui.send('keepApart', { from: t.key, into: ev.key });
        await refresh(true);
      }, ctx), 'Two different events: nobody on the team is asked again');
      row.append(ui.el('span', 'note', t.text), go, apart);
      box.append(row);
    }
    return box;
  }

  /* the question before Merge: the database's dry run in words, Merge / Back */
  function mergeConfirm() {
    const ask = merging;
    const box = ui.el('div', 'merge-confirm');
    const go = ui.button('Merge', 'mini primary', () => ui.busy(go, async () => {
      const res = await ui.send('mergeEvents', { from: ask.from, into: ask.into.key });
      merging = null; siteLinkFor = null; menuFor = null;
      ctx.notice(res.text);
      await refresh(true);
    }, ctx));
    const back = ui.button('Back', 'mini', () => ui.busy(back, async () => {
      merging = null;
      if (ask.created) await ui.send('mergeBack', { into: ask.into.key, created: true }).catch(() => null);
      await refresh(true);
    }, ctx), ask.created ? 'Merges nothing, and takes away the site event loaded for this' : 'Merges nothing');
    box.append(ui.el('span', 'note', ask.text), go, back);
    return box;
  }

  function startEdit(ev) {
    editing = ev.key;
    ctx.editDraft = SK.events.formOf(ev);
    menuFor = null;
    render();
  }

  /* name, day, time and venue (the worker sends them; split here if not) */
  function infoOf(ev) { return ev.info || U.eventInfo(ev); }

  /* info.date 'YYYY-MM-DD' -> a local Date, or null */
  function dayOf(info) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(info.date || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }

  /* "today", "tomorrow", "in 12 days", "3 days ago" */
  function fromToday(d) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const n = Math.round((d - today) / 86400000);
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    return n > 0 ? `in ${n} days` : `${-n} days ago`;
  }

  /* NOV / 12 / Thu, greyed once the day is over; a dash when the title has no date */
  function dateTile(info) {
    const d = dayOf(info);
    const tile = ui.el('div', 'date-tile');
    if (!d) {
      tile.classList.add('none');
      tile.title = 'No date in the event\'s title';
      tile.append(ui.el('span', 'mon', ' '), ui.el('span', 'day', '–'), ui.el('span', 'wd', ' '));
      return tile;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (d < today) tile.classList.add('past');
    tile.title = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    tile.append(
      ui.el('span', 'mon', d.toLocaleDateString('en-GB', { month: 'short' })),
      ui.el('span', 'day', String(d.getDate())),
      ui.el('span', 'wd', d.toLocaleDateString('en-GB', { weekday: 'short' }))
    );
    return tile;
  }

  /* 20:45 · Air Albania Stadium · in 32 days */
  function whereLine(info) {
    const d = dayOf(info);
    const box = ui.el('div', 'event-when');
    if (d && d.getFullYear() !== new Date().getFullYear()) box.append(ui.el('b', null, String(d.getFullYear())));
    if (info.time) box.append(ui.el('b', null, info.time));
    if (info.venue) {
      const v = ui.el('span', 'venue', info.venue);
      v.title = info.venue;
      box.append(v);
    }
    if (d) {
      const rel = fromToday(d);
      box.append(ui.el('span', /ago|yesterday/.test(rel) ? 'rel past' : 'rel', rel));
    }
    return box.childNodes.length ? box : null;
  }

  /* Only when nobody on the team has an open request, a lot, a listing or a
   * sale on it (the database counts them all): otherwise it says what is
   * there and offers Archive, which hides it for you only. */
  async function deleteEvent(ev) {
    const done = ev.teamTotal - ev.teamOpen;
    if (ev.teamOpen) {
      ctx.notice(ev.otherOwners.length ? `${ev.otherOwners.join(', ')} still has open requests here.` : 'Mark this event\'s open requests done (or delete them) first.', true);
      return;
    }
    if (!confirm(`Delete event [${ev.num}] ${ev.title} for the whole team?${done ? `\nIts ${U.plural(done, 'done request')} will be deleted too.` : ''}`)) return;
    try {
      const res = await ui.send('forgetEvent', { key: ev.key });
      if (res && res.deleted === false) inUse = { key: ev.key, text: SK.events.inUseText(res) };
      else ctx.notice('Event deleted.');
    } catch (e) {
      ctx.notice(e.message, true);
    }
    menuFor = null;
    refresh(true);
  }

  /* Open New event in the Add box, filled (a draft from SK.events.draftFromViagogo) */
  function openNewEvent(draft) {
    if (draft && !draft.venueId && draft.venueName) {
      draft.newVenue = { name: draft.venueName, city: draft.venueCity || '', country: '', tz: SK.events.DEFAULT_TZ, kind: 'other', capacity: '', aliases: '', notes: '' };
    }
    if (draft) ctx.newEventDraft = draft;
    addTab = 'event';
    local.set('sk.addTab', addTab);
    $('addBox').open = true;
    renderAdd();
    $('addBox').scrollIntoView({ block: 'start' });
  }

  /* Make this an event: a group of listings whose viagogo event no event has */
  function makeEvent(items) {
    const first = items.find(l => l.title) || items[0] || {};
    const vg = (items.find(l => l.vgEventId) || {}).vgEventId || '';
    openNewEvent(SK.events.draftFromViagogo({ name: first.title, when: first.when, venue: first.venue, vgEventId: vg }, ctx.state.venues || []));
  }

  /* Add: a request (on a ticket-site event), or a new event with no ticket site */
  function renderAdd() {
    const box = $('addForm');
    box.textContent = '';
    box.append(ui.segmented([{ value: 'request', label: 'Request' }, { value: 'event', label: 'New event' }], addTab,
      v => { addTab = v; local.set('sk.addTab', v); renderAdd(); }));
    if (addTab === 'event') {
      const draft = ctx.newEventDraft || (ctx.newEventDraft = SK.events.formOf(null));
      box.append(ui.eventForm(ctx, {
        draft,
        onSaved: () => { ctx.newEventDraft = null; mainView = 'events'; local.set('sk.mainView', mainView); },
        onCancel: () => { ctx.newEventDraft = null; renderAdd(); }
      }));
      return;
    }
    box.append(ui.addForm(ctx, { withTrack: true }));
  }

  /* ---------------- settings ---------------------------------------- */

  async function save(changes) {
    try {
      await ui.send('saveSettings', { changes });
      ctx.notice('Saved.');
    } catch (e) {
      ctx.notice(e.message, true);
    }
  }

  /* ---------------- viagogo last sales ------------------------------ *
   * The last-sales scan: is it running, what did it ask last and when, what
   * comes next, viagogo's bot checks (when, what was being asked, when the
   * stop ends), and the team's list of events — each with when it was asked
   * last, what came back, when its next turn should come, its own interval,
   * Get last sale now, and leaving it out. Events can be added by link or
   * number, for research. */
  let lsAdd = '';
  const lsAt = ts => `${U.fmtAt(ts)} (${U.ago(ts)})`;
  const lsNext = ts => `${U.fmtAt(ts)} (${U.until(ts)})`;

  function lastSalesSummary(x, s) {
    if (!s.lastSaleScanMin) return '· off';
    if (x.blockedUntil) return `· bot check, stopped until ${U.fmtClock(x.blockedUntil)}`;
    if (x.pausedUntil) return `· paused until ${U.fmtClock(x.pausedUntil)}`;
    const n = (x.list || []).filter(e => e.on).length;
    return `· ${U.plural(n, 'event')}`;
  }

  /* ---------------- scheduled listing scans (docs/plans/listing-scans.md) ----
   * The worker's status (bg/listscan.js status): asked after each refresh,
   * kept here; the event lines and the Listing scans box draw from it. */
  let lsStatus = null;
  let lsEventsSig = '';
  let lsPick = null;          // the event whose Pick sectors box is open: { key, codes: Set }
  const LS = () => SK.listScan;
  const MKT = { viagogo: 'viagogo', stubhub: 'StubHub' };

  async function loadListScan() {
    let s = null;
    try { s = await ui.send('listScanStatus', {}); } catch (e) { s = null; }
    lsStatus = s;
    if (!ctx.state || !ctx.state.auth.signedIn) return;
    renderListScan();
    const sig = JSON.stringify((s && s.events) || {});
    if (sig !== lsEventsSig) {
      lsEventsSig = sig;
      if (!ui.typingIn(document)) renderMain();
    }
  }

  /* the event's viagogo and StubHub pages: only those are scanned */
  const lsPages = ev => SK.events.vgIdsOf(ev).length + SK.events.shIdsOf(ev).length;

  /* "listings every hour · sectors with listings", "listings: scan once by
   * hand to start" (D35), "listings off"; with a picked PC (docs/plans/
   * scan-devices.md P22) "… · on Home laptop", or, while it can't scan,
   * "… · Home laptop offline since 14:02 · team PCs scanning" */
  function lsLine(ev) {
    if (!lsPages(ev)) return null;
    const x = lsStatus && lsStatus.events && lsStatus.events[ev.key];
    const setting = ev.listScan || { scope: 'all', codes: [], every: null };
    const every = x ? x.every : ev.listScanEvery;
    const own = setting.every !== null;
    const pc = every && x && x.pc && x.pc.text ? x.pc : null;
    const text = (!every ? 'listings off'
      : x && x.state === 'first' ? 'listings: scan once by hand to start'
      : `listings ${LS().everyText(every)} · ${lsScopeText(setting).toLowerCase()}`) + (pc ? ` · ${pc.text}` : '');
    const span = ui.el('span', 'auto ls' + (own || setting.scope !== 'all' || pc ? ' own' : '') + (pc && pc.mode === 'takeover' ? ' warn' : ''), text);
    span.title = x && x.state === 'first'
      ? 'Its scheduled listing scans start once someone scans its viagogo or StubHub page by hand (the drawer\'s Scan) — click to change how often and what'
      : `Scheduled listing scans of its viagogo and StubHub pages (shared with the team)${x && x.nextAt ? ` · next ${U.until(x.nextAt)}` : x && x.state === 'due' ? ' · due now' : ''} — click to change`;
    span.addEventListener('click', () => { menuFor = ev.key; render(); });
    return span;
  }

  function lsScopeText(setting) {
    if (setting.scope === 'picked') return `Picked sectors (${setting.codes.length})`;
    return LS().SCOPE_LABELS[setting.scope] || 'Everything';
  }

  /* the ⋯ menu's two selects: how often, and what */
  function lsMenu(ev) {
    if (!lsPages(ev)) return [];
    const st = ctx.state;
    const setting = ev.listScan || { scope: 'all', codes: [], every: null };
    const team = LS().teamMinutes(st.settings);
    const every = ui.el('select', 'auto-select');
    every.title = 'How often its viagogo and StubHub pages are scanned and stored, by one PC of the team in a background tab (shared with the team)';
    const hours = m => (m === 60 ? 'every hour' : `every ${m / 60} h`);
    const choices = [['', `Listing scans: team default (${team ? hours(team) : 'off'})`], ['0', 'Listing scans: off']]
      .concat(LS().EVERY_CHOICES.filter(Boolean).map(m => [String(m), `Listing scans: ${hours(m)}`]));
    const cur = setting.every === null ? '' : String(setting.every);
    for (const [value, label] of choices) {
      const o = ui.el('option', null, label);
      o.value = value;
      o.selected = value === cur;
      every.append(o);
    }
    every.addEventListener('change', () => lsSave(ev, { every: every.value === '' ? null : Number(every.value) }));
    const scope = ui.el('select', 'auto-select');
    scope.title = 'What its scheduled listing scans cover (shared with the team)';
    for (const k of LS().SCOPES) {
      const o = ui.el('option', null, `Scan scope: ${k === 'picked' ? (setting.scope === 'picked' ? lsScopeText(setting) : 'Pick sectors…') : LS().SCOPE_LABELS[k]}`);
      o.value = k;
      o.selected = k === setting.scope;
      scope.append(o);
    }
    scope.addEventListener('change', () => {
      if (scope.value === 'picked') return lsOpenPick(ev);
      lsPick = null;
      lsSave(ev, { scope: scope.value });
    });
    const out = [every, scope];
    if (setting.scope === 'picked') out.push(ui.button('Sectors…', 'mini', () => lsOpenPick(ev), 'Change the picked sectors'));
    out.push(ui.scanPcSelect({ pcs: lsPcs(ev.scanDevice), value: ev.scanDevice || '', onChange: id => lsSetPc(ev, id) }));
    return out;
  }

  /* ---------------- Price watch (docs/plans/price-watch.md §3) -------
   * Yours only: the worker's status (bg/pricewatch.js status) comes with
   * the state as st.priceWatch. */
  const PWC = () => SK.pricewatch;
  const pwOf = ev => ((ctx.state.priceWatch && ctx.state.priceWatch.events) || {})[ev.key] || null;
  const pwOwnEvery = ev => {
    const n = ((ev.features && ev.features.numbers) || {}).priceWatchMin;
    return n ? Number(n) : null;
  };
  const pwTicked = ev => !!(ev.features && ev.features.mine && ev.features.mine.priceWatch && ev.features.mine.priceWatch.ticked);

  /* "Price watch · 3 listings in E106, N105 · on Home laptop · next 14:15",
   * or "Updating listing 14000000001 to $119…" while its job runs */
  function pwLine(ev) {
    const x = pwOf(ev);
    if (!x) return null;
    const job = ((ctx.state.priceWatch && ctx.state.priceWatch.jobs) || [])
      .find(j => j.event_key === ev.key && (j.status === 'running' || j.status === 'queued'));
    const text = job
      ? `${job.status === 'running' ? 'Updating' : 'Update asked:'} listing ${job.listing_id} to ${PWC().cash(Number(job.to_price), job.currency)}…`
      : x.line;
    const span = ui.el('span', 'auto pw' + (x.own ? ' own' : '') + (x.state === 'waiting' ? ' warn' : ''), text);
    span.title = `${x.text ? x.text[0].toUpperCase() + x.text.slice(1) + ' · ' : ''}Price watch (yours): your viagogo listings here against the cheapest competitors in their section — click to change`;
    span.addEventListener('click', () => { menuFor = ev.key; render(); });
    return span;
  }

  /* the ⋯ menu's Price watch select: viagogo events only */
  function pwMenu(ev) {
    if (!SK.events.vgIdsOf(ev).length) return [];
    const yours = PWC().settingsOf(ctx.state.settings).everyMin;
    return [ui.priceWatchSelect({ on: pwTicked(ev), every: pwOwnEvery(ev), yours, onChange: c => pwSet(ev, c) })];
  }

  async function pwSet(ev, c) {
    try {
      await ui.send('setPriceWatch', { eventKey: ev.key, on: c.on, every: c.every });
      const pw = ctx.state.priceWatch || {};
      ctx.notice(!c.on ? 'Price watch off for this event.'
        : !pw.device ? 'Price watch on. Pick your price watch PC in Settings → Price watch to start it.'
          : `Price watch on: ${pw.device.name} compares your listings here every ${c.every || PWC().settingsOf(ctx.state.settings).everyMin} min.`);
    } catch (e) {
      ctx.notice(e.message, true);
    }
    await refresh(true);
  }

  /* Features' "Settings → Price watch": the settings, open at that group */
  function openPriceWatchSettings() {
    const box = $('settingsBox');
    if (box) box.open = true;
    render();
    const g = document.querySelector('[data-group="pricewatch"]');
    if (g) g.scrollIntoView({ block: 'start' });
  }

  /* Settings → Price watch (yours): the PC (only your own), every, gap, max drop */
  function priceWatchGroup(st, s) {
    const pw = PWC().settingsOf(s);
    const status = st.priceWatch || {};
    const g = group('Price watch', 'pricewatch', 'Yours only. Turn it on per event (⋯ on the event, the drawer, or the app).');
    g.dataset.group = 'pricewatch';
    const pcSel = ui.el('select');
    const add = (value, label) => { const o = ui.el('option', null, label); o.value = value; o.selected = value === pw.device; pcSel.append(o); };
    add('', 'none (price watch stops)');
    const pcs = status.pcs || [];
    for (const pc of pcs) add(pc.id, pc.label);
    if (pw.device && !pcs.some(pc => pc.id === pw.device)) add(pw.device, 'a PC no longer on the list');
    pcSel.title = 'The PC that watches your events and changes a price when you press Update: one of your own, signed in to viagogo, left on';
    pcSel.addEventListener('change', () => save({ priceWatch: { device: pcSel.value } }));
    const every = ui.el('select');
    for (const m of PWC().EVERY_CHOICES) {
      const o = ui.el('option', null, `every ${m} min`);
      o.value = String(m);
      o.selected = m === pw.everyMin;
      every.append(o);
    }
    every.title = 'How often each watched event is compared, unless the event has its own';
    every.addEventListener('change', () => save({ priceWatch: { everyMin: Number(every.value) } }));
    const gap = ui.decimalInput(ui.numberInput(pw.gap, 0, v => { const n = Number(v); if (v !== '' && n > 0) save({ priceWatch: { gap: Math.min(50, n) } }); }));
    gap.title = 'How far below the competitor\'s shown price the suggested price should show (in the listing\'s currency)';
    const drop = ui.el('input');
    drop.type = 'number';
    drop.min = '1';
    drop.max = '25';
    drop.step = '1';
    drop.value = String(Math.round(pw.maxDrop * 100));
    drop.title = 'The most one Update price may lower a listing (1–25%). A bigger drop gets no Update button: change it by hand';
    drop.addEventListener('change', () => {
      const n = Math.round(Number(drop.value));
      if (drop.value !== '' && Number.isFinite(n)) save({ priceWatch: { maxDrop: Math.min(25, Math.max(1, n)) / 100 } });
    });
    const grid = ui.el('div', 'form');
    grid.append(ui.labelled('Price watch PC', pcSel), ui.labelled('Every', every), ui.labelled('Gap', gap), ui.labelled('Max drop per update %', drop));
    g.append(grid);
    const d = status.device;
    g.append(ui.el('p', 'note', !pw.device
      ? 'No price watch PC: nothing is watched. Pick one of your PCs that stays on and signed in to viagogo.'
      : `${d ? d.name : 'That PC'} ${status.here ? 'is this PC' : d && d.online ? 'is online' : `is offline${d && d.since ? ` since ${U.fmtClock(d.since)}` : ''}`}. `
        + 'Each round it reads your listings on My listings, then the event\'s page filtered on their sections, in a background tab (one scan at a time, like listing scans). '
        + 'When a competitor shows cheaper in your section you get Competitor ahead, with Update to $… : that changes only that listing\'s price, after checking it is still the one the alert was about.'));
    return g;
  }

  /* Settings → Sync listings (yours): the PC the app's Sync listings button
   * asks to read your viagogo listings (core/listingsync.js); none = your
   * Price watch PC */
  function listingSyncGroup(st) {
    const ls = st.listingSync || {};
    const device = (ls.settings && ls.settings.device) || '';
    const g = group('Sync listings (from the app)', null, 'Yours only. The app\'s Sync listings button asks this PC to read all your viagogo listings now.');
    g.dataset.group = 'listingsync';
    const sel = ui.el('select');
    const add = (value, label) => { const o = ui.el('option', null, label); o.value = value; o.selected = value === device; sel.append(o); };
    add('', 'your Price watch PC');
    const pcs = (st.priceWatch && st.priceWatch.pcs) || [];
    for (const pc of pcs) add(pc.id, pc.label);
    if (device && !pcs.some(pc => pc.id === device)) add(device, 'a PC no longer on the list');
    sel.title = 'One of your own PCs that stays on and is signed in to viagogo';
    sel.addEventListener('change', () => save({ listingSync: { device: sel.value } }));
    const grid = ui.el('div', 'form');
    grid.append(ui.labelled('Listings sync PC', sel));
    g.append(grid);
    const pc = ls.pc;
    const where = !pc ? 'No PC is set, here or for Price watch: the button cannot sync.'
      : `It goes to ${pc.name}${ls.here ? ' (this PC)' : ''}${pc.from === 'priceWatch' ? ', your Price watch PC' : ''}, `
        + `${ls.here || pc.online ? 'online now' : `offline${pc.since ? ` since ${U.fmtClock(pc.since)}` : ''}: a press fails at once`}.`;
    g.append(ui.el('p', 'note', `${where} You get a push when it starts and when it ends (through mute and quiet hours), and the end in Inbox.${ls.last ? ` Last: ${ls.last}.` : ''}`));
    return g;
  }

  /* the PCs that can be picked to scan an event (P5), with what they can do now (P6) */
  function lsPcs(value) {
    return LS().pickable(ctx.state.devices || [], Date.now(), value || '')
      .map(d => ({ id: d.id, label: LS().pickLabel(d, d.owner), thisPc: !!d.thisPc }));
  }

  async function lsSetPc(ev, id) {
    try {
      const r = await ui.send('setEventScanDevice', { key: ev.key, deviceId: id });
      const d = r.device ? (ctx.state.devices || []).find(x => x.id === r.device) : null;
      ctx.notice(!r.device
        ? "Scheduled listing scans of this event are back with the team's PCs."
        : `Scheduled listing scans of this event now run on ${d ? d.name : 'that PC'}${d && d.scanWhy ? `. It ${LS().PC_WHY[d.scanWhy]}, so the team's PCs scan it until that changes` : ''}.`);
    } catch (e) {
      ctx.notice(e.message, true);
    }
    await refresh(true);
  }

  /* Pick sectors…: the box under the event, its own picks or else the ones the team lists in */
  function lsOpenPick(ev) {
    const st = ctx.state;
    const own = ev.listScan || {};
    const listed = new Set(['viagogo', 'stubhub'].flatMap(mk => LS().listedSectors(ev, st.scopePrices || [], mk).codes));
    lsPick = { key: ev.key, codes: new Set(own.scope === 'picked' && (own.codes || []).length ? own.codes : [...listed]) };
    menuFor = null;
    render();
  }

  function lsPickBox(ev) {
    const st = ctx.state;
    const box = ui.el('div', 'ls-pick');
    const close = () => { lsPick = null; render(); };
    if (!(ev.sectors || []).length) {
      box.append(ui.el('p', 'note', 'This event has no sectors yet, so none can be picked.'), ui.button('Close', 'mini ghost', close));
      return box;
    }
    box.append(ui.el('div', 'ls-pick-head', 'The sectors its scheduled listing scans cover'));
    const count = ui.el('span', 'note');
    const said = () => { count.textContent = lsPick.codes.size ? `${U.plural(lsPick.codes.size, 'sector')}: ${SK.names.codesText([...lsPick.codes])}` : 'none picked'; };
    const venue = (st.venues || []).find(v => v.id === ev.venueId) || null;
    box.append(ui.sectorChecklist({ sectors: ev.sectors, stands: LS().standsOf(ev, venue), picked: lsPick.codes, cls: 'sector-checklist', onChange: said }));
    said();
    const save = ui.button('Save', 'mini primary', () => ui.busy(save, async () => {
      if (!lsPick.codes.size) throw new Error('Pick at least one sector.');
      await lsSave(ev, { scope: 'picked', codes: [...lsPick.codes] }, true);
      lsPick = null;
    }, ctx));
    const foot = ui.el('div', 'row');
    foot.append(count, ui.el('span', 'spacer'), save, ui.button('Cancel', 'mini ghost', close));
    box.append(foot);
    return box;
  }

  async function lsSave(ev, change, throwIt) {
    try {
      const s = await ui.send('setEventListScan', { key: ev.key, change });
      const every = s && s.every !== null && s.every !== undefined ? s.every : LS().teamMinutes(ctx.state.settings);
      ctx.notice(!every
        ? 'Listing scans of this event are off.'
        : `Listing scans of this event: ${lsScopeText(s || { scope: 'all', codes: [] })}, ${LS().everyText(every)}.`);
    } catch (e) {
      if (throwIt) throw e;
      ctx.notice(e.message, true);
    }
    await refresh(true);
  }

  /* the Listing scans box: who scans, what is due, what happened (like last sales) */
  function renderListScan() {
    const st = ctx.state;
    const box = $('listScan');
    box.textContent = '';
    const x = lsStatus;
    const team = LS().teamMinutes(st.settings);
    if (!x) {
      $('listScanSum').textContent = '';
      box.append(ui.el('p', 'note', 'Asking the service worker…'));
      return;
    }
    const sh = st.stubhub || {};
    const markets = ['viagogo'].concat(sh.on ? ['stubhub'] : []);
    const paused = markets.filter(mk => x.sites[mk] && x.sites[mk].blockedUntil);
    $('listScanSum').textContent = !x.on ? 'off'
      : paused.length ? 'paused'
      : x.job ? 'scanning now' : (team ? LS().everyText(team) : 'events of their own');

    const wrap = ui.el('div', 'ls-scan');
    const card = ui.el('div', 'ls-card' + (paused.length ? ' warn' : ''));
    const line = (label, text, cls) => {
      const p = ui.el('p', 'ls-line' + (cls ? ' ' + cls : ''));
      p.append(ui.el('b', null, label), document.createTextNode(' ' + text));
      card.append(p);
    };
    const anyOwn = Object.values(x.events || {}).some(e => e.own && e.every);
    if (!team && !anyOwn) {
      line('Scans:', 'off for the team (Settings → Scanning), and no event has its own interval.');
    } else if (!x.here.viagogo && !x.here.stubhub) {
      line('Scans:', `${team ? `each event ${LS().everyText(team)} unless it has its own` : 'only events with their own interval'} · this PC does not take part (Settings → On-site panels). Another PC of the team may.`);
    } else {
      line('Scans:', `${team ? `each event ${LS().everyText(team)} unless it has its own` : 'only events with their own interval'}, one at a time per site, in a background tab of the last window (a minimized window when none is open). Only pages someone scanned once by hand. An event with a picked PC is scanned by that PC while it can.`);
    }
    for (const mk of markets) {
      const s = x.sites[mk];
      if (!s) continue;
      const who = !s.here ? 'not on this PC'
        : s.holder ? `${s.holder} scans them`
        : s.blockedUntil ? `paused until ${lsNext(s.blockedUntil)} (its robot check)`
        : 'this PC scans them';
      const due = s.here && !s.holder ? ` · ${U.plural(s.due, 'page')} due${s.behindMs > 60000 ? `, the oldest ${U.since(Date.now() - s.behindMs)} late` : ''}${s.next ? ` · next: ${s.next.title || s.next.id}` : ''}` : '';
      line(`${MKT[mk]}:`, who + due, s.blockedUntil ? 'warn' : '');
    }
    /* the picked PCs (docs/plans/scan-devices.md P22): how many events each
     * runs, and the events the team's PCs scan for one that can't */
    const picks = Object.entries(x.events || {}).filter(([, e]) => e.pc && e.every);
    if (picks.length) {
      const evName = key => { const e = (st.events || []).find(v => v.key === key); return e ? `#${e.num} ${e.title}` : key; };
      const byPc = new Map();
      for (const [, e] of picks) {
        const name = e.pc.name || 'a PC no longer on the list';
        byPc.set(name, (byPc.get(name) || 0) + 1);
      }
      line('Picked PCs:', [...byPc].map(([name, n]) => `${name} (${U.plural(n, 'event')})`).join(' · '));
      const me = (st.devices || []).find(d => d.thisPc);
      const mine = me ? picks.filter(([, e]) => e.pc.deviceId === me.id).length : 0;
      if (mine && !x.here.viagogo && !x.here.stubhub) line('This PC:', `picked for ${U.plural(mine, 'event')}, but it doesn't take part in scheduled listing scans (Settings → On-site panels), so the team's PCs scan them.`, 'warn');
      for (const [key, e] of picks.filter(([, p]) => p.pc.mode === 'takeover')) line(`${evName(key)}:`, e.pc.text, 'warn');
    }
    if (x.job) line('Now:', `${x.job.title || x.job.id} on ${MKT[x.job.market] || x.job.market} · ${U.plural(x.job.rows || 0, 'listing')} loaded · started ${U.ago(x.job.startedAt)}`);
    if (x.waiting) line('Waiting:', `${x.waiting.why} (since ${U.ago(x.waiting.at)}).`, 'warn');
    wrap.append(card);

    /* the robot checks: start again by hand, once the site opens normally */
    for (const mk of paused) {
      const b = ui.el('div', 'ls-card bad');
      b.append(ui.el('p', 'ls-line', `${MKT[mk]} showed its robot check: this PC's scheduled ${MKT[mk]} scans wait until ${U.fmtAt(x.sites[mk].blockedUntil)}. They start again by themselves then. To start sooner, open ${MKT[mk]} in a tab, pass its check there as you normally would, then press Start again now. Seat Tracker never answers the check for you.`));
      const row = ui.el('div', 'row');
      row.append(ui.button('Start again now', 'mini primary', async () => {
        await ui.send(mk === 'stubhub' ? 'shUnblock' : 'vgUnblock').catch(() => {});
        await refresh(true);
      }, `Only once ${MKT[mk]} pages open normally in this browser again`));
      b.append(row);
      wrap.append(b);
    }

    /* this PC's last tries */
    if ((x.recent || []).length) {
      const det = ui.el('details', 'set-log');
      det.append(ui.el('summary', null, `This PC's last scans (${x.recent.length})`));
      for (const r of x.recent) det.append(ui.el('div', 'detail', `${U.fmtClock(r.at)} · ${r.title || r.id} (${MKT[r.market] || r.market}) — ${lsResult(r)}`));
      wrap.append(det);
    }
    box.append(wrap);
  }

  /* one try, in words */
  function lsResult(r) {
    const how = r.filtered ? 'filtered'
      : r.kind && r.kind !== 'all' && r.problem ? `loaded everything: ${LS().NO_FILTER[r.problem] || r.problem}` : '';
    const n = r.kept !== null && r.kept !== undefined && r.kind && r.kind !== 'all' ? r.kept : r.listings;
    if (r.result === 'stored') return `stored ${U.plural(n || 0, 'listing')}${how ? ` (${how})` : ''}`;
    if (r.result === 'not-stored') return `read ${U.plural(n || 0, 'listing')}, not stored${r.why ? `: ${r.why}` : ''}`;
    if (r.result === 'skipped') return `skipped: ${LS().WHY[r.why] || r.why || 'nothing in scope'}`;
    return `failed${r.why ? `: ${r.why}` : ''}`;
  }

  function renderLastSales() {
    const st = ctx.state;
    const x = st.lastSaleScan || {};
    const box = $('lastSales');
    box.textContent = '';
    $('lastSalesSum').textContent = lastSalesSummary(x, st.settings);
    box.append(lastSaleScanNote(st, st.settings));
  }

  function lastSaleScanNote(st, s) {
    const L = SK.lastSales;
    const W = SK.lastSaleWatchUI;
    const x = st.lastSaleScan || {};
    const wrap = ui.el('div', 'ls-scan');

    /* how often, and this PC */
    const form = ui.el('div', 'form');
    /* the team's interval: Off, or one of the per-event choices (a value typed
     * before the list stays on it) */
    const every = ui.el('select');
    const cur = Number(s.lastSaleScanMin) || 0;
    const mins = L.EVENT_EVERY.includes(cur) || !cur ? L.EVENT_EVERY : [...L.EVENT_EVERY, cur].sort((a, b) => a - b);
    const optEvery = (v, label) => { const o = ui.el('option', null, label); o.value = String(v); if (v === cur) o.selected = true; every.append(o); };
    optEvery(0, 'Off');
    for (const n of mins) optEvery(n, n < 60 ? `${n} min` : n % 60 ? `${n} min` : `${n / 60} h`);
    every.title = 'How often each event is asked about, for the team, unless the event has its own';
    every.addEventListener('change', () => save({ lastSaleScanMin: Number(every.value) }));
    form.append(ui.labelled('Each event every (team)', every));
    wrap.append(form);
    wrap.append(ui.checkbox('This PC may ask viagogo for those last sales (needs viagogo signed in here)', s.lastSaleScan, v => save({ lastSaleScan: v })));
    if (!s.lastSaleScanMin) {
      wrap.append(ui.el('p', 'note', 'Off for the team. Pick how often each event is asked about (5 min to 4 h) to turn it on. Get last sale now still works on each event.'));
      return wrap;
    }

    /* the state of it, in three lines: running or not, last request, next request */
    const card = ui.el('div', 'ls-card' + (x.blockedUntil || x.pausedUntil ? ' warn' : ''));
    const line = (label, text, cls) => {
      const p = ui.el('p', 'ls-line' + (cls ? ' ' + cls : ''));
      p.append(ui.el('b', null, label), document.createTextNode(' ' + text));
      card.append(p);
    };
    const on = (x.list || []).filter(e => e.on);
    const where = !s.lastSaleScan ? 'Not on this PC (its box above is off)'
      : x.holder ? `${x.holder} does the asking`
      : x.blockedUntil ? 'Stopped by viagogo\'s bot check'
      : x.pausedUntil ? `Paused: ${x.pausedWhy}`
      : 'Running on this PC';
    line('Scan:', `${where} · ${U.plural(on.length, 'event')}, each every ${x.every} min unless it has its own · about ${x.perHour || 0} requests an hour, one every 45–75 s${x.slowUntil ? ' (half speed after the bot check)' : ''}. No tab, no window, no notifications.`);
    const last = x.last;
    if (last && last.at) {
      line('Last request:', `${lsAt(last.at)} · ${last.title || `event ${last.vgEventId}`} — ${L.RESULT_TEXT[last.result] || last.result}${last.why ? ` (${last.why})` : ''}${last.by && last.by !== 'scan' ? `, ${L.BY_TEXT[last.by]}` : ''}`);
    } else {
      line('Last request:', 'none yet on this PC.');
    }
    if (x.asking) {
      const queue = on.filter(e => e.etaAt).sort((a, b) => a.etaAt - b.etaAt);
      const first = queue[0];
      line('Next request:', first ? `about ${lsNext(first.etaAt)} · ${first.title || `event ${first.vgEventId}`}` : 'nothing is due.');
    } else if (x.holder) {
      line('Next request:', `on ${x.holder}; this PC does not know its timing.`);
    }
    if (x.pausedUntil) line('Paused until', `${lsNext(x.pausedUntil)}: ${x.pausedWhy}.`, 'warn');
    if (x.slowUntil && !x.blockedUntil) line('Half speed until', `${U.fmtAt(x.slowUntil)}: a day after viagogo's last bot check.`);
    wrap.append(card);
    if (x.pausedUntil) {
      wrap.append(ui.button('Start again now', 'mini', async () => {
        await ui.send('lastSaleScanResume').catch(() => {});
        refresh(true);
      }, 'Once viagogo is signed in in this browser'));
    }

    /* the bot check: when, what, until when, and what to do about it */
    if (x.blockedUntil) {
      const b = ui.el('div', 'ls-card bad');
      b.append(ui.el('p', 'ls-line', W ? W.blockText(x) : `viagogo showed its bot check. Stopped until ${U.fmtAt(x.blockedUntil)}.`));
      b.append(ui.el('p', 'ls-line', 'It starts again by itself then. To start sooner: open viagogo in a tab; if it shows its check ("press and hold", a puzzle), pass it there as you normally would, then press Start again now. Seat Tracker never answers the check for you.'));
      const row = ui.el('div', 'row');
      const id = x.block && x.block.vgEventId;
      row.append(ui.button('Open viagogo', 'mini', () => chrome.tabs.create({ url: id ? L.sellUrl(id) : 'https://www.viagogo.com/ww/' }),
        id ? 'Opens the sell page of the event that was being asked about' : 'Opens viagogo'));
      row.append(ui.button('Start again now', 'mini primary', async () => {
        await ui.send('vgUnblock').catch(() => {});
        refresh(true);
      }, 'Only once viagogo pages open normally in this browser again'));
      b.append(row);
      wrap.append(b);
    }
    const blocks = x.blocks || [];
    if (blocks.length) {
      const det = ui.el('details', 'set-log ls-blocks');
      det.append(ui.el('summary', null, `viagogo's bot checks on this PC (${blocks.length})`));
      for (const k of blocks) {
        const what = [k.by ? L.BY_TEXT[k.by] || k.by : '', k.title ? `asking about ${k.title}` : '', k.why].filter(Boolean).join(', ');
        const end = k.endedAt ? (k.ended === 'hand' ? `started again by hand at ${U.fmtAt(k.endedAt)}` : `ended by itself at ${U.fmtAt(k.endedAt)}`)
          : `stopped until ${U.fmtAt(k.until)}`;
        det.append(ui.el('div', 'detail', `${U.fmtAt(k.at)} · ${what || 'cause not kept'} · ${end}`));
      }
      wrap.append(det);
    }

    const change = async (id, c, btn) => {
      if (btn) btn.disabled = true;
      try { ctx.state.lastSaleScan = await ui.send('setLastSaleEvent', { vgEventId: id, change: c }); }
      catch (e) { ctx.notice(e.message, true); }
      refresh(true);
    };
    const getNow = async (e, btn) => {
      btn.disabled = true;
      btn.textContent = '…';
      try {
        const r = (await ui.send('lastSaleCheckNow', { vgEventId: e.vgEventId, title: e.title, when: e.when, by: 'hand' })) || { kind: 'error' };
        const text = W ? W.answerText(r) : r.kind;
        ctx.notice(`${e.title || e.vgEventId}: ${text}`, !['sale', 'same', 'none'].includes(r.kind));
      } catch (err) { ctx.notice(err.message, true); }
      refresh(true);
    };

    /* the events, the next turn first */
    const off = (x.list || []).filter(e => !e.on);
    const sorted = on.slice().sort((a, b) => (a.etaAt || Infinity) - (b.etaAt || Infinity) || (a.title || '').localeCompare(b.title || ''));
    wrap.append(ui.el('div', 'set-title ls-head', `Scanned · ${on.length}${x.asking ? ' · next turn first' : ''}`));
    if (!on.length) wrap.append(ui.el('p', 'note', 'No event yet. Events your team lists on join by themselves; add any other below.'));
    const table = ui.el('div', 'ls-list');
    for (const e of sorted.concat(off)) {
      const row = ui.el('div', 'ls-row' + (e.on ? '' : ' off'));
      const main = ui.el('div', 'ls-main');
      main.append(ui.el('b', null, e.title || `viagogo event ${e.vgEventId}`));
      main.append(ui.el('span', 'ls-sub', [e.when, L.SOURCE_TEXT[e.source] || e.source, e.on ? `every ${e.every} min${e.ownEvery ? '' : ' (team)'}` : 'left out',
        e.sales ? U.plural(e.sales, 'sale') + ' saved' : ''].filter(Boolean).join(' · ')));
      main.append(ui.el('span', 'ls-sub', e.lastAt
        ? `Last: ${lsAt(e.lastAt)}${e.lastResult ? ` — ${L.RESULT_TEXT[e.lastResult] || e.lastResult}` : ''}${e.lastBy && e.lastBy !== 'scan' ? `, ${L.BY_TEXT[e.lastBy] || e.lastBy}` : ''}`
        : 'Last: not asked yet'));
      if (e.on) {
        const next = e.skipUntil ? `set aside until ${U.fmtAt(e.skipUntil)} (no sell page twice)`
          : x.holder ? `on ${x.holder}`
          : !x.asking ? 'not on this PC'
          : e.etaAt ? `about ${lsNext(e.etaAt)}` : '—';
        main.append(ui.el('span', 'ls-sub', `Next: ${next}`));
      }
      row.append(main);
      const ctl = ui.el('div', 'ls-ctl');
      row.append(ctl);
      const now = ui.button('Get now', 'mini', function () { getNow(e, this); }, 'Get last sale now: ask viagogo about this event at once — saved if it is new, skipped if it is the one already saved');
      if (x.blockedUntil) now.disabled = true;
      if (e.on) {
        const sel = ui.el('select');
        const opt = (v, label) => { const o = ui.el('option', null, label); o.value = v; if (String(e.ownEvery || '') === v) o.selected = true; sel.append(o); };
        opt('', `${x.every} min (team)`);
        for (const n of L.EVENT_EVERY) opt(String(n), n < 60 ? `${n} min` : `${n / 60} h`);
        sel.title = 'How often this event is asked about';
        sel.addEventListener('change', () => change(e.vgEventId, { every: sel.value ? Number(sel.value) : null }, sel));
        ctl.append(sel, now);
        ctl.append(ui.button('✕', 'ghost icon', function () { change(e.vgEventId, { on: false }, this); },
          e.source === 'added' ? 'Remove from the scan' : 'Leave out of the scan (' + (L.SOURCE_TEXT[e.source] || 'the team lists on it') + ', so it would join by itself)'));
      } else {
        ctl.append(now, ui.button('Scan again', 'mini', function () { change(e.vgEventId, { on: true }, this); }));
      }
      table.append(row);
    }
    wrap.append(table);

    /* add one by hand */
    const add = ui.el('div', 'ls-add');
    const input = ui.textInput(lsAdd, v => { lsAdd = v; }, 'viagogo event link or number');
    const go = ui.button('Add', 'mini primary', async function () {
      const id = L.eventIdFrom(input.value);
      if (!id) { ctx.notice('Paste a viagogo event link (…/E-161613530) or its number.', true); return; }
      lsAdd = '';
      await change(id, { on: true }, this);
    }, 'Ask viagogo about this event too, for research: its name shows once its first sale is saved');
    input.addEventListener('input', () => { lsAdd = input.value; });
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter') go.click(); });
    add.append(input, go);
    wrap.append(add);
    wrap.append(ui.el('p', 'note', 'Tip: on the event\'s viagogo page, the drawer\'s Last sales tab adds it with its name and date, and has Get last sale now. Next turns are a guess: the gaps between requests are random. A sell page you open asks once by itself when no "just sold" toast shows.'));
    return wrap;
  }

  function group(title, helpKey, note) {
    const g = ui.el('div', 'set-group');
    const h = ui.el('div', 'set-head');
    h.append(ui.el('span', 'set-title', title), ui.el('span', 'spacer'));
    if (helpKey) h.append(ui.helpButton(helpKey, document.body));
    g.append(h);
    if (note) g.append(ui.el('p', 'note', note));
    return g;
  }

  function field(label, control) {
    const r = ui.el('div', 'set-row');
    r.append(ui.el('span', 'set-label', label), control);
    return r;
  }

  /* "HH:MM" on the 24-hour clock, always: a browser's own time picker shows
   * AM/PM in some languages (2026-12-11). Read by SK.util.readHM: "7:05",
   * "705" and "7.05" are saved as "07:05"; "7:5" is not a time. */
  function timeInput(value, onChange) {
    const i = ui.el('input', 'time');
    i.type = 'text';
    i.inputMode = 'numeric';
    i.maxLength = 5;
    i.placeholder = 'HH:MM';
    i.title = '24-hour clock, e.g. 23:00';
    i.value = value;
    i.addEventListener('change', () => {
      const hm = U.readHM(i.value);
      i.classList.toggle('bad', hm === null);
      if (hm === null) return;
      i.value = hm;
      onChange(hm);
    });
    return i;
  }

  /* who is on the team, what they list, and a message to their phones */
  function renderTeam() {
    const st = ctx.state;
    const box = $('team');
    box.textContent = '';
    const mates = (st.team || []).filter(x => !x.me);
    if (!mates.length) {
      box.append(ui.el('p', 'note', 'Nobody else has signed in yet. Add their email to the members list in supabase/schema.sql, then they sign in on their own PC.'));
      return;
    }

    /* every section the team is listed in, yours next to theirs */
    const rows = [];
    for (const t of st.teamPrices || []) {
      const ev = ui.eventOf(st, t.eventKey);
      if (!ev) continue;
      const mine = (st.listings || []).filter(l => l.eventKey === t.eventKey && SK.team.norm(l.section || l.code) === SK.team.norm(t.section));
      rows.push({ t, ev, mine });
    }
    rows.sort((a, b) => a.ev.num - b.ev.num || String(a.t.section).localeCompare(String(b.t.section), 'en', { numeric: true }));

    if (rows.length) {
      const list = ui.el('div', 'team-rows');
      for (const { t, ev, mine } of rows) {
        const row = ui.el('div', 'team-row');
        row.append(t.section ? ui.secEl('span', 'sec', t.section) : ui.el('span', 'sec', '?'));
        row.append(ui.el('span', 'muted', `[${ev.num}] ${ev.title}`));
        row.append(ui.el('span', 'spacer'));
        const one = ui.teamLine([t], { label: '' });
        if (mine.length) {
          const l = mine[0].money && mine[0].money.listing;
          if (l && l.price) one.prepend(ui.el('span', 'team-one mine-one', `You ${SK.profit.formatMoney(l.price, l.currency)}`));
        }
        row.append(one);
        list.append(row);
      }
      box.append(list);
    } else {
      box.append(ui.el('p', 'note', 'No teammate prices yet — they appear once someone opens their viagogo listings page with Seat Tracker on.'));
    }

    box.append(ui.el('div', 'set-sep'));
    box.append(ui.el('div', 'note', 'Send your teammates a message on their phone (and their PC). Their own notification switches, mute and quiet hours still apply.'));
    box.append(ui.messageBox(st, { placeholder: 'e.g. only our listings in E105 — raising to $120' }, ctx));
  }

  /* ---------------- updates ---------------------------------------- *
   * Seat Tracker comes from the Chrome Web Store, and Chrome keeps it up to
   * date. A member whose PC runs a new version from the Store can require it
   * here; every signed-in PC gets that with the next sync, fetches it from the
   * Store by itself and restarts (a copy loaded unpacked is told to install the
   * Store one). Each PC's version is listed, so you can see who is behind. */
  const upDraft = { note: '' };

  function openUpdates() {
    const d = $('updateBox');
    d.open = true;
    setTimeout(() => d.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30);
  }

  function renderUpdateBar() {
    const bar = $('updateBar');
    const u = ctx.state && ctx.state.update;
    bar.textContent = '';
    bar.hidden = !(ctx.state && ctx.state.auth.signedIn && u && u.pending);
    if (bar.hidden) return;
    bar.append(ui.el('span', 'txt', `Seat Tracker ${u.latest.version} is required (this PC has ${u.installed})`), ui.el('span', 'spacer'),
      u.fromStore ? ui.updateNowButton(ctx) : ui.button('Open the Store page', 'mini primary', () => chrome.tabs.create({ url: u.latest.url }), u.latest.url),
      ui.button('How', 'mini', openUpdates, 'The steps, in Updates below'));
  }

  function renderUpdate() {
    const st = ctx.state;
    const u = st.update || { installed: '?', latest: null, pending: false };
    const box = $('update');
    box.textContent = '';
    $('updateSum').textContent = u.pending ? `· ${u.latest.version} required` : `· ${u.installed}${u.latest ? ', up to date' : ''}`;

    /* this PC, what is required, and what to do */
    const card = ui.el('div', 'ls-card' + (u.pending ? ' warn' : ''));
    const line = (label, text) => {
      const p = ui.el('p', 'ls-line');
      p.append(ui.el('b', null, label), document.createTextNode(' ' + text));
      card.append(p);
    };
    line('This PC:', `Seat Tracker ${u.installed}, ${u.fromStore ? 'from the Chrome Web Store' : 'loaded unpacked (Chrome can\'t update this copy)'}.`
      + (u.ready ? ` ${u.ready} is downloaded: it restarts into it within a minute.` : ''));
    if (u.latest) {
      line('Required:', `${u.latest.version}${u.latest.by ? ` by ${u.latest.by}` : ''}, ${U.fmtAt(u.latest.at)} (${U.ago(u.latest.at)})${u.pending ? '' : ' — this PC has it'}.`);
      if (u.requiredFrom) line('Counts:', `${u.requiredFrom > Date.now() ? `from ${U.fmtAt(u.requiredFrom)} (${U.until(u.requiredFrom)})` : `since ${U.fmtAt(u.requiredFrom)}`}: a PC on an older version does nothing for the team until it installs it.`);
      if (u.latest.note) line('Note:', u.latest.note);
    } else {
      line('Required:', 'no version yet.');
    }
    const row = ui.el('div', 'row');
    if (u.fromStore) row.append(ui.updateNowButton(ctx, 'mini' + (u.pending ? ' primary' : '')));
    if (u.storeUrl) {
      row.append(ui.button('Open the Store page', 'mini' + (!u.fromStore && u.pending ? ' primary' : ''), () => chrome.tabs.create({ url: u.storeUrl }), u.storeUrl),
        ui.button('Copy link', 'mini', async function () {
          try { await navigator.clipboard.writeText(u.storeUrl); this.textContent = 'Copied'; } catch (e) { ctx.notice('Copy failed: ' + e.message, true); }
        }, 'Seat Tracker\'s page in the Chrome Web Store, to install it on another PC'));
    }
    if (row.childNodes.length) card.append(row);
    box.append(card);
    const wn = whatsNewCard();
    if (wn) box.append(wn);

    if (u.pending) {
      const steps = ui.el('ol', 'up-steps');
      const said = u.fromStore
        ? ['Seat Tracker fetches it from the Chrome Web Store by itself and restarts. Update now does it at once.',
          'Nothing yet? A version just published can take a few minutes to reach every PC: try Update now again a little later.']
        : ['This copy was loaded unpacked, so Chrome can\'t update it.',
          'Install Seat Tracker from the Chrome Web Store (Open the Store page) and sign in there.',
          'Then remove this copy at chrome://extensions.'];
      for (const t of said) steps.append(ui.el('li', null, t));
      box.append(steps);
    }

    /* every PC and the version it last said it runs */
    const pcs = (st.devices || []).filter(d => Date.now() - d.lastSeen < 30 * 86400000);
    if (pcs.length) {
      const want = u.latest ? u.latest.version : u.installed;
      const list = ui.el('div', 'up-pcs');
      list.append(ui.el('div', 'set-title', 'PCs'));
      for (const d of pcs) {
        const old = d.version && SK.update.compare(d.version, want) < 0;
        const blocked = !!u.latest && SK.update.blocks(u.latest, d.version || '', Date.now());
        const r = ui.el('div', 'up-pc' + (old || blocked ? ' old' : ''));
        r.append(ui.el('span', 'nm', `${d.name}${d.thisPc ? ' (this PC)' : ''}`), ui.el('span', 'muted', d.owner),
          ui.el('span', 'spacer'),
          ui.el('span', 'ver', d.version ? (blocked ? `${d.version} · stopped until updated` : old ? `${d.version} · not updated` : d.version) : 'version unknown'),
          ui.el('span', 'muted', d.online ? 'online' : U.ago(d.lastSeen)));
        list.append(r);
      }
      box.append(list);
    }

    /* require this PC's version on every PC */
    box.append(ui.el('div', 'set-sep'));
    box.append(ui.el('div', 'set-title', 'Require a version'));
    box.append(ui.el('p', 'note', 'Makes every PC run the version this PC runs, or newer. PCs from the Chrome Web Store fetch it by themselves within minutes. 10 minutes after you press it, a PC still on an older version stops (nothing it does counts) until it is updated. Taking it back lifts that.'));
    const canRequire = u.fromStore && !u.pending && !(u.latest && SK.update.compare(u.latest.version, u.installed) >= 0);
    const acts = ui.el('div', 'row');
    if (canRequire) {
      const form = ui.el('div', 'form up-form');
      const note = ui.textInput(upDraft.note, null, 'e.g. fixes the viagogo listings');
      note.addEventListener('input', () => { upDraft.note = note.value; });
      form.append(ui.labelled('Note (optional)', note, 'wide'));
      box.append(form);
      const send = ui.button(`Require ${u.installed} on every PC`, 'primary', () => ui.busy(send, async () => {
        const r = await ui.send('shareUpdate', { note: upDraft.note });
        upDraft.note = '';
        ctx.notice(`${r.version} is required: every signed-in PC gets it within a minute.`);
        refresh(true);
      }, ctx));
      acts.append(send);
    } else {
      box.append(ui.el('p', 'note', !u.fromStore
        ? 'Only a PC that runs Seat Tracker from the Chrome Web Store can require a version: that is how Seat Tracker knows the Store has it.'
        : u.pending ? `Update this PC to ${u.latest.version} first.` : `${u.installed} is already required. Once the Store gives this PC a newer version, you can require that one.`));
    }
    if (u.latest) {
      const back = ui.button('Take it back', 'mini', () => {
        if (!confirm(`Stop requiring ${u.latest.version}? PCs on older versions work again.`)) return;
        ui.busy(back, async () => {
          await ui.send('clearUpdate');
          ctx.notice(`${u.latest.version} is no longer required.`);
          refresh(true);
        }, ctx);
      });
      acts.append(back);
    }
    if (acts.childNodes.length) box.append(acts);
    box.append(ui.el('p', 'note', 'A new version: raise "version" in manifest.json, run release.sh and upload seat-tracker.zip in the Chrome Web Store dashboard. Once the Store has published it and this PC runs it (Update now), require it here.'));
  }

  /* the team's listing scan interval (D9: off, 1, 2, 3, 6, 12, 24 h) */
  function listScanEvery(s) {
    const sel = ui.el('select');
    const cur = LS().teamMinutes(s);
    for (const m of LS().EVERY_CHOICES) {
      const o = ui.el('option', null, m ? (m === 60 ? 'Every hour' : `Every ${m / 60} h`) : 'Off');
      o.value = String(m);
      o.selected = m === cur;
      sel.append(o);
    }
    sel.addEventListener('change', () => save({ listScanMin: Number(sel.value) }));
    return sel;
  }

  function renderSettings() {
    const st = ctx.state;
    const s = st.settings;
    const box = $('settings');
    box.textContent = '';

    /* account */
    const ac = group('Account', 'account');
    ac.append(field('Signed in', ui.el('span', null, st.auth.email)));
    const name = ui.textInput(st.auth.displayName, v => ui.send('setDisplayName', { name: v }).then(() => refresh(true)).catch(e => ctx.notice(e.message, true)), 'your name');
    ac.append(field('Your name', name));
    const pcName = ui.textInput(st.device.name, v => ui.send('setDeviceName', { name: v }).then(() => refresh(true)).catch(e => ctx.notice(e.message, true)), 'e.g. Ergi laptop');
    ac.append(field('This PC', pcName));
    if (st.devices.length) {
      /* old PCs can be taken off: × on one, or every one not seen for 30 days.
       * This PC and PCs online now stay; one still in use comes back by itself. */
      const removeDevices = async (ids, what) => {
        if (!confirm(`Remove ${what} from the team's list? A PC still in use comes back by itself the next time it runs.`)) return;
        try { const r = await ui.send('deleteDevices', { ids }); ctx.notice(`Removed ${r.removed} PC${r.removed === 1 ? '' : 's'} from the list.`); await refresh(true); }
        catch (e) { ctx.notice(e.message, true); }
      };
      const OLD_MS = 30 * 86400000;
      const old = st.devices.filter(d => !d.thisPc && !d.online && Date.now() - d.lastSeen >= OLD_MS);
      const list = ui.el('div', 'devices');
      for (const d of st.devices) {
        const row = ui.el('div', 'device-row');
        row.append(ui.el('span', 'dot ' + (d.online ? 'st-OK' : 'st-idle')));
        row.append(ui.el('span', null, (d.name || 'unnamed PC') + (d.thisPc ? ' (this PC)' : '')));
        row.append(ui.el('span', 'muted', d.owner));
        row.append(ui.el('span', 'spacer'));
        row.append(ui.el('span', 'muted', d.online ? 'online' : U.ago(d.lastSeen)));
        if (!d.thisPc && !d.online) {
          const x = ui.button('×', 'mini device-x', () => removeDevices([d.id], `"${d.name || 'unnamed PC'}" (${d.owner})`), 'Take this PC off the list');
          x.setAttribute('aria-label', `Remove ${d.name || 'unnamed PC'}`);
          row.append(x);
        }
        list.append(row);
      }
      ac.append(list);
      if (old.length) {
        const sweep = ui.button(`Remove ${old.length} not seen for 30 days`, 'mini', () => removeDevices(old.map(d => d.id), `${old.length} PC${old.length === 1 ? '' : 's'} not seen for 30 days`),
          'Take every PC that has not run Seat Tracker for 30 days off the list');
        const r = ui.el('div', 'row');
        r.append(sweep);
        ac.append(r);
      }
    }
    const out = ui.button('Sign out', 'mini', () => ui.busy(out, async () => {
      await ui.send('signOut');
      await refresh(true);
    }, ctx));
    const footer = ui.el('div', 'set-foot');
    footer.append(out);
    ac.append(footer);
    box.append(ac);

    /* appearance (this PC) */
    const ap = group('Appearance', 'appearance', 'This PC only.');
    ap.append(
      field('Theme', ui.segmented(
        [{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }],
        s.theme, v => { ui.applyTheme(document.body, v); save({ theme: v }); })),
      field('Sidebar', ui.segmented(
        [{ value: 'push', label: 'Push page' }, { value: 'overlay', label: 'Overlay' }],
        s.sidebarMode, v => save({ sidebarMode: v }))),
      field('Order lists by', ui.segmented(
        [{ value: 'options', label: 'Fewest options' }, { value: 'number', label: 'Number' }],
        s.listSort, v => save({ listSort: v })))
    );
    box.append(ap);

    /* panels (this PC) */
    const pn = group('On-site panels', 'panels', 'This PC only.');
    pn.append(ui.checkbox('Show on sites', s.panels.enabled, v => save({ panels: { enabled: v } })));
    for (const site of st.sites.concat(SK.settings.helperPages())) {
      const row = ui.el('div', 'set-site' + (s.panels.enabled ? '' : ' disabled'));
      const checks = ui.el('div', 'set-checks');
      const cur = s.panels.sites[site.id] || {};
      for (const p of site.pages) {
        checks.append(ui.checkbox(p.label.replace(/ page$/, ''), cur[p.key] !== false, v => save({ panels: { sites: { [site.id]: { [p.key]: v } } } })));
      }
      if (site.badges) checks.append(ui.checkbox('badges', cur.badges !== false, v => save({ panels: { sites: { [site.id]: { badges: v } } } })));
      checks.querySelectorAll('input').forEach(i => { i.disabled = !s.panels.enabled; });
      row.append(ui.el('span', 'set-label', site.label), checks);
      pn.append(row);
    }
    /* this PC in the team's scheduled listing scans (bg/listscan.js): one PC
     * per site at a time opens the due pages in a background tab */
    pn.append(ui.checkbox('Take part in scheduled viagogo listing scans (opens a background tab)', s.vgAutoScan, v => save({ vgAutoScan: v })));
    pn.append(ui.el('p', 'note', 'Every complete scan, by hand or scheduled, is stored for the team. After 7 days a day\'s scans become one daily record. Listing scans (above Team) shows who scans and when.'));
    /* StubHub (docs/plans/stubhub.md phase 2): an optional permission, asked
     * here per PC; bg/stubhub.js registers the drawer once Chrome gives it */
    const sh = st.stubhub || {};
    const shBox = ui.el('div', 'set-sh');
    if (sh.on) {
      const off = ui.button('Turn off StubHub', 'mini', () => ui.busy(off, async () => {
        await ui.send('shTurnOff');
        ctx.notice('StubHub is off on this PC.');
        await refresh(true);
      }, ctx), 'Take back the permission: the drawer no longer opens on stubhub.ie');
      shBox.append(ui.el('p', 'note', 'StubHub is on on this PC: the drawer opens on every stubhub.ie event page (prices without fees).'), off);
      shBox.append(ui.checkbox('Take part in scheduled StubHub listing scans (opens a background tab)', s.shAutoScan, v => save({ shAutoScan: v })));
      if (sh.blockedUntil) shBox.append(ui.el('p', 'note warn', `StubHub showed its robot check: this PC's scheduled StubHub scans wait until ${U.fmtClock(sh.blockedUntil)}. viagogo's go on.`));
    } else {
      const on = ui.button('Turn on StubHub', 'mini primary', () => {
        /* asked at once, inside the click: Chrome wants it so */
        chrome.permissions.request({ origins: ['https://*.stubhub.ie/*'] }).then(async granted => {
          if (!granted) return ctx.notice('StubHub stays off: Chrome was not given stubhub.ie.', true);
          await ui.send('shSync');
          ctx.notice('StubHub is on on this PC. Open (or reload) a stubhub.ie event page.');
          await refresh(true);
        }, e => ctx.notice(e.message, true));
      }, 'Lets Seat Tracker read stubhub.ie event pages on this PC (Chrome asks first)');
      shBox.append(ui.el('p', 'note', 'StubHub is off on this PC.'), on);
    }
    pn.append(shBox);
    pn.append(ui.checkbox('Let Seat Tracker select seats on eBileta', s.selectSeats, v => save({ selectSeats: v })));
    pn.append(ui.el('p', 'note', s.selectSeats
      ? 'Clicking a seat or pressing Reserve holds seats in eBileta\'s own cart, while you are logged in. Nothing is ever bought, nothing happens on its own, and this PC\'s scans of that event pause while seats are held.'
      : 'Off: the extension only reads the ticket sites, and a seat you click is only outlined.'));
    if (st.actionLog && st.actionLog.length) {
      const det = ui.el('details', 'set-log');
      det.append(ui.el('summary', null, `What this PC clicked (${st.actionLog.length})`));
      for (const a of st.actionLog) {
        det.append(ui.el('div', 'detail', `${U.fmtClock(a.at)} · ${a.what}${a.seat ? ' · ' + a.seat : ''}${a.seats ? ' · ' + a.seats : ''} · ${a.ok ? 'done' : 'refused'}${a.why ? ' · ' + a.why : ''}`));
      }
      pn.append(det);
    }
    box.append(pn);

    /* scanning (shared) */
    const sc = group('Scanning', 'scanning', 'Shared with the team: whoever is online scans, everyone uses the result.');
    const grid = ui.el('div', 'form');
    grid.append(
      ui.labelled('Auto-check (min)', ui.numberInput(s.autoMin, 0, v => save({ autoMin: v }))),
      ui.labelled('New-event check (min)', ui.numberInput(s.eventCheckMin, 0, v => save({ eventCheckMin: v }))),
      ui.labelled('Sector sweep (min)', ui.numberInput(s.sweepMin, 0, v => save({ sweepMin: v }))),
      ui.labelled('Listing scans', listScanEvery(s))
    );
    sc.append(grid);
    sc.append(ui.el('p', 'note', s.sweepMin
      ? `Every ${s.sweepMin} min one PC reads every sector of each event — the ones nobody has a request in, and the ones the site calls sold out — and tells the team when a sector that had no free seat has some. eBileta only; one request per sector. 0 turns it off.`
      : 'Off: only the sectors with requests are ever read, so a stand released near the date passes unnoticed.'));
    sc.append(ui.el('p', 'note', LS().teamMinutes(s)
      ? `Listing scans: each event's viagogo and StubHub pages are scanned and stored ${LS().everyText(LS().teamMinutes(s))}, unless the event has its own (⋯ on the event). One PC per site at a time, in a background tab. A page starts once someone scanned it by hand.`
      : 'Listing scans: off for the team. Only events with their own interval (⋯ on the event) are scanned.'));
    sc.append(ui.el('p', 'note', 'viagogo last sales and listing scans have their own sections above: their events, timing and bot checks.'));
    box.append(sc);

    /* the viagogo listing score (team; docs/plans/listing-score.md): the percentages are kept as fractions.
       Each field saves only itself: the worker merges it into the team's vgScore, so a change here
       never puts back another field from when this screen was drawn */
    const vs = group('viagogo score', 'vgscore', 'Shared with the team: how the drawer and the app score viagogo listings against face value.');
    const sv = s.vgScore || {};
    const keep = (key, value) => save({ vgScore: { [key]: value } });
    /* the margin can be up to 100% (shown + margin = listed), the cut up to 50% */
    const pctInput = key => {
      const top = key === 'margin' ? 100 : 50;
      const input = ui.decimalInput(ui.el('input'));
      input.value = String(Math.round((Number(sv[key]) || 0) * 1000) / 10);
      input.addEventListener('change', () => {
        const n = Number(input.value);
        if (input.value !== '' && Number.isFinite(n)) keep(key, Math.min(top, Math.max(0, n)) / 100);
      });
      return input;
    };
    const weight = key => {
      const input = ui.numberInput(sv[key], 0, v => { const n = Math.round(Number(v)); if (v !== '' && Number.isFinite(n)) keep(key, Math.min(20, Math.max(0, n))); });
      input.max = '20';
      return input;
    };
    const vgrid = ui.el('div', 'form');
    vgrid.append(
      ui.labelled('Default margin %', pctInput('margin')),
      ui.labelled('viagogo cut %', pctInput('cut')),
      ui.labelled('Profit weight', weight('adjProfit')),
      ui.labelled('Demand weight', weight('adjDemand')),
      ui.labelled('Competition weight', weight('adjCompetition'))
    );
    vs.append(vgrid, ui.el('p', 'note', 'A listing\'s sell price is its viagogo price taken back through the margin, less viagogo\'s cut; its score compares that with the section\'s face value (x2 is 80). The margin is measured on the team\'s listings when a scan shows them: this one is used when none does. The weights are the most points profit, demand and competition can add or take off (0 turns one off).'));
    box.append(vs);

    /* money (team): lek is the base; the rates (read every 12 hours) can be fixed by hand */
    const mo = group('Money', 'money', 'Shared with the team. Profits are shown in lek (ALL).');
    const fx = st.fx || { rates: {}, fetched: {}, manual: [] };
    const rates = ui.el('div', 'form');
    for (const c of ['USD', 'EUR', 'RSD']) {
      const input = ui.decimalInput(ui.el('input'));
      input.id = 'fx-' + c;
      input.value = s.fxOverride[c] ? String(s.fxOverride[c]) : '';
      const fetched = (fx.fetched || {})[c];
      input.placeholder = fetched ? String(Math.round(fetched * 100) / 100) : '—';
      input.addEventListener('change', () => save({ fxOverride: Object.assign({}, s.fxOverride, { [c]: input.value === '' ? 0 : Number(input.value) }) }));
      rates.append(ui.labelled(`Lek per ${c}`, input));
    }
    /* Iliria'98 gives a buy and a sell rate: the buy one is kept. Older days came from ExchangeRate-API. */
    const about = [fx.source === "Iliria'98" ? 'its buy rate' : '', fx.ratesAt ? `updated ${P.fxStamp(fx.ratesAt)}` : ''].filter(Boolean).join(', ');
    mo.append(rates, ui.el('p', 'note', fx.day
      ? `Rates of ${fx.day}${fx.source ? ` by ${fx.source}` : ''}${about ? ` (${about})` : ''}, read for the team every 12 hours. Leave a box empty to use them; type a rate to fix today's (live) rate for the team. Past days keep their own rate, and lots and bank deposits keep the lek you really paid and got.`
      : 'No rates yet — they are read on the next sync. Type a rate to use it now, as today\'s rate.'));
    box.append(mo);

    box.append(priceWatchGroup(st, s));
    box.append(listingSyncGroup(st));

    /* defaults for new requests (yours) */
    const df = group('New requests', 'requests', 'Yours only.');
    const dgrid = ui.el('div', 'form');
    dgrid.append(
      ui.labelled('Default block warn', ui.numberInput(s.defaultWarn, 0, v => save({ defaultWarn: v }))),
      ui.labelled('Default options warn', ui.numberInput(s.defaultOpts, 0, v => save({ defaultOpts: v }))),
      ui.checkbox('New requests need seats side by side', s.together, v => save({ together: v }), 'wide')
    );
    df.append(dgrid);
    box.append(df);

    /* notifications (yours) */
    const nt = group('Notifications', 'notifications', 'Yours only — they reach you from whichever PC is online.');
    const table = ui.el('table', 'notif-grid');
    const hr = ui.el('tr');
    hr.append(ui.el('th'), ui.el('th', null, 'Desktop'), ui.el('th', null, 'Phone'));
    table.append(hr);
    for (const t of st.notifyTypes) {
      const tr = ui.el('tr');
      /* locked: the double-sale alarm, always on, through mute and quiet hours */
      tr.append(ui.el('td', null, t.locked ? `${t.label} · always on` : t.label));
      for (const ch of ['desktop', 'phone']) {
        const td = ui.el('td');
        const i = ui.el('input');
        i.type = 'checkbox';
        i.checked = t.locked || !!s.notify[t.key][ch];
        i.disabled = !!t.locked;
        i.title = t.locked ? `${t.label}: always on, on every PC of yours and your phone` : `${t.label} · ${ch}`;
        i.addEventListener('change', () => save({ notify: { [t.key]: { [ch]: i.checked } } }));
        td.append(i);
        tr.append(td);
      }
      table.append(tr);
    }
    nt.append(table);
    if (!s.phoneTopic) nt.append(ui.el('p', 'note', 'Phone notifications need your ntfy topic — see Phone below.'));

    /* ---- this PC ---- */
    /* A PC starts silent. Signing in somewhere should not make that machine
     * start shouting, least of all one you share. */
    const pc = s.pcNotify;
    const pcBox = ui.el('div', 'pcnotify');
    pcBox.append(ui.el('div', 'sk-section-title', `On this PC · ${st.device.name || 'this PC'}`));
    pcBox.append(ui.segmented([
      { value: 'off', label: 'Silent' },
      { value: 'follow', label: 'Follow mine' },
      { value: 'custom', label: 'Its own' }
    ], pc.mode, v => save({ pcNotify: { mode: v } })));
    pcBox.append(ui.el('p', 'note',
      pc.mode === 'off'
        ? 'Nothing about requests appears on this PC. Your phone still gets everything, and so does any other PC you have switched on.'
        : pc.mode === 'follow'
          ? 'This PC shows whatever the Desktop column above says.'
          : 'This PC has its own switches and its own quiet hours, whatever your account says.'));

    if (pc.mode === 'custom') {
      const t2 = ui.el('table', 'notif-grid');
      const h2 = ui.el('tr');
      h2.append(ui.el('th'), ui.el('th', null, 'Here'));
      t2.append(h2);
      for (const t of st.notifyTypes) {
        if (t.locked) continue;                                       // the double-sale alarm shows on every PC of yours
        const tr = ui.el('tr');
        tr.append(ui.el('td', null, t.label));
        const td = ui.el('td');
        const i = ui.el('input');
        i.type = 'checkbox';
        i.checked = pc.desktop[t.key] === undefined ? !!s.notify[t.key].desktop : !!pc.desktop[t.key];
        i.title = `${t.label} · on this PC`;
        i.addEventListener('change', () => save({ pcNotify: { desktop: { [t.key]: i.checked } } }));
        td.append(i);
        tr.append(td);
        t2.append(tr);
      }
      pcBox.append(t2);

      const pq = ui.el('div', 'row');
      pq.append(
        ui.checkbox('Quiet hours here', pc.quiet.enabled, v => save({ pcNotify: { quiet: { enabled: v } } })),
        ui.el('span', 'spacer'),
        timeInput(pc.quiet.from, v => save({ pcNotify: { quiet: { from: v } } })),
        ui.el('span', 'muted', '–'),
        timeInput(pc.quiet.to, v => save({ pcNotify: { quiet: { to: v } } }))
      );
      pcBox.append(pq);
      pcBox.append(ui.checkbox('Let "Tickets available now" through', pc.quiet.allowAvailable,
        v => save({ pcNotify: { quiet: { allowAvailable: v } } }), 'indent'));
    }
    pcBox.append(ui.el('p', 'note', 'Trouble with this PC itself — signed out, alerts not sending — still shows either way. Nothing else would tell whoever is sitting here.'));
    nt.append(pcBox);

    const sumRow = ui.el('div', 'row');
    const sumSel = ui.el('select');
    for (const [v, label] of [['off', 'Off'], ['every', 'After every auto-check'], ['daily', 'Once a day']]) {
      const o = ui.el('option', null, label);
      o.value = v;
      o.selected = s.summaryMode === v;
      sumSel.append(o);
    }
    sumSel.addEventListener('change', () => save({ summaryMode: sumSel.value }));
    sumRow.append(sumSel);
    if (s.summaryMode === 'daily') sumRow.append(ui.el('span', 'muted', 'at'), timeInput(s.summaryTime, v => save({ summaryTime: v })));
    nt.append(field('Summary', sumRow));

    const quiet = ui.el('div', 'quiet');
    const qRow = ui.el('div', 'row');
    qRow.append(
      ui.checkbox('Quiet hours', s.quiet.enabled, v => save({ quiet: { enabled: v } })),
      ui.el('span', 'spacer'),
      timeInput(s.quiet.from, v => save({ quiet: { from: v } })),
      ui.el('span', 'muted', '–'),
      timeInput(s.quiet.to, v => save({ quiet: { to: v } }))
    );
    quiet.append(qRow, ui.checkbox('Let "Tickets available now" through', s.quiet.allowAvailable, v => save({ quiet: { allowAvailable: v } }), 'indent'));
    nt.append(quiet);

    const cd = ui.el('div', 'row');
    cd.append(ui.numberInput(s.cooldownMin, 0, v => save({ cooldownMin: v })), ui.el('span', 'muted', 'minutes'));
    const rep = ui.el('div', 'row');
    rep.append(ui.numberInput(s.repeatWarnMin, 0, v => save({ repeatWarnMin: v })), ui.el('span', 'muted', 'minutes · 0 = off'));
    nt.append(
      field('Cooldown', cd),
      field('Repeat warnings until Stop', rep),
      ui.checkbox('Confirm "No longer fillable" with a second scan', s.confirmGone, v => save({ confirmGone: v })),
      ui.checkbox('Buttons on notifications', s.buttons, v => save({ buttons: v }))
    );
    const foot = ui.el('div', 'set-foot');
    const test = ui.button('Test desktop notification', 'mini', () => ui.busy(test, async () => {
      await ui.send('testDesktop');
      ctx.notice('Sent — look at the corner of your screen.');
    }, ctx));
    foot.append(test);
    nt.append(foot);
    box.append(nt);
  }

  /* ---------------- phone ------------------------------------------- */

  function renderPhone() {
    const s = ctx.state.settings;
    const box = $('phone');
    box.textContent = '';

    const push = ui.textInput(s.phoneTopic, v => save({ phoneTopic: v }), 'e.g. ergi-seats-push-7k2p');
    const test = ui.button('Test', '', () => ui.busy(test, async () => {
      if (push.value.trim() !== s.phoneTopic) await ui.send('saveSettings', { changes: { phoneTopic: push.value.trim() } });
      await ui.send('testPhone');
      ctx.notice('Test sent — check your phone.');
    }, ctx));
    const r1 = ui.el('div', 'row');
    r1.append(push, test);
    box.append(ui.labelled('ntfy topic', r1, 'block'));
    box.append(ui.el('p', 'note', 'Where your alerts and command answers arrive. Subscribe to it in the ntfy app.'));

    /* why the last pushes did or did not arrive: a push that fails is otherwise silent */
    const log = ctx.state.pushLog || [];
    if (log.length) {
      const last = log[0];
      const bad = log.filter(x => !x.ok).length;
      const line = ui.el('div', 'push-log' + (last.ok ? '' : ' bad'));
      line.append(ui.el('strong', null, last.ok ? 'Last push sent' : 'Last push did not go out'));
      line.append(ui.el('span', null, `${SK.settings.notifyType(last.type) ? SK.settings.notifyType(last.type).label : last.type} · for ${last.who} · ${U.ago(last.at)}${last.ok ? '' : ' · ' + last.reason}`));
      if (bad > 1) line.append(ui.el('span', 'muted', `${bad} of the last ${log.length} did not go out`));
      const show = ui.el('details', 'push-more');
      show.append(ui.el('summary', null, 'The last few'));
      for (const x of log) {
        show.append(ui.el('div', 'push-row' + (x.ok ? '' : ' bad'),
          `${x.ok ? '✓' : '✗'} ${U.ago(x.at)} · ${x.type} · ${x.who}${x.ok ? '' : ' · ' + x.reason}`));
      }
      line.append(show);
      box.append(line);
    }

    box.append(ui.labelled('shortcuts topic', ui.textInput(s.cmdTopic, v => save({ cmdTopic: v }), 'empty = phone commands off'), 'block'));
    box.append(ui.el('p', 'note', 'Where your phone sends commands (the iPhone Shortcut posts here). Keep it secret; leave empty to switch commands off.'));

    if (s.cmdTopic) {
      const url = `${s.ntfyServer}/${encodeURIComponent(s.cmdTopic)}/publish?message=get`;
      const a = ui.el('a', 'link', url);
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      box.append(ui.el('div', 'note', 'Open this on your phone to get your open requests back as a push:'), a);
    }

    const tryIn = ui.textInput(cmdText, null, 'e.g. scan event=1 sec=A1 qty=4');
    tryIn.addEventListener('input', () => { cmdText = tryIn.value; });
    const run = ui.button('Run', '', () => ui.busy(run, async () => {
      const a = await ui.send('runCommand', { text: tryIn.value, push: true });
      cmdOut = `${a.title}\n${a.message}`;
      renderPhone();
    }, ctx));
    tryIn.addEventListener('keydown', e => { if (e.key === 'Enter') run.click(); });
    const r2 = ui.el('div', 'row');
    r2.append(tryIn, run);
    box.append(ui.labelled('Try a command (the answer also goes to your phone)', r2, 'block'));
    if (cmdOut) box.append(ui.el('pre', 'out', cmdOut));

    const adv = ui.el('details', 'adv');
    adv.append(ui.el('summary', null, 'Advanced'), ui.labelled('ntfy server', ui.textInput(s.ntfyServer, v => save({ ntfyServer: v })), 'block'));
    box.append(adv);
  }

  /* ---------------- backup ------------------------------------------ */

  function renderBackup() {
    const box = $('backup');
    box.textContent = '';
    const file = ui.el('input');
    file.type = 'file';
    file.accept = 'application/json,.json';
    file.hidden = true;

    const exp = ui.button('Export JSON', '', () => ui.busy(exp, async () => {
      const data = await ui.send('export');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = `seat-tracker-${U.dayStamp(Date.now())}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      ctx.notice('Exported your requests and settings.');
    }, ctx));

    /* a file picker can close the popup, so importing happens in a tab */
    const imp = ui.button('Import JSON', '', () => {
      if (!asPage) {
        ui.send('openPage', { path: 'popup/popup.html?page=1#backup' }).then(() => window.close()).catch(() => {});
        return;
      }
      file.click();
    });

    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        const r = await ui.send('import', { data: JSON.parse(await f.text()) });
        const from = { own: 'Seat Tracker', efinity: 'old eFinity', posttick: 'old Posttick', ebileta: 'old eBileta' }[r.kind] || r.kind;
        ctx.notice(`Imported ${U.plural(r.added, 'request')} from the ${from} file${r.skipped ? ` (${r.skipped} were already here)` : ''}.`);
      } catch (e) {
        ctx.notice('Import failed: ' + e.message, true);
      }
      file.value = '';
      refresh(true);
    });

    const row = ui.el('div', 'row');
    row.append(exp, imp, file);
    box.append(row);
    box.append(ui.el('p', 'note', 'Export saves your own requests and settings. Import adds requests to your account.'));
    if (!asPage) box.append(ui.el('p', 'note', 'Import opens in a tab, so picking a file cannot close this popup.'));
  }

  /* ---------------- boot -------------------------------------------- */

  function initSections() {
    const help = (id, key) => {
      const sum = document.querySelector(`#${id} > summary`);
      sum.append(ui.el('span', 'spacer'), ui.helpButton(key, document.body));
    };
    help('addBox', 'requests');
    help('phoneBox', 'phone');
    help('backupBox', 'backup');

    const openState = local.get('sk.details', {});
    for (const d of document.querySelectorAll('details.section')) {
      if (openState[d.id] !== undefined) d.open = !!openState[d.id];
      d.addEventListener('toggle', () => {
        const cur = local.get('sk.details', {});
        cur[d.id] = d.open;
        local.set('sk.details', cur);
      });
    }

    const hash = location.hash.slice(1);
    const target = hash && document.getElementById(hash + 'Box');
    if (target) { target.open = true; setTimeout(() => target.scrollIntoView({ block: 'start' }), 80); }
  }

  $('scanBtn').addEventListener('click', () => ui.busy($('scanBtn'), () => scanNow(null), ctx));
  const onSearch = () => { search = $('search').value; if (ctx.state) renderMain(); };
  $('search').addEventListener('input', onSearch);
  $('search').addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('search').value) { e.preventDefault(); $('search').value = ''; onSearch(); }
  });
  $('muteBtn').addEventListener('click', () => { muteMenu = !muteMenu; renderHeader(); });

  document.addEventListener('focusout', () => setTimeout(() => { if (dirty && !ui.typingIn(document)) render(); }, 60));

  let timer = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (!Object.keys(changes).some(k => ['mirror', 'auth', 'authProblem', 'scanCache', 'deviceSettings', 'device', 'meta', 'vgScan', 'vgBlockedUntil', 'vgBlockLog', 'shBlockedUntil'].includes(k))) return;
    clearTimeout(timer);
    timer = setTimeout(() => refresh(false), 150);
  });
  setInterval(() => { if (ctx.state) renderHeader(); }, 20000);
  /* the last-sales times ("in 40 s") move on by themselves */
  setInterval(() => { if (ctx.state && ctx.state.auth.signedIn && $('lastSalesBox').open && !ui.typingIn(document)) renderLastSales(); }, 15000);
  /* the listing scans box: asked again while it is open */
  setInterval(() => { if (ctx.state && ctx.state.auth.signedIn && $('listScanBox').open && !ui.typingIn(document)) loadListScan(); }, 15000);

  initSections();
  refresh(true);
})();
