#!/usr/bin/env python3
"""Read-only verification of GitHub evidence and the OpenHands provider contract.

Never writes upstream, never prints tokens, never stores conversation titles or event
payloads: only identifiers, counts, field names and git blob hashes are recorded.

Usage: GITHUB_TOKEN=... OPENHANDS_API_KEY=... python3 .ohcc/v7/env/readonly-verify.py [out.json]
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

REPO = "tctrust24/OPENHANDS-CONTROL-CENTER"
BRANCH = "ohcc-v7-development"
PROVIDER = "https://app.all-hands.dev/api/v1"

PINNED = {
    f"{BRANCH}:supabase/functions/openhands-control-center/index.ts": "95a2509e28b074ff6453e990906bd374aadad340",
    f"{BRANCH}:.ohcc/v7/baseline/RC18/index.ts": "bc420c3ef84e94e7057ead99f6aae77c127f5082",
    f"{BRANCH}:supabase/ohcc-stop-notifications.sql": "7cf6148e373a74fe445296c5db0058a184abf66b",
    f"{BRANCH}:.ohcc/v7/acceptance.json": "0df9fc612c2570089179bcb97b575d9d8114b548",
    "7eec8ce70895d99fbf519d5498b98343bab7ae77:index.html": "d68933d2aaff08aaa5da47472ab0f8aa461e3d3a",
}


def http(url, headers, timeout=60):
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            try:
                return r.status, json.loads(raw)
            except Exception:
                return r.status, None
    except urllib.error.HTTPError as e:
        return e.code, None


def github(check):
    token = os.environ.get("GITHUB_TOKEN")
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    base = f"https://api.github.com/repos/{REPO}"
    out = {"api": base, "branches": {}, "blobs": {}, "main_untouched": None}

    status, branches = http(f"{base}/branches", headers)
    check("github branches", status == 200 and isinstance(branches, list), status)
    if isinstance(branches, list):
        for b in branches:
            out["branches"][b["name"]] = b["commit"]["sha"]

    for spec, want in PINNED.items():
        ref, path = spec.split(":", 1)
        status, body = http(f"{base}/contents/{path}?ref={ref}", headers)
        got = body.get("sha") if isinstance(body, dict) else None
        out["blobs"][spec] = {"expected": want, "observed": got, "match": got == want, "status": status}
        check(f"blob {path}@{ref[:12]}", got == want, status)

    # main must still be the pre-work head and must not be the branch under development
    out["main_untouched"] = out["branches"].get("main") == "9bacc2cec7bdb3354be53b25580dfefccf34952c"
    check("main unchanged at 9bacc2cc", out["main_untouched"], 200)
    return out


def provider(check):
    key = os.environ.get("OPENHANDS_API_KEY")
    headers = {"Authorization": f"Bearer {key}"}
    out = {"api": PROVIDER}

    status, page1 = http(f"{PROVIDER}/app-conversations/search?limit=2", headers)
    ok = status == 200 and isinstance(page1, dict) and "items" in page1 and "next_page_id" in page1
    check("provider conversations search shape", ok, status)
    ids1 = [i.get("id") for i in page1.get("items", [])] if ok else []
    ident = all(k in page1["items"][0] for k in ("id", "selected_repository", "selected_branch", "execution_status", "sandbox_status")) if ids1 else False
    out["conversations"] = {"status": status, "items": len(ids1), "has_next_page_id": bool(page1.get("next_page_id")) if ok else False, "identity_fields": ident}
    check("provider conversation identity fields", ident, status)

    ids2 = []
    if ids1 and page1.get("next_page_id"):
        status2, page2 = http(f"{PROVIDER}/app-conversations/search?limit=2&page_id={page1['next_page_id']}", headers)
        ids2 = [i.get("id") for i in page2.get("items", [])] if isinstance(page2, dict) else []
        out["conversations"]["page2"] = {"status": status2, "items": len(ids2), "overlap_with_page1": len(set(ids1) & set(ids2))}
        check("provider conversation pagination advances without overlap", status2 == 200 and len(ids2) > 0 and not (set(ids1) & set(ids2)), status2)

    if ids1:
        cid = ids1[0]
        status3, ev = http(f"{PROVIDER}/conversation/{cid}/events/search?limit=2&sort_order=TIMESTAMP_DESC", headers)
        items = ev.get("items", []) if isinstance(ev, dict) else []
        kinds = sorted({i.get("kind") for i in items if i.get("kind")})
        out["events"] = {
            "status": status3,
            "keys": sorted(ev.keys()) if isinstance(ev, dict) else [],
            "items": len(items),
            "event_field_names": sorted(items[0].keys()) if items else [],
            "kinds": kinds,
            "has_next_page_id": bool(ev.get("next_page_id")) if isinstance(ev, dict) else False,
        }
        check("provider events search shape", status3 == 200 and "items" in out["events"]["keys"] and bool(items), status3)
        if ev.get("next_page_id"):
            status4, ev2 = http(f"{PROVIDER}/conversation/{cid}/events/search?limit=2&page_id={ev['next_page_id']}", headers)
            out["events"]["page2"] = {"status": status4, "items": len(ev2.get("items", [])) if isinstance(ev2, dict) else 0}
            check("provider events pagination", status4 == 200, status4)
    return out


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else ".ohcc/v7/evidence/env-readonly-verify.json"
    checks = []
    failures = 0

    def check(name, ok, status):
        nonlocal failures
        failures += 0 if ok else 1
        checks.append({"check": name, "ok": bool(ok), "http_status": status})
        print(("PASS " if ok else "FAIL ") + name)

    doc = {
        "schema": "ohcc.readonly.verify.v1",
        "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "local_commit": subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip(),
        "mode": "read-only GET requests only; no writes, no deployment, no secret printed or stored",
        "github": github(check),
        "openhands_provider": provider(check),
        "checks": checks,
        "failed": failures,
        "result": "PASS" if failures == 0 else "FAIL",
    }
    with open(out_path, "w") as f:
        json.dump(doc, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"{doc['result']} -> {out_path}")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
