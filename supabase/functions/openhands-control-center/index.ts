
const ENV = (name: string) => Deno.env.get(name) || "";

const BOT_TOKEN = ENV("TELEGRAM_BOT_TOKEN");
const OWNER_ID = ENV("TELEGRAM_OWNER_ID");
const OH_KEY = ENV("OPENHANDS_API_KEY");
const SUPABASE_URL = ENV("SUPABASE_URL");
const WEBHOOK_SECRET = ENV("TELEGRAM_WEBHOOK_SECRET");

const APP_URL =
  "https://tctrust24.github.io/OPENHANDS-CONTROL-CENTER/";

const encoder = new TextEncoder();

const COMMANDS: Record<string, string> = {
  start: "Главное меню",
  projects: "Список проектов",
  status: "Статус разработчика",
  continue: "Продолжить разработку",
  diagnose: "Диагностика",
  fix: "Исправление ошибок",
  test: "Тестирование",
  browser: "Браузерные проверки",
  ui: "Проверка интерфейса",
  security: "Проверка безопасности",
  audit: "Независимый аудит",
  locks: "Проверка LOCKS",
  report: "Отчёт",
  resume: "Возобновить разработчика",
  stop: "Остановить разработчика",
  create: "Создать разработчика",
  history: "История",
  build: "Сборка проекта",
  auto: "Автоматический режим",
  manual: "Ручной режим",
  priority: "Приоритет",
  sync: "Синхронизация",
  github: "Репозиторий GitHub",
  settings: "Настройки",
  help: "Справка"
};

const INSTRUCTIONS: Record<string, string> = {
  continue: "Продолжить утверждённую разработку.",
  diagnose: "Выполнить адресную диагностику оставшихся дефектов.",
  fix: "Устранить подтверждённые программные дефекты.",
  test: "Выполнить утверждённые функциональные и регрессионные тесты.",
  browser: "Выполнить реальные браузерные проверки.",
  ui: "Проверить интерфейс и устранить подтверждённые дефекты.",
  security: "Провести аудит безопасности проекта.",
  audit: "Провести независимую проверку реализации и доказательств.",
  locks: "Проверить соблюдение всех утверждённых LOCKS.",
  report: "Подготовить отчёт с фактическими доказательствами.",
  build: "Собрать и проверить итоговый артефакт."
};

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "https://tctrust24.github.io",
      "Vary": "Origin",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function fail(message: string, status = 400) {
  return json({ ok: false, error: message }, status);
}

function equal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmac(
  key: Uint8Array,
  value: string
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  return new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      encoder.encode(value)
    )
  );
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");
}

async function authorize(initData: string): Promise<boolean> {
  if (!BOT_TOKEN || !OWNER_ID || !initData) return false;
  if (initData.length > 16384) return false;

  try {
    const params = new URLSearchParams(initData);
    const entries = Array.from(params.entries());

    if (new Set(entries.map(x => x[0])).size !== entries.length) {
      return false;
    }

    const received = params.get("hash") || "";

    if (!/^[a-f0-9]{64}$/i.test(received)) return false;

    params.delete("hash");

    const check = Array.from(params.entries())
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([k, v]) => k + "=" + v)
      .join("\n");

    const secret = await hmac(
      encoder.encode("WebAppData"),
      BOT_TOKEN
    );

    const calculated = hex(await hmac(secret, check));

    if (!equal(calculated, received.toLowerCase())) return false;

    const authDate = Number(params.get("auth_date"));
    const now = Math.floor(Date.now() / 1000);

    if (
      !Number.isInteger(authDate) ||
      authDate > now + 30 ||
      now - authDate > 3600
    ) {
      return false;
    }

    const user = JSON.parse(params.get("user") || "{}");

    return String(user.id) === OWNER_ID;
  } catch {
    return false;
  }
}

function normalizeId(value: unknown): string {
  const id = String(value || "").replaceAll("-", "").toLowerCase();

  if (!/^[a-f0-9]{32}$/.test(id)) {
    throw new Error("Некорректный ID разработчика");
  }

  return id;
}

function safeRepo(value: unknown): string | null {
  const repo = String(value || "");

  return /^tctrust24\/[a-zA-Z0-9._-]{1,100}$/.test(repo)
    ? repo
    : null;
}

function safeBranch(value: unknown): string | null {
  const branch = String(value || "");

  return /^[a-zA-Z0-9._/-]{1,160}$/.test(branch) &&
    !/(token|secret|password|api[-_]?key|ghp_|github_pat_)/i.test(branch)
    ? branch
    : null;
}

function safeState(value: unknown): string {
  const state = String(value || "").toUpperCase();

  return [
    "RUNNING", "READY", "PAUSED", "FINISHED",
    "STOPPED", "STARTING", "ERROR", "STUCK",
    "ARCHIVED", "WAITING_FOR_CONFIRMATION",
    "AWAITING_CONFIRMATION", "DELETING"
  ].includes(state) ? state : "UNKNOWN";
}

function summarize(raw: any) {
  const id = normalizeId(
    raw.app_conversation_id || raw.id || raw.conversation_id
  );

  const repository = safeRepo(
    raw.selected_repository || raw.repository
  );

  let agentId:string|null=null;try{agentId=normalizeId(raw.agent_server_conversation_id||raw.task_id);}catch{}
  return {
    id,agentId,
    repository,
    name: repository?.split("/")[1] || "Без подтверждённого репозитория · "+id.slice(0,8),
    branch: safeBranch(raw.selected_branch || raw.branch),
    execution: safeState(raw.execution_status ?? raw.status),
    sandbox: safeState(raw.sandbox_status)
  };
}

// A read may be retried once; mutations are never retried after an ambiguous error.
function transient(e:unknown){return e instanceof Error&&["TimeoutError","AbortError","TypeError"].includes(e.name);}
async function requestWithDeadline(url:string|URL,options:RequestInit,label:string,readOnly:boolean,timeoutMs:number){
  for(let attempt=0;attempt<(readOnly?2:1);attempt++){
    try{
      const response=await fetch(url,{...options,signal:AbortSignal.timeout(timeoutMs)});
      if(readOnly&&attempt===0&&[502,503,504].includes(response.status)){await response.body?.cancel().catch(()=>{});continue;}
      return response;
    }catch(error){
      if(readOnly&&attempt===0&&transient(error))continue;
      if(transient(error))throw Error((readOnly?"READ_TIMEOUT: ":"WRITE_UNCERTAIN: ")+label+(readOnly?" — сервис не ответил после повторной проверки. Команда не отправлена.":" — результат неизвестен. Не повторяйте операцию до сверки истории."));
      throw error;
    }
  }
  throw Error("READ_TIMEOUT: "+label);
}
async function openhands(
  path: string,
  params: Record<string, string> = {}
) {
  if (!OH_KEY) throw new Error("OPENHANDS_API_KEY отсутствует");

  const url = new URL("https://app.all-hands.dev" + path);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const response = await requestWithDeadline(url, {
    headers: {
      Authorization: "Bearer " + OH_KEY,
      Accept: "application/json"
    },
    redirect: "error"
  }, "OpenHands: "+(path.includes("/events/")?"события":path.includes("/search")?"список сред":"состояние среды"), true, 12000);

  if (!response.ok) {
    throw new Error("OpenHands HTTP " + response.status);
  }

  return await response.json();
}

async function listProjects(cursor = "") {
  const params: Record<string, string> = { limit: "50" };

  if (cursor) {
    if (!/^[a-zA-Z0-9._~+=:/-]{1,256}$/.test(cursor)) {
      throw new Error("Некорректный курсор");
    }
    params.page_id = cursor;
  }

  const result = await openhands(
    "/api/v1/app-conversations/search",
    params
  );

  const items = Array.isArray(result) ? result : result.items;

  if (!Array.isArray(items)) {
    throw new Error("Некорректный ответ OpenHands");
  }

  const projects = [];

  for (const item of items) {
    try {
      const p=summarize(item); projects.push(p);
    } catch {
      // Пропуск записи с некорректным идентификатором.
    }
  }

  try {
    if(projects.length){
      const prefs=await db("ohcc_preferences",{task_id:"in.("+projects.map(p=>p.id).join(",")+")",select:"task_id,priority"});
      for(const p of projects) Object.assign(p,{localPriority:prefs.find((x:any)=>x.task_id===p.id)?.priority??null});
      projects.sort((a:any,b:any)=>(b.localPriority??0)-(a.localPriority??0)||a.name.localeCompare(b.name));
    }
  } catch {/* Live discovery remains available; preference status is unknown. */}
  // Display identity from the existing registry separately. Never turn it into live write authority.
  try{
    const routes=await db("eds_v6_routes",{select:"task_id,repository,branch"});
    for(const p of projects){
      const ids=[p.id,p.agentId].filter(Boolean);
      const matches=routes.filter((r:any)=>{try{return ids.includes(normalizeId(r.task_id));}catch{return false;}});
      if(matches.length===1&&(!p.repository||safeRepo(matches[0].repository)?.toLowerCase()===p.repository.toLowerCase())){
        Object.assign(p,{registeredRepository:safeRepo(matches[0].repository),registeredBranch:safeBranch(matches[0].branch)});
        if(!p.repository&&safeRepo(matches[0].repository))p.name=safeRepo(matches[0].repository)!.split("/")[1]+" · по EDS";
      }
    }
  }catch{/* Registry enrichment is display-only. */}
  const next = result.next_page_id;

  return {
    projects,
    next: typeof next === "string" &&
      /^[a-zA-Z0-9._~+=:/-]{1,256}$/.test(next) &&
      !/(token|secret|password|eyJ|ghp_|github_pat_)/i.test(next)
      ? next : null
  };
}

async function getProject(id: string) {
  const normalized = normalizeId(id);

  const result = await openhands(
    "/api/v1/app-conversations",
    { ids: normalized }
  );

  if (!Array.isArray(result) || result.length !== 1) {
    throw new Error("Разработчик не найден");
  }

  const project = summarize(result[0]);

  if (project.id !== normalized) {
    throw new Error("Несовпадение идентификатора");
  }

  return project;
}

const DB_KEY = ENV("SUPABASE_SERVICE_ROLE_KEY");
const ACTIVE = new Set(["RUNNING","STARTING","UNKNOWN","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION"]);
const TERMINAL = new Set(["FINISHED","STOPPED","ERROR","STUCK","PAUSED"]);
const ZERO_MODEL = "openhands/deepseek-v4.1-flash";
const WRITE_COMMANDS = new Set(["continue","fix","test","browser","ui","security","audit","build","resume"]);
function exactZero(v:unknown){return v===0|| (typeof v==="string"&&/^0(?:\.0+)?$/.test(v));}
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function uuid(id:string) { return id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5"); }
function safeText(value:unknown, max=200) {
  return typeof value === "string" ? value.replace(/[\x00-\x1f]/g," ").slice(0,max) : null;
}
async function db(table:string, params:Record<string,string>={}, method="GET", body?:unknown, prefer="return=representation") {
  if (!DB_KEY || !SUPABASE_URL) throw Error("Серверное хранилище не настроено");
  const url = new URL(SUPABASE_URL+"/rest/v1/"+table);
  for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v);
  const r=await requestWithDeadline(url,{method,headers:{apikey:DB_KEY,Authorization:"Bearer "+DB_KEY,"Content-Type":"application/json",Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body),redirect:"error"},"Supabase: "+table,method==="GET",10000);
  if (!r.ok) {
    if(r.status===409) throw Error("Операция уже зарегистрирована или требует сверки. Повтор запрещён.");
    throw Error("Хранилище HTTP "+r.status+". Выполни setup.sql.");
  }
  return r.status===204?[]:await r.json();
}
async function rawProject(id:string) {
  const x=await openhands("/api/v1/app-conversations",{ids:normalizeId(id)});
  if(!Array.isArray(x)||x.length!==1||summarize(x[0]).id!==normalizeId(id)) throw Error("Идентичность среды не подтверждена");
  return x[0];
}
async function routeFor(p:any) {
  const ids=[p.id];if(p.agentId&&p.agentId!==p.id)ids.push(p.agentId);
  const rows=await db("eds_v6_routes",{task_id:ids.length===1?"eq."+uuid(ids[0]):"in.("+ids.map(uuid).join(",")+")",select:"task_id,project_id,repository,branch,auto_enabled,stop_gate,restriction,model_name,priority,decision,pass_count,total_count,head_sha,checked_sha,cost_seen,standing_order,generation"});
  if(!Array.isArray(rows)||rows.length!==1) return null;
  const r=rows[0],registeredRepo=safeRepo(r.repository),registeredBranch=safeBranch(r.branch);
  if(!registeredRepo||!registeredBranch)return null;
  if(p.repository&&registeredRepo.toLowerCase()!==p.repository.toLowerCase()||p.branch&&registeredBranch!==p.branch)return null;
  if(r.auto_enabled===true)return r; // Existing EDS route validates its own live source before dispatch.
  if(!p.repository||!p.branch||r.task_id&&normalizeId(r.task_id)!==p.id)return null;
  return r;
}
function edsIdentity(p:any,route:any){return {...p,repository:p.repository||safeRepo(route.repository),branch:p.branch||safeBranch(route.branch)};}
function edsTaskId(p:any,route:any){return uuid(normalizeId(route.task_id||p.id));}
async function events(id:string, all=false) {
  const items:any[]=[],seen=new Set<string>();let cursor="";
  do{
    const raw=await openhands("/api/v1/conversation/"+normalizeId(id)+"/events/search",{limit:"50",...(cursor?{page_id:cursor}:{})});
    const page=Array.isArray(raw)?raw:raw?.items;
    if(!Array.isArray(page))throw Error("Формат событий не подтверждён");
    items.push(...page);
    if(!all)break;
    cursor=typeof raw?.next_page_id==="string"?raw.next_page_id:"";
    if(cursor&&(!/^[a-zA-Z0-9._~+=:/-]{1,256}$/.test(cursor)||seen.has(cursor)||seen.size>=20))throw Error("Пагинация событий не завершена");
    if(cursor)seen.add(cursor);
  }while(cursor);
  return items;
}
function eventSummary(items:any[]) {
  // Do not return arbitrary event bodies, session credentials, prompts or shell output.
  return items.map(x=>({id:typeof x.id==="string"&&UUID.test(x.id)?x.id:null,kind:safeText(x.kind,60),source:safeText(x.source,30),timestamp:safeText(x.timestamp,50),exit_code:Number.isInteger(x.observation?.exit_code)?x.observation.exit_code:null}));
}
async function routeAuthority(p:any, raw:any,knownRoute?:any){
  if(!p.repository||!p.branch)throw Error("ROUTE_UNBOUND: репозиторий или ветка OpenHands не подтверждены");
  if(raw.archived===true)throw Error("ARCHIVED: среда находится в архиве");
  const route=knownRoute===undefined?await routeFor(p):knownRoute;
  if(!route)throw Error("ROUTE_MISMATCH: ID, репозиторий или ветка не совпадают с реестром EDS");
  if(route.stop_gate!==false)throw Error("STOP_GATE: запуск запрещён ограничением проекта");
  if(route.auto_enabled!==false)throw Error("EDS_AUTO: проект управляется EDS; параллельный запуск запрещён");
  if(route.decision!=="AUTO_OFF")throw Error("EDS_DECISION: независимое управление не подтверждено");
  if(ENV("OHCC_WRITE_DISABLED")==="true")throw Error("WRITE_DISABLED: аварийный выключатель записи активен");
  // Legacy aliases differ (SS/SSS, TG/STA, VR/SVR). Join by immutable conversation ID; check same-repository siblings.
  const legacy=await db("eds_projects",{select:"conversation_id,repository,branch,auto_enabled,pending_instruction,lock_until,dispatch_status",limit:"1000"});
  if(!Array.isArray(legacy)||legacy.length>=1000)throw Error("EDS_LEGACY_UNKNOWN: не удалось полностью сверить старую очередь");
  const norm=(x:any)=>String(x??"").replaceAll("-","").toLowerCase();
  const same=legacy.filter((x:any)=>norm(x.conversation_id)===p.id);
  const related=legacy.filter((x:any)=>norm(x.conversation_id)===p.id||safeRepo(x.repository)?.toLowerCase()===p.repository.toLowerCase());
  if(same.length!==1)throw Error("EDS_LEGACY_ID: старая очередь не найдена однозначно по ID среды");
  if(related.some((x:any)=>x.auto_enabled!==false||x.pending_instruction||x.lock_until&&(!Number.isFinite(Date.parse(x.lock_until))||Date.parse(x.lock_until)>Date.now())||!["IDLE","DISABLED","AUTO_OFF"].includes(x.dispatch_status)))throw Error("EDS_BUSY: обнаружена очередь или блокировка EDS");
  if(same[0].repository&&safeRepo(same[0].repository)?.toLowerCase()!==p.repository.toLowerCase())throw Error("EDS_LEGACY_REPO: старая очередь указывает другой репозиторий");
  if(same[0].branch&&same[0].branch!==p.branch)throw Error("EDS_LEGACY_BRANCH: старая очередь указывает другую ветку");
  return await bindDirectHead(p,route);
}
function currentApproval(a:any,p:any,route:any){
 return a.project_id===route.project_id&&safeRepo(a.repository)?.toLowerCase()===p.repository?.toLowerCase()&&a.branch===p.branch&&String(a.generation)===String(route.generation)&&a.head_sha===route.head_sha&&/^[a-f0-9]{40}$/i.test(a.head_sha||"")&&a.model_name===ZERO_MODEL&&Date.parse(a.valid_until)>Date.now()&&typeof a.body==="string"&&a.body.trim().length>0&&a.body.length<=12000;
}
async function approvedCandidates(p:any,route:any,cmd:string){
  const [local,eds]=await Promise.all([
    db("ohcc_approvals",{task_id:"eq."+p.id,enabled:"eq.true",command:"eq."+cmd,select:"id,project_id,task_id,repository,branch,generation,head_sha,model_name,command,body,owner_id,valid_until",order:"created_at.desc",limit:"100"}),
    db("eds_v6_approved",{task_id:"eq."+edsTaskId(p,route),enabled:"eq.true",zero_cost_verified:"eq.true",locks_verified:"eq.true",select:"id,project_id,task_id,repository,branch,generation,head_sha,model_name,body,valid_until",limit:"100"})
  ]);
  if(!Array.isArray(local)||!Array.isArray(eds)||local.length>=100||eds.length>=100)throw Error("APPROVALS_UNKNOWN: реестр поручений неполон");
  const localMatches=local.filter((a:any)=>a.owner_id===OWNER_ID&&a.command===cmd&&currentApproval(a,p,route)).map((a:any)=>({...a,source:"OHCC"}));
  const edsMatches=eds.filter((a:any)=>currentApproval(a,p,route)&&(cmd==="resume"||cmd==="continue"&&!a.body.startsWith("OHCC_COMMAND: ")||a.body.startsWith("OHCC_COMMAND: "+cmd+"\n"))).map((a:any)=>({...a,source:"EDS"}));
  return [...localMatches,...edsMatches];
}

const EDS_WAKE_RU:Record<string,string>={
 FORBIDDEN:"EDS отклонил доступ",BUSY:"EDS выполняет проверку. Дождитесь завершения.",PROJECT_NOT_FOUND:"Проект не найден в EDS",PROTECTED:"Проект защищён STOP-GATE или настройками EDS",DISPATCH_DISABLED:"Отправка поручений отключена в EDS",ALREADY_ACTIVE:"Разработчик уже работает или команда уже принята EDS",NO_CURRENT_APPROVAL:"В EDS нет действующего утверждённого поручения",RECOVERY_ALREADY_ATTEMPTED:"EDS уже пытался восстановить эту среду; повтор без сверки запрещён",FRESH_PREFLIGHT_REQUIRED:"EDS требует свежую проверку стоимости и версии",OTHER_ACTIVE:"EDS ждёт освобождения текущего разработчика",RECENT_REQUEST:"EDS уже получил запрос на проверку",SCHEDULED_CYCLE_NEAR:"Запланированный цикл EDS начнётся в ближайшее время",ELIGIBLE_FOR_PREFLIGHT:"EDS готов принять запрос на проверку",PREFLIGHT_REQUESTED:"EDS получил запрос на цикл проверки. Запуск разработчика ещё не подтверждён.",REQUEST_FAILED:"Не удалось зарегистрировать запрос EDS"
};
function wakeDescription(x:any){const k=String(x?.status||"UNKNOWN");return (EDS_WAKE_RU[k]||"Неизвестный ответ EDS; запуск не подтверждён")+(Number.isInteger(x?.provider_http)?" (ответ OpenHands HTTP "+x.provider_http+")":"");}
async function edsWakeCheck(raw:any,p:any,route:any,cmd:string,approvalId="",known?:any[]){
 if(route.stop_gate!==false||raw.archived===true)throw Error("STOP-GATE: проект защищён");
 if(ENV("OHCC_WRITE_DISABLED")==="true")throw Error("Аварийный выключатель записи активен");
 if(ACTIVE.has(p.execution)&&p.execution!=="UNKNOWN"||p.sandbox==="STARTING")throw Error("Разработчик уже активен");
 const all=known??await approvedCandidates(p,route,cmd);
 const matching=all.filter(a=>a.source==="EDS"&&(!approvalId||a.id===approvalId));
 const wake=await db("rpc/eds_v6_panel_wake",{},"POST",{p_project:route.project_id,p_check_only:true});
 if(wake?.status!=="ELIGIBLE_FOR_PREFLIGHT")throw Error(wakeDescription(wake));
 if(matching.length!==1)throw Error(matching.length?"Выберите одно действующее поручение EDS":"Нет действующего утверждения EDS для этой команды");
 const rows=await db("eds_v6_approved",{task_id:"eq."+uuid(p.id),enabled:"eq.true",zero_cost_verified:"eq.true",locks_verified:"eq.true",select:"id,project_id,task_id,repository,branch,generation,head_sha,model_name,body,valid_until",limit:"100"});
 const current=rows.filter((a:any)=>currentApproval(a,p,route));
 if(rows.length>=100||current.length!==1||current[0].id!==matching[0].id)throw Error("EDS не сможет однозначно выбрать поручение. Отправка не выполнена.");
 if(route.model_name!==ZERO_MODEL||!exactZero(route.cost_seen))throw Error("Нулевая стоимость EDS не подтверждена");
 return matching[0];
}
async function requestEdsWake(cmd:string,id:string,approved:boolean,requestId:string,approvalId:string){
 if(!approved||!UUID.test(requestId))throw Error("Требуется подтверждение владельца и уникальный ID команды");
 const raw=await rawProject(id),p=summarize(raw),route=await routeFor(p);
 if(!route||route.auto_enabled!==true)throw Error("Маршрут EDS изменился");
 const effective=edsIdentity(p,route);
 const approval=await edsWakeCheck(raw,effective,route,cmd,approvalId);
 await db("ohcc_eds_requests",{},"POST",{request_id:requestId,approval_id:approval.id,task_id:p.id,repository:effective.repository,command:cmd,status:"RESERVED"});
 let response:any;
 try{
  response=await db("rpc/eds_v6_panel_wake",{},"POST",{p_project:route.project_id,p_check_only:false});
  const status=response?.status==="PREFLIGHT_REQUESTED"?"REQUESTED":"REJECTED";
  await db("ohcc_eds_requests",{request_id:"eq."+requestId},"PATCH",{status,detail:wakeDescription(response),eds_request_id:Number.isSafeInteger(response?.request_id)?response.request_id:null,updated_at:new Date().toISOString()});
  return {ok:true,requestId,message:wakeDescription(response),edsStatus:response?.status,launchConfirmed:false};
 }catch(e){
  await db("ohcc_eds_requests",{request_id:"eq."+requestId},"PATCH",{status:"UNCERTAIN",detail:"Исход запроса EDS не подтверждён; повтор запрещён",updated_at:new Date().toISOString()}).catch(()=>{});
  throw Error("Исход запроса EDS не подтверждён. Откройте историю; не повторяйте.");
 }
}


async function intentRoute(p:any){
 const ids=[p.id];if(p.agentId&&p.agentId!==p.id)ids.push(p.agentId);
 const rows=await db("eds_v6_routes",{task_id:ids.length===1?"eq."+uuid(ids[0]):"in.("+ids.map(uuid).join(",")+")",select:"task_id,project_id,repository,branch,auto_enabled,stop_gate,restriction,model_name,priority,decision,head_sha,checked_sha,cost_seen,generation"});
 if(!Array.isArray(rows)||rows.length!==1)return null;
 const r=rows[0],repo=safeRepo(r.repository),branch=safeBranch(r.branch);
 if(!repo||!branch||(p.repository&&p.repository.toLowerCase()!==repo.toLowerCase())||(p.branch&&p.branch!==branch))return null;
 return r;
}
async function bindDirectHead(p:any,r:any){
 if(/^[a-f0-9]{40}$/i.test(r.head_sha||""))return r;
 const token=ENV("EDS_GITHUB_READ_TOKEN")||ENV("EDS_GITHUB_TOKEN");
 const repo=safeRepo(p.repository),branch=safeBranch(p.branch);
 if(!repo||!branch)throw Error("Не подтверждён репозиторий или ветка");
 const url="https://api.github.com/repos/"+repo+"/branches/"+encodeURIComponent(branch);
 const response=await requestWithDeadline(url,{headers:{Accept:"application/vnd.github+json",...(token?{Authorization:"Bearer "+token}:{}),"X-GitHub-Api-Version":"2022-11-28"},redirect:"error"},"GitHub: текущая версия",true,10000);
 if(!response.ok)throw Error("Не удалось подтвердить текущую версию GitHub: HTTP "+response.status);
 const head=(await response.json())?.commit?.sha;
 if(!/^[a-f0-9]{40}$/i.test(head||""))throw Error("GitHub не подтвердил SHA текущей ветки");
 return {...r,head_sha:head.toLowerCase()};
}
function liveCostProof(raw:any,route:any,p:any){
 const m=raw.model_name??raw.llm_model??raw.model;
 const currencies=raw.metrics?.cost_by_currency;
 return !!p.repository&&!!p.branch&&p.repository.toLowerCase()===String(route.repository).toLowerCase()&&p.branch===route.branch&&m===ZERO_MODEL&&route.model_name===ZERO_MODEL&&exactZero(raw.metrics?.accumulated_cost)&&!!currencies&&typeof currencies==="object"&&!Array.isArray(currencies)&&Object.keys(currencies).every(k=>k==="USD")&&Object.values(currencies).every(exactZero);
}
const INTENT_REASONS:Record<string,string>={PROTECTED:"Защита проекта не разрешает запуск.",DISPATCH_DISABLED:"Отправка EDS отключена.",ALREADY_ACTIVE:"Есть работающий разработчик или незавершённое поручение.",COST_UNVERIFIED:"Актуальная нулевая стоимость или точная среда не подтверждены.",LOCKS_NOT_ATTESTED:"Владелец ещё не подтвердил проверку ограничений LOCKS.",SOURCE_UNVERIFIED:"EDS не подтвердил текущую версию GitHub и проверенный источник LOCKS.",GENERATION_ALREADY_APPROVED:"Для этого поколения уже существует утверждение EDS; оно не изменено.",SOURCE_CHANGED:"Версия или маршрут изменились; требуется новое подтверждение.",INTENT_EXPIRED:"Истёк срок утверждения.",FORBIDDEN:"Доступ запрещён"};
async function saveOwnerIntent(p:any,raw:any,route:any,cmd:string,body:string,locksAttested:boolean,reason=""){
 const scope=route.auto_enabled===true?"EDS":"OHCC";
 const saved=await db("ohcc_owner_intents",{},"POST",{owner_id:OWNER_ID,task_id:p.id,route_task_id:uuid(normalizeId(route.task_id||p.id)),project_id:route.project_id,repository:route.repository,branch:route.branch,generation:route.generation,head_sha:/^[a-f0-9]{40}$/i.test(route.head_sha||"")?route.head_sha:null,command:cmd,body,route_scope:scope,restriction_snapshot:route.restriction??null,locks_attested:locksAttested,live_zero:liveCostProof(raw,route,p),valid_until:new Date(Date.now()+3600000).toISOString(),detail:reason||null});
 if(!Array.isArray(saved)||saved.length!==1)throw Error("Поручение не сохранено");
 const i=saved[0];
 if(scope==="EDS"){
  let result:any;try{result=await db("rpc/ohcc_register_eds_intent",{},"POST",{p_id:i.id});}catch{return {ok:true,intentId:i.id,registered:false,message:"Поручение владельца сохранено. Результат регистрации EDS не подтверждён; проверяйте очередь, не повторяйте отправку."};}
  if(result?.status==="REGISTERED")return {ok:true,intentId:i.id,approvalId:result.approval_id,registered:true,message:"Поручение утверждено и зарегистрировано в EDS. AUTO может начать проверку; фактический запуск ещё не подтверждён."};
  reason=INTENT_REASONS[result?.status]||"Условия EDS пока не подтверждены.";
  await db("ohcc_owner_intents",{id:"eq."+i.id},"PATCH",{detail:reason,updated_at:new Date().toISOString()}).catch(()=>{});
 }
 return {ok:true,intentId:i.id,registered:false,message:"Поручение владельца сохранено, но не допущено к запуску. "+(reason||"Требуется подтверждение источника и состояния.")};
}
async function ownerIntents(){
 const rows=await db("ohcc_owner_intents",{owner_id:"eq."+OWNER_ID,select:"id,task_id,repository,branch,command,route_scope,status,detail,valid_until,approval_id,created_at,body",order:"created_at.desc",limit:"100"});
 return rows.map((r:any)=>({...r,status:r.status==="PENDING"&&Date.parse(r.valid_until)<=Date.now()?"EXPIRED":r.status}));
}

async function createApproval(id:string,cmd:string,body:unknown,confirmed:boolean,locksAttested=false,binding?:any){
 if(!confirmed||!WRITE_COMMANDS.has(cmd)||typeof body!=="string"||!body.trim()||body.length>11900)throw Error("Требуется явное подтверждение владельца и точное поручение (до 11900 символов)");
 const raw=await rawProject(id),p=summarize(raw),registered=await intentRoute(p);
 if(!registered||registered.stop_gate!==false||raw.archived===true)throw Error("Проект защищён или точная привязка не подтверждена. Поручение не отправлено.");
 if(!Number.isSafeInteger(Number(registered.generation)))throw Error("Не подтверждено поколение проекта");
 if(registered.auto_enabled===true){
  const same=!!binding&&binding.project===registered.project_id&&String(binding.generation)===String(registered.generation)&&binding.head===(registered.head_sha??null)&&binding.restriction===(registered.restriction??null);
  if(locksAttested&&!same)throw Error("Ограничения или версия проекта изменились. Откройте поручение заново.");
  return saveOwnerIntent(p,raw,registered,cmd,body.trim(),locksAttested&&same);
 }
 let route:any;
 try{route=await routeAuthority(p,raw,registered);if(!/^[a-f0-9]{40}$/i.test(route.head_sha||"")||route.model_name!==ZERO_MODEL)throw Error("Версия GitHub или модель не подтверждены");}
 catch(e){return saveOwnerIntent(p,raw,registered,cmd,body.trim(),locksAttested,e instanceof Error?e.message:"Не подтверждена готовность");}
 const rows=await db("ohcc_approvals",{},"POST",{task_id:p.id,project_id:route.project_id,repository:p.repository,branch:p.branch,generation:route.generation,head_sha:route.head_sha,model_name:route.model_name,command:cmd,body:body.trim(),owner_id:OWNER_ID,valid_until:new Date(Date.now()+3600000).toISOString()});
 if(!Array.isArray(rows)||rows.length!==1)throw Error("Поручение не сохранено");
 return {ok:true,approvalId:rows[0].id,registered:true,expires:rows[0].valid_until,message:"Поручение утверждено владельцем на 1 час. Запуск только после проверки стоимости, среды и EDS."};
}
async function checkWrite(raw:any, cmd:string, approvalId="",preflight?:{route:any;approvals:any[]}) {
  const p=summarize(raw),route=preflight?.route??await routeAuthority(p,raw);
  const matches=preflight?.approvals??await approvedCandidates(p,route,cmd);
  const chosen=approvalId?matches.filter((a:any)=>a.id===approvalId):matches;
  if(chosen.length!==1)throw Error(chosen.length?"APPROVAL_SELECT: выберите одно конкретное поручение":"APPROVAL_MISSING: нет действующего поручения для этой команды");
  const model=raw.model_name??raw.llm_model??raw.model;
  if(route.model_name!==ZERO_MODEL||model!==ZERO_MODEL||!exactZero(route.cost_seen)||!exactZero(raw.metrics?.accumulated_cost)||Object.values(raw.metrics?.cost_by_currency||{}).some(v=>!exactZero(v)))throw Error("COST_UNVERIFIED: модель или актуальная стоимость 0 USD не подтверждены");
  if(cmd==="resume"){
    if(p.sandbox!=="PAUSED")throw Error("RESUME_STATE: среда не подтверждена как PAUSED");
    if(!TERMINAL.has(p.execution)&&p.execution!=="UNKNOWN")throw Error("Среда может выполнять поручение; восстановление не выполнено");
    if(typeof raw.sandbox_id!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(raw.sandbox_id))throw Error("SANDBOX_ID: ID песочницы не подтверждён");
  } else {
    if(!TERMINAL.has(p.execution)||!["READY","RUNNING"].includes(p.sandbox))throw Error("EXECUTION_STATE: среда не готова: "+p.execution+"/"+p.sandbox);
    agentEventUrl(raw,p.id);
    if(!raw.session_api_key||typeof raw.session_api_key!=="string")throw Error("RUNTIME_KEY: ключ сессии отсутствует");
  }
  return {p,route,approval:chosen[0]};
}
async function checkSibling(p:any) {
  const seen=new Set<string>(); let cursor="";
  do {
    const page=await listProjects(cursor);
    if(page.projects.some((q:any)=>q.id!==p.id&&q.repository?.toLowerCase()===p.repository?.toLowerCase()&&((ACTIVE.has(q.execution)&&!(q.execution==="UNKNOWN"&&q.sandbox==="PAUSED"))||q.sandbox==="STARTING"))) throw Error("Существует работающая или неопределённая среда того же репозитория");
    cursor=page.next||"";
    if(cursor&&seen.has(cursor)) throw Error("Пагинация не завершена");
    seen.add(cursor);
    if(seen.size>50) throw Error("Превышен лимит проверки дублей");
  } while(cursor);
}
function agentEventUrl(raw:any, id:string) {
  if(typeof raw.conversation_url!=="string") throw Error("Адрес runtime отсутствует");
  let url:URL; try {url=new URL(raw.conversation_url);} catch {throw Error("Некорректный адрес runtime");}
  // Only an HTTPS OpenHands-controlled runtime, never an arbitrary URL or redirect.
  const allowed=ENV("OHCC_AGENT_HOST_SUFFIXES").split(",").map(x=>x.trim().toLowerCase()).filter(x=>/^\.[a-z0-9.-]+$/.test(x));
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.search||url.hash||!allowed.some(s=>url.hostname.endsWith(s))) throw Error("Адрес runtime не входит в подтверждённый список доменов");
  if(!url.pathname.match(/^\/api\/conversations\/[a-f0-9-]+\/?$/i)||normalizeId(url.pathname.split("/").filter(Boolean).pop())!==id) throw Error("Путь runtime не совпадает с задачей");
  return url.origin+url.pathname.replace(/\/$/,"")+"/events";
}
async function patchOperation(requestId:string,phase:string,detail:string,http_status?:number) {
  const rows=await db("ohcc_operations",{request_id:"eq."+requestId},"PATCH",{phase,detail,updated_at:new Date().toISOString(),...(http_status===undefined?{}:{http_status})});
  if(!Array.isArray(rows)||rows.length!==1) throw Error("Журнал команды не подтверждён. Повтор запрещён.");
}
async function writeCommand(cmd:string,id:string,approved:boolean,requestId:string,approvalId="") {
  if(!approved||!UUID.test(requestId)) throw Error("Требуется подтверждение владельца и уникальный ID команды");
  const prior=await db("ohcc_operations",{request_id:"eq."+requestId,select:"request_id,task_id,command,phase,detail"});
  if(prior.length) {
    if(prior[0].task_id!==normalizeId(id)||prior[0].command!==cmd) throw Error("ID команды уже используется");
    return {ok:["ACCEPTED","VERIFIED"].includes(prior[0].phase),operation:prior[0],duplicate:true,error:["ACCEPTED","VERIFIED"].includes(prior[0].phase)?undefined:"Команда уже зарегистрирована; повтор запрещён"};
  }
  let raw=await rawProject(id);
  const {p,approval}=await checkWrite(raw,cmd,approvalId);
  // One dispatch per approved record, independent of client retries or Telegram sessions.
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify([p.id,approval.id,cmd==="resume"?"resume":"dispatch"]))));
  digest[6]=(digest[6]&15)|64;digest[8]=(digest[8]&63)|128;
  requestId=uuid(hex(digest.slice(0,16)));
  const existing=await db("ohcc_operations",{request_id:"eq."+requestId,select:"request_id,task_id,command,phase,detail"});
  if(existing.length)return {ok:false,duplicate:true,error:"Это утверждение уже зарегистрировано. Повтор запрещён.",operation:existing[0]};
  await checkSibling(p);
  await db("ohcc_operations",{},"POST",{request_id:requestId,task_id:p.id,repository:p.repository,command:cmd,phase:"RESERVED"});
  let attempted=false;
  try {
    raw=await rawProject(id);
    const checked=await checkWrite(raw,cmd,approval.id);
    await checkSibling(checked.p);
    if(checked.approval.id!==approval.id||checked.p.repository!==p.repository||checked.p.branch!==p.branch) throw Error("Маршрут изменился");
    const isResume=cmd==="resume";
    const url=isResume?"https://app.all-hands.dev/api/v1/sandboxes/"+encodeURIComponent(raw.sandbox_id)+"/resume":agentEventUrl(raw,p.id);
    const instruction=checked.approval.body+"\n\nОграничения проекта: "+(checked.route.restriction??"")+"\nСохрани ТЗ, LOCKS, STOP-GATE, SMART R5.2. Не меняй модель, не используй платные ресурсы, не создавай среды, не меняй EDS. ID поручения OHCC:"+requestId;
    if(!isResume&&(!raw.session_api_key||typeof raw.session_api_key!=="string")) throw Error("Ключ сессии runtime отсутствует");
    attempted=true;
    const r=await fetch(url,{method:"POST",headers:isResume?{Authorization:"Bearer "+OH_KEY,Accept:"application/json"}:{"X-Session-API-Key":raw.session_api_key,"Content-Type":"application/json",Accept:"application/json"},body:isResume?undefined:JSON.stringify({role:"user",content:[{type:"text",text:instruction}],run:true}),redirect:"error",signal:AbortSignal.timeout(20000)});
    // Any non-2xx is treated as uncertain to prevent retries after ambiguous network or upstream failure.
    await patchOperation(requestId,r.ok?"ACCEPTED":"UNCERTAIN",r.ok?"HTTP accepted; проверка выполнения обязательна":"Ответ OpenHands требует сверки",r.status);
    return {ok:r.ok,phase:r.ok?"ACCEPTED":"UNCERTAIN",requestId,httpStatus:r.status,error:r.ok?undefined:"OpenHands HTTP "+r.status+"; повтор запрещён"};
  } catch(e) {
    await patchOperation(requestId,attempted?"UNCERTAIN":"REJECTED",attempted?"Неопределённый исход; повтор запрещён":"Отказ до отправки").catch(()=>{});
    if(attempted) throw Error("Исход отправки не подтверждён. Повтор запрещён; откройте историю.");
    throw e;
  }
}
async function reconcile(p:any) {
  const rows=await db("ohcc_operations",{task_id:"eq."+p.id,phase:"in.(ACCEPTED,UNCERTAIN,RESERVED)",select:"request_id,task_id,command,phase"});
  for(const row of rows) {
    if(row.command==="resume"&&["READY","RUNNING"].includes(p.sandbox)&&row.phase!=="RESERVED") {
      await patchOperation(row.request_id,"VERIFIED","Песочница доступна по live readback");
    } else if(row.command!=="resume"&&TERMINAL.has(p.execution)&&row.phase!=="RESERVED") {
      const items=await events(p.id,true);
      const marker="OHCC:"+row.request_id;
      const found=items.some(e=>e.kind==="MessageEvent"&&e.source==="user"&&JSON.stringify(e.message??e.content??{}).includes(marker));
      if(found) await patchOperation(row.request_id,"VERIFIED","Поручение найдено; среда в терминальном состоянии. QA не подтверждён.");
    }
  }
}

async function telegram(
  method: string,
  payload: Record<string, unknown>
) {
  if (!BOT_TOKEN) throw new Error("BOT_TOKEN отсутствует");

  const response = await requestWithDeadline(
    "https://api.telegram.org/bot" + BOT_TOKEN + "/" + method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error"
    }, "Telegram: "+method, ["getWebhookInfo","getMyCommands"].includes(method), 12000
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error("Telegram API HTTP " + response.status);
  }

  return result.result;
}

async function sendMessage(chatId: string, text: string) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text: text.slice(0, 4000),
    reply_markup: {
      inline_keyboard: [[{
        text: "OpenHands Control Center",
        web_app: { url: APP_URL }
      }]]
    }
  });
}

const GLOBAL_COMMANDS=new Set(["start","help","projects","sync","settings"]);
async function readiness(p:any, command="continue",approvalId="",knownRaw?:any){
  let route:any=null,approvals:any[]|null=null,reason:string|null=null,canApprove=false;
  try {
    const raw=knownRaw??await rawProject(p.id);const fresh=summarize(raw);
    route=await routeFor(fresh);
    if(!route){route=await intentRoute(fresh);canApprove=!!route&&route.stop_gate===false&&!raw.archived;throw Error("Живая привязка среды не подтверждена. Можно сохранить поручение, но не запускать.");}
    canApprove=route.stop_gate===false&&!raw.archived;
    const identity=route.auto_enabled===true?edsIdentity(fresh,route):fresh;
    if(route.auto_enabled!==true&&route.stop_gate===false){try{route=await routeAuthority(fresh,raw,route);}catch(e){throw e;}}
    approvals=await approvedCandidates(identity,route,command);
    if(route.stop_gate!==false)throw Error("STOP-GATE: проект защищён. Поручение не отправлено.");
    if(route.auto_enabled===true){
      approvals=approvals.filter(a=>a.source==="EDS");
      await edsWakeCheck(raw,identity,route,command,approvalId,approvals);
    }else{
      const r=route;canApprove=true;
      await checkWrite(raw,command,approvalId,{route:r,approvals});
      await checkSibling(fresh);
    }
  }catch(e){reason=e instanceof Error?e.message:"Не удалось подтвердить разрешение";}
  return {allowed:reason===null,reason,canApprove,currentApprovals:approvals?.length??null,approvals:(approvals??[]).map(a=>({id:a.id,source:a.source,command,expires:a.valid_until})),approvalBinding:route?{project:route.project_id,generation:route.generation,head:route.head_sha??null,restriction:route.restriction??null}:null,stopGate:route?.stop_gate??null,edsAuto:route?.auto_enabled??null,edsPriority:route?.priority??null,restriction:route?.restriction??null,decision:route?.decision??null};
}
function russianState(value:any){
  const names:Record<string,string>={RUNNING:"Работает",READY:"Готова",PAUSED:"Приостановлена",FINISHED:"Завершено",STOPPED:"Остановлено",STARTING:"Запускается",ERROR:"Ошибка",STUCK:"Зависание",UNKNOWN:"Не подтверждено",WAITING_FOR_CONFIRMATION:"Ожидает подтверждения",AWAITING_CONFIRMATION:"Ожидает подтверждения",ARCHIVED:"Архив",DELETING:"Удаляется",RESERVED:"Зарезервировано",ACCEPTED:"Принято сервером",UNCERTAIN:"Требует сверки",REJECTED:"Отклонено",VERIFIED:"Подтверждена доставка"};
  return names[String(value)]??"Не подтверждено";
}
function russianReport(data:any):string{
  if(!data.ok)return data.error||"Операция отклонена";
  const lines:string[]=[];
  if(data.commands)return Object.entries(data.commands).map(([k,v])=>"/"+k+" — "+v).join("\n");
  if(data.projects){lines.push("Проекты: "+data.projects.length,...data.projects.map((p:any)=>p.name+" — "+russianState(p.execution)+" / "+russianState(p.sandbox)+"\n"+p.id));if(data.next)lines.push("Есть следующая страница в Mini App.");}
  if(data.project){const p=data.project;lines.push(p.name,"Разработка: "+russianState(p.execution),"Среда: "+russianState(p.sandbox),"Ветка: "+(p.branch??"Не подтверждена"));}
  if(data.readiness){const r=data.readiness;lines.push("Запуск: "+(r.allowed?"разрешён после подтверждения":"запрещён"),"Действующих утверждений: "+(r.currentApprovals===null?"не проверено":r.currentApprovals),"STOP-GATE: "+(r.stopGate===null?"не подтверждён":r.stopGate?"включён":"выключен"));if(r.reason)lines.push(r.reason);}
  if(data.qa){lines.push("QA (данные EDS): "+(data.qa.pass??"?")+"/"+(data.qa.total??"?"),"Версия: "+(data.qa.checked??"не подтверждена"),"Целевая версия: "+(data.qa.head??"не подтверждена"));}
  if(Array.isArray(data.events))lines.push("События (последняя выборка): "+data.events.length,...data.events.slice(-8).map((e:any)=>(e.timestamp||"")+" — "+(e.kind||"Событие")+(e.exit_code===null?"":"; код "+e.exit_code)));
  if(data.eventsError)lines.push("События: "+data.eventsError);
  if(Array.isArray(data.operations))lines.push(data.operations.length?"История команд: "+data.operations.length:"История команд пуста",...data.operations.slice(0,12).map((o:any)=>(o.created_at||"")+" — "+(COMMANDS[o.command]??o.command)+": "+russianState(o.phase)));
  if(Array.isArray(data.edsRequests))lines.push("Запросы диспетчеру EDS: "+data.edsRequests.length,...data.edsRequests.slice(0,12).map((o:any)=>(o.created_at||"")+" — "+(COMMANDS[o.command]??o.command)+": "+(o.detail||o.status)));
  if(data.mode)lines.push("Режим EDS: "+(data.mode==="AUTO"?"автоматический":"ручной"),"STOP-GATE: "+(data.stopGate?"включён":"выключен"),"Приоритет EDS: "+data.priority);
  if("localPriority" in data)lines.push("Локальный приоритет: "+(data.localPriority??"не задан"),"Приоритет EDS: "+(data.edsPriority??"не задан"));
  if(data.scope)lines.push("Приоритет: "+data.priority,data.scope);
  if(data.version)lines.push("Версия: "+data.version,"Telegram: "+(data.botConfigured?"настроен":"не настроен"),"Webhook: "+(data.webhookRegistered?"зарегистрирован":"не подтверждён"),"OpenHands: "+(data.openhandsConfigured?"настроен":"не настроен"),"EDS: штатная очередь и проверка разрешений","Политика: APPROVED_ONLY");
  if(data.url)lines.push(data.url);
  if(data.phase)lines.push("Команда: "+russianState(data.phase),"ID: "+data.requestId);
  if(data.message)lines.push(data.message);
  return lines.join("\n")||"Операция выполнена";
}

async function localQueue(){
 const rows=await db("ohcc_approvals",{enabled:"eq.true",valid_until:"gt."+new Date().toISOString(),select:"id,task_id,command,repository,branch,valid_until,owner_id,created_at",limit:"100"});
 const prefs=await db("ohcc_preferences",{select:"task_id,priority,mode",limit:"1000"});
 if(!Array.isArray(rows)||!Array.isArray(prefs)||rows.length>=100||prefs.length>=1000)throw Error("Очередь не полностью прочитана");
 const local=rows.filter((a:any)=>a.owner_id===OWNER_ID).map((a:any)=>({...a,source:"OHCC",mode:prefs.find((p:any)=>p.task_id===a.task_id)?.mode??"MANUAL",priority:prefs.find((p:any)=>p.task_id===a.task_id)?.priority??1})).map(({owner_id,...a}:any)=>a);
 const [edsRows,routes]=await Promise.all([
  db("eds_v6_approved",{enabled:"eq.true",valid_until:"gt."+new Date().toISOString(),zero_cost_verified:"eq.true",locks_verified:"eq.true",select:"id,project_id,task_id,repository,branch,generation,head_sha,model_name,body,valid_until",limit:"100"}),
  db("eds_v6_routes",{select:"project_id,task_id,repository,branch,generation,head_sha,model_name,auto_enabled,stop_gate,priority",limit:"1000"})
 ]);
 if(!Array.isArray(edsRows)||!Array.isArray(routes)||edsRows.length>=100||routes.length>=1000)throw Error("Очередь EDS не полностью прочитана");
 const eds:any[]=[];
 for(const a of edsRows){
   const route=routes.find((r:any)=>r.task_id===a.task_id&&r.project_id===a.project_id);
   if(!route||route.auto_enabled!==true)continue;
   try{const task_id=normalizeId(a.task_id),p={repository:route.repository,branch:route.branch};if(!currentApproval(a,p,route))continue;const match=/^OHCC_COMMAND: ([a-z]+)\n/.exec(a.body);const command=match?match[1]:"continue";if(!WRITE_COMMANDS.has(command))continue;
    eds.push({id:a.id,task_id,repository:a.repository,branch:a.branch,command,valid_until:a.valid_until,source:"EDS",mode:"AUTO",priority:route.priority??0,stopGate:route.stop_gate});
   }catch{}
 }
 return [...local,...eds].sort((a:any,b:any)=>b.priority-a.priority||String(a.created_at||a.valid_until).localeCompare(String(b.created_at||b.valid_until)));
}
async function runNext(approved:boolean){
 if(!approved)throw Error("Требуется подтверждение запуска очереди владельцем");
 const queue=(await localQueue()).filter((a:any)=>a.mode==="AUTO");
 if(!queue.length)return {ok:true,message:"Нет действующих поручений в режиме AUTO."};
 for(const a of queue){
   const p=await getProject(a.task_id),r=await readiness(p,a.command,a.id);
   if(!r.allowed)continue;
   // One command per request, deterministic approval-based reservation handles concurrent clicks.
   return a.source==="EDS"?await requestEdsWake(a.command,a.task_id,true,crypto.randomUUID(),a.id):await writeCommand(a.command,a.task_id,true,crypto.randomUUID(),a.id);
 }
 return {ok:false,error:"Нет поручения, прошедшего проверки STOP-GATE, EDS, состояния и стоимости."};
}
async function execute(command:string,id="",approved=false,requestId="",priority?:number,approvalId=""):Promise<any> {
  if(!Object.hasOwn(COMMANDS,command)) throw Error("Неизвестная команда");
  if(command==="start"||command==="help") return {ok:true,commands:COMMANDS};
  if(command==="projects"||command==="sync") return {ok:true,...await listProjects()};
  if(command==="settings") {let webhookRegistered=false;try{const info=await telegram("getWebhookInfo",{});webhookRegistered=info.url===SUPABASE_URL+"/functions/v1/openhands-control-center/webhook";}catch{} return {ok:true,version:"3.7",webhookRegistered,ownerConfigured:!!OWNER_ID,botConfigured:!!BOT_TOKEN,openhandsConfigured:!!OH_KEY,webhookConfigured:!!WEBHOOK_SECRET,writeEnabled:ENV("OHCC_WRITE_DISABLED")!=="true",edsReadOnly:false};}
  if(command==="create"||command==="stop") throw Error("Запрещено владельцем: не создавать среды и не останавливать RUNNING");
  if(!id) throw Error("Выберите разработчика");
  const p=await getProject(id);
  if(command==="github") {if(!p.repository)throw Error("Репозиторий не подтверждён"); return {ok:true,url:"https://github.com/"+p.repository};}
  if(command==="status") {try{await reconcile(p)}catch{/* Status remains available without journal or events. */} return {ok:true,project:p};}
  if(command==="history") {const [operations,edsRequests]=await Promise.all([db("ohcc_operations",{task_id:"eq."+p.id,order:"created_at.desc",limit:"100",select:"request_id,command,phase,created_at,updated_at,http_status,detail"}),db("ohcc_eds_requests",{task_id:"eq."+p.id,order:"created_at.desc",limit:"100",select:"request_id,command,status,detail,created_at,updated_at"})]);return {ok:true,operations,edsRequests};}
  if(command==="priority"){
    if(priority===undefined){
      const local=await db("ohcc_preferences",{task_id:"eq."+p.id,select:"priority"});
      const route=await routeFor(p);
      return {ok:true,localPriority:local[0]?.priority??null,edsPriority:route?.priority??null,message:"Локальный приоритет используется для порядка проектов в Control Center. EDS не изменяется."};
    }
    if(!approved||!Number.isInteger(priority)||Number(priority)<1||Number(priority)>100)throw Error("Введите локальный приоритет от 1 до 100 и подтвердите");
    await db("ohcc_preferences",{on_conflict:"task_id"},"POST",{task_id:p.id,priority,updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=representation");
    return {ok:true,priority,scope:"Только Control Center; EDS не изменён"};
  }
  if(command==="auto"||command==="manual"||command==="locks"){
    const r=await routeFor(p);
    if(!r)throw Error("Маршрут EDS не подтверждён");
    const prefs=await db("ohcc_preferences",{task_id:"eq."+p.id,select:"mode,priority"});
    let localMode=prefs[0]?.mode??"MANUAL";
    if(command!=="locks"&&approved){
      if(command==="auto"&&(r.auto_enabled!==false||r.stop_gate!==false))throw Error("EDS/STOP-GATE не разрешает независимый AUTO");
      localMode=command==="auto"?"AUTO":"MANUAL";
      await db("ohcc_preferences",{on_conflict:"task_id"},"POST",{task_id:p.id,priority:prefs[0]?.priority??1,mode:localMode,updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=representation");
    }
    return {ok:true,mode:r.auto_enabled?"AUTO":"MANUAL",localMode,stopGate:r.stop_gate,restriction:r.restriction,decision:r.decision,priority:r.priority,message:"Режим Control Center: "+localMode+". EDS не изменён. Фоновый запуск не включён."};
  }
  if(command==="diagnose"||command==="report"){
    const [route,timelineResult,ready]=await Promise.all([routeFor(p).catch(()=>null),events(p.id).then(items=>({timeline:eventSummary(items),error:null})).catch(e=>({timeline:null,error:e instanceof Error?e.message:"События недоступны"})),readiness(p).catch(()=>null)]);
    const timeline=timelineResult.timeline,eventsError=timelineResult.error;
    return {ok:true,project:p,readiness:ready,events:timeline,eventsError,qa:route?{pass:route.pass_count,total:route.total_count,head:route.head_sha,checked:route.checked_sha,decision:route.decision}:null,qaSource:"Сохранённые данные EDS; не независимая проверка"};
  }
  if(WRITE_COMMANDS.has(command)){
    const route=await routeFor(p);
    if(route?.auto_enabled===true)return requestEdsWake(command,id,approved,requestId,approvalId);
    return writeCommand(command,id,approved,requestId,approvalId);
  }
  throw Error("Команда не реализована");
}

async function stableRequestId(initData:string,command:string,id:string) {
  const b=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify([initData,command,id.replaceAll("-","").toLowerCase()]))));
  b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  return uuid(hex(b.slice(0,16)));
}

async function alertOwner(n:any,test=false){
  const u=new URL(APP_URL);u.searchParams.set("project",normalizeId(n.task_id));
  const prefix=test?"Диагностика уведомлений (не новое событие)":n.execution==="UNKNOWN"?"⚠️ Среда приостановлена; исполнение не подтверждено":"⚠️ Разработчик остановился";
  const detail=n.execution==="UNKNOWN"?"Среда приостановлена; статус исполнения не подтверждён.":"Разработка: "+russianState(n.execution);
  let instruction="Откройте проект, чтобы проверить возможность запуска утверждённого поручения.";
  try{const routes=await db("eds_v6_routes",{task_id:"eq."+uuid(n.task_id),select:"repository,branch,auto_enabled,stop_gate"});
  const route=routes.length===1&&routes[0].repository===n.repository&&routes[0].branch===n.branch?routes[0]:null;
  if(route?.stop_gate===true)instruction="STOP-GATE: запуск не разрешён. Можно открыть отчёт.";
  else if(route?.auto_enabled===true)instruction="Проект управляется EDS. Запуск возможен через штатный диспетчер при действующем утверждении.";
  }catch{}
  const msg=[prefix,n.repository,"Ветка: "+(n.branch||"Не определена"),detail,"Среда: "+russianState(n.sandbox),"Время проверки: "+new Date(n.detected_at||Date.now()).toLocaleString("ru-RU",{timeZone:"Europe/Madrid"}),instruction].join("\n");
  try{
    const sent=await telegram("sendMessage",{chat_id:OWNER_ID,text:msg,reply_markup:{inline_keyboard:[[{text:"Открыть проект и проверить доступность запуска",web_app:{url:u.toString()}}]]}});
    if(!Number.isSafeInteger(sent?.message_id))throw Error("Telegram did not confirm delivery");
    await db("ohcc_notifications",{id:"eq."+n.id},"PATCH",{delivery:"SENT",telegram_message_id:sent.message_id});
    return true;
  }catch{
    try{await db("ohcc_notifications",{id:"eq."+n.id},"PATCH",{delivery:"UNCERTAIN"});}catch{}
    return false;
  }
}
async function monitorStops(req:Request,body:any){
  const token=req.headers.get("X-OHCC-Monitor-Secret")||"";
  if(!/^[a-f0-9]{64}$/.test(token))return fail("Unauthorized monitor",401);
  const config=await db("ohcc_monitor_config",{id:"eq.1",select:"secret"});
  if(!config?.[0]?.secret||!equal(token,config[0].secret))return fail("Unauthorized monitor",401);
  const sampled_at=new Date().toISOString();
  const projects:any[]=[];let cursor="";const seen=new Set<string>();
  const routes=await db("eds_v6_routes",{select:"task_id,repository,branch"});
  const identities=new Map<string,any>();for(const r of routes){try{const id=normalizeId(r.task_id);if(identities.has(id))identities.set(id,null);else identities.set(id,r);}catch{}}
  for(let page=0;page<10;page++){
    const data=await listProjects(cursor);
    for(const p of data.projects)if(!seen.has(p.id)){seen.add(p.id);const route=identities.get(p.id);projects.push({...p,repository:p.repository||p.registeredRepository||safeRepo(route?.repository)||("Репозиторий не подтверждён · "+p.id.slice(0,8)),branch:p.branch||p.registeredBranch||safeBranch(route?.branch)});}
    if(!data.next){cursor="";break;}
    if(data.next===cursor)throw Error("Повтор курсора мониторинга");
    cursor=data.next;
  }
  if(cursor)throw Error("Список мониторинга неполный");
  if(!projects.length)throw Error("Нет подтверждённых проектов");
  const notices=await db("rpc/ohcc_observe_states",{},"POST",{items:projects,sampled_at});
  if(!Array.isArray(notices))throw Error("Некорректный ответ журнала");
  // Diagnostic sends only an observed current status, explicitly not a newly detected event.
  if(body.test===true){
    const p=projects.find(p=>p.repository.startsWith("tctrust24/SOVA-")&&(TERMINAL.has(p.execution)||p.sandbox==="PAUSED"));
    if(!p)throw Error("Нет подтверждённой остановленной или приостановленной среды для диагностики");
    const rows=await db("ohcc_notifications",{},"POST",{task_id:p.id,repository:p.repository,branch:p.branch,execution:p.execution,sandbox:p.sandbox,is_test:true});
    notices.push(rows[0]);
  }
  let delivered=0;
  for(const n of notices)if(await alertOwner(n,n.is_test===true))delivered++;
  return json({ok:true,scanned:projects.length,detected:notices.length,delivered,test:body.test===true});
}

Deno.serve(async (req: Request) => {
  const path = new URL(req.url).pathname;
  if(!path.endsWith("/webhook")&&req.headers.has("Origin")&&req.headers.get("Origin")!=="https://tctrust24.github.io") return fail("Forbidden",403);
  if (req.method === "OPTIONS") {
    if (req.headers.get("Origin") !== "https://tctrust24.github.io") return fail("Forbidden", 403);
    return new Response(null, {status:204, headers:{"Access-Control-Allow-Origin":"https://tctrust24.github.io","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"}});
  }

  try {
    if (req.method === "GET" && path.endsWith("/health")) return json({ok:true,version:"3.7",commands:Object.keys(COMMANDS).length,policy:"APPROVED_ONLY"});
    if (req.method === "GET") return Response.redirect(APP_URL, 302);

    if (req.method !== "POST") {
      return fail("Method not allowed", 405);
    }

    const raw = await req.text();

    if (raw.length > 65536) {
      return fail("Request too large", 413);
    }

    const body = JSON.parse(raw);
    if(!body||typeof body!=="object"||Array.isArray(body)) return fail("Некорректный запрос");

    if (path.endsWith("/monitor")) return await monitorStops(req,body);
    if (path.endsWith("/webhook")) {
      const provided =
        req.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";

      if (!WEBHOOK_SECRET || !equal(provided, WEBHOOK_SECRET)) {
        return fail("Unauthorized webhook", 401);
      }

      const message = body.message;

      if (
        !message ||
        String(message.from?.id) !== OWNER_ID ||
        message.chat?.type !== "private"
      ) {
        return json({ ok: true });
      }

      const chatId = String(message.chat.id);
      const text = String(message.text || "").trim();
      const parts = text.split(/\s+/);
      const command = parts[0]
        .replace(/^\//, "")
        .split("@")[0];

      if (command === "start" || command === "help") {
        await sendMessage(
          chatId,
          "OpenHands Control Center\n\n" +
          "Откройте приложение для управления проектами.\n\n" +
          Object.entries(COMMANDS)
            .map(([key, value]) => "/" + key + " — " + value)
            .join("\n")
        );

        return json({ ok: true });
      }

      // Изменяющие операции доступны только из Mini App.
      if (WRITE_COMMANDS.has(command)) {
        await sendMessage(
          chatId,
          "Для отправки утверждённого поручения откройте Mini App, выберите разработчика и подтвердите команду. STOP-GATE и APPROVED_ONLY обязательны."
        );

        return json({ ok: true });
      }

      try {
        const data = await execute(command, parts[1] || "");

        await sendMessage(
          chatId,
          russianReport(data)
        );
      } catch (error) {
        await sendMessage(
          chatId,
          error instanceof TypeError ? "Сетевая ошибка" : error instanceof Error ? error.message.replace(/https?:\/\/[^\s]+/g,"[адрес скрыт]") : "Ошибка"
        );
      }

      return json({ ok: true });
    }

    if (!(await authorize(typeof body.initData==="string"?body.initData:""))) {
      return fail("Доступ запрещён", 401);
    }

    if(body.action==="webhook_status"||body.action==="webhook_setup"){
      const expected="https://aijfmwnwohsrvaggznve.supabase.co/functions/v1/openhands-control-center/webhook";
      if(!BOT_TOKEN||!OWNER_ID||!WEBHOOK_SECRET) return fail("Не настроены обязательные секреты",503);
      const old=await telegram("getWebhookInfo",{});
      if(!old||typeof old.url!=="string") return fail("Некорректный ответ Telegram",502);
      if(body.action==="webhook_setup"){
        if(body.approved!==true) return fail("Требуется подтверждение владельца",403);
        if(!/^[A-Za-z0-9_-]{1,256}$/.test(WEBHOOK_SECRET)) return fail("Некорректный формат секрета webhook");
        if(old.url&&old.url!==expected) return fail("У бота уже настроен другой webhook. Он не был изменён.",409);
        const accepted=await telegram("setWebhook",{url:expected,secret_token:WEBHOOK_SECRET,allowed_updates:["message"],drop_pending_updates:false});
        if(accepted!==true) return fail("Telegram не подтвердил регистрацию",502);
      }
      const info=body.action==="webhook_setup"?await telegram("getWebhookInfo",{}):old;
      return json({ok:true,webhookRegistered:info.url===expected,otherWebhook:!!info.url&&info.url!==expected,pendingUpdates:Number.isInteger(info.pending_update_count)?info.pending_update_count:null,lastErrorAt:Number.isInteger(info.last_error_date)?new Date(info.last_error_date*1000).toISOString():null,message:info.url===expected?"Webhook зарегистрирован. Для проверки доставки отправьте боту /help.":"Webhook не зарегистрирован."});
    }

    if(body.action==="notifications") {
      const config=await db("ohcc_monitor_config",{id:"eq.1",select:"last_scan,scanned"});
      const notices=await db("ohcc_notifications",{select:"task_id,repository,branch,execution,sandbox,detected_at,delivery,is_test",order:"detected_at.desc",limit:"50"});
      return json({ok:true,monitor:config[0]||null,notifications:notices});
    }
    if (body.action === "list") {
      return json({
        ok: true,
        ...(await listProjects(String(body.cursor || "")))
      });
    }

    if(body.action==="queue")return json({ok:true,queue:await localQueue(),intents:await ownerIntents()});
    if(body.action==="run_next"){const result=await runNext(body.approved===true);return json({...result,text:russianReport(result)});}
    if(body.action==="approve_instruction")return json(await createApproval(String(body.id||""),String(body.command||""),body.instruction,body.approved===true,body.locksAttested===true,body.binding));
    if(body.action==="preflight"){
      const cmd=String(body.command||"");if(!WRITE_COMMANDS.has(cmd))return fail("Команда не требует запуска");
      const raw=await rawProject(String(body.id||"")),p=summarize(raw);return json({ok:true,project:p,readiness:await readiness(p,cmd,String(body.approvalId||""),raw)});
    }
    if (body.action === "command") {
      const data=await execute(
          String(body.command || ""),
          String(body.id || ""),
          body.approved === true,
          body.requestId ? String(body.requestId) : await stableRequestId(body.initData,String(body.command||""),String(body.id||"")),
          body.priority,
          String(body.approvalId||"")
        );
      return json({...data,text:russianReport(data)});
    }

    return fail("Неизвестная операция");
  } catch (error) {
    return fail(
      transient(error) ? "TIMEOUT: сервис не ответил вовремя. Если это запуск, не повторяйте его до проверки истории." : error instanceof Error ? error.message.replace(/https?:\/\/[^\s]+/g,"[адрес скрыт]") : "Внутренняя ошибка",
      400
    );
  }
});


