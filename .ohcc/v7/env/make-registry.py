#!/usr/bin/env python3
"""Build the 109-record machine registry.

Every record keeps the owner's acceptance status untouched, the local verdict, the
positive/negative/integration checks with their suite, log path, log SHA256 and exit code,
the source files that implement or test the criterion, the exact commands and the artifacts.
The registry never turns a local result into an acceptance: OWNER-QA stays the owner's.
"""
import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = ROOT / ".ohcc/v7/evidence"
ACCEPTANCE = json.loads((ROOT / ".ohcc/v7/acceptance.json").read_text())
KINDS = json.loads((EVIDENCE / "criteria-109-kinds.json").read_text())
VERIFICATION = json.loads((EVIDENCE / "developer-verification.json").read_text())
BLOCKERS = json.loads((EVIDENCE / "env-blockers.json").read_text())
MATRIX_PATH = ROOT / KINDS["matrix"]["evidence"]
MATRIX = json.loads(MATRIX_PATH.read_text())

BASE_IDS = [f"{letter}{n:02d}" for letter, n in
            [(c, i) for c, count in (("A", 8), ("B", 7), ("C", 10), ("D", 8), ("E", 8), ("F", 10),
                                     ("G", 10), ("H", 8), ("I", 10), ("J", 14), ("K", 8), ("L", 8))
             for i in range(1, count + 1)]]

SOURCES = list((ROOT / "supabase/functions/openhands-control-center").rglob("*"))
SOURCES.append(ROOT / "index.html")
SOURCE_TEXT = {}
for path in SOURCES:
    if path.is_file():
        try:
            SOURCE_TEXT[str(path.relative_to(ROOT))] = path.read_text(errors="replace")
        except OSError:
            continue

LOG_EXIT = {}
LOG_STEP = {}
for step in MATRIX["steps"]:
    LOG_EXIT[step["log"]] = step["exit_code"]
    LOG_STEP[step["log"]] = step["id"]


def file_sha(path):
    try:
        return hashlib.sha256(Path(path).read_bytes()).hexdigest()
    except OSError:
        return None


def rel(path):
    try:
        return str(Path(path).resolve().relative_to(ROOT))
    except ValueError:
        return str(path)


RUN_EXIT = {}
for run in VERIFICATION.get("runs", []):
    suite = (run.get("command") or "").split()[-1]
    RUN_EXIT[suite] = {"exitCode": run.get("exitCode"), "log": run.get("log"), "logSha256": run.get("logSha256")}

IMPORT_RE = re.compile(r"from\s+['\"]([^'\"]*supabase/[^'\"]+)['\"]")


def suite_imports(suite):
    path = ROOT / suite if suite else None
    if not path or not path.exists():
        return []
    found = []
    for target in IMPORT_RE.findall(path.read_text(errors="replace")):
        resolved = (path.parent / target).resolve()
        if resolved.exists():
            found.append(rel(resolved))
    return found


RANGE_RE = re.compile(r"\b([A-L])(\d{2})\s*-\s*(?:([A-L]))?(\d{2})\b")


def mentions(text, cid):
    if re.search(r"(?<![\w-])" + re.escape(cid) + r"(?![\w-])", text):
        return True
    number = int(cid[1:])
    for letter, start, end_letter, end in RANGE_RE.findall(text):
        if letter == cid[0] and (end_letter or letter) == cid[0] and int(start) <= number <= int(end):
            return True
    return False


def source_for(cid):
    hits = [name for name, text in SOURCE_TEXT.items() if mentions(text, cid)]
    return sorted(set(hits))


def trim(kind_entries, cid):
    out, seen = [], set()
    for item in kind_entries:
        key = (item.get("suite"), item.get("check"))
        if key in seen:
            continue
        seen.add(key)
        log = item.get("log")
        path = ROOT / log if log else None
        matrix_exit = LOG_EXIT.get(str(path.resolve())) if path else None
        standalone = RUN_EXIT.get(item.get("suite"), {})
        out.append({
            "check": item.get("check"),
            "suite": item.get("suite"),
            "log": log,
            "logSha256": file_sha(path) if path else standalone.get("logSha256"),
            "exitCode": matrix_exit if matrix_exit is not None else standalone.get("exitCode"),
            "matrixStep": LOG_STEP.get(str(path.resolve())) if path else None,
            "logPresent": bool(path and path.exists()),
        })
    return out


def blockers_for(cid):
    found = []
    for blocker in BLOCKERS.get("blockers", []):
        if cid in blocker.get("criterion", ""):
            found.append({"id": blocker["id"], "reason": blocker["reason"],
                          "unblock": blocker.get("unblock") or blocker.get("note") or blocker.get("local_scope")})
    return found


verification = {c["id"]: c for c in VERIFICATION["criteria"]}
records = []
for criterion in ACCEPTANCE["criteria"]:
    cid = criterion["id"]
    kinds = KINDS["criteria"][cid]
    positive = trim(kinds.get("positive", []), cid)
    negative = trim(kinds.get("negative", []), cid)
    integration = trim(kinds.get("integration", []), cid)
    local = verification.get(cid, {})
    suites = sorted({item["suite"] for item in positive + negative + integration})
    records.append({
        "id": cid,
        "requirement": criterion["requirement"],
        "acceptanceStatus": criterion["status"],
        "ownerAccepted": criterion["status"] == "PASS",
        "localVerdict": local.get("verdict", "OPEN"),
        "localLimit": next((e for e in local.get("evidence", []) if isinstance(e, str) and e.startswith("limit:")), None),
        "tests": {"positive": positive, "negative": negative, "integration": integration},
        "kindsPresent": {k: bool(v) for k, v in (("positive", positive), ("negative", negative), ("integration", integration))},
        "kindsComplete": bool(positive and negative and integration),
        "source": sorted(set(source_for(cid)) | ({imp for s in suites for imp in suite_imports(s)} if not source_for(cid) else set())),
        "suites": suites,
        "commands": sorted({f"node {s}" for s in suites} | {"bash .ohcc/v7/env/qa-runner.sh"}),
        "artifacts": [rel(MATRIX_PATH)] + ([".ohcc/v7/evidence/env-readonly-verify.json"] if cid[0] in "DH" else []),
        "testedCommit": MATRIX["commit"],
        "blockers": blockers_for(cid),
    })

missing = [r["id"] for r in records if r["id"] not in BASE_IDS]
dupes = {cid for cid in BASE_IDS if sum(1 for r in records if r["id"] == cid) > 1}
if missing or dupes:
    raise SystemExit(f"registry ids broken: extra={missing} duplicated={sorted(dupes)}")
assert len(records) == 109, len(records)

counts = {
    "records": len(records),
    "ownerAccepted": sum(1 for r in records if r["ownerAccepted"]),
    "verifiedLocally": sum(1 for r in records if r["localVerdict"] == "VERIFIED_LOCALLY"),
    "blocked": sum(1 for r in records if r["localVerdict"] == "BLOCKED"),
    "kindsComplete": sum(1 for r in records if r["kindsComplete"]),
    "withSource": sum(1 for r in records if r["source"]),
    "logsPresent": sum(1 for r in records if all(t["logPresent"] for k in r["tests"].values() for t in k)),
    "externalBlockers": sum(1 for r in records if r["blockers"]),
}
payload = {
    "schema": "ohcc.registry.v1",
    "generated": subprocess.check_output(["date", "-u", "+%Y-%m-%dT%H:%MZ"], text=True).strip(),
    "matrix": KINDS["matrix"],
    "testedCommit": MATRIX["commit"],
    "acceptance": {"source": ".ohcc/v7/acceptance.json", "ownerStatusUnchanged": True,
                   "note": "OWNER-QA остаётся за владельцем: локальные записи не являются приёмкой"},
    "counts": counts,
    "criteria": records,
}
out = EVIDENCE / "CC7-109-REGISTRY.json"
out.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")

lines = ["# Реестр 109 критериев CC7.0", "",
         f"Тестированный коммит: `{MATRIX['commit']}` · матрица `{KINDS['matrix']['evidence']}`",
         f"Записей: {counts['records']} · приёмка владельца: {counts['ownerAccepted']} · "
         f"подтверждено локально: {counts['verifiedLocally']} · блокеров: {counts['externalBlockers']}", "",
         "OWNER-QA — отдельно, за владельцем. Ниже локальные результаты и доказательства.", "",
         "| ID | Требование | Владелец | Локально | + | − | ∫ | Источник |", "|---|---|---|---|---|---|---|---|"]
for r in records:
    src = ", ".join(s.rsplit("/", 1)[-1] for s in r["source"][:2]) or "—"
    yn = lambda flag: "✓" if flag else "—"
    lines.append(f"| {r['id']} | {r['requirement']} | {r['acceptanceStatus']} | {r['localVerdict']} | "
                 f"{yn(r['kindsPresent']['positive'])} | {yn(r['kindsPresent']['negative'])} | "
                 f"{yn(r['kindsPresent']['integration'])} | {src} |")
(EVIDENCE / "CC7-109-REGISTRY.md").write_text("\n".join(lines) + "\n")
print(json.dumps(counts, ensure_ascii=False))
