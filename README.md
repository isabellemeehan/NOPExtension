# NOPExtension

**Nixes Optional cookies, Protection Extension**

[![Tests](https://github.com/isabellemeehan/NOPExtension/actions/workflows/test.yml/badge.svg)](https://github.com/isabellemeehan/NOPExtension/actions/workflows/test.yml)

**[Case study on my portfolio](https://isabellemeehan.github.io/projects/nopextension.html)**: the problem, design choices and results.

NOPExtension is a free Chrome extension that says **no** to non-essential cookies on every website, automatically.
No more clicking through "We value your privacy" pop-ups: it finds the "Reject all" button for you,
blocks the trackers behind the pop-up, and keeps other sites' cookies out of the page.

![Before and after: the same news page without the extension shows a cookie pop-up; with it, the page is clean and the popup reports the pop-up was rejected](docs/before-after.png)

## Features

- **Rejects cookie pop-ups automatically.** Works with thousands of sites and the major consent
  platforms (OneTrust, Cookiebot, CookieYes, Didomi, Quantcast, TrustArc and many more).
- **Never clicks "Accept".** On pop-ups it doesn't recognise, it only ever presses a reject button.
- **Blocks trackers.** Stops well-known advertising and analytics scripts such as Google Analytics,
  the Meta Pixel and DoubleClick from loading.
- **Blocks third-party cookies.** Other companies embedded in a page can't set or read cookies,
  the same protection Safari gives by default. Each site's own cookies, like log-ins and shopping
  baskets, keep working.
- **One-click controls.** See what happened on the current site, pause the extension for a site,
  turn each feature on or off, or delete the site's cookies.
- **Private by design.** No account, no server, no analytics: nothing leaves your browser.

## Install in Chrome

1. Download this project: click the green **Code** button above, then **Download ZIP**, and unzip it.
   (Or `git clone` it.)
2. Build it. With [Node.js](https://nodejs.org) installed, open a terminal in the folder and run:
   ```bash
   npm install
   npm run build
   ```
   This creates the ready-to-load extension in `dist/chrome`.
3. In Chrome, go to `chrome://extensions` and switch on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `dist/chrome` folder.
5. Pin the cookie icon from the puzzle-piece menu, then visit any site with a cookie pop-up.

It works the same way in Edge (`edge://extensions`), Brave and other Chromium browsers.
A Firefox build (desktop and Android) is also produced in `dist/firefox`.

## How it works

The extension works in three layers, so a cookie that gets past one is caught by the next.

```mermaid
flowchart LR
    A[Page starts loading] --> B["1. Pop-up layer<br/>find the consent pop-up,<br/>click Reject"]
    A --> C["2. Tracker layer<br/>block requests to<br/>ad and analytics domains"]
    A --> D["3. Cookie layer<br/>strip cookies from<br/>third-party requests"]
    B --> E[Clean page, no tracking cookies]
    C --> E
    D --> E
```

1. **Pop-up layer** (`src/content.js`, `src/background.js`). A content script runs in every page
   and frame from the moment it starts loading. It uses [DuckDuckGo's Autoconsent](https://github.com/duckduckgo/autoconsent)
   engine and its library of 2,000+ rules, each describing how to detect one consent platform's
   pop-up and click through its "reject" path, which can take several steps (open settings, untick
   purposes, save). The pop-up is hidden while this happens, so it doesn't flash on screen. For
   unknown pop-ups, a text heuristic finds the banner and presses a button it classifies as
   "reject"; if there isn't one, it leaves the pop-up alone rather than risk accepting.
2. **Tracker layer** (`src/tracker-domains.txt`). The build turns a curated list of about 80
   ad and analytics domains into a Chrome
   [`declarativeNetRequest`](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest)
   ruleset. The browser itself blocks matching requests when they come from another site, so the
   extension never sees your browsing traffic.
3. **Cookie layer**. A second ruleset removes the `Cookie` and `Set-Cookie` headers on every
   third-party request, so embedded services can't recognise you across sites.

Pausing a site adds a high-priority "allow everything" rule for that site, and turns the pop-up
layer off there. Settings and counters are kept in `chrome.storage` on your device.

## Built with

- JavaScript, Chrome Extensions **Manifest V3** (service worker, content scripts, `declarativeNetRequest`, `cookies`, `scripting`)
- [Autoconsent](https://github.com/duckduckgo/autoconsent) by DuckDuckGo for pop-up rules
- [esbuild](https://esbuild.github.io) to bundle, [tldts](https://github.com/remusao/tldts) to work out a page's site
- [Playwright](https://playwright.dev) for end-to-end tests, run on every push with GitHub Actions

## Tests

`npm test` builds the extension, loads it into a real Chromium browser and checks it against
local test pages (no internet needed):

- a known pop-up (CookieYes) gets "Reject All" clicked
- an unknown, home-made pop-up gets "Reject all" clicked, not "Accept"
- Google Analytics and the Meta Pixel are blocked, while an ordinary third-party script loads
- a third-party cookie is neither stored nor sent
- the popup reports the rejected pop-up, and pausing a site leaves its pop-up alone

The first time, install the test browser with `npx playwright install chromium`.

## Project layout

| Path | What it is |
| --- | --- |
| `src/background.js` | Service worker: sends pop-up rules to pages, keeps per-tab status, applies settings to the blocking rules |
| `src/content.js` | Runs the Autoconsent engine in every page and frame |
| `src/popup.html`, `popup.js`, `popup.css` | The toolbar popup |
| `src/settings.js` | Settings storage and site helpers |
| `src/tracker-domains.txt` | Tracker domains to block |
| `scripts/build.mjs` | Builds `dist/chrome` and `dist/firefox`, including the manifests and blocking rules |
| `scripts/screenshots.mjs`, `compose-images.py` | Take the screenshots in `docs/` from the demo page in `demo/` and build the before/after image |
| `tests/` | End-to-end tests and their test pages |

## Keeping pop-up rules up to date

Cookie pop-ups change often, and DuckDuckGo updates Autoconsent's rules several times a week.
`npm run update-rules` pulls the latest rules and rebuilds.

## Licence

This project's own code is MIT-licensed (see [LICENSE](LICENSE)). It bundles Autoconsent, which is
under the Mozilla Public License 2.0; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
