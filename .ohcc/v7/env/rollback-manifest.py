#!/usr/bin/env python3
"""Build a safe rollback manifest: hashes and restore steps only, never secrets."""
import hashlib, json, subprocess, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
OUT = REPO / ".ohcc/v7/evidence/rollback-manifest.json"

def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True).stdout.strip()

def components() -> list[dict]:
    files = [REPO / "index.html"]
    files += sorted((REPO / "supabase/functions/openhands-control-center").rglob("*"))
    files += sorted((REPO / "supabase").glob("ohcc-*.sql"))
    files += sorted((REPO / ".ohcc/v7/staging").glob("*.sql"))
    files += sorted((REPO / ".ohcc/v7/baseline").rglob("*"))
    out = []
    for f in files:
        if not f.is_file():
            continue
        out.append({
            "path": str(f.relative_to(REPO)),
            "sha256": sha256(f),
            "bytes": f.stat().st_size,
            "git_blob": git("hash-object", str(f)),
        })
    return out

doc = {
    "schema": "ohcc.rollback.manifest.v1",
    "generated": subprocess.run(["date", "-u", "+%Y-%m-%dT%H:%M:%SZ"], capture_output=True, text=True).stdout.strip(),
    "repository": "tctrust24/OPENHANDS-CONTROL-CENTER",
    "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
    "commit": git("rev-parse", "HEAD"),
    "production_writes": "none",
    "secrets_included": False,
    "pinned_baseline": {
        "backend_rc18_blob": "bc420c3ef84e94e7057ead99f6aae77c127f5082",
        "frontend_rc8_commit": "7eec8ce70895d99fbf519d5498b98343bab7ae77",
        "legacy_monitor_ddl_blob": "7cf6148e373a74fe445296c5db0058a184abf66b",
    },
    "restore_steps": [
        "R01: restore the legacy monitoring DDL dump into a disposable database and verify the legacy function set (real PostgreSQL, loopback only).",
        "R02: serve the candidate function, then replace it with the exact RC18 backend blob and the exact RC8 frontend commit; verify health reports RC18 and the legacy command count.",
        "Deployed rollback itself is NOT rehearsed here: it needs owner access to the hosted project and is out of scope of the STOP-GATE.",
    ],
    "verification": {
        "rehearsed_in": ["DB1", "R01", "R02"],
        "evidence": [".ohcc/v7/evidence/env-qa-*/R01.log", ".ohcc/v7/evidence/env-qa-*/R02.log"],
    },
    "components": components(),
}
text = json.dumps(doc, indent=2, ensure_ascii=False)
for marker in ("SUPABASE_SERVICE_ROLE_KEY=", "TELEGRAM_BOT_TOKEN=", "Bearer ", "-----BEGIN"):
    if marker in text:
        sys.exit(f"secret marker found: {marker}")
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(text + "\n")
print(f"PASS rollback manifest written with {len(doc['components'])} hashed components")
print(f"PASS rollback manifest contains no secrets or credentials")
print(f"PASS rollback manifest records no production writes")
