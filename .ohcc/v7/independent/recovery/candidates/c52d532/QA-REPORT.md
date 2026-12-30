# CC7.0 — TEST candidate (PARTIAL, НЕ ГОТОВО К ВЫПУСКУ)

Source commit: c52d532060c2947c9c8e3e5d325bc8b463ddcfb1
Version: 7.0.0
Owner acceptance: 12 PASS / 97 OPEN (109 total); RC18 STOP-GATE.

This is an independently assembled candidate, not the canonical full-matrix build and not production/STORE. The 152 selected runtime, QA, staging, RC18 baseline, specification and new evidence files are individually pinned to exact GitHub blob IDs. Earlier historical artifacts and unpublished OpenHands commits are not included. The source subset was tested with 27 Node suites (all exit 0); see the exact logs and evidence JSON under .ohcc/v7/independent/recovery/. A limited subset of those suites uses synthetic upstreams. Native Deno/PostgreSQL/PostgREST/Chromium, G09/K03 server persistence and all 109 individual acceptance tests remain outstanding, as do A02 and H04 external checks. Do not deploy or mark all criteria PASS. The prior published archive was verified independently; this new archive is linked to the source by Git blob and SHA256/CRC32 manifests only, NOT full QA. No changes to model, keys or production.
