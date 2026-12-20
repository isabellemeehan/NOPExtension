// Builds the extension into dist/chrome and dist/firefox.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const acRoot = dirname(require.resolve('@duckduckgo/autoconsent/rules/compact-rules.json'));

// Static declarativeNetRequest rules
const trackerDomains = readFileSync(join(root, 'src/tracker-domains.txt'), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

const ALL_SUBRESOURCES = ['sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'media', 'websocket', 'other'];

const trackerRules = [{
  id: 1,
  priority: 1,
  action: { type: 'block' },
  condition: { requestDomains: trackerDomains, domainType: 'thirdParty', resourceTypes: ALL_SUBRESOURCES },
}];

// Strip cookies from requests to and responses from other sites (like Safari's default).
const thirdPartyCookieRules = [{
  id: 1,
  priority: 1,
  action: {
    type: 'modifyHeaders',
    requestHeaders: [{ header: 'cookie', operation: 'remove' }],
    responseHeaders: [{ header: 'set-cookie', operation: 'remove' }],
  },
  condition: { domainType: 'thirdParty', resourceTypes: ALL_SUBRESOURCES },
}];

function manifest(target) {
  const m = {
    manifest_version: 3,
    name: 'NOPExtension',
    short_name: 'NOPExtension',
    version: pkg.version,
    description: 'Nixes Optional cookies, Protection Extension. Rejects non-essential cookies on every site: answers cookie pop-ups with "reject", blocks trackers and third-party cookies. Collects no data.',
    icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
    permissions: ['storage', 'scripting', 'declarativeNetRequest', 'cookies', 'activeTab'],
    host_permissions: ['<all_urls>'],
    background: target === 'firefox' ? { scripts: ['background.js'] } : { service_worker: 'background.js' },
    content_scripts: [{
      matches: ['<all_urls>'],
      js: ['content.js'],
      run_at: 'document_start',
      all_frames: true,
    }],
    action: {
      default_title: 'NOPExtension',
      default_popup: 'popup.html',
      default_icon: { 16: 'icons/16.png', 32: 'icons/32.png' },
    },
    declarative_net_request: {
      rule_resources: [
        { id: 'trackers', enabled: true, path: 'rules/trackers.json' },
        { id: 'third_party_cookies', enabled: true, path: 'rules/third-party-cookies.json' },
      ],
    },
  };
  if (target === 'firefox') {
    m.browser_specific_settings = {
      gecko: {
        id: '{cad76146-c7b4-4f73-ac26-f8835a578545}',
        strict_min_version: '128.0',
        data_collection_permissions: { required: ['none'] },
      },
      gecko_android: { strict_min_version: '128.0' },
    };
  }
  return m;
}

for (const target of ['chrome', 'firefox']) {
  const out = join(root, 'dist', target);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'rules'), { recursive: true });

  await build({
    entryPoints: {
      background: join(root, 'src/background.js'),
      content: join(root, 'src/content.js'),
      popup: join(root, 'src/popup.js'),
    },
    bundle: true,
    format: 'iife',
    target: 'es2021',
    outdir: out,
    logLevel: 'warning',
    legalComments: 'inline',
  });

  cpSync(join(root, 'src/popup.html'), join(out, 'popup.html'));
  cpSync(join(root, 'src/popup.css'), join(out, 'popup.css'));
  cpSync(join(root, 'icons'), join(out, 'icons'), { recursive: true });
  cpSync(join(acRoot, 'compact-rules.json'), join(out, 'compact-rules.json'));
  cpSync(join(root, 'LICENSE'), join(out, 'LICENSE'));
  cpSync(join(root, 'THIRD_PARTY_NOTICES.md'), join(out, 'THIRD_PARTY_NOTICES.md'));
  writeFileSync(join(out, 'rules/trackers.json'), JSON.stringify(trackerRules, null, 2));
  writeFileSync(join(out, 'rules/third-party-cookies.json'), JSON.stringify(thirdPartyCookieRules, null, 2));
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest(target), null, 2));
}
console.log(`Built v${pkg.version} into dist/chrome and dist/firefox (${trackerDomains.length} tracker domains).`);
