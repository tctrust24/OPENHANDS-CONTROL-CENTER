// A reserved SENDING row is never resent automatically: only an explicit owner
// decision moves it, and RETRY additionally requires an attestation that the
// message is absent from the chat.
export const SENDING_DECISIONS = ["CONFIRM_SENT", "RETRY", "ABANDON"];
export const STALE_SENDING_MS = 120000;

export function validateReconcile(decision, ownerAttested, absentFromChat) {
  if (!SENDING_DECISIONS.includes(decision)) throw Error("Некорректное решение по очереди");
  if (ownerAttested !== true) throw Error("Решение владельца не подтверждено");
  if (decision === "RETRY" && absentFromChat !== true) throw Error("Повтор требует подтверждения отсутствия сообщения в чате");
  return decision;
}

export function reconcileView(rows, now = Date.now(), staleMs = STALE_SENDING_MS) {
  const sending = (Array.isArray(rows) ? rows : [])
    .filter(r => r && r.delivery === "SENDING")
    .map(r => {
      const claimed = Date.parse(r.claimed_at ?? r.created_at ?? "");
      const ageMs = Number.isFinite(claimed) ? Math.max(0, now - claimed) : null;
      return {taskId: r.task_id, stopEventId: r.stop_event_id, ageSeconds: ageMs === null ? null : Math.round(ageMs / 1000), stale: ageMs !== null && ageMs >= staleMs};
    });
  return {sending, stale: sending.filter(x => x.stale).length, requiresOwnerDecision: sending.length > 0};
}
