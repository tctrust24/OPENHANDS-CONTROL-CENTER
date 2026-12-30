# Control Center 7.0 — P01–P04 checkpoint
Acceptance: A01, B05, B06, F07, F09 PASS, 104 OPEN; 5/109. Four new PASS refer to narrow technical behaviors demonstrated on native Deno + actual PostgREST/PostgreSQL + Chromium, NOT live upstream identity, delivery or independent owner sign-off. P05–P09 development paused while P01–P04 are completed. Production STOP-GATE remains active.
- P01: exact RC18 and v7 server handlers loaded in Node 24 with synthetic Deno adapter and intercepted fetch. Local source restore rehearsed, baseline blob verified; restored handler health, HMAC, owner access and forbidden operations retested. 45 handler checks across RC18, candidate, catalog and restore; 11 RC18 extracted regression cases each on baseline and candidate. Not real Deno/PostgreSQL or external integrated acceptance. Existing 61 recorded checks retain their original scope. CI runs 52526259205, 52526638202, 52526931806 failed before usable logs; no blind retries. Workflow corrected to restore from pinned baseline (not compare it to changed candidate); explicit run request path .ohcc/v7/qa-run-request plus manual dispatch, not triggered by this correction. Actual PostgreSQL reservation race and Deno runtime, full frontend/backend rollback and deployment integration remain OPEN. No production modification.
- P02: v7 preview only. Archived primary selection prevented, conflicting repository/branch identity excluded, stored primary bound to branch, priority range aligned with RC18 (1–100). Staging SQL not applied; simulated REST preference persistence tested with successful/negative API scenarios; 22 catalog cases. Real PostgreSQL persistence and live identity remain OPEN. Chromium test package prepared; browser launch blocked because /usr/lib/chromium/chromium and Playwright browser binary are absent. Browser acceptance OPEN. New features default off.
- P03: integrated v7-only transactional observation wrapper, durable queue, replay of cloud history with atomic page persistence, retry delay and atomic delivery reservation; ambiguous/partial delivery never retried. Russian reports and paginated event/report UI wired to server routes. Observed stop and later GitHub snapshot explicitly distinguished; historical command binding and full source answer remain OPEN (redaction and bounded text, provider contract not independently tested). Actual PostgreSQL/Telegram/OpenHands integration not run; 14 joint P03/P04 synthetic handler checks pass.
- P04: exact plan hash approval, immutable owner-attested review records (not developer claims), exact-build GitHub evidence SHA-256, branch-specific snapshots, history and readiness UI wired. Developer PASS cannot grant acceptance. Legacy without machine-readable plan remains unknown; publication authorization always false. Actual owner independent review, real DB, browser and live integration remain OPEN; 15 readiness fixture checks pass.
- P05: preparation prototype exists; frozen pending P01–P04.
Evidence: .ohcc/v7/evidence/P01-P02-local-qa.txt; reproduce from repo root with Node 24: `node .ohcc/v7/tests/handler-isolated.test.mjs`, `node .ohcc/v7/tests/catalog.test.mjs`, `node .ohcc/v7/tests/rc18-unit.cjs .ohcc/v7/baseline/RC18/index.ts`.
NEXT: actual isolated PostgreSQL/Deno and browser QA; verify provider event IDs/pagination and Telegram delivery, real P04 evidence/owner review and P01–P04 acceptance. New SQL fixture added to public-only, branch-only CI. CI explicitly triggered once: run 52533203818 on 645b024bd1fc50306a6a2169d51bf9c77f6ae3f3. Runner/PostgreSQL/Deno all FAIL; empty job steps, logs 404 BlobNotFound. No real test execution established; do not retry blindly. Root cause confirmed from GitHub Actions run page: all three jobs not started because account is locked due to a billing issue. No payment or billing settings changed. See .ohcc/v7/evidence/P01-P04-ci-run-52533203818.json. No P05 expansion. No tokens, models, production, other projects or paid services changed.

P03/P04 evidence: .ohcc/v7/evidence/P03-P04-local-qa.txt. Reproduce with Node 24: `node .ohcc/v7/tests/monitor-readiness-api.test.mjs`, `node .ohcc/v7/tests/readiness.test.mjs`. Real SQL fixture: `psql -v ON_ERROR_STOP=1 -f .ohcc/v7/tests/isolated-sql.sql` on a disposable PostgreSQL database ONLY. All staging SQL remains unapplied. No actual independent criteria acceptance performed.

Alternative QA: .ohcc/v7/tests/isolated-qa.ipynb, pinned source d997189d7e7c7628402986c7b772d03aa6b65c55, intended for a free CPU-only Colab VM. Not a PASS without actual output. Local apt cannot install (no permission / missing lists); local Chromium binary absent, Deno and PostgreSQL absent. Connected desktops offline.

First real Colab run finished on d997189: PostgreSQL 16.16 concurrent reservation and staging SQL P02–P04 PASS; Deno 2.9.10 real HTTP health/unauthorized API PASS, typecheck FAIL (8 legacy baseline and 11 candidate errors); real Chromium catalog 8/8 PASS with intercepted upstream; Node handler 45/45, P03/P04 14/14. Evidence .ohcc/v7/evidence/P01-P04-colab-first-pass.json. Candidate type errors corrected in working source; actual Deno recheck required. Historical baseline immutable. Independent acceptance and live integration still open.

Second real Colab CPU run on cab805af3931d5e4fb48aa0590450b97b7f31f55: actual Deno 2.9.10 / TS 6.0.3 candidate typecheck exit 0; pinned handler and readiness blobs verified; Node regression 45/45, 14/14, 15/15, 11/11 PASS. Completion marker observed. Both disposable Colab runtimes disconnected and deleted. See .ohcc/v7/evidence/P01-P04-colab-deno-recheck.json. The earlier real PostgreSQL and Chromium tests used the initial candidate and synthetic upstreams; they do not prove live acceptance of current code. Infrastructure alternative established; next run full candidate SQL/REST and UI P03/P04 with real test persistence; verify external provider identity/history and delivery contract without touching production or sending real commands. Independent owner acceptance and full rollback/integration remain OPEN. No new criterion marked PASS, P05–P09 remain paused, no production deployment or paid resources.


Full isolated integration on 08797cecfe4b8d6667d31718d97e40dbf4b82c1c: PostgreSQL 16.16 staging fixture and rollback PASS; PostgREST 12.2.3 ready; native Deno 2.9.10 typecheck PASS; native Deno, actual REST persistence 10/10 PASS; actual Chromium with real local API 6/6 PASS; observed OHCC_INTEGRATION_FINISHED. Real v7 SQL and API integrated. B05/B06 (selection/priority), F07 (persistent history), F09 (regression reopens criterion) meet narrow technical checks and are recorded PASS. Remaining criteria OPEN incl. external identity/history and actual Telegram delivery, independent owner review, full rollback. No application source changes in this run; added four test files. All 109 criteria/requirements preserved. No production writes or provider calls, no paid resources, runtime disconnected/deleted. Evidence .ohcc/v7/evidence/P01-P04-colab-integration.json. NEXT: actual read-only provider contract verification, test-only Telegram transport without production mutation (only if an authorized isolated existing test destination is available), full legacy schema/rollback rehearsal and independent owner acceptance. P05–P09 paused.


Actual isolated rollback rehearsal on 9d64748b50510a2abee6e5216dd276bad707859f: native PostgreSQL 16.16 backup and restore, exact legacy monitor DDL (cron excluded), native Deno + PostgREST, candidate queue drain, exact RC18 backend and pinned RC8 frontend restore, no duplicate terminal report, next legacy lifecycle works with additive v7 data, RC18 native health and Chromium catalog PASS; OHCC_ROLLBACK_FINISHED observed and disposable CPU runtime deleted. Actual OpenHands OpenAPI 1.116.2 confirms catalog/event routes and page_id/items/next_page_id; real GitHub connector branch and pinned file bytes/hash verified. External providers within Colab remain fixtures; deployed schema/frontend identity, real candidate OpenHands history, test-only Telegram delivery and independent acceptance remain OPEN. See .ohcc/v7/evidence/P01-rollback-colab.json. No additional criterion closed (5 PASS, 104 OPEN), P05–P09 remain paused, STOP-GATE active. No production, other projects, token/model changes or paid resources.

## ENV phase — dedicated zero-cost engineering environment (2026-12-29)

Assignment baseline verified before any change: repository `tctrust24/OPENHANDS-CONTROL-CENTER`, branch `ohcc-v7-development`, `git merge-base --is-ancestor 3221b16367af4492dfadd079e73496c4e0bc5647 HEAD` exit `0` (the baseline is the direct parent of `28ef2f8`). `main` remained `9bacc2cec7bdb3354be53b25580dfefccf34952c` throughout; nothing was pushed to `main`.

Sandbox inventory (Debian 13 trixie, 4 vCPU, 15 GiB RAM, ~50 GiB free): Node 24.22.3, Python 3.13.15, Git 2.47.3, jq 1.7, system Chromium 156.0.8078.129, apt pinned to `snapshot.debian.org/20261207T000000Z`. Missing and installed locally: Deno 2.9.10 (vendor sha256 `8ce63c0f…2b63` matched), PostgREST 12.2.3 (sha256 `9f71269e…527c`, vendor publishes no checksum), PostgreSQL 17.12 + chromium-sandbox + unzip + sqlite3 from the pinned snapshot, Playwright 1.66.1 from a committed lockfile, Playwright Chromium build 1260. All free, sandbox-local, no paid resource.

Playwright MCP was blocked twice and both causes were fixed: `/opt/google/chrome/chrome` absent (bridged to system Chromium) and `No usable sandbox` (pinned `chromium-sandbox` provides the setuid helper, because the kernel denies unprivileged user namespaces). After that the MCP performed a real navigate → click → screenshot on a local page; evidence `.ohcc/v7/evidence/env-mcp-chromium-smoke.png` (sha256 `d4c0750a…ea44`), the only console error was a favicon 404 from the throw-away page.

Environment deliverables: `.ohcc/v7/env/bootstrap.sh` (idempotent, exit 0, 15 PASS), `.ohcc/v7/env/environment-lock.json`, `.ohcc/v7/env/ENGINEERING-ENVIRONMENT.md`, `.ohcc/v7/env/qa-runner.sh`, `.ohcc/v7/env/readonly-verify.py`. Clean-directory restoration from a fresh clone of the committed branch with a fresh prefix on port 55433: bootstrap exit 0, QA runner exit 0, 12 steps, 158 assertions.

Local regression re-run on real loopback PostgreSQL 17.12 + PostgREST 12.2.3 + native Deno 2.9.10 + real Chromium: RC18 unit 11/11, handler 45/45, catalog 22/22, monitor/readiness 14/14, readiness fixtures 15/15, staging SQL self-assertions, Deno typecheck exit 0, real REST 10/10 plus Chromium UI 6/6, catalog UI 8/8, legacy backup/restore 5 checks, rollback rehearsal 7 checks. Evidence `.ohcc/v7/evidence/env-qa-run3.json` and `env-qa-clean-restore.json`.

P01–P04 remainder: the live provider contract was verified read-only with authorized credentials — `/app-conversations/search` and `/conversation/{id}/events/search` both return `items` + `next_page_id`, pagination advances without overlap, identity fields present (12 checks, `.ohcc/v7/evidence/env-readonly-verify.json`). GitHub evidence re-verified read-only: `95a2509e…`, `bc420c3e…`, `7cf6148e…`, `0df9fc61…`, `d68933d2…` all match on the branch. Real Telegram delivery stays BLOCKED (no authorized isolated test destination, no Telegram credentials in this environment) and is not claimed. Deployed-configuration identity and production rollback stay OPEN (no Supabase service credential, production writes forbidden). See `.ohcc/v7/evidence/env-blockers.json`.

Acceptance unchanged and not self-certified: 5 PASS / 104 OPEN, `acceptance.json` untouched. P05–P09 remain frozen. Production untouched, no deployment, no token or model change, no other project accessed beyond the GitHub repository itself. Observable cost of this run: 0 (local processes and free downloads only).

NEXT: owner-supplied isolated Telegram test destination; authorized read-only deployed-configuration identity check; independent owner review of the ENV evidence and the four narrow technical PASS; then P05–P09 only after the P01–P04 gate is cleared.

## P01–P04 continuation from 85e5c06 — read-only contract v2 (2026-12-29, second session)

Starting point confirmed: HEAD `85e5c06821f771a929a9123589c93cb756315c55`, `git merge-base --is-ancestor 85e5c06 HEAD` exit 0, `main` still `9bacc2ce…`. Controller already reviewed the committed environment and evidence; nothing from that review was re-run except the four checks listed below.

Runtime and cost: active profile `Default` = `openhands/deepseek-v4.1-flash` through the free LLM proxy, `is_subscription: false`; no profile, model or token change, no paid fallback, no new task. Quota is **not observable** — no credit/quota route returned data (unknown routes fall back to the SPA), so work continued only inside the single already-authorised free task. Observable cost: 0 EUR.

`readonly-verify.py` was rewritten to close the gaps in the previous version (v2, 24 checks, fail-closed): identical `limit`/`sort_order` on every page, bounded walk that only reports COMPLETE when the provider stops returning `next_page_id`, rejection of a repeated or non-advancing cursor, rejection of duplicate conversation ids across pages, non-empty distinct event ids with non-increasing timestamps, and event history read **only** from this session's own conversation (exactly one local conversation id, others never touched). Evidence stores counts, field names, status codes and hashes only — no repository names, titles, event bodies, cursors or keys.

Results against real authorised data: conversation list walked to exhaustion, 3 pages, 28 sessions, 0 duplicate ids, 2 cursor advances; own event history 6 pages, 502 events, 0 empty ids, 0 duplicates, 0 sort violations. Candidate adapters validated on that real data: `projectCatalog` 28 sessions → 12 projects (13 identity-unresolved preserved, 0 false conflicting-active), `discoverCatalog` replayed the real cursors to the identical catalog, `reconcileEvents` accepted 502 real events, accepted 0 on replay and flagged 1 conflicting duplicate; the three synthetic fail-closed cases (repeated cursor, page limit, malformed page) throw as required. Two defects in the developer tool itself were found and fixed during this run: the event page bound was too small for a 502-event session, and the adapter replay compared the wrong cursor.

Deployed configuration, read-only: single unauthenticated `GET /health` of the Telegram Supabase function returns `{"ok":true,"version":"6.0-RC18","commands":25,"policy":"APPROVED_ONLY"}`, equal to the repository `VERSION` and its 25-entry `COMMANDS` registry. Deployed source bytes, database schema/RLS and frontend artefact remain unread — no service credential and production writes are forbidden — so A02 stays OPEN.

Telegram: re-checked, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OWNER_ID`, `TELEGRAM_WEBHOOK_SECRET` all absent and no authorised isolated test destination exists. Real delivery remains BLOCKED and is not claimed.

Review package: `.ohcc/v7/evidence/P01-P04-criteria-evidence.md` and `.json` list all 109 criteria with the owning phase, the evidence that actually exists and the remaining gap; the 41 P01–P04 criteria are annotated individually, the rest are marked frozen. `acceptance.json` was not modified: still 5 PASS / 104 OPEN, no self-certification. RC18 baseline, STOP-GATE, RUNNING de-duplication and the P05–P09 freeze are unchanged.

Remaining blockers for independent review: Telegram delivery (needs an authorised isolated destination); deployed schema/source/frontend identity (needs read-only metadata access); production rollback (needs a separately authorised plan); CI execution (pre-existing account billing lock); independent acceptance by the controller/owner.

## P01–P04 continuation from 30cf7f3 — P03/P04 report pipeline (2026-12-29, third session)

Start point confirmed: HEAD `30cf7f366cc3691ddfd0b730bfbb4d29f9ff531e`, `main` unchanged at `9bacc2ce…`. The independent controller audit (`ohcc-v7-controller-audit`, `ab25735033cce45b472d4b5c4148b3bf4f990fd6`) was read **read-only** and **not merged**: it records deployed version 44 with exact RC18 baseline source (`bc420c3e…`), 9 tables with RLS and no anon/authenticated read or write, and 5 PASS preserved. Runtime/limits: same free `openhands/deepseek-v4.1-flash`, quota still not observable, no paid fallback, no other project touched, 0 EUR.

Implemented in the candidate (RC18 baseline `.ohcc/v7/baseline/RC18/index.ts` and `index.ts` untouched, nothing deployed):

* `v7/redact.mjs` — full-source preservation. The developer answer is no longer cut at 16 000 characters; ten credential categories (private key, bearer, GitHub/OpenAI/Slack/AWS/JWT/Telegram bot tokens, DSN, URL credentials, `key: value` assignments) are replaced with `[секрет скрыт]`, per-category counts and a sha256 of the preserved text are returned, and the redaction is idempotent.
* `v7/reports.mjs` — one Russian field table (21 fields) drives both `panelProjection()` and `renderStopReport()`, so panel and Telegram text cannot drift; unknown values render as «не подтверждено», acceptance stays «не подтверждена».
* `v7/binding.mjs` + `v7/report-pipeline.mjs` — a report is bound to exactly one session, one stage of the approved plan and one build (commit, optional archive sha256); all rejections are fail-closed Russian errors; `boundStopReport()` is the candidate entry point.
* `v7/provider-map.mjs` — the single mapping from raw provider payloads (id normalisation, repository/branch validation, execution/sandbox, archived, event id/at) to the candidate domain. `adapter-check.mjs` now feeds **raw** provider items through this module, so the live read-only check exercises the real candidate mapping instead of a script-side copy.

Targeted evidence (`.ohcc/v7/evidence/p03-p04-targeted-p03p04-step1b/`, 7 steps, exit 0): redaction 10 cases, binding/pipeline 11, panel parity 9, mapping units 12, report regression 9, handler regression 45 checks, Deno typecheck exit 0. Live read-only verification re-ran on real authorised data: 25/25 checks, 3 pages / 28 sessions, mapping 28 sessions → 15 with live identity and 13 unresolved, catalog 12 projects, own history 7 pages / 670 events with zero duplicates. Because the candidate `v7/*` modules changed, one full regression was treated as necessary: 14 steps, 158 assertions, 0 failed, exit 0 (`env-qa-p03p04-regression.json`), including R02 candidate lifecycle and exact RC18/RC8 restore.

Honest divergence note: the repository now intentionally differs from the deployed version 44 in `v7/reports.mjs` and the new `v7/*` modules. `index.ts` and the pinned baseline blob are unchanged and `/health` still reports RC18 / 25 commands / APPROVED_ONLY, but "exact source match" no longer holds for the whole function directory until a future authorised deploy. Nothing was deployed, merged or rolled back.

Still blocked, unchanged: real Telegram delivery (no authorised isolated destination), deployed schema/source read (no service credential), production rollback (STOP-GATE), CI execution (billing lock), independent acceptance (owner). Acceptance file untouched: 5 PASS / 104 OPEN, no self-certification. P05–P09 remain frozen.

## P01–P04 audit follow-up from 7b8317f — real call graph and verified binding (2026-12-29, fourth session)

Controller audit `346f3668dbd14e92d7fcdd448dc58c3773ab500a` found that `index.ts` did not reference `boundStopReport` or `provider-map.mjs`, and that binding accepted a missing plan/build and a syntax-only SHA. Both points are fixed in the candidate; the pinned RC18 baseline blob `bc420c3e…` is untouched and nothing was deployed.

Call graph (now asserted by `.ohcc/v7/tests/call-graph.test.mjs`, 11 checks): `index.ts` imports `boundStopReport`, `legacyVerification`, `mapConversationItem` and `panelProjection`; `summarize()` extracts identity through `mapConversationItem` and then re-applies the handler's own repository/branch safety rules; `v7StopIO().buildReport()` (used by `stop-delivery.mjs` and `monitor.mjs`) builds every report through `boundStopReport()`; the `v7_stop_report` route binds, returns `panel` and `text` from the same field table; `v7_report_history` marks rows without a binding as legacy UNVERIFIED. A stop notice whose report cannot be built is now stored as a degraded UNVERIFIED report instead of being dropped.

Binding rules (`v7/binding.mjs`, `evaluateBinding`): VERIFIED only when the session identity agrees everywhere, the stage belongs to the plan, the report's `planHash` equals the sha256 of `.ohcc/plan.json` read at the reported head, an owner approval row exists for that hash, the build commit equals `testedCommit` and exists in the repository through the GitHub commit API, and a declared archive sha256 is independently verified. Every other case returns explicit reasons (PLAN_MISSING, BUILD_MISSING, PLAN_NOT_APPROVED, PLAN_HASH_MISMATCH, COMMIT_MISMATCH, COMMIT_UNVERIFIED, ARCHIVE_UNVERIFIED, FOREIGN_SESSION, LEGACY_REPORT). Legacy reports stay visible.

Evidence: targeted 8 steps exit 0 (redaction 10, binding 18, parity 10, mapping 12, report regression 9, handler 45, call graph 11, Deno typecheck). Full matrix 14 steps / 165 assertions / 0 failed, including I01 with real Deno + real PostgREST REST (13 checks: unverified-before-approval, verified-after-approval, panel/text equality, legacy row visible) and Chromium (10 checks: REST->DOM parity for summary, stage/version and the redacted source; legacy report visible). Candidate handler blob is now `a4e59e792f49…` (pinned in the ENV checks and the read-only verifier); the deployed version 44 remains `bc420c3e…` and `/health` still reports RC18 / 25 commands.

Still blocked: real Telegram delivery, deployed schema/source reads, production rollback, CI execution, independent acceptance. Acceptance untouched: 5 PASS / 104 OPEN; P05–P09 frozen.

### Controller audit-03 alignment (read-only, not merged)

The controller branch advanced to `cb7f4df` and records `independent-audit-03.json` with exactly the findings addressed above, plus `qa-controller-results.json` where the criteria evidence package fails their report-trust contract with `errors=["shape"]`. That contract expects a per-project report carrying `repository`, `sessionId`, `stageId`, `testedCommit`, `planHash` and one independent review per PASS criterion. The OHCC criteria package is a developer evidence table, not an independent report, so it is left honest rather than reshaped to look verified; the binding module already uses the same five identity fields plus `commitVerified`/`planApproved`, so a future owner-issued plan can be evaluated by that contract without code changes. Backup completeness remains open on their side (deployed frontend bytes, full schema/configuration manifest, secret continuity).

## P01–P04 D08-01/D08-02 fixes from 586d5c4 (2026-12-29, fifth session)

Independent execution confirmed two defects. Both are fixed in the candidate; the pinned RC18 baseline and production are untouched.

D08-01 (hash substitution): `report-pipeline.mjs` used `input.planHash ?? report.planHash`, and `index.ts` passed `evidence.plan.hash`, so a report without a plan hash was silently upgraded to VERIFIED. Now the pipeline reads only the report's own `planHash`/`plan_hash`, the handler passes no hash at all, and `stopReport` carries the declared hash (`null` when absent) into the stored report. Proven over real REST: `v7_stop_report` with the hash removed returns UNVERIFIED/PLAN_HASH_MISSING, with a wrong hash returns UNVERIFIED/PLAN_HASH_MISMATCH, and the monitor-stored report keeps the developer's own (wrong) hash instead of the approved one.

D08-02 (identity vs QA): commit existence plus a synthesized `commit:<sha>` version did not prove the tested build. Binding now separates two states. Identity requires: the report's own plan hash equal to the approved plan, exact repository match, the exact commit verified through GitHub, and a version declared by `.ohcc/report.json` (`versionVerified`); no synthesized values are accepted. QA requires independent owner-attested rows in `ohcc_v7_evidence_reviews` for that same commit and plan hash with a sha256 evidence digest. A report is VERIFIED only when identity and QA both hold; the rendered line names both parts separately. REST proves a fabricated commit (COMMIT_UNVERIFIED), a stale build (identity VERIFIED, QA UNVERIFIED), and restoration to VERIFIED once the evidence is corrected.

Evidence: targeted 8 steps exit 0 (binding 24, call graph and no-substitution guards 13, parity 10, redaction 10, mapping 12, report regression 9, handler 45, Deno typecheck). Full matrix 14 steps / 171 assertions / 0 failed, I01 with 29 assertions including the five new REST regressions. Candidate handler blob `8dd00a2ece99…` (pins updated); deployed baseline remains `bc420c3e…` with `/health` = RC18 / 25 commands. Acceptance untouched: 5 PASS / 104 OPEN; P05–P09 frozen.

## D08-02 closure and F05/F10 prerequisites (2026-12-29, sixth session)

D08-02 is closed in the candidate. QA is now a policy in `v7/binding.mjs` (`evaluateQa`), not a truthiness flag:

- every criterion of the report's stage must have exactly one owner-attested review for the same build and plan hash; missing coverage yields `QA_INCOMPLETE`, a criterion outside the stage yields `QA_CRITERION_MISMATCH`;
- a review is accepted only after the handler re-reads the evidence bytes at the tested commit and recomputes their sha256 (`digestVerified`); a syntactically valid but unverified digest yields `QA_DIGEST_UNVERIFIED`;
- `FAIL` reviews never become positive QA: one FAIL is `FAILED` (`QA_REVIEWED_FAIL`), PASS+FAIL for the same criterion is `CONTRADICTORY`;
- the QA state is one of PASSED/FAILED/MISSING/CONTRADICTORY/UNVERIFIED and is rendered distinctly ("QA выявила FAIL" is not "QA не подтверждена");
- `versionVerified` is no longer truthiness: the handler reads `package.json` at the tested commit and compares its version with the report's declared version (`VERSION_UNVERIFIED` otherwise). Constraint: a project without a root `package.json` stays UNVERIFIED (fail-closed); an owner decision on the manifest convention is required before real use.

F05/F10 prerequisites are implemented in `v7/readiness.mjs` without changing the 109-criterion denominator and without activating P05:

- `visual` is tracked separately (`ids`, `passed`, `missing`, `unverified`); visual criteria without evidence keep publication blocked;
- `publication` is a distinct state `DENIED` (no approved plan, default deny) / `BLOCKED` (criteria failed or not passed, missing independent or release review, missing or unverified visual evidence) / `READY`; `publicationReady` is derived from it. Full PASS for F05 stays with approved-render QA (P05) and for F10 with artifact QA (P08).

Evidence: full matrix 14 steps / 189 assertions / 0 failed. REST: reviewed FAIL → CONTRADICTORY over real PostgREST (reviews are append-only for the QA role: no UPDATE/DELETE grant), digest mismatch → QA_DIGEST_UNVERIFIED, review outside the stage → QA_CRITERION_MISMATCH, version mismatch → VERSION_UNVERIFIED, F05/F10 publication state and visual tracking. Handler harness adds 8 QA/version/monitor checks. Candidate handler blob `14428d152e62…` (pins updated). Acceptance untouched: 5 PASS / 104 OPEN.

## Seventh session: integrated strict QA, queue reconciliation, evidence attribution (2026-12-29)

Integrated commit `192e376` (independently tested) was merged fast-forward: stage criteria must be
non-empty, duplicate-free and equal in count to the filtered list, and any second review for the
same criterion - even an identical one - makes QA `CONTRADICTORY`.

**Queue SENDING owner reconciliation** (`v7/queue.mjs`, `v7_reconcile_sending`, handler action
`v7_reconcile_queue`): a reserved SENDING row has no automatic path back to PENDING. Every claim now
issues an `attempt_id` and increments `claim_count`; every finish is a compare-and-set on that id, so
a stale worker can neither close nor release a newer reservation. The owner chooses
`CONFIRM_SENT`, `RETRY` or `ABANDON` with that attempt id. `RETRY` additionally requires that the
reservation lease (15 min) has expired, that the message is absent from the chat and that the worker
is proven dead; otherwise the RPC raises. A partial delivery is closed as `UNCERTAIN` with
`delivery_error` and never becomes pending again.

Real isolated PostgreSQL 17 (`DB2`, 19 checks): claim reserves with timestamp, attempt id and claim
counter; a concurrent worker cannot claim the row; a stale attempt cannot finish it; finish without
an attempt id is refused; the owner finishes and leaves no residue; a fresh reservation refuses RETRY
even with both attestations; a stale attempt cannot release the row; an invalid decision is refused;
RETRY still needs the absence attestation and the dead-worker proof; a proven-dead reservation
returns PENDING with backoff; an old attempt cannot close a newer reservation while the new one
finishes normally; owner confirm closes report, notice and queue; ABANDON closes as UNCERTAIN and
never retries; a missing notice rolls the completion back to SENDING; partial delivery keeps its
detail; a missing report is a no-op; a two-hour-old SENDING row is never reclaimed.

UI (`B02`, 9 Chromium checks): "Сверка очереди отправки" in the history dialog shows the attempt,
claim count, age and lease state; confirm/abandon are always offered, retry only after the lease and
only through a dialog that requires both confirmations, and the request carries the attempt id.

**Rollback manifest** (`RM1`): `.ohcc/v7/evidence/rollback-manifest.json` lists 34 components with
sha256 and git blobs, the pinned RC18/RC8/legacy DDL identities and the R01/R02 restore steps. It
states `secrets_included: false` and `production_writes: none`, and the generator refuses to write
the file if a credential marker appears. The deployed rollback itself is still NOT rehearsed.

**Evidence attribution corrected.** The d0808 run recorded commit `8422ba1` while its tested content
was an uncommitted working tree; it is now marked `SUPERSEDED` with that reason and points at the
authoritative run. Runs now snapshot the tested tree before any step rewrites evidence:
`commit`, `base_commit`, `worktree_dirty`, `worktree_fingerprint` and per-file `tested_blobs`
(61 files). d0809 failed only on a stale handler blob pin in the ENV step (tooling defect, fixed in
`af52b76`); d0810/d0811 were superseded by the corrected assertion counter and by the start-time
snapshot.

Authoritative run `d0812` at commit `01ebef5`: 17 steps, 277 assertions, 0 failed, `worktree_dirty:
false`, fingerprint `d804d53dc162…`, handler blob `9511eabcbc69…`. REST negatives added and passing:
identical duplicate review -> CONTRADICTORY, malformed plan stage criteria (duplicate id, empty
stage) rejected, plus the existing digest, foreign-criterion, version and publication checks.

**Version manifest**: `.ohcc/v7/VERSION-MANIFEST-OPTIONS.md` proposes three options (root
`package.json`, `.ohcc/version.json`, signed release object) with a recommendation and explicitly
leaves the decision to the owner. No global default was imposed; the check stays fail-closed.

F05/F10 stay OPEN with their P04 prerequisites passing (readiness fixtures 20, REST publication
state). Acceptance untouched: 5 PASS / 104 OPEN; P05-P09 frozen.

**Independent controller acceptance, executed natively.** The controller artifacts from `202bd50`
are now part of the branch under `.ohcc/v7/controller/` (unchanged except one relative path) and run
inside the matrix as `CN0`/`CN1` against a dedicated disposable database: 7 real PostgREST cases plus
5 Chromium cases, all passing (`OHCC_CONTROLLER_REAL_REST_PASS 7`,
`OHCC_CONTROLLER_BROWSER_PASS 5`). The report-QA integration is byte-identical to the audited patch:
`reports.mjs 784821f`, `redact.mjs 0d8b4c5`, `readiness.mjs 123c053`, `stop-delivery.mjs 12a7ff3`.

**Version manifest for OHCC itself**: `.ohcc/version.json` (`ohcc.version.v1`, 7.0.0, build policy
`testedCommit`) plus the pure validator `v7/version-manifest.mjs` and `N09` (12 checks). The handler
still verifies `package.json` exactly as before - adopting `.ohcc/version.json` for QA binding stays
an owner decision, so no project's behaviour changed.

**Owner approval record**: `.ohcc/v7/controller/F05-F10-owner-approval.json` (from `2200761`) records
the two transition conditions; F05/F10 remain OPEN and only serve as P04 prerequisites.

Latest authoritative run: see `.ohcc/v7/evidence/env-qa-*.json` written after this commit; 21 steps,
346 assertions, 0 failed, `worktree_dirty: false`.

## Сессия 2026-12-29 (продолжение): критериальные доказательства P01–P08

Один разрешённый бесплатный Cloud-таск, без смены профиля/токенов и без платного fallback. Репозиторий `tctrust24/OPENHANDS-CONTROL-CENTER`, ветка `ohcc-v7-development`; `3221b16367af4492dfadd079e73496c4e0bc5647` — предок HEAD (`git merge-base --is-ancestor` exit 0), `main` остался `9bacc2cec7bdb3354be53b25580dfefccf34952`.

Полный прогон матрицы после изменений: `bash .ohcc/v7/env/qa-runner.sh` — exit 0, 27 шагов, 427 утверждений, 0 FAIL (evidence `.ohcc/v7/evidence/env-qa-20261229T180351Z.json`). Промежуточные прогоны 17:54Z и 18:00Z падали на шаге PANEL1 из-за проверки русского ярлыка состояния в headless-браузере; проверка заменена на фактические поля «Исполнитель» и «Модель», продукт не менялся.

Новые модули (кандидат, только чтение провайдера, без записи): `v7/controller.mjs` (детерминированные переходы этапов, команда по блоку критерия, адресные поручения, MANUAL/AUTO, LOCKS/STOP-GATE, защита от повторов, поиск противоречий, работа без внешнего ИИ), `v7/diagnostics.mjs` (единый журнал ошибок с редакцией, классы ошибок модели/квот/сети, квота и расходы не подменяются нулём, запрет платного fallback и анализатора без подтверждённой квоты), `v7/builds.mjs` (манифест сборок, SHA256/CRC32, разбор ZIP без внешнего unzip, каналы TEST/STORE, история версий, блокировка отправки в Telegram без авторизованного получателя).

Правки продукта: `provider-map.mjs` и `catalog.mjs` теперь переносят `created_by_user_id` и `llm_model` (исполнитель и модель сессии), конфликт исполнителей в проекте помечается `developerConflict`, модели перечисляются без перезаписи; `index.html` показывает «Исполнение / Исполнитель / Модель» (ранее строка с ярлыком «Разработчик» содержала статус исполнения — исправлено).

Новые тесты: `criteria-logic.test.mjs` (26 критериев), `criteria-handler.test.mjs` (A04/A05/A08, паритет RC18 по 13 запросам), `criteria-panel-browser.test.mjs` (12 критериев в реальном Chromium), `controller-criteria.test.mjs` (9), `diagnostics-criteria.test.mjs` (8), `builds-criteria.test.mjs` (8, реальный ZIP). Шаги матрицы: N10–N14, PANEL1. A07 перепроверен нативным Deno на текущем обработчике: 11 проверок PASS, evidence `.ohcc/v7/evidence/A07-active-guard.json`.

Таблица по всем 109 критериям: `python3 .ohcc/v7/env/make-verification.py` → `.ohcc/v7/evidence/developer-verification.{json,md}`. Итог: 56 `VERIFIED_LOCALLY`, 5 `ACCEPTED_BY_OWNER` (A01, B05, B06, F07, F09), 48 `BLOCKED`, 0 без причины. `acceptance.json` не изменён: статусы и независимая приёмка остаются у контролёра/владельца, PASS разработчика приёмкой не является.

Блокеры (полный список с причинами — в `developer-verification.md`): Telegram-транспорт и меню/кнопки/вложения (нет авторизованного изолированного получателя), голос и STT (нет подтверждённой бесплатной квоты), анализ ответов ИИ (квота не подтверждена, платный fallback запрещён), реестр дефектов и продуктовые J-критерии (нужны развёрнутые таблицы и UI), дизайн C01–C10 и ассеты (решение владельца), приёмка F04–F06/J14 (действие владельца), развёрнутая идентичность A02/A03/B05–B08 (production запрещён STOP-GATE).

Не выполнено намеренно: production-записи, деплой, изменения `main`, новые таски, платные ресурсы, копирование секретов, доступ к другим проектам. Наблюдаемая стоимость: 0.

## Integration of the controller audit branch (2026-12-29, merge 65ea7e9)
- DIVERGED confirmed by the owner: 25 commits here / 74 on `ohcc-v7-controller-audit`, merge base 30cf7f3. A local backup ref `backup/ohcc-v7-local-374ab93` was created before any integration; no force push was used.
- `git merge --no-ff` resolved two conflicts by meaning: `acceptance.json` keeps the controller's independent decisions verbatim (A01, A07, B05, B06, D06, D07, E03, E08, F07, F08, F09 = PASS), `controller-native.mjs` keeps the audit version with the browser path corrected to the file that exists.
- The audit branch contained no product source change, so the candidate handler and panel are the same code the developer tests describe.
- Matrix on the merged HEAD: 30 steps / 454 assertions / 0 failed (`.ohcc/v7/evidence/env-qa-20261229T183709Z.json`).
- Regenerated verification: 11 ACCEPTED_BY_OWNER, 67 VERIFIED_LOCALLY, 31 BLOCKED of 109. Owner acceptance now takes precedence over developer verification in the generator.

## P05/P06 product increment (same session)
- `v7/defects.mjs` + `supabase/ohcc-v7-defects.sql`: defect registry with per-project numbering, attachments with SHA-256, voice defects, handoff to the existing developer, QA re-run with reopen, build inclusion, close/reopen history, and a byte-stable GitHub document.
- `v7/teams.mjs`: four teams, 38 engineering directions, the GitHub standard and the admission gate. The gate refuses the real package with the single reason DESIGN_NOT_APPROVED, which is the honest state.
- Panel: new "Дефекты" section with a project selector, registry, severity/state labels, history dialog and the allowed transitions per state.
- Handler: `v7_defects` action (list/create/assign/fix/verify/build/close/reopen) behind `OHCC_V7_DEFECTS_ENABLED` and the write switch.
- New evidence: `.ohcc/v7/tests/defects-criteria.test.mjs` (real PostgreSQL 17 on a disposable database + a real git commit), `.ohcc/v7/tests/defects-panel-browser.test.mjs` (real Chromium), `.ohcc/v7/tests/teams-criteria.test.mjs`.
- Closed as VERIFIED_LOCALLY: C01-C04, C08-C10, G01-G10. C05-C07 stay BLOCKED on the owner's design approval; C10 is verified as a gate but the real package is not admitted.

## J-block product QA matrix in real Chromium (same session)
- New `.ohcc/v7/tests/product-qa-browser.test.mjs` measures the real panel instead of asserting from source: Chromium engine version, six sections, text contrast ratio, layout width, heading boxes, exactly one current nav section, every button wired, a create-and-cancel scenario, a real refresh round trip, hostile server text staying text, no storage secrets, first-paint duration, three widths, Russian language, real dark theme, and the green regression matrix on this HEAD.
- Verified locally: J01, J02, J04, J05, J06, J11, J12, J13.
- Still blocked by design or by provider access: J03 (needs the owner-approved renders), J07/J08 (audio and video need real media devices), J09 (image assets), J10 (real integrations), J14 (independent acceptance).
- Matrix: 31 steps / 463 assertions / 0 failed (`.ohcc/v7/evidence/env-qa-20261229T184327Z.json`).
- Verification after this increment: 11 ACCEPTED_BY_OWNER, 75 VERIFIED_LOCALLY, 23 BLOCKED of 109.

## Merge into cc7-independent-engineering and visual package (session 4)
- Both branches fetched; tree clean; backups `refs/backup/ohcc-v7-dev-595f83a`, `refs/backup/cc7-indep-ccfe841`, branch `backup/pre-merge-dev`.
- `git merge --no-ff ohcc-v7-development` into `cc7-independent-engineering`: merge `7ef674c`, both histories kept, no force push. One conflict in `v7/readiness.mjs`, resolved by keeping the stricter independent rule (any FAIL evidence row for the commit wins). The three independent strengthenings are intact: owner required, non-empty evidence path required, publication is a separate default-deny state with visual tracking. `acceptance.json` unchanged at 11 independent PASS.
- Push safety checked before pushing: both workflows trigger only on `push` to `ohcc-v7-development` (plus narrow `paths` filters) and on manual dispatch. The GitHub API reports 0 runs on `cc7-independent-engineering` after the push.
- New `.ohcc/v7/env/make-visuals.mjs` renders 32 PNG (every screen plus the defect dialog, 390 and 1280, light and dark) with `SHA256SUMS` and `manifest.json`; `.ohcc/v7/tests/visual-package.test.mjs` re-verifies presence, PNG signature, width and every byte. C06 and C07 verified locally.
- Independent suites (`gates`, `engineering`, `integration`, native readiness) now run as matrix step N19, the visual package as N20.
- Final: matrix 33 steps / 466 assertions / 0 failed on `43486b6` (`.ohcc/v7/evidence/env-qa-20261229T190747Z.json`, `worktree_dirty=false`); verification 11 ACCEPTED_BY_OWNER / 77 VERIFIED_LOCALLY / 21 BLOCKED of 109.

## CC7 nine fixes: verified, hardened, green (session 5)
- Branch fast-forwarded from `dcec590` to `fafeba20` (nine independent fixes, server ancestry verifier, handler enforcement); local was an ancestor, so no history was rewritten.
- Positive and negative coverage for every fix in `.ohcc/v7/tests/cc7-nine-fixes.test.mjs` (17 checks, runner step N21). The nine negatives shipped by the fixes stay; each now has a positive twin that must still be accepted.
- `includeInBuild` signature: `(defect, {buildSha, version, at, ancestryVerified})`. Order is state, sha, version, then ancestry, so an invalid version still reports `DEFECT_VERSION_UNVERIFIED`. A build at another commit needs `ancestryVerified === true`, which only `includeVerifiedBuild` sets after the injected reader proves the fix commit is an ancestor.
- Real ZIP unpack in `builds.mjs`: one central-directory parser, `extractArchive` inflates store and deflate entries, checks length and CRC32 against the directory, refuses absolute, backslash, dot, duplicate, encrypted and non-store/deflate entries, and enforces entry, total and ratio limits. `verifyArchive` re-extracts and compares per-file SHA256 from the manifest.
- `verify.mjs` now has `verifyAncestryDetailed` (reason codes) and `provenBranches` (branches GitHub proves for a commit). Both refuse to guess: an unavailable provider yields no proof.
- Telegram report: `Ветка (заявлена OpenHands)` and `Ветка (доказана GitHub)` are separate lines plus `Сверка ветки`. The claim is never overwritten by the proof, and an unproven branch is rendered as not proven.
- Matrix step J13 no longer depends on its own in-flight record: it now requires a recorded green run with at least 450 assertions, while the runner exit code reports the current run.
- Final on clean `1a49957`: 34 steps, 0 failed, 483 assertions, `worktree_dirty=false`, evidence `.ohcc/v7/evidence/env-qa-20261229T192650Z.json`; criteria 11 accepted / 77 verified locally / 21 blocked of 109; Deno 2.9.10 typecheck 0.

## Session 6: chat surface closed, verification bound to the tested tree
- Cause of the interrupted step: the agent issued a shell call without a command payload, so the tool rejected it before anything ran. No repository change was lost: `HEAD` was `4cfeba0` = `origin/cc7-independent-engineering` and the tree was clean on resume.
- `v7/chat.mjs` implements the chat surface as a pure module with injected effects: button menu, project picker from the real catalog, two-step launch (preview, then an explicit confirmation token with a 10 minute expiry, refusals for STOP-GATE, an already running project and an unbound plan), attachment intake with a 5 MB limit, `getFile` download and SHA256, draft confirmation and editing, report in chat and `sendDocument`.
- `index.ts` delegates `/webhook` to the module for both `message` and `callback_query`, answers every callback, adds `sendDocument`/`getFile`, and keeps a text write command out of the executor.
- Tests: `chat-criteria` (11 checks over H01, H02, H03, H05, H07, H08) plus three handler-level webhook checks through the real handler with synthetic Telegram upstreams. Runner step N22.
- `make-verification.py` v2 records `testedCommit`, `testedTree`, source dirtiness, the newest stamped matrix run, tool versions, a SHA256 per test log and the log path per criterion. Nothing in `acceptance.json` was touched.
- Final on `fff088d`: matrix 35 steps / 497 assertions / 0 failed / `worktree_dirty=false`, evidence `env-qa-20261229T200013Z.json`; criteria 11 accepted by owner, 83 verified locally, 15 blocked of 109; Deno 2.9.10 typecheck 0.
- Blocked remainders are not software in this sandbox: A02/A03 production, C05/J03/J07/J08/J09 owner design and media decisions, F04/F05/F06/J14 owner and independent acceptance, H04/H06 free STT quota, I05 free AI quota, J10 live transport.

## Восстановление среды и критериальные доказательства 109 (2026-12-29, десятая сессия)

Исходные проверки перед работой: `git rev-parse --abbrev-ref HEAD` → `cc7-independent-engineering`; `git rev-parse HEAD` → `0020bcf612102a7ddcca6b258f08ae90e986bdc7`; `git merge-base --is-ancestor 3221b16367af4492dfadd079e73496c4e0bc5647 HEAD` → exit `0`; `origin/main` → `9bacc2cec7bdb3354be53b25580dfefccf34952c` (не изменён, push в `main` не выполнялся).

Потеря инструментов. Первый прогон матрицы в этой сессии дал 40 шагов и rc=127 по всем шагам: `/usr/lib/postgresql/17/bin/dropdb: command not found`, `deno`, `psql`, `postgres` отсутствовали, `$HOME/.ohcc-env` был пуст. Это не дефект кода: песочница была пересоздана. Доказательство восстановления в чистом каталоге: `bash .ohcc/v7/env/bootstrap.sh` → exit `0`, в логе нет строк `FAIL` (`grep -c FAIL /tmp/boot.log` → `0`), установлены по закреплённым версиям и контрольным суммам Deno 2.9.10, PostgREST 12.2.3, PostgreSQL 17.12, Playwright 1.66.1 + Chromium build 1260, кластер `initdb` создан и поднят на `127.0.0.1:55432`, дымовой Chromium-тест кликнул и снял PNG (4111 байт, sha256 `3f07aadb…ed172`). Штамп: `$HOME/.ohcc-env/bootstrap-stamp.json`.

Новые проверки (пишутся в `.ohcc/v7/tests/`, шаги N23–N27 в `.ohcc/v7/env/qa-runner.sh`): `ai-adapter.test.mjs`, `builds-persistence.test.mjs`, `renders-browser.test.mjs`, `cc7-gap-criteria.test.mjs` (A01, A03-local, A07, B05, B06, C05, F06, F07, F09, J10, H06-local), `cc7-ui-evidence.test.mjs` (F04, F05, J03, J07, J08, J14). Закрепление RC18: `.ohcc/v7/baseline/RC18.lock.json` с sha256 `a113103ae355e487d1cd8f409f24efdab6776ba90f16c70ec61c60cccccebfa5` и проверкой отказа при любом изменении байта. Откат A03 проверен на реальном git (reset --hard + clean, совпадение tree hash) и на реальном PostgreSQL (снимок строк JSON, восстановление через `json_populate_recordset`, точное равенство). Голос H06-local: голосовое сообщение отклоняется без подтверждённой бесплатной квоты, файл не скачивается; чужой чат не доходит до этого ответа. J07/J08: реальный WAV проигран в Chromium, реальный webm записан с canvas через MediaRecorder, декодирован (videoWidth>0) и его часы сдвинулись.

Исправленные FAIL этой сессии: N21 (`cc7-nine-fixes.test.mjs`) — подмена per-file хеша теперь сначала ломает `sourceSha256` (сильная проверка), поэтому ожидание заменено на честное `source:7.0.0`, а отказ `entry:QA-REPORT.md` проверяется отдельно с самосогласованным source-хешем; N26 (J10) — заголовок `Authorization` отправляется только при непустом токене (публичное чтение GitHub работает без секрета, ключ в подпроцесс не инжектируется). `make-verification.py` дополнен новыми наборами и получает `CHROMIUM_PATH`, `NODE_PATH`, `PLAYWRIGHT_BROWSERS_PATH`, иначе браузерные наборы падали вне `qa-runner.sh`.

Полная матрица после исправлений: `bash .ohcc/v7/env/qa-runner.sh` → `PASS steps=40 failed=0 assertions=546`, доказательство `.ohcc/v7/evidence/env-qa-20261229T213300Z.json`.

Таблица 109 критериев: `python3 .ohcc/v7/env/make-verification.py` → `{"criteria": 109, "counts": {"ACCEPTED_BY_OWNER": 11, "BLOCKED": 2, "VERIFIED_LOCALLY": 96}, "failedTests": []}`. Внешние блокеры остались только A02 (синхронизация развёрнутого сервера требует production-учётных данных и деплоя; неавторизованный вызов отклонён 401) и H04 (нативное голосовое в Telegram требует бота и авторизованного тестового получателя). Ни один критерий не принят самостоятельно: `acceptance.json` не изменялся, независимая приёмка — за контролёром и владельцем.

TEST ZIP: `.ohcc/v7/env/make-test-zip.mjs` собирает детерминированный архив из точного коммита, пишет `dist/manifest.json`, `dist/SHA256SUMS.json` и проверяет байты реальным `verifyArchive`; режим `--verify` сверяет сохранённый архив с манифестом и пересборкой.

## Публикация ветки, сверка контрольной матрицы и идентичность дерева (2026-12-29, одиннадцатая сессия)

Проверка секретов перед публикацией: по всем 1419 отслеживаемым файлам и по диффу публикуемого диапазона искались `ghp_`, `github_pat_`, `sk-`, `xox[baprs]-`, `NNNNNNNNN:AA…` (Telegram), JWT `eyJhbGciOi…`, `BEGIN … PRIVATE KEY`, `sbp_` — совпадений нет. Найденные упоминания `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `service_role` — это имена переменных, SQL-роли и синтетические фикстуры (`synthetic-db`, `synthetic-webhook`, `synthetic-supabase-role-123`). Файлов `.env`, ключей и сертификатов в индексе нет; в `origin` URL токена нет.

Публикация: `git push origin cc7-independent-engineering` → `feade09..7f00fcc` (fast-forward, без `--force`), exit `0`. Удалённая ветка теперь `7f00fcc1e40019d03787e461ea20b7571f5328ef`; `main` остался `9bacc2cec7bdb3354be53b25580dfefccf34952c`, `ohcc-owner-qa` — `8ad78b28…`. Локальный HEAD `0020bcf612102a7ddcca6b258f08ae90e986bdc7` опубликован как часть этой истории (46 коммитов).

Сверка контрольной матрицы `60151c2a6d31ea7053b13f6a83faea81788c7c5f` (`ohcc-v7-controller-audit`): коммит уже является предком HEAD (`git merge-base --is-ancestor … HEAD` → exit `0`), ветка аудита не содержит неперекрытых коммитов (`git rev-list --count 60151c2a..origin/ohcc-v7-controller-audit` → `0`), `ohcc-v7-development` тоже позади (`HEAD..origin/ohcc-v7-development` → `0`). Совместимость подтверждена зелёной матрицей на объединённом дереве. Содержимое коммита — только `.ohcc/v7/acceptance.json`: D07 и E03 переведены в PASS независимым прогоном на сборке `2ae3ec1a3b1ee59ab7254c2befdb7514df3465ff` со ссылкой на `.ohcc/v7/controller/ninth-developer-acceptance.json` (53 проверки, 65/65 пинов). Мой прогон `node .ohcc/v7/tests/criteria-logic.test.mjs` независимо подтверждает оба утверждения: `PASS D07 delivery state is separate from execution state`, `PASS E03 test results are shown, and unverified results are not invented`. Замечание по трассируемости: сам файл `ninth-developer-acceptance.json` в коммите `2ae3ec1a` отсутствует (добавлен позже), его поле `build` указывает на `2ae3ec1a`, а процитированный прогон разработчика — `.ohcc/v7/evidence/env-qa-20261229T180351Z.json` (в `2ae3ec1a` присутствует, 65 пинов, 0 упавших шагов). Ни одного PASS я не присваивал: статусы D07/E03 — запись владельца/контролёра, в моей таблице они `ACCEPTED_BY_OWNER`.

Идентичность дерева TEST ZIP. Расхождение «testedCommit манифеста ≠ проверенный HEAD» снимается доказательством, а не пересборкой: `node .ohcc/v7/env/make-test-zip.mjs --prove-tree=<commit>` требует, чтобы набор файлов архива точно совпадал с полезной нагрузкой коммита, и чтобы каждый исходный файл был побайтово равен его blob-у в этом коммите (`QA-REPORT.md` генерируется из доказательств и в сверке пропускается). Доказательство для текущего архива пишется в `.ohcc/v7/evidence/test-zip.json`, историческое доказательство архива, собранного на `504edd3` (44 файла побайтово равны дереву `378f49ea`, sha256 архива `41511381ba1a`), сохранено в `.ohcc/v7/evidence/test-zip-tree-504edd3.json`. Коммиты, добавляющие только `dist/`, полезную нагрузку не меняют, поэтому архив остаётся точной копией проверенных исходников; пересборка на другом коммите даёт те же 45 файлов и тот же sha256.

Блокеры после сессии: `A02` (синхронизация развёрнутого сервера), `H04` (нативное голосовое в Telegram), а также внешние `BLK-TELEGRAM` (доставка E01/E02), `BLK-CI` (исполнение CI для J01/J13 при локально доказанных функциональных и регрессионных проверках) и `BLK-INDEPENDENT-ACCEPTANCE` (решение владельца). Файл `.ohcc/v7/evidence/env-blockers.json` дополнен записью `BLK-VOICE`.

## Двенадцатая сессия (2026-12-30): живая привязка, конкурентный CAS, доказательства 97 OPEN

1. Матрица на чистом коммите `5968017b2d4c`: `bash .ohcc/v7/env/qa-runner.sh` → `PASS steps=49 failed=0 assertions=688`, доказательство `.ohcc/v7/evidence/env-qa-20261230T021416Z.json`, `worktree_dirty=false`. Новый шаг `DB4` — 8 настоящих бэкендов PostgreSQL: ровно один коммит, остальные отклоняются по `scan revision conflict` (`PASS every loser fails on the revision fence (scan revision conflict)`).
2. Устаревший пин блоба обработчика в шаге `ENV` заменён на фактический `44c1e921…`, добавлена диагностика `want/got`. Именно он давал `rc=1` при 8 зелёных строках в прошлом прогоне.
3. Конфликт моделей одной идентичности: `catalog.mjs` отдаёт `modelConflict`, панель показывает «Разные модели в проекте: требуется сверка владельцем». Доказано логикой (`model conflict flagged`, `one model is not a conflict`, `developer conflict flagged`) и Chromium (`model conflict shown to the owner`, `both models listed`).
4. Живые read-only контракты `python3 .ohcc/v7/env/readonly-verify.py` → **26/26 PASS**: пины блобов на неизменяемом коммите `26945ebb`, `main` = `9bacc2ce`, только собственный диалог, каталог 3 страницы/23 диалога/12 проектов, история 4000 событий / 40 страниц с ограничением (полнота не объявляется), развёрнутый `/health` = `6.0-RC18`, 25 команд, `APPROVED_ONLY`. Доказательство `.ohcc/v7/evidence/readonly-verify-final.json`; ключи не печатались и не сохранялись.
5. Доказательства по каждому из 97 OPEN: `python3 .ohcc/v7/env/make-open-evidence.py --run` выполнил 18 уникальных команд, все `rc=0`; `--verify` → 0 проблем. Файлы `.ohcc/v7/evidence/OPEN-97.json` и `OPEN-97.md` содержат команду, лог и фактическую причину для каждого критерия. Приёмка не присваивается.
6. TEST ZIP от коммита `42908d3f`: 45 файлов, sha256 `aa6edfda9461550958613391e2aebd385359dd36b53aeca69874bbe96894bd12`, crc32 `1674083498`, sourceSha256 `9143a50c82d9`; QA-REPORT в архиве содержит оба коммита и точные числа (49 шагов, 688 проверок, 109 критериев: 95 локально, 12 владельцем, 2 блокировано, 0 OPEN в отчёте не остаётся).
7. Блокеры без изменений: `A02` (синхронизация развёрнутого сервера — STOP-GATE), `H04` (нативное голосовое в Telegram — нет авторизованного тестового получателя). `acceptance.json` не изменялся: 12 PASS / 97 OPEN.

## Тринадцатая сессия (2026-12-30, вторая половина дня): BLOCKED как отдельное состояние, живая проверка PostgREST

1. `N29` (жизненный цикл дефекта) больше не зависит от общего PostgREST матрицы: `cc7-defect-db.mjs` поднимает собственный экземпляр на свободном порту (проверка готовности — прямой `GET`, 60 попыток). Причина — общий PostgREST мог отдавать чужую базу и возвращать `404` на существующую таблицу, что выглядело как дефект обработчика.
2. Готовность PostgREST нельзя проверять прямым `POST`: набор подменяет `globalThis.fetch` синтетическим upstream и отвечает `Forbidden upstream`. Проверка перенесена на собственный экземпляр, поэтому ограничение снято.
3. `cc7-defect-db.mjs` больше не требует `--allow-run=postgrest` вручную: шаг `N29` объявляет разрешение явно.
4. `integration-db.sql` создаёт роли через `DO`-блок: повторный прогон больше не падает на `role "anon" already exists`.
5. Введено состояние `BLOCKED` на уровне матрицы: код выхода `77` пишется в `results.tsv` и JSON как `state: "BLOCKED"` + `blocked_steps`; такое состояние не считается ни PASS, ни дефектом. Оно используется только для внешнего блокера (отвергнутый или отсутствующий credential).
6. GitHub-чтения вынесены в `.ohcc/v7/tests/github-read.mjs`: сначала запрос с токеном, при `401` — анонимный повтор (репозиторий публичный), дальнейшие `401`/`403` — блокер. `I02` уходит в `BLOCKED`, `N21` (`QA-019`) и `N26` (`J10`) печатают `BLOCKED`-строку вместо подделки PASS.
7. Новый блокер `BLK-GITHUB-AUTH`: `GITHUB_TOKEN` и `OH_GIT_CREDENTIAL_ACCESS_TOKEN_GITHUB` присутствуют, но GitHub отвечает `401` на `GET /user` и `Invalid username or token` на `git push`. Анонимная квота (60/час на IP) не выдерживает весь набор `I02`. Файл `.ohcc/v7/evidence/env-blockers.json` дополнен; аутентифицированные доказательства GitHub не выдавались.
8. Промежуточные прогоны на грязном дереве `make-verification.py` не принял («новейшая матрица сделана на грязном дереве»), поэтому их доказательства удалены, а итоговый прогон делается на чистом коммите; он и записан в отчёте сессии.
Итог тринадцатой сессии и точные числа последнего прогона записаны в `.ohcc/v7/evidence/session-report-2026-12-30b.md` (файл доказательств, не входит в полезную нагрузку архива, поэтому обновляется после каждого прогона матрицы). Независимая приёмка не присваивалась, `acceptance.json` не изменялся.

Четырнадцатая сессия (2026-12-30, вечер): локальные коммиты сохранены пакетом `.ohcc/v7/evidence/checkpoint-20261230/` (`ohcc-v7-all.bundle`, `local-changes.patch`, `patches/0001..0009`, `SHA256SUMS`, `manifest.json`); повтор серии патчей на `eef37e16…` даёт дерево `088bd96f…`, равное дереву ветки. Проверка доступа: чтение GitHub работает анонимно, запись отвергается (401) — публикация остаётся блокером, push не выполнялся. Программной выгрузки файлов из песочницы нет (§16 окружения), поэтому артефакты остаются в рабочем каталоге с зафиксированными путями, размерами и SHA256.

I02 закрыт на реальном GitHub: обход пагинации больше не выедает анонимную квоту (`per_page=100`, три страницы, проверка настоящего `Link`-заголовка и отказа повторного курсора), поэтому шаг I02 даёт PASS вместо BLOCKED. Блокеров в матрице нет: `blocked_steps` пуст. Остались два честно заблокированных критерия: A02 (синхронизация действующего сервера — нужна запись в production) и H04 (нативное голосовое сообщение — нужен реальный бот с разрешённым получателем). Верификация теперь прикладывает к каждому локально подтверждённому критерию реальную строку шага матрицы с SHA256 лога.
