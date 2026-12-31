# Local browser smoke (2026-12-29)

* `chromium --headless=new --screenshot` with the sandbox Chromium 156.0.8078.129 → `cc7-smoke.png`,
  sha256 a9e6c49fc76b72679ed265672a03d1916dad329928839c8dae1db9fae6688e24, rc=0.
* Playwright library (nodeqa/node_modules/playwright, PLAYWRIGHT_BROWSERS_PATH=.ohcc-env/browsers)
  launched its pinned Chromium 161.0.8219.4, loaded `file:///tmp/cc7-page.html`, read
  `#t` = "python3+chromium verified …", screenshot → `playwright-smoke.png`,
  sha256 25c420bb6b7bc02872f1849d26304983ccbc9ee396927f42f63e176497fbd89a, rc=0.
* The MCP Playwright server itself is installed but launches `chrome` from
  `/opt/google/chrome/chrome`, which does not exist and cannot be created (no write access to
  /opt). The product QA uses the two paths above, so no MCP browser session is required.
