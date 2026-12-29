import assert from "node:assert/strict";
import {validateReconcile, reconcileView, SENDING_DECISIONS, RETRY_LEASE_MS} from "../../../supabase/functions/openhands-control-center/v7/queue.mjs";
const A = "11111111-2222-4333-8444-555555555555";
const B = "66666666-7777-4888-8999-000000000000";
const now = Date.parse("2026-12-29T12:00:00Z");
const fresh = "2026-12-29T11:59:00Z";
const old = "2026-12-29T11:00:00Z";
let count = 0;
const check = (name, fn) => { fn(); count++; console.log("PASS " + name); };
const call = (over) => validateReconcile({ownerAttested: true, absentFromChat: true, workerDead: true, attempt: A, claimedAt: old, ...over}, now);

check("three owner decisions only", () => assert.deepEqual(SENDING_DECISIONS, ["CONFIRM_SENT", "RETRY", "ABANDON"]));
check("unknown decision is refused", () => assert.throws(() => call({decision: "RESEND"}), /Некорректное решение/));
check("decision without owner attestation is refused", () => assert.throws(() => call({decision: "CONFIRM_SENT", ownerAttested: false}), /не подтверждено/));
check("decision without attempt id is refused", () => assert.throws(() => call({decision: "CONFIRM_SENT", attempt: ""}), /попытка резервирования/));
check("malformed attempt id is refused", () => assert.throws(() => call({decision: "CONFIRM_SENT", attempt: "x"}), /попытка резервирования/));
check("retry on a fresh reservation is refused (blind resend impossible)", () => assert.throws(() => call({decision: "RETRY", claimedAt: fresh}), /Резервирование ещё активно/));
check("retry without absence attestation is refused", () => assert.throws(() => call({decision: "RETRY", absentFromChat: false}), /отсутствия/));
check("retry without proven dead worker is refused", () => assert.throws(() => call({decision: "RETRY", workerDead: false}), /worker/));
check("retry without claim timestamp is refused", () => assert.throws(() => call({decision: "RETRY", claimedAt: null}), /Резервирование ещё активно/));
check("retry after lease, absence and dead worker is accepted", () => assert.equal(call({decision: "RETRY"}), "RETRY"));
check("confirm sent needs no lease", () => assert.equal(call({decision: "CONFIRM_SENT", claimedAt: fresh}), "CONFIRM_SENT"));
check("abandon needs no lease", () => assert.equal(call({decision: "ABANDON", claimedAt: fresh}), "ABANDON"));
check("lease boundary is fifteen minutes", () => {
  const edge = new Date(now - RETRY_LEASE_MS).toISOString();
  assert.equal(call({decision: "RETRY", claimedAt: edge}), "RETRY");
  assert.throws(() => call({decision: "RETRY", claimedAt: new Date(now - RETRY_LEASE_MS + 1000).toISOString()}), /Резервирование ещё активно/);
});

const view = reconcileView([
  {task_id: "t", stop_event_id: "stale", delivery: "SENDING", claimed_at: "2026-12-29T11:30:00Z", attempt_id: A, claim_count: 2},
  {task_id: "t", stop_event_id: "fresh", delivery: "SENDING", claimed_at: "2026-12-29T11:59:30Z", attempt_id: B, claim_count: 1},
  {task_id: "t", stop_event_id: "done", delivery: "SENT", claimed_at: "2026-12-29T11:00:00Z"}
], now, 120000);
check("only SENDING rows need an owner decision", () => assert.deepEqual(view.sending.map(x => x.stopEventId), ["stale", "fresh"]));
check("stale SENDING is flagged, fresh is not", () => assert.deepEqual(view.sending.map(x => x.stale), [true, false]));
check("view reports the stale count", () => assert.equal(view.stale, 1));
check("view carries the attempt id and claim count", () => assert.deepEqual([view.sending[0].attemptId, view.sending[0].claimCount], [A, 2]));
check("view marks an active lease", () => assert.deepEqual(view.sending.map(x => x.leaseActive), [false, true]));
check("view keeps the task id for the owner panel", () => assert.equal(view.sending[0].taskId, "t"));
check("missing claim timestamp never looks fresh", () => assert.equal(reconcileView([{task_id: "t", stop_event_id: "x", delivery: "SENDING"}], now).sending[0].stale, false));
check("missing claim timestamp is treated as an active lease", () => assert.equal(reconcileView([{task_id: "t", stop_event_id: "x", delivery: "SENDING"}], now).sending[0].leaseActive, true));
check("empty queue needs no decision", () => assert.equal(reconcileView([], now).requiresOwnerDecision, false));
console.log(JSON.stringify({cases: count}));
