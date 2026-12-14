/* ------------------------------------------------------------------
 * The release part of ./release.sh (docs/plans/whats-new-and-notes.md §3.2):
 * the notes in changes/ pick the next version; it goes into manifest.json,
 * the version's entry goes on top of core/changelog.js, and the notes are
 * deleted. Every note is read and checked before anything is written, so a
 * release that can't finish leaves the files as they were.
 *
 *   node scripts/release-notes.mjs            release (today, Tirana time)
 *   node scripts/release-notes.mjs --major    raise the major number
 *   node scripts/release-notes.mjs --check    say the next version, change nothing
 *
 * ./release.sh runs it on main only, then commits "Release <version>",
 * tags v<version> and builds the zip.
 * ------------------------------------------------------------------ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const SK = require(path.join(ROOT, 'core/util.js'));
require(path.join(ROOT, 'core/update.js'));
require(path.join(ROOT, 'core/changes.js'));
const C = SK.changes;

const CHANGELOG = 'core/changelog.js';
const VERSION_KEY = /("version"\s*:\s*")([^"]*)(")/;

/* the whole of core/changelog.js */
export function changelogFile(entries) {
  const json = JSON.stringify(entries, null, 2).replace(/\n/g, '\n  ');
  return '/* written by ./release.sh: never by hand (docs/plans/whats-new-and-notes.md §3.3) */\n'
    + '(function (root) {\n'
    + '  \'use strict\';\n'
    + '  const SK = root.SK = root.SK || {};\n'
    + `  SK.changelog = { product: 'extension', entries: ${json} };\n`
    + '})(typeof globalThis !== \'undefined\' ? globalThis : this);\n';
}

/* the entries core/changelog.js holds now */
export function readChangelog(dir) {
  const box = {};
  vm.runInNewContext(fs.readFileSync(path.join(dir, CHANGELOG), 'utf8'), box);
  const log = box.SK && box.SK.changelog;
  if (!log || !Array.isArray(log.entries)) throw new Error(`${CHANGELOG} has no SK.changelog.entries`);
  return JSON.parse(JSON.stringify(log.entries));
}

/* the notes waiting in changes/, read and checked; throws naming every bad file */
export function notesIn(dir) {
  const folder = path.join(dir, 'changes');
  const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter(f => f.endsWith('.md')).sort() : [];
  const notes = [];
  const errors = [];
  for (const f of files) {
    try { notes.push(C.parseNote(fs.readFileSync(path.join(folder, f), 'utf8'), 'changes/' + f)); }
    catch (e) { errors.push(e.message); }
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return notes;
}

/* Release what changes/ holds -> { version, entry, removed } */
export function releaseIn(dir, { date, major = false } = {}) {
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const current = JSON.parse(manifest).version;
  const notes = notesIn(dir);
  const version = C.nextVersion(current, notes, { major });
  const entry = C.entryOf(version, date, notes);
  const entries = [entry].concat(readChangelog(dir));
  const problems = C.checkEntries(entries);
  if (problems.length) throw new Error('The changelog would be wrong:\n' + problems.join('\n'));
  if (!VERSION_KEY.test(manifest)) throw new Error('manifest.json has no "version"');

  fs.writeFileSync(manifestPath, manifest.replace(VERSION_KEY, `$1${version}$3`));
  fs.writeFileSync(path.join(dir, CHANGELOG), changelogFile(entries));
  const removed = notes.map(n => n.file);
  for (const f of removed) fs.unlinkSync(path.join(dir, f));
  return { version, entry, removed };
}

/* today in Tirana, as 2026-12-15 */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tirane' }).format(new Date());

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--check')) {
      const notes = notesIn(ROOT);
      const current = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')).version;
      console.log(notes.length ? `next version ${C.nextVersion(current, notes, { major: args.includes('--major') })} (${notes.length} notes)` : 'nothing to release');
    } else {
      const out = releaseIn(ROOT, { date: today(), major: args.includes('--major') });
      console.log(`released ${out.version}`);
    }
  } catch (e) {
    console.error('Stopped: ' + e.message);
    process.exit(1);
  }
}
