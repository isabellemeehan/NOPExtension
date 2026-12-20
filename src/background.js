// Background script: feeds cookie-pop-up rules to the content script, runs the
// few rule steps that must execute in the page itself, keeps per-tab status,
// and applies the user's settings to the network-blocking rules.
import { evalSnippets, filterCompactRules } from '@duckduckgo/autoconsent';
import { getSettings, saveSettings, siteOf } from './settings.js';

const PAUSE_RULE_BASE_ID = 1000;

let compactRules = null;
async function loadCompactRules() {
  if (!compactRules) {
    const res = await fetch(chrome.runtime.getURL('compact-rules.json'));
    compactRules = await res.json();
  }
  return compactRules;
}

// Autoconsent configuration: always reject (opt out), never accept.
function autoconsentConfig(enabled) {
  return {
    enabled,
    autoAction: 'optOut',
    disabledCmps: [],
    enablePrehide: true, // hide the banner while we answer it, so it does not flash
    enableCosmeticRules: true, // hide banners that have no reject button
    enableGeneratedRules: true,
    enableHeuristicDetection: true, // find banners from unknown providers...
    heuristicMode: 'reject', // ...but only ever click a reject button on them
    enablePopupMutationObserver: true,
    detectRetries: 20,
    isMainWorld: false,
    prehideTimeout: 2000,
    detectMultipleCmps: false,
    logs: { lifecycle: false, rulesteps: false, detectionsteps: false, evals: false, errors: false, messages: false, waits: false },
  };
}

// ---- Per-tab status, kept in session storage so it survives worker restarts ----

async function getTabStatus(tabId) {
  const key = `tab-${tabId}`;
  return (await chrome.storage.session.get(key))[key] || null;
}

async function setTabStatus(tabId, patch) {
  const key = `tab-${tabId}`;
  const status = { ...((await getTabStatus(tabId)) || {}), ...patch };
  await chrome.storage.session.set({ [key]: status });
  return status;
}

async function incrementTotal() {
  const { stats } = await chrome.storage.local.get('stats');
  const next = { bannersRejected: ((stats && stats.bannersRejected) || 0) + 1 };
  await chrome.storage.local.set({ stats: next });
}

async function setBadge(tabId, text, title) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#1f7a4d' });
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setTitle({ tabId, title });
  } catch {
    // tab may have closed
  }
}

// ---- Network rules: apply settings ----

async function applySettings() {
  const settings = await getSettings();
  const enable = [];
  const disable = [];
  (settings.blockTrackers ? enable : disable).push('trackers');
  (settings.blockThirdPartyCookies ? enable : disable).push('third_party_cookies');
  await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: enable, disableRulesetIds: disable });

  // Paused sites: allow everything on pages of that site.
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const addRules = settings.pausedSites.map((site, i) => ({
    id: PAUSE_RULE_BASE_ID + i,
    priority: 100,
    action: { type: 'allowAllRequests' },
    condition: { requestDomains: [site], resourceTypes: ['main_frame', 'sub_frame'] },
  }));
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules,
  });
}

chrome.runtime.onInstalled.addListener(() => applySettings());
chrome.runtime.onStartup.addListener(() => applySettings());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) applySettings();
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(`tab-${tabId}`));

// ---- Messages from the content script (autoconsent) and the popup ----

async function handleContentMessage(msg, sender) {
  const tabId = sender.tab && sender.tab.id;
  const frameId = sender.frameId;
  if (tabId === undefined) return;

  switch (msg.type) {
    case 'init': {
      const url = sender.url || '';
      const settings = await getSettings();
      // A frame is governed by the site of the tab it is in.
      const pageSite = siteOf((sender.tab && sender.tab.url) || url);
      const enabled = settings.rejectBanners && !settings.pausedSites.includes(pageSite);
      if (frameId === 0) {
        await chrome.storage.session.remove(`tab-${tabId}`);
        await setBadge(tabId, '', 'Cookie Rejecter');
      }
      const rules = {
        autoconsent: [],
        compact: filterCompactRules(await loadCompactRules(), { url, mainFrame: frameId === 0 }),
      };
      await chrome.tabs.sendMessage(tabId, { type: 'initResp', rules, config: autoconsentConfig(enabled) }, { frameId });
      break;
    }
    case 'eval': {
      let result = false;
      try {
        const [res] = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frameId] },
          world: 'MAIN',
          func: evalSnippets[msg.snippetId],
        });
        result = res && res.result;
      } catch {
        result = false;
      }
      await chrome.tabs.sendMessage(tabId, { id: msg.id, type: 'evalResp', result }, { frameId });
      break;
    }
    case 'popupFound':
      await setTabStatus(tabId, { state: 'found', cmp: msg.cmp });
      break;
    case 'optOutResult':
      if (!msg.result) await setTabStatus(tabId, { state: 'failed', cmp: msg.cmp });
      break;
    case 'autoconsentDone': {
      const prev = await getTabStatus(tabId);
      if (!prev || prev.state !== 'rejected') {
        await setTabStatus(tabId, { state: 'rejected', cmp: msg.cmp });
        await incrementTotal();
        await setBadge(tabId, '✓', `Cookie pop-up rejected (${msg.cmp})`);
      }
      break;
    }
    default:
      break;
  }
}

async function handlePopupMessage(msg) {
  switch (msg.type) {
    case 'popup:getState': {
      const [settings, status, { stats }] = await Promise.all([
        getSettings(),
        getTabStatus(msg.tabId),
        chrome.storage.local.get('stats'),
      ]);
      let trackersBlocked = null;
      try {
        const { rulesMatchedInfo } = await chrome.declarativeNetRequest.getMatchedRules({ tabId: msg.tabId });
        trackersBlocked = rulesMatchedInfo.filter((r) => r.rule.rulesetId === 'trackers').length;
      } catch {
        trackersBlocked = null; // not available in this browser
      }
      return { settings, status, stats: stats || { bannersRejected: 0 }, trackersBlocked };
    }
    case 'popup:saveSettings':
      return saveSettings(msg.patch);
    case 'popup:clearSiteCookies':
      return clearSiteCookies(msg.site);
    default:
      return undefined;
  }
}

async function clearSiteCookies(site) {
  const cookies = await chrome.cookies.getAll({ domain: site });
  let removed = 0;
  for (const c of cookies) {
    const host = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
    const url = `http${c.secure ? 's' : ''}://${host}${c.path}`;
    const details = { url, name: c.name, storeId: c.storeId };
    if (c.partitionKey) details.partitionKey = c.partitionKey;
    if (c.firstPartyDomain !== undefined) details.firstPartyDomain = c.firstPartyDomain;
    try {
      if (await chrome.cookies.remove(details)) removed += 1;
    } catch {
      // ignore cookies we cannot remove
    }
  }
  return { removed };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && typeof msg.type === 'string' && msg.type.startsWith('popup:')) {
    handlePopupMessage(msg).then(sendResponse, () => sendResponse(undefined));
    return true; // keep the channel open for the async reply
  }
  handleContentMessage(msg, sender).catch(() => {});
  return false;
});
