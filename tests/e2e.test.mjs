// End-to-end test in Chromium: loads dist/chrome as an unpacked extension.
// Every hostname is mapped to a local test server, so tracker domains can be tested offline.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const extPath = join(here, '..', 'dist', 'chrome');
let server; let port; let context; let extensionId;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.endsWith('.html')) {
      res.setHeader('content-type', 'text/html');
      res.end(readFileSync(join(here, 'pages', url.pathname.slice(1))));
    } else if (url.pathname === '/set-cookie.js') {
      res.setHeader('content-type', 'text/javascript');
      res.setHeader('set-cookie', 'tracking_id=123; Path=/; SameSite=None');
      res.end('/* sets a cookie */');
    } else if (url.pathname === '/echo-cookie.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(`window.seenCookie = ${JSON.stringify(req.headers.cookie || '')};`);
    } else {
      res.setHeader('content-type', 'text/javascript');
      res.end('/* script */');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;

  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'crx-')), {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`,
      '--host-resolver-rules=MAP * 127.0.0.1',
      '--no-proxy-server',
    ],
  });
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker');
  extensionId = sw.url().split('/')[2];
  await new Promise((r) => setTimeout(r, 1000)); // let onInstalled apply rules
});

after(async () => {
  await context?.close();
  server?.close();
});

const url = (host, path) => `http://${host}:${port}/${path}`;

test('clicks "Reject All" on a known cookie pop-up (CookieYes)', async () => {
  const page = await context.newPage();
  await page.goto(url('shop.test', 'cookieyes.html'));
  await page.waitForFunction(() => window.choice, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.choice), 'reject');
  await page.close();
});

test('clicks "Reject all" on an unknown, home-made cookie pop-up', async () => {
  const page = await context.newPage();
  await page.goto(url('blog.test', 'generic.html'));
  await page.waitForFunction(() => window.choice, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.choice), 'reject');
  await page.close();
});

test('blocks third-party trackers but not other third-party scripts', async () => {
  const page = await context.newPage();
  await page.goto(url('news.test', 'trackers.html'));
  await page.evaluate(async (p) => {
    await load('ga', `http://www.google-analytics.com:${p}/analytics.js`);
    await load('fbpixel', `http://connect.facebook.net:${p}/fbevents.js`);
    await load('cdn', `http://cdn.example-cdn.test:${p}/library.js`);
  }, port);
  const results = await page.evaluate(() => window.results);
  assert.deepEqual(results, { ga: 'blocked', fbpixel: 'blocked', cdn: 'loaded' });
  await page.close();
});

test('strips third-party cookies', async () => {
  const page = await context.newPage();
  await page.goto(url('news.test', 'trackers.html'));
  await page.evaluate(async (p) => {
    await load('set', `http://widgets.other.test:${p}/set-cookie.js`);
    await load('echo', `http://widgets.other.test:${p}/echo-cookie.js`);
  }, port);
  assert.equal(await page.evaluate(() => window.seenCookie), '');
  const cookies = await context.cookies(`http://widgets.other.test:${port}/`);
  assert.equal(cookies.length, 0);
  await page.close();
});

test('popup shows the rejected pop-up and can pause a site', async () => {
  const page = await context.newPage();
  await page.goto(url('shop.test', 'cookieyes.html'));
  await page.waitForFunction(() => window.choice, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const sw = context.serviceWorkers()[0];
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: '*://shop.test/*' }))[0].id);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const state = await popup.evaluate((id) => chrome.runtime.sendMessage({ type: 'popup:getState', tabId: id }), tabId);
  assert.equal(state.status.state, 'rejected');
  assert.equal(state.status.cmp, 'cookieyes');
  assert.ok(state.stats.bannersRejected >= 1);

  // Pause the site: the pop-up should be left alone after a reload.
  await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'popup:saveSettings', patch: { pausedSites: ['shop.test'] } }));
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForTimeout(4000);
  assert.equal(await page.evaluate(() => window.choice), undefined);
  assert.equal(await page.locator('.cky-consent-container').count(), 1);

  await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'popup:saveSettings', patch: { pausedSites: [] } }));
  await popup.close();
  await page.close();
});

test('web pages cannot change settings or delete cookies through the content script', async () => {
  const page = await context.newPage();
  await page.goto(url('shop.test', 'cookieyes.html'));
  await page.waitForTimeout(500);
  const sw = context.serviceWorkers()[0];
  // Send from a content script context: run in the extension's isolated world of the page.
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: '*://shop.test/*' }))[0].id);
  await sw.evaluate(async (id) => {
    await chrome.scripting.executeScript({
      target: { tabId: id },
      func: () => chrome.runtime.sendMessage({ type: 'popup:saveSettings', patch: { rejectBanners: false, pausedSites: ['news.test'] } }),
    });
  }, tabId);
  await page.waitForTimeout(500);
  const { settings } = await sw.evaluate(() => chrome.storage.local.get('settings'));
  assert.notEqual(settings && settings.rejectBanners, false);
  assert.ok(!(settings && settings.pausedSites || []).includes('news.test'));

  // The popup's own messages are still checked: unknown keys and bad sites are dropped.
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const saved = await popup.evaluate(() => chrome.runtime.sendMessage({
    type: 'popup:saveSettings',
    patch: { pausedSites: ['ok.test', 'not a site', 42], evil: true },
  }));
  assert.deepEqual(saved.pausedSites, ['ok.test']);
  assert.equal(saved.evil, undefined);
  await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'popup:saveSettings', patch: { pausedSites: [] } }));
  await popup.close();
  await page.close();
});
