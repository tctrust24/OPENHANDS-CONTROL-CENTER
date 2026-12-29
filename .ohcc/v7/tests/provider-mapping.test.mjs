// P02/P03: the real mapping module must keep identity honest and feed the adapters.
import {readFile} from "node:fs/promises";
import {mapConversationItem, mapEvent} from "../../../supabase/functions/openhands-control-center/v7/provider-map.mjs";
import {projectCatalog} from "../../../supabase/functions/openhands-control-center/v7/catalog.mjs";
import {reconcileEvents} from "../../../supabase/functions/openhands-control-center/v7/events.mjs";

const fixture = JSON.parse(await readFile(new URL("./fixtures/provider-shape.json", import.meta.url), "utf8"));
const sessions = fixture.items.map(mapConversationItem);
const catalog = projectCatalog(sessions);
const events = fixture.events.map(e => mapEvent(e, "aa-bb-01"));
const reconciled = reconcileEvents(events);

const live = sessions.filter(s => s.identitySource === "OPENHANDS_LIVE");
const unresolved = sessions.filter(s => s.identitySource === "UNRESOLVED");
const archived = sessions.filter(s => s.archived);
const checks = [
  ["dashed id is normalised", sessions[0].id === "aabb01"],
  ["identity kept only when both parts exist", live.length === 3],
  ["invalid repository is not invented", sessions.find(s => s.id === "ff05").repository === null],
  ["missing identity stays unresolved", unresolved.length === 3],
  ["archived detected from execution state", archived.length === 1 && archived[0].id === "ee04"],
  ["unknown execution is explicit", sessions.find(s => s.id === "gg06").execution === "UNKNOWN"],
  ["catalog excludes archived from active", catalog.projects.every(p => p.activeIds.every(id => id !== "ee04"))],
  ["catalog reports unresolved identity", catalog.unresolved.length === 3],
  ["no session emitted twice", catalog.sessionCount === sessions.length && new Set(sessions.map(s => s.id)).size === sessions.length],
  ["event needs id and timestamp", events.filter(e => e.id && e.at).length === 2],
  ["reconcile drops invalid events", reconciled.events.length === 2],
  ["reconcile is ordered by time", reconciled.events[0].at < reconciled.events[1].at],
];
const failed = checks.filter(c => !c[1]);
if (failed.length) throw Error(JSON.stringify({failed, live: live.length, unresolved: unresolved.length}));
console.log(JSON.stringify({cases: checks.length, sessions: sessions.length, projects: catalog.projectCount}));
