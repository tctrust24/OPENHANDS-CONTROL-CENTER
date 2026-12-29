// A reserved SENDING row is never resent automatically. Every transition needs the
// owner and the exact attempt id of the live reservation, so a stale worker can
// neither complete nor release a newer one.
export const SENDING_DECISIONS = ["CONFIRM_SENT", "RETRY", "ABANDON"];
export const STALE_SENDING_MS = 120000;
export const RETRY_LEASE_MS = 15 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateReconcile({decision, ownerAttested, absentFromChat, workerDead, attempt, claimedAt}, now = Date.now()) {
  if (!SENDING_DECISIONS.includes(decision)) throw Error("Некорректное решение по очереди");
  if (ownerAttested !== true) throw Error("Решение владельца не подтверждено");
  if (typeof attempt !== "string" || !UUID.test(attempt)) throw Error("Не подтверждена попытка резервирования");
  if (decision !== "RETRY") return decision;
  if (absentFromChat !== true) throw Error("Повтор требует подтверждения отсутствия сообщения в чате");
  if (workerDead !== true) throw Error("Повтор требует подтверждения, что worker мёртв");
  const claimed = Date.parse(claimedAt ?? "");
  if (!Number.isFinite(claimed) || now - claimed < RETRY_LEASE_MS) throw Error("Резервирование ещё активно: доступны только подтверждение отправки или отказ");
  return decision;
}

export function reconcileView(rows, now = Date.now(), staleMs = STALE_SENDING_MS) {
  const sending = (Array.isArray(rows) ? rows : [])
    .filter(r => r && r.delivery === "SENDING")
    .map(r => {
      const claimed = Date.parse(r.claimed_at ?? r.created_at ?? "");
      const ageMs = Number.isFinite(claimed) ? Math.max(0, now - claimed) : null;
      return {
        taskId: r.task_id, stopEventId: r.stop_event_id, attemptId: r.attempt_id ?? null,
        claimCount: Number.isInteger(r.claim_count) ? r.claim_count : null,
        ageSeconds: ageMs === null ? null : Math.round(ageMs / 1000),
        stale: ageMs !== null && ageMs >= staleMs,
        leaseActive: ageMs === null || ageMs < RETRY_LEASE_MS,
      };
    });
  return {sending, stale: sending.filter(x => x.stale).length, requiresOwnerDecision: sending.length > 0};
}
