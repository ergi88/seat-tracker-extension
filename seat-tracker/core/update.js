/* ------------------------------------------------------------------
 * Seat Tracker - the required version
 *
 * Seat Tracker comes from the Chrome Web Store (since 2026-12-03), and
 * Chrome keeps it up to date. To make every PC run a version, a member
 * whose PC already runs it from the Store presses Require in the popup's
 * Updates section. It is kept in team_settings.data.update, which every
 * signed-in PC already syncs:
 *
 *   update = { version: '7.14.0', url: <the Store page>, note: '', at: ms, by: 'Ergi' }
 *
 * Only a Store copy can require its own version, so the Store is known to
 * have it. A PC that sees a newer required version asks Chrome to fetch it
 * from the Store at once instead of within hours (background.js checkStore).
 *
 * Every required version is REQUIRED (the team's rule, 2026-12-02): from
 * REQUIRED_AFTER_MS after it is required, the database refuses every Seat
 * Tracker older than it (supabase/schema.sql client_outdated), so an
 * outdated PC's work no longer counts and it does nothing until it is
 * updated. The wait lets every PC online fetch it first.
 * A PC says which version it runs on every database request (clientInfo);
 * versions before IDENTIFIED say nothing, so they count as older only than
 * an update at IDENTIFIED or after. Pure: copied to the phone app.
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const VERSION_RE = /^\d{1,5}(\.\d{1,5}){0,3}$/;   // what Chrome accepts in manifest.json

  /* the version this copy runs: manifest.json's, so there is only one number to bump */
  function installed() {
    try {
      const v = root.chrome && root.chrome.runtime && root.chrome.runtime.getManifest && root.chrome.runtime.getManifest().version;
      if (typeof v === 'string' && v) return v;
    } catch (e) { /* not in the extension (tests) */ }
    return (SK.config && SK.config.version) || '0';
  }

  /* -1, 0 or 1, part by part as numbers: 3.10 is newer than 3.9 */
  function compare(a, b) {
    const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  /* the required version, only if it is newer than what runs here */
  function pending(update, have) {
    return update && update.url && update.version && compare(update.version, have) > 0 ? update : null;
  }

  /* ---------------- the Chrome Web Store ---------------------------- */

  const STORE_PAGE = 'https://chromewebstore.google.com/detail/';

  /* Did this copy come from the Store? Chrome adds update_url to the manifest
   * of every copy installed from there; one loaded unpacked has none, and
   * Chrome can never update it. */
  const fromStore = manifest => !!(manifest && manifest.update_url);

  /* the Store page of the extension with this id (an id is 32 letters a-p) */
  const storeUrl = id => (/^[a-p]{32}$/.test(String(id || '')) ? STORE_PAGE + id : '');

  /* what Require sends, checked: a version Chrome accepts and an http(s) link */
  function clean(input, by, now) {
    const version = String((input && input.version) || '').trim().replace(/^v/i, '');
    const url = String((input && input.url) || '').trim();
    const note = String((input && input.note) || '').trim().slice(0, 300);
    if (!VERSION_RE.test(version)) throw new Error('The version must be numbers with dots, like 3.1.0 (the "version" in manifest.json).');
    let u;
    try { u = new URL(url); } catch (e) { u = null; }
    if (!u || !/^https?:$/.test(u.protocol)) throw new Error('The link must start with https:// (Seat Tracker\'s page in the Chrome Web Store).');
    return { version, url: u.href, note, at: now || Date.now(), by: String(by || '') };
  }

  /* ---------------- a required update ------------------------------ */

  /* keep these three as supabase/schema.sql has them (required_update, client_outdated) */
  const REQUIRED_AFTER_MS = 10 * 60000;
  const IDENTIFIED = '7.13.3';
  const CLIENT_PREFIX = 'seat-tracker-extension/';

  /* what every database request says about this copy (X-Client-Info) */
  const clientInfo = version => CLIENT_PREFIX + String(version || installed());

  /* when the required version starts to count -> ms | 0 (none required) */
  function requiredFrom(update) {
    if (!update || !VERSION_RE.test(String(update.version || '')) || !update.url) return 0;
    return (Number(update.at) || 0) + REQUIRED_AFTER_MS;
  }

  /* Is a PC running `version` stopped by the required `update` at `now`?
   * version '' = unknown (it ran a Seat Tracker from before IDENTIFIED). */
  function blocks(update, version, now) {
    const from = requiredFrom(update);
    if (!from || (now || Date.now()) < from) return false;
    if (!version) return compare(update.version, IDENTIFIED) >= 0;
    return compare(version, update.version) < 0;
  }

  SK.update = {
    VERSION_RE, installed, compare, pending, clean, STORE_PAGE, fromStore, storeUrl,
    REQUIRED_AFTER_MS, IDENTIFIED, CLIENT_PREFIX, clientInfo, requiredFrom, blocks
  };
  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
