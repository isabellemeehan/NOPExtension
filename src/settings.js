// Shared settings helpers used by the background script and the popup.
import { getDomain } from 'tldts';

export const DEFAULT_SETTINGS = {
  rejectBanners: true,
  blockTrackers: true,
  blockThirdPartyCookies: true,
  pausedSites: [],
};

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

export async function saveSettings(patch) {
  const settings = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings });
  return settings;
}

/** The registrable domain of a URL or hostname, e.g. "news.bbc.co.uk" -> "bbc.co.uk". */
export function siteOf(urlOrHost) {
  let host = urlOrHost;
  try {
    host = new URL(urlOrHost).hostname;
  } catch {
    // already a hostname
  }
  return getDomain(host, { allowPrivateDomains: true }) || host;
}
