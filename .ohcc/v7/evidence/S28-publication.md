# S28 publication record

Recorded 2026-12-31. Acceptance is not claimed here; the owner decides.

## Exact state, with the payload and the evidence HEAD kept apart

| what | commit | tree | files |
| --- | --- | --- | --- |
| QA run and verification table | `bb220366cfb4b42185216e1156c9ec083e0bc8ba` | `8e922a560ebdf0c6f2241df0b17cec068486dfc2` | 3842 |
| delivered archive and patch | `a6da77c97d3940ffb1170560c6721d78b31b3fef` | `00bea4077e851e14a18155f81554cb8c06b9c357` | 3918 |
| source payload only, no `.ohcc/v7/evidence` | `a6da77c` | `d9de9eef44397034b0f0789d9a9a26aa460cda5f` | 415 |

The matrix ran at `bb22036`. The S28 archives were cut one commit later, at `a6da77c`,
which adds only this record and the regenerated tables, so the archive holds 3918 files
rather than the 3842 files the matrix saw. The earlier wording mixed the two numbers.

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

- `CC7-S28-SOURCE-a6da77c.tar.gz` - `git archive` of every tracked file at `a6da77c`
- `CC7-S28-MINIMAL.patch` - `git diff --binary 1c12c989ef456a474f9c26e469ceea11fa4dad72 a6da77c`,
  1469 files, binary blobs included
- `CC7-S28-EVIDENCE.tgz` - TEST archive, QA matrix, verification table, acceptance table
- `SHA256SUMS.json` - SHA256 and CRC32 for each file

## Reproduction checks

- Source archive: unpacked into an empty directory, `git init`, `git add -A`, `git write-tree`
  gave `00bea4077e851e14a18155f81554cb8c06b9c357` with 3918 files; `panel-parity.test.mjs`
  (14 cases) and `monitor-readiness-api.test.mjs` (7 controller checks) passed there.
- Minimal patch: `git apply --binary --index` onto a clone checked out at
  `1c12c989ef456a474f9c26e469ceea11fa4dad72`; `git write-tree` again gave
  `00bea4077e851e14a18155f81554cb8c06b9c357`, 3918 files.
- Both checks were repeated on the files downloaded over HTTPS, byte for byte.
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
