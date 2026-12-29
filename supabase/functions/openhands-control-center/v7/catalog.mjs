// P02 read-only catalog projection. Never authorizes a launch.
export function projectCatalog(sessions, primaryByProject = {}) {
  const groups = new Map(), unresolved = [], seen = new Map(), conflicts = new Set();
  for (const s of sessions) {
    if (!s || typeof s.id !== "string" || !s.id) { unresolved.push({reason:"missing-id"}); continue; }
    const fingerprint = JSON.stringify([s.repository,s.branch,s.execution,s.sandbox]);
    if (seen.has(s.id) && seen.get(s.id) !== fingerprint) conflicts.add(s.id);
    seen.set(s.id,fingerprint);
  }
  const emitted = new Set();
  for (const s of sessions) {
    if (!s || !s.id || emitted.has(s.id)) continue;
    emitted.add(s.id);
    if (conflicts.has(s.id) || typeof s.repository !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(s.repository) || typeof s.branch !== "string" || !s.branch.trim()) {
      unresolved.push({id:s.id,reason:conflicts.has(s.id)?"conflicting-session":"missing-identity"}); continue;
    }
    const key=s.repository.toLowerCase();
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push({id:s.id,branch:s.branch,execution:s.execution??"UNKNOWN",sandbox:s.sandbox??"UNKNOWN",priority:Number.isFinite(s.localPriority)?s.localPriority:null});
  }
  const projects=[...groups].map(([key,items])=>{
    const active=items.filter(s=>["RUNNING","STARTING"].includes(s.execution)||s.sandbox==="STARTING");
    const primary=items.find(s=>s.id===primaryByProject[key])??null;
    return {key,sessions:items,activeIds:active.map(s=>s.id),primaryId:primary?.id??null,priority:primary?.priority??null,requiresSelection:!primary,conflictingActive:active.length>1};
  }).sort((a,b)=>(b.priority??0)-(a.priority??0)||a.key.localeCompare(b.key));
  return {projects,unresolved,sessionCount:emitted.size,projectCount:projects.length};
}
