# S28 publication record

Recorded 2026-12-31. Acceptance is not claimed here; the owner decides.

## Exact state

- HEAD `bb220366cfb4b42185216e1156c9ec083e0bc8ba`, tree `8e922a560ebdf0c6f2241df0b17cec068486dfc2`,
  branch `cc7-integration`, clean worktree.

## Credentials, checked read-only

- `GIT_TERMINAL_PROMPT=0 timeout 60 git push --dry-run origin cc7-integration` answered
  `remote: Invalid username or token. Password authentication is not supported for Git operations.`
  and `fatal: Authentication failed`. It returned at once instead of hanging, so the earlier
  hang was the credential prompt, not the network.
- `curl -H "Authorization: Bearer $GITHUB_TOKEN" https://api.github.com/user` answered `HTTP/2 401`.
- `git ls-remote` still works: read access exists, write access does not. No key was printed,
  replaced or created.

## Delivered instead of a push

`/workspace/transfer/CC7-S28/`:

- `CC7-S28-SOURCE-bb22036.tar.gz` - `git archive` of every tracked file at HEAD
- `CC7-S28-MINIMAL.patch` - `git diff --binary 1c12c989ef456a474f9c26e469ceea11fa4dad72 HEAD`,
  1469 files, binary blobs included
- `CC7-S28-EVIDENCE.tgz` - TEST archive, QA matrix, verification table, acceptance table
- `SHA256SUMS.json` - SHA256 and CRC32 for each file

## Reproduction checks

- Source archive: unpacked into an empty directory, `git init`, `git add -A`, `git write-tree`
  gave `8e922a560ebdf0c6f2241df0b17cec068486dfc2` with 3842 files; `panel-parity.test.mjs`
  (14 cases) and `monitor-readiness-api.test.mjs` (7 controller checks) passed there.
- Minimal patch: `git apply --binary --index` onto a clone checked out at
  `1c12c989ef456a474f9c26e469ceea11fa4dad72`; `git write-tree` again gave
  `8e922a560ebdf0c6f2241df0b17cec068486dfc2`, 3842 files.
- Environment: the sandbox lost the apt-installed packages between sessions, and
  `.ohcc/v7/env/bootstrap.sh` restored them from pinned versions and checksums -
  Chromium 156.0.8078.129, PostgreSQL 17.12, PostgREST 12.2.3, Deno 2.9.10, Node v24.22.3,
  Playwright 1.66.1 - with a real render-and-click smoke test
  (`sha256 3f07aadb1781303ec5669f53994498ee8b5b88e90a4b172b9ffdca52212ed172`).

## QA at this commit

`bash .ohcc/v7/env/qa-runner.sh` -> `PASS steps=68 failed=0 blocked=1 assertions=931`,
evidence `.ohcc/v7/evidence/env-qa-20261231T164019Z.json`. The blocked step is I02: GitHub
answered `401` on the commit read. `make-verification.py` reported
`{"criteria":109,"counts":{"ACCEPTED_BY_OWNER":25,"BLOCKED":2,"VERIFIED_LOCALLY":82},"failedTests":[]}`.

The two blocked criteria are `A02` and `H04`, both environment limits rather than product
defects: `A02` needs `SUPABASE_SERVICE_ROLE_KEY` and a deployed project, `H04` needs a real
voice message, and neither credential nor device exists in this sandbox.
