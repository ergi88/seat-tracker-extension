/* ------------------------------------------------------------------
 * Seat Tracker - deciding what to tell whom (service worker)
 *
 * After a scan every open request in the scanned sectors — of every user —
 * is compared with its shared state; a bought one never is, even when its
 * sector was scanned for someone else. NOTIFICATIONS.md describes each case.
 *
 *   available : was not OK/LOW, now OK or LOW
 *   low       : was OK and now LOW, or LOW and the options dropped
 *   backOk    : was LOW, now OK again
 *   gone      : was OK/LOW, now SPLIT/SHORT (with "confirm", after two scans)
 *
 * The state row has a version. A PC only alerts when its update of that
 * version succeeds, so two PCs looking at the same change alert once.
 * Each alert goes to the request's owner, with the owner's settings.
 *
 * tickets(): the alerts about the tickets you bought (no tickets near the
 * event, a reservation left unconfirmed, a sold ticket still listed), every
 * 10 minutes after a sync.
 * ------------------------------------------------------------------ */
'use strict';

const Alerts = (() => {
  const U = SK.util;
  const fill = s => SK.rules.isFillable(s);
  const ORDER = ['available', 'low', 'backOk', 'gone'];

  async function afterScan(key, sectorIds) {
    const wanted = new Set(sectorIds.map(String));
    const m = await model();
    const ev = m.events[key];
    if (!ev) return;
    const now = Date.now();
    const groups = new Map();                            // "userId|type" -> { userId, type, lines, requests }

    for (const r of m.requests) {
      if (r.eventKey !== key || r.done || muffled(m, r) || !wanted.has(String(r.sec))) continue;
      const scan = (m.scans[key] || {})[r.sec];
      if (!scan) continue;
      const e = SK.rules.evaluate(r, scan);
      if (e.status === SK.rules.STATUS.NONE) continue;
      const cur = { status: e.status, options: e.options, free: e.view ? e.view.available : null, scanAt: scan.at };
      const prev = m.state[r.id];

      try {
        if (!prev) { await Remote.baselineState(r.id, cur); continue; }   // baseline, never alerts
        if (prev.scanAt && cur.scanAt < prev.scanAt) continue;          // an older scan than the one already judged

        const cfg = m.settingsFor(r.userId);
        let type = null;
        let next = { status: cur.status, options: cur.options, pendingGone: false };
        if (!fill(prev.status) && fill(cur.status)) {
          type = 'available';
        } else if (fill(prev.status) && !fill(cur.status)) {
          if (cfg.confirmGone && !prev.pendingGone) next = { status: prev.status, options: prev.options, pendingGone: true };
          else type = 'gone';
        } else if (prev.status === 'OK' && cur.status === 'LOW') {
          type = 'low';
        } else if (prev.status === 'LOW' && cur.status === 'LOW' && cur.options < prev.options) {
          type = 'low';
        } else if (prev.status === 'LOW' && cur.status === 'OK') {
          type = 'backOk';
        }

        const alertLog = Object.assign({}, prev.alertLog);
        let send = false;
        if (type) {
          const cooldown = cfg.cooldownMin * 60000;
          if (!cooldown || !alertLog[type] || now - alertLog[type] >= cooldown) {
            alertLog[type] = now;
            send = true;
          }
        }

        /* A warning that lasts is worse than one that starts, so it comes back
         * every so often until someone presses Stop. The reminder is kept with
         * the request, so whichever PC scans next carries it on. */
        const before = alertLog.nag || null;
        const nag = SK.rules.nagAfter(before, next.pendingGone ? prev.status : cur.status,
          { everyMs: cfg.repeatWarnMin * 60000, now });
        if (send && type && nag.nag && nag.nag.type === type) nag.nag.lastAt = now;   // the alert itself counts as a reminder
        if (nag.nag) alertLog.nag = nag.nag; else delete alertLog.nag;
        if (nag.repeat && !send) { type = nag.nag.type; send = true; }

        const unchanged = !send && prev.status === next.status && prev.options === next.options &&
          prev.free === cur.free && !!prev.pendingGone === next.pendingGone &&
          JSON.stringify(before || null) === JSON.stringify(alertLog.nag || null);
        if (unchanged) continue;

        const won = await Remote.casState(r.id, prev.version, {
          status: next.status, options: next.options, free: cur.free, pending_gone: next.pendingGone,
          alert_log: alertLog, scan_at: new Date(cur.scanAt).toISOString()
        });
        if (!won || !send) continue;

        const gk = `${r.userId}|${type}`;
        if (!groups.has(gk)) groups.set(gk, { userId: r.userId, type, lines: [], codes: [], requests: [], reminder: 0, since: 0 });
        const g = groups.get(gk);
        g.lines.push(alertLine(m, r, e));
        g.codes.push(codeOf(m, r));
        g.requests.push(r);
        if (nag.repeat) { g.reminder = Math.max(g.reminder, nag.nag.count); g.since = nag.nag.since; }
      } catch (err) {
        /* 23503: no such request any more. It was deleted on another PC or in
         * the app after this PC last pulled it, so it is dropped here too
         * rather than reported on every scan. */
        if (err.code === '23503') { await Remote.forgetRequest(r.id).catch(() => {}); continue; }
        await setMeta({ lastError: 'alert check: ' + err.message });
      }
    }

    for (const type of ORDER) {
      for (const g of groups.values()) {
        if (g.type !== type) continue;
        /* "No longer fillable · E106": the sectors in the title, the event's name first in the text */
        const lines = [eventName(m, key), ...g.lines];
        if (g.reminder) lines.push(`Still there after ${U.since(g.since)} · Stop ends these reminders.`);
        const what = SK.settings.notifyType(type).title;
        await Notify.send(type, {
          userId: g.userId,
          eventKey: key,
          title: `${g.reminder ? `Still: ${what.toLowerCase()}` : what} · ${sectorList(g.codes)}`,
          message: lines.join('\n'),
          click: eventUrlOf(ev),
          requests: g.requests,
          reminder: g.reminder,
          always: g.reminder > 0
        });
      }
    }
  }

  /* failing / recovered go to everyone with open requests in the event */
  async function health(key, change) {
    const m = await model();
    const ev = m.events[key];
    if (!ev) return;
    const message = change.type === 'failing'
      ? `${eventName(m, key)}\n${change.error}\nLast try: ${change.device} · last good scan: ${change.lastOkAt ? U.fmtTime(change.lastOkAt) : 'never'}`
        + (change.reminder ? `\nFailing for ${U.since(change.since)} · Stop ends these reminders.` : '')
      : `${eventName(m, key)}\nScans work again${change.since ? ` after ${Math.max(1, Math.round((Date.now() - change.since) / 60000))} min` : ''}.`;
    const skip = new Set(change.skip || []);
    const users = [...new Set(openRequests(m, key).map(r => r.userId))].filter(uid => !skip.has(uid));
    for (const userId of users) {
      await Notify.send(change.type, {
        userId, eventKey: key, message, click: eventUrlOf(ev),
        title: change.reminder ? 'Still failing' : undefined,
        reminder: change.reminder ? 1 : 0, always: !!change.reminder
      });
    }
  }

  /* A message one teammate typed for the others. Never automatic: it goes out
   * only when someone presses send, and each recipient's own switches, mute
   * and quiet hours still decide how it reaches them. */
  async function teamMessage(fromUserId, msg) {
    const m = await model();
    const from = (m.profiles[fromUserId] || {}).displayName || 'A teammate';
    const text = String(msg.text || '').trim().slice(0, 500);
    if (!text) throw new Error('Nothing to send.');
    const everyone = m.members.length ? m.members.map(x => x.userId) : Object.keys(m.profiles);
    const to = (msg.to && msg.to.length ? msg.to : everyone).filter(uid => uid && uid !== fromUserId);
    if (!to.length) throw new Error('There is nobody else on the team to tell.');
    const where = msg.eventKey && m.events[msg.eventKey] ? eventName(m, msg.eventKey) : '';
    const message = [where, text].filter(Boolean).join('\n');
    const sent = [];
    for (const userId of to) {
      const res = await Notify.send('teamNote', {
        userId, eventKey: msg.eventKey || null,
        title: `${from} says${msg.section ? ' · ' + msg.section : ''}`,
        message,
        click: msg.click || (msg.eventKey && m.events[msg.eventKey] ? eventUrlOf(m.events[msg.eventKey]) : undefined)
      });
      sent.push({ userId, name: (m.profiles[userId] || {}).displayName || 'someone', skipped: res && res.skipped ? res.skipped : null });
    }
    return { sent };
  }

  async function newEvents(site, added) {
    const m = await model();
    /* the name, then when and where: the title split as the app splits it, no ids */
    const day = iso => new Date(iso + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });   // "30 Oct"
    const lines = added.map(e => {
      const info = U.splitEventTitle(e.title, { date: e.date });
      const when = info.date ? [day(info.date), info.time].filter(Boolean).join(' ') : e.date;
      return [info.name || e.title, when, e.venue || info.venue].filter(Boolean).join(' · ');
    });
    const users = m.members.length ? m.members.map(x => x.userId) : Object.keys(m.profiles);
    for (const userId of users) {
      await Notify.send('newEvent', {
        userId,
        title: added.length === 1 ? `New event on ${site.label}` : `${added.length} new events on ${site.label}`,
        message: lines.join('\n'),
        click: site.eventUrl({ siteId: added[0].siteId, extra: {} })
      });
    }
  }

  /* A stand that had no free seat now has some. It belongs to nobody's
   * request — that is the point — so it goes to the whole team. */
  async function sectorsOpen(key, opened) {
    const m = await model();
    const ev = m.events[key];
    if (!ev || !opened.length) return;
    const lines = opened.map(o => `${o.code}${o.name && o.name !== o.code ? ` (${o.name})` : ''} · ${o.free} free · longest block ${o.longest}`);
    const users = m.members.length ? m.members.map(x => x.userId) : Object.keys(m.profiles);
    for (const userId of users) {
      await Notify.send('sectorsOpen', {
        userId,
        eventKey: key,
        title: `${sectorList(opened.map(o => o.code))} on sale`,
        message: `${eventName(m, key)}\n${lines.join('\n')}\nNo request is watching ${opened.length === 1 ? 'it' : 'them'} yet.`,
        click: eventUrlOf(ev)
      });
    }
  }

  /* one push with a user's open requests, grouped by event */
  async function summary(title, onlyKeys, userId) {
    const m = await model();
    const keys = [...new Set(openRequests(m, null, userId).map(r => r.eventKey))]
      .filter(k => m.events[k] && (!onlyKeys || onlyKeys.includes(k)))
      .sort(byEventNumber(m));
    if (!keys.length && onlyKeys) return;
    const message = keys
      .map(k => [eventName(m, k), ...openRequests(m, k, userId).map(r => alertLine(m, r))].join('\n'))
      .join('\n\n') || 'No open requests.';
    await Notify.send('summary', {
      userId,
      title: title || 'Summary',
      message,
      eventKey: keys.length === 1 ? keys[0] : null,
      click: keys.length === 1 ? eventUrlOf(m.events[keys[0]]) : undefined
    });
  }

  /* About the tickets you bought (core/ticketalerts.js): still not here 7
   * and 2 days before their event, and a reservation not confirmed after 48
   * hours (a sold ticket still on another listing is vital(), below).
   * Tickets are their owner's alone, so a PC tells only the person signed in on it. Each goes out once,
   * whichever of their PCs finds it first (the shared handled list, kept 60
   * days for these). While that person's quiet hours or mute are on they wait
   * rather than be spent on a silent phone; a kind switched off for both
   * desktop and phone waits too, and comes if it is switched back on. This PC
   * remembers what it already claimed, so it asks the database only about new ones. */
  const TICKET_SENT_KEEP = 60 * 24 * 3600000;

  async function tickets() {
    const m = await model();
    const me = m.meId;
    if (!me || !m.profiles[me]) return { sent: 0 };
    const cfg = m.settingsFor(me);
    const now = Date.now();
    if ((m.profiles[me].snoozeUntil || 0) > now) return { sent: 0, waiting: 'mute' };
    if (cfg.quiet.enabled && U.inDailyWindow(new Date(now), cfg.quiet.from, cfg.quiet.to)) return { sent: 0, waiting: 'quiet hours' };
    const T = SK.ticketAlerts;
    const x = {
      purchases: m.purchases, tickets: m.tickets, links: m.ticketLinks, listings: m.listings, sales: m.sales,
      reservations: m.reservations, events: m.events, me, now
    };
    const found = [...T.noTickets(x), ...T.reservedLong(x)];
    const { ticketAlertsSent } = await readLocal(['ticketAlertsSent']);
    const known = Object.assign({}, ticketAlertsSent);
    const fresh = [];
    const claimed = {};
    for (const a of found) {
      const k = `${me}:${a.key}`;
      if (known[k]) continue;
      const route = cfg.notify[a.type] || {};
      if (!route.desktop && !route.phone) continue;
      let won;
      try { won = await Remote.markHandled('once:' + k, me); } catch (e) { break; }   // unreachable: the rest next time
      if (won) fresh.push(a);
      claimed[k] = now;
    }
    await withLocal(s => {
      const sent = Object.assign({}, s.ticketAlertsSent, claimed);
      for (const k of Object.keys(sent)) if (now - sent[k] > TICKET_SENT_KEEP) delete sent[k];
      return patch({ ticketAlertsSent: sent });
    }, ['ticketAlertsSent']);

    const send = async (type, items) => {
      const msg = T.message(type, items);
      await Notify.send(type, { userId: me, title: msg.title, message: msg.message, click: msg.click || undefined, clickLabel: msg.clickLabel, priority: msg.priority });
    };
    for (const a of fresh) await send(a.type, [a]);
    return { sent: fresh.length };
  }

  /* ---------------- THE DOUBLE-SALE ALARM ---------------------------
   * A ticket sold on one market (or maybe sold) and still on an active
   * listing elsewhere: it could sell twice (core/ticketalerts.js takeOff).
   * The highest alert there is. Every tick (30 s) on every PC signed in:
   *   - first, a viagogo sale this PC read is matched to its tickets by its
   *     seats (SK.stages.autoSellPlan, the app's own rule), so the alarm
   *     never waits for the app to be opened;
   *   - this PC shows it: a pop-up that stays, again every minute with the
   *     alarm sound, and the red badge (background.js updateBadge), even a
   *     PC whose desktop alerts are off; gone once nothing is at risk;
   *   - one row in your alerts (the app's Inbox) per incident, from the
   *     first PC to find a ticket newly at risk on a listing;
   *   - the phone push, one per listing to take down, once a minute from
   *     whichever PC claims that minute ("vital:<you>:<listing>:<minute>"
   *     in the shared handled list), through mute and quiet hours.
   * It stops when the tickets come off that listing (Done in the app or the
   * popup, Taken off on the push), or the listing ends. */
  const VITAL_SEEN_KEEP = 2 * 24 * 3600000;
  const MATCH_WAIT = 10 * 60000;
  const matchHold = {};                      // saleId -> until when a failed match waits

  const ticketsX = (m, me, now) => ({
    purchases: m.purchases, tickets: m.tickets, links: m.ticketLinks, listings: m.listings, sales: m.sales,
    reservations: m.reservations, events: m.events, me, now
  });

  /* which tickets the sales this PC read took, by their seats -> how many tickets it marked */
  async function matchSales(m, me, now) {
    const plan = SK.stages.autoSellPlan(SK.ticketAlerts.salePicks(ticketsX(m, me, now))).filter(p => !(matchHold[p.saleId] > now));
    let n = 0;
    for (const p of plan) {
      try { n += await Remote.patchTickets(p.ticketIds, { sale_id: p.saleId }); }
      catch (e) { matchHold[p.saleId] = now + MATCH_WAIT; }
    }
    return n;
  }

  async function vital() {
    let m = await model();
    const me = m.meId;
    if (!me || !m.profiles[me]) return { groups: [] };
    const now = Date.now();
    if (await matchSales(m, me, now)) m = await model();
    const T = SK.ticketAlerts;
    const groups = T.toFix(T.takeOff(ticketsX(m, me, now)));
    const msgs = groups.map(g => T.message('takeOff', g.items));
    await Notify.vitalHere(groups.map((g, i) => Object.assign({ key: g.key }, msgs[i])));
    if (!groups.length) return { groups, pushed: 0 };

    const { vitalSeen } = await readLocal(['vitalSeen']);
    const seen = Object.assign({}, vitalSeen);
    let learned = false, pushed = 0;
    const slot = Math.floor(now / 60000);
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i], msg = msgs[i];
      let fresh = false;
      for (const a of g.items) {
        const k = `${me}:${a.key}`;
        if (seen[k]) continue;
        try { if (await Remote.markHandled('once:' + k, me)) fresh = true; seen[k] = now; learned = true; }
        catch (e) { /* unreachable: next tick */ }
      }
      if (fresh) {
        try {
          await Remote.insertAlert({
            user_id: me, event_key: m.events[g.group] ? g.group : null, request_id: null, type: 'takeOff',
            title: msg.title, message: msg.message, click: msg.click || null, data: { listingId: g.key }, created_by: m.device.id
          });
        } catch (e) { /* the push still goes */ }
      }
      let won = false;
      try { won = await Remote.markHandled(`vital:${me}:${g.key}:${slot}`, me); } catch (e) { won = false; }
      if (won) { await Notify.vitalPush(me, g, msg); pushed += 1; }
    }
    if (learned) {
      await withLocal(s => {
        const next = Object.assign({}, s.vitalSeen, seen);
        for (const k of Object.keys(next)) if (now - next[k] > VITAL_SEEN_KEEP) delete next[k];
        return patch({ vitalSeen: next });
      }, ['vitalSeen']);
    }
    return { groups, pushed };
  }

  return { afterScan, health, newEvents, sectorsOpen, summary, teamMessage, tickets, vital };
})();
