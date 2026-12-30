import {redactText} from "./redact.mjs";
// Server adapter: durable cloud history replay, immutable stop report and atomic delivery.
// No provider cursor is trusted across polls: restart at page one, replay IDs, commit each page.
import {recoverHistory, deliverReport} from "./history.mjs";
const identifier=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
export async function recoverCloudHistory(taskId, io, maxPages=50){
 let providerCursor="", pageNumber=0, providerSeen=new Set(), events=[];
 const scan=crypto.randomUUID();
 const recovery=await recoverHistory(taskId,{
  checkpoint:id=>io.checkpoint(id),
  async fetchPage(id){
   if(providerSeen.has(providerCursor))throw Error("Повтор курсора OpenHands");
   providerSeen.add(providerCursor);
   const p=await io.fetchCloudPage(id,providerCursor);
   if(!p||!Array.isArray(p.items))throw Error("История OpenHands не подтверждена");
   const normalized=p.items.map(e=>{
    if(!e||!identifier(e.id)||!Number.isFinite(Date.parse(e.timestamp)))throw Error("Событие без подтверждённого ID/времени");
    const declared=e.conversation_id??e.app_conversation_id;
    if(declared!=null&&String(declared).replaceAll("-","").toLowerCase()!==taskId)throw Error("Чужое событие");
    return io.normalizeEvent(id,e);
   });
   const next=p.next??"";
   if(typeof next!=="string"||(next&&providerSeen.has(next)))throw Error("Некорректный курсор");
   providerCursor=next;
   // Keep the durable event payload byte-compatible with prior scans. Full
   // redacted answers are transient here and become durable in the stop report.
   // Changing previously stored event JSON would trigger the SQL conflict guard.
   events.push(...normalized.map((e,i)=>({
    ...e,...(typeof io.reportAnswer==="function"?{reportAnswer:io.reportAnswer(p.items[i])}:{})
   })));
   return {events:normalized,checkpoint:scan+":"+(++pageNumber),more:!!next};
  },
  persistPage:(...args)=>io.persistPage(...args)
 },maxPages);
 return {recovery,events};
}
// A long paginated history cannot be restarted from page one on every tick.
// This adapter commits the provider cursor and report candidates atomically with
// each event page; a later tick resumes the exact incomplete stop scan.
export async function recoverStopScan(key,notice,io,budget=8){
 if(!Number.isSafeInteger(budget)||budget<1||budget>32)throw Error("Некорректный лимит сканирования");
 const loaded=await io.loadScan(key);
 let revision=loaded?.revision,state=loaded?.state;
 const cutoff=Date.parse(notice.detected_at);
 if(!Number.isSafeInteger(revision)||revision<0||!Number.isFinite(cutoff))throw Error("Состояние сканирования не подтверждено");
 if(state==null){state={schema:"ohcc.stop-scan.v1",stopId:key.stopId,taskId:key.taskId,cutoff,scan:crypto.randomUUID(),next:"",seen:[],done:false,message:null,error:null};}
 if(state.schema!=="ohcc.stop-scan.v1"||state.stopId!==key.stopId||state.taskId!==key.taskId||state.cutoff!==cutoff||typeof state.scan!=="string"||typeof state.next!=="string"||!Array.isArray(state.seen)||state.seen.length>2048||state.seen.some(x=>typeof x!=="string")||new Set(state.seen).size!==state.seen.length||typeof state.done!=="boolean"||(state.done&&state.next!==""))throw Error("Состояние сканирования повреждено");
 for(let page=0;page<budget&&!state.done;page++){
  const cursor=state.next;
  if(state.seen.includes(cursor)||state.seen.length>=2048)throw Error("Курсор истории повторён или превышен безопасный предел");
  const p=await io.fetchCloudPage(key.taskId,cursor);
  if(!p||!Array.isArray(p.items))throw Error("История OpenHands не подтверждена");
  const next=p.next??"";
  if(typeof next!=="string"||(next&&[...state.seen,cursor].includes(next)))throw Error("Некорректный курсор истории");
  const candidate={...state,next,seen:[...state.seen,cursor],done:!next};
  const events=p.items.map(e=>{
   if(!e||!identifier(e.id)||!Number.isFinite(Date.parse(e.timestamp)))throw Error("Событие без подтверждённого ID/времени");
   const declared=e.conversation_id??e.app_conversation_id;
   if(declared!=null&&String(declared).replaceAll("-","").toLowerCase()!==key.taskId)throw Error("Чужое событие");
   const entry=io.normalizeEvent(key.taskId,e),at=Date.parse(entry.at);
   if(entry.taskId!==key.taskId||entry.id!==e.id||!Number.isFinite(at))throw Error("Неверное нормализованное событие");
   if(at<=cutoff){
    if(entry.text&&(!candidate.message||at>Date.parse(candidate.message.at))){
     candidate.message={...entry,text:redactText(entry.text),error:entry.error?redactText(entry.error):null,reportAnswer:typeof io.reportAnswer==="function"?io.reportAnswer(e):null};
    }
    if(entry.error&&(!candidate.error||at>Date.parse(candidate.error.at))){candidate.error={...entry,error:redactText(entry.error),text:null};}
   }
   return entry;
  });
  const old=await io.checkpoint(key.taskId),stamp=state.scan+":"+candidate.seen.length;
  await io.persistScanPage(key,events,old,stamp,revision,candidate);
  state=candidate;revision++;
 }
 if(!state.done)return {complete:false};
 const count=await io.countObserved(key,notice.detected_at);
 if(!Number.isSafeInteger(count)||count<0)throw Error("Количество событий не подтверждено");
 const events=[state.message,state.error].filter(Boolean);
 return {complete:true,events,count};
}
export async function processStopNotice(notice,io){
 if(!notice||notice.is_test||!identifier(notice.id)||!identifier(notice.task_id)||!Number.isFinite(Date.parse(notice.detected_at)))throw Error("Неверное событие остановки");
 const key={taskId:notice.task_id,stopId:notice.id};
 let row=await io.findReport(key);
 if(!row){
  let observed,observedCount;
  if(typeof io.loadScan==="function"){
   const scan=await recoverStopScan(key,notice,io);
   if(!scan.complete)return "INCOMPLETE";
   observed=scan.events;observedCount=scan.count;
  }else{
   const {events}=await recoverCloudHistory(key.taskId,io);
   observed=events.filter(e=>Date.parse(e.at)<=Date.parse(notice.detected_at));observedCount=observed.length;
  }
  // A stop notification must never be dropped because a report could not be built.
  let report;
  try {
   report=await io.buildReport(notice,observed,observedCount);
  } catch (e) {
   report={taskId:key.taskId,degraded:true,reason:"Отчёт не построен; уведомление сохранено",error:redactText(String(e?.message??e), {maxChars:200}),summary:"Не подтверждено",raw:"Не подтверждено",issues:[],next:"Повторить сборку отчёта",independentlyVerified:false,delivery:"Не подтверждено",verification:{state:"UNVERIFIED",verified:false,reasons:[{code:"BUILD_FAILED",message:"Отчёт не построен: доказательства недоступны"}]}};
  }
  await io.ensureReport(key,report);
  row=await io.findReport(key);
  if(!row)throw Error("Отчёт не сохранён");
 }
 if(row.delivery!=="PENDING")return "SKIPPED";
 return deliverReport(key,io);
}
