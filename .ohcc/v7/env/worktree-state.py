#!/usr/bin/env python3
"""Snapshot the tested tree at the start of a QA run, before any step mutates evidence."""
import hashlib, json, subprocess, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
KEY_PREFIXES = ("supabase/functions/", "supabase/ohcc-", ".ohcc/v7/staging/", ".ohcc/v7/tests/", ".ohcc/v7/env/", ".ohcc/v7/independent/", ".ohcc/v7/baseline/")

def git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True).stdout.strip()

tracked = [p for p in git("ls-files").splitlines() if p]
key_files = [p for p in tracked if p in ("index.html", ".ohcc/version.json", ".ohcc/v7/VERSION") or p.startswith(KEY_PREFIXES)]
blobs = {p: git("hash-object", p) for p in key_files}
fingerprint = hashlib.sha256("\n".join(f"{p}:{blobs[p]}" for p in sorted(blobs)).encode()).hexdigest()
doc = {
    "commit": git("rev-parse", "HEAD"),
    "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
    "worktree_dirty": bool(git("status", "--porcelain", "--untracked-files=no")),
    "worktree_fingerprint": fingerprint,
    "tested_blobs": blobs,
}
Path(sys.argv[1]).write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
print(f"PASS tested tree snapshot {doc['commit'][:12]} dirty={doc['worktree_dirty']} files={len(blobs)}")
