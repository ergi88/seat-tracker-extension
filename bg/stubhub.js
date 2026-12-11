/* ------------------------------------------------------------------
 * Seat Tracker - StubHub on this PC (service worker)
 *
 * docs/plans/stubhub.md phase 2 (B1, E6). StubHub is an optional host: the
 * Store install asks nothing for it, and nothing else switches off. Each PC
 * presses Turn on StubHub (popup → Settings → On-site panels), which asks
 * Chrome for https://*.stubhub.ie/*; once given, the event drawer's scripts
 * are registered here (a script for an optional host cannot be in the
 * manifest's list), and taken away again when the permission goes.
 *   - "sh-drawer": the drawer (content/sites/viagogo-event.js, the same file
 *     as viagogo's) with its core files, once the page is loaded;
 *   - "sh-page": content/sites/stubhub-page.js in the page's own world, from
 *     the very start, so it sees StubHub's answers as the list loads (and,
 *     on My listings / My sales, asks StubHub's own lists for the sidebar);
 *   - "sh-mine": the sidebar on My listings and My sales (content/sites/
 *     stubhub.js, docs/plans/stubhub.md phase 4).
 * sync() runs at every start and on every change of the permission.
 *
 * StubHub's bot page (E6): the drawer reports it (blocked), and this PC's
 * scheduled StubHub scans wait 6 hours (the popup's Start again now ends
 * it sooner: unblock); viagogo's go on. Kept in chrome.storage.local
 * shBlockedUntil.
 * ------------------------------------------------------------------ */
'use strict';

const StubHub = (() => {
  const ORIGINS = ['https://*.stubhub.ie/*'];
  const MATCHES = ['https://www.stubhub.ie/*'];
  const PAUSE_MS = 6 * 3600e3;
  /* the drawer's files, in the order the manifest gives viagogo's event page */
  const DRAWER_JS = [
    'core/util.js', 'core/events.js', 'core/features.js', 'core/rules.js', 'core/registry.js', 'core/settings.js',
    'core/profit.js', 'core/help.js', 'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js', 'core/names.js',
    'core/viagogo.js', 'core/stubhub.js', 'core/layouts.js', 'core/listscan.js', 'core/market.js', 'core/team.js', 'core/face.js', 'core/score.js', 'core/lastsales.js',
    'ui/components.js', 'ui/lastsalewatch.js', 'content/sites/viagogo-event.js'
  ];
  /* the sidebar's files, as the manifest gives viagogo's My listings / My sales */
  const MINE_JS = [
    'core/util.js', 'core/events.js', 'core/features.js', 'core/rules.js', 'core/registry.js', 'core/settings.js',
    'core/profit.js', 'core/help.js', 'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js', 'core/names.js',
    'core/viagogo.js', 'core/stubhub.js', 'core/market.js', 'core/sales.js', 'core/stages.js', 'core/lastsales.js', 'core/team.js',
    'ui/components.js', 'content/shell.js', 'content/sites/stubhub.js'
  ];
  const SCRIPTS = [
    { id: 'sh-page', matches: MATCHES, js: ['content/sites/stubhub-page.js'], runAt: 'document_start', world: 'MAIN', allFrames: false, persistAcrossSessions: true },
    { id: 'sh-drawer', matches: MATCHES, js: DRAWER_JS, runAt: 'document_idle', allFrames: false, persistAcrossSessions: true },
    { id: 'sh-mine', matches: ['https://www.stubhub.ie/my/*'], js: MINE_JS, runAt: 'document_idle', allFrames: false, persistAcrossSessions: true }
  ];

  const has = () => chrome.permissions.contains({ origins: ORIGINS }).catch(() => false);

  /* the scripts there exactly when the permission is: -> { on } */
  async function sync() {
    if (!chrome.scripting || !chrome.scripting.getRegisteredContentScripts) return { on: false };
    const on = await has();
    const ids = SCRIPTS.map(s => s.id);
    const there = (await chrome.scripting.getRegisteredContentScripts({ ids }).catch(() => [])).map(s => s.id);
    if (there.length) await chrome.scripting.unregisterContentScripts({ ids: there }).catch(() => {});
    /* registered afresh each time, so an update's file list is the one used */
    if (on) await chrome.scripting.registerContentScripts(SCRIPTS).catch(e => console.warn('[seat-tracker] StubHub scripts:', e.message));
    return { on };
  }

  /* -> { on, blockedUntil } for the popup and the drawer */
  async function status() {
    const { shBlockedUntil } = await chrome.storage.local.get('shBlockedUntil');
    const until = Number(shBlockedUntil) || 0;
    return { on: await has(), blockedUntil: until > Date.now() ? until : 0 };
  }

  /* the drawer saw StubHub's bot page: this PC's scheduled StubHub scans wait */
  async function blocked(now) {
    now = now || Date.now();
    const { shBlockedUntil } = await chrome.storage.local.get('shBlockedUntil');
    if (Number(shBlockedUntil) > now) return { blockedUntil: Number(shBlockedUntil) };
    const until = now + PAUSE_MS;
    await chrome.storage.local.set({ shBlockedUntil: until });
    return { blockedUntil: until };
  }

  /* the popup's Start again now: StubHub pages open normally again */
  async function unblock() {
    await chrome.storage.local.remove('shBlockedUntil');
    return true;
  }

  /* Turn off: the permission goes (the scripts with it, by sync) */
  async function turnOff() {
    await chrome.permissions.remove({ origins: ORIGINS }).catch(() => false);
    return sync();
  }

  return { ORIGINS, MATCHES, PAUSE_MS, SCRIPTS, sync, status, blocked, unblock, turnOff };
})();
