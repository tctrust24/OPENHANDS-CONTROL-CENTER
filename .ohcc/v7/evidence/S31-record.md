# S31 record

Recorded 2026-12-31 on `cc7-integration`. Acceptance stays with the owner.

## 1. I02 diagnosed and closed

Cause: `ghHeaders()` in `http-github-integration.mjs` always sent
`Authorization: Bearer <token>`. With no token in the environment that is the header
`Authorization: Bearer ` (empty), and GitHub answers `401` for it. The anonymous retry was
guarded by `if (r.status === 401 && token)`, so an empty token never retried.

Proof, same commit read, three ways:

| request | status |
| --- | --- |
| anonymous (`curl`, no credential) | `200` |
| `Authorization: Bearer ` (empty) | `401` |
| `Authorization: Bearer` (no space) | `401` |

Fix: build the base headers first and add `Authorization` only when the token is non-empty.
No key was read, printed, replaced or created; nothing is bypassed - the read is a public
anonymous read, which is what GitHub allows.

Result: `PASS I02 real GitHub, real HTTP/PostgREST and real Chromium negative evidence (30 assertions, 14s)`.

## 2. Full regression on a clean tree

`bash .ohcc/v7/env/qa-runner.sh` -> `PASS steps=68 failed=0 blocked=0 assertions=953`,
evidence `.ohcc/v7/evidence/env-qa-20261231T180905Z.json` with `worktree_dirty: false`,
`result: PASS`. The earlier run at `env-qa-20261231T180401Z` was rejected for verification
because the worktree was dirty at start; it is kept only as history.

`make-verification.py` -> `{"criteria":109,"counts":{"ACCEPTED_BY_OWNER":25,"BLOCKED":2,"VERIFIED_LOCALLY":82},"failedTests":[]}`.

## 3. Provenance: full tree versus code tree

A commit that stores evidence changes its own tree, so a matrix run can never report the tree
of the commit that will hold its artifacts. The stable identity is the code tree: the tree of
a commit with `.ohcc/v7/evidence` removed.

```
bash .ohcc/v7/env/code-tree.sh <commit>      # prints code_tree=... files=...
```

| commit | what | full tree | code tree | files |
| --- | --- | --- | --- | --- |
| `ac8ef6c` | S30 matrix ran here | `9eeecd2…` | `3a95e148…` | 416 |
| `460fb40` | S30 delivered HEAD | `9a8a59d…` | `15573790…` | 418 |
| `7131556` | S31 matrix ran here | `5fbc1fe…` | `7fbe2406…` | 418 |

The S30 report quoted `9eeecd2` (full tree at the matrix commit) against `9a8a59d` (full tree
of the delivered commit). Both are correct; the difference is the evidence committed in
between, exactly 3 code files in the code tree diff:
`make-direct-matrix.mjs`, `make-userspace-bundle.sh`, `direct-matrix-failclosed.test.mjs`.

`make-direct-matrix.mjs` now records `codeTree` in every `<suite>.meta.json` and in the
summary, and treats a mismatch as `invalid` exactly like a wrong `rc`, a changed log SHA or a
swapped command. Reproduction is independent of the worktree: `code-tree.sh` reads the commit
object, never the working files.

## 4. Native QA logs and invocations

Every step, its exact command and its exit status are in
`.ohcc/v7/evidence/env-qa-20261231T180905Z/results.tsv` (`sid, rc, assertions, seconds,
description, command`), one log per step beside it. The 17-suite matrix has one log and one
meta file per suite in `.ohcc/v7/evidence/s31-direct-matrix/`, the meta holding `command`,
`rc`, `head`, `tree`, `codeTree`, `logSha256`, `startedAt`, `finishedAt`.

Matrix at `7131556`: `{"criteria":82,"withDirectPass":82,"invalid":0,"missing":[]}`.

## 5. User-space bundle and components

The single bundle is `311 MiB` (`userspace-bundle.tar.gz`, sha256 `833fbe7c…`). Four smaller
components are published beside it, each independently extractable:

| component | size | contents |
| --- | --- | --- |
| `postgres-17.12.tar.gz` | 22 213 942 | `usr/lib/postgresql`, `usr/share/postgresql`, `run-postgres.sh` |
| `chromium-156.0.8078.129.tar.gz` | 167 211 967 | `usr/lib/chromium`, `usr/share/chromium`, `run-chromium.sh` |
| `playwright-1.66.1.tar.gz` | 131 340 444 | `playwright-core`, `chrome-headless-shell-linux64`, `ffmpeg-1013`, `run-playwright.sh` |
| `shared-libs.tar.gz` | 4 274 643 | `lib/`, `usr/lib/x86_64-linux-gnu/` (needed by all three) |

Host requirement, measured with `objdump -T` on the shipped binaries:

| binary | highest glibc symbol | works on |
| --- | --- | --- |
| `postgres` | `GLIBC_2.38` | Debian 13, Ubuntu 24.04 or newer |
| `chromium` | `GLIBC_2.38` | Debian 13, Ubuntu 24.04 or newer |
| `chrome-headless-shell` | `GLIBC_2.25` | Ubuntu 18.04 or newer |

glibc itself is deliberately not bundled. Verified in clean directories: postgres
`17.12 (Debian 17.12-0+deb13u1)` initdb/start/select/stop, chromium
`Chromium 156.0.8078.129` plus a 1277-byte headless screenshot, playwright
`pw_component=playwright component ok`.

## 6. Remaining unresolved criteria

- `A02` - synchronising the deployed server with GitHub needs the production service
  credential and a deployment action, both outside the STOP-GATE.
- `H04` - a native Telegram voice message needs a real bot with an authorised test
  destination; the refusal path itself passes (`PASS H04 a native voice message is answered
  with a Russian refusal…`), the live message cannot be produced here.

No owner acceptance is claimed. 109/109 remains the owner's decision.
