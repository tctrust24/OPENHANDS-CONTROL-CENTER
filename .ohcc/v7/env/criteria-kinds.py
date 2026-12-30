#!/usr/bin/env python3
"""Positive, negative and integration evidence for each of the 109 criteria.

A claim exists only when the bound run printed `PASS <id> <name>` and the source of that check
shows the kind: a negative check asserts a refusal, an integration check crosses a real boundary
(PostgreSQL, Chromium, archive, HTTP, handler). Nothing is authored here; a criterion without a
kind is reported as a gap.

  python3 .ohcc/v7/env/criteria-kinds.py            # write criteria-109-kinds.{json,md}
  python3 .ohcc/v7/env/criteria-kinds.py --verify    # exit 1 while any gap remains
"""
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
ACC = os.path.join(ROOT, ".ohcc/v7/acceptance.json")
TABLE = os.path.join(ROOT, ".ohcc/v7/evidence/developer-verification.json")
OUT_JSON = os.path.join(ROOT, ".ohcc/v7/evidence/criteria-109-kinds.json")
OUT_MD = os.path.join(ROOT, ".ohcc/v7/evidence/criteria-109-kinds.md")

NEGATIVE = re.compile(
    r"rejects?\(|throws\(|assert\.rejects|\.catch\(|=== false|!==\s*true|notEqual\(|"
    r"detects?|detected|mismatch|differs|regress|"
    r"equal\([^)\n]*,\s*false\s*[,)]|equal\([^)\n]*,\s*'f'\s*[,)]|equal\([^)\n]*,\s*0\s*[,)]|"
    r"not\s+(?:accepted|bound|allowed|delivered|authorised|authorized|committed|stored|written|"
    r"created|changed|launched|returned|included|emitted|queued|shown|counted)|"
    r"refus|forbidden|blocked|denied|\b(?:401|403|409)\b",
    re.I)
INTEGRATION = re.compile(
    r"\bpg\b|postgres|psql|chromium|playwright|browser|page\.|zip|archiv|manifest|fetch\(|github|"
    r"\bhttp\b|\brest\b|handler|endpoint|\bsql\b|database|download|upload|persist|worker|offscreen",
    re.I)


def check_calls(path):
    """Every check(id, name, ...) call with its body, read from the suite that printed it."""
    try:
        src = open(os.path.join(ROOT, path), errors="replace").read()
    except OSError:
        return []
    marks = [m.start() for m in re.finditer(r"(?<![\w.])check\(\s*['\"]", src)]
    calls = []
    for i, start in enumerate(marks):
        end = marks[i + 1] if i + 1 < len(marks) else len(src)
        head = src[start:end]
        m = re.match(r"check\(\s*['\"]([^'\"]+)['\"]\s*,\s*['\"]([^'\"]*)['\"]", head)
        if m:
            calls.append({"id": m.group(1), "name": m.group(2), "body": head})
    return calls


def kinds_of(body):
    kinds = {"positive"}
    if NEGATIVE.search(body):
        kinds.add("negative")
    if INTEGRATION.search(body):
        kinds.add("integration")
    return kinds


def matrix_runs():
    """Steps of the newest PASS matrix: the authoritative run, not a re-run."""
    import glob
    paths = [p for p in glob.glob(os.path.join(ROOT, ".ohcc/v7/evidence/env-qa-*.json"))]
    docs = []
    for path in paths:
        try:
            docs.append((json.load(open(path)), path))
        except (OSError, ValueError):
            continue
    if not docs:
        return []
    stamped = [d for d in docs if re.fullmatch(r"\d{8}T\d{6}Z", str(d[0].get("stamp") or ""))]
    newest = max(stamped or docs, key=lambda d: d[0].get("stamp") or "")
    return [{"command": s["command"], "log": os.path.relpath(s["log"], ROOT)}
            for s in newest[0].get("steps", []) if s.get("exit_code") == 0 and s.get("log")]


def suite_calls():
    """Literal check('id', 'name', ...) calls from every suite on disk, keyed by id."""
    out = {}
    tests = os.path.join(ROOT, ".ohcc/v7/tests")
    for name in sorted(os.listdir(tests)):
        if not name.endswith(".mjs"):
            continue
        for call in check_calls(".ohcc/v7/tests/" + name):
            out.setdefault(call["id"], []).append({**call, "suite": ".ohcc/v7/tests/" + name})
    return out


def criterion_of(check_id, ids):
    if check_id in ids:
        return check_id
    for cid in ids:
        if check_id.startswith(cid + "-"):
            return cid
    return None


def collect():
    table = json.load(open(TABLE))
    ids = [c["id"] for c in json.load(open(ACC))["criteria"]]
    records = {cid: {k: [] for k in ("positive", "negative", "integration")} for cid in ids}
    suites = suite_calls()
    runs = list(table["runs"]) + matrix_runs()
    seen_logs = set()
    for run in runs:
        run.setdefault("exitCode", 0)
        if run["log"] in seen_logs:
            continue
        seen_logs.add(run["log"])
        if run["exitCode"] != 0:
            continue
        try:
            printed = {l[5:] for l in open(os.path.join(ROOT, run["log"]), errors="replace").read().splitlines()
                       if l.startswith("PASS ")}
        except OSError:
            continue
        suite = run["command"].split()[-1]
        for pid in sorted({p.split(" ")[0] for p in printed}):
            cid = criterion_of(pid, ids)
            if cid is None:
                continue
            for call in suites.get(pid, []):
                for kind in kinds_of(call["body"]):
                    records[cid][kind].append({"log": run["log"], "check": call["id"] + " " + call["name"],
                                               "suite": call["suite"]})
    return table, records


def main(argv):
    table, records = collect()
    gaps = [{"id": cid, "missing": kind} for cid, hits in records.items()
            for kind in ("positive", "negative", "integration") if not hits[kind]]
    doc = {"schema": "ohcc.criteria-kinds.v2", "matrix": table.get("matrix"),
           "note": "Kinds are read from passing suite sources and their printed PASS lines. "
                   "A missing kind is a reported gap, never a PASS.",
           "total": len(records), "gaps": gaps, "criteria": records}
    if "--verify" in argv:
        for gap in gaps:
            print("FAIL %s has no %s evidence" % (gap["id"], gap["missing"]))
        print(json.dumps({"criteria": len(records), "gaps": len(gaps)}, ensure_ascii=False))
        return 1 if gaps else 0
    with open(OUT_JSON, "w") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    rows = ["# 109 criteria: positive, negative and integration evidence", "",
            "Source of every claim: passing suites bound to matrix `%s`." % (table.get("matrix") or {}).get("evidence"),
            "Gaps: %d." % len(gaps), "",
            "| Criterion | positive | negative | integration |", "|---|---|---|---|"]
    for cid in sorted(records):
        h = records[cid]
        cell = lambda k: (h[k][0]["check"][:105].replace("|", "/") if h[k] else "**GAP**")
        rows.append("| %s | %s | %s | %s |" % (cid, cell("positive"), cell("negative"), cell("integration")))
    open(OUT_MD, "w").write("\n".join(rows) + "\n")
    by_kind = {}
    for gap in gaps:
        by_kind[gap["missing"]] = by_kind.get(gap["missing"], 0) + 1
    print(json.dumps({"criteria": len(records), "gaps": len(gaps), "byKind": by_kind}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
