import { siteOf } from './settings.js';

const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

let tab;
let site = null;
let settings;

function renderStatus(status, enabled) {
  const el = $('status');
  el.className = 'status';
  if (!site) {
    el.textContent = 'Cookie Rejecter does not run on this kind of page.';
  } else if (!enabled) {
    el.textContent = 'Paused on this site. Reload the page after turning it back on.';
    el.classList.add('warn');
  } else if (!settings.rejectBanners) {
    el.textContent = 'Rejecting cookie pop-ups is turned off in settings.';
    el.classList.add('warn');
  } else if (status && status.state === 'rejected') {
    el.textContent = `Cookie pop-up rejected (${status.cmp}).`;
    el.classList.add('ok');
  } else if (status && status.state === 'found') {
    el.textContent = `Cookie pop-up found (${status.cmp}), rejecting…`;
  } else if (status && status.state === 'failed') {
    el.textContent = `Found a cookie pop-up (${status.cmp}) but could not reject it.`;
    el.classList.add('warn');
  } else {
    el.textContent = 'No cookie pop-up needed answering on this page.';
  }
}

async function refresh() {
  const state = await send({ type: 'popup:getState', tabId: tab.id });
  if (!state) return;
  settings = state.settings;
  const enabled = site ? !settings.pausedSites.includes(site) : false;

  $('site').textContent = site || 'This page';
  $('site-enabled').checked = enabled;
  $('site-enabled').disabled = !site;
  $('clear').disabled = !site;
  for (const key of ['rejectBanners', 'blockTrackers', 'blockThirdPartyCookies']) {
    $(key).checked = settings[key];
  }
  renderStatus(state.status, enabled);

  const trackers = $('trackers');
  if (site && enabled && settings.blockTrackers && typeof state.trackersBlocked === 'number') {
    trackers.hidden = false;
    trackers.textContent = state.trackersBlocked === 1
      ? '1 tracker blocked on this page.'
      : `${state.trackersBlocked} trackers blocked on this page.`;
  } else {
    trackers.hidden = true;
  }
  const n = state.stats.bannersRejected || 0;
  $('total').textContent = n === 0 ? 'No cookie pop-ups rejected yet.' : `${n} cookie pop-up${n === 1 ? '' : 's'} rejected so far.`;
}

async function init() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url && /^https?:/.test(tab.url)) site = siteOf(tab.url);
  await refresh();

  $('site-enabled').addEventListener('change', async (e) => {
    const paused = new Set(settings.pausedSites);
    if (e.target.checked) paused.delete(site);
    else paused.add(site);
    await send({ type: 'popup:saveSettings', patch: { pausedSites: [...paused] } });
    await refresh();
  });

  for (const key of ['rejectBanners', 'blockTrackers', 'blockThirdPartyCookies']) {
    $(key).addEventListener('change', async (e) => {
      await send({ type: 'popup:saveSettings', patch: { [key]: e.target.checked } });
      await refresh();
    });
  }

  $('clear').addEventListener('click', async () => {
    const { removed } = await send({ type: 'popup:clearSiteCookies', site });
    $('clear-result').textContent = removed === 1 ? 'Deleted 1 cookie.' : `Deleted ${removed} cookies.`;
  });
}

init();
