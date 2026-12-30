import {redactText} from "./redact.mjs";
// Dependency-injected recovery; checkpoint only after durable page persistence.
export async function recoverHistory(taskId,io,maxPages=50){
 let cursor=await io.checkpoint(taskId), seen=new Set(), count=0;
 for(let i=0;i<maxPages;i++){
  const key=JSON.stringify(cursor);
  if(seen.has(key))throw Error("Повтор курсора");
  seen.add(key);
  const page=await io.fetchPage(taskId,cursor);
  if(!page||!Array.isArray(page.events)||page.events.some(e=>!e||e.taskId!==taskId||typeof e.id!=="string"||!e.id))throw Error("Некорректная история");
  if(typeof page.checkpoint!=="string"||!page.checkpoint)throw Error("Нет подтверждённого курсора");
  if(page.more===true&&page.checkpoint===cursor)throw Error("Курсор не продвинулся");
  await io.persistPage(taskId,page.events,cursor,page.checkpoint);
  count+=page.events.length;cursor=page.checkpoint;
  if(page.more!==true)return {count,cursor};
 }
 throw Error("История неполна");
}
// Atomic claim must be implemented by the database adapter. Ambiguous delivery is never retried.
export async function deliverReport(key,io){
 const row=await io.claimPending(key);
 if(!row)return "SKIPPED";
 // The attempt id fences this worker: completion is a compare-and-set, so a stale
 // worker can never close a newer reservation. A partial chunk send ends in
 // UNCERTAIN, never in a resend.
 const attempt=row.attempt_id??null;
 try{const receipt=await io.send(row.report);if(!receipt||receipt.ok!==true)throw Error("Нет подтверждения доставки");await io.mark(key,"SENT",attempt);return "SENT";}
 catch(e){try{await io.mark(key,"UNCERTAIN",attempt,redactText(String(e?.message??"Неопределённая доставка"), {maxChars:200}));}catch{/* Reserved SENDING remains non-retryable. */}return "UNCERTAIN";}
}
