import {recoverHistory,deliverReport} from "./history.mjs";
export async function monitorStopped(task,io){
 if(!task||!["FINISHED","ERROR","STOPPED"].includes(task.execution))return {state:"SKIPPED"};
 const recovery=await recoverHistory(task.id,io);
 const stops=await io.pendingStops(task.id);
 for(const stop of stops){
  if(stop.taskId!==task.id||!stop.id)throw Error("Неверная идентичность остановки");
  const report=await io.buildReport(task,stop);
  await io.ensureReport(task.id,stop.id,report);
 }
 const pending=await io.pendingReports(task.id);
 const results=[];
 for(const key of pending)results.push(await deliverReport(key,io));
 return {state:"PROCESSED",recovery,results};
}
