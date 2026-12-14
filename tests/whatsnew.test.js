/* Run with:  node --test tests/
 *
 * What's new (docs/plans/whats-new-and-notes.md §5): the extension's and the
 * app's versions in one list, newest first, from the team's database and
 * each copy's own changelog, with the bugs from Notes marked fixed in each.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/update.js'));
require(path.join(ROOT, 'core/whatsnew.js'));
const N = SK.whatsnew;

const item = (where, text) => ({ type: 'feature', where, by: 'Ergi', text });
const ROWS = [
  { product: 'app', version: '1.0.0', released: '2026-12-15', items: [item('app', 'Notes button.')] },
  { product: 'extension', version: '7.18.0', released: '2026-12-15', items: [item('extension', 'Margin box (from the database).')] }
];
const BUNDLED = [{ product: 'extension', entries: [
  { version: '7.18.0', date: '2026-12-15', items: [item('extension', 'Margin box (bundled).')] },
  { version: '7.17.0', date: '2026-12-11', items: [item('both', 'Short names.')] }
] }];

test('one list: the database and the bundled changelogs, a version once, newest first, the extension before the app on a day', () => {
  const list = N.listOf({ rows: ROWS, bundled: BUNDLED, notes: [] });
  assert.deepEqual(list.map(e => `${e.product} ${e.version}`), ['extension 7.18.0', 'app 1.0.0', 'extension 7.17.0']);
  assert.equal(list[0].items[0].text, 'Margin box (from the database).', 'the database\'s copy wins');
  assert.equal(list[0].date, '2026-12-15');
  assert.deepEqual(list[2].fixed, []);
});

test('offline or signed out: the bundled list alone', () => {
  assert.deepEqual(N.listOf({ rows: [], bundled: BUNDLED, notes: [] }).map(e => e.version), ['7.18.0', '7.17.0']);
  assert.deepEqual(N.listOf({}), []);
});

test('Fixed from Notes: done shared notes marked fixed in that version, never a personal one', () => {
  const notes = [
    { kind: 'bug', text: 'Labels overlap', status: 'done', fixedIn: 'extension 7.18.0', by: 'Aldo' },
    { kind: 'idea', text: 'Still open', status: 'open', fixedIn: 'extension 7.18.0', by: 'Aldo' },
    { kind: 'personal', text: 'Mine', status: 'done', fixedIn: 'extension 7.18.0', by: 'Ergi' },
    { kind: 'issue', text: 'App one', status: 'done', fixedIn: 'app 1.0.0', by: 'Ergi' }
  ];
  const list = N.listOf({ rows: ROWS, bundled: BUNDLED, notes });
  assert.deepEqual(list[0].fixed, [{ kind: 'bug', text: 'Labels overlap', by: 'Aldo' }]);
  assert.deepEqual(list[1].fixed, [{ kind: 'issue', text: 'App one', by: 'Ergi' }]);
});

test('words: the key a fixed note keeps, a version\'s heading, where a change is', () => {
  assert.equal(N.fixedKey('extension', '7.18.0'), 'extension 7.18.0');
  assert.equal(N.heading({ product: 'extension', version: '7.18.0', date: '2026-12-15' }), 'Extension 7.18.0 · 15 Dec');
  assert.equal(N.heading({ product: 'app', version: '1.0.0', date: '2027-01-03' }), 'App 1.0.0 · 3 Jan');
  assert.deepEqual(['extension', 'app', 'both', 'database', 'x'].map(N.whereLabel), ['Extension', 'App', 'Both', 'Database', '']);
});

test('the "Updated" message: only when this copy is newer than the one last shown, never on a first install', () => {
  assert.equal(N.unseen(null, '7.18.0'), false);
  assert.equal(N.unseen('', '7.18.0'), false);
  assert.equal(N.unseen('7.17.0', '7.18.0'), true);
  assert.equal(N.unseen('7.18.0', '7.18.0'), false);
  assert.equal(N.unseen('7.19.0', '7.18.0'), false, 'an older copy loaded again');
});

test('the filters: All, Extension, App', () => {
  const list = N.listOf({ rows: ROWS, bundled: BUNDLED, notes: [] });
  assert.equal(N.filter(list, 'all').length, 3);
  assert.deepEqual(N.filter(list, 'extension').map(e => e.version), ['7.18.0', '7.17.0']);
  assert.deepEqual(N.filter(list, 'app').map(e => e.version), ['1.0.0']);
  assert.equal(N.filter(list, 'nonsense').length, 3, 'an unknown filter is All');
});
