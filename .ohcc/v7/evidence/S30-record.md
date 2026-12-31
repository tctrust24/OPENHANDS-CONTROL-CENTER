# S30 record

Recorded 2026-12-31 on `cc7-integration`. Acceptance stays with the owner.

## 1. make-direct-matrix defect, fixed fail-closed

The S29 version trusted `--from-logs` and counted a `PASS <ID>` line even when the suite had
exited non-zero. Now every suite run writes `<suite>.meta.json` beside `<suite>.log` with
`command`, `rc`, `head`, `tree`, `startedAt`, `finishedAt`, `logSha256`. A line counts only
when all of these hold:

1. `meta.command` equals the command recorded for the criterion,
2. `meta.rc === 0`,
3. `sha256(log bytes)` equals `meta.logSha256`,
4. `meta.tree` equals the current `HEAD^{tree}`.

Anything else is listed in `invalid[]`, its `PASS` lines are ignored, and the process exits 1
when `invalid[]` or `missing[]` is non-empty. `--from-logs` re-validates the same four points
from disk instead of assuming success.

Negative coverage: `node .ohcc/v7/tests/direct-matrix-failclosed.test.mjs` -> `{"cases":11,"failed":0}`.
The cases are: honest run counts; suite exiting 1 is ignored and named; no PASS line reports
the criterion missing; appended bytes break the log SHA; `rc: 1` meta is refused; a foreign
tree is refused; a swapped command is refused; a log without meta is refused.

Re-run of the 17 suites with the fixed script:
`{"criteria":82,"withDirectPass":82,"invalid":0,"missing":[]}`,
artifacts `.ohcc/v7/evidence/s30-direct-matrix/S30-DIRECT-MATRIX.{json,tsv}` plus one log and
one meta file per suite.

## 2. I02, split into two separate facts

- Logical PASS: the authorization logic is proven. `env -u GITHUB_TOKEN node
  .ohcc/v7/tests/cc7-gap-criteria.test.mjs` printed `PASS J10-github GitHub answers for real`
  and exited 0 with 12 checks; the negative probes in `I02.log` show `401` for `no-initData`
  and for `forged` tokens with the owner session still accepted (`PASS A05`, `PASS A08`).
- External HTTP 401: with the stored `GITHUB_TOKEN` in the environment the same read returns
  `401`. The token is stale. No bypass, no header forgery, no key change was made.

The QA runner keeps reporting `BLOCKED I02` because it runs with that token. That is a
credential fault on the owner side, not a product defect.

## 3. A02 and H04

Still blocked, unchanged: `A02` needs `SUPABASE_SERVICE_ROLE_KEY` and a deployed project,
`H04` needs a real voice message. Neither exists in this sandbox and neither is faked.

## 4. User-space bundle for the controller

`make-userspace-bundle.sh` packs the already installed free tools so they run from a prefix
without apt, without a system install and without the Playwright CDN:

- PostgreSQL 17.12 (`postgresql-17=17.12-0+deb13u1`), Chromium 156.0.8078.129
  (`chromium-sandbox=156.0.8078.129-1~deb13u1`), Playwright 1.66.1 `playwright-core`,
  `chrome-headless-shell-linux64`, `ffmpeg-1013`, plus the non-glibc shared libraries they
  need (glibc, ld-linux, libm, libpthread stay on the host on purpose).
- `VERSIONS.txt` records the dpkg versions and the `--version` output, `LICENSES/` holds the
  Debian copyright files, `SHA256SUMS` and `MANIFEST.json` cover every file, symlinks are
  recorded as links, never followed.
- No credentials, no database cluster, no `pgdata`: only binaries, licences and hashes.

Verified in a clean directory (`/tmp/bundle-verify`, fresh extraction of the archive):

| check | result |
| --- | --- |
| `postgres --version` | `PostgreSQL 17.12 (Debian 17.12-0+deb13u1)` |
| `run-postgres.sh <datadir> 55444` then `select current_setting('server_version')` | `17.12 (Debian 17.12-0+deb13u1)` |
| `pg_ctl stop` | `server stopped` |
| `run-chromium.sh --version` | `Chromium 156.0.8078.129` |
| `run-chromium.sh --headless --screenshot` | PNG 3437 bytes, `sha256 bf1f9305e7941577e77752a142718785d352d84c36c90853a42d39532652d911` |
| `playwright-core` launching `chrome-headless-shell` | `pw_text=playwright bundle ok` |
