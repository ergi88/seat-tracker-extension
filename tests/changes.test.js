/* Run with:  node --test tests/
 *
 * Versions and changes (docs/plans/whats-new-and-notes.md §3): every change
 * adds a note to changes/, and the release picks the version from the notes.
 * A note written on Windows reads the same as one written on a Mac, a wrong
 * note names its file, and the check for a missing note skips where there is
 * no history to compare with (a depth-1 checkout on GitHub Actions).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/update.js'));
require(path.join(ROOT, 'core/changes.js'));
const C = SK.changes;

const NOTE = '---\ntype: feature\nwhere: extension\nby: Ergi\n---\nThe drawer has a margin box.\n';
const note = (type, where, by, text) => `---\ntype: ${type}\nwhere: ${where}\nby: ${by}\n---\n${text}\n`;

test('a note: its front matter and its text', () => {
  assert.deepEqual(C.parseNote(NOTE, 'changes/ergi-margin.md'),
    { type: 'feature', where: 'extension', by: 'Ergi', text: 'The drawer has a margin box.', file: 'changes/ergi-margin.md' });
  assert.equal(C.parseNote(note('fix', 'both', 'Aldo', 'Two lines\nof text,   spaced.'), 'x.md').text, 'Two lines of text, spaced.');
});

test('a note written on Windows reads the same (CRLF, BOM, spaces, upper case)', () => {
  const win = '﻿---  \r\nType: Feature\r\nwhere: Extension \r\nby: Ergi\r\n---\r\nThe drawer has a margin box.\r\n';
  assert.deepEqual(C.parseNote(win, 'x.md'), C.parseNote(NOTE, 'x.md'));
});

test('a malformed note says which file and what', () => {
  assert.throws(() => C.parseNote('no front matter', 'changes/a.md'), /changes\/a\.md: .*front matter/);
  assert.throws(() => C.parseNote('---\ntype: fix\n', 'changes/a2.md'), /changes\/a2\.md: .*front matter/);
  assert.throws(() => C.parseNote(NOTE.replace('feature', 'tweak'), 'b.md'), /b\.md: type must be feature or fix/);
  assert.throws(() => C.parseNote(NOTE.replace('extension', 'web'), 'c.md'), /c\.md: where must be extension, app, both or database/);
  assert.throws(() => C.parseNote(NOTE.replace('by: Ergi\n', ''), 'd.md'), /d\.md: by is missing/);
  assert.throws(() => C.parseNote(NOTE.replace('Ergi', 'x'.repeat(41)), 'd2.md'), /d2\.md: by is longer than 40/);
  assert.throws(() => C.parseNote(NOTE.replace('The drawer has a margin box.', ''), 'e.md'), /e\.md: .*text/);
  assert.throws(() => C.parseNote(NOTE.replace('The drawer has a margin box.', 'y'.repeat(601)), 'f.md'), /f\.md: .*600/);
});

test('the next version: a feature raises the minor, fixes the patch, --major the major, the floor first', () => {
  const f = { type: 'feature' }, x = { type: 'fix' };
  assert.equal(C.nextVersion('7.17.0', [x, f]), '7.18.0');
  assert.equal(C.nextVersion('7.17.3', [f]), '7.18.0');
  assert.equal(C.nextVersion('7.17.0', [x, x]), '7.17.1');
  assert.equal(C.nextVersion('7.9.0', [f]), '7.10.0');
  assert.equal(C.nextVersion('7.17', [x]), '7.17.1', 'a missing part counts as 0');
  assert.equal(C.nextVersion('7.17.2', [x], { major: true }), '8.0.0');
  assert.equal(C.nextVersion('0.1.0', [x], { floor: '1.0.0' }), '1.0.0');
  assert.equal(C.nextVersion('0.1.0', [f], { floor: '1.0.0' }), '1.0.0');
  assert.equal(C.nextVersion('1.0.0', [x], { floor: '1.0.0' }), '1.0.1');
  assert.throws(() => C.nextVersion('7.17.0', []), /nothing to release/);
});

test('an entry: features first, then fixes, each in file order', () => {
  const notes = [
    C.parseNote(note('fix', 'app', 'Aldo', 'Fix one.'), 'changes/a.md'),
    C.parseNote(note('feature', 'extension', 'Ergi', 'Feature one.'), 'changes/b.md'),
    C.parseNote(note('feature', 'database', 'Aldo', 'Feature two.'), 'changes/c.md')
  ];
  assert.deepEqual(C.entryOf('7.18.0', '2026-12-15', notes), {
    version: '7.18.0', date: '2026-12-15', items: [
      { type: 'feature', where: 'extension', by: 'Ergi', text: 'Feature one.' },
      { type: 'feature', where: 'database', by: 'Aldo', text: 'Feature two.' },
      { type: 'fix', where: 'app', by: 'Aldo', text: 'Fix one.' }
    ]
  });
});

test('checkEntries: version and date shapes, known types and places, newest first, no version twice', () => {
  const item = { type: 'feature', where: 'extension', by: 'Ergi', text: 'x' };
  const e = (version, date, items) => ({ version, date, items: items || [item] });
  assert.deepEqual(C.checkEntries([]), []);
  assert.deepEqual(C.checkEntries([e('7.18.0', '2026-12-15'), e('7.17.0', '2026-12-11')]), []);
  assert.equal(C.checkEntries([e('7.x', '2026-12-15')]).length, 1, 'a bad version');
  assert.equal(C.checkEntries([e('7.18.0', '15 Dec')]).length, 1, 'a bad date');
  assert.equal(C.checkEntries([e('7.18.0', '2026-12-15', [])]).length, 1, 'no items');
  assert.equal(C.checkEntries([e('7.18.0', '2026-12-15', [Object.assign({}, item, { where: 'web' })])]).length, 1, 'an unknown place');
  assert.equal(C.checkEntries([e('7.18.0', '2026-12-15', [Object.assign({}, item, { type: 'tweak' })])]).length, 1, 'an unknown type');
  assert.equal(C.checkEntries([e('7.17.0', '2026-12-11'), e('7.18.0', '2026-12-15')]).length, 1, 'not newest first');
  assert.equal(C.checkEntries([e('7.18.0', '2026-12-15'), e('7.18.0', '2026-12-15')]).length, 1, 'a version twice');
  assert.equal(C.checkEntries(null).length, 1, 'not a list');
});

test('which changes need a note', () => {
  assert.equal(C.needsNote(['README.md', 'docs/plans/x.md', 'tests/a.test.js', 'changes/e.md', 'graphify-out/g.json', '.omc/s.json', '.superpowers/l.md', '.claude/x.json', 'src/shared/sk/core-util.js']), false);
  assert.equal(C.needsNote([]), false);
  assert.equal(C.needsNote(['core/score.js']), true);
  assert.equal(C.needsNote(['src/routes/Settings.svelte']), true);
  assert.equal(C.needsNote(['supabase/schema.sql']), true);
});

test('the note check: skipped without history, on main, or on a release; else a note is needed', () => {
  const git = map => args => { const k = args.join(' '); if (!(k in map)) throw new Error('no ' + k); return map[k]; };
  assert.ok(C.noteCheck(git({})).skip, 'no git or no history (a depth-1 checkout)');
  assert.ok(C.noteCheck(git({ 'rev-parse --abbrev-ref HEAD': 'main\n' })).skip, 'on main');
  assert.ok(C.noteCheck(git({ 'rev-parse --abbrev-ref HEAD': 'HEAD\n' })).skip, 'detached (CI)');
  const base = { 'rev-parse --abbrev-ref HEAD': 'ergi\n', 'log -1 --format=%s': 'wip\n', 'merge-base HEAD origin/main': 'abc\n' };
  const w = extra => git(Object.assign({}, base, extra));
  assert.ok(C.noteCheck(w({ 'log -1 --format=%s': 'Release 7.18.0\n' })).skip, 'a release commit');
  assert.ok(C.noteCheck(git({ 'rev-parse --abbrev-ref HEAD': 'ergi\n', 'log -1 --format=%s': 'wip\n' })).skip, 'no base to compare with');
  assert.deepEqual(C.noteCheck(w({ 'diff --name-only abc': 'core/score.js\nREADME.md\n', 'ls-files --others --exclude-standard': '' })), { missing: ['core/score.js'] });
  assert.deepEqual(C.noteCheck(w({ 'diff --name-only abc': 'core/score.js\n', 'ls-files --others --exclude-standard': 'changes/ergi-x.md\n' })), { ok: true });
  assert.deepEqual(C.noteCheck(w({ 'diff --name-only abc': 'README.md\n', 'ls-files --others --exclude-standard': '' })), { ok: true }, 'docs only');
  const local = { 'rev-parse --abbrev-ref HEAD': 'ergi\n', 'log -1 --format=%s': 'wip\n', 'merge-base HEAD main': 'def\n', 'diff --name-only def': 'changes/a.md\ncore/x.js\n', 'ls-files --others --exclude-standard': '' };
  assert.deepEqual(C.noteCheck(git(local)), { ok: true }, 'no origin: the local main');
});
