#!/usr/bin/env python3
"""Per-criterion executable evidence for every criterion that is still OPEN.

Reads .ohcc/v7/acceptance.json (never modified) and
.ohcc/v7/evidence/developer-verification.json (bound to the matrix run), and for every
OPEN criterion records: the exact command that exercises it, the recorded log with its
PASS lines, and the factual reason it is still OPEN.

  python3 .ohcc/v7/env/make-open-evidence.py            # write OPEN-97.{json,md}
  python3 .ohcc/v7/env/make-open-evidence.py --verify   # re-check every record
  python3 .ohcc/v7/env/make-open-evidence.py --run      # execute every unique command now
  python3 .ohcc/v7/env/make-open-evidence.py --run A03  # execute one criterion
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
ACC = os.path.join(ROOT, ".ohcc/v7/acceptance.json")
TABLE = os.path.join(ROOT, ".ohcc/v7/evidence/developer-verification.json")
OUT_JSON = os.path.join(ROOT, ".ohcc/v7/evidence/OPEN-97.json")
OUT_MD = os.path.join(ROOT, ".ohcc/v7/evidence/OPEN-97.md")
PREFIX = os.environ.get("OHCC_ENV_PREFIX", os.path.join(os.path.expanduser("~"), ".ohcc-env"))

# Criteria whose live evidence is the read-only provider contract run.
LIVE = {"A02", "A04", "A08", "B03", "B04", "D05", "E07"}
# Credentials come from the caller environment; nothing is written into the command.
LIVE_CMD = "python3 .ohcc/v7/env/readonly-verify.py .ohcc/v7/evidence/readonly-verify-final.json"
LIVE_LOG = ".ohcc/v7/evidence/readonly-verify-final.json"
# A blocked criterion still needs an executable probe of what IS provable locally.
LOCAL_PROBE = {"H04": "node .ohcc/v7/tests/cc7-gap-criteria.test.mjs"}

PRIORITY = (
    ["A03", "A04", "A08", "A02"]
    + ["B0%d" % n for n in range(1, 8)]
    + ["D0%d" % n for n in range(1, 9)]
    + ["E0%d" % n for n in range(1, 9)]
    + ["F0%d" % n for n in range(1, 11)]
)


def env():
    out = dict(os.environ)
    out["NODE_PATH"] = os.path.join(PREFIX, "nodeqa/node_modules")
    out["PLAYWRIGHT_BROWSERS_PATH"] = os.path.join(PREFIX, "browsers")
    out.setdefault("CHROMIUM_PATH", "/usr/lib/chromium/chromium")
    out["PATH"] = os.path.join(PREFIX, "bin") + ":/usr/lib/postgresql/17/bin:" + out.get("PATH", "")
    for key in ("LD_LIBRARY_PATH", "LD_LIBRARY_PATH_ORIG"):
        out.pop(key, None)
    return out


def pass_lines(text):
    return [line for line in text.splitlines() if re.match(r"^(?:CONTROLLER |FENCE )?PASS ", line)]


def assertion_count(text):
    counts = [
        len(pass_lines(text)),
        max([int(n) for n in re.findall(r"(?m)^(\d+) PASS$", text)], default=0),
        len(re.findall(r'"ok":\s*true', text)),
        sum(int(n) for n in re.findall(r'"cases":\s*(\d+)', text)),
        sum(int(n) for n in re.findall(r'"passed":\s*(\d+)', text)),
    ]
    return max(counts)


def load():
    acc = json.load(open(ACC))["criteria"]
    table = json.load(open(TABLE))
    rows = {r["id"]: r for r in table["criteria"]}
    out = []
    for criterion in acc:
        if criterion["status"] != "OPEN":
            continue
        row = rows.get(criterion["id"], {})
        reason = row.get("limit") or row.get("reason") or row.get("blockedReason") or ""
        if row.get("verdict") == "BLOCKED":
            reason = row.get("blockedReason") or reason
        logs = []
        for path in row.get("evidence") or []:
            full = os.path.join(ROOT, path)
            if os.path.exists(full):
                text = open(full, errors="replace").read()
                lines = pass_lines(text)
                logs.append({"path": path, "assertions": assertion_count(text),
                             "first": lines[0] if lines else None,
                             "passLines": len(lines)})
        commands = list(row.get("commands") or [])
        if criterion["id"] in LOCAL_PROBE:
            commands.append(LOCAL_PROBE[criterion["id"]])
        if criterion["id"] in LIVE:
            commands.append(LIVE_CMD)
            if os.path.exists(os.path.join(ROOT, LIVE_LOG)):
                text = json.load(open(os.path.join(ROOT, LIVE_LOG)))
                ok = [c for c in text.get("checks", []) if c.get("ok")]
                logs.append({"path": LIVE_LOG, "assertions": len(ok),
                             "first": ok[0]["check"] if ok else None, "passLines": len(ok)})
        out.append({"id": criterion["id"], "requirement": criterion["requirement"],
                    "acceptanceStatus": criterion["status"], "verdict": row.get("verdict"),
                    "reason": reason, "commands": commands, "logs": logs})
    return table, out


def verify(table, records):
    problems = []
    for rec in records:
        if not rec["commands"]:
            problems.append("%s: no executable command" % rec["id"])
        for cmd in rec["commands"]:
            parts = cmd.split()
            if parts and parts[0] in ("node", "bash", "python3", "deno", "env"):
                for token in parts[1:]:
                    if token.startswith(".ohcc/") or token.startswith("supabase/"):
                        if not os.path.exists(os.path.join(ROOT, token)):
                            problems.append("%s: missing file %s" % (rec["id"], token))
                        break
        if not rec["logs"]:
            problems.append("%s: no recorded log" % rec["id"])
        for log in rec["logs"]:
            if log["passLines"] == 0 and "env-blockers" not in log["path"]:
                problems.append("%s: log has no PASS line: %s" % (rec["id"], log["path"]))
        if not rec["reason"]:
            problems.append("%s: no factual reason recorded" % rec["id"])
    return problems


def run(command):
    proc = subprocess.run(command, shell=True, cwd=ROOT, env=env(), capture_output=True, text=True)
    text = (proc.stdout or "") + (proc.stderr or "")
    return proc.returncode, assertion_count(text), pass_lines(text)


def main(argv):
    table, records = load()
    if "--verify" in argv:
        problems = verify(table, records)
        for problem in problems:
            print("FAIL", problem)
        print(json.dumps({"records": len(records), "problems": len(problems),
                          "matrix": table.get("matrix")}, ensure_ascii=False))
        return 1 if problems else 0
    if "--run" in argv:
        only = [a for a in argv[argv.index("--run") + 1:] if not a.startswith("-")]
        targets = [r for r in records if not only or r["id"] in only]
        done, failed = {}, []
        for rec in targets:
            for cmd in rec["commands"]:
                if cmd not in done:
                    rc, count, lines = run(cmd)
                    done[cmd] = {"rc": rc, "assertions": count, "first": lines[0] if lines else None}
                    print("%s %s rc=%s assertions=%s" % ("PASS" if rc == 0 else "FAIL", cmd, rc, count))
                if done[cmd]["rc"] != 0:
                    failed.append((rec["id"], cmd))
        for rec in records:
            rec["executed"] = [dict(cmd=cmd, **done[cmd]) for cmd in rec["commands"] if cmd in done]
        print(json.dumps({"ran": len(done), "criteria": len(targets), "failed": failed}, ensure_ascii=False))
        if "--write" in argv:
            write(records)
        return 1 if failed else 0
    write(records)
    return 0


def write(records):
    order = {cid: n for n, cid in enumerate(PRIORITY)}
    records.sort(key=lambda r: (order.get(r["id"], 999), r["id"]))
    doc = {"schema": "ohcc.open-criteria.v1", "total": len(records),
           "verifiedLocally": sum(1 for r in records if r["verdict"] == "VERIFIED_LOCALLY"),
           "blocked": sum(1 for r in records if r["verdict"] == "BLOCKED"),
           "note": "Acceptance is never asserted here. Each row names the command that exercises the "
                   "criterion, the recorded log and the factual reason the criterion is still OPEN.",
           "criteria": records}
    with open(OUT_JSON, "w") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    lines = ["# CC7.0 - 97 OPEN criteria: executable evidence and the factual reason", "",
             "Total OPEN: %d (verified locally %d, blocked by external limits %d)." % (
                 doc["total"], doc["verifiedLocally"], doc["blocked"]),
             "Acceptance stays with the controller and the owner; no PASS is asserted here.", "",
             "| ID | Requirement | Verdict | Command | Recorded evidence | Factual reason still OPEN |",
             "|---|---|---|---|---|---|"]
    for rec in records:
        cmd = "<br>".join("`%s`" % c for c in rec["commands"]) or "-"
        logs = "<br>".join("%s (%d PASS)" % (os.path.basename(l["path"]), l["passLines"]) for l in rec["logs"]) or "-"
        executed = ""
        if rec.get("executed"):
            executed = "<br>re-run now: " + ", ".join(
                "rc=%s/%s PASS" % (e["rc"], e["assertions"]) for e in rec["executed"])
        lines.append("| %s | %s | %s | %s | %s%s | %s |" % (
            rec["id"], rec["requirement"].replace("|", "/"), rec["verdict"], cmd, logs, executed,
            rec["reason"].replace("|", "/")))
    lines += ["", "Reproduce one criterion: `python3 .ohcc/v7/env/make-open-evidence.py --run <ID>`.",
              "Re-check every record: `python3 .ohcc/v7/env/make-open-evidence.py --verify`.", ""]
    open(OUT_MD, "w").write("\n".join(lines))
    print("wrote %s and %s: %s" % (OUT_JSON, OUT_MD, {"total": doc["total"], "verifiedLocally": doc["verifiedLocally"], "blocked": doc["blocked"]}))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
