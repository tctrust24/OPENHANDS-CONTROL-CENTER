import {redactText} from "./redact.mjs";
import {recoverHistory,deliverReport} from "./history.mjs";
export async function monitorStopped(task,io){
 if(!task||!["FINISHED","ERROR","STOPPED"].includes(task.execution))return {state:"SKIPPED"};
 const recovery=await recoverHistory(task.id,io);
 const stops=await io.pendingStops(task.id);
 for(const stop of stops){
  if(stop.taskId!==task.id||!stop.id)throw Error("Неверная идентичность остановки");
  let report;
  try {
   report=await io.buildReport(task,stop);
  } catch (e) {
   report={taskId:task.id,degraded:true,reason:"Отчёт не построен; остановка сохранена",error:redactText(String(e?.message??e), {maxChars:200}),summary:"Не подтверждено",raw:"Не подтверждено",issues:[],next:"Повторить сборку отчёта",independentlyVerified:false,delivery:"Не подтверждено",verification:{state:"UNVERIFIED",verified:false,reasons:[{code:"BUILD_FAILED",message:"Отчёт не построен: доказательства недоступны"}]}};
  }
  await io.ensureReport(task.id,stop.id,report);
 }
 const pending=await io.pendingReports(task.id);
 const results=[];
 for(const key of pending)results.push(await deliverReport(key,io));
 return {state:"PROCESSED",recovery,results};
}
