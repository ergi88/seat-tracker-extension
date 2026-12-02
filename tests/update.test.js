/* Run with:  node --test tests/
 *
 * The required version: comparing versions, when a PC is told, the Chrome
 * Web Store (a copy from it, its page), and what Require sends.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

require('../core/config.js');
const SK = require('../core/update.js');
const Up = SK.update;

test('versions compare part by part as numbers', () => {
  assert.equal(Up.compare('3.1.0', '3.0.0'), 1);
  assert.equal(Up.compare('3.0.0', '3.1'), -1);
  assert.equal(Up.compare('3.10', '3.9'), 1);
  assert.equal(Up.compare('3', '3.0.0'), 0);
  assert.equal(Up.compare('3.0.1', '3.0.1'), 0);
});

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const STORE = 'https://chromewebstore.google.com/detail/' + ID;

test('a PC is told only about a higher version with a link', () => {
  const u = { version: '3.1.0', url: STORE, at: 1 };
  assert.equal(Up.pending(u, '3.0.0'), u);
  assert.equal(Up.pending(u, '3.1.0'), null);
  assert.equal(Up.pending(u, '3.2'), null);
  assert.equal(Up.pending(Object.assign({}, u, { url: '' }), '3.0.0'), null);
  assert.equal(Up.pending(null, '3.0.0'), null);
});

test('outside the extension the installed version is config.js\'s', () => {
  assert.equal(Up.installed(), SK.config.version);
});

test('the Chrome Web Store: a copy from it says so in its manifest, and its page comes from its id', () => {
  assert.equal(Up.fromStore({ version: '7.14.0', update_url: 'https://clients2.google.com/service/update2/crx' }), true,
    'Chrome adds update_url to every copy installed from the Store');
  assert.equal(Up.fromStore({ version: '7.14.0' }), false, 'a copy loaded unpacked has none');
  assert.equal(Up.fromStore(null), false);
  assert.equal(Up.storeUrl(ID), STORE);
  assert.equal(Up.storeUrl('not-an-id'), '', 'an id is 32 letters a-p');
  assert.equal(Up.storeUrl(''), '');
});

test('what Require sends: a Chrome version and an http(s) link', () => {
  const u = Up.clean({ version: ' v3.1.0 ', url: ` ${STORE} `, note: ' fixes ' }, 'Ergi', 5);
  assert.deepEqual(u, { version: '3.1.0', url: STORE, note: 'fixes', at: 5, by: 'Ergi' });
  assert.throws(() => Up.clean({ version: '3.1 beta', url: 'https://x.test' }), /numbers with dots/);
  assert.throws(() => Up.clean({ version: '1.2.3.4.5', url: 'https://x.test' }), /numbers with dots/);
  assert.throws(() => Up.clean({ version: '3.1', url: 'drive.google.com/x' }), /https:\/\//);
  assert.throws(() => Up.clean({ version: '3.1', url: 'javascript:alert(1)' }), /https:\/\//);
  assert.equal(Up.clean({ version: '3.1', url: 'https://x.test', note: 'n'.repeat(500) }).note.length, 300);
});

/* ---------------- every shared update is required (2026-12-02) ---------------- */

const MIN = 60000;
const NOW = Date.UTC(2026, 11, 2, 12, 0);
const shared = (version, minsAgo) => ({ version, url: STORE, at: NOW - minsAgo * MIN, by: 'Ergi' });

test('a shared update is required 10 minutes after it is shared', () => {
  assert.equal(Up.REQUIRED_AFTER_MS, 10 * MIN, 'as supabase/schema.sql required_update has it');
  assert.equal(Up.requiredFrom(shared('7.13.3', 0)), NOW + 10 * MIN);
  assert.equal(Up.requiredFrom(null), 0, 'nothing shared');
  assert.equal(Up.requiredFrom({ version: '7.13.3', at: NOW }), 0, 'no link: nothing to require');
  assert.equal(Up.requiredFrom({ version: 'x', url: 'https://x.test', at: NOW }), 0);
  assert.equal(Up.blocks(shared('7.13.3', 5), '7.13.2', NOW), false, '5 minutes in: not yet');
  assert.equal(Up.blocks(shared('7.13.3', 11), '7.13.2', NOW), true, '11 minutes in: an older PC stops');
  assert.equal(Up.blocks(shared('7.13.3', 11), '7.13.3', NOW), false, 'the same version is fine');
  assert.equal(Up.blocks(shared('7.13.3', 11), '7.14.0', NOW), false, 'and a newer one');
  assert.equal(Up.blocks(shared('7.13.10', 11), '7.13.9', NOW), true, 'part by part: 7.13.9 is older than 7.13.10');
  assert.equal(Up.blocks(null, '1.0.0', NOW), false, 'nothing shared: nobody stops');
});

test('a PC from before 7.13.3 does not say its version: older only than an update at 7.13.3 or after', () => {
  assert.equal(Up.IDENTIFIED, '7.13.3', 'as supabase/schema.sql client_outdated has it');
  assert.equal(Up.blocks(shared('7.13.0', 60), '', NOW), false);
  assert.equal(Up.blocks(shared('7.13.3', 60), '', NOW), true);
  assert.equal(Up.blocks(shared('7.14.0', 60), '', NOW), true);
});

test('every database request says which Seat Tracker asks', () => {
  assert.equal(Up.CLIENT_PREFIX, 'seat-tracker-extension/', 'as supabase/schema.sql client_version reads it');
  assert.equal(Up.clientInfo('7.13.3'), 'seat-tracker-extension/7.13.3');
  assert.match(Up.clientInfo(), /^seat-tracker-extension\/\d/, 'this copy\'s own version when none is given');
});
