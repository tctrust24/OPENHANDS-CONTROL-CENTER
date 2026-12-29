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
export async function processStopNotice(notice,io){
 if(!notice||notice.is_test||!identifier(notice.id)||!identifier(notice.task_id)||!Number.isFinite(Date.parse(notice.detected_at)))throw Error("Неверное событие остановки");
 const key={taskId:notice.task_id,stopId:notice.id};
 let row=await io.findReport(key);
 if(!row){
  const {events}=await recoverCloudHistory(key.taskId,io);
  const observed=events.filter(e=>Date.parse(e.at)<=Date.parse(notice.detected_at));
  // A stop notification must never be dropped because a report could not be built.
  let report;
  try {
   report=await io.buildReport(notice,observed);
  } catch (e) {
   report={taskId:key.taskId,degraded:true,reason:"Отчёт не построен; уведомление сохранено",error:String(e?.message??e).slice(0,200),summary:"Не подтверждено",raw:"Не подтверждено",issues:[],next:"Повторить сборку отчёта",independentlyVerified:false,delivery:"Не подтверждено",verification:{state:"UNVERIFIED",verified:false,reasons:[{code:"BUILD_FAILED",message:"Отчёт не построен: доказательства недоступны"}]}};
  }
  await io.ensureReport(key,report);
  row=await io.findReport(key);
  if(!row)throw Error("Отчёт не сохранён");
 }
 if(row.delivery!=="PENDING")return "SKIPPED";
 return deliverReport(key,io);
}
