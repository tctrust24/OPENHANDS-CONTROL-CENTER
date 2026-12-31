# S29 record

Recorded 2026-12-31 on `cc7-integration`. Acceptance stays with the owner.

## S28 record corrected

`S28-publication.md` used to print one commit and two file counts. It now separates three
rows: the matrix commit `bb22036` (tree `8e922a5`, 3842 files), the delivered archive commit
`a6da77c` (tree `00bea40`, 3918 files) and the source payload without `.ohcc/v7/evidence`
(tree `d9de9ee`, 415 files). The archive names carry the commit they were cut from.

## The 25 criteria that showed no direct line

They were not missing evidence; five Chromium suites could not start without
`NODE_PATH=/workspace/.ohcc-env/nodeqa/node_modules` and `CHROMIUM_PATH=/usr/lib/chromium/chromium`,
so every criterion whose only direct line lived in those suites lost it.

`node .ohcc/v7/env/make-direct-matrix.mjs` runs all 17 suites recorded in
`developer-verification.json`, keeps each log, and maps every `VERIFIED_LOCALLY` criterion to
the exact `PASS <ID>` line. Result at `a6da77c`:
`{"criteria":82,"withDirectPass":82,"missing":[]}`,
artifacts `.ohcc/v7/evidence/s29-direct-matrix/S29-DIRECT-MATRIX.{json,tsv}` plus the logs.
Run it with `--from-logs <dir>` to re-derive the map from logs alone, without executing tests.

Fifteen criteria depend only on the five browser suites: `B07, F04, F05, J01, J02, J03, J04,
J05, J07, J08, J09, J11, J12, J13, J14`. Fifty of the 82 also carry a negative line from a
`defects-*` or `criteria-kinds` suite.

## I02: the 401 is the stale token, not the network

- `curl` without any credential returned `200` for
  `/repos/tctrust24/OPENHANDS-CONTROL-CENTER/commits/eef37e1...`, with `rate_limit` showing
  47 of 60 left.
- `cc7-gap-criteria.test.mjs` reads `process.env.GITHUB_TOKEN` and sends it, so the invalid
  stored token produced `401`. With the variable unset for that run only:
  `env -u GITHUB_TOKEN node .ohcc/v7/tests/cc7-gap-criteria.test.mjs` printed
  `PASS J10-github GitHub answers for real` and exited 0 with 12 checks.
- No key was read, printed, replaced or created. The QA runner still reports I02 BLOCKED
  because it runs with the stored token; that is a credential fault on the owner side.

## QA at this commit

`bash .ohcc/v7/env/qa-runner.sh` -> `PASS steps=68 failed=0 blocked=1 assertions=931`,
evidence `.ohcc/v7/evidence/env-qa-20261231T171204Z.json`. The blocked step is I02 as above.
`A02` and `H04` remain blocked: they need a deployed project with
`SUPABASE_SERVICE_ROLE_KEY`, and a real voice message.
