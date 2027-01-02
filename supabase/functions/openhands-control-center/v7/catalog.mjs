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
    const activeStates=new Set(["RUNNING","STARTING","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION"]);
    const active=items.filter(s=>!s.archived&&(activeStates.has(s.execution)||activeStates.has(s.sandbox)));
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
// all agree with the read-only catalog. Fail-closed: a caller assertion is never
// accepted as provider evidence. Read-only: never launches anything.
export function verifyProjectIdentity(catalog,key,developer,options={}){
  const project=(catalog?.projects??[]).find(p=>p.key===key);
  if(!project) throw Error("Проект не найден в каталоге");
  const declared=typeof developer==="string"?developer.trim():"";
  if(!declared) throw Error("Разработчик не указан");
  const live=project.sessions.filter(s=>!s.archived);
  if(!live.length) throw Error("Нет активной среды проекта");
  let chosen;
  if(options.selectedId!==undefined){
    const found=project.sessions.find(s=>s.id===options.selectedId);
    if(!found) throw Error("Среда не принадлежит проекту");
    if(found.archived) throw Error("Среда историческая: выбор отклонён");
    chosen=found;
  } else {
    const developers=[...new Set(live.map(s=>s.developer).filter(Boolean))];
    if(developers.length===0) throw Error("Разработчик не подтверждён каталогом");
    if(developers.length>1) throw Error("В проекте несколько разработчиков: требуется выбор");
    if(developers[0]!==declared) throw Error("Разработчик не совпадает с каталогом");
    if(live.length!==1) throw Error("Несколько активных сред: требуется выбор");
    chosen=live[0];
  }
  // An explicit session is authoritative only for its own identity.
  // Never borrow a sibling's developer (even if it is the only known value).
  if(!chosen.developer) throw Error("Разработчик не подтверждён каталогом");
  if(chosen.developer!==declared) throw Error("Разработчик не совпадает с каталогом");
  const repository=typeof chosen.repository==="string"&&chosen.repository?chosen.repository:project.key;
  if(!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw Error("Репозиторий не подтверждён");
  if(options.repository!==undefined && String(options.repository).toLowerCase()!==repository.toLowerCase()) throw Error("Репозиторий не совпадает с каталогом");
  if(options.branch!==undefined && options.branch!==chosen.branch) throw Error("Ветка не совпадает с каталогом");
  return {projectKey:key,repository,branch:chosen.branch??null,developer:declared,sessionId:chosen.id,verified:true};
}
