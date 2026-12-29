#!/usr/bin/env bash
# Targeted P03/P04 checks: only the code paths touched in this step, no bootstrap and no
# PostgreSQL/Chromium matrix. Writes .ohcc/v7/evidence/p03-p04-targeted-<stamp>.json.
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$REPO"
STAMP="${1:-$(date -u +%Y%m%dT%H%M%SZ)}"
OUT_DIR=".ohcc/v7/evidence/p03-p04-targeted-$STAMP"
mkdir -p "$OUT_DIR"
TSV="$OUT_DIR/results.tsv"
: >"$TSV"
failed=0
pass_count(){ grep -Eo 'PASS|"cases":[0-9]+|"passed":[0-9]+' "$1" | wc -l; }

run(){
  local id="$1" desc="$2"; shift 2
  local log="$OUT_DIR/$id.log" start end rc n
  start=$(date +%s)
  ( "$@" ) >"$log" 2>&1
  rc=$?
  end=$(date +%s)
  n=$(pass_count "$log")
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$id" "$rc" "$n" "$((end-start))" "$desc" "$*" >>"$TSV"
  if [ "$rc" -eq 0 ]; then
    echo "[targeted] PASS $id $desc ($n signals, $((end-start))s)"
  else
    echo "[targeted] FAIL $id $desc rc=$rc log=$log"
    failed=$((failed+1))
  fi
}

run T01 "P03 full-source redaction (10 cases)" node .ohcc/v7/tests/redaction.test.mjs
run T02 "P03 verified stage/build/session binding, legacy state, long redacted source (18 cases)" node .ohcc/v7/tests/report-binding.test.mjs
run T03 "P04 panel parity and Russian report fixtures (10 cases)" node .ohcc/v7/tests/panel-parity.test.mjs
run T04 "P02/P03 real provider mapping units (12 cases)" node .ohcc/v7/tests/provider-mapping.test.mjs
run T05 "P03 report projection regression (9 cases)" node .ohcc/v7/tests/reports.test.mjs
run T06 "RC18 handler regression over the changed tree (45 checks)" node .ohcc/v7/tests/handler-isolated.test.mjs
run T08 "Handler call graph reaches the candidate modules (11 checks)" node .ohcc/v7/tests/call-graph.test.mjs
run T07 "Deno 2.9.10 typecheck of the changed candidate function" env -u LD_LIBRARY_PATH -u LD_LIBRARY_PATH_ORIG "$HOME/.ohcc-env/bin/deno" check supabase/functions/openhands-control-center/index.ts

python3 - "$OUT_DIR" "$STAMP" "$failed" <<'PY'
import json, sys, time, os
out_dir, stamp, failed = sys.argv[1], sys.argv[2], int(sys.argv[3])
rows = []
for line in open(os.path.join(out_dir, "results.tsv")):
    if not line.strip():
        continue
    i, rc, n, secs, desc, cmd = line.rstrip("\n").split("\t")
    rows.append({"id": i, "exit": int(rc), "signals": int(n), "seconds": int(secs), "description": desc, "command": cmd})
doc = {
    "schema": "ohcc.targeted.v1",
    "stamp": stamp,
    "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "scope": "targeted P03/P04 changes only; no bootstrap, no PostgreSQL/Chromium matrix",
    "steps": rows,
    "failed": failed,
    "result": "PASS" if failed == 0 else "FAIL",
}
path = os.path.join(out_dir, os.path.basename(out_dir) + ".json")
json.dump(doc, open(path, "w"), indent=2, ensure_ascii=False)
open(path, "a").write("\n")
print(f"[targeted] {doc['result']} steps={len(rows)} failed={failed} -> {path}")
sys.exit(0 if failed == 0 else 1)
PY
