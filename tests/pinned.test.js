/* Run with:  node --test tests/
 *
 * Pinned events: the events a member pinned to the top of the app's Now
 * list. A user setting, kept like archivedEvents, so it follows them to
 * every device and a PC saving its own settings never drops it.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/settings.js'));

test('pinnedEvents is a list of event keys, empty by default', () => {
  assert.deepEqual(SK.settings.normalize({}).pinnedEvents, []);
  assert.deepEqual(SK.settings.normalize({ pinnedEvents: 'ev:1' }).pinnedEvents, []);
  assert.deepEqual(SK.settings.normalize({ pinnedEvents: ['ev:1', 42] }).pinnedEvents, ['ev:1', '42']);
});

test('pinnedEvents is yours: saved to your profile, not the team or this PC', () => {
  assert.equal(SK.settings.scopeOf('pinnedEvents'), 'user');
  assert.deepEqual(SK.settings.userPart({ pinnedEvents: ['ev:1'], theme: 'dark' }), { pinnedEvents: ['ev:1'] });
});
