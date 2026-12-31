# H03 probe (S23) — launch without commands

Observed through the real webhook and chat.mjs, with the provider stubbed locally:

- `/task tctrust24/test-project` does not answer with the confirm button `c:ln:<token>`.
  The reply is a single message whose only button is
  `{"text":"OpenHands Control Center","web_app":{"url":"https://tctrust24.github.io/OPENHANDS-CONTROL-CENTER/"}}`.
- Callback `p:<developer id>` also answers with that web-app button, not a launch preview.

Consequence: the confirm-preview branch of `chat.mjs` (lines 88-107, which needs
`io.preview(id, "continue")` to return `ok` with a `binding`) is not reachable with the
local stub returning an empty answer. H03 stays at module level; no PASS was recorded.
Next attempt needs the provider stub to return a real `preview` payload (profile, model,
branch) so `ok: true` and `binding` are set, and only then can the confirm/stale paths be
tested end to end.
