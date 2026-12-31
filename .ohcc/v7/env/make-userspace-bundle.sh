#!/usr/bin/env bash
# Builds a user-space bundle of the pinned free tools (PostgreSQL, Chromium,
# Playwright headless shell) so a controller without apt or Playwright CDN
# access can run them from a prefix. No system install, no credentials, no
# database contents: only binaries, licences and hashes.
set -u
PREFIX=${OHCC_ENV_PREFIX:-/workspace/.ohcc-env}
OUT=${1:-/workspace/transfer/CC7-S30/userspace}
ROOT="$OUT/root"
GLIBC_SKIP='^(libc|libm|libpthread|libdl|librt|libresolv|libutil|libnsl|ld-linux|libc_malloc_debug|libmvec)\.so'

rm -rf "$OUT"
mkdir -p "$ROOT" "$OUT/LICENSES"

copy_path() {
  local src=$1
  [ -e "$src" ] || return 0
  local dst="$ROOT$src"
  mkdir -p "$(dirname "$dst")"
  if [ -d "$src" ]; then cp -a "$src" "$dst"; else cp -a "$src" "$dst"; fi
}

elf_list() {
  find "$ROOT/usr/lib/postgresql/17" "$ROOT/usr/lib/chromium" -type f -perm -u+x 2>/dev/null
}

echo "[bundle] copying pinned trees"
copy_path /usr/lib/postgresql/17
copy_path /usr/lib/chromium
copy_path /usr/lib/chromium-browser
copy_path /usr/share/postgresql/17
copy_path /usr/share/chromium
copy_path /usr/share/doc/postgresql-17/copyright
copy_path /usr/share/doc/postgresql-client-17/copyright
copy_path /usr/share/doc/chromium/copyright
copy_path /usr/share/doc/chromium-sandbox/copyright
copy_path /usr/share/doc/libnss3/copyright
copy_path /usr/share/doc/libgbm1/copyright
cp -a "$PREFIX/nodeqa/node_modules/playwright-core" "$ROOT/playwright-core" 2>/dev/null || true
cp -a "$PREFIX/browsers/chromium_headless_shell-1260" "$ROOT/playwright-chromium-headless-shell" 2>/dev/null || true
cp -a "$PREFIX/browsers/ffmpeg-1013" "$ROOT/playwright-ffmpeg" 2>/dev/null || true

echo "[bundle] resolving shared libraries"
: > /tmp/ohcc-libs.txt
elf_list | while read -r elf; do ldd "$elf" 2>/dev/null | awk '/=> \//{print $3}'; done | sort -u >> /tmp/ohcc-libs.txt
elf_list | while read -r elf; do ldd "$elf" 2>/dev/null | awk '/^\/.*\.so/{print $1}'; done | sort -u >> /tmp/ohcc-libs.txt
sort -u /tmp/ohcc-libs.txt | while read -r lib; do
  base=$(basename "$lib")
  if echo "$base" | grep -qE "$GLIBC_SKIP"; then continue; fi
  copy_path "$lib"
done

cat > "$ROOT/run-postgres.sh" <<'INNER'
#!/usr/bin/env bash
# Usage: run-postgres.sh <datadir> [port]
set -eu
B=$(cd "$(dirname "$0")" && pwd)
export LD_LIBRARY_PATH="$B/lib/x86_64-linux-gnu:$B/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
export PATH="$B/usr/lib/postgresql/17/bin:$PATH"
DATA=${1:?datadir}
PORT=${2:-55432}
[ -f "$DATA/PG_VERSION" ] || initdb -D "$DATA" -U openhands --auth=trust >/dev/null
pg_ctl -D "$DATA" -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" -l "$DATA/server.log" start
echo "postgres ready on 127.0.0.1:$PORT"
INNER
cat > "$ROOT/run-chromium.sh" <<'INNER'
#!/usr/bin/env bash
# Usage: run-chromium.sh [args...]
set -eu
B=$(cd "$(dirname "$0")" && pwd)
export LD_LIBRARY_PATH="$B/usr/lib/x86_64-linux-gnu:$B/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
exec "$B/usr/lib/chromium/chromium" --no-sandbox --disable-dev-shm-usage "$@"
INNER
cat > "$ROOT/run-playwright.sh" <<'INNER'
#!/usr/bin/env bash
# Usage: run-playwright.sh <script.mjs> [args...]
set -eu
B=$(cd "$(dirname "$0")" && pwd)
export LD_LIBRARY_PATH="$B/lib/x86_64-linux-gnu:$B/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
export PLAYWRIGHT_BROWSERS_PATH="$B"
export NODE_PATH="$B/playwright-core/node_modules:$B"
exec node "$@"
INNER
chmod +x "$ROOT"/run-*.sh

{
  echo "bundle of pinned free tools, built $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "host: $(uname -srm), glibc $(ldd --version | head -1 | awk '{print $NF}')"
  for p in postgresql-17 postgresql-client-17 chromium chromium-sandbox libnss3 libgbm1; do
    printf '%s=%s\n' "$p" "$(dpkg-query -W -f='${Version}' "$p" 2>/dev/null || echo missing)"
  done
  "$ROOT/usr/lib/postgresql/17/bin/postgres" --version
  LD_LIBRARY_PATH="$ROOT/usr/lib/x86_64-linux-gnu:$ROOT/lib/x86_64-linux-gnu" "$ROOT/usr/lib/chromium/chromium" --version 2>/dev/null
  "$PREFIX/bin/deno" --version | head -1
  node --version
} > "$OUT/VERSIONS.txt"

python3 - "$OUT" <<'PY'
import hashlib, json, os, sys
out = sys.argv[1]; root = os.path.join(out, 'root')
files = []
for base, _, names in os.walk(out):
    for n in sorted(names):
        p = os.path.join(base, n)
        rel = os.path.relpath(p, out)
        if rel in ('SHA256SUMS', 'MANIFEST.json'):
            continue
        if os.path.islink(p):
            files.append({'path': rel, 'link': os.readlink(p), 'size': 0})
            continue
        h = hashlib.sha256()
        with open(p, 'rb') as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b''):
                h.update(chunk)
        files.append({'path': rel, 'sha256': h.hexdigest(), 'size': os.path.getsize(p)})
files.sort(key=lambda r: r['path'])
with open(os.path.join(out, 'SHA256SUMS'), 'w') as fh:
    for r in files:
        fh.write(f"{r['sha256']}  {r['path']}\n")
json.dump({'schema': 'ohcc.userspace-bundle.v1', 'files': files}, open(os.path.join(out, 'MANIFEST.json'), 'w'), indent=1)
print(f"[bundle] hashed {len(files)} files")
PY

echo "[bundle] done: $OUT"
du -sh "$OUT"
