#!/usr/bin/env python3
"""Build the criterion-by-criterion review package for P01-P04.

Reads .ohcc/v7/acceptance.json (source of truth, never modified) and attaches, for every
criterion, the phase that owns it, the concrete evidence available today and the remaining
gap. Criteria outside P01-P04 are marked frozen. No status is changed or added here.
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
ACC = os.path.join(ROOT, ".ohcc/v7/acceptance.json")
OUT_JSON = os.path.join(ROOT, ".ohcc/v7/evidence/P01-P04-criteria-evidence.json")
OUT_MD = os.path.join(ROOT, ".ohcc/v7/evidence/P01-P04-criteria-evidence.md")

PHASE = {}
for prefix, phase in (("A", "P01"), ("B", "P02"), ("D", "P03"), ("E", "P03"), ("F", "P04"),
                      ("C", "P05"), ("J", "P05"), ("G", "P06"), ("H", "P06"), ("I", "P07"),
                      ("L", "P07"), ("K", "P08")):
    PHASE[prefix] = phase

EV = {
 "A02": ("Read-only correspondence: deployed /health returns version 6.0-RC18 and commands 25, equal to the repository VERSION and COMMANDS registry; five pinned blobs match on ohcc-v7-development.",
         "Deployed source bytes, schema and frontend artefact were not read (no service credential, production writes forbidden); full synchronisation stays unproven."),
 "A03": ("Local rollback rehearsal on real PostgreSQL 17: R01 5 checks, R02 7 checks, exact RC18 backend and pinned RC8 frontend restored; baseline blobs pinned in the repository.",
         "Rollback of the deployed environment was not rehearsed and is forbidden under the STOP-GATE."),
 "A04": ("Deployed command registry count 25 equals the repository registry; start/help paths covered by the 45 handler checks.",
         "Live launch behaviour was not exercised: launch writes are prohibited."),
 "A05": ("Credentials present but never read or copied; no token, model or profile was changed in this session; provider calls are GET only.",
         "Continuity of the deployed authorisation and token values cannot be attested by the developer."),
 "A06": ("Active runtime model observed as openhands/deepseek-v4.1-flash with is_subscription false (free proxy); no model switch occurred.",
         "Product-level model preservation criterion needs owner confirmation of the intended model."),
 "A07": ("RUNNING de-duplication: restored RC18 does not repeat the terminal report, next lifecycle processed additively (R02); a stop notice whose report cannot be built is now still persisted (degraded UNVERIFIED) instead of being lost (call-graph and delivery checks).",
         "Not exercised against the deployed RUNNING environment (no production writes)."),
 "A08": ("Restored RC18 monitor behaviour and Chromium catalog match the baseline; deployed health still reports RC18.",
         "Full deployed backward compatibility is not proven."),
 "B01": ("projectCatalog over 28 real sessions produced 12 projects with 13 identity-unresolved entries and 0 conflicting-active false positives; archived sessions excluded.",
         "UI-level separation and historical/active presentation belong to later phases."),
 "B02": ("Identity projection uses provider fields selected_repository/selected_branch/execution_status/sandbox_status; missing identity is kept unresolved instead of guessed (13/28).",
         "Developer identity (who owns the session) is not asserted by the adapter and needs product-level evidence."),
 "B03": ("Binding acceptance requires a 40-hex evidence SHA and matching task id in the candidate handler (covered by 45 handler checks); selection validation rejects foreign environments.",
         "Real binding decisions in production were not performed."),
 "B04": ("discoverCatalog walked the real provider cursors (3 pages) to exactly the same 12 projects as the single-page projection.",
         "AUTO discovery stays disabled by policy; enabling it is out of scope."),
 "D01": ("reconcileEvents accepted the real events of this session (614 at the latest read) with zero duplicates and stable ordering; the full developer answer is preserved after safe redaction (redact.mjs, 10 cases) with a sha256 digest and per-category redaction counts.",
         "Delivery to Telegram was not tested; content quality is a product criterion."),
 "D02": ("Event ordering and selection helpers are exercised by the 45 handler checks and the 14 monitor/readiness checks.",
         "The last session result rendering in the panel was not verified end to end."),
 "D03": ("classifyAgentError maps real provider error kinds/codes into Russian reasons (unit-covered).",
         "Requires a real stopped session of the deployed environment to confirm."),
 "D04": ("Error and blocker reporting exists in the panel code path; this run itself records blockers honestly in env-blockers.json.",
         "Not verified in the deployed UI."),
 "D05": ("History recovery adapter enforces per-page task id, non-empty id, advancing checkpoint and bounded pages; own-session history paging verified read-only (7 pages / 614 events in the latest walk, distinct ids, sort held).",
         "Full cross-session history recovery in production is not proven."),
 "D06": ("Replay de-duplication proven on real data: re-running reconcileEvents with the same ids accepted 0 new events; a conflicting duplicate is flagged.",
         "Missed-event recovery against a live outage was not simulated."),
 "D07": ("Delivery state machine distinguishes SENT/UNCERTAIN and never retries ambiguous delivery (unit-covered); real transport blocked.",
         "Telegram delivery cannot be distinguished from execution without an authorised test destination."),
 "D08": ("binding.mjs separates identity from QA. Identity requires the report's OWN plan hash (never substituted) to match the approved plan, the exact repository commit verified through GitHub, a repository match and a version declared by the report; QA requires independent owner-attested reviews for that commit and plan with a sha256 evidence digest. The candidate handler builds every stop report through boundStopReport() and never fills in a missing hash; 24 targeted cases plus 8 real-REST checks (missing hash, wrong hash, fabricated commit, stale build, restoration) and a monitor-path check that the stored report keeps its own hash.",
         "Not verified against the deployed stage/build data, and the deployed version 44 still runs the older report path; verification is therefore candidate-only until an authorised deploy."),
 "E01": ("Auto-report composition is covered by unit and handler checks.",
         "Sending a report requires the Telegram transport, which is blocked here."),
 "E02": ("Panel and message render from one Russian field table (21 fields); a fixture test asserts every label and prose value is Russian and that unknown values read «не подтверждено/Не подтверждено» instead of stripping to English.",
         "Full linguistic review by the owner was not performed."),
 "E03": ("Local test evidence is complete: 12 steps, 158 assertions, plus 24 read-only contract checks.",
         "Test results shown to the owner in the panel were not verified live."),
 "E04": ("Remaining tasks and blockers are reported in STATUS.md and env-blockers.json.",
         "Panel rendering not verified."),
 "E05": ("Readiness changes are computed by the readiness adapter (15 fixtures); a stored stop report now carries its binding state (VERIFIED/UNVERIFIED with reasons) instead of silently looking authoritative.",
         "Recording readiness changes in production is forbidden."),
 "E06": ("Next step is stated in STATUS.md for every phase.",
         "Panel rendering not verified."),
 "E07": ("The full source answer is preserved whole (19648 chars in the long-source test) and only 10 secret categories are replaced; rawSha256 and counts are stored, the message renderer emits the whole preserved text, and a browser check confirms the redacted source rendered from real REST contains no secret.",
         "Real Telegram message body not delivered; chunking of long reports is only unit-covered."),
 "E08": ("Panel parity is a UI criterion covered by later phases.",
         "Requires the deployed panel and an authorised session."),
 "F01": ("Phase and stage model is exercised by monitor/readiness checks (14+15) and a reported stage must belong to the approved plan before a report is bound.",
         "Deployed stage data not read."),
 "F02": ("Completed and remaining tasks are summarised by the readiness adapter fixtures.",
         "Live project state not read."),
 "F03": ("Feature readiness projection covered by 15 readiness fixtures.",
         "Independent judgement of readiness remains with the owner."),
 "F04": ("Functional QA of P01-P04 is exactly this package plus env-qa-run3 / env-qa-clean-restore.",
         "Independent functional QA is not performed by the developer."),
 "F05": ("Chromium rendered the catalog and the smoke page; screenshots stored as evidence.",
         "Visual QA against approved renders belongs to P05 and is not done."),
 "F06": ("Not developer-decidable.",
         "Independent acceptance by controller/owner is required; no self-certification."),
 "F08": ("Unconfirmed items are explicitly marked unresolved or blocked in this package.",
         "Rule compliance is confirmed only by owner review."),
 "F10": ("Publication readiness is separate from technical readiness by design (release guard checks).",
         "Not evaluated; K-block belongs to P08."),
}

def main():
    acc = json.load(open(ACC))
    rows = []
    for c in acc["criteria"]:
        cid = c["id"]
        phase = PHASE.get(cid[0], "P09")
        row = {"id": cid, "requirement": c["requirement"], "status": c["status"],
               "phase": phase, "in_scope": phase in ("P01", "P02", "P03", "P04")}
        if cid in EV:
            row["evidence"], row["gap"] = EV[cid]
        elif row["in_scope"]:
            row["evidence"] = "Existing evidence: " + "; ".join(c.get("evidence") or [])
            row["gap"] = "Not re-verified in this session."
        else:
            row["evidence"] = None
            row["gap"] = f"Outside P01-P04; {phase} is frozen until the gate is cleared."
        rows.append(row)

    doc = {
        "schema": "ohcc.criteria.evidence.v1",
        "source": ".ohcc/v7/acceptance.json (unmodified)",
        "note": "Developer evidence only. Status values are copied from acceptance.json and are not changed here; acceptance stays with the controller/owner.",
        "counts": {"total": len(rows), "pass": sum(r["status"] == "PASS" for r in rows),
                   "open": sum(r["status"] == "OPEN" for r in rows),
                   "in_scope": sum(r["in_scope"] for r in rows)},
        "criteria": rows,
    }
    with open(OUT_JSON, "w") as f:
        json.dump(doc, f, indent=2, ensure_ascii=False)
        f.write("\n")

    lines = ["# P01-P04 criterion-by-criterion evidence (developer input)", "",
             f"Total {doc['counts']['total']} criteria: {doc['counts']['pass']} PASS, {doc['counts']['open']} OPEN. "
             f"In P01-P04 scope: {doc['counts']['in_scope']}.", "",
             "Statuses are copied from `.ohcc/v7/acceptance.json`, which was not modified. "
             "This table is input for independent review, not an acceptance decision.", "",
             "| Criterion | Requirement | Phase | Status | Evidence available | Remaining gap |",
             "| --- | --- | --- | --- | --- | --- |"]
    for r in rows:
        ev = (r["evidence"] or "-").replace("|", "/")
        gap = (r["gap"] or "-").replace("|", "/")
        req = r["requirement"].replace("|", "/")
        lines.append(f"| {r['id']} | {req} | {r['phase']} | {r['status']} | {ev} | {gap} |")
    open(OUT_MD, "w").write("\n".join(lines) + "\n")
    print(f"wrote {OUT_JSON} and {OUT_MD}: {doc['counts']}")


if __name__ == "__main__":
    main()
