# Orbit 0.4

A multi-tab desktop browser powered by Chromium via Electron. Install Node.js 24, then run these commands from the project directory.

    npm ci
    npm start

The first launch may download Electron. Use Ctrl/Cmd+L to enter an address or DuckDuckGo search and Ctrl/Cmd+R to reload. Use the arrows for history.

Open and close tabs with Ctrl/Cmd+T and Ctrl/Cmd+W. Ctrl+Tab cycles tabs. Click the toolbar RAM reading to toggle the performance panel. The graphs show the last minute of Orbit CPU and RAM with independent automatic scales. Hover for scale limits. Tab labels estimate the main renderer working set, which can share memory and excludes other processes.

Memory saver releases inactive renderers after 10 minutes by default. Choose Never, 1, 5, 10 or 30 minutes for this session. Loading, audible, captured and protected tabs and pages with detected main-frame input are skipped. Selecting a sleeping tab reloads its history. Live JavaScript state and edits may be lost, especially in embedded editors. Use Keep this tab awake for important work.

The toolbar refreshes once per second. Orbit RAM sums resident working sets across Electron processes, so shared pages may count multiple times. System RAM shows total minus free physical memory and includes OS caches. These readings overlap. The bar represents system usage.

Website content runs in a separate sandboxed view. This prototype persists site data, blocks popups, downloads and permission requests, and has no automatic updates. Use it for development and avoid sensitive accounts.

## Verification

Run `npm test` for unit tests and `npx electron smoke.cjs` for a localhost navigation and memory check. On headless Linux use `npx electron --ozone-platform=headless smoke.cjs`.

## Publish a private copy

With GitHub CLI authenticated and permission to create repositories, run from a committed Git checkout:

    gh repo create orbit-browser --private --source=. --remote=origin --push
