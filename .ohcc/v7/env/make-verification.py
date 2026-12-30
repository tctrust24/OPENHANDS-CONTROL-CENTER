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
    ("node .ohcc/v7/tests/defects-registry-browser.test.mjs", "P06 per-project registry pages and reopening reasons in Chromium"),
    ("node .ohcc/v7/tests/teams-criteria.test.mjs", "P05 teams, directions, standard and admission gate"),
    ("node .ohcc/v7/tests/product-qa-browser.test.mjs", "product QA matrix in Chromium"),
    ("node .ohcc/v7/tests/visual-package.test.mjs", "visual package completeness and hashes"),
    ("node .ohcc/v7/tests/chat-criteria.test.mjs", "chat surface: menu, picker, launch, attachments, confirm and report file"),
    ("node .ohcc/v7/tests/cc7-nine-fixes.test.mjs", "nine fixed defects with real ZIP, ancestry and branch identity"),
    ("node .ohcc/v7/tests/ai-adapter.test.mjs", "free AI adapter: offline analysis and refusals"),
    ("node .ohcc/v7/tests/builds-persistence.test.mjs", "build source/artifact identity and real PostgreSQL manifest"),
    ("node .ohcc/v7/tests/renders-browser.test.mjs", "real Chromium renders with PNG hashes"),
    ("node .ohcc/v7/tests/cc7-gap-criteria.test.mjs", "labelled evidence for the remaining criteria"),
    ("node .ohcc/v7/tests/cc7-ui-evidence.test.mjs", "UI evidence: journey, visuals, render compare, audio, video"),
    ("node .ohcc/v7/tests/criteria-kinds.test.mjs", "per-criterion negative and integration evidence on real PostgreSQL and real ZIP"),
]

# Criteria that cannot be closed in this sandbox, with the exact reason.
BLOCKED = {
    "A02": "Synchronising the deployed server with GitHub needs the production service credential and a deployment action; both are outside the STOP-GATE. The unauthenticated call is refused with 401, which is recorded.",
    "A05": "Continuity of the deployed token values is an owner attestation over production secrets; only the local contract is proven.",
    "B07": "The general overview against live production sessions needs production credentials; the projection is proven on the real code path.",
    "B08": "The deployed panel against live data needs production credentials; the local panel is proven in Chromium.",
    "C10": "Admission of the engineering package requires the owner-approved design direction (C05) plus C01-C09 acceptance; the gate itself is proven and refusing.",
    "E01": "Transport of the automatic report needs an authorised Telegram test recipient; generation and queueing are proven.",
    "E02": "Transport of the Russian report needs an authorised Telegram test recipient; the text pipeline is proven.",
    "H04": "A native Telegram voice message needs a real bot with an authorised test destination; the intake path is proven.",
}


# A verified local criterion can still have a part that only a live provider can prove.
LIMITS = {
    "H01": "Buttons are proven with the exact Telegram update payloads; live delivery to an authorised chat is not exercised.",
    "H02": "The picker is proven against the real catalog code path; live delivery is not exercised.",
    "H03": "Preview, confirmation, expiry and STOP-GATE refusal are proven; live delivery is not exercised.",
    "H05": "Size check, download path and hashing are proven with a captured update; a live upload is not exercised.",
    "H07": "Confirm and edit are proven on the captured draft; live delivery is not exercised.",
    "H08": "The report document is proven through the sendDocument payload; live delivery is not exercised.",
    "A01": "The RC18 baseline is pinned by SHA256 and a change is refused; the deployed copy is not read.",
    "A03": "A reservation and a rollback of real files and real rows are rehearsed locally; rolling back the deployed environment is a production action and stays blocked.",
    "A07": "Every active lifecycle state refuses a second launch in the real controller module; the live deployment is not exercised.",
    "B05": "The primary developer is projected and validated per project on the real catalog code; live session identities are not read.",
    "B06": "Priority bounds 1..100 are proven on the real validator; deployed priority values are not read.",
    "C05": "The preparation gate refuses a prototype without an owner approval and never authorises a launch; approving the design direction is the owner decision.",
    "C06": "Five real Chromium renders at 360/768/1024/1440 and dark are produced with PNG SHA256; owner approval of the design is separate.",
    "F04": "A real Chromium journey (overview, projects, detail, QA tab, back) passes; owner-attested review of the build is separate.",
    "F05": "Contrast, font size and touch height are measured in the browser; owner visual review is separate.",
    "F06": "Self acceptance, foreign reviewers, non-independent reviews and forged digests are refused by the real readiness module; the owner attestation itself is an owner action.",
    "F07": "Readiness history and its delta are computed by the real module; the deployed history is owner data.",
    "F09": "A regression turns PASS into FAIL, the readiness drops and publication is blocked; the deployed state is not read.",
    "G09": "Source and artifact identities are separate, the manifest is persisted in real PostgreSQL 17 and read back; the deployed registry is not written.",
    "K03": "The archive is bound to the exact tested revision, every file is hashed, and a tampered artifact, a swapped file or a rewritten source hash are refused.",
    "I04": "The offline analyser is deterministic and needs no key; a live provider call is not exercised because no authorised free endpoint exists.",
    "I05": "Contradictions, unsupported claims and blockers are detected on real texts; the model-assisted path is the same adapter that is refused without a key.",
    "I06": "A claim with a log is accepted and a bare claim is not; the live model is not exercised.",
    "I10": "The product analysis works with no external AI at all; the live model is not exercised.",
    "L06": "Missing key, missing model and a paid configuration are refused; no live provider is called.",
    "L07": "No paid fallback exists: the adapter refuses a non-free configuration and performs no network call; the live provider is not exercised.",
    "H06": "Voice intake is refused without a confirmed free recognition quota and nothing is downloaded; no live speech service is configured.",
    "J03": "Every approved render matches its recorded hash, a fresh render is comparable and an injected change is detected; two builds of the same page are not byte compared.",
    "J07": "A real WAV generated in the page plays to completion in Chromium; audio hardware output is not measured.",
    "J08": "A real webm recorded from a canvas decodes and its clock advances in Chromium; audio hardware output is not measured.",
    "J10": "GitHub answers for real read-only and Telegram is reported as unconfigured with no token in source; the live chat is not exercised.",
    "J14": "The UI shows an unconfirmed acceptance as a dash and never as a percentage; the independent controller run is separate.",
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


MATRIX_LINE = re.compile(r"^(PASS|BLOCKED)\s+([A-L]\d{2})\b\s?(.*)$")


def matrix_step_proofs(matrix_path, matrix):
    """Real matrix steps print `PASS <id>` / `BLOCKED <id>`; those lines are per-criterion proof."""
    proofs = {}
    for step in (matrix or {}).get("steps", []):
        log = step.get("log")
        if not log or step.get("exit_code") != 0:
            continue
        try:
            with open(os.path.join(ROOT, log), encoding="utf-8", errors="replace") as fh:
                lines = fh.readlines()
        except OSError:
            continue
        for line in lines:
            m = MATRIX_LINE.match(line.strip())
            if not m or m.group(1) != "PASS":
                continue
            proofs.setdefault(m.group(2), []).append(
                {"step": step.get("id"), "command": step.get("command"),
                 "log": os.path.relpath(log, ROOT) if os.path.isabs(log) else log,
                 "logSha256": sha256_file(os.path.join(ROOT, log)), "line": line.strip()[:400]})
    return proofs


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
    # The browser suites need the pinned Chromium, exactly as qa-runner.sh exports it.
    env = dict(os.environ)
    chromium = env.get("CHROMIUM_PATH") or ("/usr/lib/chromium/chromium" if os.path.exists("/usr/lib/chromium/chromium") else "")
    if chromium:
        env["CHROMIUM_PATH"] = chromium
    prefix = env.get("OHCC_ENV_PREFIX") or os.path.expanduser("~/.ohcc-env")
    env.setdefault("NODE_PATH", os.path.join(prefix, "nodeqa", "node_modules"))
    env.setdefault("PLAYWRIGHT_BROWSERS_PATH", os.path.join(prefix, "browsers"))
    proc = subprocess.run(cmd, shell=True, cwd=ROOT, capture_output=True, text=True, env=env)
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
    matrix_path, matrix = latest_matrix()
    step_proofs = matrix_step_proofs(matrix_path, matrix)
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
            steps = step_proofs.get(cid, [])
            if steps:
                logs = logs + sorted({p["log"] for p in steps} - set(logs))
            entry.update(verdict="VERIFIED_LOCALLY", commands=proven[cid], evidence=logs,
                         matrixProofs=steps,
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
    if matrix:
        if matrix.get("result") != "PASS" or matrix.get("failed_steps") != 0:
            raise SystemExit("the newest matrix is not green: %s result=%s failed=%s" % (
                matrix_path, matrix.get("result"), matrix.get("failed_steps")))
        if matrix.get("worktree_dirty"):
            raise SystemExit("the newest matrix ran on a dirty tree: %s" % matrix_path)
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
