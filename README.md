# Cookie Rejecter

A free browser extension that says "no" to non-essential cookies on every site, automatically.
It works on Firefox (desktop and Android), Chrome and Edge. *Cookie Rejecter* is a working name.

## What it does

The extension works in three layers, so a cookie that gets past one is caught by the next.

1. **Rejects cookie pop-ups.** On every page it looks for a cookie consent pop-up and clicks
   through its "reject all" or "necessary only" steps. It knows 2,000+ pop-up designs from
   [DuckDuckGo's Autoconsent](https://github.com/duckduckgo/autoconsent) rule library, and
   recognises unknown, home-made pop-ups too. On those it only ever clicks a reject button,
   never an accept button.
2. **Blocks trackers.** Requests to about 80 well-known advertising and analytics domains
   (Google Analytics, Meta Pixel, DoubleClick, Hotjar and others) are blocked when they come
   from another site, so they cannot load or set cookies. The list is in
   [`src/tracker-domains.txt`](src/tracker-domains.txt).
3. **Blocks third-party cookies.** Cookies are stripped from requests to, and responses from,
   other sites embedded in a page, as Safari does by default. A site's own cookies (log-ins,
   shopping baskets) are untouched.

![The toolbar popup](docs/popup.png)

The toolbar popup shows what happened on the current site, lets you pause the extension for a
site that misbehaves, turn each layer on or off, and delete the current site's cookies.

Nothing is sent anywhere: there is no server, no analytics and no account.

## Try it

```bash
npm install
npm run build
```

This creates two folders:

- `dist/chrome`: in Chrome or Edge, open `chrome://extensions`, turn on **Developer mode**,
  click **Load unpacked** and pick this folder.
- `dist/firefox`: in Firefox, open `about:debugging#/runtime/this-firefox`, click
  **Load Temporary Add-on** and pick `dist/firefox/manifest.json`.
  For Firefox on Android, see Mozilla's guide to
  [testing on Android](https://extensionworkshop.com/documentation/develop/developing-extensions-for-firefox-for-android/)
  (`npx web-ext run -t firefox-android --source-dir dist/firefox`).

`npm run package` builds zip files for the stores into `web-ext-artifacts/`.

## Tests

`npm test` builds the extension and runs end-to-end tests in Chromium with
[Playwright](https://playwright.dev) (install it with `npm i -D playwright && npx playwright install chromium`).
The tests use local pages, so they need no internet:

- a known pop-up (CookieYes) gets "Reject All" clicked
- an unknown, home-made pop-up gets "Reject all" clicked, not "Accept"
- Google Analytics and the Meta Pixel are blocked, while an ordinary third-party script loads
- a third-party cookie is neither stored nor sent
- the popup reports the rejected pop-up, and pausing a site leaves its pop-up alone

`npm run lint:firefox` checks the Firefox build with Mozilla's `web-ext lint`.

## Keeping pop-up rules up to date

Cookie pop-ups change often. DuckDuckGo updates Autoconsent's rules several times a week; to
pull the latest, run `npm run update-rules`, test, bump the version in `package.json` and
publish a new release to the stores.

## Project layout

| Path | What it is |
| --- | --- |
| `src/background.js` | Feeds pop-up rules to pages, keeps per-tab status, applies settings to the blocking rules |
| `src/content.js` | Runs the Autoconsent engine in every page and frame |
| `src/popup.*` | The toolbar popup |
| `src/settings.js` | Settings storage and site helpers |
| `src/tracker-domains.txt` | Tracker domains to block |
| `scripts/build.mjs` | Builds `dist/chrome` and `dist/firefox`, including both manifests and the blocking rules |
| `tests/` | End-to-end tests and their test pages |

## Licence

This project's own code is MIT-licensed (see [LICENSE](LICENSE)). It bundles Autoconsent, which
is under the Mozilla Public License 2.0; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
