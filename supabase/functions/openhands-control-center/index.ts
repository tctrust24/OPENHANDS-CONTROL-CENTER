import { parseVersionManifest } from "./v7/version-manifest.mjs";
import {verifyPublishedTestBuild} from "./v7/build-proof.mjs";
import {engineeringDispatch} from "./v7/engineering-dispatch.mjs";
import {confirmedBranch} from "./v7/confirmed-branch.mjs";
import {verifyAncestry, provenBranches} from "./v7/verify.mjs";
import { readiness as v7Readiness, validateProjectPlan, isCC7Repository, reportMatchesPlan, projectStages, stageCriteriaIds, CC7_FINAL_INTEGRATION_STAGE } from "./v7/readiness.mjs";
import {nextTransition, repeatGuard, validateMatrix} from "./v7/controller.mjs";
import { processStopNotice } from "./v7/stop-delivery.mjs";
import { renderStopReport, panelProjection } from "./v7/reports.mjs";
import { stopReportDelivery } from "./v7/reports.mjs";
import { prepareAnswerArtifact, artifactSummary, answerPart, assembleParts } from "./v7/answer-artifact.mjs";
import { boundStopReport } from "./v7/report-pipeline.mjs";
import { observedAnswerAnalysis, analyzerQuotaStatus } from "./v7/ai-adapter.mjs";
import { redact, redactAnswer } from "./v7/redact.mjs";
import { journalEntry } from "./v7/diagnostics.mjs";
import { legacyVerification } from "./v7/binding.mjs";
import { mapConversationItem } from "./v7/provider-map.mjs";
import { discoverCatalog, validateSelection, verifyProjectIdentity } from "./v7/catalog.mjs";
import { validateReconcile, reconcileView } from "./v7/queue.mjs";
import { verifyDefectQA } from "./v7/defect-qa.mjs";
import { createDefect, assignDefect, markFixed, verifyDefect, includeInBuild, closeDefect, reopenDefect, registrySummary, byNumberDesc, formatNumber } from "./v7/defects.mjs";
import { handleUpdate as v7ChatUpdate, newChatState } from "./v7/chat.mjs";
// OpenHands Control Center 5.2 · independent Telegram Supabase.
// Required secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_OWNER_ID, OPENHANDS_API_KEY,
// TELEGRAM_WEBHOOK_SECRET, OHCC_GITHUB_READ_TOKEN, OHCC_WRITE_DISABLED,
// OHCC_AUTO_ENABLED. Only this project, Telegram, GitHub and OpenHands.
// Owner attests exclusive control; the service cannot lock other controllers.
const ENV = (name: string) => Deno.env.get(name) || "";
const VERSION = "6.0-RC18"; // RC18 compatibility contract
const CANDIDATE_VERSION = "7.0.0";
const JOURNAL_VERSION = 50;
// Deployment notes: this file replaces only index.ts. The installed 5.0 SQL is compatible.
// Dashboard Edge Function slug: openhands-control-center; Verify JWT disabled only
// because this handler authenticates Telegram initData, webhook and monitor separately.
// webhook_setup requires owner consent and the exact previousWebhook for migration.
// The owner-authenticated monitor_setup creates a random secret in ohcc_monitor_config.
// For periodic monitoring, install pg_cron + pg_net in TELEGRAM-CONTROL-CENTER only,
// then schedule net.http_post to WEBHOOK_URL with /webhook replaced by /monitor,
// passing X-OHCC-Monitor-Secret from public.ohcc_monitor_config WHERE id=1.
// Do not enable AUTO until the live self_test, webhook and cron have passed.
const PROJECT_URL = "https://ebhvdcncwxymbonwonzh.supabase.co";
const WEBHOOK_URL = PROJECT_URL+"/functions/v1/openhands-control-center/webhook";
const LOCAL_POLICY_MARKER = "OHCC_INDEPENDENT_OWNER_V1";
const writesEnabled = () => ENV("OHCC_WRITE_DISABLED")==="false";
const backgroundEnabled = () => writesEnabled() && ENV("OHCC_AUTO_ENABLED")==="true";

const BOT_TOKEN = ENV("TELEGRAM_BOT_TOKEN");
const OWNER_ID = ENV("TELEGRAM_OWNER_ID");
// RC18: the production stop gate is a server decision; no caller can switch it off.
const RC18_STOP_GATE=(Deno.env.get("OHCC_RC18_STOP_GATE")??"1")!=="0";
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
    new Uint8Array(key),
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
    "RUNNING", "READY", "IDLE", "PAUSED", "FINISHED",
    "STOPPED", "STARTING", "ERROR", "STUCK",
    "ARCHIVED", "WAITING_FOR_CONFIRMATION",
    "AWAITING_CONFIRMATION", "DELETING", "MISSING"
  ].includes(state) ? state : "UNKNOWN";
}

function executionState(raw:any):string {
 const states=[raw.execution_status,raw.status,raw.agent_status].map(safeState).filter(x=>x!=="UNKNOWN");
 // A live active or paused signal always wins over a terminal/idle signal.
 for(const x of ["RUNNING","STARTING","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION","PAUSED","STUCK","DELETING","ARCHIVED","MISSING"])if(states.includes(x))return x;
 if(states.includes("READY"))return "UNKNOWN";
 if(states.includes("ERROR"))return "ERROR";
 return states[0]??"UNKNOWN";
}
function cursorValue(value:unknown):string|null {
 if(value===null||value===undefined||value==="")return null;
 if(typeof value!=="string"||!/^[a-zA-Z0-9._~+=:/-]{1,256}$/.test(value)||/(token|secret|password|eyJ|ghp_|github_pat_)/i.test(value))throw Error("Некорректная пагинация OpenHands; список неполный");
 return value;
}
function displayTitle(value:unknown,id:string){
 const t=typeof value==="string"?value.trim().replace(/[\x00-\x1f]/g," ").slice(0,120):"";
 return t&&!/(token|password|secret|api[-_ ]?key|https?:|ghp_|github_pat_)/i.test(t)?t:"Среда "+id.slice(0,8);
}
const RECOVERED_IDENTITY = Symbol("ohcc_verified_identity");
const RECOVERY_SOURCE = "OPENHANDS_RESULT_GITHUB";
function summarize(raw: any) {
  // The candidate mapping extracts identity; the handler still re-applies its own safety rules.
  const mapped = mapConversationItem(raw.conversation_id && !raw.id && !raw.app_conversation_id ? {...raw, id: raw.conversation_id} : raw);
  const id = mapped.id && /^[a-f0-9]{32}$/.test(mapped.id) ? mapped.id : normalizeId(raw.app_conversation_id || raw.id || raw.conversation_id);
  const directRepository = safeRepo(mapped.repository ?? raw.selected_repository ?? raw.repository);
  const directBranch = safeBranch(mapped.branch ?? raw.selected_branch ?? raw.branch);
  const binding=raw[RECOVERED_IDENTITY];
  const repository=directRepository??binding?.repository??null;
  const branch=directBranch??binding?.branch??null;
  let agentId:string|null=null;try{agentId=normalizeId(raw.agent_server_conversation_id||raw.task_id);}catch{}
  return {
    id,agentId,sandboxId:typeof raw.sandbox_id==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(raw.sandbox_id)?raw.sandbox_id:null,
    repository,name:repository?.split("/")[1] || displayTitle(raw.title ?? raw.name, id),branch,
    execution:executionState(raw),sandbox:safeState(raw.sandbox_status),
    identitySource:binding?RECOVERY_SOURCE:directRepository&&directBranch?"OPENHANDS_LIVE":"UNRESOLVED",
    identityEvidenceSha:binding?.evidence_sha??null
  };
}
function applyVerifiedBinding(raw:any,row:any){
  const p=summarize(raw);
  if(p.repository&&p.branch||raw.archived===true||!row||row.task_id!==p.id||row.source!==RECOVERY_SOURCE||!safeRepo(row.repository)||!safeBranch(row.branch)||!/^[a-f0-9]{40}$/.test(row.evidence_sha||""))return raw;
  const reportedRepos=[raw.selected_repository,raw.repository].filter(x=>x!=null&&x!=="");
  const reportedBranches=[raw.selected_branch,raw.branch].filter(x=>x!=null&&x!=="");
  if(reportedRepos.some(x=>!safeRepo(x)||String(x).toLowerCase()!==row.repository.toLowerCase())||reportedBranches.some(x=>!safeBranch(x)||x!==row.branch))return raw;
  return {...raw,[RECOVERED_IDENTITY]:{repository:row.repository,branch:row.branch,evidence_sha:row.evidence_sha}};
}
async function recoverBindings(items:any[]){
 const missing=items.map(x=>summarize(x)).filter(p=>!p.repository||!p.branch);
 if(!missing.length)return items;
 // Registry is backend-only, populated only from corroborated task-specific evidence.
 // Never infer identity from task titles, repository names or a guessed default branch.
 let rows:any[];
 try{rows=await db("ohcc_identity_bindings",{task_id:"in.("+missing.map(p=>p.id).join(",")+")",select:"task_id,repository,branch,evidence_sha,source"});}catch{return items;}
 if(!Array.isArray(rows))return items;
 const resolved=items.map(x=>applyVerifiedBinding(x,rows.find(r=>r.task_id===summarize(x).id)));
 for(const raw of resolved)if(raw[RECOVERED_IDENTITY]){const p=summarize(raw);console.info("OHCC_IDENTITY_RECOVERED",JSON.stringify({taskId:p.id,repository:p.repository,branch:p.branch,evidenceSha:p.identityEvidenceSha}));}
 return resolved;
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

// v7 projection is deliberately separate from RC18 launch and discovery semantics.
function v7Session(raw:any) {
  const p=summarize(raw);
  const repos=[raw.selected_repository,raw.repository].filter(x=>x!=null&&x!=="");
  const branches=[raw.selected_branch,raw.branch].filter(x=>x!=null&&x!=="");
  const conflicting=repos.some(x=>!safeRepo(x)||String(x).toLowerCase()!==p.repository?.toLowerCase()) ||
    branches.some(x=>!safeBranch(x)||x!==p.branch);
  const identity=mapConversationItem(raw);
  return {...p,repository:conflicting?null:p.repository,branch:conflicting?null:p.branch,
    developer:identity.developer,model:identity.model,
    archived:raw.archived===true||p.execution==="ARCHIVED"||p.sandbox==="ARCHIVED",
    identityConflict:conflicting};
}
async function listProjects(cursor = "", register=true, v7=false) {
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

  const unique=new Map<string,any>();
  for(const item of await recoverBindings(items)){
    const p:ReturnType<typeof summarize>&{archived?:boolean;identityConflict?:boolean;developer?:string|null;model?:string|null}=v7?v7Session(item):summarize(item);
    const previous=unique.get(p.id);
    if(previous&&(previous.repository!==p.repository||previous.branch!==p.branch||previous.execution!==p.execution||previous.sandbox!==p.sandbox||previous.archived!==p.archived||previous.identityConflict!==p.identityConflict||previous.developer!==p.developer||previous.model!==p.model||previous.sandboxId!==p.sandboxId||previous.agentId!==p.agentId||previous.identityEvidenceSha!==p.identityEvidenceSha))throw Error("Противоречивые данные среды; список неполный");
    unique.set(p.id,p);
  }
  const projects=[...unique.values()];
  const next=cursorValue(result.next_page_id);
  if(next&&next===cursor)throw Error("Повтор курсора OpenHands; список неполный");
  let catalogError:null|string=null;
  if(!register)return {projects,next,catalogError};
  try {
    if(projects.length){
      const prefs=await db("ohcc_preferences",{task_id:"in.("+projects.map(p=>p.id).join(",")+")",select:"task_id,priority"});
      for(const p of projects) Object.assign(p,{localPriority:prefs.find((x:any)=>x.task_id===p.id)?.priority??null});
      projects.sort((a:any,b:any)=>(b.localPriority??0)-(a.localPriority??0)||a.name.localeCompare(b.name));
    }
  } catch {/* Live discovery remains available; preference status is unknown. */}
  try{await enrichAndRegister(projects);}catch{catalogError="Каталог Telegram недоступен. Live-список показан; допуск требует исправного хранилища.";}
  return {projects,next,catalogError};
}

async function getProject(id: string) {
  const project=summarize(await rawProject(id));
  try{await enrichAndRegister([project]);}catch{Object.assign(project,{catalogError:"Каталог Telegram недоступен"});}
  return project;
}

const DB_KEY = ENV("SUPABASE_SERVICE_ROLE_KEY");
const ACTIVE = new Set(["RUNNING","STARTING","UNKNOWN","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION","PAUSED","STUCK","DELETING"]);
const TERMINAL = new Set(["FINISHED","STOPPED","ERROR","IDLE"]);

const WRITE_COMMANDS = new Set(["continue","fix","test","browser","ui","security","audit","build","resume"]);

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
    throw Error("Хранилище HTTP "+r.status+". Проверьте установку OHCC-5.0-install.sql в проекте Telegram.");
  }
  if(r.status===204)return [];
  const text=await r.text();
  // PostgREST answers a write with `Prefer: return=minimal` by 201 and an empty body.
  if(!text)return [];
  try{return JSON.parse(text);}catch{throw Error("Хранилище вернуло некорректный ответ");}
}
async function enrichAndRegister(projects:any[]){
 if(!projects.length)return;
 const ids=projects.map(p=>p.id),now=new Date().toISOString();
 const old=await db("ohcc_catalog",{task_id:"in.("+ids.join(",")+")",select:"task_id,title,snapshot_execution,snapshot_sandbox,snapshot_at"});
 for(const p of projects){
 const row=old.find((x:any)=>x.task_id===p.id);
 if(!p.repository&&p.name.startsWith("Среда ")&&row?.title)p.name=displayTitle(row.title,p.id);
 if(p.execution==="UNKNOWN"&&row?.snapshot_execution){p.lastKnownExecution=row.snapshot_execution;p.lastKnownAt=row.snapshot_at;}
 if(p.sandbox==="UNKNOWN"&&row?.snapshot_sandbox){p.lastKnownSandbox=row.snapshot_sandbox;p.lastKnownSandboxAt=row.snapshot_at;}
 }
 const metadata=(p:any)=>({task_id:p.id,title:p.name,repository:p.repository,branch:p.branch,execution:p.execution,sandbox:p.sandbox,last_seen:now});
 const known=projects.filter(p=>p.execution!=="UNKNOWN").map(p=>({...metadata(p),snapshot_execution:p.execution,snapshot_sandbox:p.sandbox,snapshot_at:now}));
 const unknown=projects.filter(p=>p.execution==="UNKNOWN").map(metadata);
 for(const rows of [known,unknown])if(rows.length)await db("ohcc_catalog",{on_conflict:"task_id"},"POST",rows,"resolution=merge-duplicates,return=representation");
 await db("ohcc_direct_policy",{on_conflict:"task_id"},"POST",projects.map(p=>({task_id:p.id,repository:p.repository??"",branch:p.branch??"",checked_sha:"",restriction:"",stop_gate:true,exclusive_control:false})),"resolution=ignore-duplicates,return=representation");
}

async function rawProject(id:string) {
  const x=await openhands("/api/v1/app-conversations",{ids:normalizeId(id)});
  if(!Array.isArray(x)||x.length!==1||summarize(x[0]).id!==normalizeId(id)) throw Error("Идентичность среды не подтверждена");
  return (await recoverBindings(x))[0];
}

// Recent-first, bounded read-only runtime query. Never send a message or retry POST.
async function runtimeEventPage(raw:any,p:any,params:Record<string,string>){
 if(!["READY","RUNNING"].includes(p.sandbox)||!raw.session_api_key||typeof raw.session_api_key!=="string")throw Error("Runtime events unavailable");
 const url=new URL(agentEventUrl(raw,p.agentId??p.id)+"/search");
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 const response=await fetch(url,{headers:{"X-Session-API-Key":raw.session_api_key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(7000)});
 if(!response.ok)throw Error("Runtime events HTTP "+response.status);
 const data=await response.json(),items=Array.isArray(data)?data:data?.items;
 if(!Array.isArray(items))throw Error("Unknown runtime events format");
 return {items,next:data?.next_page_id};
}
async function recentEvents(id:string,since?:string,row?:any){
 const raw=await rawProject(id),p=summarize(raw);
 const params:Record<string,string>={limit:"50",sort_order:"TIMESTAMP_DESC",...(since?{timestamp__gte:since}:{})};
 const items:any[]=[];
 let runtimeRead=false;
 try{
   const page=await runtimeEventPage(raw,p,params);
   items.push(...page.items);runtimeRead=true;
   if(!row||deliveredEvent(items,row))return items;
 }catch{}
 // An empty runtime page is not proof of absence. Search the cloud index too.
 let cursor="";const seen=new Set<string>();
 try{
   for(let i=0;i<3;i++){
     const data=await openhands("/api/v1/conversation/"+p.id+"/events/search",{...params,...(cursor?{page_id:cursor}:{})});
     const page=Array.isArray(data)?data:data?.items;
     if(!Array.isArray(page))throw Error("События OpenHands недоступны");
     items.push(...page);
     if(!row||deliveredEvent(items,row))break;
     cursor=cursorValue(data?.next_page_id)||"";
     if(!cursor||seen.has(cursor))break;seen.add(cursor);
   }
 }catch(e){if(!runtimeRead&&!items.length)throw e;}
 return items;
}
function eventAfter(e:any,since:number){
 const stamp=Date.parse(e?.timestamp??"");
 return Number.isFinite(stamp)&&Number.isFinite(since)&&stamp>=since-1000;
}
function deliveredEvent(items:any[],row:any){
 const marker="ID поручения OHCC:"+row.request_id,since=Date.parse(row.dispatch_started_at);
 return items.find(e=>e?.kind==="MessageEvent"&&(e.source??e.message?.role)==="user"&&eventAfter(e,since)&&JSON.stringify([e.message,e.content]).includes(marker))??null;
}
// HTTP acceptance + repeated fresh terminal state releases only old accepted
// non-resume operations. This is not a claim that development or QA succeeded.
function terminalAccepted(row:any,p:any,now=Date.now()){
 const started=Date.parse(row.dispatch_started_at);
 return row.command!=="resume"&&row.phase==="ACCEPTED"&&Number.isInteger(row.http_status)&&row.http_status>=200&&row.http_status<300&&Number.isFinite(started)&&now-started>=300000&&TERMINAL.has(p.execution)&&["READY","RUNNING","PAUSED"].includes(p.sandbox)&&row.task_id===p.id;
}
function classifyAgentError(items:any[],since:number){
 const e=items.filter(e=>["AgentErrorEvent","ErrorEvent","ConversationErrorEvent"].includes(e?.kind)&&eventAfter(e,since)).sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp))[0];
 if(!e)return null;
 const code=typeof e.code==="string"&&/^(?:[A-Za-z][A-Za-z0-9_]{0,70}(?:Error|Exception)|[A-Z_]{3,48})$/.test(e.code)?e.code:null;
 const value=[code, e.error,e.message,e.detail].filter(x=>typeof x==="string").join(" ");
 const checks:[RegExp,string][]=[[/\b429\b|rate.?limit|too many requests/i,"Ограничение частоты запросов (rate limit)"],[/\b402\b|insufficient (?:quota|balance|funds)|budget exceeded|billing/i,"Ограничение баланса или квоты модели"],[/\b401\b|invalid api key|authentication/i,"Ошибка авторизации модели"],[/\b403\b|forbidden|permission denied/i,"Отказ в доступе"],[/\b404\b|model not found|unknown model/i,"Модель или ресурс не найден"],[/context.length|context window/i,"Превышено окно контекста"],[/timeout|timed out/i,"Тайм-аут исполнения"],[/validationerror|validation error|invalid tool/i,"Ошибка валидации запроса или инструмента"]];
 return {kind:e.kind,timestamp:e.timestamp,code,reason:code==="NoCondensationAvailableException"&&/invalid api key|authenticationerror/i.test(value)?"Сжатие истории остановлено. OpenHands отклонил API-ключ модели сжатия. Смена основной модели может не изменить модель сжатия.":checks.find(([re])=>re.test(value))?.[1]??(code?"Код ошибки OpenHands: "+code:"OpenHands зарегистрировал ошибку; точная причина не классифицирована")};
}
async function latestFailure(p:any){
 if(p.execution!=="ERROR")return null;
 try{return classifyAgentError(await recentEvents(p.id),0);}catch{return null;}
}
function observedExecution(p:any){
 return {execution:p.execution,sandbox:p.sandbox,observedAt:new Date().toISOString(),message:p.execution==="ERROR"?"OpenHands сообщает ошибку разработчика. Среда: "+russianState(p.sandbox)+". HTTP 200 не означает успешное выполнение.":p.execution==="RUNNING"?"OpenHands сообщает: разработчик работает.":null};
}
async function events(id:string, all=false) {
  const items:any[]=[],seen=new Set<string>();let cursor="";
  do{
    const raw=await openhands("/api/v1/conversation/"+normalizeId(id)+"/events/search",{limit:"50",...(cursor?{page_id:cursor}:{})});
    const page=Array.isArray(raw)?raw:raw?.items;
    if(!Array.isArray(page))throw Error("Формат событий не подтверждён");
    items.push(...page);
    if(!all)break;
    cursor=cursorValue(raw?.next_page_id)||"";
    if(cursor&&(!/^[a-zA-Z0-9._~+=:/-]{1,256}$/.test(cursor)||seen.has(cursor)||seen.size>=20))throw Error("Пагинация событий не завершена");
    if(cursor)seen.add(cursor);
  }while(cursor);
  return items;
}
function eventSummary(items:any[]) {
  // Do not return arbitrary event bodies, session credentials, prompts or shell output.
  return items.map(x=>({id:typeof x.id==="string"&&UUID.test(x.id)?x.id:null,kind:safeText(x.kind,60),source:safeText(x.source,30),timestamp:safeText(x.timestamp,50),exit_code:Number.isInteger(x.observation?.exit_code)?x.observation.exit_code:null}));
}
async function githubHead(p:any){
 if(!p.repository||!p.branch)throw Error("OpenHands не подтвердил репозиторий и ветку. Название среды не является доказательством.");
 const token=ENV("OHCC_GITHUB_READ_TOKEN");
 const response=await requestWithDeadline("https://api.github.com/repos/"+p.repository+"/branches/"+encodeURIComponent(p.branch),{headers:{Accept:"application/vnd.github+json",...(token?{Authorization:"Bearer "+token}:{}),"X-GitHub-Api-Version":"2022-11-28"},redirect:"error"},"GitHub HEAD",true,10000);
 if(!response.ok)throw Error("GitHub HTTP "+response.status+" — проверьте доступ чтения OHCC_GITHUB_READ_TOKEN для закрытого репозитория.");
 const head=(await response.json())?.commit?.sha;
 if(!/^[a-f0-9]{40}$/i.test(head||""))throw Error("GitHub HEAD не подтверждён");
 const normalized=head.toLowerCase();
 if(p.identitySource===RECOVERY_SOURCE){
  const evidence=p.identityEvidenceSha;
  if(!/^[a-f0-9]{40}$/.test(evidence||""))throw Error("Доказательство привязки отсутствует");
  if(evidence!==normalized){
   const comparison=await githubJson(p,"/compare/"+evidence+"..."+normalized,true);
   if(!comparison||comparison.status!=="ahead"||comparison.merge_base_commit?.sha!==evidence)throw Error("История подтверждённой ветки изменилась: требуется повторная проверка привязки");
  }
 }
 return normalized;
}
async function policyInfo(id:string){
 const raw=await rawProject(id),p=summarize(raw);await enrichAndRegister([p]);
 const rows=await db("ohcc_direct_policy",{task_id:"eq."+p.id,select:"*"});
 const policy=rows[0];let head=null,reason=null,externalRestriction="";
 try{if(raw.archived===true)throw Error("Архив");head=await githubHead(p);}catch(e){reason=e instanceof Error?e.message:"Не подтверждено";}
 return {ok:true,project:p,policy:{restriction:policy?.restriction??"",stopGate:policy?.external_restriction===LOCAL_POLICY_MARKER?policy?.stop_gate??true:true,exclusive:policy?.external_restriction===LOCAL_POLICY_MARKER&&policy?.exclusive_control===true,checkedSha:policy?.checked_sha??null,generation:policy?.generation??1},head,externalRestriction,canConfigure:!reason,reason};
}
async function configurePolicy(body:any){
 if(body.approved!==true||body.locksAttested!==true||body.exclusiveAttested!==true)throw Error("Требуются явные подтверждения владельца");
 const info=await projectOverview(String(body.id||"")),p=info.project;
 if(!info.canConfigure||info.head!==body.head||body.externalRestriction!==info.externalRestriction||String(body.generation)!==String(info.policy.generation))throw Error(info.reason||"Версия изменилась");
 if(typeof body.restriction!=="string"||!body.restriction.trim()||body.restriction.length>4000)throw Error("Укажите фактические ограничения проекта");
 const restriction=body.restriction.trim();
 const rows=await db("ohcc_direct_policy",{task_id:"eq."+p.id,generation:"eq."+info.policy.generation},"PATCH",{repository:p.repository,branch:p.branch,checked_sha:info.head,restriction,external_restriction:LOCAL_POLICY_MARKER,stop_gate:false,exclusive_control:true,generation:Number(info.policy.generation)+1});
 if(rows.length!==1)throw Error("Настройки изменились; повторно откройте проверку");
 return {ok:true,message:"Настройки Telegram сохранены. Поручение ещё не отправлено."};
}
async function routeAuthority(p:any,raw:any){
 if(!p.repository||!p.branch||raw.archived===true)throw Error("IDENTITY_UNRESOLVED: OpenHands не передал репозиторий или ветку; нет проверенной привязки этой среды. Команда не отправлена.");
 if(!writesEnabled())throw Error("Управление разработчиками отключено. OHCC_WRITE_DISABLED должен быть явно false после проверки.");
 const policies=await db("ohcc_direct_policy",{task_id:"eq."+p.id,select:"*"});
 let policy=policies[0];
 // Unconfigured entries only. Explicit project stops and custom restrictions take precedence.
 if(policy?.generation===1 && policy.stop_gate===true && policy.exclusive_control===false && policy.external_restriction===null && policy.checked_sha==="" && policy.restriction==="" && policy.repository===p.repository && policy.branch===p.branch && /^tctrust24\//i.test(p.repository)){
   const head=await githubHead(p);
   const profile=await activeProfile(raw);return {...policy,project_id:p.id,head_sha:head,checked_sha:head,profile,model_name:profileBinding(profile),restriction:"Перед работой проверь инструкции, LOCKS и STOP-GATE в GitHub HEAD "+head+". Сохрани ТЗ и PASS. При запрете остановись. Не создавай среды, не используй другие платные ресурсы.",manualOnly:true};
 }
 if(policies.length!==1||policy.repository!==p.repository||policy.branch!==p.branch||policy.stop_gate!==false||policy.exclusive_control!==true||policy.external_restriction!==LOCAL_POLICY_MARKER||typeof policy.restriction!=="string"||!policy.restriction.trim())throw Error("Нужно подтвердить правила проекта в Telegram один раз для текущего GitHub HEAD.");
 const head=await githubHead(p);
 if(head!==policy.checked_sha)throw Error("GitHub HEAD изменился. Повторно проверьте LOCKS.");
 const profile=await activeProfile(raw);
 // Normalize only the old generic UI boilerplate, never user-authored or GitHub project constraints.
 const oldDefault="Соблюдать действующие инструкции и LOCKS из подтверждённых документов GitHub HEAD "+head+". Не менять исходное ТЗ, не обходить STOP-GATE, не повторять PASS, не создавать среды, не останавливать работающие задачи, не использовать платные ресурсы.";
 const restriction=policy.restriction===oldDefault?oldDefault.replace("не использовать платные ресурсы.","не использовать другие платные ресурсы; стоимость выбранной владельцем модели регулируется OpenHands. Проектные ограничения GitHub сохраняются."):policy.restriction;
 return {...policy,restriction,project_id:p.id,head_sha:head,profile,model_name:profileBinding(profile)};
}
async function approvedCandidates(p:any,route:any,cmd:string,ownReservation=""){
 const rows=await db("ohcc_approvals",{task_id:"eq."+p.id,enabled:"eq.true",command:"eq."+cmd,owner_id:"eq."+OWNER_ID,valid_until:"gt."+new Date().toISOString(),select:"*",limit:"100"});
 if(rows.length>=100)throw Error("Очередь утверждений неполна");
 const matched=rows.filter((a:any)=>a.project_id===p.id&&a.repository===p.repository&&a.branch===p.branch&&String(a.generation)===String(route.generation)&&a.head_sha===route.head_sha&&a.model_name===route.model_name);
 const eligible:any[]=[];
 for(const a of matched){
  if(a.depends_on){const parent=await db("ohcc_operations",{request_id:"eq."+a.depends_on,task_id:"eq."+p.id,phase:"eq.VERIFIED",command:"eq.resume",select:"request_id,phase"});if(parent.length!==1||parent[0].phase!=="VERIFIED")continue;}
  eligible.push(a);
 }
 matched.splice(0,matched.length,...eligible);
 const ids=await Promise.all(matched.map((a:any)=>approvalRequestId(p.id,a.id,cmd)));
 const consumed=ids.length?await db("ohcc_operations",{request_id:"in.("+ids.join(",")+")",select:"request_id"}):[];
 return matched.filter((a:any,i:number)=>!consumed.some((o:any)=>o.request_id===ids[i]&&o.request_id!==ownReservation)).map((a:any)=>({...a,source:"OHCC"}));
}

// Server-built instructions; no user text, scope expansion or invented QA results.
const PROJECT_OUTCOMES: Record<string,string> = {
 "tctrust24/sova-good-world":"GOOD WORLD: исходные 45 задач R10.1, 18 LOCKS и матрица D001–D100; восстановить только фактический незавершённый этап; независимая приёмка и опубликованные доказательства.",
 "tctrust24/sova-image-converter":"Image Converter: исходное ТЗ, 12 LOCKS, матрица 120 тестов; проверенные TEST/STORE ZIP и SHA256/CRC; не расширять лицензируемые кодеки.",
 "tctrust24/sova-voice-reader":"Voice Reader: SPEC 1.5, 12 LOCKS, 259 критериев QA, отдельная независимая приёмка; не регрессировать принятые критерии.",
 "tctrust24/sova-smart-clipboard":"Smart Clipboard: утверждённые SSC-U001–U265; сохранить подтверждённые результаты, проверить дельту актуальной сборки.",
 "tctrust24/sova-telegram-assistant":"Telegram Assistant: исходное ТЗ, F029 только при разрешённой идентичности и существующем авторизованном канале; не создавать дубли.",
 "tctrust24/sova-scene-studio":"Scene Studio: исходные COPY/HIST/ID и LOCKS, ZERO PAID GENERATION; никаких платных генераций.",
 "tctrust24/sova-chrome-qa":"Video Studio: действующая матрица и этапы текущей ветки; выполнять только предусмотренные критерии, доказательства OWNER-CONTROL.",
 "tctrust24/sova-browser-control":"Browser Control: исходные 72 критерия, pairing, owner consent и STOP владельца; не обходить проверку подключения."
};
function presetInstruction(p:any,cmd:string,route:any){
 const outcome="Используй только утверждённое ТЗ и последний подтверждённый этап именно этой существующей беседы/ветки. Не подменяй существующие критерии шаблоном OHCC.";
 return [(cmd==="resume"?"Возобновить только существующую песочницу, не создавать новую.":INSTRUCTIONS[cmd]||"Продолжить утверждённое поручение."),
 "Активный профиль OpenHands: "+route.profile.name+" · "+route.profile.model+". Токены выбранной модели оплачиваются по тарифу OpenHands/провайдера; другие платные ресурсы не разрешены.",
 "Проект: "+p.repository+" / "+p.branch+"; GitHub HEAD: "+route.head_sha+".",outcome,
 "Перед любыми изменениями сверить действующее ТЗ, актуальный HEAD, последний независимо принятый этап и незакрытые критерии. Выполнить только следующий разрешённый объём, не повторять PASS и не придумывать этапы. Если этап, критерии, STOP-GATE невозможно подтвердить — остановиться с точным доказательством блокировки, не обходить ограничения. По завершении вернуть фактический отчёт, критерии PASS/FAIL/OPEN, HEAD и ссылки на проверяемые артефакты. Если утверждён .ohcc/plan.json (schema ohcc.plan.v1), опубликуй .ohcc/report.json со schema ohcc.report.v1, tested_commit (SHA проверенного кода), stage, summary, results [{id,status,evidence,detail}]; не меняй знаменатель и не маркируй PASS без доказательства. Если плана нет — сохрани существующий отчёт, не выдумывай критерии. Сохранить исходники и отчёт в существующей ветке при разрешении ТЗ."
 ].join("\n");
}
async function previewQuick(id:string,cmd:string){
 if(!WRITE_COMMANDS.has(cmd))throw Error("Команда не предусмотрена");
 const raw=await rawProject(id),p=summarize(raw);
 if(["RUNNING","STARTING","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION"].includes(p.execution)&&p.sandbox!=="PAUSED")return {ok:true,project:p,alreadyRunning:true,message:"Разработчик уже выполняет поручение. Новый запуск не требуется."};
 const route=await routeAuthority(p,raw);
 await reconcile(p);await checkSibling(p);
 const pending=await db("ohcc_operations",{phase:"in.(RESERVED,ACCEPTED,UNCERTAIN)",select:"repository",limit:"1000"});
 if(pending.length>=1000||pending.some((x:any)=>String(x.repository).toLowerCase()===p.repository.toLowerCase()))throw Error("Операция уже выполняется или требует сверки. Откройте историю.");
 const first=p.sandbox==="PAUSED"?"resume":cmd;
 const instruction=presetInstruction(p,cmd,route);
 const firstInstruction=presetInstruction(p,first,route);
 // Same state/cost validation as actual dispatch; synthetic record is not stored.
 await checkWrite(raw,first,"preview",{route,approvals:[{id:"preview"}]});
 const binding={project:p.id,repository:p.repository,branch:p.branch,head:route.head_sha,generation:route.generation,restriction:route.restriction,command:cmd,first,instruction,firstInstruction,modelBinding:route.model_name,profileName:route.profile.name,model:route.profile.model};
 const failure=await latestFailure(p);
 return {ok:true,project:p,binding,requestId:crypto.randomUUID(),message:failure?"Последняя ошибка OpenHands. "+failure.reason:first!==cmd?"Активный профиль: "+route.profile.name+". Сначала восстановить существующую среду, затем отправить поручение после подтверждённого восстановления.":instruction};
}
async function deterministicUuid(value:any){
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify(value))));
 digest[6]=(digest[6]&15)|64;digest[8]=(digest[8]&63)|128;return uuid(hex(digest.slice(0,16)));
}
type DispatchOutcome={ok:boolean;pending:boolean;deliveryConfirmed:boolean;phase:string;requestId:string;operation?:unknown;duplicate?:boolean;message?:string;error?:string;httpStatus?:number};
type QueueOutcome=Partial<DispatchOutcome>&{ok:boolean};
function trackedOperation(row:any):DispatchOutcome{
 const pending=["RESERVED","UNCERTAIN","ACCEPTED"].includes(row.phase);
 return {ok:pending||row.phase==="VERIFIED",pending,deliveryConfirmed:row.phase==="VERIFIED"&&row.command==="resume",phase:row.phase,requestId:row.request_id,operation:row,duplicate:true,message:pending?"Операция зарегистрирована; ожидается сверка OpenHands. Повтор не требуется.":row.phase==="VERIFIED"?"Сверка завершена. Проверьте результат в истории.":"Операция отклонена до отправки.",error:pending||row.phase==="VERIFIED"?undefined:"Операция отклонена до отправки."};
}
async function quickLaunch(body:any){
 if(body.approved!==true||!UUID.test(String(body.requestId||"")))throw Error("Требуется одно подтверждение конкретного поручения");
 const id=normalizeId(String(body.id||"")),cmd=String(body.command||"");
 if(!WRITE_COMMANDS.has(cmd))throw Error("Команда не предусмотрена");
 // Replay of a confirmed click returns the existing journal entry, even if the worker has since changed state.
 for(const first of new Set([cmd,"resume"])){
   const aid=await deterministicUuid(["quick",id,body.requestId,first]);
   const rid=await approvalRequestId(id,aid,first);
   const prior=await db("ohcc_operations",{request_id:"eq."+rid,task_id:"eq."+id,command:"eq."+first,select:"request_id,phase,detail,command"});
   if(prior.length===1)return {...trackedOperation(prior[0]),followup:first==="resume"&&cmd!=="resume"};
 }
 const preview=await previewQuick(id,cmd);
 if(preview.alreadyRunning)return preview;
 const b=preview.binding,p=preview.project;
 if(!b)throw Error("Не подтверждён план запуска");
 if(JSON.stringify(body.binding)!==JSON.stringify(b))throw Error("Состояние или допуск изменились. Откройте команду заново.");
 const firstId=await deterministicUuid(["quick",id,body.requestId,b.first]);
 const secondId=await deterministicUuid(["quick",id,body.requestId,cmd]);
 const common={task_id:id,project_id:id,repository:p.repository,branch:p.branch,generation:b.generation,head_sha:b.head,model_name:b.modelBinding,owner_id:OWNER_ID,valid_until:new Date(Date.now()+3600000).toISOString()};
 const first={...common,id:firstId,command:b.first,body:b.firstInstruction,depends_on:null};
 const rows:any[]=[first];
 if(b.first!==cmd)rows.push({...common,id:secondId,command:cmd,body:b.instruction,depends_on:await approvalRequestId(id,firstId,b.first)});
 await db("ohcc_approvals",{on_conflict:"id"},"POST",rows,"resolution=ignore-duplicates,return=representation");
 const result=await writeCommand(b.first,id,true,body.requestId,firstId);
 return {...result,followup:b.first!==cmd,message:result.ok?(result.pending?"Запрос зарегистрирован. Выполняется сверка с OpenHands; повтор не требуется.":b.first!==cmd?"Восстановление подтверждено. Утверждённое поручение отправится после проверки готовности.":"Операция подтверждена OpenHands."):result.error};
}
async function runApprovedFollowup(){
 if(!writesEnabled())return;
 const rows=await db("ohcc_approvals",{enabled:"eq.true",valid_until:"gt."+new Date().toISOString(),depends_on:"not.is.null",owner_id:"eq."+OWNER_ID,select:"*",limit:"100"});
 if(rows.length>=100)throw Error("Очередь продолжений неполна");
 for(const a of rows){
   if(!a.depends_on||!UUID.test(a.depends_on))continue;
   const parent=await db("ohcc_operations",{request_id:"eq."+a.depends_on,task_id:"eq."+a.task_id,phase:"eq.VERIFIED",command:"eq.resume",select:"request_id,phase"});
   if(parent.length!==1||parent[0].phase!=="VERIFIED")continue;
   const rid=await approvalRequestId(a.task_id,a.id,a.command);
   if((await db("ohcc_operations",{request_id:"eq."+rid,select:"request_id"})).length)continue;
   try{const p=await getProject(a.task_id),r=await readiness(p,a.command,a.id);if(!r.allowed)continue;await writeCommand(a.command,a.task_id,true,crypto.randomUUID(),a.id);return;}catch{/* No blind retries; journal controls uncertain dispatch. */}
 }
}
async function ownerIntents(){
 const rows=await db("ohcc_approvals",{owner_id:"eq."+OWNER_ID,select:"id,repository,task_id,command,body,enabled,valid_until,created_at",order:"created_at.desc",limit:"25"});
 return rows.map((a:any)=>({id:a.id,repository:a.repository,task_id:a.task_id,command:a.command,body:a.body,status:!a.enabled||Date.parse(a.valid_until)<=Date.now()?"EXPIRED":"REGISTERED",detail:a.valid_until}));
}
async function createApproval(id:string,cmd:string,body:unknown,confirmed:boolean,locksAttested=false,binding?:any){
 if(!confirmed||!locksAttested||!WRITE_COMMANDS.has(cmd)||typeof body!=="string"||!body.trim()||body.length>11900)throw Error("Подтвердите точное поручение и LOCKS");
 const raw=await rawProject(id),p=summarize(raw),route=await routeAuthority(p,raw);
 if(binding?.modelBinding!==route.model_name||binding?.head!==route.head_sha||binding?.project!==p.id||binding?.restriction!==route.restriction||String(binding?.generation)!==String(route.generation))throw Error("Версия или ограничения изменились");
 const rows=await db("ohcc_approvals",{},"POST",{task_id:p.id,project_id:p.id,repository:p.repository,branch:p.branch,generation:route.generation,head_sha:route.head_sha,model_name:route.model_name,command:cmd,body:body.trim(),owner_id:OWNER_ID,valid_until:new Date(Date.now()+3600000).toISOString()});
 return {ok:true,registered:true,approvalId:rows[0].id,message:"Поручение Telegram сохранено на один час."};
}
// The owner chooses the active LLM profile in OpenHands, not in Telegram.
// Only profile metadata is read; provider credentials never leave OpenHands.
function profileBinding(profile:any){return JSON.stringify([profile.name,profile.model]);}
function parseActiveProfile(data:any){
 const name=data?.active_profile;
 if(typeof name!=="string"||!name||name.length>200||!Array.isArray(data?.profiles))throw Error("MODEL_UNVERIFIED: активный профиль OpenHands не подтверждён");
 const matches=data.profiles.filter((x:any)=>x?.name===name);
 const model=matches[0]?.model;
 if(matches.length!==1||typeof model!=="string"||!model||model.length>300)throw Error("MODEL_UNVERIFIED: модель активного профиля не подтверждена");
 return {name,model};
}
async function activeProfile(raw:any){
 const org=raw?.organization_id??raw?.org_id??ENV("OHCC_OPENHANDS_ORG_ID");
 if(org&&!UUID.test(String(org)))throw Error("MODEL_UNVERIFIED: организация OpenHands не подтверждена");
 const path=org?"/api/organizations/"+encodeURIComponent(org)+"/profiles":"/api/v1/settings/profiles";
 try{return parseActiveProfile(await openhands(path));}
 catch(e){throw Error("MODEL_UNVERIFIED: не удалось прочитать активный профиль OpenHands ("+(e instanceof Error?e.message:"нет ответа")+")");}
}
// Only non-sensitive flags: never request plaintext or encrypted secret content.
function credentialFlags(data:any){
 const booleanOrNull=(value:any)=>typeof value==="boolean"?value:null;
 return {apiKeySet:booleanOrNull(data?.api_key_set),providerConnectionBroken:booleanOrNull(data?.provider_connection_broken),providerLinked:typeof data?.provider_connection_id==="string"&&!!data.provider_connection_id?true:null};
}
async function credentialProbe(raw:any,p:any,profile:any){
 const org=raw?.organization_id??raw?.org_id??ENV("OHCC_OPENHANDS_ORG_ID");
 const path=org?"/api/organizations/"+encodeURIComponent(org)+"/profiles":"/api/v1/settings/profiles";
 let cloud=null,runtime=null,cloudError=null,runtimeError=null;
 try{
  const x=await openhands(path),a=x.profiles?.find((r:any)=>r.name===profile.name);
  if(a)cloud=credentialFlags(a);
 }catch{cloudError="Профиль Cloud недоступен";}
 try{
  const base=new URL(agentEventUrl(raw,p.agentId??p.id)).origin;
  const r=await fetch(base+"/api/profiles",{headers:{"X-Session-API-Key":raw.session_api_key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(8000)});
  if(!r.ok)runtimeError="HTTP "+r.status;
  else{const x=await r.json();const a=x.profiles?.find((r:any)=>r.name===profile.name);runtime=a?credentialFlags(a):null;runtimeError=a?null:"Профиль отсутствует в runtime";}
 }catch{runtimeError="Метаданные runtime недоступны";}
 return {cloud,runtime,cloudError,runtimeError};
}
async function runtimeRouter(raw:any,p:any,method="GET",suffix="",body?:any){
 if(!["READY","RUNNING"].includes(p.sandbox)||typeof raw.session_api_key!=="string"||!raw.session_api_key)throw Error("MODEL_SWITCH_FAILED: runtime недоступен");
 const url=agentEventUrl(raw,p.agentId??p.id).replace(/\/events$/,"")+"/model_router"+suffix;
 const r=await fetch(url,{method,headers:{"X-Session-API-Key":raw.session_api_key,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("MODEL_SWITCH_FAILED: OpenHands model router HTTP "+r.status);
 const value=await r.json();
 if(!Array.isArray(value?.routes))throw Error("MODEL_SWITCH_FAILED: ответ маршрутизатора не подтверждён");
 return value;
}
function routerMatches(router:any,profile:any){
 const name=router.selection?.manual_route_name;
 if(typeof name!=="string"||!name.startsWith(profile.name+"-")||! /^[0-9a-f]{12}$/.test(name.slice(profile.name.length+1)))return false;
 const route=router.routes.filter((x:any)=>x.name===name);
 return router.enabled===true&&router.selection?.mode==="manual"&&route.length===1&&route[0].model===profile.model;
}
async function ensureSelectedProfile(raw:any,p:any,profile:any){
 if(!TERMINAL.has(p.execution)||!["READY","RUNNING"].includes(p.sandbox))throw Error("EXECUTION_STATE: работающий разработчик не переключается");
 const response=await fetch("https://app.all-hands.dev/api/v1/app-conversations/"+uuid(p.id)+"/switch_profile",{method:"POST",headers:{Authorization:"Bearer "+OH_KEY,"Content-Type":"application/json"},body:JSON.stringify({profile_name:profile.name}),redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error("MODEL_SWITCH_FAILED: OpenHands switch_profile HTTP "+response.status);
 if(!routerMatches(await runtimeRouter(raw,p),profile))throw Error("MODEL_SWITCH_FAILED: OpenHands не подтвердил профиль из облака");
}
async function checkWrite(raw:any, cmd:string, approvalId="",preflight?:{route:any;approvals:any[]},ownReservation="") {
  const p=summarize(raw),route=preflight?.route??await routeAuthority(p,raw);
  const matches=preflight?.approvals??await approvedCandidates(p,route,cmd,ownReservation);
  const chosen=approvalId?matches.filter((a:any)=>a.id===approvalId):matches;
  if(chosen.length!==1)throw Error(chosen.length?"APPROVAL_SELECT: выберите одно конкретное поручение":"APPROVAL_MISSING: нет действующего поручения для этой команды");

  if(!route.profile||route.model_name!==profileBinding(route.profile))throw Error("MODEL_UNVERIFIED: активная модель не подтверждена");
  if(cmd==="resume"){
    if(p.sandbox!=="PAUSED")throw Error("RESUME_STATE: среда не подтверждена как PAUSED");
    if(!TERMINAL.has(p.execution)&&p.execution!=="UNKNOWN"&&p.execution!=="PAUSED")throw Error("Среда может выполнять поручение; восстановление не выполнено");
    if(typeof raw.sandbox_id!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(raw.sandbox_id))throw Error("SANDBOX_ID: ID песочницы не подтверждён");
  } else {
    if(!TERMINAL.has(p.execution)||!["READY","RUNNING"].includes(p.sandbox))throw Error("EXECUTION_STATE: среда не готова: "+p.execution+"/"+p.sandbox);
    agentEventUrl(raw,p.agentId??p.id);
    if(!raw.session_api_key||typeof raw.session_api_key!=="string")throw Error("RUNTIME_KEY: ключ сессии отсутствует");
  }
  return {p,route,approval:chosen[0]};
}
async function checkSibling(p:any) {
  const seen=new Set<string>(); let cursor="";
  do {
    const page=await listProjects(cursor,false);
    if(page.projects.some((q:any)=>q.id!==p.id&&q.repository?.toLowerCase()===p.repository?.toLowerCase()&&((ACTIVE.has(q.execution)&&!(["UNKNOWN","PAUSED"].includes(q.execution)&&["PAUSED","MISSING"].includes(q.sandbox)))||q.sandbox==="STARTING"))) throw Error("Существует работающая или неопределённая среда того же репозитория");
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
  const allowed=(".all-hands.dev,.openhands.dev,"+ENV("OHCC_AGENT_HOST_SUFFIXES")).split(",").map(x=>x.trim().toLowerCase()).filter(x=>/^\.[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(x));
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.search||url.hash||!allowed.some(s=>url.hostname.endsWith(s))) throw Error("Адрес runtime не входит в подтверждённый список доменов");
  if(!url.pathname.match(/^\/api\/conversations\/[a-f0-9-]+\/?$/i)||normalizeId(url.pathname.split("/").filter(Boolean).pop())!==id) throw Error("Путь runtime не совпадает с задачей");
  return url.origin+url.pathname.replace(/\/$/,"")+"/events";
}
async function patchOperation(requestId:string,phase:string,detail:string,http_status?:number) {
  const rows=await db("ohcc_operations",{request_id:"eq."+requestId,phase:"in.(RESERVED,ACCEPTED,UNCERTAIN)"},"PATCH",{phase,detail,updated_at:new Date().toISOString(),...(http_status===undefined?{}:{http_status})});
  if(!Array.isArray(rows)||rows.length!==1) throw Error("Журнал команды не подтверждён. Повтор запрещён.");
}
async function approvalRequestId(id:string,approvalId:string,cmd:string){
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify([id,approvalId,cmd==="resume"?"resume":"dispatch"]))));
 digest[6]=(digest[6]&15)|64;digest[8]=(digest[8]&63)|128;return uuid(hex(digest.slice(0,16)));
}
async function assertAuto(p:any, generation:any){
 const prefs=await db("ohcc_preferences",{task_id:"eq."+p.id,select:"mode,auto_generation"});
 if(prefs.length!==1||prefs[0].mode!=="AUTO"||String(prefs[0].auto_generation)!==String(generation))throw Error("AUTO отключён или поколение допуска изменилось");
}
async function writeCommand(cmd:string,id:string,approved:boolean,requestId:string,approvalId="",fromAuto=false):Promise<DispatchOutcome> {
  if(!approved||!UUID.test(requestId)) throw Error("Требуется подтверждение владельца и уникальный ID команды");
  const prior=await db("ohcc_operations",{request_id:"eq."+requestId,select:"request_id,task_id,command,phase,detail"});
  if(prior.length) {
    if(prior[0].task_id!==normalizeId(id)||prior[0].command!==cmd) throw Error("ID команды уже используется");
    return trackedOperation(prior[0]);
  }
  let raw=await rawProject(id);
  const {p,approval,route}=await checkWrite(raw,cmd,approvalId);
  if(fromAuto)await assertAuto(p,route.generation);
  // One dispatch per approved record, independent of client retries or Telegram sessions.
  requestId=await approvalRequestId(p.id,approval.id,cmd);
  const existing=await db("ohcc_operations",{request_id:"eq."+requestId,select:"request_id,task_id,command,phase,detail"});
  if(existing.length)return trackedOperation(existing[0]);
  await reconcile(p);
  await checkSibling(p);
  await db("ohcc_operations",{},"POST",{request_id:requestId,task_id:p.id,repository:p.repository,command:cmd,phase:"RESERVED",journal_version:JOURNAL_VERSION});
  let attempted=false;
  try {
    raw=await rawProject(id);
    let checked=await checkWrite(raw,cmd,approval.id,undefined,requestId);
    await checkSibling(checked.p);
    // Re-read direct OpenHands state and the local policy after the sibling scan.
    raw=await rawProject(id);
    checked=await checkWrite(raw,cmd,approval.id,undefined,requestId);
    if(String(checked.route.generation)!==String(route.generation)||checked.route.restriction!==route.restriction||checked.route.head_sha!==route.head_sha||checked.route.model_name!==route.model_name)throw Error("Допуск изменился до отправки");
    if(fromAuto&&checked.route.manualOnly)throw Error("Требуется ручной запуск");if(fromAuto)await assertAuto(checked.p,checked.route.generation);
    if(checked.approval.id!==approval.id||checked.p.repository!==p.repository||checked.p.branch!==p.branch||checked.p.agentId!==p.agentId) throw Error("Маршрут изменился");
    const isResume=cmd==="resume";
    if(!isResume){
      await ensureSelectedProfile(raw,checked.p,checked.route.profile);
      raw=await rawProject(id);
      checked=await checkWrite(raw,cmd,approval.id,undefined,requestId);
      if(checked.route.model_name!==route.model_name||checked.route.head_sha!==route.head_sha||String(checked.route.generation)!==String(route.generation)||checked.route.restriction!==route.restriction||checked.p.agentId!==p.agentId||checked.p.repository!==p.repository||checked.p.branch!==p.branch)throw Error("Маршрут или выбранная модель изменились до отправки");
      if(!routerMatches(await runtimeRouter(raw,checked.p),checked.route.profile))throw Error("MODEL_SWITCH_FAILED: активная модель изменилась в runtime");
    }
    const url=isResume?"https://app.all-hands.dev/api/v1/sandboxes/"+encodeURIComponent(raw.sandbox_id)+"/resume":agentEventUrl(raw,p.agentId??p.id);
    const instruction=checked.approval.body+"\n\nОграничения проекта: "+(checked.route.restriction??"")+"\nСохрани ТЗ, LOCKS, STOP-GATE, SMART R5.2. Используй выбранную владельцем активную модель OpenHands; не переключай модель, не используй другие платные ресурсы; ограничения расходов из GitHub сохраняются, не создавай среды, не меняй внешние контроллеры. ID поручения OHCC:"+requestId;
    if(!isResume&&(!raw.session_api_key||typeof raw.session_api_key!=="string")) throw Error("Ключ сессии runtime отсутствует");
    const marked=await db("ohcc_operations",{request_id:"eq."+requestId,phase:"eq.RESERVED",dispatch_started_at:"is.null",journal_version:"eq."+JOURNAL_VERSION},"PATCH",{dispatch_started_at:new Date().toISOString(),updated_at:new Date().toISOString(),sandbox_id:isResume?raw.sandbox_id:null});
    if(marked.length!==1)throw Error("Резервирование истекло или изменилось. Отправки не было.");
    attempted=true;
    const r=await fetch(url,{method:"POST",headers:isResume?{Authorization:"Bearer "+OH_KEY,Accept:"application/json"}:{"X-Session-API-Key":raw.session_api_key,"Content-Type":"application/json",Accept:"application/json"},body:isResume?undefined:JSON.stringify({role:"user",content:[{type:"text",text:instruction}],run:true}),redirect:"error",signal:AbortSignal.timeout(20000)});
    // Any non-2xx is treated as uncertain to prevent retries after ambiguous network or upstream failure.
    await patchOperation(requestId,r.ok?"ACCEPTED":"UNCERTAIN",r.ok?"HTTP accepted; проверка выполнения обязательна":"Ответ OpenHands требует сверки",r.status);
    return {ok:true,pending:true,deliveryConfirmed:r.ok,phase:r.ok?"ACCEPTED":"UNCERTAIN",requestId,httpStatus:r.status};
  } catch(e) {
    if(attempted){
      // A transport timeout is not proof of failure. Retain the single reservation and
      // return the actual journal state; the monitor/read-only history reconciles it.
      await patchOperation(requestId,"UNCERTAIN","Ответ не получен; ожидается сверка OpenHands").catch(()=>{});
      const rows=await db("ohcc_operations",{request_id:"eq."+requestId,task_id:"eq."+p.id,select:"request_id,phase,detail,command"});
      if(rows.length===1&&["UNCERTAIN","ACCEPTED","VERIFIED","RESERVED"].includes(rows[0].phase))return trackedOperation(rows[0]);
      throw Error("Журнал команды не подтверждён. Не повторяйте отправку.");
    }
    else await db("ohcc_operations",{request_id:"eq."+requestId,phase:"eq.RESERVED",dispatch_started_at:"is.null",journal_version:"eq."+JOURNAL_VERSION},"PATCH",{phase:"REJECTED",detail:"Отказ до отправки",updated_at:new Date().toISOString()}).catch(()=>{});
    throw e;
  }
}
async function reconcile(p:any) {
  const rows=await db("ohcc_operations",{task_id:"eq."+p.id,phase:"in.(ACCEPTED,UNCERTAIN,RESERVED)",select:"request_id,task_id,command,phase,detail,created_at,dispatch_started_at,journal_version,sandbox_id,http_status"});
  let diagnostic:any=null;
  for(const row of rows) {
    if(row.phase==="RESERVED"&&[42,JOURNAL_VERSION].includes(row.journal_version)&&!row.dispatch_started_at){
      if(Date.now()-Date.parse(row.created_at)>300000)await db("ohcc_operations",{request_id:"eq."+row.request_id,phase:"eq.RESERVED",dispatch_started_at:"is.null",journal_version:"eq."+row.journal_version},"PATCH",{phase:"REJECTED",detail:"Резерв истёк до отправки; требуется новое утверждение",updated_at:new Date().toISOString()});
      continue;
    }
    // Never automatically release an old reserved row with no v4.2 marker.
    if(row.phase==="RESERVED"&&!row.dispatch_started_at)continue;
    if(row.command==="resume"&&["READY","RUNNING"].includes(p.sandbox)&&row.sandbox_id&&p.sandboxId===row.sandbox_id){
      await patchOperation(row.request_id,"VERIFIED","Песочница доступна по live readback; QA не подтверждён.");
    } else if(row.command!=="resume"&&["FINISHED","STOPPED","ERROR","IDLE"].includes(p.execution)){
      try{
        let items:any[]=[];
        try{items=await recentEvents(p.id,row.dispatch_started_at,row);}catch{/* Terminal check below requires a separate successful live read. */}
        const found=deliveredEvent(items,row);
        const failure=p.execution==="ERROR"?classifyAgentError(items,Date.parse(found?.timestamp??row.dispatch_started_at)):null;
        if(failure)diagnostic=failure;
        if(found||terminalAccepted(row,p)){
          // Never release a reservation based on a stale historical snapshot.
          const fresh=summarize(await rawProject(p.id));
          if(!TERMINAL.has(fresh.execution)||fresh.sandbox==="STARTING"||fresh.id!==p.id)continue;
          if(found)await patchOperation(row.request_id,"VERIFIED",fresh.execution==="ERROR"?"Доставка подтверждена событием OpenHands; разработчик в ERROR. "+(failure?.reason??"Причина не подтверждена."):"Доставка подтверждена событием OpenHands; текущий статус: "+russianState(fresh.execution)+". QA не подтверждён.");
          else if(terminalAccepted(row,fresh))await patchOperation(row.request_id,"VERIFIED","HTTP "+row.http_status+" — команда принята; два чтения OpenHands: "+russianState(fresh.execution)+"/"+russianState(fresh.sandbox)+". "+(fresh.execution==="ERROR"&&failure?failure.reason+". ":"")+"Событие доставки не найдено, результат разработки и QA не подтверждены. Новый запуск разрешён после повторной проверки.");
        }
      }catch{/* Unknown delivery or unavailable live state retains duplicate protection. */}
    }
  }
  return diagnostic;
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
    }, "Telegram: "+method, ["getWebhookInfo","getMyCommands","getMe"].includes(method), 12000
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error("Telegram API HTTP " + response.status);
  }

  return result.result;
}

async function sendMessage(chatId: string, text: string, buttons?: Record<string, unknown>) {
  // Telegram text limit, do not silently truncate the command report.
  if(text.length>3900){let offset=0;while(offset<text.length){let end=Math.min(offset+3900,text.length);if(end<text.length){const nl=text.lastIndexOf("\n",end);if(nl>offset)end=nl+1;}await sendMessage(chatId,text.slice(offset,end));offset=end;}return;}
  return telegram("sendMessage", {
    chat_id: chatId,
    text: text.slice(0, 4000),
    reply_markup: buttons ?? {
      inline_keyboard: [[{
        text: "OpenHands Control Center",
        web_app: { url: APP_URL }
      }]]
    }
  });
}

async function sendDocument(chatId: string, name: string, content: string|Uint8Array, caption="") {
  const form = new FormData();
  form.append("chat_id", chatId);
  if (caption) form.append("caption", caption.slice(0, 1000));
  const type = typeof content === "string" ? "text/markdown" : "application/octet-stream";
  form.append("document", new Blob([content as BlobPart], {type}), name);
  const response = await requestWithDeadline("https://api.telegram.org/bot" + BOT_TOKEN + "/sendDocument",
    {method: "POST", body: form}, "Telegram: sendDocument", false, 20000);
  const result = await response.json();
  if (!response.ok || !result.ok) throw Error("Telegram API HTTP " + response.status);
  return result.result;
}

async function downloadTelegramFile(fileId: string) {
  const info = await telegram("getFile", {file_id: fileId});
  const path = String(info?.file_path || "");
  if (!/^[A-Za-z0-9_./-]{1,200}$/.test(path) || path.includes("..")) throw Error("Некорректный путь файла Telegram");
  const response = await requestWithDeadline("https://api.telegram.org/file/bot" + BOT_TOKEN + "/" + path, {}, "Telegram: getFile", true, 20000);
  if (!response.ok) throw Error("Telegram file HTTP " + response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 5 * 1024 * 1024) throw Error("Файл больше 5 МБ");
  return {name: path.split("/").pop() || "file", bytes};
}

const CHAT_STATE = newChatState();
const chatError = (error: unknown) => error instanceof TypeError ? "Сетевая ошибка"
  : error instanceof Error ? error.message.replace(/https?:\/\/[^\s]+/g, "[адрес скрыт]") : "Ошибка";
const chatIo = {
  ownerId: OWNER_ID,
  writeCommands: WRITE_COMMANDS,
  send: (chatId: string, text: string, buttons?: Record<string, unknown>) => sendMessage(chatId, text, buttons),
  answer: (id: string, text?: string) => telegram("answerCallbackQuery", text ? {callback_query_id: id, text} : {callback_query_id: id}),
  projects: async () => {
    try { const catalog = await execute("projects"); return {ok: true, projects: catalog.projects, catalogError: catalog.catalogError ?? null}; }
    catch (error) { return {ok: false, projects: [], catalogError: chatError(error)}; }
  },
  run: (command: string, id: string) => execute(command, id),
  reportText: russianReport,
  report: async (id: string) => {
    try { return {ok: true, text: russianReport(await structuredReport(id))}; }
    catch (error) { return {ok: false, error: chatError(error)}; }
  },
  preview: async (id: string, command: string) => {
    try { const preview = await previewQuick(id, command); return {ok: true, alreadyRunning: preview.alreadyRunning ?? false, binding: preview.binding ?? null}; }
    catch (error) { return {ok: false, error: chatError(error)}; }
  },
  launch: async (id: string, payload: {binding: unknown, requestId: string}) => {
    const result = await quickLaunch({id, command: "continue", approved: true, requestId: payload.requestId, binding: payload.binding});
    return {ok: true, text: russianReport(result)};
  },
  download: (fileId: string) => downloadTelegramFile(fileId),
  sendFile: (chatId: string, file: {name: string, content: string, caption?: string}) => sendDocument(chatId, file.name, file.content, file.caption ?? ""),
  sha256: async (bytes: Uint8Array) => {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
    return [...digest].map(b => b.toString(16).padStart(2, "0")).join("");
  },
  uuid: () => crypto.randomUUID()
};

const GLOBAL_COMMANDS=new Set(["start","help","projects","sync","settings"]);
async function readiness(p:any,command="continue",approvalId="",knownRaw?:any){
 let route:any=null,approvals:any[]=[],reason:string|null=null;
 try{const raw=knownRaw??await rawProject(p.id);await reconcile(summarize(raw));route=await routeAuthority(p,raw);approvals=await approvedCandidates(p,route,command);await checkWrite(raw,command,approvalId,{route,approvals});await checkSibling(p);const pending=await db("ohcc_operations",{phase:"in.(RESERVED,ACCEPTED,UNCERTAIN)",select:"repository",limit:"1000"});if(pending.length>=1000||pending.some((x:any)=>String(x.repository).toLowerCase()===p.repository?.toLowerCase()))throw Error("Есть незавершённая операция этого репозитория. Откройте историю; повтор запрещён.");}catch(e){reason=e instanceof Error?e.message:"Ошибка проверки";}
 return {allowed:reason===null,reason,canApprove:!!route,currentApprovals:approvals.length,approvals:approvals.map(a=>({id:a.id,source:"OHCC",command,expires:a.valid_until,instruction:a.body})),approvalBinding:route?{project:p.id,generation:route.generation,head:route.head_sha,restriction:route.restriction,modelBinding:route.model_name,profileName:route.profile.name,model:route.profile.model}:null,stopGate:route?.stop_gate??null,restriction:route?.restriction??null};
}
function russianState(value:any){
  const names:Record<string,string>={IDLE:"Ожидает поручения",RUNNING:"Работает",READY:"Готова",PAUSED:"Приостановлена",FINISHED:"Завершено",STOPPED:"Остановлено",STARTING:"Запускается",ERROR:"Ошибка",STUCK:"Зависание",UNKNOWN:"Не подтверждено",WAITING_FOR_CONFIRMATION:"Ожидает подтверждения",AWAITING_CONFIRMATION:"Ожидает подтверждения",ARCHIVED:"Архив",MISSING:"Среда отсутствует",DELETING:"Удаляется",RESERVED:"Зарезервировано",ACCEPTED:"Принято сервером",UNCERTAIN:"Требует сверки",REJECTED:"Отклонено",VERIFIED:"Подтверждена доставка"};
  return names[String(value)]??"Не подтверждено";
}
function russianReport(data:any):string{
  if(!data.ok)return data.error||"Операция отклонена";
  const lines:string[]=[];
  if(data.commands)return Object.entries(data.commands).map(([k,v])=>"/"+k+" — "+v).join("\n");
  if(data.projects){lines.push("Проекты: "+data.projects.length,...data.projects.map((p:any)=>p.name+" — "+russianState(p.execution)+" / "+russianState(p.sandbox)+"\n"+p.id));if(data.next)lines.push("Есть следующая страница в Mini App.");if(data.catalogError)lines.push(data.catalogError);}
  if(data.project){const p=data.project;lines.push(p.name,"Разработка: "+russianState(p.execution),"Среда: "+russianState(p.sandbox),"Ветка: "+(p.branch??"Не подтверждена"));if(p.lastKnownAt)lines.push("Последний подтверждённый статус: "+russianState(p.lastKnownExecution)+" ("+p.lastKnownAt+")");if(p.lastKnownSandboxAt)lines.push("Последнее подтверждённое состояние среды: "+russianState(p.lastKnownSandbox)+" ("+p.lastKnownSandboxAt+")");}
  if(data.readiness){const r=data.readiness;lines.push("Запуск: "+(r.allowed?"разрешён после подтверждения":"запрещён"),"Действующих утверждений: "+(r.currentApprovals===null?"не проверено":r.currentApprovals),"STOP-GATE: "+(r.stopGate===null?"не подтверждён":r.stopGate?"включён":"выключен"));if(r.reason)lines.push(r.reason);}
  if(Array.isArray(data.events))lines.push("События (последняя выборка): "+data.events.length,...data.events.slice(-8).map((e:any)=>(e.timestamp||"")+" — "+(e.kind||"Событие")+(e.exit_code===null?"":"; код "+e.exit_code)));
  if(data.eventsError)lines.push("События: "+data.eventsError);
  if(Array.isArray(data.operations))lines.push(data.operations.length?"История команд: "+data.operations.length:"История команд пуста",...data.operations.slice(0,12).map((o:any)=>(o.created_at||"")+" — "+(COMMANDS[o.command]??o.command)+": "+russianState(o.phase)));
  if(data.mode)lines.push("Режим Telegram: "+(data.mode==="AUTO"?"автоматический":"ручной"),"STOP-GATE: "+(data.stopGate?"включён":"выключен"));
  if("localPriority" in data)lines.push("Локальный приоритет: "+(data.localPriority??"не задан"));
  if(data.scope)lines.push("Приоритет: "+data.priority,data.scope);
  if(data.version)lines.push("Версия: "+data.version,"Telegram: "+(data.botConfigured?"настроен":"не настроен"),"Webhook: "+(data.webhookRegistered?"зарегистрирован":"не подтверждён"),"OpenHands: "+(data.openhandsConfigured?"настроен":"не настроен"),"Управление: Telegram","Политика: APPROVED_ONLY","Запись: "+(data.writeEnabled?"разрешена при всех проверках":"отключена"),"Защита: локальный допуск владельца и живой статус OpenHands","Фоновый AUTO: "+(data.autoBackgroundEnabled?"разрешён при работающем cron":"отключён"));
  if(data.url)lines.push(data.url);
  if(data.phase)lines.push("Команда: "+russianState(data.phase),"ID: "+data.requestId);
  if(data.message)lines.push(data.message);
  return lines.join("\n")||"Операция выполнена";
}

async function localQueue(){
 const rows=await db("ohcc_approvals",{enabled:"eq.true",valid_until:"gt."+new Date().toISOString(),select:"id,task_id,command,repository,branch,generation,head_sha,valid_until,owner_id,created_at",limit:"100"});
 const prefs=await db("ohcc_preferences",{select:"task_id,priority,mode,auto_generation",limit:"1000"});
 const policies=await db("ohcc_direct_policy",{select:"task_id,generation,checked_sha,exclusive_control,stop_gate,external_restriction",limit:"1000"});
 if(!Array.isArray(rows)||!Array.isArray(prefs)||rows.length>=100||prefs.length>=1000||policies.length>=1000)throw Error("Очередь не полностью прочитана");
 const local=rows.filter((a:any)=>a.owner_id===OWNER_ID&&policies.some((p:any)=>p.task_id===a.task_id&&p.external_restriction===LOCAL_POLICY_MARKER&&p.exclusive_control===true&&p.stop_gate===false&&String(p.generation)===String(a.generation)&&p.checked_sha===a.head_sha)).map((a:any)=>{const pref=prefs.find((p:any)=>p.task_id===a.task_id);return {...a,source:"OHCC",mode:pref?.mode==="AUTO"&&String(pref.auto_generation)===String(a.generation)?"AUTO":"MANUAL",priority:pref?.priority??1};}).map(({owner_id,...a}:any)=>a);
 const ids=await Promise.all(local.map((a:any)=>approvalRequestId(a.task_id,a.id,a.command)));
 const consumed=ids.length?await db("ohcc_operations",{request_id:"in.("+ids.join(",")+")",select:"request_id"}):[];
 return local.filter((a:any,i:number)=>!consumed.some((o:any)=>o.request_id===ids[i])).sort((a:any,b:any)=>b.priority-a.priority||String(a.created_at).localeCompare(String(b.created_at)));}

async function runNext(approved:boolean):Promise<QueueOutcome>{
 if(!approved)throw Error("Требуется подтверждение запуска очереди владельцем");
 const queue=(await localQueue()).filter((a:any)=>a.mode==="AUTO");
 if(!queue.length)return {ok:true,message:"Нет действующих поручений в режиме AUTO."};
 const pending=await db("ohcc_operations",{phase:"in.(RESERVED,ACCEPTED,UNCERTAIN)",select:"repository",limit:"1000"});
 if(pending.length>=1000)throw Error("Неполный журнал операций");
 for(const a of queue){
   if(pending.some((p:any)=>String(p.repository).toLowerCase()===String(a.repository).toLowerCase()))continue;
   let r;try{const p=await getProject(a.task_id);r=await readiness(p,a.command,a.id);}catch{continue;}
   if(!r.allowed)continue;
   // One command per request, deterministic approval-based reservation handles concurrent clicks.
   return await writeCommand(a.command,a.task_id,true,crypto.randomUUID(),a.id,true);
 }
 return {ok:false,error:"Нет поручения, прошедшего проверки STOP-GATE, состояния и стоимости."};
}
async function execute(command:string,id="",approved=false,requestId="",priority?:number,approvalId=""):Promise<any> {
  if(!Object.hasOwn(COMMANDS,command)) throw Error("Неизвестная команда");
  if(command==="start"||command==="help") return {ok:true,commands:COMMANDS};
  if(command==="projects"||command==="sync"){
    const projects:any[]=[],seen=new Set<string>(),cursors=new Set<string>();let cursor="",catalogError:null|string=null;
    for(let i=0;i<50;i++){
      const page=await listProjects(cursor);if(page.catalogError)catalogError=page.catalogError;
      for(const p of page.projects)if(!seen.has(p.id)){seen.add(p.id);projects.push(p);}
      if(!page.next)return {ok:true,projects,next:null,catalogError};
      if(cursors.has(page.next))throw Error("Пагинация не завершена");cursors.add(page.next);cursor=page.next;
    }
    throw Error("Список неполный: превышен лимит пагинации");
  }
  if(command==="settings") {let webhookRegistered=false;try{const info=await telegram("getWebhookInfo",{});webhookRegistered=info.url===SUPABASE_URL+"/functions/v1/openhands-control-center/webhook";}catch{} return {ok:true,version:VERSION,webhookRegistered,ownerConfigured:!!OWNER_ID,botConfigured:!!BOT_TOKEN,openhandsConfigured:!!OH_KEY,webhookConfigured:!!WEBHOOK_SECRET,writeEnabled:writesEnabled(),independent:true,exclusiveControlAttestationRequired:true,autoBackgroundEnabled:backgroundEnabled()};}
  if(command==="create"||command==="stop") throw Error("Запрещено владельцем: не создавать среды и не останавливать RUNNING");
  if(!id) throw Error("Выберите разработчика");
  const p=await getProject(id);
  if(command==="github") {if(!p.repository)throw Error("Репозиторий не подтверждён"); return {ok:true,url:"https://github.com/"+p.repository};}
  if(command==="status") {try{await reconcile(p)}catch{/* Status remains available without journal or events. */} return {ok:true,project:p};}
  if(command==="history"){const diagnostic=await reconcile(p).catch(()=>null);return {ok:true,project:p,observation:observedExecution(p),diagnostic,operations:await db("ohcc_operations",{task_id:"eq."+p.id,order:"created_at.desc",limit:"100"})};}
  if(command==="priority"){
    if(priority===undefined){
      const local=await db("ohcc_preferences",{task_id:"eq."+p.id,select:"priority"});
      return {ok:true,localPriority:local[0]?.priority??null,message:"Локальный приоритет используется для порядка проектов в Control Center."};
    }
    if(!approved||!Number.isInteger(priority)||Number(priority)<1||Number(priority)>100)throw Error("Введите локальный приоритет от 1 до 100 и подтвердите");
    await db("ohcc_preferences",{on_conflict:"task_id"},"POST",{task_id:p.id,priority,updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=representation");
    return {ok:true,priority,scope:"Только Control Center"};
  }
  if(command==="auto"||command==="manual"||command==="locks"){
 const prefs=await db("ohcc_preferences",{task_id:"eq."+p.id,select:"*"});
 if(command==="locks"){const route=await routeAuthority(p,await rawProject(p.id));return {ok:true,message:"LOCKS: "+route.checked_sha+"; "+route.restriction};}
 const mode=command==="auto"?"AUTO":"MANUAL";
 if(approved){const route=mode==="AUTO"?await routeAuthority(p,await rawProject(p.id)):null;if(route?.manualOnly)throw Error("Для AUTO подтвердите правила проекта");await db("ohcc_preferences",{on_conflict:"task_id"},"POST",{task_id:p.id,priority:prefs[0]?.priority??1,mode,auto_generation:route?.generation??null,updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=representation");}
 return {ok:true,message:"Режим Telegram: "+(approved?mode:prefs[0]?.mode??"MANUAL")+". Фоновый режим: "+(backgroundEnabled()?"включён":"выключен; доступен ручной запуск очереди")};
 }
 if(command==="diagnose"||command==="report"){
  const [check,eventResult,head]=await Promise.all([readiness(p),events(p.id).then(eventSummary).catch(()=>null),githubHead(p).catch(()=>null)]);
  return {ok:true,project:p,readiness:check,events:eventResult,eventsError:eventResult===null?"События не подтверждены":null,githubHead:head,qaVerified:false,message:"GitHub HEAD: "+(head??"не подтверждён")+". Фактический QA PASS не выводится из статуса исполнения; необходимы независимые доказательства."};
 }
 if(WRITE_COMMANDS.has(command))return writeCommand(command,id,approved,requestId,approvalId);
  throw Error("Команда не реализована");
}

async function stableRequestId(initData:string,command:string,id:string) {
  const b=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify([initData,command,id.replaceAll("-","").toLowerCase()]))));
  b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  return uuid(hex(b.slice(0,16)));
}

async function alertOwner(n:any,test=false){
  const u=new URL(APP_URL);u.searchParams.set("project",normalizeId(n.task_id));
  const prefix=test?"Диагностика уведомлений (не новое событие)":n.execution==="UNKNOWN"?"⏸ Среда приостановлена; исполнение не подтверждено":n.execution==="FINISHED"?"✓ Работа над поручением закончена; QA не подтверждён":"⚠️ Изменилось состояние разработчика";
  const detail=n.execution==="UNKNOWN"?"Среда приостановлена; статус исполнения не подтверждён.":"Разработка: "+russianState(n.execution);
  let instruction="Откройте проект, чтобы проверить возможность запуска утверждённого поручения.";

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
async function ensureMonitorConfig(){
  const secret=hex(crypto.getRandomValues(new Uint8Array(32)));
  await db("ohcc_monitor_config",{on_conflict:"id"},"POST",{id:1,secret},"resolution=ignore-duplicates,return=representation");
  const rows=await db("ohcc_monitor_config",{id:"eq.1",select:"last_scan,scanned"});
  if(rows.length!==1)throw Error("Настройка мониторинга не подтверждена");
  return rows[0];
}
async function monitorStops(req:Request,body:any,ownerAuthorized=false){
  const token=req.headers.get("X-OHCC-Monitor-Secret")||"";
  if(!ownerAuthorized){
    if(!/^[a-f0-9]{64}$/.test(token))return fail("Unauthorized monitor",401);
    const config=await db("ohcc_monitor_config",{id:"eq.1",select:"secret"});
    if(!config?.[0]?.secret||!equal(token,config[0].secret))return fail("Unauthorized monitor",401);
  }else await ensureMonitorConfig();
  if(!ownerAuthorized&&body.fix2812===true){
const idx=["ea7fa1b7cc6342b497fe7b32c1672f31","c0549b5430414f2e8431e51cfd24c380","6f014b1a1858472fb8b3a0e19d0731a8","0b318db715814f94b784431e543a81ee","671396a507cb45c8b645371a6adaa5a1","49793670d13b41e99135671ce604a3b1","4d05555c78474b7dbe7e2d0340f5acd2","4d6b221cc1f84b5d9fb660eb83f104ea","0a1fba7feb9746e1aec75bd17a246891","7ddfc8b58b4548f4bcb827f2778de8ab","23f60a19e5be445387d1d6b3e7e956a5","13cc3e10e0874cc1aed12becd09bcef7","fa507ed1191c4bedac4c11efe1b3fa99"].indexOf(body.id);if(idx<0)throw Error("id");
const raw=await rawProject(body.id),p=summarize(raw),org=raw.organization_id??raw.org_id??ENV("OHCC_OPENHANDS_ORG_ID");
const post=async(path:string)=>await fetch("https://app.all-hands.dev"+path,{method:"POST",headers:{Authorization:"Bearer "+OH_KEY,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(45000)});
if(body.op==="wake"&&["PAUSED","ERROR"].includes(p.sandbox)&&["UNKNOWN","ERROR","FINISHED","STOPPED","PAUSED"].includes(p.execution)&&/^[A-Za-z0-9_-]+$/.test(p.sandboxId??""))return json({idx,status:(await post("/api/v1/sandboxes/"+p.sandboxId+"/resume")).status});
const active=await activeProfile(raw);
if(active.name==="Default"&&active.model==="openhands/deepseek-v4.1-flash"&&body.op==="sync"&&TERMINAL.has(p.execution)&&p.sandbox==="RUNNING"){await ensureSelectedProfile(raw,p,active);return json({idx,ok:true,route:(await runtimeRouter(raw,p)).selection?.manual_route_name});}return json({idx,s:p.sandbox,e:p.execution,active:active.name});
  }
  if(body.modelProbe===true){
    const raw=await rawProject(String(body.id||"")),p=summarize(raw);
    let active=null,router=null,activeError=null,routerError=null;
    try{active=await activeProfile(raw);}catch(e){activeError=e instanceof Error?e.message:"MODEL_UNVERIFIED";}
    try{const x=await runtimeRouter(raw,p);router={enabled:x.enabled,selection:x.selection,routes:x.routes.map((r:any)=>({name:r.name,model:r.model}))};}catch(e){routerError=e instanceof Error?e.message:"MODEL_SWITCH_FAILED";}
    let preview=null;
    if(body.preview===true){
      try{const x=await previewQuick(p.id,"continue");preview={ok:true,alreadyRunning:x.alreadyRunning??false,first:x.binding?.first??null,profile:x.binding?.profileName??null,model:x.binding?.model??null};}catch(e){preview={ok:false,error:e instanceof Error?e.message:"Не подтверждено"};}
    }
    const credentials=body.credentials===true&&active&&router?await credentialProbe(raw,p,active):null;
    const failure=credentials?await latestFailure(p):null;
    return json({failure,ok:!!active&&!!router,version:VERSION,project:{id:p.id,execution:p.execution,sandbox:p.sandbox},active,router,activeError,routerError,preview,credentials});
  }
  // Narrow diagnostic using the existing authenticated monitor: no dispatch, notification or AUTO.
  if(body.reconcileOnly===true){
    const id=String(body.requestId??"");
    if(!UUID.test(id))return fail("Некорректный ID операции",400);
    const rows=await db("ohcc_operations",{request_id:"eq."+id,select:"request_id,task_id,command,phase,detail,http_status,dispatch_started_at"});
    if(rows.length!==1)return fail("Операция не найдена",404);
    const p=summarize(await rawProject(rows[0].task_id));
    let diagnostic=await reconcile(p).catch(()=>null);
    if(p.execution==="ERROR"&&!diagnostic){
      try{diagnostic=classifyAgentError(await recentEvents(p.id,rows[0].dispatch_started_at),Date.parse(rows[0].dispatch_started_at));}catch{}
    }
    const current=await db("ohcc_operations",{request_id:"eq."+id,select:"request_id,command,phase,detail,http_status"});
    return json({ok:true,version:VERSION,project:{id:p.id,execution:p.execution,sandbox:p.sandbox},observation:observedExecution(p),diagnostic,operation:current[0]??null});
  }
  const sampled_at=new Date().toISOString();
  const projects:any[]=[];let cursor="";const seen=new Set<string>(),cursors=new Set<string>();

  for(let page=0;page<10;page++){
    const data=await listProjects(cursor);
    for(const p of data.projects)if(!seen.has(p.id)){seen.add(p.id);projects.push({...p,repository:p.repository||("Репозиторий не подтверждён · "+p.id.slice(0,8))});}
    if(!data.next){cursor="";break;}
    if(cursors.has(data.next))throw Error("Повтор курсора мониторинга");
    cursors.add(data.next);cursor=data.next;
  }
  if(cursor)throw Error("Список мониторинга неполный");
  if(!projects.length)throw Error("Нет подтверждённых проектов");
  const pending=await db("ohcc_operations",{phase:"in.(ACCEPTED,UNCERTAIN,RESERVED)",select:"task_id",limit:"100"});
  const pendingIds=new Set(pending.map((x:any)=>x.task_id));
  for(const p of projects.filter(p=>pendingIds.has(p.id)).slice(0,5))try{const live=summarize(await rawProject(p.id));const diagnostic=await reconcile(live);if(live.execution==="ERROR")console.info("OHCC_EXECUTION_ERROR",JSON.stringify({taskId:live.id,sandbox:live.sandbox,diagnostic}));}catch{/* Next monitor tick may reconcile. */}
  // Don't overwrite a previous active observation with an inconclusive poll.
  // A contradictory RUNNING/PAUSED observation is a confirmed pause, not a confirmed completed task.
  const observations=projects.filter(p=>p.execution!=="UNKNOWN"||p.sandbox==="PAUSED")
    .map(p=>p.sandbox==="PAUSED"&&["RUNNING","STARTING"].includes(p.execution)?{...p,execution:"UNKNOWN"}:p);
  const v7Reports=ENV("OHCC_V7_REPORTS_ENABLED")==="true"&&body.test!==true;
  const notices=await db(v7Reports?"rpc/ohcc_v7_observe_states":"rpc/ohcc_observe_states",{},"POST",{items:observations,sampled_at});
  await db("ohcc_monitor_config",{id:"eq.1"},"PATCH",{scanned:projects.length});
  if(!Array.isArray(notices))throw Error("Некорректный ответ журнала");
  // Diagnostic sends only an observed current status, explicitly not a newly detected event.
  if(body.test===true){
    const p=projects.find(p=>p.repository.startsWith("tctrust24/SOVA-")&&(TERMINAL.has(p.execution)||p.sandbox==="PAUSED"));
    if(!p)throw Error("Нет подтверждённой остановленной или приостановленной среды для диагностики");
    const rows=await db("ohcc_notifications",{},"POST",{task_id:p.id,repository:p.repository,branch:p.branch,execution:p.execution,sandbox:p.sandbox,is_test:true});
    notices.push(rows[0]);
  }
  let delivered=0;
  let v7ReportFailures=0;
  if(v7Reports){
    const queue=await db("rpc/ohcc_v7_pending_stops",{},"POST",{p_limit:4});
    if(!Array.isArray(queue))throw Error("Очередь отчётов не подтверждена");
    for(const entry of queue){
      try{if(await processStopNotice(entry.notice,v7StopIO())==="SENT")delivered++;}
      catch{v7ReportFailures++;try{await db("rpc/ohcc_v7_defer_stop",{},"POST",{p_task:entry.task_id,p_stop:entry.stop_event_id});}catch{/* Pending stays visible; never requeue SENDING. */}}
    }
  }else for(const n of notices)if(await alertOwner(n,n.is_test===true))delivered++;
  if(!ownerAuthorized&&body.test!==true)await runApprovedFollowup().catch(()=>{});
  let autoResult=null;
  if(!ownerAuthorized&&body.test!==true&&backgroundEnabled()){
    try{const x=await runNext(true);autoResult={ok:x.ok,phase:x.phase??null,requestId:x.requestId??null,message:x.message??x.error??null};}catch(e){autoResult={ok:false,message:e instanceof Error?e.message:"Не подтверждено"};}
  }
  return json({ok:true,scanned:projects.length,detected:notices.length,delivered,...(v7Reports?{v7ReportFailures}:{}),test:body.test===true,autoResult});
}

/** OHCC 6: read-only repository metadata and evidence-bound reports. */
const DOC_NAMES = /(^|\/)(AGENTS\.md|README\.md|(?:PROJECT[_-])?SPEC[^/]*\.md|TECHNICAL[^/]*\.md|ARCHITECTURE\.md|ROADMAP[^/]*\.(md|json)|REQUIREMENTS[^/]*\.(md|json)|QA[^/]*\.(md|json)|LOCKS[^/]*\.(md|json)|COMMANDS\.json|RECOVERY\.json|PROJECT_STATE\.json|FINAL_REPORT\.md|OWNER-PROGRESS\.md|USER-RESULTS\.md|RELEASE\.json|(?:[^/]*STOP[-_]GATE[^/]*)\.(md|json))$/i;
/** The branch GitHub proves for a commit; an unavailable provider yields no proof, never a guess. */
async function v7ProvenBranches(repository:unknown,sha:unknown){
 if(typeof repository!=="string"||!/^[-\w.]+\/[-\w.]+$/.test(repository))return [];
 return await provenBranches(repository,String(sha??""),(repo:string,path:string)=>githubJson({repository:repo},path,true));
}
async function githubJson(p:any,path:string,optional=false){
 if(!p.repository||!safeRepo(p.repository)||!path.startsWith("/"))throw Error("Репозиторий не подтверждён");
 const token=ENV("OHCC_GITHUB_READ_TOKEN");
 const r=await requestWithDeadline("https://api.github.com/repos/"+p.repository+path,{headers:{Accept:"application/vnd.github+json",...(token?{Authorization:"Bearer "+token}:{}),"X-GitHub-Api-Version":"2022-11-28"},redirect:"error"},"GitHub: чтение документации",true,10000);
 if(optional&&r.status===404)return null;
 if(!r.ok)throw Error("GitHub HTTP "+r.status);
 return r.json();
}
function safeDocPath(x:unknown):x is string{
 return typeof x==="string"&&x.length<=240&&/^[a-zA-Z0-9._/ -]+$/.test(x)&&!x.includes("..")&&!x.startsWith("/")&&!/(token|password|secret|api[-_]?key)/i.test(x);
}
async function repositoryDocs(p:any,head:string){
 const t=await githubJson(p,"/git/trees/"+head+"?recursive=1");
 if(!Array.isArray(t?.tree)||t.truncated)throw Error("Список документов GitHub неполный");
 const all=t.tree.filter((x:any)=>x.type==="blob"&&safeDocPath(x.path)).map((x:any)=>x.path as string);
 return [...new Set<string>(all.filter((x:string)=>DOC_NAMES.test(x)||x===".ohcc/plan.json"||x===".ohcc/report.json"))].sort().slice(0,40);
}
async function repoText(p:any,path:string,head:string){
 if(!safeDocPath(path)||!/^[a-f0-9]{40}$/i.test(head))throw Error("Некорректный адрес документа");
 const x=await githubJson(p,"/contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref="+head,true);
 if(!x)return null;
 if(x.type!=="file"||x.encoding!=="base64"||typeof x.content!=="string"||Number(x.size)>250000)throw Error("Некорректный документ "+path);
 return new TextDecoder().decode(Uint8Array.from(atob(x.content.replace(/\s/g,"")),c=>c.charCodeAt(0)));
}
async function repoFile(p:any,path:string,head:string){
 const text=await repoText(p,path,head);return text===null?null:JSON.parse(text);
}
function legacyMetrics(text:string){
 const metrics:any[]=[];
 for(const line of text.split(/\r?\n/).slice(0,40)){
   const m=line.match(/^\s*[-*]\s*(Разработчик|Владелец):\s*\*\*(\d+)\/(\d+)\s*=\s*[\d.,]+%\s+PASS\*\*,\s*FAIL\s+(\d+),\s*BLOCKED\s+(\d+),\s*NOT RUN\s+(\d+)\.?\s*$/i);
   if(!m)continue;
   const [pass,total,fail,blocked,notRun]=m.slice(2).map(Number);
   if(total<=0||total>100000||pass+fail+blocked+notRun!==total)continue;
   if(metrics.some(x=>x.role===m[1]))continue;
   metrics.push({role:m[1],pass,total,fail,blocked,notRun,percent:Math.round(1000*pass/total)/10});
 }
 return metrics;
}
async function legacyReport(p:any,head:string){
 for(const path of ["OWNER-PROGRESS.md","USER-RESULTS.md","FINAL_REPORT.md"]){
   try{
     const body=await repoText(p,path,head);
     if(!body?.trim())continue;
     return {path,head,metrics:legacyMetrics(body),excerpt:redactDeveloperText(body.slice(0,4500))};
   }catch{/* An unavailable document is not a verified report. */}
 }
 return null;
}
function evidenceReport(plan:any,report:any,head:string,current:boolean){
 if(!plan||plan.schema!=="ohcc.plan.v1"||!Array.isArray(plan.criteria)||!plan.criteria.length||plan.criteria.length>2000) return {state:"NO_PLAN",percent:null,total:null,pass:null,fail:null,open:null,groups:[],detail:"Нет машиночитаемого плана .ohcc/plan.json. Существующие критерии не заменяются."};
 const criteria=plan.criteria;
 if(criteria.some((c:any)=>!c||typeof c.id!=="string"||!/^[a-zA-Z0-9_-]{1,80}$/.test(c.id)||typeof c.stage!=="string"||typeof c.kind!=="string")||new Set(criteria.map((c:any)=>c.id)).size!==criteria.length)throw Error("План содержит некорректные или дублированные критерии");
 const required=criteria.filter((c:any)=>c.required!==false);
 if(!required.length)throw Error("Нет обязательных критериев");
 const valid=report?.schema==="ohcc.report.v1"&&Array.isArray(report.results)&&/^[a-f0-9]{40}$/i.test(report.tested_commit||"");
 const matched=new Map<string,any>();
 if(valid)for(const r of report.results){if(!r||typeof r.id!=="string"||matched.has(r.id)||!criteria.some((c:any)=>c.id===r.id)||!["PASS","FAIL","OPEN","BLOCKED"].includes(r.status))throw Error("Некорректный или дублированный результат QA");matched.set(r.id,r);}
 const counts={pass:0,fail:0,open:0};const groups=new Map<string,any>();const issues:any[]=[],criterionClaims:any[]=[];
 for(const c of required){
   const r=matched.get(c.id);
   // A result without a concrete evidence reference is not counted as passed.
   const proof=v7Proof(r?.evidence);
   const status=r?.status==="PASS"&&proof?"pass":r?.status==="FAIL"?"fail":"open";
   criterionClaims.push({id:c.id,status,proof});
   counts[status]++;
   const key=String(c.kind).slice(0,80),g=groups.get(key)||{kind:key,total:0,pass:0,fail:0,open:0};g.total++;g[status]++;groups.set(key,g);
   if(status!=="pass")issues.push({id:c.id,stage:c.stage.slice(0,90),kind:key,status,detail:safeText(r?.detail,500)||null});
 }
 const state=!valid?"NO_REPORT":!current?"STALE":"REPORTED";
 const candidateHash=report?.plan_hash??report?.planHash;
 const declaredPlanHash=reportMatchesPlan(report,candidateHash)?candidateHash:null;
 const declaredVersion=typeof report?.version==="string"&&report.version.trim()?report.version.trim().slice(0,80):null;
 return {state,percent:state==="REPORTED"?Math.floor(counts.pass*100/required.length):null,total:required.length,...counts,groups:[...groups.values()],issues:issues.slice(0,250),criterionClaims,testedCommit:valid?report.tested_commit:null,head,planHash:declaredPlanHash,version:declaredVersion,stage:safeText(report?.stage,90),summary:safeText(report?.summary,1600),independentlyVerified:false,detail:state==="REPORTED"?"Данные отчёта разработчика, привязанные к версии. Независимая приёмка отдельно.":state==="STALE"?"Отчёт другой версии. Процент текущей версии не подтверждён.":"Отчёт разработчика ещё не опубликован."};
}
async function reportCurrent(p:any,report:any,head:string){
 const tested=report?.tested_commit;
 if(!/^[a-f0-9]{40}$/i.test(tested||""))return false;
 for(const claimed of [report?.task_id,report?.taskId])if(claimed!=null){try{if(normalizeId(String(claimed))!==normalizeId(String(p.id)))return false;}catch{return false;}}
 if(tested===head)return true;
 const comparison=await githubJson(p,"/compare/"+tested+"..."+head,true);
 return !!comparison&&comparison.status==="ahead"&&Number(comparison.total_commits)>0&&Number(comparison.total_commits)<=20&&Array.isArray(comparison.files)&&comparison.files.length>0&&comparison.files.length<300&&comparison.files.every((x:any)=>x.filename===".ohcc/report.json"&&(!x.previous_filename||x.previous_filename===".ohcc/report.json"));
}
function redactDeveloperText(value:string){
 return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g," ").replace(/(?:Bearer\s+|ghp_|github_pat_|sk-[A-Za-z0-9_-]*|xox[baprs]-)[A-Za-z0-9_.-]+/gi,"[секрет скрыт]").replace(/(?:api[-_ ]?key|token|password|secret|authorization)\s*[:=]\s*[^\s,;]+/gi,"[секрет скрыт]").replace(/\b\d{6,12}:[A-Za-z0-9_-]{20,}\b/g,"[секрет скрыт]").slice(0,16000);
}
function lastDeveloperMessage(items:any[],full=true){
 const candidates=items.filter(e=>e?.kind==="MessageEvent"&&["agent","assistant"].includes(e.source??e.role??e.message?.role));
 const texts=candidates.map(e=>{
   const value=e.message?.content??e.content??e.message;
   const content=typeof value==="string"?value:Array.isArray(value)?value.filter(x=>x?.type==="text"&&typeof x.text==="string").map(x=>x.text).join("\n"):"";
   if(!full)return {timestamp:safeText(e.timestamp,50),text:redactDeveloperText(content)};
   const clean=redactAnswer(content);
   return {timestamp:safeText(e.timestamp,50),text:clean.text,sourceTruncated:clean.truncated,redactions:clean.redactions,sha256:clean.sha256,originalChars:clean.originalChars};
 }).filter(x=>x.text.trim()).sort((a,b)=>(Date.parse(b.timestamp??"")||0)-(Date.parse(a.timestamp??"")||0));
 return texts[0]??null;
}
// The version must match a manifest at the tested commit, never a current branch or a guess.
async function v7ArtifactVersion(p:any,tested:string){
 try{
  const file=await v7Artifact(p,"package.json",tested);
  if(file){const data=JSON.parse(new TextDecoder().decode(file.bytes));return typeof data?.version==="string"&&data.version.trim()?data.version.trim().slice(0,80):null;}
  if(isCC7Repository(p.repository)){
   const manifestFile=await v7Artifact(p,".ohcc/version.json",tested);
   if(manifestFile){const manifest=parseVersionManifest(new TextDecoder().decode(manifestFile.bytes));if(manifest.project.toLowerCase()===String(p.repository).toLowerCase())return manifest.version;}
  }
 }catch{/* No accessible exact manifest. */}
 return null;
}
// Independent binding evidence: plan bytes at the reported head + owner approval + real commit.
async function v7BindingEvidence(p:any,report:any){
 const out:{plan:any,build:any}={plan:null,build:null};
 if(report?.state!=="REPORTED")return out;
 const head=report?.head,tested=report?.testedCommit;
 let planCriteria:any[]=[], allPlanCriteria:any[]=[];
 if(typeof head==="string"&&/^[a-f0-9]{40}$/.test(head)){
  try{
   const planFile=await v7Artifact(p,".ohcc/plan.json",head);
   if(planFile){
    const data=JSON.parse(new TextDecoder().decode(planFile.bytes));
    planCriteria=validateProjectPlan(p.repository,data);
    allPlanCriteria=data.criteria;
    const stages=projectStages(p.repository,planCriteria);
    const approvals=await db("ohcc_v7_approved_plans",{project_key:"eq."+String(p.repository).toLowerCase(),branch:"eq."+p.branch,plan_hash:"eq."+planFile.hash,owner_id:"eq."+OWNER_ID,select:"plan_hash"});
    out.plan={hash:planFile.hash,approved:approvals.length===1,stages};
   }
  }catch{/* Evidence unavailable: the binding stays unverified, the report is still kept. */}
 }
 if(typeof tested==="string"&&/^[a-f0-9]{40}$/.test(tested)){
  let commitVerified=false;
  try{
   const commit:any=await githubJson(p,"/commits/"+tested,true);
   commitVerified=!!commit&&String(commit.sha??"").toLowerCase()===tested.toLowerCase();
  }catch{commitVerified=false;}
  const artifactVersion=await v7ArtifactVersion(p,tested);
  let qa:any=null;
  if(out.plan){
   try{
    const rows=await db("ohcc_v7_evidence_reviews",{project_key:"eq."+String(p.repository).toLowerCase(),branch:"eq."+p.branch,build_sha:"eq."+tested,plan_hash:"eq."+out.plan.hash,owner_id:"eq."+OWNER_ID,independently_attested:"eq.true",select:"criterion_id,evidence_path,evidence_hash,status,reviewed_at,review_id",order:"reviewed_at.desc,review_id.desc",limit:"1000"});
    // Never declare completeness at the server cap; no silent truncation.
    if(!Array.isArray(rows)||rows.length>=1000)throw Error("История QA превышает лимит");
    const required=planCriteria;
    const stageCriteria=stageCriteriaIds(p.repository,required,report?.stage);
    const knownCriteria=new Set(allPlanCriteria.map((c:any)=>c?.id));
    const stageIds=new Set(stageCriteria), cache=new Map<string,Promise<any>>();
    const claims=new Map<string,any>((Array.isArray(report?.criterionClaims)?report.criterionClaims:[]).map((r:any)=>[r.id,r]));
    const reportConflicts=new Set<string>();
    for(const id of stageCriteria)if(claims.get(id)?.status!=="pass")reportConflicts.add(id);
    const reviews:any[]=[];
    for(const row of rows){
     // Other known stages have their own acceptance. Unknown criteria remain fail-closed.
     if(knownCriteria.has(row.criterion_id)&&!stageIds.has(row.criterion_id))continue;
     let digestVerified=false;
     try{
      if(!cache.has(row.evidence_path))cache.set(row.evidence_path,v7Artifact(p,row.evidence_path,tested));
      const artifact=await cache.get(row.evidence_path);digestVerified=!!artifact&&artifact.hash===row.evidence_hash;
     }catch{digestVerified=false;}
     const claim=claims.get(row.criterion_id);
     if(stageIds.has(row.criterion_id)&&row.status==="PASS"&&(!claim?.proof||claim.proof.path!==row.evidence_path||(claim.proof.expected&&claim.proof.expected!==row.evidence_hash)))reportConflicts.add(row.criterion_id);
     reviews.push({id:row.criterion_id,status:row.status,path:row.evidence_path,digest:row.evidence_hash,digestVerified});
    }
    qa={repository:p.repository,commit:tested,planHash:out.plan.hash,stageCriteria,reviews,reportConflicts:[...reportConflicts]};
   }catch{qa=null;}
  }
  out.build={repository:p.repository??null,commit:tested,commitVerified,version:artifactVersion,versionVerified:!!artifactVersion&&artifactVersion===report?.version,qa};
 }
 return out;
}
// v7 durable reports use only cloud reads, server-side redaction and the dedicated report RPCs.
function v7StopIO(){
 const lookup=(key:any)=>({task_id:"eq."+normalizeId(key.taskId),stop_event_id:"eq."+key.stopId});
 return {
  async checkpoint(id:string){const rows=await db("ohcc_v7_event_cursors",{task_id:"eq."+id,select:"checkpoint"});return rows[0]?.checkpoint??null;},
  ...(ENV("OHCC_V7_RESUMABLE_SCAN_ENABLED")==="true"?{
   async loadScan(key:any){const rows=await db("ohcc_v7_stop_queue",{...lookup(key),select:"scan_revision,scan_state"});if(rows.length!==1)throw Error("Очередь сканирования не подтверждена");return {revision:rows[0].scan_revision,state:rows[0].scan_state};},
   async persistScanPage(key:any,events:any[],old:string|null,next:string,revision:number,state:any){await db("rpc/ohcc_v7_persist_stop_scan",{},"POST",{p_task:key.taskId,p_stop:key.stopId,p_events:events,p_old:old,p_next:next,p_revision:revision,p_state:state});},
   async countObserved(key:any,cutoff:string){return await db("rpc/ohcc_v7_count_observed",{},"POST",{p_task:key.taskId,p_cutoff:cutoff});}
  }:{}),
  async fetchCloudPage(id:string,cursor:string){
   const data=await openhands("/api/v1/conversation/"+normalizeId(id)+"/events/search",{limit:"50",sort_order:"TIMESTAMP_DESC",...(cursor?{page_id:cursor}:{})});
   return {items:Array.isArray(data)?data:data?.items,next:cursorValue(data?.next_page_id)||""};
  },
  normalizeEvent(id:string,e:any){
   const text=lastDeveloperMessage([e],false)?.text??null;
   const error=classifyAgentError([e],0)?.reason??null;
   return {taskId:id,id:e.id,at:new Date(e.timestamp).toISOString(),kind:redactDeveloperText(safeText(e.kind,60)??""),source:redactDeveloperText(safeText(e.source,30)??""),text,error,exitCode:Number.isInteger(e.observation?.exit_code)?e.observation.exit_code:null};
  },
  reportAnswer(e:any){return lastDeveloperMessage([e]);},
  async persistPage(id:string,events:any[],old:string|null,next:string){await db("rpc/ohcc_v7_persist_page",{},"POST",{p_task:id,p_events:events,p_old:old,p_next:next});},
  async findReport(key:any){const rows=await db("ohcc_v7_stop_reports",{...lookup(key),select:"report,delivery"});return rows[0]??null;},
  async buildReport(n:any,events:any[],observedCount=events.length){
   const p={id:n.task_id,repository:n.repository,branch:n.branch,execution:n.execution,sandbox:n.sandbox};
   const ordered=[...events].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
   const last=ordered.find(e=>e.text);
   const failure=n.execution==="ERROR"?ordered.find(e=>e.error):null;
   const reason=failure?.error?("Ошибка из истории до остановки (связь с поручением не подтверждена): "+failure.error):(n.execution==="FINISHED"?"OpenHands подтвердил завершение поручения; приёмка отдельно":n.sandbox==="PAUSED"?"Среда приостановлена; причина остановки не подтверждена":"Точная причина остановки не подтверждена");
   let current:any=null;
   try{
    const live=v7Session(await rawProject(n.task_id));
    if(!live.identityConflict&&live.repository?.toLowerCase()===String(n.repository).toLowerCase()&&live.branch===n.branch&&live.execution===n.execution&&live.sandbox===n.sandbox){
     const x=await structuredReport(n.task_id);
     if(x.project.repository?.toLowerCase()===String(n.repository).toLowerCase()&&x.project.branch===n.branch&&x.project.execution===n.execution&&x.project.sandbox===n.sandbox)current=x.report;
    }
   }catch{/* No source available: report observed facts only. */}
   const evidence=await v7BindingEvidence(p,current);
   const result=boundStopReport({project:p,reason,report:{...(current??{}),lastDeveloperMessage:last?(last.reportAnswer??{text:last.text}):null},plan:evidence.plan??undefined,build:evidence.build??undefined,branchProven:await v7ProvenBranches(p.repository,current?.testedCommit)});
   return {...result,observedAt:n.detected_at,retrievedAt:new Date().toISOString(),reportScope:current?"Снимок GitHub после остановки; HEAD на момент остановки не установлен":"Только история остановки; версия и QA не подтверждены",eventCount:observedCount,answerScope:"Последний доступный ответ до остановки; принадлежность конкретному поручению не подтверждена"};
  },
  async ensureReport(key:any,report:any){await db("ohcc_v7_stop_reports",{on_conflict:"task_id,stop_event_id"},"POST",{task_id:key.taskId,stop_event_id:key.stopId,report},"resolution=ignore-duplicates,return=representation");},
  async claimPending(key:any){const rows=await db("rpc/ohcc_v7_claim_report",{},"POST",{p_task:key.taskId,p_stop:key.stopId});return rows[0]??null;},
  async send(report:any){
   const delivery=stopReportDelivery(report);
   if(delivery.kind==="parts"){
    let index=0;
    for(const part of delivery.parts){
     const sent=await telegram("sendMessage",{chat_id:OWNER_ID,text:part});
     if(!Number.isSafeInteger(sent?.message_id))throw Error("Telegram не подтвердил доставку части "+(++index));
    }
    return {ok:true};
   }
   if(delivery.kind==="document"){
    const sent=await sendDocument(OWNER_ID,delivery.name,new TextEncoder().encode(delivery.text),"Отчёт разработчика — "+(report.sourceTruncated===true?"неполный исходный ответ":"полный очищенный текст"));
    if(!Number.isSafeInteger(sent?.message_id)||!sent?.document?.file_id)throw Error("Telegram не подтвердил доставку документа");
    return {ok:true};
   }
   const sent=await telegram("sendMessage",{chat_id:OWNER_ID,text:delivery.text});
   if(!Number.isSafeInteger(sent?.message_id))throw Error("Telegram не подтвердил доставку");
   return {ok:true};
  },
  async mark(key:any,state:string,attempt?:string|null,detail?:string|null){
   const r=await db("rpc/ohcc_v7_finish_report",{},"POST",{p_task:key.taskId,p_stop:key.stopId,p_state:state,p_attempt:attempt??null,p_error:detail??null});
   if(r!==true)throw Error("Результат доставки не сохранён: резервирование устарело");
  }
 };
}
async function structuredReport(id:string){
 const raw=await rawProject(id),p=summarize(raw),head=await githubHead(p);
 const [planFile,report,last]=await Promise.all([v7Artifact(p,".ohcc/plan.json",head),repoFile(p,".ohcc/report.json",head),recentEvents(p.id).then(lastDeveloperMessage).catch(()=>null)]);
 const plan=planFile?JSON.parse(new TextDecoder().decode(planFile.bytes)):null;
 if(plan&&isCC7Repository(p.repository))validateProjectPlan(p.repository,plan);
 const current=(!isCC7Repository(p.repository)||reportMatchesPlan(report,planFile?.hash))&&await reportCurrent(p,report,head).catch(()=>false);
 const evidence=evidenceReport(plan,report,head,current);
 const legacy=evidence.state!=="REPORTED"?await legacyReport(p,head):null;
 return {ok:true,project:p,report:{...evidence,legacy,lastDeveloperMessage:last,analysis:observedAnswerAnalysis(last?.text,last?.sourceTruncated===true)}};
}
async function v7Artifact(p:any,path:string,head:string){
 if(!safeDocPath(path)||! /^[a-f0-9]{40}$/.test(head))throw Error("Некорректная ссылка доказательства");
 const x=await githubJson(p,"/contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref="+head,true);
 if(!x)return null;
 if(x.type!=="file"||x.encoding!=="base64"||typeof x.content!=="string"||!Number.isSafeInteger(x.size)||x.size<1||x.size>250000)throw Error("Файл доказательства не подтверждён");
 const bytes=Uint8Array.from(atob(x.content.replace(/\s/g,"")),c=>c.charCodeAt(0));
 if(bytes.length!==x.size)throw Error("Размер доказательства не совпадает");
 const hash=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)));
 return {hash,bytes,path};
}
function v7Proof(value:any){
 const path=typeof value==="string"?value:value?.path;
 const expected=typeof value==="object"?value?.sha256:null;
 if(!safeDocPath(path)||path===".ohcc/plan.json"||path===".ohcc/report.json"||(expected!=null&&!/^[a-f0-9]{64}$/.test(expected)))return null;
 return {path,expected};
}
async function v7Progress(body:any){
 const id=normalizeId(String(body.id||"")),p=v7Session(await rawProject(id));
 if(p.identityConflict||!p.repository||!p.branch)throw Error("Идентичность проекта не подтверждена");
 const head=await githubHead(p),projectKey=p.repository.toLowerCase();
 const planFile=await v7Artifact(p,".ohcc/plan.json",head);
 if(!planFile)return {ok:true,state:"NO_PLAN",head,percent:null,total:isCC7Repository(p.repository)?109:null,publicationReady:false,releaseAuthorized:false,history:[]};
 const data=JSON.parse(new TextDecoder().decode(planFile.bytes));
 const plan=validateProjectPlan(p.repository,data);
 const planHash=planFile.hash,scope={project_key:"eq."+projectKey,branch:"eq."+p.branch};
 const planURL="https://github.com/"+p.repository+"/blob/"+head+"/.ohcc/plan.json";
 let approvals=await db("ohcc_v7_approved_plans",{...scope,plan_hash:"eq."+planHash,owner_id:"eq."+OWNER_ID,select:"plan_hash"});
 if(body.action==="v7_approve_plan"){
  if(body.approved!==true||body.head!==head||body.planHash!==planHash)throw Error("Подтвердите текущий план и его SHA-256");
  await db("ohcc_v7_approved_plans",{on_conflict:"project_key,branch,plan_hash"},"POST",{project_key:projectKey,branch:p.branch,plan_hash:planHash,owner_id:OWNER_ID},"resolution=ignore-duplicates,return=representation");
  approvals=await db("ohcc_v7_approved_plans",{...scope,plan_hash:"eq."+planHash,owner_id:"eq."+OWNER_ID,select:"plan_hash"});
 }
 const planApproved=approvals.length===1;

 const report=await repoFile(p,".ohcc/report.json",head);
 const candidateCurrent=report?.schema==="ohcc.report.v1"&&Array.isArray(report.results)&&reportMatchesPlan(report,planHash)&&await reportCurrent(p,report,head).catch(()=>false);
 const current=candidateCurrent&&(!isCC7Repository(p.repository)||(projectStages(p.repository,plan).includes(report.stage)&&typeof report.version==="string"&&!!report.version&&await v7ArtifactVersion(p,report.tested_commit)===report.version));
 const build=current?report.tested_commit:head;
 const claims=new Map<string,any>();
 if(current){
  for(const row of report.results){
   if(!row||typeof row.id!=="string"||claims.has(row.id)||!data.criteria.some((c:any)=>c.id===row.id)||!["PASS","FAIL","OPEN","BLOCKED"].includes(row.status))throw Error("Неоднозначный отчёт разработчика");
   claims.set(row.id,{id:row.id,status:row.status,commit:build,proof:v7Proof(row.evidence)});
  }
 }
 const reviewFilter={...scope,build_sha:"eq."+build,plan_hash:"eq."+planHash,owner_id:"eq."+OWNER_ID};
 if(body.action==="v7_evidence_preview"||body.action==="v7_review_evidence"){
  const claim=claims.get(body.criterionId);
  if(!plan.some((c:any)=>c.id===body.criterionId)||!claim?.proof)throw Error("Нет доказательства текущей сборки");
  const artifact=await v7Artifact(p,claim.proof.path,build);
  if(!artifact||claim.proof.expected&&claim.proof.expected!==artifact.hash)throw Error("Доказательство отсутствует или SHA-256 не совпадает");
  if(body.action==="v7_evidence_preview")return {ok:true,head,build,planHash,criterionId:claim.id,claimed:claim.status,path:artifact.path,digest:artifact.hash,url:"https://github.com/"+p.repository+"/blob/"+build+"/"+artifact.path.split("/").map(encodeURIComponent).join("/")};
  if(!planApproved||body.approved!==true||body.independentAttested!==true||body.head!==head||body.build!==build||body.planHash!==planHash||body.digest!==artifact.hash||body.path!==artifact.path||!["PASS","FAIL"].includes(body.status)||(body.status==="PASS"&&claim.status!=="PASS"))throw Error("Требуется независимая проверка и подтверждение точного доказательства владельцем");
  await db("ohcc_v7_evidence_reviews",{on_conflict:"project_key,branch,build_sha,plan_hash,criterion_id,evidence_path,evidence_hash,status,owner_id"},"POST",{project_key:projectKey,branch:p.branch,build_sha:build,plan_hash:planHash,criterion_id:claim.id,evidence_path:artifact.path,evidence_hash:artifact.hash,status:body.status,owner_id:OWNER_ID,independently_attested:true},"resolution=ignore-duplicates,return=representation");
 }
 // Read all reviews, bounded and stable; fail closed if the history is too large.
 const reviewRows=await db("ohcc_v7_evidence_reviews",{...reviewFilter,select:"criterion_id,evidence_path,evidence_hash,status,owner_id,independently_attested,reviewed_at,review_id",order:"reviewed_at.desc,review_id.desc",limit:"1000"});
 if(!Array.isArray(reviewRows)||reviewRows.length>=1000)throw Error("История приёмки превышает лимит; готовность не подтверждена");
 const latest=new Map<string,any>();
 for(const r of reviewRows)if(!latest.has(r.criterion_id))latest.set(r.criterion_id,r);
 const evidence=Array.from(claims.values()).map((c:any)=>{
  const r=latest.get(c.id);
  // A prior independent review read and hashed this exact immutable build/path.
  const hash=r&&c.proof?.path===r.evidence_path&&(!c.proof.expected||c.proof.expected===r.evidence_hash)?r.evidence_hash:null;
  return {id:c.id,commit:build,status:c.status,path:c.proof?.path??null,digest:hash};
 });
 const reviews=reviewRows.map((r:any)=>({id:r.criterion_id,commit:build,planHash,path:r.evidence_path,digest:r.evidence_hash,status:r.status,reviewer:r.owner_id,independent:r.independently_attested===true}));
 const history=await db("ohcc_v7_progress",{...scope,select:"build_sha,recorded_at,snapshot",order:"recorded_at.desc",limit:"50"});
 const snapshot=v7Readiness(plan,evidence,build,history[0]?.snapshot??null,{planApproved,planHash,owner:OWNER_ID,reviews});
 // P09 is the integration phase of the entire approved matrix, not an ordinary subset.
 if(isCC7Repository(p.repository)&&(!current||report.stage!==CC7_FINAL_INTEGRATION_STAGE)){
  snapshot.publicationReady=false;
  snapshot.publication={state:planApproved?"BLOCKED":"DENIED",reasons:[...snapshot.publication.reasons,{code:"CC7_FINAL_INTEGRATION_MISSING"}]};
 }
 const rows=snapshot.rows.map((r:any)=>({...r,path:claims.get(r.id)?.proof?.path??null,requirement:safeText(plan.find((c:any)=>c.id===r.id)?.requirement,500)}));
 if(body.action==="v7_record_progress"){
  if(!planApproved||body.approved!==true||body.head!==head||body.planHash!==planHash)throw Error("Требуется подтверждение актуального плана");
  await db("ohcc_v7_progress",{},"POST",{project_key:projectKey,branch:p.branch,build_sha:build,plan_signature:snapshot.signature,snapshot});
 }
 return {ok:true,state:current?"REPORTED":"NO_CURRENT_REPORT",...snapshot,rows,head,build,planHash,planURL,history,releaseAuthorized:false};
}
async function projectOverview(id:string){
 const info=await policyInfo(id);
 await reconcile(info.project).catch(()=>{});
 let documents:string[]=[];let documentError:string|null=null;
 if(info.head)try{documents=await repositoryDocs(info.project,info.head);}catch(e){documentError=e instanceof Error?e.message:"Документы не подтверждены";}
 const prefs=await db("ohcc_preferences",{task_id:"eq."+info.project.id,select:"priority,mode"}).catch(()=>[]);
 return {...info,documents,documentError,writeEnabled:writesEnabled(),mode:prefs[0]?.mode??"MANUAL",priority:prefs[0]?.priority??1,canConfigure:info.canConfigure&&documents.some(x=>x!==".ohcc/report.json"&&!/README\.md$/i.test(x))};
}
async function projectFollowup(id:string, io={writesEnabled,getProject,reconcile,db,approvalRequestId,readiness,writeCommand}){
 if(!io.writesEnabled())throw Error("Запуск отключён серверной настройкой");
 const p=await io.getProject(id);
 const diagnostic=await io.reconcile(p).catch(()=>null);
 // A live error is terminal, not the same as a running developer. After a
 // verified resume, an explicitly approved, unconsumed child may be sent once.
 // A previously dispatched child is never replayed, even after ERROR.
 if(["RUNNING","STARTING","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION"].includes(p.execution))return {ok:true,project:p,waiting:false,message:"Разработчик уже выполняет работу; новая команда не отправлена."};
 const rows=await io.db("ohcc_approvals",{owner_id:"eq."+OWNER_ID,task_id:"eq."+p.id,depends_on:"not.is.null",enabled:"eq.true",valid_until:"gt."+new Date().toISOString(),select:"*",order:"created_at.desc",limit:"100"});
 if(rows.length>=100)throw Error("Очередь продолжений неполна");
 for(const a of rows){
   const parent=await io.db("ohcc_operations",{request_id:"eq."+a.depends_on,task_id:"eq."+p.id,phase:"eq.VERIFIED",command:"eq.resume",select:"request_id"});
   if(parent.length!==1)continue;
   const rid=await io.approvalRequestId(p.id,a.id,a.command);
   const prior=await io.db("ohcc_operations",{request_id:"eq."+rid,select:"request_id,phase,detail,command"});
   if(prior.length){
     const result=trackedOperation(prior[0]);
     if(p.execution==="ERROR"){
       return {...result,ok:true,project:p,waiting:false,executionError:true,diagnostic,message:"Поручение уже зарегистрировано; OpenHands сообщает ERROR. "+(diagnostic?.reason??"Причина не подтверждена.")+" Для новой попытки выберите «Запустить / продолжить»."};
     }
     return {...result,ok:true,project:p,waiting:result.pending};
   }
   const ready=await io.readiness(p,a.command,a.id);
   if(!ready.allowed)return {ok:true,project:p,waiting:true,message:"Поручение утверждено, но пока не отправлено: "+(ready.reason||"Ожидание готовности")};
   const result=await io.writeCommand(a.command,p.id,true,crypto.randomUUID(),a.id);
   return {...result,project:p,waiting:!!result.pending,message:result.pending?"Утверждённое поручение отправлено после восстановления среды; ожидается сверка OpenHands.":result.message??result.error??"Операция зарегистрирована."};
 }
 const pending=await io.db("ohcc_operations",{task_id:"eq."+p.id,phase:"in.(RESERVED,ACCEPTED,UNCERTAIN)",select:"request_id,phase,command"});
 if(p.execution==="ERROR"&&!pending.length&&!rows.length)return {ok:true,project:p,waiting:false,executionError:true,diagnostic,message:"OpenHands сообщает ERROR. "+(diagnostic?.reason??"Причина не подтверждена.")+" Новое поручение можно подготовить кнопкой «Запустить / продолжить»."};
 return {ok:true,project:p,waiting:rows.length>0||pending.length>0,message:rows.length?"Восстановление ещё не подтверждено":pending.length?"Операция зарегистрирована; ожидается сверка OpenHands.":"Сверка завершена; нет ожидающих продолжений."};
}

Deno.serve(async (req: Request) => {
  if(SUPABASE_URL!==PROJECT_URL)return fail("OHCC предназначен только для отдельного TELEGRAM-CONTROL-CENTER",503);
  const path = new URL(req.url).pathname;
  if(!path.endsWith("/webhook")&&req.headers.has("Origin")&&req.headers.get("Origin")!=="https://tctrust24.github.io") return fail("Forbidden",403);
  if (req.method === "OPTIONS") {
    if (req.headers.get("Origin") !== "https://tctrust24.github.io") return fail("Forbidden", 403);
    return new Response(null, {status:204, headers:{"Access-Control-Allow-Origin":"https://tctrust24.github.io","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"}});
  }

  try {
    if (req.method === "GET" && path.endsWith("/health")) { console.info("OHCC_HEALTH", JSON.stringify({version:VERSION,manualEnabled:writesEnabled(),autoEnabled:backgroundEnabled()})); return json({ok:true,version:VERSION,commands:Object.keys(COMMANDS).length,policy:"APPROVED_ONLY"}); }
    if (req.method === "GET" && /\/openhands-control-center\/?$/.test(path)) return Response.redirect(APP_URL, 302);
    if(req.method==="GET")return fail("Not found",404);

    if (req.method !== "POST") {
      return fail("Method not allowed", 405);
    }

    if(Number(req.headers.get("content-length")||0)>65536)return fail("Request too large",413);
    const raw = await req.text();

    if (raw.length > 65536) {
      return fail("Request too large", 413);
    }

    let body:any;try{body=JSON.parse(raw);}catch{return fail("Некорректный JSON",400);}
    if(!body||typeof body!=="object"||Array.isArray(body)) return fail("Некорректный запрос");

    if (path.endsWith("/monitor")) return await monitorStops(req,body);
    if (path.endsWith("/webhook")) {
      const provided =
        req.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";

      if (!WEBHOOK_SECRET || !equal(provided, WEBHOOK_SECRET)) {
        return fail("Unauthorized webhook", 401);
      }

      try {
        await v7ChatUpdate(body, chatIo, CHAT_STATE);
      } catch (error) {
        // Reply with the redacted reason only to the owner chat; never echo provider URLs.
        const chatId = String(body?.message?.chat?.id ?? body?.callback_query?.message?.chat?.id ?? "");
        if (chatId === OWNER_ID) await sendMessage(chatId, chatError(error)).catch(() => {});
      }

      return json({ ok: true });
    }

    if (!(await authorize(typeof body.initData==="string"?body.initData:""))) {
      return fail("Доступ запрещён", 401);
    }

    if(body.action==="v7_features"){
      return json({ok:true,readOnly:true,candidateVersion:CANDIDATE_VERSION,baselineVersion:VERSION,rc18StopGate:RC18_STOP_GATE,v7CatalogEnabled:ENV("OHCC_V7_CATALOG_ENABLED")==="true"});
    }

    // S42: the advisory preview. It answers from the values in the request and decides nothing:
    // no database write, no claim, no dispatch. The authoritative path is v7_transition below.
    // C06: read-only build inventory for the builds view. No writes, no dispatch.
    if(body.action==="v7_builds"){
      // Reading the inventory must not require permission to launch developers.
      // Keep new v7 routes disabled by default; the existing reports read flag
      // permits this read-only inventory even with the global write lock.
      if(ENV("OHCC_V7_REPORTS_ENABLED")!=="true"&&!writesEnabled())return fail("Каталог сборок v7 отключён",403);
      const rows=await db("ohcc_v7_builds",{select:BUILD_SELECT,order:"created_at.desc",limit:"50"});
      if(!Array.isArray(rows)||rows.length>50)return fail("Каталог сборок недоступен",502);
      const builds=[];
      for(const row of rows){
        const record=projectBuildRecord(row);
        if(!record)return fail("Целостность записи сборки не подтверждена",502);
        builds.push({...record,downloadAvailable:record.downloadAvailable&&ENV("OHCC_V7_REPORTS_ENABLED")==="true"});
      }
      return json({ok:true,readOnly:true,builds});
    }
    // K02/K06: register an already published TEST archive, after independently
    // verifying bytes and immutable source. Registration is not release acceptance.
    if(body.action==="v7_build_register"){
      if(ENV("OHCC_V7_REPORTS_ENABLED")!=="true"||!writesEnabled()||body.approved!==true)return fail("Регистрация сборки не разрешена",403);
      const repository=typeof body.repository==="string"?safeRepo(body.repository):null,artifactCommit=body.artifactCommit,testedCommit=body.testedCommit,version=body.version,sha=body.sha256;
      if(body.channel!=="TEST"||!repository||typeof artifactCommit!=="string"||!BUILD_COMMIT.test(artifactCommit)||typeof testedCommit!=="string"||!BUILD_COMMIT.test(testedCommit)||artifactCommit===testedCommit||typeof version!=="string"||!BUILD_VERSION.test(version)||typeof sha!=="string"||!BUILD_HASH.test(sha))return fail("Требуется точная опубликованная TEST-сборка");
      const proof=await publishedTestBuild(repository,artifactCommit,testedCommit,{buildSha:testedCommit,version,artifactSha256:sha},true);
      const e=proof.verifiedManifest;
      if(!e||!proof.archiveBytes||proof.artifactSha256!==sha||proof.testedCommit!==testedCommit||proof.version!==version)return fail("Архив не подтверждён",409);
      const payload={channel:"TEST",version,testedCommit,sourceSha256:proof.sourceSha256,sha256:sha,crc32:proof.crc32,files:proof.files,size:proof.size,ancestry:"SAME_COMMIT",builtAt:typeof e.builtAt==="string"&&Number.isFinite(Date.parse(e.builtAt))?e.builtAt:null,repository,artifactCommit};
      const filter={select:BUILD_SELECT,channel:"eq.TEST",version:"eq."+version,limit:"2"};
      const existing=await db("ohcc_v7_builds",filter);
      if(!Array.isArray(existing)||existing.length>1)return fail("История сборок противоречива",409);
      const matches=(r:any)=>{const entry=projectBuildRecord(r);return entry?.downloadAvailable===true&&entry.sha256===sha&&entry.testedCommit===testedCommit&&entry.sourceSha256===proof.sourceSha256&&entry.size===proof.size&&entry.crc32===proof.crc32&&entry.files===proof.files&&r.payload.repository===repository&&r.payload.artifactCommit===artifactCommit&&r.file_hashes&&Object.keys(r.file_hashes).length===Object.keys(e.fileHashes).length&&Object.entries(e.fileHashes).every(([name,h])=>r.file_hashes[name]===h);};
      if(existing.length){if(!matches(existing[0]))return fail("Эта версия уже зарегистрирована с другими доказательствами",409);return json({ok:true,registered:true,replay:true,build:projectBuildRecord(existing[0])});}
      try{await db("ohcc_v7_builds",{},"POST",{channel:"TEST",version,tested_commit:testedCommit,source_sha256:proof.sourceSha256,artifact_sha256:sha,crc32:proof.crc32,files:proof.files,file_hashes:e.fileHashes,payload},"return=minimal");}
      catch{/* A concurrent insert or uncertain response needs authoritative readback. */}
      const saved=await db("ohcc_v7_builds",filter);
      if(!Array.isArray(saved)||saved.length!==1||!matches(saved[0]))return fail("Регистрация не подтверждена; версия не выдана",409);
      return json({ok:true,registered:true,build:projectBuildRecord(saved[0])});
    }
    // K07/K08: owner-authenticated TEST archive delivery; no arbitrary URLs,
    // database writes, external developer calls or STORE publication.
    if(body.action==="v7_build_file"||body.action==="v7_build_send"){
      if(ENV("OHCC_V7_REPORTS_ENABLED")!=="true")return fail("Выдача сборок v7 отключена",403);
      if(body.channel!=="TEST"||typeof body.version!=="string"||!BUILD_VERSION.test(body.version)||typeof body.sha256!=="string"||!BUILD_HASH.test(body.sha256))return fail("Требуется точная TEST-сборка");
      const send=body.action==="v7_build_send";
      if(send&&body.approved!==true)return fail("Подтвердите отправку в свой Telegram",403);
      const rows=await db("ohcc_v7_builds",{select:BUILD_SELECT,channel:"eq.TEST",version:"eq."+body.version,artifact_sha256:"eq."+body.sha256,limit:"2"});
      if(!Array.isArray(rows)||rows.length!==1)return fail("Не найдена единственная зарегистрированная сборка",404);
      const row=rows[0],entry=projectBuildRecord(row);
      if(!entry||!entry.downloadAvailable||entry.version!==body.version||entry.sha256!==body.sha256)return fail("Публикация сборки не подтверждена",409);
      const proof=await publishedTestBuild(row.payload.repository,row.payload.artifactCommit,entry.testedCommit,{buildSha:entry.testedCommit,version:entry.version,artifactSha256:entry.sha256},true);
      const bytes=proof.archiveBytes;
      if(!(bytes instanceof Uint8Array)||proof.size!==entry.size||proof.sourceSha256!==entry.sourceSha256||proof.crc32!==entry.crc32||proof.files!==entry.files||bytes.length!==entry.size)return fail("Контрольные суммы сборки не совпадают",409);
      if(send){
        const sent=await sendDocument(OWNER_ID,"ohcc-test.zip",bytes,"TEST "+entry.version+" · SHA-256 "+entry.sha256+" · не STORE");
        if(!Number.isSafeInteger(sent?.message_id)||sent.message_id<1)return fail("Telegram не подтвердил доставку",502);
        return json({ok:true,delivered:true,messageId:sent.message_id,sha256:entry.sha256});
      }
      return new Response(new Uint8Array(bytes).buffer,{headers:{"Content-Type":"application/zip","Content-Disposition":'attachment; filename="ohcc-test.zip"',"Cache-Control":"no-store","Access-Control-Allow-Origin":"https://tctrust24.github.io","Vary":"Origin","X-Content-Type-Options":"nosniff"}});
    }
    if(body.action==="v7_transition_plan"){
      // Acceptance and prior-advance facts are never taken from the caller: this route has no
      // trusted store, so it stays advisory and fails closed.
      const advisoryPhase=String(body.phase??"");
      const matrixCheck=validateMatrix(Array.isArray(body.matrix)?body.matrix:[]);
      if(!matrixCheck.valid)return json({ok:false,advisory:true,readOnly:true,decision:{action:"BLOCKED",code:"MATRIX_INVALID",phase:advisoryPhase,reason:"Матрица приёмки не совпадает с утверждённой: "+matrixCheck.problems.join("; "),matrix:{missing:matrixCheck.missing.length,duplicates:matrixCheck.duplicates,unknown:matrixCheck.unknown}}});
      if(ENV("OHCC_V7_READINESS_ENABLED")!=="true")return fail("Готовность v7 отключена",403);
      const question:any={mode:body.mode==="MANUAL"?"MANUAL":"AUTO",phase:advisoryPhase,matrix:body.matrix,stopGate:RC18_STOP_GATE,planApproved:false,acceptanceSource:"DEVELOPER",head:typeof body.head==="string"?body.head:null,lastAdvance:null};
      return json({ok:true,advisory:true,decision:nextTransition(question),repeat:repeatGuard([],{phase:body.phase,head:body.head,tool:body.tool,criteria:body.criteria}),readOnly:true});
    }

    // S44: authoritative transition. The client chooses only the mode. The approved plan, the
    // reviews, the task identity and the RC18 gate are server decisions; a caller cannot supply
    // them, and cannot switch the gate off. The stored decision is the only answer a replay gets.
    if(body.action==="v7_transition"){
      if(!writesEnabled())return fail("Переходы запрещены: запись выключена",503);
      const projectKey=typeof body.projectKey==="string"?body.projectKey.trim():"";
      const branch=typeof body.branch==="string"?body.branch.trim():"";
      const phase=String(body.phase??"");
      const head=typeof body.head==="string"?body.head:"";
      const mode=body.mode==="MANUAL"?"MANUAL":"AUTO";
      if(!projectKey||!branch||!phase||!/^[0-9a-f]{40}$/.test(head))return fail("Нужны projectKey, branch, phase и полный head",400);
      if(mode==="AUTO"&&body.approved!==true)return fail("AUTO требует подтверждения владельца",403);
      const stopGate=RC18_STOP_GATE;
      const plans=await db("ohcc_v7_approved_plans",{project_key:"eq."+projectKey,branch:"eq."+branch,owner_id:"eq."+OWNER_ID,select:"plan_hash",order:"approved_at.desc",limit:"1"});
      const planHash=Array.isArray(plans)&&plans.length===1?String(plans[0].plan_hash):null;
      const REVIEW_LIMIT=2000;
      const reviews=planHash?await db("ohcc_v7_evidence_reviews",{project_key:"eq."+projectKey,branch:"eq."+branch,build_sha:"eq."+head,plan_hash:"eq."+planHash,owner_id:"eq."+OWNER_ID,independently_attested:"is.true",select:"review_id,criterion_id,status,reviewed_at",order:"reviewed_at.desc,review_id.desc",limit:String(REVIEW_LIMIT)}):[];
      const reviewRows=Array.isArray(reviews)?reviews:[];
      let reviewProblem="";
      if(reviewRows.length>=REVIEW_LIMIT)reviewProblem="REVIEWS_TRUNCATED";
      const latestReview=new Map<string,any>();
      for(const r of reviewRows){
        if(!r?.criterion_id||(r.status!=="PASS"&&r.status!=="FAIL")){reviewProblem="REVIEWS_MALFORMED";break;}
        if(!latestReview.has(String(r.criterion_id)))latestReview.set(String(r.criterion_id),r);
      }
      const matrix=Array.from(latestReview.values()).map((r:any)=>({id:String(r.criterion_id),requirement:String(r.criterion_id),status:r.status}));
      // Verified monitor state: both the execution status and the sandbox status decide, the
      // pages are read to the end, and any missing, unknown or failed read blocks the transition.
      const tasks:any[]=[];let offset=0;let pagesExhausted=false;
      for(let i=0;i<20;i++){
        const page=await db("ohcc_tasks",{project_key:"eq."+projectKey,select:"*",order:"created_at.desc",offset:String(offset),limit:"50"});
        if(!Array.isArray(page)){pagesExhausted=true;break;}
        if(!page.length)break;
        tasks.push(...page);
        if(page.length<50)break;
        offset+=50;
        if(i===19)pagesExhausted=true;
      }
      const ACTIVE_STATES=["RUNNING","STARTING","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION"];
      const KNOWN_STATES=["FINISHED","STOPPED","FAILED","ERROR","CANCELLED","EXPIRED","RUNNING","STARTING","WAITING_FOR_CONFIRMATION","AWAITING_CONFIRMATION"];
      const mine=tasks.filter((t:any)=>String(t?.selected_branch??t?.branch??"")===branch);
      let taskProblem="",running:string[]=[];
      // An unexhausted read cannot prove that no other task is running, so it fails closed.
      if(pagesExhausted)taskProblem="TASK_STATE_PAGINATION_EXHAUSTED";
      if(!mine.length&&!taskProblem)taskProblem="TASK_STATE_MISSING";
      else{
        const proven=mine.filter((t:any)=>{
          const exec=String(t?.status??"").toUpperCase(),sand=String(t?.sandbox_status??"").toUpperCase();
          const identity=String(t?.head??t?.build_sha??t?.commit_sha??"");
          return exec&&sand&&identity===head;
        });
        for(const t of mine){
          const exec=String(t?.status??"").toUpperCase(),sand=String(t?.sandbox_status??"").toUpperCase();
          const identity=String(t?.head??t?.build_sha??t?.commit_sha??"");
          if(!exec||!sand){taskProblem=taskProblem||"TASK_STATE_INCOMPLETE";continue;}
          if(!identity){taskProblem=taskProblem||"TASK_HEAD_UNKNOWN";continue;}
          if(identity!==head){taskProblem=taskProblem||"HEAD_MISMATCH";continue;}
          if(!KNOWN_STATES.includes(exec)||!KNOWN_STATES.includes(sand)){taskProblem="TASK_STATE_UNKNOWN";continue;}
          if(ACTIVE_STATES.includes(exec)||ACTIVE_STATES.includes(sand))running.push(ACTIVE_STATES.includes(exec)?exec:sand);
        }
        if(!proven.length&&!taskProblem)taskProblem="TASK_STATE_MISSING";
      }
      let decision:any;
      if(!planHash)decision={action:"BLOCKED",code:"PLAN_MISSING",reason:"Утверждённый план владельца не найден"};
      else if(reviewProblem)decision={action:"BLOCKED",code:reviewProblem,reason:"Независимые ревью неполны или повреждены"};
      else if(taskProblem)decision={action:"BLOCKED",code:taskProblem,reason:"Фактическое состояние задачи не подтверждает переход"};
      else{const question:any={mode,phase,matrix,planApproved:true,stopGate,acceptanceSource:"OWNER",head,running};decision=nextTransition(question);}
      const key={project_key:"eq."+projectKey,branch:"eq."+branch,phase:"eq."+phase,head:"eq."+head,plan_hash:"eq."+(planHash??"")};
      const storedRows=await db("ohcc_v7_transition_claims",{...key,select:"revision,action,code,decision,claimed_at",order:"revision.desc",limit:"1"});
      const existing=Array.isArray(storedRows)&&storedRows.length?storedRows[0]:null;
      // The caller cannot choose the revision. A new record is only possible when the stored
      // decision was a safe WAIT/BLOCKED and the server computes the next revision itself.
      const RETRYABLE=["WAIT","BLOCKED"];
      // A retry needs a demonstrably changed, still-safe state. An identical decision, reason and
      // evidence snapshot is a duplicate and must not add a second record.
      const sameDecision=!!existing
        &&String(existing.action)===String(decision.action)
        &&String(existing.code??"")===String(decision.code??"")
        &&String(existing.decision?.reason??"")===String(decision.reason??"");
      const retryable=!!existing&&RETRYABLE.includes(String(existing.action))&&!sameDecision;
      const revision=existing?(retryable?Number(existing.revision)+1:Number(existing.revision)):1;
      if(existing&&!retryable)
        return json({ok:true,claimed:false,duplicate:true,stored:existing.decision,storedAction:existing.action,
          historical:true,authorized:decision.action==="ADVANCE"?false:decision.action==="ADVANCE",
          current:{action:decision.action,code:decision.code??null},revision:Number(existing.revision)});
      const claimBody={project_key:projectKey,branch,phase,head,plan_hash:planHash??"",revision,mode,action:decision.action,code:decision.code??null,decision,owner_id:OWNER_ID};
      let claim:any[]=[];let conflicted=false;
      try{claim=await db("ohcc_v7_transition_claims",{},"POST",claimBody,"resolution=ignore-duplicates,return=representation");}
      catch(e){if(!/уже зарегистрирована/.test(String((e as Error)?.message??"")))throw e;conflicted=true;}
      if(conflicted||!Array.isArray(claim)||claim.length!==1){
        const again=await db("ohcc_v7_transition_claims",{...key,select:"revision,action,code,decision,claimed_at",order:"revision.desc",limit:"1"});
        const row=Array.isArray(again)&&again.length?again[0]:null;
        return json({ok:true,claimed:false,duplicate:true,stored:row?.decision??null,storedAction:row?.action??null,revision:row?Number(row.revision):null});
      }
      return json({ok:true,claimed:true,decision,claim:claim[0],revision});
    }

    // S41: the candidate backend answers a transition question with the real controller.
    // Read only: no database write and no external dispatch is started from here.

    if(body.action==="webhook_status"||body.action==="webhook_setup"){
      const expected=WEBHOOK_URL;
      if(!BOT_TOKEN||!OWNER_ID||!WEBHOOK_SECRET) return fail("Не настроены обязательные секреты",503);
      const old=await telegram("getWebhookInfo",{});
      if(!old||typeof old.url!=="string") return fail("Некорректный ответ Telegram",502);
      if(body.action==="webhook_setup"){
        if(body.approved!==true) return fail("Требуется подтверждение владельца",403);
        if(!/^[A-Za-z0-9_-]{1,256}$/.test(WEBHOOK_SECRET)) return fail("Некорректный формат секрета webhook");
        if(old.url&&old.url!==expected&&(!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/openhands-control-center\/webhook$/.test(old.url)||body.migratePrevious!==true||body.previousWebhook!==old.url)) return fail("У бота другой webhook. Для переноса прежнего OHCC подтвердите его точный previousWebhook и migratePrevious. Чужой webhook не изменяется.",409);
        const accepted=await telegram("setWebhook",{url:expected,secret_token:WEBHOOK_SECRET,allowed_updates:["message"],drop_pending_updates:false});
        if(accepted!==true) return fail("Telegram не подтвердил регистрацию",502);
      }
      const info=body.action==="webhook_setup"?await telegram("getWebhookInfo",{}):old;
      return json({ok:true,webhookRegistered:info.url===expected,otherWebhook:!!info.url&&info.url!==expected,previousWebhook:info.url!==expected&&/^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/openhands-control-center\/webhook$/.test(info.url)?info.url:null,pendingUpdates:Number.isInteger(info.pending_update_count)?info.pending_update_count:null,lastErrorAt:Number.isInteger(info.last_error_date)?new Date(info.last_error_date*1000).toISOString():null,message:info.url===expected?"Webhook зарегистрирован. Для проверки доставки отправьте боту /help.":"Webhook не зарегистрирован."});
    }

    if(body.action==="monitor_setup"){
      if(body.approved!==true)return fail("Требуется подтверждение владельца",403);
      return json({ok:true,monitor:await ensureMonitorConfig(),message:"Конфигурация мониторинга сохранена; периодический запуск требует cron в Telegram Supabase."});
    }
    if(body.action==="monitor_scan"){
      if(body.approved!==true)return fail("Требуется подтверждение владельца",403);
      return await monitorStops(req,body,true);
    }
    if(body.action==="v7_analyzer_quota")return json({ok:true,quota:analyzerQuotaStatus()});
    if(body.action==="self_test"){
      const test=async(fn:()=>Promise<any>)=>{try{await fn();return {ok:true};}catch(e){return {ok:false,error:e instanceof Error?e.message.replace(/https?:\/\/[^\s]+/g,"[адрес скрыт]").slice(0,200):"Не подтверждено"};}};
      const results=await Promise.all([
        test(async()=>{const bot=await telegram("getMe",{});if(!bot?.is_bot||!bot?.id)throw Error("Telegram getMe не подтверждён");}),
        test(async()=>{const page=await listProjects("",false);if(!page.projects.length)throw Error("Нет доступных сред OpenHands");}),
        test(async()=>{await db("ohcc_catalog",{select:"task_id",limit:"1"});}),
        test(async()=>{const page=await listProjects("",false),p=page.projects.find((x:any)=>x.repository&&x.branch);if(!p)throw Error("Нет подтверждённых repo/branch");await githubHead(p);})
      ]);
      return json({ok:results.every(x=>x.ok),version:VERSION,checks:Object.fromEntries(["telegram","openhands","database","github"].map((k,i)=>[k,results[i]])),analyzerQuota:analyzerQuotaStatus(),writeEnabled:writesEnabled(),autoBackgroundEnabled:backgroundEnabled()});
    }
    if(body.action==="notifications") {
      await ensureMonitorConfig();
      const config=await db("ohcc_monitor_config",{id:"eq.1",select:"last_scan,scanned"});
      const notices=await db("ohcc_notifications",{select:"task_id,repository,branch,execution,sandbox,detected_at,delivery,is_test",order:"detected_at.desc",limit:"50"});
      return json({ok:true,monitor:config[0]||null,notifications:notices});
    }
    // Number allocation is an atomic database operation. A missing migration or failed
    // RPC must fail closed instead of silently issuing numbers from a partial list.
    async function nextDefectNumber(projectKey:string){
      const answer:any=await db("rpc/ohcc_v7_next_defect_number",{},"POST",{p_project:projectKey},"return=representation");
      const value=Array.isArray(answer)?answer[0]:answer;
      if(!/^\d{4,}$/.test(String(value??"")))throw Error("Номер дефекта не подтверждён сервером");
      return formatNumber(value);
    }
    async function defectRows(params:Record<string,string>){
      const all:any[]=[];const pageSize=500;
      for(let offset=0;offset<25000;offset+=pageSize){
        const part=await db("ohcc_v7_defects",{...params,order:"project_id.asc,number.asc",limit:String(pageSize),offset:String(offset)});
        if(!Array.isArray(part)||part.length>pageSize)throw Error("Некорректная страница реестра");
        all.push(...part);
        if(part.length<pageSize)return all;
      }
      throw Error("Реестр превышает безопасный предел чтения; требуется постраничный запрос");
    }

    if(body.action==="v7_answer_artifact"){
      const op=String(body.op||"get");
      const taskId=String(body.taskId||"").trim();
      if(op==="get"){
        if(!taskId)return fail("Не указан идентификатор задачи");
        const rows=await db("ohcc_v7_answer_artifacts",{task_id:"eq."+taskId,select:"task_id,sha256,chars,payload,body",limit:"1"});
        if(!Array.isArray(rows)||!rows.length)return fail("Артефакт ответа не найден",404);
        const row:any=rows[0];
        return json({ok:true,artifact:{taskId:row.task_id,sha256:row.sha256,chars:row.chars,redactions:row.payload?.redactions??[]},text:row.body});
      }
      if(op!=="put")return fail("Неизвестная операция");
      if(!writesEnabled())return fail("Запись отключена",403);
      // A long answer cannot fit one 64 KiB body: parts are staged, then assembled once.
      let text=body.text, total=1;
      if(body.part!==undefined||body.seq!==undefined||body.of!==undefined){
        let part:any;
        try{part=answerPart({taskId,seq:body.seq,of:body.of,text:body.text});}
        catch(error){
          const code=String((error as Error).message);
          return fail(code==="ANSWER_PART_TOO_LARGE"?"Часть ответа слишком велика":"Некорректная часть ответа: "+code,code==="ANSWER_PART_TOO_LARGE"?413:400);
        }
        await db("ohcc_v7_answer_parts",{},"POST",{task_id:part.taskId,seq:part.seq,of:part.of,body:part.text},"return=minimal,resolution=merge-duplicates");
        const staged=await db("ohcc_v7_answer_parts",{task_id:"eq."+taskId,select:"seq,of,body",order:"seq.asc",limit:"200"});
        if(!Array.isArray(staged))return fail("Хранилище частей недоступно",500);
        if(staged.length<Number(part.of))return json({ok:true,pending:true,received:staged.length,of:part.of});
        try{text=assembleParts(staged.map((row:any)=>({seq:row.seq,text:row.body})),part.of);}
        catch(error){return fail("Ответ собран не полностью: "+String((error as Error).message));}
        total=Number(part.of);
      }
      let artifact:any;
      try{artifact=prepareAnswerArtifact({taskId,text,at:new Date().toISOString()});}
      catch(error){
        const code=String((error as Error).message);
        if(code==="ANSWER_ARTIFACT_TOO_LARGE")return fail("Ответ превышает безопасный предел артефакта",413);
        return fail("Ответ не принят: "+code);
      }
      const row={task_id:artifact.taskId,sha256:artifact.sha256,chars:artifact.chars,body:artifact.text,payload:{redactions:artifact.redactions,originalChars:artifact.originalChars,parts:total,at:artifact.at}};
      await db("ohcc_v7_answer_artifacts",{},"POST",row,"return=minimal,resolution=merge-duplicates");
      if(total>1)await db("ohcc_v7_answer_parts",{task_id:"eq."+taskId},"DELETE",undefined,"return=minimal");
      return json({ok:true,artifact:artifactSummary(artifact)});
    }

    if(body.action==="v7_defects"){
      if(ENV("OHCC_V7_DEFECTS_ENABLED")!=="true")return fail("Реестр дефектов отключён",403);
      const op=String(body.op||"list");
      if(op==="summary"){
        const all=await defectRows({select:"number,project_id,state,payload,updated_at"});
        return json({ok:true,projects:registrySummary(all.map((row:any)=>({...row.payload,projectId:row.project_id,number:row.number,state:row.state})))});
      }
      const projectKey=String(body.projectKey||"").trim();
      if(!/^[\w.-]+\/[\w.-]+$/.test(projectKey))return fail("Некорректный проект");
      const selected=String(body.number||"");
      const rows=op==="create"?[]:op==="list"?await defectRows({project_id:"eq."+projectKey,select:"number,payload,state,updated_at"}):await db("ohcc_v7_defects",{project_id:"eq."+projectKey,number:"eq."+selected,select:"number,payload,state,updated_at",limit:"1"});
      const defects=rows.map((row:any)=>({...row.payload,number:row.number,state:row.state})).sort(byNumberDesc);
      if(op==="list")return json({ok:true,defects});
      if(op==="build_preview"){
        const current=defects.find((d:any)=>d.number===String(body.number||""));
        if(!current)return fail("Дефект не найден",404);
        const artifactCommit=await defectBuildHead(projectKey,String(body.taskId||""));
        const build=await defectBuildProof(current,projectKey,artifactCommit);
        return json({ok:true,build});
      }
      if(!writesEnabled())return fail("Запись отключена",403);
      if(op==="create"){
        const base:any={projectId:projectKey,repository:projectKey,title:body.title,description:body.description,severity:body.severity,kind:body.kind,attachments:body.attachments,reporter:OWNER_ID,at:new Date().toISOString()};
        // The number comes from the database counter, so two simultaneous defects never share
        // one; a lost race is retried with the next number instead of surfacing as an error.
        createDefect({...base,number:1}); // validate before advancing the database counter
        let lastError:any=null;
        for(let attempt=0;attempt<6;attempt++){
          const defect=createDefect({...base,number:await nextDefectNumber(projectKey)});
          try{
            await db("ohcc_v7_defects",{},"POST",{project_id:projectKey,number:defect.number,payload:defect,state:defect.state},"return=minimal");
            return json({ok:true,defect});
          }catch(error){
            lastError=error;
            if(!/409|Повтор|уже зарегистрирована/i.test(String((error as Error).message)))throw error;
            defects.push(defect);
          }
        }
        throw lastError??Error("Не удалось назначить номер дефекта");
      }
      const current=defects.find((d:any)=>d.number===String(body.number||""));
      if(!current)return fail("Дефект не найден",404);
      const row=rows.find((r:any)=>r.number===current.number);
      if(typeof row?.updated_at!=="string"||!Number.isFinite(Date.parse(row.updated_at)))return fail("Версия записи дефекта не подтверждена",409);
      const at=new Date(Math.max(Date.now(),Date.parse(row.updated_at)+1)).toISOString();
      const next=op==="assign"?assignDefect(current,{developer:safeText(body.developer,80),at})
        :op==="fix"?markFixed(current,{commit:String(body.commit||""),at})
        :op==="verify"?await verifyDefectWithProof(current,projectKey,body,at)
        :op==="build"?await includeBuildWithAncestry(current,projectKey,body,at)
        :op==="close"?closeDefect(current,{reason:safeText(body.reason,500),at})
        :op==="reopen"?reopenDefect(current,{reason:safeText(body.reason,500),at})
        :null;
      if(!next)return fail("Неизвестная операция");
      // Compare-and-swap prevents a concurrent stale build/close/reopen overwriting a newer state.
      const saved=await db("ohcc_v7_defects",{project_id:"eq."+projectKey,number:"eq."+current.number,state:"eq."+current.state,updated_at:"eq."+row.updated_at},"PATCH",{payload:next,state:next.state,updated_at:at},"return=representation");
      if(!Array.isArray(saved)||saved.length!==1||saved[0]?.number!==current.number||saved[0]?.state!==next.state||saved[0]?.payload?.state!==next.state)return fail("Дефект изменён или не сохранён. Обновите реестр.",409);
      if(op==="verify"&&Object.entries(next.qaAttempts.at(-1).proof).some(([k,v])=>saved[0].payload?.qaAttempts?.at(-1)?.proof?.[k]!==v))return fail("Привязка QA не сохранена",409);
      if(op==="build"&&(saved[0].payload?.build?.artifactSha256!==next.build.artifactSha256||saved[0].payload?.build?.artifactCommit!==next.build.artifactCommit))return fail("Привязка архива не сохранена",409);
      return json({ok:true,defect:saved[0].payload});
    }
    if(body.action==="v7_catalog"||body.action==="v7_catalog_select"){
      if(ENV("OHCC_V7_CATALOG_ENABLED")!=="true")return fail("Каталог v7 отключён",403);
      const prefs=await db("ohcc_v7_project_preferences",{select:"project_key,task_id,priority,verified_head,verified_branch"});
      const primary=Object.fromEntries(prefs.map((p:any)=>[p.project_key,{id:p.task_id,branch:p.verified_branch}]));
      const catalog=await discoverCatalog((cursor:string)=>listProjects(cursor,false,true),primary);
      if(body.action==="v7_catalog_select"){
        if(body.approved!==true)return fail("Требуется подтверждение владельца",403);
        const choice=validateSelection(catalog,body.projectKey,body.taskId,body.priority);
        const raw=await rawProject(choice.taskId),p=v7Session(raw);
        // B02 fail-closed: identity comes from the provider session, never from
        // the request body. A missing or ambiguous provider identity is refused.
        verifyProjectIdentity(catalog,choice.projectKey,p.developer,{selectedId:choice.taskId,repository:p.repository,branch:p.branch});
        if(p.archived||p.identityConflict||p.repository?.toLowerCase()!==choice.projectKey||p.branch!==catalog.projects.find((x:any)=>x.key===choice.projectKey)?.sessions.find((x:any)=>x.id===choice.taskId)?.branch)return fail("Идентичность среды изменилась",409);
        const head=await githubHead(p);
        await db("ohcc_v7_project_preferences",{on_conflict:"project_key"},"POST",{project_key:choice.projectKey,task_id:choice.taskId,priority:choice.priority,verified_head:head,verified_branch:p.branch,updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=representation");
        return json({ok:true,message:"Выбор сохранён. Поручение не отправлено."});
      }
      for(const p of catalog.projects){
        const pref=prefs.find((x:any)=>x.project_key===p.key&&x.task_id===p.primaryId);
        p.priority=pref?.priority??null;
      }
      catalog.projects.sort((a:any,b:any)=>(b.priority??0)-(a.priority??0)||a.key.localeCompare(b.key));
      return json({ok:true,...catalog});
    }
    if (body.action === "list") {
      const response=json({ok:true,...(await listProjects(String(body.cursor || "")))});
      // Add capability metadata out-of-band; preserve every RC18 JSON field.
      response.headers.set("Access-Control-Expose-Headers","X-OHCC-V7-Catalog, X-OHCC-Candidate-Version, X-OHCC-Baseline-Version, X-OHCC-RC18-Stop-Gate");
      response.headers.set("X-OHCC-V7-Catalog",ENV("OHCC_V7_CATALOG_ENABLED")==="true"?"1":"0");
      response.headers.set("X-OHCC-Candidate-Version",CANDIDATE_VERSION);
      response.headers.set("X-OHCC-Baseline-Version",VERSION);
      response.headers.set("X-OHCC-RC18-Stop-Gate",RC18_STOP_GATE?"1":"0");
      return response;
    }

    if(body.action==="project_overview")return json(await projectOverview(String(body.id||"")));
    if(body.action==="v7_journal"){
      // The global authorize(initData) above has already validated the signed owner.
      // Do not demand or trust a second caller-supplied identity.
      if(ENV("OHCC_V7_REPORTS_ENABLED")!=="true")return fail("Отчёты v7 отключены",403);
      const id=normalizeId(String(body.id||""));
      const limit=body.limit??20,offset=body.offset??0;
      if(!Number.isSafeInteger(limit)||limit<1||limit>50)return fail("Некорректный лимит");
      if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return fail("Некорректная страница");
      await rawProject(id);
      const rows=await db("ohcc_v7_events",{task_id:"eq."+id,select:"task_id,event_id,occurred_at,payload",order:"occurred_at.desc,event_id.desc",limit:String(limit+1),offset:String(offset)});
      if(!Array.isArray(rows)||rows.length>limit+1||rows.some((row:any)=>normalizeId(row.task_id)!==id))return fail("Не подтверждена принадлежность событий",502);
      const entries=rows.slice(0,limit).flatMap((row:any)=>{
        const p=row.payload??{};
        const error=typeof p.error==="string"?p.error.trim():"";
        const status=Number.isInteger(p.status)&&p.status>=400&&p.status<=599?p.status:null;
        const exit=Number.isInteger(p.exitCode)&&p.exitCode!==0?p.exitCode:null;
        const kind=typeof p.kind==="string"?p.kind:"";
        if(!error&&status===null&&exit===null&&!/error|exception|failure/i.test(kind))return [];
        const message=error||(typeof p.text==="string"?p.text:"")||(exit!==null?"Код завершения: "+exit:"Ошибка события");
        const entry=journalEntry({at:row.occurred_at,stage:p.stage,status,message,source:p.source});
        // Only explicit bounded fields leave the server; never copy arbitrary payload keys.
        return [{eventId:redact(String(row.event_id??"")).text.slice(0,128),occurredAt:entry.at,journalEntry:entry,source:entry.source??"UNKNOWN"}];
      });
      return json({ok:true,projectId:id,readOnly:true,sources:[...new Set(entries.map(e=>e.source))],entries,next:rows.length>limit?offset+limit:null});
    }

    if(body.action==="v7_report_history"||body.action==="v7_event_history"){
      if(ENV("OHCC_V7_REPORTS_ENABLED")!=="true")return fail("Отчёты v7 отключены",403);
      const id=normalizeId(String(body.id||""));
      await rawProject(id);
      const offset=body.offset??0;
      if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return fail("Некорректная страница");
      if(body.action==="v7_event_history"){
       const events=await db("ohcc_v7_events",{task_id:"eq."+id,select:"event_id,occurred_at,payload",order:"occurred_at.desc,event_id.desc",limit:"51",offset:String(offset)});
       // Legacy event rows may contain text produced before structured credential
       // masking. Keep immutable replay bytes, but never expose those strings to UI.
       const safeEvents=events.slice(0,50).map((row:any)=>{
        const payload={...(row.payload??{})};
        for(const key of ["text","error","kind","source"]){
         if(typeof payload[key]==="string")payload[key]=redact(payload[key]).text;
        }
        return {...row,payload};
       });
       return json({ok:true,events:safeEvents,next:events.length>50?offset+50:null});
      }
      const rows=await db("ohcc_v7_stop_reports",{task_id:"eq."+id,select:"stop_event_id,report,delivery,created_at",order:"created_at.desc,stop_event_id.desc",limit:"51",offset:String(offset)});
      const reports=rows.map((row:any)=>({...row,report:{...(row.report??{}),verification:row.report?.verification??legacyVerification()}}));
      const queued=await db("ohcc_v7_stop_queue",{task_id:"eq."+id,select:"stop_event_id,created_at",order:"created_at.desc",limit:"50"});
      return json({ok:true,reports:reports.slice(0,50),queued,next:reports.length>50?offset+50:null});
    }
    if(body.action==="v7_reconcile_queue"){
      if(ENV("OHCC_V7_REPORTS_ENABLED")!=="true")return fail("Отчёты v7 отключены",403);
      const id=normalizeId(String(body.id||""));
      await rawProject(id);
      if(body.decision===undefined){
       const rows=await db("ohcc_v7_stop_reports",{task_id:"eq."+id,delivery:"eq.SENDING",select:"task_id,stop_event_id,delivery,claimed_at,created_at,attempt_id,claim_count",order:"claimed_at.asc",limit:"50"});
       return json({ok:true,...reconcileView(rows)});
      }
      const stop=String(body.stopEventId||"");
      if(!stop)return fail("Не указан отчёт для сверки");
      const rows=await db("ohcc_v7_stop_reports",{task_id:"eq."+id,stop_event_id:"eq."+stop,select:"claimed_at,attempt_id",limit:"1"});
      const decision=validateReconcile({decision:String(body.decision||""),ownerAttested:body.ownerAttested,absentFromChat:body.absentFromChat,workerDead:body.workerDead,attempt:String(body.attemptId||""),claimedAt:rows[0]?.claimed_at??null});
      const result=await db("rpc/ohcc_v7_reconcile_sending",{},"POST",{p_task:id,p_stop:stop,p_decision:decision,p_absent:body.absentFromChat===true,p_attempt:String(body.attemptId||""),p_worker_dead:body.workerDead===true});
      const outcome=Array.isArray(result)?result[0]:result;
      const applied=outcome?.ok===true;
      const notes:Record<string,string>={SENT:"Отправка подтверждена владельцем.",PENDING:"Повтор разрешён: сообщение отсутствует, worker признан мёртвым.",UNCERTAIN:"Доставка закрыта как неопределённая; повтор не выполняется."};
      const message=applied?(notes[String(outcome.state)]??"Решение применено."):("Решение не применено: состояние "+String(outcome?.state??"не подтверждено")+".");
      return json({ok:applied,decision,result:outcome,message});
    }
    if(["v7_readiness","v7_approve_plan","v7_evidence_preview","v7_review_evidence","v7_record_progress"].includes(body.action)){
      if(ENV("OHCC_V7_READINESS_ENABLED")!=="true")return fail("Готовность v7 отключена",403);
      return json(await v7Progress(body));
    }
    if(body.action==="v7_engineering_approve"){
      if(ENV("OHCC_V7_READINESS_ENABLED")!=="true"||!writesEnabled())return fail("Утверждение отключено",403);
      const p=v7Session(await rawProject(normalizeId(String(body.id||""))));
      if(p.identityConflict||p.archived||!p.repository||!p.branch||p.execution!=="FINISHED")return fail("Среда не допущена",409);
      const head=await githubHead(p);
      const artifact=await v7Artifact(p,".ohcc/engineering-package.json",head);
      if(!artifact||body.approved!==true||body.head!==head||body.digest!==artifact.hash)return fail("Подтвердите точный пакет и SHA256",409);
      const pkg=JSON.parse(new TextDecoder().decode(artifact.bytes));
      if(pkg.repository!==p.repository||pkg.taskId!==p.id||pkg.locks!==true||pkg.stopGate!==true)return fail("Пакет не соответствует среде",409);
      const decision=await engineeringDispatch({project:p.repository,repository:p.repository,taskId:p.id,team:pkg.stages?.[0]?.team,stage:pkg.stages?.[0]?.id},{loadApprovedPackage:async()=>({...pkg,approved:true}),getTaskState:async()=>{const current=v7Session(await rawProject(p.id));return current.identityConflict||current.repository!==p.repository||current.branch!==p.branch?"UNKNOWN":current.execution;}});
      if(!decision.ok||await githubHead(p)!==head)return fail("Пакет не прошёл допуск",409);
      await db("ohcc_v7_approved_plans",{on_conflict:"project_key,branch,plan_hash"},"POST",{project_key:p.repository.toLowerCase(),branch:p.branch,plan_hash:artifact.hash,owner_id:OWNER_ID},"resolution=ignore-duplicates,return=representation");
      const rows=await db("ohcc_v7_approved_plans",{project_key:"eq."+p.repository.toLowerCase(),branch:"eq."+p.branch,plan_hash:"eq."+artifact.hash,owner_id:"eq."+OWNER_ID,select:"plan_hash"});
      return json({ok:rows.length===1,head,digest:artifact.hash,previewOnly:true});
    }
    if(body.action==="v7_engineering_preview"){
      if(ENV("OHCC_V7_READINESS_ENABLED")!=="true")return fail("Готовность v7 отключена",403);
      const p=v7Session(await rawProject(normalizeId(String(body.id||""))));
      if(p.identityConflict||p.archived||!p.repository||!p.branch)return fail("Идентичность не подтверждена",409);
      const head=await githubHead(p);
      const packageFile=await v7Artifact(p,".ohcc/engineering-package.json",head);
      if(!packageFile)return fail("Инженерный пакет отсутствует",409);
      const packageData=JSON.parse(new TextDecoder().decode(packageFile.bytes));
      let progress:any=null;
      const result=await engineeringDispatch({project:p.repository,repository:p.repository,taskId:p.id,team:body.team,stage:body.stage},{
        isStageAccepted:async(stageId:string)=>{
          progress??=await v7Progress({id:p.id,action:"v7_progress"});
          if(progress.head!==head||progress.state!=="REPORTED"||progress.planHash!==packageData.planHash||!Array.isArray(progress.rows))return false;
          const stage=packageData.stages?.find((x:any)=>x.id===stageId);
          if(!Array.isArray(stage?.criteria)||!stage.criteria.length)return false;
          const rows=progress.rows.filter((r:any)=>r.stage===stageId);
          return rows.length===stage.criteria.length&&stage.criteria.every((id:string)=>rows.filter((r:any)=>r.id===id&&r.state==="PASS").length===1);
        },
        loadApprovedPackage:async()=>{
          const artifact=packageFile;
          const approvals=await db("ohcc_v7_approved_plans",{project_key:"eq."+p.repository.toLowerCase(),branch:"eq."+p.branch,plan_hash:"eq."+artifact.hash,owner_id:"eq."+OWNER_ID,select:"plan_hash"});
          if(approvals.length!==1)return null;
          const pkg=JSON.parse(new TextDecoder().decode(artifact.bytes));
          return {...pkg,approved:true};
        },
        getTaskState:async()=>{const current=v7Session(await rawProject(p.id));return current.identityConflict||current.repository!==p.repository||current.branch!==p.branch?"UNKNOWN":current.execution;}
      });
      return json({...result,head,previewOnly:true});
    }
    if(body.action==="v7_confirmed_branch"){
      const p=v7Session(await rawProject(normalizeId(String(body.id||""))));
      const branch=await confirmedBranch(p,githubHead,(repo:string,base:string,head:string)=>verifyAncestry(repo,base,head,(r:string,path:string)=>githubJson({repository:r},path)));
      return json({ok:branch!==null,branch});
    }
    if(body.action==="v7_stop_report"){
      if(ENV("OHCC_V7_REPORTS_ENABLED")!=="true")return fail("Отчёты v7 отключены",403);
      const data=await structuredReport(String(body.id||""));
      const evidence=await v7BindingEvidence(data.project,data.report);
      const report=boundStopReport({project:data.project,report:data.report,plan:evidence.plan??undefined,build:evidence.build??undefined,branchProven:await v7ProvenBranches(data.project?.repository,(data.report as any)?.testedCommit)});
      return json({ok:true,report,panel:panelProjection(report),text:renderStopReport(report)});
    }
    if(body.action==="structured_report")return json(await structuredReport(String(body.id||"")));
    if(body.action==="project_followup")return json(await projectFollowup(String(body.id||"")));
    if(body.action==="quick_preview")return json(await previewQuick(String(body.id||""),String(body.command||"")));
    if(body.action==="quick_launch"){const result=await quickLaunch(body);return json({...result,text:russianReport(result)});}
    if(body.action==="policy_info")return json(await policyInfo(String(body.id||"")));
    if(body.action==="configure_policy")return json(await configurePolicy(body));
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





async function verifyDefectWithProof(current:any,repository:string,body:any,at:string){
 const result=String(body.result||"");
 const proof=await verifyDefectQA({defect:current,repository,result,claim:body.qaProof,reviewer:OWNER_ID,
  safePath:safeDocPath,readArtifact:(path:string,head:string)=>v7Artifact({repository},path,head),
  ancestor:(base:string,head:string)=>verifyAncestry(repository,base,head,(r:string,path:string)=>githubJson({repository:r},path,true))});
 const next=verifyDefect(current,{result,evidence:proof.reportPath,at});
 const qaAttempts=next.qaAttempts.map((attempt:any,i:number)=>i===next.qaAttempts.length-1?{...attempt,proof}:attempt);
 return {...next,qaAttempts,qaProof:result==="PASS"?proof:null};
}
async function defectBuildHead(repository:string,taskId:string){
 const p=v7Session(await rawProject(normalizeId(taskId)));
 if(p.identityConflict||!p.repository||p.repository.toLowerCase()!==repository.toLowerCase()||!p.branch)throw Error("G09: проект/ветка среды не подтверждены");
 return await githubHead(p);
}
const BUILD_SELECT="channel,version,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload,created_at";
const BUILD_VERSION=/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const BUILD_HASH=/^[a-f0-9]{64}$/;
const BUILD_COMMIT=/^[a-f0-9]{40}$/;
function projectBuildRecord(row:any){
 const p=row?.payload;
 if(!row||!["TEST","STORE"].includes(row.channel)||typeof row.version!=="string"||!BUILD_VERSION.test(row.version)||
  typeof row.tested_commit!=="string"||!BUILD_COMMIT.test(row.tested_commit)||typeof row.artifact_sha256!=="string"||!BUILD_HASH.test(row.artifact_sha256)||typeof row.source_sha256!=="string"||!BUILD_HASH.test(row.source_sha256)||
  !Number.isSafeInteger(row.crc32)||row.crc32<0||row.crc32>4294967295||!Number.isSafeInteger(row.files)||row.files<1||
  !p||p.channel!==row.channel||p.version!==row.version||p.testedCommit!==row.tested_commit||p.sha256!==row.artifact_sha256||p.sourceSha256!==row.source_sha256||p.crc32!==row.crc32||p.files!==row.files||!Number.isSafeInteger(p.size)||p.size<1)return null;
 const downloadAvailable=row.channel==="TEST"&&typeof p.repository==="string"&&safeRepo(p.repository)===p.repository&&typeof p.artifactCommit==="string"&&BUILD_COMMIT.test(p.artifactCommit)&&p.artifactCommit!==p.testedCommit&&p.size<=8*1024*1024&&p.canonicalFullMatrix!==false&&p.qaScope!=="PARTIAL_OWNER_QA";
 return {channel:row.channel,version:row.version,testedCommit:row.tested_commit,sha256:row.artifact_sha256,sourceSha256:row.source_sha256,crc32:row.crc32,files:row.files,size:p.size,builtAt:typeof p.builtAt==="string"&&Number.isFinite(Date.parse(p.builtAt))?p.builtAt:null,ancestry:["SAME_COMMIT","ANCESTOR"].includes(p.ancestry)?p.ancestry:null,downloadAvailable};
}
async function defectBuildProof(current:any,repository:string,artifactCommit:string,expected?:any){
 if(current?.state!=="VERIFIED"||!current.qaEvidence||current.qaProof?.testedCommit!==current.fixCommit||current.qaProof?.result!=="PASS"||current.repository!==repository||!/^[a-f0-9]{40}$/.test(String(current.fixCommit||"")))throw Error("G09: дефект не прошёл QA");
 return await publishedTestBuild(repository,artifactCommit,current.fixCommit,expected);
}
async function publishedTestBuild(repository:string,artifactCommit:string,fixCommit:string,expected?:any,returnArchive=false){
 const p={repository};
 return await verifyPublishedTestBuild({repository,artifactCommit,fixCommit,returnArchive,
  expectedSource:expected?.buildSha,expectedVersion:expected?.version,expectedArtifactSha256:expected?.artifactSha256,
  readTree:(sha:string)=>githubJson(p,"/git/trees/"+sha+"?recursive=1"),
  readBlob:async(sha:string,size:number,max:number)=>{
   if(!/^[a-f0-9]{40}$/.test(sha)||!Number.isSafeInteger(size)||size<1||size>max)throw Error("G09: размер GitHub blob не подтверждён");
   const blob=await githubJson(p,"/git/blobs/"+sha);
   if(blob?.sha!==sha||blob?.size!==size||blob?.encoding!=="base64"||typeof blob?.content!=="string"||blob.content.length>Math.ceil(size/3)*4+Math.ceil(size/40)+256)throw Error("G09: GitHub blob не подтверждён");
   const data=blob.content.replace(/\s/g,"");
   if(data.length!==4*Math.ceil(size/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(data))throw Error("G09: кодировка blob не подтверждена");
   return Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  },
  verifyAncestor:(base:string,head:string)=>verifyAncestry(repository,base,head,(r:string,path:string)=>githubJson({repository:r},path,true))
 });
}
async function includeBuildWithAncestry(current:any,repository:string,body:any,at:string){
 const artifactCommit=String(body.artifactCommit||""),buildSha=String(body.buildSha||""),version=String(body.version||""),artifactSha256=String(body.artifactSha256||"");
 if(!/^[a-f0-9]{40}$/.test(artifactCommit)||!/^[a-f0-9]{40}$/.test(buildSha)||!/^[a-f0-9]{64}$/.test(artifactSha256)||!version)throw Error("G09: сначала проверьте опубликованную TEST-сборку");
 if(body.taskId&&await defectBuildHead(repository,String(body.taskId))!==artifactCommit)throw Error("G09: сборка изменилась, проверьте заново");
 const proof=await defectBuildProof(current,repository,artifactCommit,{buildSha,version,artifactSha256});
 const next=includeInBuild(current,{buildSha:proof.testedCommit,version:proof.version,at,ancestryVerified:true});
 return {...next,build:proof};
}
