/* ------------------------------------------------------------------
 * Seat Tracker - notes of changes and the version they make
 * (docs/plans/whats-new-and-notes.md §3)
 *
 * A branch never touches the version. Every change adds one note to
 * changes/ in the repo it changes:
 *
 *   changes/ergi-margin-box.md
 *   ---
 *   type: feature            feature | fix
 *   where: extension         extension | app | both | database
 *   by: Ergi
 *   ---
 *   One to three plain sentences about what someone using Seat Tracker sees.
 *
 * The release, on main, reads the notes and picks the next version: any
 * feature raises the minor number, only fixes the patch, --major the major.
 * It writes the version's changelog entry and deletes the notes.
 *
 * The tests of both repos use noteCheck to refuse a branch that changes code
 * without a note. Pure: copied to the phone app (scripts/sync-core.mjs).
 * ------------------------------------------------------------------ */
(function (root) {
  'use strict';
  const SK = root.SK = root.SK || {};

  const TYPES = ['feature', 'fix'];
  const WHERE = ['extension', 'app', 'both', 'database'];
  const BY_MAX = 40;
  const TEXT_MAX = 600;
  const VERSION_RE = /^\d{1,5}(\.\d{1,5}){0,3}$/;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  /* the note in a file -> { type, where, by, text, file }; throws "<file>: what is wrong" */
  function parseNote(raw, file) {
    const bad = what => { throw new Error(`${file}: ${what}`); };
    const lines = String(raw || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
    if ((lines[0] || '').trim() !== '---') bad('it must start with front matter between two "---" lines');
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end < 0) bad('its front matter has no closing "---" line');
    const front = {};
    for (const line of lines.slice(1, end)) {
      if (!line.trim()) continue;
      const m = /^\s*([A-Za-z]+)\s*:\s*(.*?)\s*$/.exec(line);
      if (!m) bad(`"${line.trim()}" is not "name: value"`);
      front[m[1].toLowerCase()] = m[2];
    }
    const type = String(front.type || '').toLowerCase();
    const where = String(front.where || '').toLowerCase();
    const by = String(front.by || '').trim();
    if (!TYPES.includes(type)) bad('type must be feature or fix');
    if (!WHERE.includes(where)) bad('where must be extension, app, both or database');
    if (!by) bad('by is missing (who made the change)');
    if (by.length > BY_MAX) bad(`by is longer than ${BY_MAX} characters`);
    const text = lines.slice(end + 1).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) bad('it has no text under the front matter');
    if (text.length > TEXT_MAX) bad(`its text is ${text.length} characters; keep it to ${TEXT_MAX}`);
    return { type, where, by, text, file };
  }

  const parts = v => {
    const p = String(v || '0').split('.').map(n => parseInt(n, 10) || 0);
    while (p.length < 3) p.push(0);
    return p;
  };

  /* the version a release of these notes makes */
  function nextVersion(current, notes, opts = {}) {
    if (!notes || !notes.length) throw new Error('nothing to release: changes/ has no notes');
    if (opts.floor && SK.update.compare(current, opts.floor) < 0) return parts(opts.floor).slice(0, 3).join('.');
    const [maj, min, pat] = parts(current);
    if (opts.major) return `${maj + 1}.0.0`;
    if (notes.some(n => n.type === 'feature')) return `${maj}.${min + 1}.0`;
    return `${maj}.${min}.${pat + 1}`;
  }

  /* the changelog entry of a release: features first, then fixes, each in file order */
  function entryOf(version, date, notes) {
    const byFile = (a, b) => String(a.file || '').localeCompare(String(b.file || ''));
    const items = TYPES.flatMap(t => notes.filter(n => n.type === t).sort(byFile))
      .map(n => ({ type: n.type, where: n.where, by: n.by, text: n.text }));
    return { version, date, items };
  }

  /* what is wrong with a changelog's entries ([] = nothing) */
  function checkEntries(entries) {
    if (!Array.isArray(entries)) return ['the changelog entries are not a list'];
    const out = [];
    const seen = new Set();
    entries.forEach((e, i) => {
      const at = `entry ${i + 1}${e && e.version ? ` (${e.version})` : ''}`;
      if (!e || !VERSION_RE.test(String(e.version))) { out.push(`${at}: the version is not like 7.18.0`); return; }
      if (seen.has(e.version)) out.push(`${at}: the version is there twice`);
      seen.add(e.version);
      if (!DATE_RE.test(String(e.date)) || isNaN(Date.parse(e.date))) out.push(`${at}: the date is not like 2026-12-15`);
      if (!Array.isArray(e.items) || !e.items.length) out.push(`${at}: it has no items`);
      else e.items.forEach((it, j) => {
        if (!it || !TYPES.includes(it.type) || !WHERE.includes(it.where) || !String(it.by || '').trim() || !String(it.text || '').trim()) {
          out.push(`${at}: item ${j + 1} needs a known type and place, who and a text`);
        }
      });
      const prev = entries[i - 1];
      if (prev && VERSION_RE.test(String(prev.version)) && SK.update.compare(prev.version, e.version) <= 0 && prev.version !== e.version) {
        out.push(`${at}: newest first — it is newer than the entry above it`);
      }
    });
    return out;
  }

  /* files whose change is described elsewhere or not at all: docs, tests,
   * notes, tool state, and the app's copies of the extension's core */
  const NO_NOTE = [/^changes\//, /^docs\//, /^tests\//, /\.md$/i, /^graphify-out\//, /^\.omc\//, /^\.superpowers\//, /^\.claude\//, /^src\/shared\/sk\//];
  const needs = f => !!f && !NO_NOTE.some(re => re.test(f));
  const needsNote = files => (files || []).some(needs);

  /* Does this branch change code without a note? git(args) -> its output,
   * throwing when git can't answer (no git, no history: then it skips). */
  function noteCheck(git) {
    const run = args => { try { return String(git(args)); } catch (e) { return null; } };
    const branch = (run(['rev-parse', '--abbrev-ref', 'HEAD']) || '').trim();
    if (!branch) return { skip: 'no git here' };
    if (branch === 'main' || branch === 'HEAD') return { skip: `on ${branch}` };
    if (/^Release /.test((run(['log', '-1', '--format=%s']) || '').trim())) return { skip: 'a release commit' };
    const base = (run(['merge-base', 'HEAD', 'origin/main']) || run(['merge-base', 'HEAD', 'main']) || '').trim();
    if (!base) return { skip: 'no main to compare with' };
    const list = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
    const files = [...new Set(list(run(['diff', '--name-only', base])).concat(list(run(['ls-files', '--others', '--exclude-standard']))))];
    if (files.some(f => /^changes\/[^/]+\.md$/.test(f))) return { ok: true };
    const missing = files.filter(needs);
    return missing.length ? { missing } : { ok: true };
  }

  SK.changes = { TYPES, WHERE, parseNote, nextVersion, entryOf, checkEntries, needsNote, noteCheck };
  if (typeof module === 'object' && module.exports) module.exports = SK;
})(globalThis);
