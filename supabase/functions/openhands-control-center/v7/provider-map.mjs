// P02/P03: the single mapping from raw OpenHands payloads to the candidate domain.
// Missing identity is never invented: it stays null and the catalog reports it unresolved.
const REPO = /^[\w.-]+\/[\w.-]+$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,160}$/;
const ID = /^[A-Za-z0-9_-]{1,128}$/;

const text = (value, max) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const normalizeId = value => {
  if (typeof value !== "string" || !value) return null;
  const flat = value.replaceAll("-", "").toLowerCase();
  return ID.test(flat) ? flat : null;
};

export function mapConversationItem(raw) {
  const id = normalizeId(raw?.app_conversation_id ?? raw?.id);
  const repository = REPO.test(String(raw?.selected_repository ?? raw?.repository ?? ""))
    ? String(raw?.selected_repository ?? raw?.repository) : null;
  const branch = BRANCH.test(String(raw?.selected_branch ?? raw?.branch ?? ""))
    ? String(raw?.selected_branch ?? raw?.branch) : null;
  const execution = text(raw?.execution_status, 40) ?? "UNKNOWN";
  const sandbox = text(raw?.sandbox_status, 40) ?? "UNKNOWN";
  // Who ran the session and which model it ran: read-only provider facts, never defaults.
  const developer = text(raw?.created_by_user_id, 80);
  const model = text(raw?.llm_model, 120);
  return {
    id,
    name: repository ? repository.split("/")[1] : null,
    repository,
    branch,
    execution,
    sandbox,
    developer,
    model,
    archived: raw?.archived === true || execution === "ARCHIVED",
    identitySource: repository && branch ? "OPENHANDS_LIVE" : "UNRESOLVED",
  };
}

export function mapEvent(raw, taskId) {
  const owner = normalizeId(taskId);
  const id = typeof raw?.id === "string" && raw.id ? raw.id : null;
  const at = typeof raw?.timestamp === "string" && Number.isFinite(Date.parse(raw.timestamp)) ? raw.timestamp : null;
  return {taskId: owner, id, at, kind: text(raw?.kind, 60), source: text(raw?.source, 30), text: null};
}
