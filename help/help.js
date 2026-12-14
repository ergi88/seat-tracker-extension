/* Seat Tracker - the full guide, rendered from core/help.js */
(function () {
  'use strict';
  const H = globalThis.SK.help;
  const toc = document.getElementById('toc');
  const content = document.getElementById('content');

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  for (const key of H.order) {
    const sec = H.sections[key];
    const a = el('a', null, sec.title);
    a.href = '#' + key;
    toc.append(a);

    const box = el('section');
    box.id = key;
    box.append(el('h2', null, sec.title));
    if (sec.intro) box.append(el('p', 'intro', sec.intro));
    for (const it of sec.items) {
      const item = el('div', 'help-item');
      const name = el('div', 'help-name', it.name);
      if (it.def) name.append(el('span', 'help-def', 'default: ' + it.def));
      item.append(name, el('div', 'help-text', it.text));
      box.append(item);
    }
    content.append(box);
  }

  /* WHAT'S NEW (docs/plans/whats-new-and-notes.md §5): every version of the
   * extension and the app, newest first. The worker answers with the team's
   * list; without it (offline, signed out) this copy's own changelog shows. */
  const W = globalThis.SK.whatsnew;
  const wnBox = el('section');
  wnBox.id = 'whats-new';
  const wnChips = el('div', 'wn-chips');
  const wnList = el('div', 'wn-list');
  wnBox.append(el('h2', null, "What's new"), el('p', 'intro', 'Every version of the extension and the app, newest first: what changed, where, and who made it.'), wnChips, wnList);
  content.prepend(wnBox);
  const wnLink = el('a', null, "What's new");
  wnLink.href = '#whats-new';
  toc.prepend(wnLink);

  let wnAll = W.listOf({ bundled: [globalThis.SK.changelog] });
  let wnWhich = 'all';
  function drawWhatsNew() {
    wnChips.textContent = '';
    for (const [key, label] of [['all', 'All'], ['extension', 'Extension'], ['app', 'App']]) {
      const b = el('button', key === wnWhich ? 'on' : null, label);
      b.type = 'button';
      b.addEventListener('click', () => { wnWhich = key; drawWhatsNew(); });
      wnChips.append(b);
    }
    wnList.textContent = '';
    const shown = W.filter(wnAll, wnWhich);
    if (!shown.length) wnList.append(el('p', 'intro', 'No version here yet.'));
    for (const e of shown) {
      const box = el('div', 'wn-entry');
      box.append(el('h3', null, W.heading(e)));
      const ul = el('ul');
      for (const it of e.items || []) {
        const li = el('li');
        li.append(el('span', 'wn-where', W.whereLabel(it.where)), document.createTextNode(it.text));
        if (it.by) li.append(el('span', 'wn-by', ' · by ' + it.by));
        ul.append(li);
      }
      box.append(ul);
      if ((e.fixed || []).length) box.append(el('p', 'wn-fixed', 'Fixed from Notes: ' + e.fixed.map(n => n.text + (n.by ? ` (${n.by})` : '')).join(' · ')));
      wnList.append(box);
    }
  }
  drawWhatsNew();
  try {
    chrome.runtime.sendMessage({ type: 'whatsNew' }, res => {
      if (chrome.runtime.lastError || !res || !res.ok || !res.data) return;
      wnAll = res.data.list || wnAll;
      drawWhatsNew();
      /* opened at What's new: the "Updated to …" line has done its job */
      if (location.hash === '#whats-new') chrome.runtime.sendMessage({ type: 'seenWhatsNew' }, () => void chrome.runtime.lastError);
    });
  } catch (e) { /* not in the extension: this copy's own list stays */ }

  chrome.storage.local.get('settings').then(({ settings }) => {
    const theme = settings && settings.theme;
    if (theme === 'dark' || theme === 'light') document.body.setAttribute('data-theme', theme);
  }).catch(() => {});

  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) setTimeout(() => target.scrollIntoView(), 30);
  }
})();
