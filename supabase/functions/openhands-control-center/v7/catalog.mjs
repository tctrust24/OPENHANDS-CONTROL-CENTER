// P02 read-only catalog projection. Never authorizes a launch.
export function projectCatalog(sessions, primaryByProject = {}) {
  const groups = new Map(), unresolved = [], seen = new Map(), conflicts = new Set();
  const identityLabel = value => typeof value === "string" && value.trim() ? value.trim() : null;
  for (const s of sessions) {
    if (!s || typeof s.id !== "string" || !s.id) { unresolved.push({reason:"missing-id"}); continue; }
    const fingerprint = JSON.stringify([s.repository,s.branch,s.execution,s.sandbox,s.archived,s.identityConflict,identityLabel(s.developer),identityLabel(s.model)]);
    if (seen.has(s.id) && seen.get(s.id) !== fingerprint) conflicts.add(s.id);
    seen.set(s.id,fingerprint);
  }
  const emitted = new Set();
  for (const s of sessions) {
    if (!s || typeof s.id !== "string" || !s.id || emitted.has(s.id)) continue;
    emitted.add(s.id);
    if (conflicts.has(s.id) || s.identityConflict || typeof s.repository !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(s.repository) || typeof s.branch !== "string" || !s.branch.trim()) {
      unresolved.push({id:s.id,reason:conflicts.has(s.id)||s.identityConflict?"conflicting-session":"missing-identity"}); continue;
    }
    const key=s.repository.toLowerCase();
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push({id:s.id,branch:s.branch,execution:s.execution??"UNKNOWN",sandbox:s.sandbox??"UNKNOWN",archived:s.archived===true||s.execution==="ARCHIVED"||s.sandbox==="ARCHIVED",priority:Number.isFinite(s.localPriority)?s.localPriority:null,developer:identityLabel(s.developer),model:identityLabel(s.model)});
  }
  const projects=[...groups].map(([key,items])=>{
    const active=items.filter(s=>!s.archived&&(["RUNNING","STARTING","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION"].includes(s.execution)||s.sandbox==="STARTING"));
    const binding=Object.hasOwn(primaryByProject,key)?primaryByProject[key]:null;
    const primary=items.find(s=>!s.archived&&binding&&s.id===binding.id&&s.branch===binding.branch)??null;
    const developers=[...new Set(items.map(s=>s.developer).filter(Boolean))].sort();
    const models=[...new Set(items.map(s=>s.model).filter(Boolean))].sort();
    return {key,sessions:items,activeIds:active.map(s=>s.id),primaryId:primary?.id??null,priority:primary?.priority??null,requiresSelection:!primary,conflictingActive:active.length>1,developers,developerConflict:developers.length>1,models,modelConflict:models.length>1};
  }).sort((a,b)=>(b.priority??0)-(a.priority??0)||a.key.localeCompare(b.key));
  return {projects,unresolved,sessionCount:emitted.size,projectCount:projects.length};
}

export async function discoverCatalog(fetchPage, primaryByProject = {}, maxPages = 50) {
  const sessions=[], cursors=new Set();
  let cursor="";
  for(let i=0;i<maxPages;i++){
    if(cursors.has(cursor)) throw Error("Повтор курсора: каталог неполный");
    cursors.add(cursor);
    const page=await fetchPage(cursor);
    if(!page || !Array.isArray(page.projects)) throw Error("Некорректная страница каталога");
    sessions.push(...page.projects);
    if(page.next===undefined||page.next===null||page.next==="") return projectCatalog(sessions,primaryByProject);
    if(typeof page.next!=="string") throw Error("Некорректный курсор");
    cursor=page.next;
  }
  throw Error("Лимит страниц: каталог неполный");
}
export function validateSelection(catalog,key,id,priority){
  const project=catalog.projects.find(p=>p.key===key);
  if(!project || !project.sessions.some(s=>s.id===id&&!s.archived)) throw Error("Среда не принадлежит проекту");
  if(!Number.isInteger(priority)||priority<1||priority>100) throw Error("Приоритет вне диапазона 1–100");
  return {projectKey:key,taskId:id,priority};
}

// B02: a binding is accepted only when the project, repository and developer
// all agree with the read-only catalog. Read-only: never launches anything.
export function verifyProjectIdentity(catalog,key,developer){
  const project=(catalog?.projects??[]).find(p=>p.key===key);
  if(!project) throw Error("Проект не найден в каталоге");
  const declared=typeof developer==="string"?developer.trim():"";
  if(!declared) throw Error("Разработчик не указан");
  const developers=[...new Set(project.sessions.map(s=>s.developer).filter(Boolean))];
  if(developers.length>1) throw Error("В проекте несколько разработчиков: требуется выбор");
  if(developers.length===1 && developers[0]!==declared) throw Error("Разработчик не совпадает с каталогом");
  const first=project.sessions[0]??{};
  // The catalog key is the normalised repository, so it is the authoritative
  // source when a session row omits the field.
  const repository=typeof first.repository==="string"&&first.repository?first.repository:project.key;
  if(!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw Error("Репозиторий не подтверждён");
  return {projectKey:key,repository,branch:first.branch??null,developer:declared,verified:true};
}
