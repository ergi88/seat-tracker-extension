#!/bin/sh
# Release Seat Tracker and build seat-tracker.zip, the package to upload to
# the Chrome Web Store.
#
#   ./release.sh              release, then build the zip (on main only)
#   ./release.sh --major      the same, raising the major number
#   ./release.sh --zip-only   build the zip of the current version again
#
# The release (docs/plans/whats-new-and-notes.md §3.2, scripts/release-notes.mjs):
# the notes in changes/ pick the next version (any feature: minor, only fixes:
# patch), it goes into manifest.json, the version's entry goes on top of
# core/changelog.js and the notes are deleted; then it commits "Release <v>"
# and tags v<v>. Branches never change the version. Push main afterwards.
#
# The zip holds only what the extension runs, with manifest.json at its root
# (the Store refuses a zip whose manifest is inside a folder): manifest.json,
# background.js and the folders in SHIP below. The docs, tests, database
# schema, knowledge graph and Claude notes stay out.
#
# Before zipping it checks the package: every file the extension names
# (manifest.json, the service worker's importScripts, the pages' scripts and
# styles, chrome.runtime.getURL, the scripts the worker registers for
# StubHub) is in it, the description fits the Store's
# 132 characters, and no email address or secret key slipped in. It lists
# any shipped file nothing names, so dead files don't ship unnoticed.
#
# Needs node, and zip or, on Windows (Git Bash has no zip), the tar.exe that
# comes with Windows 10 and later.
#
# Then: Chrome Web Store Developer Dashboard -> Seat Tracker -> Package ->
# Upload new package -> seat-tracker.zip -> Submit for review. Then require
# the version in the popup's Updates section, as before.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
zipfile="$here/seat-tracker.zip"
cd "$here"

# what the extension runs; nothing else goes in the zip
SHIP="manifest.json background.js bg core sites content ui popup help icons offscreen"

zip_only=""
major=""
for a in "$@"; do
  case "$a" in
    --zip-only) zip_only=1 ;;
    --major) major="--major" ;;
    *) echo "Stopped: unknown option $a (use --zip-only or --major)." >&2; exit 1 ;;
  esac
done

if [ -z "$zip_only" ]; then
  branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "")
  if [ "$branch" != "main" ]; then
    echo "Stopped: releases are made on main (this is ${branch:-not a git checkout})." >&2
    exit 1
  fi
  if [ -n "$(git status --porcelain -- . ':!changes')" ]; then
    echo "Stopped: commit or stash the changes first:" >&2
    git status --short -- . ':!changes' | sed 's/^/  /' >&2
    exit 1
  fi
  node scripts/release-notes.mjs $major
  version=$(node -p "require('./manifest.json').version")
  git add -A manifest.json core/changelog.js changes
  git commit -q -m "Release $version"
  git tag "v$version"
  echo "Released $version: committed and tagged v$version (push main and the tag when the Store has it)."
fi

version=$(node -p "require('./manifest.json').version")

# what is not committed would be in the zip but not on GitHub
if [ -d .git ] && [ -n "$(git status --porcelain)" ]; then
  echo "Note: there are changes not committed yet (they go in the zip):"
  git status --short | sed 's/^/  /'
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
stage="$tmp/stage"
mkdir "$stage"
for f in $SHIP; do cp -R "$f" "$stage/"; done
find "$stage" \( -name .DS_Store -o -name '*.zip' -o -name '*.md' \) -exec rm -f {} +

# check the package: what it names is there, what the Store limits, what never ships
cat > "$tmp/check.js" <<'EOF'
const fs = require('fs');
const path = require('path');
const root = process.argv[2];
const rel = p => path.relative(root, p).split(path.sep).join('/');
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else files.push(rel(p));
  }
})(root);
const text = f => fs.readFileSync(path.join(root, f), 'utf8');
const m = JSON.parse(text('manifest.json'));
const problems = [];
const named = new Map();                  // file -> where it is named
const name = (p, from) => {
  if (!p || /^(https?:|data:|mailto:|chrome:|#)/.test(p)) return;
  const f = path.posix.normalize(String(p).split(/[?#]/)[0].replace(/^\//, ''));
  if (f && !named.has(f)) named.set(f, from);
};

if (m.manifest_version !== 3) problems.push('manifest_version must be 3');
if (!/^\d{1,5}(\.\d{1,5}){0,3}$/.test(String(m.version))) problems.push(`version "${m.version}" is not one Chrome accepts`);
if (String(m.name || '').length > 75) problems.push(`the name is ${m.name.length} characters; the Store allows 75`);
if (String(m.description || '').length > 132) problems.push(`the description is ${m.description.length} characters; the Store allows 132`);
if (m.key) problems.push('manifest.json has a "key": the Store refuses it');
if (m.update_url) problems.push('manifest.json has an "update_url": the Store sets its own');

name(m.background && m.background.service_worker, 'manifest.json');
name(m.action && m.action.default_popup, 'manifest.json');
for (const i of Object.values((m.action && m.action.default_icon) || {})) name(i, 'manifest.json');
for (const i of Object.values(m.icons || {})) name(i, 'manifest.json');
for (const c of m.content_scripts || []) for (const f of [].concat(c.js || [], c.css || [])) name(f, 'manifest.json');
for (const w of m.web_accessible_resources || []) for (const f of w.resources || []) name(f, 'manifest.json');

const sw = m.background && m.background.service_worker;
if (sw && files.includes(sw)) {
  const imp = /importScripts\(([\s\S]*?)\);/.exec(text(sw));
  if (imp) for (const x of imp[1].matchAll(/'([^']+)'/g)) name(x[1], sw);
}
for (const f of files) {
  if (f.endsWith('.html')) {
    for (const x of text(f).matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      if (!/^(https?:|data:|mailto:|chrome:|#)/.test(x[1])) name(path.posix.join(path.posix.dirname(f), x[1]), f);
    }
  } else if (f.endsWith('.js')) {
    const s = text(f);
    for (const x of s.matchAll(/getURL\(\s*['"`]([^'"`$]+)['"`]/g)) name(x[1], f);
    for (const x of s.matchAll(/\b(?:path|url):\s*['"`]([\w\/.-]+\.(?:html|css|js|png))/g)) name(x[1], f);
  }
}
/* scripts the worker registers itself (chrome.scripting.registerContentScripts,
   e.g. bg/stubhub.js's lists for the optional StubHub host) */
for (const f of files) {
  if (!f.endsWith('.js')) continue;
  const s = text(f);
  if (!/registerContentScripts\(/.test(s)) continue;
  for (const x of s.matchAll(/['"`]((?:core|sites|content|ui)\/[\w\/.-]+\.(?:js|css))['"`]/g)) name(x[1], f);
}

for (const [f, from] of named) if (!files.includes(f)) problems.push(`${f} is named in ${from} but is not in the package`);

/* never ship an email address or a secret key */
for (const f of files) {
  if (!/\.(js|html|css|json)$/.test(f)) continue;
  const s = text(f);
  if (/[a-z0-9._%+-]+@(gmail|googlemail|yahoo|hotmail|outlook|icloud)\.[a-z.]+/i.test(s)) problems.push(`${f} holds an email address`);
  if (/sb_secret_|service_role"?\s*:|eyJhbGciOi/.test(s)) problems.push(`${f} looks like it holds a secret key`);
}

const loose = files.filter(f => f !== 'manifest.json' && !named.has(f));
if (loose.length) console.log(`Note: shipped, but nothing names ${loose.length === 1 ? 'it' : 'them'} (check ${loose.length === 1 ? 'it is' : 'they are'} needed): ${loose.join(', ')}`);
if (problems.length) {
  console.error('Stopped:\n  ' + problems.join('\n  '));
  process.exit(1);
}
EOF
node "$tmp/check.js" "$stage"

wintar=""
if [ -n "${SYSTEMROOT:-}" ] && command -v cygpath >/dev/null 2>&1; then
  wintar="$(cygpath -u "$SYSTEMROOT")/System32/tar.exe"
fi

# zip what is inside the stage, so manifest.json sits at the zip's root
rm -f "$zipfile"
cd "$stage"
if command -v zip >/dev/null 2>&1; then
  zip -rqX "$zipfile" $SHIP
elif [ -n "$wintar" ] && [ -x "$wintar" ]; then
  "$wintar" -a -cf "$(cygpath -w "$zipfile")" $SHIP    # .zip -> zip format
else
  echo "Stopped: needs zip (or, on Windows, C:\\Windows\\System32\\tar.exe)." >&2
  exit 1
fi
cd "$here"

if ! unzip -Z1 "$zipfile" | grep -qx 'manifest.json'; then
  rm -f "$zipfile"
  echo "Stopped: manifest.json is not at the root of the zip." >&2
  exit 1
fi

files=$(unzip -Z1 "$zipfile" | grep -cv '/$')
size=$(du -h "$zipfile" | cut -f1 | tr -d ' ')
echo "seat-tracker.zip: version $version, $files files, $size, manifest.json at its root."
echo "Next: Chrome Web Store Developer Dashboard -> Seat Tracker -> Package -> Upload new package -> seat-tracker.zip -> Submit for review."
echo "(The Store refuses a version it already has: every ./release.sh raises it from the notes; --zip-only rebuilds the same one.)"
