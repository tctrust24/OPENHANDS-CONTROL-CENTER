// Contract check of the candidate v7 path against real (already read) provider pages.
// The raw provider items go through the real mapping module, then through the real adapters -
// this is not a re-implementation of the mapping in the verification script.
// Input JSON: {ownTaskId, pages:[{items:[raw...], next}], events:[raw...]}
// Output: aggregate counts only - no repository, branch, title or event text is echoed.
import {readFile} from 'node:fs/promises';
import {projectCatalog, discoverCatalog} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
import {reconcileEvents} from '../../../supabase/functions/openhands-control-center/v7/events.mjs';
import {mapConversationItem, mapEvent} from '../../../supabase/functions/openhands-control-center/v7/provider-map.mjs';

const data = JSON.parse(await readFile(process.argv[2], 'utf8'));
const pages = data.pages ?? [];
const out = {};

const perPage = pages.map(p => p.items.map(mapConversationItem));
const sessions = perPage.flat();
out.mapped = {
  sessions: sessions.length,
  withIdentity: sessions.filter(s => s.identitySource === "OPENHANDS_LIVE").length,
  unresolved: sessions.filter(s => s.identitySource !== "OPENHANDS_LIVE").length,
  withoutId: sessions.filter(s => !s.id).length,
};

const direct = projectCatalog(sessions);
out.direct = {
  sessionCount: direct.sessionCount,
  projectCount: direct.projectCount,
  unresolved: direct.unresolved.length,
  conflictingActive: direct.projects.filter(p => p.conflictingActive).length,
};

let idx = 0;
const replay = async cursor => {
  const page = perPage[idx];
  if (!page) throw Error(`replay exhausted at page ${idx}`);
  const expected = idx === 0 ? '' : (pages[idx - 1].next ?? '');
  if (cursor !== expected) throw Error(`cursor mismatch at page ${idx}`);
  idx++;
  return {projects: page, next: pages[idx - 1].next ?? null};
};
try {
  const walked = await discoverCatalog(replay);
  out.discover = {
    ok: walked.sessionCount === direct.sessionCount && walked.projectCount === direct.projectCount,
    sessionCount: walked.sessionCount,
    projectCount: walked.projectCount,
    pagesWalked: idx,
  };
} catch (e) {
  out.discover = {ok: false, error: String(e.message)};
}

const failClosed = [];
const expectThrow = async (name, fn) => {
  try { await fn(); failClosed.push({name, threw: false}); }
  catch (e) { failClosed.push({name, threw: true, message: String(e.message).slice(0, 60)}); }
};
await expectThrow('repeated cursor rejected', () => discoverCatalog(async () => ({projects: [], next: 'same'}), {}, 3));
await expectThrow('page limit rejected', () => discoverCatalog(async () => ({projects: [], next: 'next'}), {}, 1));
await expectThrow('malformed page rejected', () => discoverCatalog(async () => ({projects: 'nope'}), {}, 3));
out.failClosed = failClosed;

const events = (data.events ?? []).map(e => mapEvent(e, data.ownTaskId));
out.eventsMapped = {
  input: events.length,
  valid: events.filter(e => e.id && e.at && e.taskId).length,
};
const first = reconcileEvents(events);
const keys = first.events.map(e => e.key);
const second = reconcileEvents(events, keys);
const poisoned = events.length ? [...events, {...events[0], at: '2000-01-01T00:00:00Z', text: 'different'}] : [];
const third = reconcileEvents(poisoned);
out.events = {
  input: events.length,
  accepted: first.events.length,
  conflicts: first.conflicts.length,
  sortedAscending: first.events.every((e, i) => i === 0 || Date.parse(first.events[i - 1].at) <= Date.parse(e.at)),
  replayAccepted: second.events.length,
  poisonedConflicts: third.conflicts.length,
  ok: events.length > 0 && first.events.length === new Set(events.map(e => e.id)).size && second.events.length === 0 && third.conflicts.length === 1,
};

console.log(JSON.stringify(out));
