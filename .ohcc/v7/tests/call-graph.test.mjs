// The controller audit found the candidate modules were not reachable from the handler.
// This check fails if index.ts stops importing or calling them.
import {readFile} from "node:fs/promises";

const read = p => readFile(new URL(p, import.meta.url), "utf8");
const handler = await read("../../../supabase/functions/openhands-control-center/index.ts");
const delivery = await read("../../../supabase/functions/openhands-control-center/v7/stop-delivery.mjs");
const monitor = await read("../../../supabase/functions/openhands-control-center/v7/monitor.mjs");
const count = (text, needle) => text.split(needle).length - 1;

const checks = [
  ["handler imports the pipeline", /import \{ boundStopReport \} from "\.\/v7\/report-pipeline\.mjs"/.test(handler)],
  ["handler imports the binding state", /import \{ legacyVerification \} from "\.\/v7\/binding\.mjs"/.test(handler)],
  ["handler imports the provider mapping", /import \{ mapConversationItem \} from "\.\/v7\/provider-map\.mjs"/.test(handler)],
  ["handler imports the panel projection", /panelProjection \} from "\.\/v7\/reports\.mjs"/.test(handler)],
  ["summarize uses the real mapping", /function summarize\(raw: any\) \{[\s\S]{0,300}mapConversationItem\(/.test(handler)],
  ["stop IO builds through the pipeline", /async buildReport\(n:any,events:any\[\](?:,observedCount=events.length)?\)\{[\s\S]{0,3000}boundStopReport\(/.test(handler)],
  ["report route binds and projects the panel", /body\.action==="v7_stop_report"[\s\S]{0,600}panelProjection\(report\)/.test(handler)],
  ["history route marks legacy reports", /reports=rows\.map\([\s\S]{0,200}legacyVerification\(\)/.test(handler)],
  ["stop delivery keeps the notice on build failure", delivery.includes("must never be dropped") && /catch \(e\) \{\s*\n\s*report=\{taskId:key\.taskId,degraded:true/.test(delivery)],
  ["monitor keeps the stop on build failure", /catch \(e\) \{\s*\n\s*report=\{taskId:task\.id,degraded:true/.test(monitor)],
  ["pipeline is called from more than one place", count(handler, "boundStopReport(") >= 2],
  ["handler never substitutes a plan hash", !handler.includes("planHash:evidence.plan")],
  ["pipeline never substitutes a plan hash", !delivery.includes("input?.planHash ??") && (await read("../../../supabase/functions/openhands-control-center/v7/report-pipeline.mjs")).includes("never substitute")],
];
const failed = checks.filter(c => !c[1]);
if (failed.length) throw Error(JSON.stringify(failed));
console.log(JSON.stringify({cases: checks.length, pipelineCalls: count(handler, "boundStopReport("), mappingCalls: count(handler, "mapConversationItem(")}));
