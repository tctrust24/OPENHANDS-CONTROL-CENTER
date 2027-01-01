#!/usr/bin/env bash
# OHCC 7.0 local QA runner - loopback only, disposable database, synthetic upstreams.
# Runs the recorded P01-P04 regression matrix against the pinned environment from bootstrap.sh.
# Writes .ohcc/v7/evidence/env-qa-<stamp>.json plus a per-step log directory.
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
# A sandbox reset drops $HOME/.ohcc-env while /workspace/.ohcc-env survives, so fall back to it.
if [[ -z "${OHCC_ENV_PREFIX:-}" && ! -d "$HOME/.ohcc-env" && -d /workspace/.ohcc-env ]]; then
  OHCC_ENV_PREFIX=/workspace/.ohcc-env
fi
PREFIX="${OHCC_ENV_PREFIX:-$HOME/.ohcc-env}"
PGPORT="${OHCC_PG_PORT:-55432}"
STAMP="${1:-$(date -u +%Y%m%dT%H%M%SZ)}"
OUT_DIR="$REPO/.ohcc/v7/evidence"
export OHCC_QA_STAMP="$STAMP"
LOG_DIR="$OUT_DIR/env-qa-$STAMP"
RESULTS="$LOG_DIR/results.tsv"
JSON="$OUT_DIR/env-qa-$STAMP.json"
KEEP_TMP="${OHCC_KEEP_TMP:-0}"

export NODE_PATH="$PREFIX/nodeqa/node_modules"
export PLAYWRIGHT_BROWSERS_PATH="$PREFIX/browsers"
export CHROMIUM_PATH=/usr/lib/chromium/chromium
export PGHOST=127.0.0.1 PGPORT="$PGPORT" PGUSER=openhands PGDATABASE=postgres
export PATH="$PREFIX/bin:/usr/lib/postgresql/17/bin:$PATH"
REST_PID=""
TMP_ROOT=$(mktemp -d /tmp/ohcc-qa.XXXXXX)
# rollback-native.mjs enforces a /tmp/ohcc-rollback.* deploy root; keep that contract.
ROLLBACK_ROOT=$(mktemp -d /tmp/ohcc-rollback.XXXXXX)
DENO_ENV=(env -u LD_LIBRARY_PATH -u LD_LIBRARY_PATH_ORIG)
FINAL_RC=1

mkdir -p "$LOG_DIR"
: >"$RESULTS"
# Snapshot the tested tree before any step rewrites tracked evidence files.
START_STATE="$LOG_DIR/start-state.json"
python3 "$REPO/.ohcc/v7/env/worktree-state.py" "$START_STATE" >/dev/null

cleanup() {
  if [ -n "$REST_PID" ]; then kill "$REST_PID" 2>/dev/null; wait "$REST_PID" 2>/dev/null; fi
  if [ "$KEEP_TMP" = 1 ]; then echo "[qa] kept $TMP_ROOT $ROLLBACK_ROOT"; else rm -rf "$TMP_ROOT" "$ROLLBACK_ROOT"; fi
}
trap cleanup EXIT

step() { # id description command...
  local id="$1" desc="$2"; shift 2
  local log="$LOG_DIR/$id.log" start end rc passes
  start=$(date +%s)
  ( cd "$REPO" && "$@" ) >"$log" 2>&1
  rc=$?
  end=$(date +%s)
  passes=$(count_assertions "$log")
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$id" "$rc" "$passes" "$((end-start))" "$desc" "$*" >>"$RESULTS"
  if [ "$rc" -eq 0 ]; then
    echo "[qa] PASS $id $desc ($passes assertions, $((end-start))s)"
  elif [ "$rc" -eq 77 ]; then
    echo "[qa] BLOCKED $id $desc rc=77 log=$log"
    tail -3 "$log" | sed 's/^/     /'
  else
    echo "[qa] FAIL $id $desc rc=$rc log=$log"
    tail -15 "$log" | sed 's/^/     /'
  fi
}

count_assertions() { # normalises PASS lines, "N PASS" summaries, {"ok":true} arrays and ['name', true] arrays
  python3 - "$1" <<'PY'
import re, sys
text = open(sys.argv[1], errors="replace").read()
counts = [
    len(re.findall(r"(?m)^(?:CONTROLLER |FENCE )?PASS ", text)),
    max([int(n) for n in re.findall(r"(?m)^(\d+) PASS$", text)], default=0),
    len(re.findall(r'"ok":\s*true', text)),
    len(re.findall(r"(?m)^\s*\[ '[^']*', true \],?$", text)),
    sum(int(n) for n in re.findall(r'"cases":\s*(\d+)', text)),
]
print(max(counts))
PY
}

start_rest() { # database
  local db="$1"
  if [ -n "$REST_PID" ]; then kill "$REST_PID" 2>/dev/null; wait "$REST_PID" 2>/dev/null; REST_PID=""; fi
  # A stale PostgREST (for example from an interrupted run) keeps port 3000 and would
  # serve the wrong database: wait until the port is really free before starting.
  for _ in $(seq 1 40); do curl -fsS --max-time 1 http://127.0.0.1:3000/ >/dev/null 2>&1 || break; sleep 0.25; done
  if curl -fsS --max-time 1 http://127.0.0.1:3000/ >/dev/null 2>&1; then
    echo "[qa] port 3000 is still held by another process; refusing to test against an unknown database" >&2
    return 1
  fi
  PGRST_DB_URI="postgresql://openhands@127.0.0.1:$PGPORT/$db" PGRST_DB_SCHEMAS=public \
  PGRST_DB_ANON_ROLE=service_role PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3000 \
    "$PREFIX/bin/postgrest" >"$LOG_DIR/postgrest-$db.log" 2>&1 &
  REST_PID=$!
  # A second instance cannot bind and exits at once; the health check below would then be
  # answered by the stale server, so the child must be alive for the port to be trusted.
  for _ in $(seq 1 40); do
    if ! kill -0 "$REST_PID" 2>/dev/null; then
      echo "[qa] postgrest for $db exited before serving; see $LOG_DIR/postgrest-$db.log" >&2
      return 1
    fi
    curl -fsS http://127.0.0.1:3000/ >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  return 1
}

echo "[qa] repo=$REPO prefix=$PREFIX stamp=$STAMP"
echo "[qa] postgres 127.0.0.1:$PGPORT chromium=$CHROMIUM_PATH"

# ---------------------------------------------------------------- step scripts
cat >"$TMP_ROOT/env.sh" <<'SH'
set -e
echo "PASS deno $(deno --version | head -1)"
echo "PASS deno typescript $(deno --version | sed -n '3p')"
echo "PASS postgrest $(postgrest --version)"
echo "PASS postgres $(postgres --version | awk '{print $3}')"
echo "PASS node $(node --version) npm $(npm --version)"
echo "PASS chromium $("$CHROMIUM_PATH" --version | awk '{print $2}')"
echo "PASS playwright $(node -p "require(process.env.NODE_PATH+'/playwright/package.json').version")"
echo "PASS python $(python3 --version | awk '{print $2}') git $(git --version | awk '{print $3}')"
check_blob() {
  local name="$1" path="$2" want="$3" got
  got=$(git hash-object "$path")
  if [ "$got" = "$want" ]; then echo "PASS $name $got"; else echo "FAIL $name want=$want got=$got"; return 1; fi
}
check_blob "candidate handler blob" supabase/functions/openhands-control-center/index.ts "$(git rev-parse HEAD:supabase/functions/openhands-control-center/index.ts)"
check_blob "RC18 baseline blob" .ohcc/v7/baseline/RC18/index.ts bc420c3ef84e94e7057ead99f6aae77c127f5082
check_blob "legacy monitor DDL blob" supabase/ohcc-stop-notifications.sql 7cf6148e373a74fe445296c5db0058a184abf66b
pg_isready -q -h 127.0.0.1 -p "$PGPORT"
echo "PASS postgres accepting connections"
SH

cat >"$TMP_ROOT/db.sh" <<'SH'
set -e
# Roles are cluster-global: clear every leftover QA database (any ohcc_* name) and role so the
# fixture starts pristine; a single stray database would otherwise block DROP ROLE.
for db in $(psql -Atc "select datname from pg_database where datname like 'ohcc!_%' escape '!'"); do dropdb --if-exists --force "$db"; done
psql -q -d postgres -c 'DROP ROLE IF EXISTS anon; DROP ROLE IF EXISTS authenticated; DROP ROLE IF EXISTS service_role;'
createdb ohcc_int
out=$(psql -v ON_ERROR_STOP=1 -q -d ohcc_int -f .ohcc/v7/tests/isolated-sql.sql 2>&1)
echo "$out" | grep -q 'PASS P02 P03 P04 schema/regression fixture'
echo "PASS isolated staging SQL self-assertions (transactional, rolled back)"
psql -v ON_ERROR_STOP=1 -q -d ohcc_int -f .ohcc/v7/tests/integration-db.sql
echo "PASS integration schema persisted in ohcc_int"
echo "PASS PostgreSQL $(psql -Atc 'select current_setting('"'"'server_version'"'"')')"
SH

cat >"$TMP_ROOT/roles.sql" <<'SQL'
DO $do$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $do$;
DO $do$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $do$;
DO $do$ BEGIN CREATE ROLE service_role BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $do$;
SQL

cat >"$TMP_ROOT/rollback.sh" <<'SH'
set -e
dropdb --if-exists ohcc_rollback
createdb ohcc_rollback
psql -v ON_ERROR_STOP=1 -q -d ohcc_rollback -f "$ROLE_FIXTURE"
python3 - "$LEGACY_SRC" "$LEGACY_OUT" <<'PY'
import sys
from pathlib import Path
src = Path(sys.argv[1]).read_text()
assert src.count("select cron.schedule(") == 1
Path(sys.argv[2]).write_text(src.split("select cron.schedule(")[0])
print("PASS cron scheduling stripped from legacy DDL")
PY
psql -v ON_ERROR_STOP=1 -q -d ohcc_rollback -f "$LEGACY_OUT"
psql -v ON_ERROR_STOP=1 -q -d ohcc_rollback -c 'UPDATE ohcc_monitor_config SET scanned=17 WHERE id=1'
echo "PASS legacy monitoring schema seeded with marker 17"
pg_dump -Fc -f "$DUMP" ohcc_rollback
dropdb --if-exists ohcc_restore_test
createdb ohcc_restore_test
pg_restore --exit-on-error -d ohcc_restore_test "$DUMP"
test "$(psql -d ohcc_restore_test -Atc 'select scanned from ohcc_monitor_config where id=1')" = 17
echo "PASS pre-migration backup restore preserved legacy marker"
test "$(psql -d ohcc_restore_test -Atc "select count(*) from pg_tables where schemaname='public' and tablename like 'ohcc_v7_%'")" = 0
echo "PASS restored copy contains no v7 tables"
for sql in P02-preferences P03-history P03-history-rpc P04-progress; do
  psql -v ON_ERROR_STOP=1 -q -d ohcc_rollback -f ".ohcc/v7/staging/$sql.sql"
done
echo "PASS staging SQL P02 P03 P04 applied to candidate database"
SH

cat >"$TMP_ROOT/rollback-native.sh" <<'SH'
set -e
# Deno refuses to spawn a child while LD_LIBRARY_PATH is present in its own environment.
unset LD_LIBRARY_PATH LD_LIBRARY_PATH_ORIG
deno run --allow-env --allow-read="$OHCC_DEPLOY_DIR" --allow-net=127.0.0.1:3000,127.0.0.1:8000 --allow-run=node .ohcc/v7/tests/rollback-native.mjs candidate
cp .ohcc/v7/baseline/RC18/index.ts "$OHCC_DEPLOY_DIR/index.ts"
git show "$FRONTEND_COMMIT:index.html" >"$OHCC_DEPLOY_DIR/index.html"
test "$(git hash-object "$OHCC_DEPLOY_DIR/index.ts")" = bc420c3ef84e94e7057ead99f6aae77c127f5082
echo "PASS restored exact RC18 backend blob"
test "$(git hash-object "$OHCC_DEPLOY_DIR/index.html")" = d68933d2aaff08aaa5da47472ab0f8aa461e3d3a
echo "PASS restored exact pinned RC8 frontend blob"
deno run --allow-env --allow-read="$OHCC_DEPLOY_DIR" --allow-net=127.0.0.1:3000,127.0.0.1:8000 --allow-run=node .ohcc/v7/tests/rollback-native.mjs restored
SH

# ---------------------------------------------------------------- 0. environment
step ENV "pinned versions and source blob hashes" bash "$TMP_ROOT/env.sh"

# ---------------------------------------------------------------- 1-5. node regression
step N01 "RC18 extracted unit regression (11 cases)" node .ohcc/v7/tests/rc18-unit.cjs .ohcc/v7/baseline/RC18/index.ts
step N02 "isolated handler checks RC18/candidate/catalog/restore (45)" node .ohcc/v7/tests/handler-isolated.test.mjs
step N03 "P02 catalog projection (22)" node .ohcc/v7/tests/catalog.test.mjs
step N04 "P03/P04 monitor, readiness and verified QA API (34)" node .ohcc/v7/tests/monitor-readiness-api.test.mjs
step N05 "P04 readiness fixtures and F05/F10 gates (20)" node .ohcc/v7/tests/readiness.test.mjs
step N06 "P03 full-source redaction and verified binding (41)" bash -c 'node .ohcc/v7/tests/redaction.test.mjs && node .ohcc/v7/tests/report-binding.test.mjs'
step N07 "P03/P04 panel parity and real provider mapping units (22)" bash -c 'node .ohcc/v7/tests/panel-parity.test.mjs && node .ohcc/v7/tests/provider-mapping.test.mjs'
step N08 "P03 queue SENDING fencing units (22)" node .ohcc/v7/tests/queue.test.mjs
step N09 "OHCC version manifest format (12)" node .ohcc/v7/tests/version-manifest.test.mjs
step N10 "P01-P04 criterion logic: catalog, binding, reports, history, readiness (26)" node .ohcc/v7/tests/criteria-logic.test.mjs
step N11 "P01 criterion handler parity: launch, authorisation, backward compatibility (3)" node .ohcc/v7/tests/criteria-handler.test.mjs
step N12 "P07 controller transitions, teams, LOCKS, repeats and contradictions (9)" node .ohcc/v7/tests/controller-criteria.test.mjs
step N13 "P07 diagnostics journal, quota, cost and paid-fallback gates (8)" node .ohcc/v7/tests/diagnostics-criteria.test.mjs
step N14 "P08 build manifest, SHA256/CRC32, real unzip and version history (8)" node .ohcc/v7/tests/builds-criteria.test.mjs

# ---------------------------------------------------------------- 6. real SQL
step DB1 "real PostgreSQL 17 schema fixtures for P02-P04" bash "$TMP_ROOT/db.sh"
step DB3 "real PostgreSQL atomic resumable stop scan" bash -c 'psql -v ON_ERROR_STOP=1 -q -d ohcc_int -f .ohcc/v7/tests/stop-scan-resume.sql'
step DB4 "real PostgreSQL concurrent scan revision fence, 8 backends" bash .ohcc/v7/tests/stop-scan-concurrent.sh
step C01 "active-session launch guard" node .ohcc/v7/tests/controller-active-guard.test.mjs
step C02 "secret-safe history API" node .ohcc/v7/tests/history-secret-projection.test.mjs
step C03 "exact-commit Control Center version fallback" node .ohcc/v7/tests/ohcc-version-fallback.test.mjs
step C04 "durable stop scan and replay" node .ohcc/v7/tests/stop-scan-resume.test.mjs
step C05 "phase grouping, exact plan signature and counts" node .ohcc/v7/tests/readiness-phase.test.mjs
step C06 "matrix binding and full source pins for TEST ZIP" node .ohcc/v7/tests/zip-matrix-binding.test.mjs
step C07 "owner ZIP integrity and bounded extraction" node .ohcc/v7/tests/owner-zip-integrity.test.mjs
step C08 "owner HTTP/persistent local database and actual published artifact pins" node .ohcc/v7/tests/owner-build-http.test.mjs
step C09 "report pipeline call graph" node .ohcc/v7/tests/call-graph.test.mjs
step C10 "history, monitor, preparation and reports regressions" bash -c 'set -e; for t in history monitor preparation reports; do node ".ohcc/v7/tests/$t.test.mjs"; done'


# ---------------------------------------------------------------- 7. deno typecheck
step D01 "Deno 2.9.10 typecheck of candidate function" "${DENO_ENV[@]}" deno check supabase/functions/openhands-control-center/index.ts

# ---------------------------------------------------------------- 8. real REST + browser
if start_rest ohcc_int; then echo "[qa] postgrest ready on ohcc_int"; else echo "[qa] postgrest failed to start on ohcc_int"; fi
step I01 "native Deno + real PostgREST P03/P04 REST and Chromium UI" \
  "${DENO_ENV[@]}" deno run --allow-env --allow-net=127.0.0.1:3000,127.0.0.1:8000 --allow-run=node .ohcc/v7/tests/integration-real-rest.mjs

# Real GitHub read-only + real PostgREST + real Deno HTTP + real Chromium negatives.
# The suite prints BLOCKED lines for the criteria whose external side is forbidden
# (writing main, a live Telegram bot); a blocked line never counts as PASS.
step I02 "real GitHub, real HTTP/PostgREST and real Chromium negative evidence" \
  "${DENO_ENV[@]}" deno run --allow-env --allow-net --allow-read --allow-run=node,psql,git .ohcc/v7/tests/http-github-integration.mjs

step H04N "real Ogg/Opus voice file refused by the real handler, never downloaded (3)" \
  "${DENO_ENV[@]}" deno run --allow-env --allow-net --allow-read --allow-write=/tmp --allow-run=/usr/local/bin/python3 .ohcc/v7/tests/voice-native-h04.test.mjs

step RM1 "safe rollback manifest without secrets" python3 .ohcc/v7/env/rollback-manifest.py
step DB2 "real PostgreSQL 17 queue SENDING fencing, concurrency and rollback" bash -c 'psql -v ON_ERROR_STOP=1 -q -d ohcc_int -f .ohcc/v7/tests/queue-reconcile.sql'

# ---------------------------------------------------------------- 9. browser catalog
step B01 "Chromium UI catalog with intercepted REST" node .ohcc/v7/tests/catalog-browser.test.mjs
step B02 "Chromium owner reconciliation dialog with intercepted REST" node .ohcc/v7/tests/queue-ui-browser.test.mjs
step B03 "Chromium readiness phases and task filters" node .ohcc/v7/tests/readiness-phase-browser.test.mjs
step PANEL1 "Chromium report panel shows the message field table (12)" node .ohcc/v7/tests/criteria-panel-browser.test.mjs
step N15 "defect registry on real PostgreSQL 17 and real git (11)" node .ohcc/v7/tests/defects-criteria.test.mjs
step N16 "defect registry in Chromium: shared section, per project numbers, history" node .ohcc/v7/tests/defects-panel-browser.test.mjs
step N31 "per-project registry pages and reopening reasons in Chromium (9)" node .ohcc/v7/tests/defects-registry-browser.test.mjs
step N17 "four teams, 38 directions, GitHub standard and admission gate (7)" node .ohcc/v7/tests/teams-criteria.test.mjs
step N18 "product QA matrix in real Chromium: functional, visual, navigation, buttons, security, widths (8)" node .ohcc/v7/tests/product-qa-browser.test.mjs
step N19 "independent engineering suites: gates, engineering, integration, native readiness" bash -c 'set -e; for t in .ohcc/v7/independent/gates.test.mjs .ohcc/v7/independent/engineering.test.mjs .ohcc/v7/independent/integration.test.mjs supabase/functions/openhands-control-center/v7/readiness-independent.test.mjs; do echo "RUN $t"; node "$t"; done'
step N20 "visual package: completeness, presence and byte hashes (C06/C07)" node .ohcc/v7/tests/visual-package.test.mjs
step N21 "CC7 nine fixes: positive and negative, real ZIP unpack, server ancestry, branch identity (17)" node .ohcc/v7/tests/cc7-nine-fixes.test.mjs
step N22 "chat surface: button menu, project picker, launch without commands, attachments, confirm/edit, report file (6)" node .ohcc/v7/tests/chat-criteria.test.mjs
step N32 "chat over real local HTTP: plain request, foreign chat and voice refusal through the real webhook (4)" "${DENO_ENV[@]}" deno run --allow-env --allow-net=127.0.0.1:8000,127.0.0.1:3000 --allow-read .ohcc/v7/tests/chat-http-integration.mjs
step N33 "E07 answer artifact over real HTTP: parts assembled whole, SHA256 pinned, secrets and gaps refused (4)" "${DENO_ENV[@]}" deno run --allow-env --allow-net=127.0.0.1:8000,127.0.0.1:3111 --allow-read --allow-write --allow-run=psql,postgrest .ohcc/v7/tests/answer-artifact-http.test.mjs
step N34 "G04/G06 defect registry over real HTTP: voice defect needs its recording, GitHub document byte stable across a PostgREST restart (4)" "${DENO_ENV[@]}" deno run --allow-env --allow-net=127.0.0.1:8000,127.0.0.1:3115 --allow-read --allow-write --allow-run=psql,postgrest,git .ohcc/v7/tests/defects-server-g04-g06.mjs
step N35 "H05 chat attachments over the real webhook: size guard before download, SHA256 of the served bytes, secret refusal, containment (4)" "${DENO_ENV[@]}" deno run --allow-env --allow-net --allow-read .ohcc/v7/tests/chat-attachments-h05.mjs
step N36 "G05/G07/G08 over real HTTP, PostgREST and PostgreSQL: screenshot hash kept and bad hash refused, handover to an existing developer, fix and re-QA gate (4)" "${DENO_ENV[@]}" deno run --allow-env --allow-net=127.0.0.1:8000,127.0.0.1:3115 --allow-read --allow-write --allow-run=psql,postgrest,git .ohcc/v7/tests/defects-g05-g08.mjs
step N37 "H01/H02/H07/H08 through the real webhook: button menu, project list with the provider answering and refusing, plain text needs no command, report file answered explicitly, task command always answered and stale confirm refused (7)" "${DENO_ENV[@]}" deno run --allow-env --allow-net --allow-read .ohcc/v7/tests/chat-flow-h01-h08.mjs
step N38 "H03 launch over the real webhook, local PostgREST and a local provider recorder: preview token, operation journal row with the exact reason, confirm replay refused (3)" "${DENO_ENV[@]}" deno run --allow-env --allow-net --allow-read --allow-run=psql,postgrest .ohcc/v7/tests/chat-launch-h03.mjs
step N39 "G05 real bytes over real HTTP, PostgREST and PostgreSQL: the server recomputes the screenshot SHA256, refuses a wrong digest or size and records whether bytes were kept (4)" "${DENO_ENV[@]}" deno run --allow-env --allow-net=127.0.0.1:8000,127.0.0.1:3115 --allow-read --allow-write --allow-run=psql,postgrest,git .ohcc/v7/tests/defects-g05-bytes.mjs
step N40 "G08 strict proof: immutable QA report plus log, ancestry, replay and traversal refusal (13)" node .ohcc/v7/tests/owner-g08-proof.test.mjs
step N41 "H06 and I01-I09 executed checks collected into one evidence file" node .ohcc/v7/env/make-i-series-evidence.mjs

step N23 "free AI adapter: offline analysis, refusals, no paid fallback (6)" node .ohcc/v7/tests/ai-adapter.test.mjs
step N24 "G09/K03: source and artifact identity, substitution refusal, real PostgreSQL manifest (2)" node .ohcc/v7/tests/builds-persistence.test.mjs
step N29 "defect lifecycle through real HTTP, PostgREST and PostgreSQL: concurrency, 9999+, reasons (11)" "${DENO_ENV[@]}" deno run --allow-env --allow-net --allow-read --allow-write --allow-run=psql,python3,postgrest,git .ohcc/v7/tests/cc7-defect-db.mjs
step N30 "TEST archive really downloaded: SHA256/CRC32, unpacked files, tested commit (6)" node .ohcc/v7/tests/cc7-testzip-download.mjs
step N25 "real Chromium renders at four widths plus dark theme, PNG hashes (3)" node .ohcc/v7/tests/renders-browser.test.mjs
step N26 "labelled evidence: RC18 pin, rollback, RUNNING, catalog, prototype, acceptance, history, integrations, quota (11)" node .ohcc/v7/tests/cc7-gap-criteria.test.mjs
step N27 "UI evidence: functional journey, visual values, render compare, audio, video, unconfirmed acceptance (6)" node .ohcc/v7/tests/cc7-ui-evidence.test.mjs
step N28 "per-criterion negative and integration evidence on real PostgreSQL, ZIP and chat (72)" node .ohcc/v7/tests/criteria-kinds.test.mjs

# ---------------------------------------------------------------- 10. rollback rehearsal
ROLE_FIXTURE="$TMP_ROOT/roles.sql"
export ROLE_FIXTURE
LEGACY_SRC="$REPO/supabase/ohcc-stop-notifications.sql"
LEGACY_OUT="$TMP_ROOT/legacy-only.sql"
DUMP="$TMP_ROOT/pre-v7.dump"
export LEGACY_SRC LEGACY_OUT DUMP
step R01 "legacy monitoring backup and restore on real PostgreSQL" bash "$TMP_ROOT/rollback.sh"

cat >"$TMP_ROOT/ctrl-db.sh" <<'SH'
set -e
# Roles are cluster-global and owned by earlier fixtures; clear the QA databases first.
for db in ohcc_int ohcc_ctrl ohcc_rollback ohcc_restore_test ohcc_kinds ohcc_launch ohcc_restore; do dropdb --if-exists --force "$db"; done
# Any remaining owned objects in other databases would block DROP ROLE.
for db in $(psql -tAq -d postgres -c "select datname from pg_database where datname like 'ohcc%'"); do psql -q -d "$db" -c 'DROP OWNED BY anon, authenticated, service_role CASCADE;' >/dev/null 2>&1 || true; done
psql -q -d postgres -c 'DROP ROLE IF EXISTS anon; DROP ROLE IF EXISTS authenticated; DROP ROLE IF EXISTS service_role;'
createdb ohcc_ctrl
psql -v ON_ERROR_STOP=1 -q -d ohcc_ctrl -f .ohcc/v7/tests/isolated-sql.sql
psql -v ON_ERROR_STOP=1 -q -d ohcc_ctrl -f .ohcc/v7/tests/integration-db.sql
echo "PASS isolated controller database ready"
SH

OHCC_DEPLOY_DIR="$ROLLBACK_ROOT/deploy"
FRONTEND_COMMIT=7eec8ce70895d99fbf519d5498b98343bab7ae77
if ! git cat-file -e "$FRONTEND_COMMIT^{commit}" 2>/dev/null; then
  echo "[qa] frontend base commit missing locally, fetching read-only"
  git fetch -q origin "$FRONTEND_COMMIT" 2>/dev/null || true
fi
if git cat-file -e "$FRONTEND_COMMIT^{commit}" 2>/dev/null; then
  mkdir -p "$OHCC_DEPLOY_DIR"
  cp -r "$REPO/supabase/functions/openhands-control-center/." "$OHCC_DEPLOY_DIR/"
  cp "$REPO/index.html" "$OHCC_DEPLOY_DIR/index.html"
  export OHCC_DEPLOY_DIR FRONTEND_COMMIT
  if start_rest ohcc_rollback; then echo "[qa] postgrest ready on ohcc_rollback"; else echo "[qa] postgrest failed to start on ohcc_rollback"; fi
  step R02 "native Deno candidate lifecycle then exact RC18/RC8 restore" bash "$TMP_ROOT/rollback-native.sh"
else
  echo "[qa] SKIP R02 pinned frontend commit unavailable"
  printf 'R02\t3\t0\t0\trollback skipped: pinned frontend commit unavailable\t-\n' >>"$RESULTS"
fi

# ---------------------------------------------------------------- summary
# ---------------------------------------------------------------- 12. independent controller acceptance
if [ -n "$REST_PID" ]; then kill "$REST_PID" 2>/dev/null; wait "$REST_PID" 2>/dev/null; REST_PID=""; fi
step CN0 "isolated controller database for independent acceptance" bash "$TMP_ROOT/ctrl-db.sh"
if start_rest ohcc_ctrl; then echo "[qa] postgrest ready on ohcc_ctrl"; else echo "[qa] postgrest failed to start on ohcc_ctrl"; fi
step CN1 "independent controller native REST (7) and Chromium (5) acceptance" \
  "${DENO_ENV[@]}" deno run --allow-all .ohcc/v7/controller/controller-native.mjs

python3 - "$RESULTS" "$JSON" "$STAMP" "$REPO" "$LOG_DIR" "$START_STATE" <<'PY'
import json, subprocess, sys
results, out, stamp, repo, logdir, start_state_path = sys.argv[1:7]
start_state_path = start_state_path
steps, failed, blocked, total_pass = [], 0, 0, 0
for line in open(results):
    line = line.rstrip("\n")
    if not line:
        continue
    sid, rc, passes, secs, desc, cmd = line.split("\t")
    rc, passes, secs = int(rc), int(passes), int(secs)
    # Exit 77 is reserved for an external blocker the sandbox cannot clear (missing or rejected
    # credential). It is recorded, never counted as a pass and never counted as a defect.
    blocked += rc == 77
    failed += rc != 0 and rc != 77
    total_pass += passes
    steps.append({"id": sid, "command": cmd, "description": desc, "exit_code": rc,
                  "state": "PASS" if rc == 0 else ("BLOCKED" if rc == 77 else "FAIL"),
                  "assertions": passes, "seconds": secs, "log": f"{logdir}/{sid}.log"})
def git(*args):
    return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True).stdout.strip()
start_state = json.load(open(sys.argv[6]))
doc = {
    "schema": "ohcc.env.qa.v1", "stamp": stamp,
    "branch": start_state["branch"], "commit": start_state["commit"],
    "base_commit": start_state["commit"],
    "worktree_dirty": start_state["worktree_dirty"],
    "worktree_fingerprint": start_state["worktree_fingerprint"],
    "tested_blobs": start_state["tested_blobs"],
    "scope": "local disposable environment: loopback PostgreSQL/PostgREST/Deno/Chromium, synthetic upstreams, no production, no paid resources",
    "steps": steps, "failed_steps": failed, "blocked_steps": blocked, "total_assertions": total_pass,
    "result": "PASS" if failed == 0 else "FAIL",
}
open(out, "w").write(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
print(f"[qa] {doc['result']} steps={len(steps)} failed={failed} blocked={blocked} assertions={total_pass}")
print(f"[qa] evidence {out}")
PY


if grep -q '"result": "PASS"' "$JSON"; then FINAL_RC=0; fi
exit "$FINAL_RC"
