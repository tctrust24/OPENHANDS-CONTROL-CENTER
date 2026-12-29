import {TEAMS,DIRECTIONS,admission} from "./teams.mjs";
export async function engineeringDispatch(request,source){
 if(!request||!TEAMS.some(t=>t.id===request.team)||!request.project||!request.repository||!request.taskId)return {ok:false,reason:"IDENTITY"};
 try{
 const p=await source.loadApprovedPackage(request.project);
 if(!p||p.repository!==request.repository||p.taskId!==request.taskId||p.approved!==true||p.locks!==true||p.stopGate!==true)return {ok:false,reason:"PACKAGE"};
 if(!admission(p).ok)return {ok:false,reason:"ADMISSION"};
 const stages=p.stages;if(!Array.isArray(stages)||!stages.length||new Set(stages.map(s=>s.id)).size!==stages.length)return {ok:false,reason:"STAGES"};
 const n=stages.findIndex(s=>s.id===request.stage);
 if(n<0||stages[n].team!==request.team||!stages.slice(0,n).every(s=>s.accepted===true))return {ok:false,reason:"ORDER"};
 const s=stages[n];if(!Array.isArray(s.criteria)||!s.criteria.length||new Set(s.criteria).size!==s.criteria.length||!s.criteria.every(c=>p.criteria.includes(c))||!Array.isArray(s.directions)||!s.directions.length||!s.directions.every(d=>DIRECTIONS.some(x=>x.id===d&&x.team===request.team)))return {ok:false,reason:"SCOPE"};
 if(await source.getTaskState(request.taskId)!=="FINISHED")return {ok:false,reason:"TASK_NOT_FINISHED"};
 return {ok:true,instruction:{taskId:request.taskId,repository:request.repository,team:request.team,stage:s.id,criteria:s.criteria,directions:s.directions,locks:"RC18 STOP-GATE"}};
 }catch{return {ok:false,reason:"SOURCE_ERROR"}}
}
