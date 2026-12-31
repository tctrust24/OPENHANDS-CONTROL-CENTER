# How to use the user-space bundle

The archive unpacks into `root/`, `VERSIONS.txt`, `LICENSES/`, `SHA256SUMS`, `MANIFEST.json`.
Nothing is installed system-wide and nothing needs root.

```
tar -xzf userspace-bundle.tar.gz -C "$PWD/bundle"
cd "$PWD/bundle"
sha256sum -c SHA256SUMS --quiet            # every file must match
```

PostgreSQL, on any free port, disposable data directory:

```
root/run-postgres.sh "$PWD/pgdata" 55432
root/usr/lib/postgresql/17/bin/psql -h 127.0.0.1 -p 55432 -U openhands -d postgres -c 'select 1'
LD_LIBRARY_PATH="$PWD/root/lib/x86_64-linux-gnu:$PWD/root/usr/lib/x86_64-linux-gnu" \
  root/usr/lib/postgresql/17/bin/pg_ctl -D "$PWD/pgdata" stop
```

Chromium and Playwright:

```
root/run-chromium.sh --headless --screenshot=shot.png --window-size=320,120 file://$PWD/page.html
root/run-playwright.sh "$PWD/script.mjs"    # PLAYWRIGHT_BROWSERS_PATH and NODE_PATH are set
```

Inside a Playwright script, point at the bundled shell explicitly:

```
const { chromium } = require('<bundle>/root/playwright-core');
const exe = '<bundle>/root/playwright-chromium-headless-shell/chrome-headless-shell-linux64/chrome-headless-shell';
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
```

Host requirement: the same Debian 13 userland (glibc 2.41). glibc and the dynamic loader are
deliberately not bundled; every other shared library the binaries need is inside `root/`.
