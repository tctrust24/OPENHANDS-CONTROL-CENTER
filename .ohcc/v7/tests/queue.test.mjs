import assert from "node:assert/strict";
import {validateReconcile, reconcileView, SENDING_DECISIONS} from "../../../supabase/functions/openhands-control-center/v7/queue.mjs";
let count = 0;
const check = (name, fn) => { fn(); count++; console.log("PASS " + name); };
check("three owner decisions only", () => assert.deepEqual(SENDING_DECISIONS, ["CONFIRM_SENT", "RETRY", "ABANDON"]));
check("unknown decision is refused", () => assert.throws(() => validateReconcile("RESEND", true, true), /Некорректное решение/));
check("decision without owner attestation is refused", () => assert.throws(() => validateReconcile("CONFIRM_SENT", false, false), /не подтверждено/));
check("retry without absence attestation is refused", () => assert.throws(() => validateReconcile("RETRY", true, false), /отсутствия/));
check("attested retry is accepted", () => assert.equal(validateReconcile("RETRY", true, true), "RETRY"));
const now = Date.parse("2026-12-29T12:00:00Z");
const view = reconcileView([
  {task_id: "t", stop_event_id: "stale", delivery: "SENDING", claimed_at: "2026-12-29T11:50:00Z"},
  {task_id: "t", stop_event_id: "fresh", delivery: "SENDING", claimed_at: "2026-12-29T11:59:30Z"},
  {task_id: "t", stop_event_id: "done", delivery: "SENT", claimed_at: "2026-12-29T11:00:00Z"}
], now, 120000);
check("only SENDING rows need an owner decision", () => assert.deepEqual(view.sending.map(x => x.stopEventId), ["stale", "fresh"]));
check("stale SENDING is flagged, fresh is not", () => assert.deepEqual(view.sending.map(x => x.stale), [true, false]));
check("view reports the stale count", () => assert.equal(view.stale, 1));
check("missing claim timestamp never looks fresh", () => assert.equal(reconcileView([{task_id: "t", stop_event_id: "x", delivery: "SENDING"}], now).sending[0].stale, false));
check("empty queue needs no decision", () => assert.equal(reconcileView([], now).requiresOwnerDecision, false));
console.log(JSON.stringify({cases: count}));
