# P07/P03 design only — STOP-GATE
Canonical report: sessionId, repository, branch, stageId, testedCommit, executionState, sandboxState, stopReason, errorCode, evidenceRefs, tests, acceptedCriteria, openCriteria, progressDelta, nextAllowedAction, sourceDigest, deliveryState. Unknown values remain null and render «не подтверждено».

Error routing: AUTH_MODEL -> check owner-selected profile, no switch; QUOTA_UNKNOWN/QUOTA_EXHAUSTED -> block AI request, deterministic report; NETWORK_TIMEOUT -> read-only retry bounded, ambiguous writes never retry; RUNNING_CONFLICT -> block dispatch; EVIDENCE_MISMATCH -> reject acceptance; TELEGRAM_UNCERTAIN -> preserve report and delivery state, no automatic duplicate; UNKNOWN -> owner review.

AI input: redacted bounded canonical report, allowlisted evidence summaries, no credentials. Output schema: errorCode, explanationRu, contradictions[], missingEvidence[], suggestedAction (enum READ_ONLY_CHECK, REQUEST_OWNER, WAIT, NONE), confidence. Reject extra keys, invalid enums, fabricated references, and any instruction to launch or change model. AI cannot assign PASS, change state or send commands. Quota proof required before request, no paid fallback. Provider choice deferred.

Telegram: canonical projection shared with panel, plain text or escaped markup, Unicode-safe chunks below provider limit, immutable report ID and chunk index; ambiguous partial delivery remains UNCERTAIN. Source report retained separately after redaction, digest tied to stored bytes. No secrets in messages.

QA design (not executed): injection in developer text; fake SHA; invalid JSON; unknown quota; 429; timeout; duplicate stop; partial delivery; long Cyrillic/emoji; cross-project evidence; RUNNING; missing approval; stale build; regression; panel/Telegram parity; no paid fallback. Each test must assert zero unauthorized dispatch and no false PASS. P05–P09 implementation remains frozen.
