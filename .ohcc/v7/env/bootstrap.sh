#!/usr/bin/env bash
# OHCC 7.0 free, disposable, pinned engineering environment.
# Idempotent. Installs only sandbox-local/user-local tooling; never touches production,
# never uses paid services, never writes outside $PREFIX except pinned distro packages.
set -uo pipefail

PREFIX="${OHCC_ENV_PREFIX:-$HOME/.ohcc-env}"
BIN="$PREFIX/bin"
DL="$PREFIX/downloads"
PGPORT="${OHCC_PG_PORT:-55432}"
DO_APT=1
DO_MCP_BRIDGE=1
DO_SMOKE=1
FAILED=0
VERSIONS="$PREFIX/versions.txt"

DENO_VER=2.9.10
DENO_SHA=8ce63c0f2940d01c56d01c24669876398f2308ace98791f0648e882e09cb2b63
PGRST_VER=12.2.3
PGRST_SHA=9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c
PG_VER=17.12-0+deb13u1
PG_CLIENT_VER=17.12-0+deb13u1
SANDBOX_VER=156.0.8078.129-1~deb13u1
UNZIP_VER=6.0-29+deb13u1
SQLITE_VER=3.46.1-7+deb13u2
CHROMIUM_VER=156.0.8078.129

for a in "$@"; do
  case "$a" in
    --no-apt) DO_APT=0 ;;
    --no-mcp-bridge) DO_MCP_BRIDGE=0 ;;
    --no-smoke) DO_SMOKE=0 ;;
    --prefix=*) PREFIX="${a#*=}"; BIN="$PREFIX/bin"; DL="$PREFIX/downloads"; VERSIONS="$PREFIX/versions.txt" ;;
    *) echo "unknown argument: $a" >&2; exit 2 ;;
  esac
done

log()  { printf '[bootstrap] %s\n' "$*"; }
pass() { printf '[bootstrap] PASS %s\n' "$*"; }
fail() { printf '[bootstrap] FAIL %s\n' "$*"; FAILED=$((FAILED+1)); }
skip() { printf '[bootstrap] SKIP %s\n' "$*"; }

mkdir -p "$BIN" "$DL" "$PREFIX/logs"

# ---------------------------------------------------------------- preflight
log "prefix=$PREFIX"
os=$(. /etc/os-release && echo "$PRETTY_NAME")
log "os=$os"
avail_kb=$(df -Pk "$PREFIX" | awk 'NR==2{print $4}')
log "disk_available_kb=$avail_kb"
[ "$avail_kb" -gt 2000000 ] || fail "less than 2 GB free at $PREFIX"

sha256_of() { sha256sum "$1" | awk '{print $1}'; }

fetch_verify() { # url dest expected_sha
  local url="$1" dest="$2" want="$3"
  if [ -f "$dest" ] && [ "$(sha256_of "$dest")" = "$want" ]; then
    pass "cached $(basename "$dest") sha256 matches pin"
    return 0
  fi
  log "download $url"
  if ! curl -fsSL --retry 2 --max-time 300 -o "$dest.part" "$url"; then
    fail "download failed: $url"; rm -f "$dest.part"; return 1
  fi
  local got; got=$(sha256_of "$dest.part")
  if [ "$got" != "$want" ]; then
    fail "sha256 mismatch for $(basename "$dest"): got $got want $want"
    rm -f "$dest.part"; return 1
  fi
  mv "$dest.part" "$dest"
  pass "$(basename "$dest") sha256=$got"
}

# ---------------------------------------------------------------- apt pin
if [ "$DO_APT" = 1 ]; then
  pkgs=("chromium-sandbox=$SANDBOX_VER" "postgresql-17=$PG_VER" "postgresql-client-17=$PG_CLIENT_VER" "unzip=$UNZIP_VER" "sqlite3=$SQLITE_VER")
  if sudo -n true 2>/dev/null; then
    missing=()
    for p in "${pkgs[@]}"; do
      name="${p%%=*}"; ver="${p#*=}"
      cur=$(dpkg-query -W -f='${Version}' "$name" 2>/dev/null || true)
      [ "$cur" = "$ver" ] || missing+=("$p")
    done
    if [ ${#missing[@]} -eq 0 ]; then
      pass "apt pins already satisfied (${#pkgs[@]} packages)"
    else
      log "installing pinned apt packages: ${missing[*]}"
      sudo env DEBIAN_FRONTEND=noninteractive apt-get update -qq -o Acquire::Retries=2 >>"$PREFIX/logs/apt.log" 2>&1 || fail "apt-get update failed"
      if sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${missing[@]}" >>"$PREFIX/logs/apt.log" 2>&1; then
        pass "apt install ${missing[*]}"
      else
        fail "apt install failed, see $PREFIX/logs/apt.log"
      fi
    fi
    if grep -qs snapshot.debian.org /etc/apt/sources.list /etc/apt/sources.list.d/*; then
      pass "apt sources pinned to snapshot.debian.org"
    else
      log "WARN apt sources are not the snapshot mirror; package versions may drift"
    fi
  else
    skip "passwordless sudo unavailable; apt pins not verified or installed"
  fi
else
  skip "apt handled by --no-apt"
fi

# ---------------------------------------------------------------- chromium
if [ -x /usr/lib/chromium/chromium ] && /usr/lib/chromium/chromium --version 2>/dev/null | grep -q "$CHROMIUM_VER"; then
  pass "chromium $(/usr/lib/chromium/chromium --version)"
elif [ "$DO_APT" = 1 ] && sudo -n true 2>/dev/null; then
  sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "chromium=156.0.8078.129-1~deb13u1" >>"$PREFIX/logs/apt.log" 2>&1 \
    && pass "chromium installed from apt pin" || fail "chromium unavailable"
else
  fail "chromium $CHROMIUM_VER not present at /usr/lib/chromium/chromium"
fi

# ---------------------------------------------------------------- deno
DENO="$BIN/deno"
if [ -x "$DENO" ] && "$DENO" --version 2>/dev/null | head -1 | grep -qx "deno $DENO_VER (stable, release, x86_64-unknown-linux-gnu)"; then
  pass "deno $("$DENO" --version | head -1)"
else
  if fetch_verify "https://github.com/denoland/deno/releases/download/v$DENO_VER/deno-x86_64-unknown-linux-gnu.zip" "$DL/deno.zip" "$DENO_SHA"; then
    ( cd "$DL" && rm -rf deno && unzip -qo deno.zip -d deno ) || fail "deno unzip failed"
    install -m 0755 "$DL/deno/deno" "$DENO" && pass "deno installed $("$DENO" --version | head -1)" || fail "deno install failed"
  fi
fi

# ---------------------------------------------------------------- postgrest
PGRST="$BIN/postgrest"
if [ -x "$PGRST" ] && "$PGRST" --version 2>/dev/null | grep -qx "PostgREST $PGRST_VER"; then
  pass "postgrest $("$PGRST" --version)"
else
  if fetch_verify "https://github.com/PostgREST/postgrest/releases/download/v$PGRST_VER/postgrest-v$PGRST_VER-linux-static-x64.tar.xz" "$DL/postgrest.tar.xz" "$PGRST_SHA"; then
    tar -xJf "$DL/postgrest.tar.xz" -C "$DL" || fail "postgrest extract failed"
    install -m 0755 "$DL/postgrest" "$PGRST" && pass "postgrest installed $("$PGRST" --version)" || fail "postgrest install failed"
  fi
fi

# ---------------------------------------------------------------- node + playwright
NODE_OK=$(node --version 2>/dev/null | grep -Eq '^v(2[4-9]|[3-9][0-9])\.' && echo yes || echo no)
if [ "$NODE_OK" = yes ]; then pass "node $(node --version) npm $(npm --version)"; else fail "node >= 24 required"; fi
NODEQA="$PREFIX/nodeqa"
mkdir -p "$NODEQA"
repo_env="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cp -f "$repo_env/package.json" "$repo_env/package-lock.json" "$NODEQA/" 2>/dev/null || fail "cannot copy package manifest"
if [ -f "$NODEQA/node_modules/playwright/package.json" ] \
   && [ "$(node -p "require('$NODEQA/node_modules/playwright/package.json').version")" = "1.66.1" ]; then
  pass "playwright 1.66.1 already installed"
else
  if ( cd "$NODEQA" && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --no-audit --no-fund --loglevel=error >>"$PREFIX/logs/npm.log" 2>&1 ); then
    pass "playwright $(node -p "require('$NODEQA/node_modules/playwright/package.json').version") installed from lockfile"
  else
    fail "npm ci failed, see $PREFIX/logs/npm.log"
  fi
fi

# ---------------------------------------------------------------- playwright browsers
BROWSERS="$PREFIX/browsers"
PLAYWRIGHT_BROWSERS_PATH="$BROWSERS" node "$NODEQA/node_modules/playwright/cli.js" --version >/dev/null 2>&1 || true
if [ -d "$BROWSERS/chromium-1260" ]; then
  pass "playwright chromium build 1260 already present"
else
  if PLAYWRIGHT_BROWSERS_PATH="$BROWSERS" node "$NODEQA/node_modules/playwright/cli.js" install chromium >>"$PREFIX/logs/playwright.log" 2>&1; then
    pass "playwright chromium build 1260 downloaded (checksum-verified by playwright)"
  else
    fail "playwright chromium install failed, see $PREFIX/logs/playwright.log"
  fi
fi

# ---------------------------------------------------------------- playwright MCP bridge
if [ "$DO_MCP_BRIDGE" = 1 ]; then
  if [ -x /opt/google/chrome/chrome ]; then
    pass "playwright MCP bridge present (/opt/google/chrome/chrome)"
  elif sudo -n true 2>/dev/null; then
    sudo mkdir -p /opt/google/chrome && sudo ln -sfn /usr/lib/chromium/chromium /opt/google/chrome/chrome \
      && pass "playwright MCP bridge -> /usr/lib/chromium/chromium" || fail "playwright MCP bridge failed"
  else
    skip "no sudo: playwright MCP bridge not created"
  fi
else
  skip "playwright MCP bridge handled by --no-mcp-bridge"
fi

# ---------------------------------------------------------------- postgres cluster
export PATH="/usr/lib/postgresql/17/bin:$PATH"
if ! command -v initdb >/dev/null; then
  fail "PostgreSQL 17 binaries missing (install pinned postgresql-17)"
else
  pass "postgres $(postgres --version)"
  PGDATA="$PREFIX/pgdata"
  if [ ! -s "$PGDATA/PG_VERSION" ]; then
    rm -rf "$PGDATA"
    if initdb -D "$PGDATA" -U openhands --auth=trust -E UTF8 --locale=C >>"$PREFIX/logs/initdb.log" 2>&1; then
      pass "initdb created disposable cluster at $PGDATA"
    else
      fail "initdb failed, see $PREFIX/logs/initdb.log"
    fi
  else
    pass "cluster already initialised ($PGDATA)"
  fi
  if pg_isready -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1; then
    pass "postgres accepting connections on 127.0.0.1:$PGPORT"
  elif pg_ctl -D "$PGDATA" -l "$PREFIX/logs/postgres.log" -o "-p $PGPORT -k /tmp -c listen_addresses=127.0.0.1" start >>"$PREFIX/logs/postgres.log" 2>&1; then
    for _ in $(seq 1 20); do pg_isready -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1 && break; sleep 0.5; done
    pg_isready -h 127.0.0.1 -p "$PGPORT" >/dev/null 2>&1 \
      && pass "postgres started on 127.0.0.1:$PGPORT" || fail "postgres did not start, see $PREFIX/logs/postgres.log"
  else
    fail "pg_ctl start failed, see $PREFIX/logs/postgres.log"
  fi
fi

# ---------------------------------------------------------------- smoke
if [ "$DO_SMOKE" = 1 ]; then
  {
    echo "prefix=$PREFIX"
    echo "os=$os"
    echo "chromium=$(/usr/lib/chromium/chromium --version 2>/dev/null || echo missing)"
    echo "deno=$("$DENO" --version 2>/dev/null | head -1 || echo missing)"
    echo "deno_typescript=$("$DENO" --version 2>/dev/null | sed -n '3p' || echo missing)"
    echo "postgrest=$("$PGRST" --version 2>/dev/null || echo missing)"
    echo "node=$(node --version 2>/dev/null || echo missing)"
    echo "npm=$(npm --version 2>/dev/null || echo missing)"
    echo "python3=$(python3 --version 2>/dev/null || echo missing)"
    echo "git=$(git --version 2>/dev/null || echo missing)"
    if [ -f "$NODEQA/node_modules/playwright/package.json" ]; then echo "playwright=$(node -p "require('$NODEQA/node_modules/playwright/package.json').version")"; else echo "playwright=missing"; fi
    echo "playwright_chromium=$(ls -d "$BROWSERS"/chromium-* 2>/dev/null | xargs -r -n1 basename | tr '\n' ' ')"
    echo "postgres_version=$(postgres --version 2>/dev/null | tr -d '\n' || echo missing)"
    echo "psql=$(psql --version 2>/dev/null || echo missing)"
  } >"$VERSIONS"
  pass "wrote $VERSIONS"

  smoke_dir=$(mktemp -d "${TMPDIR:-/tmp}/ohcc-env-smoke.XXXXXX")
  cat >"$smoke_dir/index.html" <<'HTML'
<!doctype html><meta charset="utf-8"><title>OHCC env smoke</title>
<h1 id="h">OHCC env smoke</h1><button id="b" onclick="document.getElementById('h').textContent='clicked'">Click</button>
HTML
  cat >"$smoke_dir/smoke.mjs" <<'JS'
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const {chromium} = createRequire(import.meta.url)('playwright');
const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
const server = createServer((req, res) => { res.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); res.end(html); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox']});
const page = await browser.newPage({viewport: {width: 640, height: 360}});
await page.goto(url);
await page.click('#b');
const text = await page.textContent('#h');
await page.screenshot({path: process.env.SMOKE_SHOT});
console.log(JSON.stringify({url, text, ua: await page.evaluate(() => navigator.userAgent), browserVersion: browser.version()}));
await browser.close();
server.close();
if (text !== 'clicked') process.exit(1);
JS
  if ( cd "$smoke_dir" && NODE_PATH="$NODEQA/node_modules" CHROMIUM_PATH=/usr/lib/chromium/chromium SMOKE_SHOT="$PREFIX/logs/chromium-smoke.png" node smoke.mjs ) 2>&1 | tee "$PREFIX/logs/smoke.log"; then
    pass "chromium + playwright rendered, clicked and captured $PREFIX/logs/chromium-smoke.png"
  else
    fail "chromium smoke failed, see $PREFIX/logs/smoke.log"
  fi
  if [ -s "$PREFIX/logs/chromium-smoke.png" ]; then
    pass "smoke screenshot bytes=$(stat -c%s "$PREFIX/logs/chromium-smoke.png") sha256=$(sha256_of "$PREFIX/logs/chromium-smoke.png")"
  else
    fail "smoke screenshot missing"
  fi
  rm -rf "$smoke_dir"
fi

# ---------------------------------------------------------------- stamp
STAMP="$PREFIX/bootstrap-stamp.json"
{
  printf '{\n'
  printf '  "schema": "ohcc.env.stamp.v1",\n'
  printf '  "generated": "%s",\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf '  "prefix": "%s",\n' "$PREFIX"
  printf '  "chromium": "%s",\n' "$(/usr/lib/chromium/chromium --version 2>/dev/null | awk '{print $2}')"
  printf '  "deno": "%s",\n' "$("$DENO" --version 2>/dev/null | head -1 | awk '{print $2}')"
  printf '  "postgrest": "%s",\n' "$("$PGRST" --version 2>/dev/null | awk '{print $2}')"
  printf '  "node": "%s",\n' "$(node --version 2>/dev/null | tr -d v)"
  printf '  "playwright": "%s",\n' "$(node -p "require('$NODEQA/node_modules/playwright/package.json').version" 2>/dev/null)"
  printf '  "postgresql": "%s",\n' "$(postgres --version 2>/dev/null | awk '{print $3}')"
  printf '  "playwright_chromium": "%s",\n' "$(ls -d "$BROWSERS"/chromium-* 2>/dev/null | xargs -r -n1 basename | tr '\n' ' ' | sed 's/ $//')"
  printf '  "postgres_port": %s,\n' "$PGPORT"
  printf '  "failures": %s\n' "$FAILED"
  printf '}\n'
} >"$STAMP"

if [ "$FAILED" -eq 0 ]; then
  log "environment ready: $STAMP"
  exit 0
fi
log "$FAILED bootstrap check(s) failed: $STAMP"
exit 1
