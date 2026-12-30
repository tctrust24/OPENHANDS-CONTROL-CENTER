#!/usr/bin/env python3
"""Per-criterion evidence index: which real check ran, in which step, with which exit code.

Reads the newest PASS matrix, greps every step log for the check lines that the suites
printed, and pins each log by SHA256 plus the exact source commit. A criterion only gets an
entry when a check with that identifier really printed in an executed step.
"""
import glob
import hashlib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
OUT = os.path.join(ROOT, ".ohcc/v7/evidence/CC7-EVIDENCE-INDEX.json")
LINE = re.compile(r"^(?:\[qa\]\s+)?(PASS|FAIL|BLOCKED)\s+([A-Z]\d{2}[A-Za-z0-9_-]*)\b")


def newest_matrix():
    docs = []
    for path in glob.glob(os.path.join(ROOT, ".ohcc/v7/evidence/env-qa-*.json")):
        try:
            doc = json.load(open(path))
        except (OSError, ValueError):
            continue
        if re.fullmatch(r"\d{8}T\d{6}Z", str(doc.get("stamp") or "")):
            docs.append((doc, path))
    return max(docs, key=lambda d: d[0]["stamp"]) if docs else (None, None)


def sha256(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def main():
    matrix, matrix_path = newest_matrix()
    if not matrix:
        print("no matrix", file=sys.stderr)
        return 1
    source = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    acceptance = json.load(open(os.path.join(ROOT, ".ohcc/v7/acceptance.json")))
    rows = acceptance["criteria"] if isinstance(acceptance, dict) and "criteria" in acceptance else acceptance
    if isinstance(rows, dict):
        rows = list(rows.values())

    checks = {}
    for step in matrix.get("steps", []):
        log = step.get("log")
        if not log:
            continue
        path = os.path.join(ROOT, log)
        if not os.path.exists(path):
            continue
        digest = sha256(path)
        for raw in open(path, errors="replace"):
            match = LINE.match(raw.strip())
            if not match:
                continue
            status, cid = match.groups()
            checks.setdefault(cid.split("-")[0], []).append({
                "check": cid, "status": status, "step": step.get("command", "")[:120],
                "exitCode": step.get("exit_code"), "log": log, "logSha256": digest,
            })

    criteria = {}
    for row in rows:
        cid = row["id"]
        found = checks.get(cid, [])
        criteria[cid] = {
            "status": row.get("status"),
            "title": row.get("title") or row.get("name"),
            "checks": found,
            "checkCount": len(found),
            "passed": sum(1 for c in found if c["status"] == "PASS"),
        }

    open_criteria = [cid for cid, c in criteria.items() if c["status"] != "PASS"]
    missing = [cid for cid in open_criteria if not criteria[cid]["checks"]]
    doc = {
        "sourceHead": source,
        "matrix": os.path.relpath(matrix_path, ROOT),
        "matrixStamp": matrix["stamp"],
        "matrixSteps": len(matrix.get("steps", [])),
        "criteria": criteria,
        "openCriteria": open_criteria,
        "openWithoutExecutedCheck": missing,
    }
    json.dump(doc, open(OUT, "w"), ensure_ascii=False, indent=1, sort_keys=True)
    print(json.dumps({"index": os.path.relpath(OUT, ROOT), "sourceHead": source[:12],
                      "open": len(open_criteria), "openWithoutExecutedCheck": missing}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
