// Takes the README screenshots: the demo page without and with the extension, and the popup.
// Run: npm run build && node scripts/screenshots.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ext = join(root, 'dist', 'chrome');
const out = join(root, 'docs');
const viewport = { width: 960, height: 600 };

const server = http.createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('content-type', 'text/html');
    res.end(readFileSync(join(root, 'demo', 'demo-site.html')));
  } else {
    res.setHeader('content-type', 'text/javascript');
    res.end('');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const site = `http://www.dailyexample.com:${server.address().port}/`;
const args = ['--host-resolver-rules=MAP * 127.0.0.1', '--no-proxy-server'];

// Without the extension
const plain = await chromium.launch({ args });
const p1 = await plain.newPage({ viewport, deviceScaleFactor: 2 });
await p1.goto(site);
await p1.waitForTimeout(500);
await p1.screenshot({ path: join(out, 'before.png') });
await plain.close();

// With the extension
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'crx-')), {
  channel: 'chromium', headless: true, viewport, deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, ...args],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
const id = sw.url().split('/')[2];
await new Promise((r) => setTimeout(r, 1000));
const p2 = await ctx.newPage();
await p2.goto(site);
await p2.waitForFunction(() => !document.querySelector('.cky-consent-container'), null, { timeout: 15000 });
await p2.waitForTimeout(500);
await p2.screenshot({ path: join(out, 'after.png') });

// The popup, as it looks for that tab
const tab = await sw.evaluate(async () => (await chrome.tabs.query({ url: '*://www.dailyexample.com/*' }))[0]);
const pop = await ctx.newPage({ viewport: { width: 320, height: 300 } });
await pop.setViewportSize({ width: 320, height: 300 });
await pop.addInitScript((t) => { chrome.tabs.query = async () => [t]; }, tab);
await pop.goto(`chrome-extension://${id}/popup.html`);
await pop.waitForTimeout(800);
await pop.screenshot({ path: join(out, 'popup.png'), fullPage: true });
await ctx.close();
server.close();
console.log('Wrote docs/before.png, docs/after.png and docs/popup.png');
