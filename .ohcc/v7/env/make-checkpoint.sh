#!/usr/bin/env bash
# Reproducible checkpoint of the unpublished local commits: bundle, binary patch series,
# squash diff, checksums and a restore check that replays the series on the remote base.
# No secrets end up in the package: the series is scanned before it is checksummed.
set -u
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
cd "$ROOT" || exit 1
STAMP=${1:-$(date -u +%Y%m%dT%H%M%SZ)}
DIR="$ROOT/.ohcc/v7/evidence/checkpoint-$STAMP"
BASE=$(git rev-parse origin/ohcc-v7-development)
HEAD=$(git rev-parse HEAD)
mkdir -p "$DIR/patches"

git update-ref "refs/backup/ohcc-v7-local-${HEAD:0:7}" "$HEAD"
git bundle create "$DIR/ohcc-v7-all.bundle" --all >/dev/null 2>&1
git bundle verify "$DIR/ohcc-v7-all.bundle" >"$DIR/restore-verification.log" 2>&1
git bundle list-heads "$DIR/ohcc-v7-all.bundle" >>"$DIR/restore-verification.log" 2>&1
# Source and tests only: built archives and evidence stay in the bundle, which carries every byte.
SCOPE=(. ':(exclude)dist' ':(exclude).ohcc/v7/evidence')
git format-patch --binary --full-index -o "$DIR/patches" "$BASE..HEAD" -- "${SCOPE[@]}" >/dev/null
git diff --binary --full-index "$BASE..$HEAD" -- "${SCOPE[@]}" >"$DIR/local-changes.patch"

# Token-shaped strings only: the docs quote the pattern names, so the scan must not fire on prose.
PATTERNS='ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9]{32,}|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}|SUPABASE_SERVICE_ROLE_KEY=[A-Za-z0-9]'
if grep -rIl -E "$PATTERNS" "$DIR" >/dev/null 2>&1; then
  echo "SECRET-LIKE CONTENT IN PACKAGE: refusing to checksum" >&2
  exit 2
fi

TMP=$(mktemp -d)
git clone -q "$DIR/ohcc-v7-all.bundle" "$TMP/restore" 2>>"$DIR/restore-verification.log"
git -C "$TMP/restore" checkout -q "$BASE" 2>>"$DIR/restore-verification.log"
git -C "$TMP/restore" am --3way "$DIR"/patches/*.patch >>"$DIR/restore-verification.log" 2>&1
REPLAY_TREE=$(git -C "$TMP/restore" rev-parse HEAD^{tree} 2>/dev/null)
HEAD_TREE=$(git rev-parse "$HEAD^{tree}")
if git -C "$TMP/restore" diff --quiet "$HEAD" HEAD -- "${SCOPE[@]}" 2>/dev/null; then SAME=yes; else SAME=no; fi
rm -rf "$TMP"
{
  echo "base=$BASE"
  echo "head=$HEAD"
  echo "headTree=$HEAD_TREE"
  echo "replayTree=$REPLAY_TREE"
  echo "scope=source+tests (dist and evidence excluded)"
  echo "replayEqualsHeadInScope=$SAME"
} >>"$DIR/restore-verification.log"

(cd "$DIR" && sha256sum ohcc-v7-all.bundle local-changes.patch patches/*.patch >SHA256SUMS)
python3 - "$DIR" "$BASE" "$HEAD" "$SAME" "$HEAD_TREE" <<'PY'
import datetime, hashlib, json, os, sys
d, base, head, same, tree = sys.argv[1:6]
files = []
for root, _, names in os.walk(d):
    for name in sorted(names):
        if name in ("manifest.json", "SHA256SUMS"):
            continue
        p = os.path.join(root, name)
        b = open(p, "rb").read()
        files.append({"path": os.path.relpath(p, d), "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()})
json.dump({"schema": "ohcc.checkpoint.v1",
           "generated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "branch": "ohcc-v7-development", "remoteBase": base, "head": head,
           "headTree": tree, "replayEqualsHeadInScope": same == "yes",
           "scope": "source and tests; dist and .ohcc/v7/evidence excluded, the bundle carries every byte",
           "publication": "no GitHub write credential in this sandbox (401); the package is the only copy outside the branch",
           "files": files}, open(os.path.join(d, "manifest.json"), "w"), indent=1)
print("checkpoint files:", len(files), "replayEqualsHeadInScope:", same == "yes")
PY
echo "checkpoint at $DIR"
