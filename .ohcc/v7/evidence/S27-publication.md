# S27 publication record

Recorded 2026-12-31 by the engineering side. Acceptance is not claimed here.

## Ancestry of 3221b16367af4492dfadd079e73496c4e0bc5647

- The commit exists locally, its parent `9d64748` is present, and
  `git merge-base 3221b16 origin/cc7-owner-qa` prints nothing.
- `git rev-list 3221b16 | sort` and `git rev-list HEAD | sort` share 0 commits, so the
  history is a different root. It was not merged.
- Its payload is already here byte for byte: `.ohcc/v7/evidence/P01-rollback-colab.json`
  is blob `4c76694` and `.ohcc/v7/tests/rollback-qa.ipynb` is blob `a3c427f` in both
  trees, and `acceptance.json` already cites that evidence file.

## Publish attempt

`git push origin cc7-integration` returned `Password for 'https://ghu_...@github.com':`
and was stopped with exit 143 after the timeout. The stored credential is refused for
push, and changing credentials is outside this task, so the work is published as local
artifacts in `/workspace/transfer/CC7-DELTA-S27/`:

- `CC7-DELTA-S27.bundle` — `origin/cc7-owner-qa..cc7-integration`, `git bundle verify` says okay
- `CC7-DELTA-S27.patch` — the same range as format-patch output
- `CC7-MIRROR-S27.bundle` — `--all`, verifies okay in the source repository
- `CC7-DELTA-S27-evidence.tgz` — dist archive, QA matrix, verification table, acceptance
- `SHA256SUMS.json` — SHA256 and CRC32 for each file

The bundles cannot be cloned standalone because the source repository is shallow
(`git rev-parse --is-shallow-repository` prints true), so their prerequisite commits stop
at the shallow boundary. The patch applies on such a base only when the intermediate
blobs are present; on a shallow clone `git apply` refused it.

## Restoration test

A clean clone of the committed objects (`git clone . /tmp/restore-s27c`) reported HEAD
`98301eb642c51bb2303bd95da6bcfc63bff9e4b1`, the same tree, no modified files, and ran
`panel-parity.test.mjs` (14 cases) and `monitor-readiness-api.test.mjs` (7 controller
checks) green.
