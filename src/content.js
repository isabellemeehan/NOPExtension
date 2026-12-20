// Content script: runs DuckDuckGo's Autoconsent engine in every page and frame.
import AutoConsent from '@duckduckgo/autoconsent';

const consent = new AutoConsent((msg) => chrome.runtime.sendMessage(msg).catch(() => {}));

chrome.runtime.onMessage.addListener((message) => {
  if (message && typeof message.type === 'string' && message.type.startsWith('popup:')) return false;
  consent.receiveMessageCallback(message);
  return false;
});
