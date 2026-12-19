# Orbit 0.1

A single-tab desktop browser powered by Chromium via Electron. Install Node.js 24, then run these commands from the project directory.

    npm ci
    npm start

The first launch may download Electron. Use Ctrl/Cmd+L to enter an address or DuckDuckGo search and Ctrl/Cmd+R to reload. Use the arrows for history.

The toolbar refreshes once per second. Orbit RAM sums resident working sets across Electron processes, so shared pages may count multiple times. System RAM shows total minus free physical memory and includes OS caches. These readings overlap. The bar represents system usage.

Website content runs in a separate sandboxed view. This prototype persists site data, blocks popups, downloads and permission requests, and has no automatic updates. Use it for development and avoid sensitive accounts.

## Verification

Run `npm test` for unit tests and `npx electron smoke.cjs` for a localhost navigation and memory check. On headless Linux use `npx electron --ozone-platform=headless smoke.cjs`.

## Publish a private copy

With GitHub CLI authenticated and permission to create repositories, run from a committed Git checkout:

    gh repo create orbit-browser --private --source=. --remote=origin --push
