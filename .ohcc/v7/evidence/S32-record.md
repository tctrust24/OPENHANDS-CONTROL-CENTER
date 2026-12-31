# S32 record

Started from `f725ed9`. No production write, no `main` change, no key, model or Actions change.

## Candidate identity

| item | value |
| --- | --- |
| candidate code tree (matrix + QA + ZIP) | `ecfa09fd…` (421 files) |
| delivered code tree | `9fde88b5…` |
| difference | `dist/` only: `ohcc-test.zip`, `manifest.json`, `SHA256SUMS.json` |
| TEST ZIP | `8d05858f…`, crc32 `3762223433`, 48 files, 214002 bytes |
| matrix | 82/82, invalid 0, missing [], at `63ce8c3` |
| QA | 69 steps, 0 failed, 0 blocked, 956 assertions, `env-qa-20261231T182315Z` |

The ZIP carries `Code tree: ecfa09fd…` in `QA-REPORT.md`, and `--verify` recomputes it against
the working tree; matrix, QA and ZIP are therefore bound to one and the same code tree.

## H04 — native voice

`voice-native-h04.test.mjs` encodes a genuine Ogg/Opus file (libsndfile via `soundfile`,
48000 Hz, 2 s, `16308` bytes, sha256 `a185564a…`), then sends it through the real local handler
as Telegram would: `PASS H04-native`, `PASS H04-native-mime`, `PASS H04-native-size`. No
download, no transcription, one Russian refusal per message. Telegram itself stays a recorded
stub, so `H04` remains `BLOCKED` on the live bot and the authorised destination.

## A02

`S32-A02-baseline-and-publication.md` records the production pin (`v44`, `114258` bytes,
`a113103a…`), the branch candidate (`163689` bytes, `8c17f545…`), three read-only comparison
commands, and the owner-only publication and rollback procedure. `A02` remains `BLOCKED` on the
production write.

## Acceptance

Developer evidence only. `109/109` is the controller's decision.
