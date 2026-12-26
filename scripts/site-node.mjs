/* ------------------------------------------------------------------
 * The extension's site adapters (sites/*.js) in Node, for the scripts that
 * read an event with no browser (scripts/site-check.mjs, seatsio-map.mjs;
 * docs/maps.md). Their network is Node's fetch with the same manners as the
 * extension's bg/net.js: one request at a time, at least 800 ms apart, and
 * an error "HTTP <status> for <url>" the adapters understand.
 * ------------------------------------------------------------------ */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

/* the extension's load order (background.js importScripts), pure files only */
const FILES = ['core/config.js', 'core/util.js', 'core/rules.js', 'core/registry.js', 'core/profit.js', 'core/names.js', 'core/maps.js',
  'sites/ebileta.js', 'sites/efinity.js', 'sites/posttick.js'];
for (const f of FILES) require(path.join(ROOT, f));
export const SK = globalThis.SK;

const GAP_MS = 800;
const TIMEOUT_MS = 30000;
let last = 0;
let chain = Promise.resolve();

function request(url, read) {
  const run = chain.then(async () => {
    const wait = GAP_MS - (Date.now() - last);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0 (Seat Tracker venue check)', 'accept-language': 'en' } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await read(res);
    } catch (e) {
      if (e.name === 'AbortError') throw new Error(`timed out: ${url}`);
      throw e;
    } finally {
      clearTimeout(timer);
      last = Date.now();
    }
  });
  chain = run.catch(() => {});
  return run;
}

export const net = {
  text: url => request(url, r => r.text()),
  json: url => request(url, r => r.json()),
  buffer: url => request(url, r => r.arrayBuffer())
};

/* an adapter's context: the network above, a cache for this run only */
export function ctx() {
  const cache = new Map();
  return { net, cacheGet: async k => cache.get(k), cacheSet: async (k, v) => { cache.set(k, v); } };
}

/* a link -> { site, ev } as the extension registers it (bg/events.js registerFromUrl) */
export function eventOf(url) {
  const clean = String(url || '').trim();
  const hit = SK.eventForUrl(clean);
  if (!hit) {
    throw new Error(`That link is not an event page on ${SK.siteList().map(x => x.label).join(', ')}. `
      + 'viagogo and StubHub are read on a PC, in the browser (their pages refuse scripts).');
  }
  const site = SK.site(hit.site);
  const extra = site.extraFromUrl ? site.extraFromUrl(clean) : {};
  return { site, ev: { key: hit.key, site: hit.site, siteId: hit.siteId, title: '', date: '', sectors: [], extra } };
}
