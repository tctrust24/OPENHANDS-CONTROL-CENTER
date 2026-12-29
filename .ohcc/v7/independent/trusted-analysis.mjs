export async function analyzeTrusted(identity,readEvents){
 if(!identity?.repository||!identity?.taskId||typeof readEvents!=="function")return {state:"UNKNOWN",issues:["IDENTITY_REQUIRED"]};
 let events;try{events=await readEvents(identity.taskId)}catch{return {state:"UNKNOWN",issues:["SOURCE_UNAVAILABLE"]}}
 if(!Array.isArray(events)||!events.length)return {state:"UNKNOWN",issues:["NO_EVENTS"]};
 let state="NEW",seq=0;const transitions={NEW:["DELIVERED"],DELIVERED:["RUNNING","ERROR"],RUNNING:["FINISHED","ERROR"],FINISHED:[],ERROR:[]};
 for(const e of events){if(!e||e.taskId!==identity.taskId||e.repository!==identity.repository||e.seq!==++seq||!transitions[state].includes(e.state))return {state:"UNKNOWN",issues:["EVENT_CONTRADICTION"]};state=e.state}
 return {state,issues:[],accepted:false};
}
export async function observedCost(identity,readReceipt){
 try{const r=await readReceipt(identity);if(r?.taskId!==identity.taskId||r?.repository!==identity.repository||!r?.receiptId||!["EUR","USD"].includes(r.currency)||typeof r.amount!=="number"||!Number.isFinite(r.amount)||r.amount<0)return {state:"UNKNOWN",amount:null};return {state:"OBSERVED",amount:r.amount,currency:r.currency,receiptId:r.receiptId}}catch{return {state:"UNKNOWN",amount:null}}
}
export function recommend(code){return ({EVENT_CONTRADICTION:"Проверить последовательность событий и идентичность разработчика.",SOURCE_UNAVAILABLE:"Проверить доступ к источнику без смены токена.",NO_EVENTS:"Получить историю существующего поручения.",QUOTA_UNKNOWN:"Не запускать платный резервный ресурс.",RUNNING:"Не дублировать действующее поручение."})[code]??"Проверить журнал ошибок; не повторять запуск автоматически."}
