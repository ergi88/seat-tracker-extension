/* Run with:  node --test tests/
 *
 * The extension's release (scripts/release-notes.mjs, run by ./release.sh on
 * main; docs/plans/whats-new-and-notes.md §3.2): the version from the notes,
 * the entry on top of core/changelog.js, the notes gone. A release that
 * can't finish writes nothing.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/update.js'));
require(path.join(ROOT, 'core/changes.js'));
const R = import(pathToFileURL(path.join(ROOT, 'scripts/release-notes.mjs')).href);

const note = (type, where, by, text) => `---\ntype: ${type}\nwhere: ${where}\nby: ${by}\n---\n${text}\n`;
const MANIFEST = '{\n  "manifest_version": 3,\n  "name": "Seat Tracker",\n  "version": "7.17.0",\n  "minimum_chrome_version": "116"\n}\n';

async function repo(notes) {
  const { changelogFile } = await R;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-release-'));
  fs.mkdirSync(path.join(dir, 'core'));
  fs.mkdirSync(path.join(dir, 'changes'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), MANIFEST);
  fs.writeFileSync(path.join(dir, 'core/changelog.js'), changelogFile([]));
  fs.writeFileSync(path.join(dir, 'changes/.gitkeep'), '');
  for (const [name, text] of Object.entries(notes)) fs.writeFileSync(path.join(dir, 'changes', name), text);
  return dir;
}
const snapshot = dir => ['manifest.json', 'core/changelog.js', ...fs.readdirSync(path.join(dir, 'changes')).map(f => 'changes/' + f)]
  .map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);

test('a release: the version from the notes, the entry on top, the notes gone', async () => {
  const { releaseIn, readChangelog } = await R;
  const dir = await repo({ 'ergi-a.md': note('feature', 'extension', 'Ergi', 'A margin box.'), 'aldo-b.md': note('fix', 'database', 'Aldo', 'Names fixed.') });
  const out = releaseIn(dir, { date: '2026-12-15' });
  assert.equal(out.version, '7.18.0');
  assert.deepEqual(out.removed.sort(), ['changes/aldo-b.md', 'changes/ergi-a.md']);
  const manifest = fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8');
  assert.equal(JSON.parse(manifest).version, '7.18.0');
  assert.equal(manifest, MANIFEST.replace('7.17.0', '7.18.0'), 'the rest of manifest.json as it was');
  assert.deepEqual(readChangelog(dir)[0], {
    version: '7.18.0', date: '2026-12-15', items: [
      { type: 'feature', where: 'extension', by: 'Ergi', text: 'A margin box.' },
      { type: 'fix', where: 'database', by: 'Aldo', text: 'Names fixed.' }
    ]
  });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'changes')), ['.gitkeep']);

  fs.writeFileSync(path.join(dir, 'changes/ergi-c.md'), note('fix', 'extension', 'Ergi', 'A fix.'));
  assert.equal(releaseIn(dir, { date: '2026-12-16' }).version, '7.18.1');
  assert.deepEqual(readChangelog(dir).map(e => e.version), ['7.18.1', '7.18.0'], 'newest first');
});

test('one malformed note: nothing is written', async () => {
  const { releaseIn } = await R;
  const dir = await repo({ 'ergi-a.md': note('feature', 'extension', 'Ergi', 'Good.'), 'ergi-b.md': note('tweak', 'extension', 'Ergi', 'Bad.') });
  const before = snapshot(dir);
  assert.throws(() => releaseIn(dir, { date: '2026-12-15' }), /ergi-b\.md: type must be feature or fix/);
  assert.deepEqual(snapshot(dir), before);
});

test('no notes: nothing to release', async () => {
  const { releaseIn } = await R;
  const dir = await repo({});
  const before = snapshot(dir);
  assert.throws(() => releaseIn(dir, { date: '2026-12-15' }), /nothing to release/);
  assert.deepEqual(snapshot(dir), before);
});

test('--major', async () => {
  const { releaseIn } = await R;
  const dir = await repo({ 'ergi-a.md': note('fix', 'extension', 'Ergi', 'A fix.') });
  assert.equal(releaseIn(dir, { date: '2026-12-15', major: true }).version, '8.0.0');
});

test('the changelog file loads in the worker and in node', async () => {
  const { changelogFile } = await R;
  const entries = [{ version: '7.17.0', date: '2026-12-11', items: [{ type: 'feature', where: 'extension', by: 'Aldo', text: 'StubHub.' }] }];
  const vm = require('node:vm');
  const box = {};
  vm.runInNewContext(changelogFile(entries), box);
  assert.equal(box.SK.changelog.product, 'extension');
  assert.deepEqual(JSON.parse(JSON.stringify(box.SK.changelog.entries)), entries);
  assert.match(changelogFile(entries), /never by hand/);
});
