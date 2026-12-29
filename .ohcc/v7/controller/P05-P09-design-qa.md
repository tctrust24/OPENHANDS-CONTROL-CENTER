# P05–P09 — проектирование, не разрешение реализации
STOP-GATE: P01–P04 must be accepted first. No production changes.

| Phase | Architecture | Acceptance scenarios |
|---|---|---|
| P05 C/J | Four commands; approved plan hash; prototype before renders; screen/action inventory | Reject missing approval, stale render, missing scenario; compare actual screenshots and navigation to approved package |
| P06 G/H | Project-scoped defect IDs; native Telegram attachments; transcription only within verified free quota; owner confirmation | Duplicate update id, wrong project, oversized attachment, transcription unavailable, reopened defect, exact tested build |
| P07 I/L | Deterministic controller owns decisions; optional AI receives redacted bounded report and returns structured recommendations only; quota guard; no paid fallback | Prompt injection, invalid JSON, invented PASS, quota unknown/429, timeout, conflicting state, RUNNING, STOP-GATE, repeated instruction; deterministic fallback |
| P08 K | Build manifest commit + SHA256 + CRC + unpack validation; immutable TEST/STORE artifact references | Wrong commit, corrupt ZIP, stale link, missing artifact, duplicate archive, unauthorized download |
| P09 A–L | Independent review, isolated end-to-end, staged flags, rollback manifest | Full regression, owner auth, Telegram parity, concurrent dispatch, rollback, no production promotion without approval |

## Error/report contract
Stable error code, Russian explanation, affected session/project/stage/build, source evidence, retry eligibility, next permitted action. Unknown stays unknown. Telegram and panel share one canonical projection; long source text is separately retained with redaction and bounded transport chunks. Never treat delivery as execution or AI advice as authorization.

## AI boundary
No secrets or raw credentials, no direct tool calls from model output, schema validation and allowlisted actions, explicit free quota evidence before request, no fallback to paid provider. Provider/model selection remains unapproved until verified.
