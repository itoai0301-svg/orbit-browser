# Orbit 1.0

A multi-tab desktop browser powered by Chromium via Electron. Install Node.js 24, then run these commands from the project directory.

    npm ci
    npm start

The first launch may download Electron. Use Ctrl/Cmd+L to enter an address or DuckDuckGo search and Ctrl/Cmd+R to reload. Use the arrows for history.

Open and close tabs with Ctrl/Cmd+T and Ctrl/Cmd+W. Ctrl+Tab cycles tabs. Click the toolbar RAM reading to toggle the performance panel. The graphs show the last minute of Orbit CPU and RAM with independent automatic scales. Hover for scale limits. Tab labels estimate the main renderer working set, which can share memory and excludes other processes.

Memory saver releases inactive renderers after 10 minutes by default. Choose Never, 1, 5, 10 or 30 minutes in Performance. Loading, audible, captured and protected tabs and pages with detected main-frame input are skipped. Selecting a sleeping tab reloads its history. Live JavaScript state and edits may be lost, especially in embedded editors. Use Keep this tab awake for important work.

The toolbar refreshes once per second. Orbit RAM sums resident working sets across Electron processes, so shared pages may count multiple times. System RAM shows total minus free physical memory and includes OS caches. These readings overlap. The bar represents system usage.

Website content runs in a separate sandboxed view. This experimental build denies site permission requests and supports downloads. It has not had a security audit. Use it for development and avoid sensitive accounts.

## Verification

Run `npm test` for unit tests and `npx electron smoke.cjs` for a localhost navigation and memory check. On headless Linux use `npx electron --ozone-platform=headless smoke.cjs`.

## Publish a private copy

With GitHub CLI authenticated and permission to create repositories, run from a committed Git checkout:

    gh repo create orbit-browser --private --source=. --remote=origin --push

## RAM budget and task manager

Enter 256–65536 MiB under Performance and press Enter. Clear the field to disable the budget (default). When over budget, Orbit suspends the oldest eligible background tab after at least 30 seconds of inactivity, then waits five seconds before another budget suspension. This soft target operates independently of the idle timer. Protected or active tabs can keep usage above the target.

Open Task manager to view renderer RAM and CPU across workspaces. Click a title to switch, Pin to keep awake, or Sleep to release an eligible background tab immediately. Estimated savings sum the last working sets of currently sleeping tabs. Actual reclaimed RAM varies with shared memory.

## Spatial browsing

Open Workspaces to arrange tab cards and notes. Drag the background to pan, use + and − to zoom, and click the percentage to reset the view. Open a card to browse. Enter a name and click Create for a separate tab group, or use Move tab to transfer the selected tab. Escape returns to browsing. Workspaces share site data and cookies. Normal windows restore layouts, notes, tab URLs and memory preferences. Background pages start asleep. Page memory, forms, back stacks and scroll positions are not restored.

## Library and privacy

Use the star to toggle bookmarks. Library lists bookmarks, the last 500 unique URLs and up to 100 downloads. Clearing history leaves open tabs, cookies and bookmarks intact. Normal profile metadata is stored locally in plain text in Electron userData (orbit.json), and layouts use local storage. Closing a tab does not remove it from history.

Private opens a separate window with temporary browsing storage, its own bookmarks, and no history list. Close that window to end the session. Saved downloads remain on disk. Private windows do not hide traffic from sites or networks. Library includes a switch and count for a small built-in tracker domain list. The filter applies to subrequests, including first-party requests to listed domains. Disable it if a site breaks.

## Test and package

Use Node 24 and npm ci. In addition to npm test, run these from the repository root on Linux:

    npx electron --ozone-platform=headless --disable-gpu smoke.cjs
    node restart.cjs --ozone-platform=headless --disable-gpu
    npx electron --ozone-platform=headless --disable-gpu update-smoke.cjs

The restart test writes a local test download in a disposable profile. The update test checks two versions on a localhost metadata feed with installation and download disabled.

Run npm run dist on the target OS. Electron Builder creates NSIS for Windows, AppImage and deb for Linux, or DMG and ZIP for macOS. Build artifacts stay in dist. The build command never publishes. Production releases need signing credentials and platform-specific testing.

Windows NSIS and Linux AppImage builds check GitHub Releases on startup and every six hours. macOS requires signing for updates. A newer release needs matching installer assets and generated latest metadata. Updates download in the background and install on quit. Library shows status. Source runs and deb builds do not self-update. Update deb installations manually.
