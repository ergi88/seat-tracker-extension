/* Run with:  node --test tests/
 *
 * This repo keeps the rules of docs/plans/whats-new-and-notes.md §3.5: every
 * note in changes/ reads, the changelog is well formed with manifest.json's
 * version on top, and a branch that changes code adds a note.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/update.js'));
require(path.join(ROOT, 'core/changes.js'));
const C = SK.changes;
const R = import(pathToFileURL(path.join(ROOT, 'scripts/release-notes.mjs')).href);

const FORMAT = 'changes/<who>-<short-name>.md:\n---\ntype: feature        (or fix)\nwhere: extension     (or app, both, database)\nby: <your name>\n---\nOne to three plain sentences about what someone using Seat Tracker sees.';

test('every note in changes/ reads', async () => {
  const { notesIn } = await R;
  assert.doesNotThrow(() => notesIn(ROOT));
});

test('the changelog has a valid shape and its newest version is manifest.json\'s', async () => {
  const { readChangelog } = await R;
  const entries = readChangelog(ROOT);
  assert.deepEqual(C.checkEntries(entries), []);
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')).version;
  assert.ok(entries.length, 'core/changelog.js has at least one entry');
  assert.equal(entries[0].version, version, 'the newest entry is the version manifest.json says (only ./release.sh changes either)');
});

test('a branch that changes code adds a note', () => {
  const git = args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const r = C.noteCheck(git);
  assert.ok(!r.missing, `This branch changes ${r.missing ? r.missing.slice(0, 8).join(', ') + (r.missing.length > 8 ? '…' : '') : ''} without a note. Add one:\n${FORMAT}`);
});
