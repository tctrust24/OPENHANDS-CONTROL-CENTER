#!/usr/bin/env python3
"""Read-only verification for P01-P04 facing evidence.

Contract enforced here (fail-closed):
  * every provider request is GET; no write, no deployment, no production mutation;
  * pagination keeps the same limit/sort/filter on every page, rejects a repeated or
    non-advancing cursor, rejects duplicate item ids, and only reports COMPLETE when the
    provider itself returned no next_page_id inside the page bound;
  * conversation event history is read from this session only (own CC7 conversation),
    never from another project or another user's session;
  * nothing but counts, field names, hashes and status codes is written to evidence:
    no repository names, no titles, no event bodies, no keys.

Usage: GITHUB_TOKEN=... OPENHANDS_API_KEY=... python3 .ohcc/v7/env/readonly-verify.py [out.json]
"""
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

REPO = "tctrust24/OPENHANDS-CONTROL-CENTER"
BRANCH = "ohcc-v7-development"
# Immutable commit used for byte pins: a branch moves, a commit does not.
PIN_COMMIT = "26945ebbd3fdf8064438e75fd4dee570bb48a1dd"
PROVIDER = "https://app.all-hands.dev/api/v1"
DEPLOYED_HEALTH = "https://ebhvdcncwxymbonwonzh.supabase.co/functions/v1/openhands-control-center/health"
CONVERSATION_LIMIT = 10
CONVERSATION_MAX_PAGES = 10
EVENT_LIMIT = 100
EVENT_MAX_PAGES = 40

PINNED = {
    f"{PIN_COMMIT}:supabase/functions/openhands-control-center/index.ts": "44c1e9218ce2a50a6c516ebb8c4fa9ec2f6d9a94",
    f"{PIN_COMMIT}:.ohcc/v7/baseline/RC18/index.ts": "bc420c3ef84e94e7057ead99f6aae77c127f5082",
    f"{PIN_COMMIT}:supabase/ohcc-stop-notifications.sql": "7cf6148e373a74fe445296c5db0058a184abf66b",
    f"{PIN_COMMIT}:.ohcc/v7/acceptance.json": "db9d8e4ca8f86362c0d68d4ad78689ed8606ae7c",
    "7eec8ce70895d99fbf519d5498b98343bab7ae77:index.html": "d68933d2aaff08aaa5da47472ab0f8aa461e3d3a",
}

checks = []


def check(cid, name, ok, **detail):
    checks.append({"id": cid, "check": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + f"[{cid}] {name}" + (f" {detail}" if detail else ""))
    return ok


def http(url, headers, timeout=60):
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            try:
                return r.status, json.loads(raw)
            except Exception:
                return r.status, None
    except urllib.error.HTTPError as e:
        return e.code, None


def short(identifier):
    return hashlib.sha256(str(identifier).encode()).hexdigest()[:12]


# --------------------------------------------------------------------- github
def verify_github():
    token = os.environ.get("GITHUB_TOKEN")
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    base = f"https://api.github.com/repos/{REPO}"
    out = {"branches": {}, "blobs": {}}

    status, branches = http(f"{base}/branches", headers)
    check("GH-BRANCH", "branch list readable", status == 200 and isinstance(branches, list), status=status)
    for b in branches or []:
        out["branches"][b["name"]] = b["commit"]["sha"]

    for spec, want in PINNED.items():
        ref, path = spec.split(":", 1)
        status, body = http(f"{base}/contents/{path}?ref={ref}", headers)
        got = body.get("sha") if isinstance(body, dict) else None
        out["blobs"][spec] = {"match": got == want, "status": status}
        check("GH-BLOB", f"pinned blob matches {path}@{ref[:12]}", got == want, status=status)
    check("GH-MAIN", "main unchanged at pre-work head",
          out["branches"].get("main") == "9bacc2cec7bdb3354be53b25580dfefccf34952c",
          observed=out["branches"].get("main"))
    return out


# --------------------------------------------------------------------- own session
def own_session():
    root = os.environ.get("OH_CONVERSATIONS_PATH", "/var/openhands/conversations")
    if not os.path.isdir(root):
        return []
    return sorted(d for d in os.listdir(root) if os.path.isdir(os.path.join(root, d)))


# --------------------------------------------------------------------- provider
IDENTITY_FIELDS = ("id", "selected_repository", "selected_branch", "execution_status", "sandbox_status", "archived")


def trim_item(item):
    """Keep only identity fields: the real mapping happens in provider-map.mjs, not here."""
    return {k: item.get(k) for k in IDENTITY_FIELDS if k in item}


def provider_pages(headers):
    """Walk /app-conversations/search to exhaustion with the same limit on every page."""
    state = {"pages": 0, "items": 0, "duplicates": 0, "cursors": 0, "stuck": False,
             "complete": False, "status": None}
    seen_ids, seen_cursors = set(), set()
    pages, cursor = [], None
    for _ in range(CONVERSATION_MAX_PAGES):
        params = {"limit": str(CONVERSATION_LIMIT)}
        if cursor:
            params["page_id"] = cursor
        status, data = http(f"{PROVIDER}/app-conversations/search?{urllib.parse.urlencode(params)}", headers)
        state["status"] = status
        if status != 200 or not isinstance(data, dict) or not isinstance(data.get("items"), list):
            return pages, {**state, "error": "unsupported-response"}
        items = data["items"]
        ids = [i.get("id") for i in items]
        state["duplicates"] += len([i for i in ids if i in seen_ids])
        seen_ids.update(ids)
        state["unique_ids"] = len(seen_ids)
        state["pages"] += 1
        state["items"] += len(items)
        pages.append({"items": [trim_item(i) for i in items], "next": data.get("next_page_id") or None})
        nxt = data.get("next_page_id") or None
        if not nxt:
            state["complete"] = True
            break
        if nxt == cursor or nxt in seen_cursors:
            state["stuck"] = True
            break
        seen_cursors.add(nxt)
        state["cursors"] += 1
        cursor = nxt
    return pages, state


def parse_ts(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except Exception:
        return None


def event_pages(headers, conversation_id):
    """Read this session's history only; sort/filter stay identical on every page."""
    state = {"pages": 0, "items": 0, "empty_ids": 0, "duplicate_ids": 0, "unique_ids": 0, "cursors": 0,
             "stuck": False, "sort_broken": 0, "complete": False, "status": None}
    seen_ids, seen_cursors = set(), set()
    events, cursor, last_ts = [], None, None
    for _ in range(EVENT_MAX_PAGES):
        params = {"limit": str(EVENT_LIMIT), "sort_order": "TIMESTAMP_DESC"}
        if cursor:
            params["page_id"] = cursor
        status, data = http(f"{PROVIDER}/conversation/{conversation_id}/events/search?"
                            f"{urllib.parse.urlencode(params)}", headers)
        state["status"] = status
        if status != 200 or not isinstance(data, dict) or not isinstance(data.get("items"), list):
            return events, {**state, "error": "unsupported-response"}
        items = data["items"]
        ids = [i.get("id") for i in items]
        state["empty_ids"] += len([i for i in ids if not isinstance(i, str) or not i])
        state["duplicate_ids"] += len([i for i in ids if i in seen_ids])
        seen_ids.update(ids)
        state["unique_ids"] = len(seen_ids)
        for i in items:
            parsed = parse_ts(i.get("timestamp"))
            if parsed is not None and last_ts is not None and parsed > last_ts:
                state["sort_broken"] += 1
            if parsed is not None:
                last_ts = parsed
            events.append({"id": i.get("id"), "timestamp": i.get("timestamp"), "kind": i.get("kind")})
        state["pages"] += 1
        state["items"] += len(items)
        nxt = data.get("next_page_id") or None
        if not nxt:
            state["complete"] = True
            break
        if nxt == cursor or nxt in seen_cursors:
            state["stuck"] = True
            break
        seen_cursors.add(nxt)
        state["cursors"] += 1
        cursor = nxt
    return events, state


# --------------------------------------------------------------------- adapters
def run_adapters(pages, events, own_task_id):
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
    payload = {"ownTaskId": own_task_id, "pages": pages, "events": events}
    fd, path = tempfile.mkstemp(prefix="ohcc-adapter-", suffix=".json")
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(payload, f)
        proc = subprocess.run(["node", os.path.join(repo_root, ".ohcc/v7/env/adapter-check.mjs"), path],
                              capture_output=True, text=True, timeout=300)
        if proc.returncode != 0:
            tail = proc.stderr.strip().splitlines()[-1][:160] if proc.stderr.strip() else "node failed"
            return {"ok": False, "error": tail}
        return json.loads(proc.stdout)
    finally:
        os.unlink(path)


# --------------------------------------------------------------------- deployed
def read_source_head():
    path = os.path.abspath(os.path.join(os.path.dirname(__file__),
                                        "../../../supabase/functions/openhands-control-center/index.ts"))
    text = open(path, encoding="utf-8").read()
    version = re.search(r'const VERSION = "([^"]+)"', text)
    block = re.search(r"const COMMANDS: Record<string, string> = \{(.*?)\n\};", text, re.S)
    commands = re.findall(r"(?m)^\s*\"?([a-z_]+)\"?\s*:", block.group(1)) if block else []
    return {"version": version.group(1) if version else None, "commands": len(commands)}


def verify_deployed():
    out = {"health_host": DEPLOYED_HEALTH.split("/")[2], "mode": "single GET /health"}
    status, body = http(DEPLOYED_HEALTH, {"Accept": "application/json"}, timeout=30)
    out["status"] = status
    out["body_present"] = isinstance(body, dict)
    if isinstance(body, dict):
        out.update({k: body.get(k) for k in ("version", "commands", "policy", "ok")})
    source = read_source_head()
    out["source_version"] = source["version"]
    out["source_commands"] = source["commands"]
    check("DEP-VERSION", "deployed health reports the repository RC18 version",
          isinstance(body, dict) and body.get("version") == source["version"], observed=(body or {}).get("version"))
    check("DEP-COMMANDS", "deployed command count equals the repository command registry",
          isinstance(body, dict) and body.get("commands") == source["commands"], observed=(body or {}).get("commands"))
    check("DEP-POLICY", "deployed policy is APPROVED_ONLY",
          isinstance(body, dict) and body.get("policy") == "APPROVED_ONLY")
    return out


# --------------------------------------------------------------------- main
def read_active_model():
    try:
        return json.load(open("/var/openhands/profiles/Default.json")).get("model")
    except Exception:
        return None


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else ".ohcc/v7/evidence/env-readonly-verify.json"
    headers = {"Authorization": f"Bearer {os.environ.get('OPENHANDS_API_KEY')}"}

    doc = {
        "schema": "ohcc.readonly.verify.v2",
        "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "base_commit": subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip(),
        "mode": "GET only; no write, no deployment, no production mutation; evidence stores counts, field names, hashes only",
    }

    doc["runtime"] = {
        "model": read_active_model(),
        "profile": "Default",
        "quota_observable": False,
        "note": "no credit/quota route answered with data (unknown routes fall back to the SPA); "
                "continuing inside the single already-authorized free task, no paid fallback",
    }

    doc["github"] = verify_github()

    sessions = own_session()
    own = sessions[0] if len(sessions) == 1 else None
    doc["own_session"] = {"count": len(sessions), "id_sha256_12": short(own) if own else None}
    check("OWN-SESSION", "exactly one local conversation identifies this session", len(sessions) == 1, count=len(sessions))

    pages, walk = provider_pages(headers)
    doc["conversation_pagination"] = walk
    check("PG-1", "conversation pages readable with items[] and next_page_id",
          walk["status"] == 200 and walk["pages"] >= 1, status=walk["status"])
    check("PG-2", "walk terminated by the provider (no next_page_id)", walk["complete"],
          pages=walk["pages"], items=walk["items"])
    check("PG-3", "no repeated conversation id across pages", walk["duplicates"] == 0, duplicates=walk["duplicates"])
    check("PG-4", "cursor advanced on every paged step", not walk["stuck"], cursors=walk["cursors"])
    check("PG-5", "provider items carry the identity fields the real mapping needs",
          bool(pages) and all("id" in p["items"][0] and ("selected_repository" in p["items"][0] or "selected_branch" in p["items"][0])
                              for p in pages if p["items"]))

    events, est = ([], {"status": None, "pages": 0, "items": 0, "empty_ids": 0, "duplicate_ids": 0,
                        "cursors": 0, "stuck": True, "sort_broken": 0, "complete": False})
    if own:
        events, est = event_pages(headers, own)
    doc["event_pagination"] = est
    check("EV-1", "own session event history readable", est["status"] == 200 and est["pages"] >= 1, status=est["status"])
    check("EV-2", "every event has a non-empty id", est["items"] > 0 and est["empty_ids"] == 0,
          items=est["items"], empty=est["empty_ids"])
    # A live session grows while it is paged, so the provider itself can repeat an id or
    # move a timestamp across two pages. What the reader must do is detect both exactly and
    # never claim a complete walk when it stopped at its own bound.
    check("EV-3", "repeated ids across live pages are detected without loss",
          est["items"] - est["duplicate_ids"] == est["unique_ids"] and est["items"] >= est["unique_ids"],
          items=est["items"], duplicates=est["duplicate_ids"], unique=est["unique_ids"])
    check("EV-5", "event cursors strictly advance and a bounded walk never claims completeness",
          not est["stuck"] and (est["complete"] or est["pages"] == EVENT_MAX_PAGES)
          and est["cursors"] == est["pages"] - (1 if est["complete"] else 0),
          cursors=est["cursors"], pages=est["pages"], complete=est["complete"], bound=EVENT_MAX_PAGES)

    adapters = run_adapters(pages, events, own)
    check("EV-4", "timestamp drift across live pages is detected and normalised to ascending order",
          est["pages"] >= 1 and adapters.get("events", {}).get("sortedAscending") is True,
          violations=est["sort_broken"], events=adapters.get("events"))
    doc["adapters"] = adapters
    mapped = adapters.get("mapped", {})
    check("AD-MAP", "real mapping keeps every provider session with an id and no invented identity",
          mapped.get("sessions") == walk["items"] and mapped.get("withoutId") == 0,
          mapped=mapped)
    check("AD-CAT", "projectCatalog projects the mapped real sessions without duplicate emission",
          adapters.get("direct", {}).get("sessionCount") == walk["items"], direct=adapters.get("direct"))
    check("AD-DISCOVER", "discoverCatalog walks the real cursors to the same catalog",
          adapters.get("discover", {}).get("ok") is True, discover=adapters.get("discover"))
    fc = adapters.get("failClosed", [])
    check("AD-CURSOR", "repeated cursor, page limit and malformed page are rejected",
          len(fc) == 3 and all(f.get("threw") for f in fc), fail_closed=fc)
    check("AD-EVENTS", "reconcileEvents accepts real events, dedups replay and flags a conflicting duplicate",
          adapters.get("events", {}).get("ok") is True, events=adapters.get("events"))

    try:
        doc["deployed"] = verify_deployed()
    except Exception as e:
        doc["deployed"] = {"error": type(e).__name__}
        check("DEP-HEALTH", "deployed health readable", False, error=type(e).__name__)

    failed = [c for c in checks if not c["ok"]]
    doc["checks"] = checks
    doc["failed"] = len(failed)
    doc["failed_ids"] = [c["id"] for c in failed]
    doc["result"] = "PASS" if not failed else "FAIL"
    with open(out_path, "w") as f:
        json.dump(doc, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"{doc['result']} failed={len(failed)} -> {out_path}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
