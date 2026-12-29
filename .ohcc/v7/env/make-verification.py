#!/usr/bin/env python3
"""Developer verification table for all 109 criteria.

Runs every criterion test, records its real exit code and the criterion ids it proves,
and writes .ohcc/v7/evidence/developer-verification.{json,md}. Acceptance statuses in
acceptance.json are read only: independent acceptance stays with the controller/owner.
"""
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
ACC = os.path.join(ROOT, ".ohcc/v7/acceptance.json")
OUT_JSON = os.path.join(ROOT, ".ohcc/v7/evidence/developer-verification.json")
OUT_MD = os.path.join(ROOT, ".ohcc/v7/evidence/developer-verification.md")

# Criteria already proven by a native run recorded in evidence (not a Node test).
EVIDENCE_VERIFIED = {
    "A07": {
        "command": "env -u LD_LIBRARY_PATH -u LD_LIBRARY_PATH_ORIG deno run --allow-net=127.0.0.1:8000,app.all-hands.dev,ebhvdcncwxymbonwonzh.supabase.co --allow-env --allow-read .ohcc/v7/controller/controller-active-guard.test.mjs",
        "evidence": [".ohcc/v7/evidence/A07-active-guard.json", ".ohcc/v7/evidence/A07-active-guard.log"],
    },
}

TESTS = [
    ("node .ohcc/v7/tests/criteria-logic.test.mjs", "P01-P04 criterion logic"),
    ("node .ohcc/v7/tests/criteria-handler.test.mjs", "P01 handler parity and launch gate"),
    ("node .ohcc/v7/tests/criteria-panel-browser.test.mjs", "P03/P04 report panel"),
    ("node .ohcc/v7/tests/controller-criteria.test.mjs", "P07 controller"),
    ("node .ohcc/v7/tests/diagnostics-criteria.test.mjs", "P07 diagnostics"),
    ("node .ohcc/v7/tests/builds-criteria.test.mjs", "P08 builds"),
    ("node .ohcc/v7/tests/defects-criteria.test.mjs", "P06 defect registry on PostgreSQL and git"),
    ("node .ohcc/v7/tests/defects-panel-browser.test.mjs", "P06 defect registry in Chromium"),
    ("node .ohcc/v7/tests/teams-criteria.test.mjs", "P05 teams, directions, standard and admission gate"),
    ("node .ohcc/v7/tests/product-qa-browser.test.mjs", "product QA matrix in Chromium"),
    ("node .ohcc/v7/tests/visual-package.test.mjs", "visual package completeness and hashes"),
    ("node .ohcc/v7/tests/chat-criteria.test.mjs", "chat surface: menu, picker, launch, attachments, confirm and report file"),
]

# Criteria that cannot be closed in this sandbox, with the exact reason.
BLOCKED = {
    "A02": "Deployed source bytes and schema need the Supabase service credential; production reads are outside the STOP-GATE.",
    "A03": "Rollback of the deployed environment is a production action; only the local rehearsal is allowed.",
    "A05": "Continuity of the deployed token values is an owner attestation; the local contract is proven unchanged.",
    "B05": "Live identity of deployed sessions is provider data; the mapping is proven, the deployed values are not read.",
    "B06": "Deployed priority values are production data; the local persistence is proven.",
    "B07": "Requires the deployed panel against live data; the local panel is proven.",
    "B08": "Requires the deployed panel against live data.",
    "C05": "The interactive prototype exists and is hashed in the visual package, but approving the design direction is the owner decision. Approval is an owner action by definition.",
    "C10": "Gate proven and refusing: the real package is not admitted because the design direction (C05) is not approved by the owner. The admission package needs C01-C09.",
    "E01": "Generation and queueing are proven; the transport needs an authorised Telegram test recipient.",
    "E02": "Generation and queueing are proven; the transport needs an authorised Telegram test recipient.",
    "F04": "Owner-attested review of the current build cannot be produced by the developer.",
    "F05": "Owner-attested review records are owner data.",
    "F06": "Independent acceptance is an owner action.",
    "F07": "Deployed owner review is owner data.",
    "F09": "Deployed regression state is owner data.",
    "H04": "Voice needs a confirmed free STT quota.",
    "H06": "STT needs a confirmed free quota; none is confirmed.",
    "I05": "Answer analysis needs a free AI quota; none is confirmed, and paid fallback is forbidden.",
    "J03": "Same as J01.",
    "J07": "Sound assets are product deliverables pending owner approval.",
    "J08": "Video assets are product deliverables pending owner approval.",
    "J09": "Same as J01.",
    "J10": "Same as J01.",
    "J14": "The admission protocol needs the independent controller run.",
}


# A verified local criterion can still have a part that only a live provider can prove.
LIMITS = {
    "H01": "Buttons are proven with the exact Telegram update payloads; live delivery to an authorised chat is not exercised.",
    "H02": "The picker is proven against the real catalog code path; live delivery is not exercised.",
    "H03": "Preview, confirmation, expiry and STOP-GATE refusal are proven; live delivery is not exercised.",
    "H05": "Size check, download path and hashing are proven with a captured update; a live upload is not exercised.",
    "H07": "Confirm and edit are proven on the captured draft; live delivery is not exercised.",
    "H08": "The report document is proven through the sendDocument payload; live delivery is not exercised.",
}


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def latest_matrix():
    """The newest stamped matrix run, so this table is bound to the same tree."""
    pattern = re.compile(r"env-qa-\d{8}T\d{6}Z\.json$")
    files = sorted(p for p in glob.glob(os.path.join(ROOT, ".ohcc/v7/evidence/env-qa-*.json")) if pattern.search(p))
    for path in reversed(files):
        try:
            data = json.load(open(path))
        except ValueError:
            continue
        if data.get("result") in ("PASS", "FAIL"):
            return os.path.relpath(path, ROOT), data
    return None, None


TOOLS = ("deno", "postgrest", "postgres", "node", "chromium", "playwright", "python")


def environment(log_dir):
    values = {}
    try:
        for line in open(os.path.join(ROOT, log_dir, "ENV.log")):
            if line.startswith("PASS "):
                _, name, rest = line.split(" ", 2)
                if name in TOOLS and name not in values:
                    values[name] = rest.strip()
    except OSError:
        pass
    return values


def run(cmd):
    proc = subprocess.run(cmd, shell=True, cwd=ROOT, capture_output=True, text=True)
    out = proc.stdout + proc.stderr
    ids = []
    for line in out.splitlines()[::-1]:
        if line.startswith("{"):
            try:
                payload = json.loads(line)
            except ValueError:
                continue
            ids = payload.get("ids") or []
            break
    return proc.returncode, ids, out


def main():
    tested_commit = git("rev-parse", "HEAD")
    tested_tree = git("rev-parse", "HEAD^{tree}")
    tested_branch = git("rev-parse", "--abbrev-ref", "HEAD")
    dirty_before = bool(git("status", "--porcelain", "--", ":!.ohcc/v7/evidence"))
    acc = json.load(open(ACC))
    rows = acc["criteria"]
    proven = {}
    runs = []
    for cmd, title in TESTS:
        code, ids, out = run(cmd)
        log = os.path.join(".ohcc/v7/evidence", "verify-" + re.sub(r"\W+", "-", title) + ".log")
        with open(os.path.join(ROOT, log), "w") as fh:
            fh.write(out)
        runs.append({"command": cmd, "title": title, "exitCode": code, "criteria": ids,
                     "log": log, "logSha256": sha256_file(os.path.join(ROOT, log))})
        if code == 0:
            for cid in ids:
                proven.setdefault(cid, []).append(cmd)
    for cid, info in EVIDENCE_VERIFIED.items():
        try:
            with open(os.path.join(ROOT, info["evidence"][0])) as fh:
                if json.load(fh).get("result") == "PASS":
                    proven.setdefault(cid, []).append(info["command"])
        except (OSError, ValueError):
            pass
    table = []
    for row in rows:
        cid = row["id"]
        entry = {"id": cid, "requirement": row["requirement"], "acceptanceStatus": row["status"]}
        if row["status"] == "PASS":
            entry.update(verdict="ACCEPTED_BY_OWNER", commands=[], evidence=row.get("evidence", []))
            if cid in BLOCKED:
                entry["deployedRemainder"] = BLOCKED[cid]
        elif cid in proven:
            logs = [r["log"] for r in runs if r["exitCode"] == 0 and cid in r["criteria"]]
            entry.update(verdict="VERIFIED_LOCALLY", commands=proven[cid], evidence=logs,
                         limit=LIMITS.get(cid, "Local sandbox evidence only; independent acceptance stays with the controller/owner."))
        elif cid in BLOCKED:
            entry.update(verdict="BLOCKED", reason=BLOCKED[cid], commands=[], evidence=[".ohcc/v7/evidence/env-blockers.json"])
        else:
            entry.update(verdict="OPEN", reason="Outside the allowed scope of this session.", commands=[], evidence=[])
        table.append(entry)
    counts = {}
    for e in table:
        counts[e["verdict"]] = counts.get(e["verdict"], 0) + 1
    dirty = dirty_before
    dirty_after = bool(git("status", "--porcelain", "--", ":!.ohcc/v7/evidence"))
    matrix_path, matrix = latest_matrix()
    doc = {"schema": "ohcc.developer-verification.v2", "total": len(table), "counts": counts,
           "note": "Developer record only. No acceptance.json status was changed; independent acceptance is the controller's.",
           "testedCommit": tested_commit,
           "testedBranch": tested_branch,
           "testedTree": tested_tree,
           "worktreeDirty": dirty,
           "worktreeDirtyScope": "tracked source outside .ohcc/v7/evidence",
           "worktreeDirtyAfterEvidence": dirty_after,
           "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "matrix": ({"evidence": matrix_path, "stamp": matrix.get("stamp"), "commit": matrix.get("commit"),
                       "worktreeDirty": matrix.get("worktree_dirty"), "steps": len(matrix.get("steps", [])),
                       "failedSteps": matrix.get("failed_steps"), "assertions": matrix.get("total_assertions"),
                       "result": matrix.get("result")} if matrix else None),
           "environment": environment(os.path.join(".ohcc/v7/evidence", "env-qa-" + str(matrix.get("stamp")))) if matrix else {},
           "runs": runs, "criteria": table}
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    with open(OUT_MD, "w") as fh:
        fh.write("# Developer verification — all %d criteria\n\n" % len(table))
        fh.write("Developer evidence only; acceptance.json is read-only here and independent acceptance stays with the controller/owner.\n\n")
        fh.write("Tested commit `%s` (tree `%s`) on `%s`, source worktree dirty before the run: %s, generated %s.\n\n" % (
            tested_commit, tested_tree[:12], tested_branch, dirty, doc["generatedAt"]))
        if doc["matrix"]:
            fh.write("Bound matrix run `%s` (%s steps, %s assertions, %s failed, commit `%s`).\n\n" % (
                doc["matrix"]["evidence"], doc["matrix"]["steps"], doc["matrix"]["assertions"], doc["matrix"]["failedSteps"], doc["matrix"]["commit"]))
        fh.write("Counts: " + ", ".join("%s=%d" % (k, v) for k, v in sorted(counts.items())) + "\n\n")
        fh.write("| Criterion | Requirement | Acceptance | Developer verdict | Evidence / reason |\n|---|---|---|---|---|\n")
        for e in table:
            detail = e.get("reason") or e.get("deployedRemainder") or ", ".join(e.get("commands") or []) or ""
            fh.write("| %s | %s | %s | %s | %s |\n" % (e["id"], e["requirement"], e["acceptanceStatus"], e["verdict"], detail.replace("|", "/")))
    failed = [r for r in runs if r["exitCode"] != 0]
    print(json.dumps({"criteria": len(table), "counts": counts, "failedTests": [r["command"] for r in failed]}, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
