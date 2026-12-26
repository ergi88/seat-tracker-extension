/* ------------------------------------------------------------------
 * Ask a team PC to read an event's page (docs/plans/venue-maps.md §4a).
 *
 * posttick.com turns scripts away (a Cloudflare check), so a phone's Claude
 * session can't read its event pages. A PC can: in Chrome, as the extension
 * always does. This sends the phone command "track <link> ref=<id>" to your
 * shortcuts topic; the PC holding the commands lease tracks the event, reads
 * its page and answers on your ntfy topic (COMMANDS.md, track). The answer's
 * last line holds the page's facts as JSON; they are printed and saved, for
 * scripts/site-check.mjs and seatsio-map.mjs (--facts <file>).
 *
 *   SK_CMD_TOPIC=<shortcuts topic> SK_NTFY_TOPIC=<ntfy topic> node scripts/ask-pc.mjs <link>
 *
 * The two topics are Settings → Phone in the popup. Keep them secret: they
 * are given to the session as environment variables (a cloud session's
 * secrets), never written into a file of this repo. SK_NTFY_SERVER when your
 * team's ntfy is not https://ntfy.sh.
 *
 * Needs one team PC online with Chrome open (it reads commands every 30 s).
 * Waits up to 4 minutes (SK_ASK_WAIT_S).
 * ------------------------------------------------------------------ */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SERVER = String(process.env.SK_NTFY_SERVER || 'https://ntfy.sh').replace(/\/+$/, '');
const CMD = process.env.SK_CMD_TOPIC || '';
const ANSWERS = process.env.SK_NTFY_TOPIC || '';
const WAIT_S = Number(process.env.SK_ASK_WAIT_S) || 240;

export function factsIn(text, ref) {
  for (const line of String(text || '').split('\n').reverse()) {
    if (!line.startsWith('seat-tracker:')) continue;
    try {
      const f = JSON.parse(line.slice('seat-tracker:'.length));
      if (!ref || f.ref === ref) return f;
    } catch (e) { /* not ours */ }
  }
  return null;
}

async function main(argv) {
  const link = String(argv[0] || '').trim().split(/[?#]/)[0];
  if (!/^https?:\/\//.test(link)) throw new Error('node scripts/ask-pc.mjs <event link>');
  if (!CMD || !ANSWERS) {
    throw new Error('Set SK_CMD_TOPIC (your shortcuts topic) and SK_NTFY_TOPIC (your ntfy topic): popup → Settings → Phone. '
      + 'In a cloud session, add them as the environment\'s secrets.');
  }
  const ref = crypto.randomBytes(4).toString('hex');
  const since = Math.floor(Date.now() / 1000) - 5;
  const sent = await fetch(`${SERVER}/${encodeURIComponent(CMD)}`, { method: 'POST', body: `track ${link} ref=${ref}` });
  if (!sent.ok) throw new Error(`ntfy refused the command: HTTP ${sent.status}`);
  console.error(`Sent "track ${link} ref=${ref}". Waiting for a team PC (it reads commands every 30 s)…`);

  const until = Date.now() + WAIT_S * 1000;
  while (Date.now() < until) {
    await new Promise(r => setTimeout(r, 10000));
    const res = await fetch(`${SERVER}/${encodeURIComponent(ANSWERS)}/json?poll=1&since=${since}`);
    if (!res.ok) throw new Error(`ntfy HTTP ${res.status} reading your ntfy topic`);
    const msgs = (await res.text()).split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } })
      .filter(x => x && x.event === 'message');
    const failed = msgs.find(x => /failed/i.test(x.title || '') && String(x.message || '').includes(`ref=${ref}`));
    if (failed) throw new Error(`The PC could not track it: ${String(failed.message).split('\n').pop().replace(/^→\s*/, '')}`);
    for (const x of msgs) {
      const facts = factsIn(x.message, ref);
      if (!facts) continue;
      const file = path.join(os.tmpdir(), `seat-tracker-facts-${facts.siteId.replace(/[^a-z0-9]+/gi, '_')}.json`);
      fs.writeFileSync(file, JSON.stringify(facts, null, 2) + '\n');
      console.log(JSON.stringify(facts, null, 2));
      console.error(`\nSaved: ${file}`);
      return;
    }
  }
  throw new Error(`No answer in ${WAIT_S} s. Is a team PC online with Chrome open, and are the topics right? `
    + 'Otherwise track the link on a PC (popup → Add → Request → Track) and run this again: the answer only needs the PC to read the page.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
}
