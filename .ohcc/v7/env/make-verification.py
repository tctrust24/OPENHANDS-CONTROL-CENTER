#!/usr/bin/env python3
"""Developer verification table for all 109 criteria.

Runs every criterion test, records its real exit code and the criterion ids it proves,
and writes .ohcc/v7/evidence/developer-verification.{json,md}. Acceptance statuses in
acceptance.json are read only: independent acceptance stays with the controller/owner.
"""
import json
import os
import re
import subprocess
import sys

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
    "C01": "Design and prototype work needs owner approval of the design direction first.",
    "C02": "38 directions are a design deliverable that the owner must approve.",
    "C03": "GitHub design standard is an owner decision.",
    "C04": "Prototype pages need an approved design direction.",
    "C05": "Approval is an owner action by definition.",
    "C06": "Renders need the approved prototype.",
    "C07": "Design system is a design deliverable pending approval.",
    "C08": "Stage and task cards depend on the approved design.",
    "C09": "Specialised criteria are an owner decision.",
    "C10": "The admission package needs C01-C09.",
    "E01": "Generation and queueing are proven; the transport needs an authorised Telegram test recipient.",
    "E02": "Generation and queueing are proven; the transport needs an authorised Telegram test recipient.",
    "F04": "Owner-attested review of the current build cannot be produced by the developer.",
    "F05": "Owner-attested review records are owner data.",
    "F06": "Independent acceptance is an owner action.",
    "F07": "Deployed owner review is owner data.",
    "F09": "Deployed regression state is owner data.",
    "G01": "The defects registry needs a deployed table and the panel dialog; production writes are forbidden.",
    "G02": "Same as G01.",
    "G03": "Same as G01.",
    "G04": "Same as G01.",
    "G05": "Same as G01.",
    "G06": "Same as G01 plus Telegram transport.",
    "G07": "Same as G01.",
    "G08": "Same as G01.",
    "G09": "Same as G01.",
    "G10": "Same as G01.",
    "H01": "Telegram chat menu needs an authorised test recipient.",
    "H02": "Telegram buttons need an authorised test recipient.",
    "H03": "Telegram project selection needs an authorised test recipient.",
    "H04": "Voice needs a confirmed free STT quota.",
    "H05": "Attachments need an authorised test recipient.",
    "H06": "STT needs a confirmed free quota; none is confirmed.",
    "H07": "Text confirmation needs an authorised test recipient.",
    "H08": "Reports in chat need an authorised test recipient.",
    "I05": "Answer analysis needs a free AI quota; none is confirmed, and paid fallback is forbidden.",
    "J01": "The product QA matrix needs the deployed product UI.",
    "J02": "Same as J01.",
    "J03": "Same as J01.",
    "J04": "Same as J01.",
    "J05": "Same as J01.",
    "J06": "Same as J01.",
    "J07": "Sound assets are product deliverables pending owner approval.",
    "J08": "Video assets are product deliverables pending owner approval.",
    "J09": "Same as J01.",
    "J10": "Same as J01.",
    "J11": "Security and performance of the deployed product need the deployed environment.",
    "J12": "Responsiveness, languages and themes need the approved design.",
    "J13": "Regression of the deployed product needs the deployed environment.",
    "J14": "The admission protocol needs the independent controller run.",
}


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
    acc = json.load(open(ACC))
    rows = acc["criteria"]
    proven = {}
    runs = []
    for cmd, title in TESTS:
        code, ids, out = run(cmd)
        log = os.path.join(".ohcc/v7/evidence", "verify-" + re.sub(r"\W+", "-", title) + ".log")
        runs.append({"command": cmd, "title": title, "exitCode": code, "criteria": ids, "log": log})
        with open(os.path.join(ROOT, log), "w") as fh:
            fh.write(out)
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
        if cid in proven:
            entry.update(verdict="VERIFIED_LOCALLY", commands=proven[cid],
                         evidence=[".ohcc/v7/evidence/developer-verification.md"],
                         limit="Local sandbox evidence only; independent acceptance stays with the controller/owner.")
        elif row["status"] == "PASS":
            entry.update(verdict="ACCEPTED_BY_OWNER", commands=[], evidence=row.get("evidence", []))
            if cid in BLOCKED:
                entry["deployedRemainder"] = BLOCKED[cid]
        elif cid in BLOCKED:
            entry.update(verdict="BLOCKED", reason=BLOCKED[cid], commands=[], evidence=[".ohcc/v7/evidence/env-blockers.json"])
        else:
            entry.update(verdict="OPEN", reason="Outside the allowed scope of this session.", commands=[], evidence=[])
        table.append(entry)
    counts = {}
    for e in table:
        counts[e["verdict"]] = counts.get(e["verdict"], 0) + 1
    doc = {"schema": "ohcc.developer-verification.v1", "total": len(table), "counts": counts,
           "note": "Developer record only. No acceptance.json status was changed; independent acceptance is the controller's.",
           "runs": runs, "criteria": table}
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    with open(OUT_MD, "w") as fh:
        fh.write("# Developer verification — all %d criteria\n\n" % len(table))
        fh.write("Developer evidence only; acceptance.json is read-only here and independent acceptance stays with the controller/owner.\n\n")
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
