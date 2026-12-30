# OHCC 7.0 — engineering environment (phase ENV)

Dedicated, disposable, zero-cost environment for `ohcc-v7-development`.
Everything here runs inside one sandbox: loopback services, synthetic credentials, no
production endpoint, no paid resource, no other repository.

Files:

| file | purpose |
| --- | --- |
| `environment-lock.json` | machine-readable pins: versions, URLs, sha256, apt snapshot, ports |
| `bootstrap.sh` | idempotent install + smoke test of the pinned environment |
| `qa-runner.sh` | runs the recorded P01–P04 regression matrix and writes evidence JSON |
| `package.json`, `package-lock.json` | pinned npm dependencies (`playwright` 1.66.1) |

## 1. What the sandbox already provides

Measured on this runtime (Debian GNU/Linux 13 trixie, 4 vCPU, 15 GiB RAM, 50 GiB free):

| tool | version | note |
| --- | --- | --- |
| Chromium | 156.0.8078.129 | pre-installed at `/usr/lib/chromium/chromium` |
| Node.js / npm | 24.22.3 / 12.2.2 | pre-installed |
| Python | 3.13.15 | pre-installed |
| Git | 2.47.3 | pre-installed |
| jq | 1.7 | pre-installed |
| apt mirror | `snapshot.debian.org` at `20261207T000000Z` | already pinned in the image |

Missing and installed by `bootstrap.sh`: `chromium-sandbox`, `postgresql-17`,
`postgresql-client-17`, `unzip`, `sqlite3`, Deno, PostgREST, Playwright and its browser build.

## 2. Install

```bash
bash .ohcc/v7/env/bootstrap.sh          # idempotent, ~5 s when caches exist
```

Pinned versions (all free, all inside this sandbox):

| component | pin | source | integrity |
| --- | --- | --- | --- |
| chromium-sandbox | 156.0.8078.129-1~deb13u1 | Debian snapshot | apt signature |
| postgresql-17 / client-17 | 17.12-0+deb13u1 | Debian snapshot | apt signature |
| unzip / sqlite3 | 6.0-29+deb13u1 / 3.46.1-7+deb13u2 | Debian snapshot | apt signature |
| Deno | 2.9.10 | GitHub release | sha256 `8ce63c…2b63`, equals the vendor-published `.sha256sum` |
| PostgREST | 12.2.3 | GitHub release (static x64) | sha256 `9f7126…527c`, observed first download; the vendor publishes no checksum asset |
| Playwright | 1.66.1 | npm lockfile | `integrity` in `package-lock.json` |
| Playwright Chromium | build 1260 (Chrome 161.0.8219.4) | Playwright CDN | verified by Playwright installer |

`chromium-sandbox` is the reason Chromium starts at all here: the sandbox kernel has no
unprivileged user namespaces, so the setuid sandbox helper is required.

Two Chromium builds are used on purpose:

* system Chromium 156.0.8078.129 via `CHROMIUM_PATH` (`catalog-browser.test.mjs`) and via the
  Playwright MCP `chrome` channel;
* Playwright's own build 1260 for tests that call `chromium.launch()` without
  `executablePath` (`integration-browser.test.mjs`, `rollback-browser.test.mjs`).

## 3. Runtime layout

```
$HOME/.ohcc-env/
├── bin/{deno,postgrest}      pinned binaries
├── nodeqa/node_modules       playwright 1.66.1 (npm ci from the committed lockfile)
├── browsers/                 playwright chromium-1260 + headless shell
├── pgdata/                   disposable PostgreSQL 17 cluster, trust auth, 127.0.0.1:55432
├── downloads/                verified archives (sha256 checked before use)
├── logs/                     apt, npm, postgres, chromium smoke screenshot
├── versions.txt              observed versions
└── bootstrap-stamp.json      machine-readable result of the last bootstrap
```

Ports used, loopback only: `55432` PostgreSQL, `3000` PostgREST, `8000` Deno edge function
(spawned by the QA tests), `8099` static smoke page.

## 4. Playwright MCP and Chromium verification

The MCP server is configured for the `chrome` channel at `/opt/google/chrome/chrome`, which
did not exist. Two real problems were found and fixed:

1. `/opt/google/chrome/chrome` missing → `bootstrap.sh` creates a symlink to the system
   Chromium (no paid download).
2. `Chromium sandboxing failed! No usable sandbox` → fixed by the pinned `chromium-sandbox`
   package; the setuid helper `/usr/lib/chromium/chrome-sandbox` is required because the
   kernel denies unprivileged user namespaces.

After both fixes the MCP drove a real local page: `navigate` → `click` → DOM assertion →
viewport screenshot (1280×720 PNG, sha256 `d4c0750a…ea44`, kept as
`.ohcc/v7/evidence/env-mcp-chromium-smoke.png`). The single console error reported by the MCP
was `GET /favicon.ico 404` from the throw-away smoke page, not a product defect.

## 5. GitHub reads

`.ohcc/v7/tests/github-read.mjs` is the single entry point for GitHub reads: the first request
carries the sandbox token, an explicit `401` is retried anonymously (the repository is public),
and `401`/`403` afterwards is treated as an external blocker (`BLOCKED`, exit `77`). A rejected
credential therefore never turns the public repository into an outage and never fabricates a pass:
`blocked_steps` grows and `.ohcc/v7/evidence/env-blockers.json` carries the reason.

## 6. Running QA

```bash
bash .ohcc/v7/env/qa-runner.sh <stamp>
```

It writes `.ohcc/v7/evidence/env-qa-<stamp>.json`, a per-step log directory and returns
`0` only when every step exits `0`. Exit `77` is reserved for an external blocker the sandbox
cannot clear (a missing or rejected credential): the step is recorded with
`state: "BLOCKED"`, counted in `blocked_steps`, and never counted as a pass or as a defect.
Steps:

| id | what it proves |
| --- | --- |
| ENV | pinned versions present, pinned source blobs unchanged (`921c6bd0` candidate handler, `bc420c3e` RC18 baseline, `7cf6148e`) |
| N01 | RC18 extracted unit regression, 11 cases |
| N02 | isolated handler checks RC18/candidate/catalog/restore, 45 checks |
| N03 | P02 catalog projection, 22 cases |
| N04 | P03/P04 monitor and readiness API, 14 checks |
| N05 | P04 readiness fixtures, 15 cases |
| DB1 | real PostgreSQL 17: staging SQL P02–P04 with transactional self-assertions and privilege guards |
| D01 | native Deno 2.9.10 typecheck of the candidate function |
| I01 | native Deno + real PostgREST: P03/P04 REST persistence 10 checks **plus** Chromium UI 6 checks |
| B01 | Chromium UI catalog, 8 checks, intercepted REST |
| R01 | legacy monitoring DDL (cron call stripped), real backup and restore, staging SQL applied |
| R02 | native Deno candidate lifecycle, then exact RC18 backend + pinned RC8 frontend restore, RC18 health, no duplicate report |
| N08 | queue SENDING fencing units, 22 cases |
| N09 | OHCC version manifest format, 12 cases |
| B02 | Chromium owner reconciliation dialog, 9 checks, intercepted REST |
| CN0 | dedicated disposable `ohcc_ctrl` database for the controller run |
| CN1 | independent controller acceptance: 7 real PostgREST cases + 5 Chromium cases |

Assertion counts in the JSON are normalised from the test output (`PASS`, `CONTROLLER PASS`
and `FENCE PASS` lines, `N PASS` summaries, `{"ok":true}` arrays, `[name, true]` arrays).

`CN1` runs the controller artifacts in `.ohcc/v7/controller/` natively: `controller-native.mjs`
serves the real handler on `127.0.0.1:8000`, proxies `ohcc_v7_*` to PostgREST on `127.0.0.1:3000`
against `ohcc_ctrl`, and drives `controller-browser.mjs` in Chromium. It is the last step because
`CN0` clears every QA database before dropping the cluster-global roles.

The full matrix currently reports 21 steps, 346 assertions, 0 failed.

## 7. Isolation and safety rules encoded in the scripts

* Only `127.0.0.1` services; the Deno tests run with `--allow-net=127.0.0.1:3000,127.0.0.1:8000`.
* PostgreSQL is a disposable cluster under `$PREFIX/pgdata`, trust auth, never the system cluster.
* No production credential is read or written; the tests use synthetic tokens
  (`synthetic-bot`, `synthetic-oh`, `synthetic-db`) and synthetic upstreams.
* `supabase/ohcc-stop-notifications.sql` is truncated before `select cron.schedule(` so no
  scheduled job and no `net.http_post` can ever be created by QA.
* Nothing is deployed; `OHCC_WRITE_DISABLED=true` in the handler tests keeps writes local.
* The environment is rebuilt from `bootstrap.sh`; nothing relies on unreproducible manual steps.

## 8. Known limits

* Deno refuses to spawn a child process while `LD_LIBRARY_PATH` is present in its own
  environment (`NotCapable: … LD_LIBRARY_PATH`). The sandbox image exports it, so the runner
  unsets it for the Deno steps. This is an environment quirk, not a product issue.
* PostgREST ships no published checksum, so its pin is a locally observed hash.
* The deploy path guard in `rollback-native.mjs` (`/tmp/ohcc-rollback.*`) is kept; the runner
  creates that directory instead of relaxing the test.
* These runs prove local technical behaviour only. They do not prove live provider identity,
  real Telegram delivery, deployed rollback or owner acceptance.

## 9. Clean-directory restoration test

Restoration was rehearsed from a clean local clone of the committed branch, with a fresh
prefix and a second PostgreSQL port, so nothing from the working sandbox could be reused:

```bash
git clone --branch ohcc-v7-development <repo> /tmp/ohcc-clean/repo
cd /tmp/ohcc-clean/repo                       # commit 4b972b334ed5585625964fcd6394307734660306
OHCC_ENV_PREFIX=/tmp/ohcc-clean/env OHCC_PG_PORT=55433 bash .ohcc/v7/env/bootstrap.sh
OHCC_ENV_PREFIX=/tmp/ohcc-clean/env OHCC_PG_PORT=55433 bash .ohcc/v7/env/qa-runner.sh clean-restore
```

Results: bootstrap exit `0` (15 PASS, 0 FAIL: Deno and PostgREST re-downloaded and
sha256-verified, `npm ci` from the lockfile, Playwright Chromium build 1260 downloaded,
new cluster initialised on `55433`, Chromium smoke rendered and captured). QA runner exit
`0`: 12 steps, 0 failed, 158 assertions. The bootstrap smoke screenshot reproduced the same
sha256 (`3f07aadb…d172`) as the first run, so the render is deterministic.

Evidence: `.ohcc/v7/evidence/env-clean-restore-bootstrap.log`,
`.ohcc/v7/evidence/env-clean-restore-runner.log`,
`.ohcc/v7/evidence/env-qa-clean-restore.json` (+ per-step logs).

Bootstrap is idempotent: a second run on the same prefix exits `0` with 15 PASS and does not
re-download or re-initialise anything.

### 8a. Restoration re-run on the current branch head

Rehearsed again from a clean clone of `ohcc-v7-development` at commit
`4d5ba5b685fe762b9b4ea28d3f9a2dabf26665df`:

```bash
git clone --branch ohcc-v7-development <repo> /tmp/ohcc-clean2/repo
OHCC_ENV_PREFIX=/tmp/ohcc-clean2/env OHCC_PG_PORT=55433 bash .ohcc/v7/env/bootstrap.sh
OHCC_ENV_PREFIX=/tmp/ohcc-clean2/env OHCC_PG_PORT=55433 bash .ohcc/v7/env/qa-runner.sh clean-restore
```

Bootstrap exit `0`, 17 PASS, 0 FAIL, stamp `chromium 156.0.8078.129`, `deno 2.9.10`,
`postgrest 12.2.3`, `node 24.22.3`, `playwright 1.66.1`, `postgresql 17.12`,
`playwright_chromium chromium-1260`, `postgres_port 55433`; the Chromium smoke screenshot
reproduced `sha256 3f07aadb…d172` again, so the render is deterministic across prefixes.
The QA runner on the fresh prefix and the second PostgreSQL port exited `0` with
51 steps, 0 failed and 790 assertions.

The first attempt on that prefix failed step I02 because the suite had pinned PostgreSQL
port `55432`; the port now comes from `PGPORT` and the database from `OHCC_QA_DB`
(commit `4d5ba5b`). That is exactly what the clean-directory test is for.

Logs of the run: `/tmp/ohcc-clean2/bootstrap.log`, `/tmp/ohcc-clean2/runner2.log`
(sandbox-local, disposable), matrix copy committed as
`.ohcc/v7/evidence/env-qa-clean-restore-4d5ba5b.json`.

## 10. Read-only GitHub and provider verification

```bash
GITHUB_TOKEN=… OPENHANDS_API_KEY=… python3 .ohcc/v7/env/readonly-verify.py \
  .ohcc/v7/evidence/env-readonly-verify.json
```

Contract v2 (fail-closed, 24 checks): every request is GET; the conversation walk keeps the same
`limit` on every page and stops only when the provider returns no `next_page_id` inside the
10-page bound; a repeated or non-advancing cursor and any duplicate conversation id fail the run;
event history is read **only** from this session's own conversation (`/var/openhands/conversations`
must contain exactly one id), with `sort_order=TIMESTAMP_DESC` kept identical on every page,
non-empty distinct event ids, non-increasing timestamps, and a 40-page / 100-per-page bound.
Nothing but counts, field names, status codes and hashes is written: no repository names, no
titles, no event bodies, no cursors, no keys.

Adapter validation (`adapter-check.mjs`) feeds the real pages and the real event ids through the
candidate modules: `projectCatalog` receives the identity projection and must emit each session
once, `discoverCatalog` must replay the real cursors to the same catalog, and
`reconcileEvents` must accept the real events, accept nothing on replay and flag a conflicting
duplicate. Three synthetic fail-closed cases (repeated cursor, page limit, malformed page) must
throw. Deployed configuration is compared through the single public `GET /health` of the
Telegram Supabase function: `version` and `commands` must equal the repository `VERSION` and
`COMMANDS` registry, and the policy must stay `APPROVED_ONLY`.

Status on 2026-12-30: **24 checks, 0 fail** (`.ohcc/v7/evidence/env-readonly-verify.json`).
The earlier "HTTP 401" run was a mistake in the invocation, not in the provider: the sandbox injects
`OPENHANDS_API_KEY` only when the command text names it, and that run started the script without the
variable. With the key in the process environment `/users/me`, `/app-conversations/search` and
`/conversation/{id}/events/search` answer 200: 23 sessions over 3 pages, 4000 events over 40 pages,
no duplicated id, a poisoned duplicate is refused by reconcileEvents. The false blocker
`BLK-OH-CLOUD-401` was deleted from `env-blockers.json`; read-only GETs remain the only provider calls.

Read-only GETs only. 24 checks pass: branch heads, five pinned git blob hashes on GitHub
(`a4e59e79…` candidate handler, `bc420c3e…` RC18 baseline, `7cf6148e…`, `0df9fc61…`, `d68933d2…`), `main` still at
`9bacc2cc…`, and the live provider contract — `items` + `next_page_id` on
`/app-conversations/search` and `/conversation/{id}/events/search`, pagination advancing
without overlap, identity fields (`id`, `selected_repository`, `selected_branch`,
`execution_status`, `sandbox_status`) present. No token, title or event payload is stored.

## 11. Targeted P03/P04 checks (no bootstrap, no full matrix)

```bash
bash .ohcc/v7/env/targeted-checks.sh <stamp>     # 7 steps, exit 0
```

Runs only the code paths changed in the current step and writes
`.ohcc/v7/evidence/p03-p04-targeted-<stamp>.json` plus per-step logs. Current coverage:
full-source redaction (10 cases), stage/build/session binding and the bound report pipeline
(11), panel parity with Russian fixtures (9), real provider mapping units (12), the legacy
report projection regression (9), the RC18 handler regression (45 checks) and the Deno
typecheck of the changed tree.

Candidate modules added for P03/P04:

| module | purpose |
| --- | --- |
| `v7/redact.mjs` | keeps the whole developer answer, replaces 10 credential categories, returns per-category counts and a sha256 digest |
| `v7/reports.mjs` | one Russian field table feeds both the panel projection and the Telegram text, so they cannot drift |
| `v7/binding.mjs` | fail-closed binding of a report to one session, one approved stage and one build |
| `v7/report-pipeline.mjs` | `boundStopReport()` = preserved report + binding in one call |
| `v7/provider-map.mjs` | the single mapping from raw provider payloads to the candidate domain; used by the live read-only check, not a script-side copy |

`adapter-check.mjs` now feeds the **raw** provider items through `provider-map.mjs` and then
through the real adapters, so the live check exercises the same mapping the candidate uses.
The fixtures under `.ohcc/v7/tests/fixtures/` are synthetic and labelled as such.

## 12. Handler pins and the deployed baseline

The candidate handler `supabase/functions/openhands-control-center/index.ts` is pinned at
`a4e59e792f4949943524751ad23dd00d05b63f12` (the version that imports and calls
`boundStopReport`, `panelProjection`, `legacyVerification` and `mapConversationItem`). The
deployed function still runs the RC18 baseline `bc420c3ef84e94e7057ead99f6aae77c127f5082`
and reports `6.0-RC18` / 25 commands through `/health`; the two pins are intentionally
different and the difference is recorded in `STATUS.md` after every candidate change.

## 13. Registry, defect persistence and the real archive

`python3 .ohcc/v7/env/make-registry.py` writes `.ohcc/v7/evidence/CC7-109-REGISTRY.{json,md}`:
109 records, each with the owner status read from `acceptance.json` (never rewritten), the local
verdict, positive/negative/integration checks with suite, log path, log SHA256 and exit code, the
source files that mention the criterion or own its test, the commands and the artifacts. Current
counts: 12 owner-accepted, 95 verified locally, 2 blocked, 109 with all three kinds, 109 with a log.

Two runtime suites close gaps that were only domain logic before:

- `cc7-defect-db.mjs` (step N29) drives the handler over HTTP into the real PostgREST and real
  PostgreSQL: create, assign, fix, verify, include in a build, close, reopen; every state is read
  back with `psql`, and the database constraint refuses a row whose `state` disagrees with its
  payload. It found a real bug: `db()` parsed an empty body, but PostgREST answers a write with
  `Prefer: return=minimal` by `201` and no body, so every defect write would have failed with
  "Unexpected end of JSON input". The helper now returns `[]` for an empty answer.
- `cc7-testzip-download.mjs` (step N30) serves `dist/` over HTTP on the `/builds/<file>` route the
  panel advertises, downloads the archive, recomputes SHA256 and CRC32, unpacks it, compares every
  required file with the manifest, and proves with `git merge-base --is-ancestor` that the tested
  commit is in this history; a swapped file and a flipped byte are refused.

## 14. Checkpoint и передача локальных изменений

Неопубликованные коммиты страхуются пакетом `.ohcc/v7/evidence/checkpoint-<дата>/`:

```bash
git update-ref refs/backup/ohcc-v7-local-<sha> HEAD
git bundle create <dir>/ohcc-v7-all.bundle --all
git bundle verify <dir>/ohcc-v7-all.bundle
git format-patch --binary --full-index -o <dir>/patches origin/ohcc-v7-development..HEAD
git diff --binary --full-index origin/ohcc-v7-development..HEAD > <dir>/local-changes.patch
sha256sum <dir>/ohcc-v7-all.bundle <dir>/local-changes.patch <dir>/patches/*.patch > <dir>/SHA256SUMS
```

Проверка восстановления: `git clone <dir>/ohcc-v7-all.bundle /tmp/restore` даёт тот же HEAD, а
`git checkout <remote base> && git am --3way <dir>/patches/*.patch` даёт **тот же объект дерева**
(`git rev-parse HEAD^{tree}`). Так доказано, что пакет бинарно совместим, а не только текстово.
Перед упаковкой патчи проверяются на секреты (`ghp_`, `github_pat_`, `BEGIN … PRIVATE KEY`,
`eyJhbGciOi`, `service_role_key`) — совпадений быть не должно.

## 15. Состояние доступа GitHub (проверено 2026-12-30)

Чтение публичного репозитория работает анонимно: `GIT_TERMINAL_PROMPT=0 git -c credential.helper=
ls-remote https://github.com/tctrust24/OPENHANDS-CONTROL-CENTER.git` отвечает 200 и отдаёт refs.
Запись отвергается для всех доступных учётных данных: `git push` → `Invalid username or token`,
`gh auth status` → `401 Bad credentials` для `GITHUB_TOKEN`. Анонимный REST-лимит 60/час на IP:
`/rate_limit` показывал `remaining: 0` за 4.7 минуты до сброса. Вывод: публикация остаётся внешним
блокером, локальная разработка продолжается, force push не применяется.

## 16. Выгрузка артефактов из песочницы

Программной выгрузки файлов рабочего каталога нет: локальный agent-server не слушает
`127.0.0.1:8000`, runtime-host (`work-1-…prod-runtime…`) отвечает `502`, а Cloud API
(`/api/v1/...`) отдаёт только записи диалогов и траекторию, но не файлы рабочего каталога.
Поэтому пакет остаётся в рабочем каталоге и в git-артефактах (`dist/`, `evidence/checkpoint-*`),
а пути, размеры и SHA256 фиксируются в `manifest.json` и `SHA256SUMS`; внешних хостингов нет.
