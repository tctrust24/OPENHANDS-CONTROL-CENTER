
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

  return {
    id,
    repository,
    name: repository?.split("/")[1] || "Без репозитория",
    branch: safeBranch(raw.selected_branch || raw.branch),
    execution: safeState(raw.execution_status),
    sandbox: safeState(raw.sandbox_status)
  };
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

  const response = await fetch(url, {
    headers: {
      Authorization: "Bearer " + OH_KEY,
      Accept: "application/json"
    },
    redirect: "error",
    signal: AbortSignal.timeout(10000)
  });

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
      const p=summarize(item); if(p.repository) projects.push(p);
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
  const r=await fetch(url,{method,headers:{apikey:DB_KEY,Authorization:"Bearer "+DB_KEY,"Content-Type":"application/json",Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(8000)});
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
  const rows=await db("eds_v6_routes",{task_id:"eq."+uuid(p.id),select:"project_id,repository,branch,auto_enabled,stop_gate,restriction,model_name,priority,decision,pass_count,total_count,head_sha,checked_sha,cost_seen,standing_order,generation"});
  if(!Array.isArray(rows)||rows.length!==1) return null;
  const r=rows[0];
  return r.repository===p.repository&&r.branch===p.branch?r:null;
}
async function events(id:string) {
  const raw=await openhands("/api/v1/conversation/"+normalizeId(id)+"/events/search",{limit:"50"});
  const items=Array.isArray(raw)?raw:raw?.items;
  if(!Array.isArray(items)) throw Error("Формат событий не подтверждён");
  return items;
}
function eventSummary(items:any[]) {
  // Do not return arbitrary event bodies, session credentials, prompts or shell output.
  return items.map(x=>({id:typeof x.id==="string"&&UUID.test(x.id)?x.id:null,kind:safeText(x.kind,60),source:safeText(x.source,30),timestamp:safeText(x.timestamp,50),exit_code:Number.isInteger(x.observation?.exit_code)?x.observation.exit_code:null}));
}
async function checkWrite(raw:any, cmd:string) {
  const p=summarize(raw);
  if(!p.repository||!p.branch) throw Error("Репозиторий и ветка не подтверждены");
  const route=await routeFor(p);
  if(raw.archived===true) throw Error("Архивная среда");
  if(!route||route.stop_gate!==false||route.auto_enabled!==false||route.decision!=="AUTO_OFF") throw Error("STOP-GATE, AUTO EDS или неизвестный маршрут: запись запрещена");
  if(ENV("OHCC_WRITE_ENABLED")!=="true"||!ENV("OHCC_APPROVED_TASKS").split(",").map(x=>x.trim().replaceAll("-","").toLowerCase()).includes(p.id)) throw Error("Не утверждена независимая запись для этой среды");
  if(route.model_name!==ZERO_MODEL||!exactZero(route.cost_seen)||!exactZero(raw.metrics?.accumulated_cost)||Object.values(raw.metrics?.cost_by_currency||{}).some(v=>!exactZero(v))) throw Error("Не подтверждена конфигурация 0 USD");
  const model=raw.model_name??raw.llm_model??raw.model;
  if(model!==ZERO_MODEL) throw Error("Модель отличается от утверждённой");
  const legacy=await db("eds_projects",{project_id:"eq."+route.project_id,select:"auto_enabled,pending_instruction,lock_until,dispatch_status"});
  if(legacy.length!==1||legacy.some((x:any)=>x.auto_enabled!==false||x.pending_instruction||x.lock_until&&Date.parse(x.lock_until)>Date.now()||!["IDLE","DISABLED","AUTO_OFF"].includes(x.dispatch_status))) throw Error("EDS имеет действующую очередь или блокировку");
  if(cmd==="resume") {
    // UNKNOWN is normal for paused sandboxes but cannot be assumed safe.
    if(p.sandbox!=="PAUSED"||!TERMINAL.has(p.execution)) throw Error("Возобновление: требуется подтверждённый завершённый/остановленный статус");
    if(typeof raw.sandbox_id!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(raw.sandbox_id)) throw Error("ID песочницы не подтверждён");
  } else if(!TERMINAL.has(p.execution)||!["READY","RUNNING"].includes(p.sandbox)) throw Error("Среда занята или не готова: "+p.execution+"/"+p.sandbox);
  const approvals=await db("eds_v6_approved",{task_id:"eq."+uuid(p.id),enabled:"eq.true",zero_cost_verified:"eq.true",locks_verified:"eq.true",select:"id,project_id,task_id,repository,branch,generation,head_sha,model_name,body,valid_until"});
  const matches=approvals.filter((a:any)=>a.project_id===route.project_id&&a.repository===p.repository&&a.branch===p.branch&&String(a.generation)===String(route.generation)&&a.head_sha===route.head_sha&&/^[a-f0-9]{40}$/i.test(a.head_sha||"")&&a.model_name===ZERO_MODEL&&Date.parse(a.valid_until)>Date.now()&&typeof a.body==="string"&&a.body.trim().length>0&&a.body.length<=12000);
  if(cmd==="continue"){for(let i=matches.length-1;i>=0;i--) if(matches[i].body.startsWith("OHCC_COMMAND: ")&&!matches[i].body.startsWith("OHCC_COMMAND: continue\n"))matches.splice(i,1);}
  if(cmd!=="continue"&&cmd!=="resume") {
    // Narrow, explicit command scope in the existing approved instruction; never infer from free text.
    for(let i=matches.length-1;i>=0;i--) if(!matches[i].body.startsWith("OHCC_COMMAND: "+cmd+"\n")) matches.splice(i,1);
  }
  if(matches.length!==1) throw Error("Нет единственного актуального утверждённого поручения с проверкой LOCKS и 0 USD");
  return {p,route,approval:matches[0]};
}
async function checkSibling(p:any) {
  const seen=new Set<string>(); let cursor="";
  do {
    const page=await listProjects(cursor);
    if(page.projects.some((q:any)=>q.id!==p.id&&q.repository?.toLowerCase()===p.repository?.toLowerCase()&&(ACTIVE.has(q.execution)||q.sandbox==="STARTING"))) throw Error("Существует работающая или неопределённая среда того же репозитория");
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
async function writeCommand(cmd:string,id:string,approved:boolean,requestId:string) {
  if(!approved||!UUID.test(requestId)) throw Error("Требуется подтверждение владельца и уникальный ID команды");
  const prior=await db("ohcc_operations",{request_id:"eq."+requestId,select:"request_id,task_id,command,phase,detail"});
  if(prior.length) {
    if(prior[0].task_id!==normalizeId(id)||prior[0].command!==cmd) throw Error("ID команды уже используется");
    return {ok:["ACCEPTED","VERIFIED"].includes(prior[0].phase),operation:prior[0],duplicate:true,error:["ACCEPTED","VERIFIED"].includes(prior[0].phase)?undefined:"Команда уже зарегистрирована; повтор запрещён"};
  }
  let raw=await rawProject(id);
  const {p,approval}=await checkWrite(raw,cmd);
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
    const checked=await checkWrite(raw,cmd);
    await checkSibling(checked.p);
    if(checked.approval.id!==approval.id||checked.p.repository!==p.repository||checked.p.branch!==p.branch) throw Error("Маршрут изменился");
    const isResume=cmd==="resume";
    const url=isResume?"https://app.all-hands.dev/api/v1/sandboxes/"+encodeURIComponent(raw.sandbox_id)+"/resume":agentEventUrl(raw,p.id);
    const instruction=checked.approval.body+"\n\nСохрани ТЗ, LOCKS, STOP-GATE, SMART R5.2. Не меняй модель, не используй платные ресурсы, не создавай среды, не меняй EDS. ID поручения OHCC:"+requestId;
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
      const items=await events(p.id);
      const marker="OHCC:"+row.request_id;
      const found=items.some(e=>e.kind==="MessageEvent"&&e.source==="user"&&JSON.stringify(e.message??{}).includes(marker));
      if(found) await patchOperation(row.request_id,"VERIFIED","Поручение найдено; среда в терминальном состоянии. QA не подтверждён.");
    }
  }
}

async function telegram(
  method: string,
  payload: Record<string, unknown>
) {
  if (!BOT_TOKEN) throw new Error("BOT_TOKEN отсутствует");

  const response = await fetch(
    "https://api.telegram.org/bot" + BOT_TOKEN + "/" + method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(10000)
    }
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
async function readiness(p:any, command="continue"){
  const route=await routeFor(p);
  const approvals=await db("eds_v6_approved",{task_id:"eq."+uuid(p.id),enabled:"eq.true",zero_cost_verified:"eq.true",locks_verified:"eq.true",select:"id,project_id,repository,branch,generation,head_sha,model_name,valid_until"});
  const current=Array.isArray(approvals)?approvals.filter((a:any)=>route&&a.project_id===route.project_id&&a.repository===p.repository&&a.branch===p.branch&&String(a.generation)===String(route.generation)&&a.head_sha===route.head_sha&&a.model_name===ZERO_MODEL&&Date.parse(a.valid_until)>Date.now()).length:0;
  let reason:string|null=null;
  try { const raw=await rawProject(p.id); await checkWrite(raw,command); await checkSibling(p); }
  catch(e){reason=e instanceof Error?e.message:"Не удалось подтвердить разрешение";}
  return {allowed:reason===null,reason,currentApprovals:current,stopGate:route?.stop_gate??null,edsAuto:route?.auto_enabled??null,edsPriority:route?.priority??null,restriction:route?.restriction??null,decision:route?.decision??null};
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
  if(data.readiness){const r=data.readiness;lines.push("Запуск: "+(r.allowed?"разрешён после подтверждения":"запрещён"),"Действующих утверждений: "+r.currentApprovals,"STOP-GATE: "+(r.stopGate===null?"не подтверждён":r.stopGate?"включён":"выключен"));if(r.reason)lines.push(r.reason);}
  if(data.qa){lines.push("QA (данные EDS): "+(data.qa.pass??"?")+"/"+(data.qa.total??"?"),"Версия: "+(data.qa.checked??"не подтверждена"),"Целевая версия: "+(data.qa.head??"не подтверждена"));}
  if(Array.isArray(data.events))lines.push("События (последняя выборка): "+data.events.length,...data.events.slice(-8).map((e:any)=>(e.timestamp||"")+" — "+(e.kind||"Событие")+(e.exit_code===null?"":"; код "+e.exit_code)));
  if(data.eventsError)lines.push("События: "+data.eventsError);
  if(Array.isArray(data.operations))lines.push(data.operations.length?"История команд: "+data.operations.length:"История команд пуста",...data.operations.slice(0,12).map((o:any)=>(o.created_at||"")+" — "+(COMMANDS[o.command]??o.command)+": "+russianState(o.phase)));
  if(data.mode)lines.push("Режим EDS: "+(data.mode==="AUTO"?"автоматический":"ручной"),"STOP-GATE: "+(data.stopGate?"включён":"выключен"),"Приоритет EDS: "+data.priority);
  if("localPriority" in data)lines.push("Локальный приоритет: "+(data.localPriority??"не задан"),"Приоритет EDS: "+(data.edsPriority??"не задан"));
  if(data.scope)lines.push("Приоритет: "+data.priority,data.scope);
  if(data.version)lines.push("Версия: "+data.version,"Telegram: "+(data.botConfigured?"настроен":"не настроен"),"Webhook: "+(data.webhookRegistered?"зарегистрирован":"не подтверждён"),"OpenHands: "+(data.openhandsConfigured?"настроен":"не настроен"),"EDS: только чтение","Политика: APPROVED_ONLY");
  if(data.url)lines.push(data.url);
  if(data.phase)lines.push("Команда: "+russianState(data.phase),"ID: "+data.requestId);
  if(data.message)lines.push(data.message);
  return lines.join("\n")||"Операция выполнена";
}

async function execute(command:string,id="",approved=false,requestId="",priority?:number):Promise<any> {
  if(!Object.hasOwn(COMMANDS,command)) throw Error("Неизвестная команда");
  if(command==="start"||command==="help") return {ok:true,commands:COMMANDS};
  if(command==="projects"||command==="sync") return {ok:true,...await listProjects()};
  if(command==="settings") {let webhookRegistered=false;try{const info=await telegram("getWebhookInfo",{});webhookRegistered=info.url===SUPABASE_URL+"/functions/v1/openhands-control-center/webhook";}catch{} return {ok:true,version:"3.2",webhookRegistered,ownerConfigured:!!OWNER_ID,botConfigured:!!BOT_TOKEN,openhandsConfigured:!!OH_KEY,webhookConfigured:!!WEBHOOK_SECRET,writeEnabled:ENV("OHCC_WRITE_ENABLED")==="true",edsReadOnly:true};}
  if(command==="create"||command==="stop") throw Error("Запрещено владельцем: не создавать среды и не останавливать RUNNING");
  if(!id) throw Error("Выберите разработчика");
  const p=await getProject(id);
  if(command==="github") {if(!p.repository)throw Error("Репозиторий не подтверждён"); return {ok:true,url:"https://github.com/"+p.repository};}
  if(command==="status") {try{await reconcile(p)}catch{/* Status remains available without journal or events. */} return {ok:true,project:p};}
  if(command==="history") return {ok:true,operations:await db("ohcc_operations",{task_id:"eq."+p.id,order:"created_at.desc",limit:"100",select:"request_id,command,phase,created_at,updated_at,http_status,detail"})};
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
    return {ok:true,mode:r.auto_enabled?"AUTO":"MANUAL",stopGate:r.stop_gate,restriction:r.restriction,decision:r.decision,priority:r.priority,message:"Фактические настройки EDS; изменения запрещены владельцем."};
  }
  if(command==="diagnose"||command==="report"){
    const route=await routeFor(p);
    let timeline:any=null,eventsError:string|null=null;
    try{timeline=eventSummary(await events(p.id))}catch(e){eventsError=e instanceof Error?e.message:"События недоступны";}
    let ready:any=null;try{ready=await readiness(p)}catch{}
    return {ok:true,project:p,readiness:ready,events:timeline,eventsError,qa:route?{pass:route.pass_count,total:route.total_count,head:route.head_sha,checked:route.checked_sha,decision:route.decision}:null,qaSource:"Сохранённые данные EDS; не независимая проверка"};
  }
  if(WRITE_COMMANDS.has(command))return writeCommand(command,id,approved,requestId);
  throw Error("Команда не реализована");
}

async function stableRequestId(initData:string,command:string,id:string) {
  const b=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify([initData,command,id.replaceAll("-","").toLowerCase()]))));
  b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  return uuid(hex(b.slice(0,16)));
}
Deno.serve(async (req: Request) => {
  const path = new URL(req.url).pathname;
  if(!path.endsWith("/webhook")&&req.headers.has("Origin")&&req.headers.get("Origin")!=="https://tctrust24.github.io") return fail("Forbidden",403);
  if (req.method === "OPTIONS") {
    if (req.headers.get("Origin") !== "https://tctrust24.github.io") return fail("Forbidden", 403);
    return new Response(null, {status:204, headers:{"Access-Control-Allow-Origin":"https://tctrust24.github.io","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"}});
  }

  try {
    if (req.method === "GET" && path.endsWith("/health")) return json({ok:true,version:"3.2",commands:Object.keys(COMMANDS).length,policy:"APPROVED_ONLY"});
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

    if (body.action === "list") {
      return json({
        ok: true,
        ...(await listProjects(String(body.cursor || "")))
      });
    }

    if(body.action==="preflight"){
      const cmd=String(body.command||"");if(!WRITE_COMMANDS.has(cmd))return fail("Команда не требует запуска");
      const p=await getProject(String(body.id||""));return json({ok:true,project:p,readiness:await readiness(p,cmd)});
    }
    if (body.action === "command") {
      const data=await execute(
          String(body.command || ""),
          String(body.id || ""),
          body.approved === true,
          body.requestId ? String(body.requestId) : await stableRequestId(body.initData,String(body.command||""),String(body.id||"")),
          body.priority
        );
      return json({...data,text:russianReport(data)});
    }

    return fail("Неизвестная операция");
  } catch (error) {
    return fail(
      error instanceof TypeError ? "Сетевая ошибка" : error instanceof Error ? error.message.replace(/https?:\/\/[^\s]+/g,"[адрес скрыт]") : "Внутренняя ошибка",
      400
    );
  }
});

