import {TEAMS,DIRECTIONS,DIRECTIONS_SCHEMA,admission} from "./teams.mjs";
const CANONICAL=new Set(["A01","A02","A03","A04","A05","A06","A07","A08","B01","B02","B03","B04","B05","B06","B07","C01","C02","C03","C04","C05","C06","C07","C08","C09","C10","D01","D02","D03","D04","D05","D06","D07","D08","E01","E02","E03","E04","E05","E06","E07","E08","F01","F02","F03","F04","F05","F06","F07","F08","F09","F10","G01","G02","G03","G04","G05","G06","G07","G08","G09","G10","H01","H02","H03","H04","H05","H06","H07","H08","I01","I02","I03","I04","I05","I06","I07","I08","I09","I10","J01","J02","J03","J04","J05","J06","J07","J08","J09","J10","J11","J12","J13","J14","K01","K02","K03","K04","K05","K06","K07","K08","L01","L02","L03","L04","L05","L06","L07","L08"]);
export async function engineeringDispatch(request,source){
 if(!request||!TEAMS.some(t=>t.id===request.team)||!request.project||!request.repository||!request.taskId)return {ok:false,reason:"IDENTITY"};
 try{
 const p=await source.loadApprovedPackage(request.project);
 if(!p||!Array.isArray(p.criteria)||!p.criteria.length||new Set(p.criteria).size!==p.criteria.length||!p.criteria.every(c=>CANONICAL.has(c))||p.repository!==request.repository||p.taskId!==request.taskId||p.approved!==true||p.locks!==true||p.stopGate!==true)return {ok:false,reason:"PACKAGE"};
 if(p.directionsSchema!==DIRECTIONS_SCHEMA||!Array.isArray(p.directions))return {ok:false,reason:"DIRECTIONS_REAPPROVAL_REQUIRED"};
 if(!admission(p).ok)return {ok:false,reason:"ADMISSION"};
 const stages=p.stages;if(!Array.isArray(stages)||!stages.length||new Set(stages.map(s=>s.id)).size!==stages.length)return {ok:false,reason:"STAGES"};
 const n=stages.findIndex(s=>s.id===request.stage);
 if(n<0||stages[n].team!==request.team||!(await Promise.all(stages.slice(0,n).map(s=>typeof source.isStageAccepted==="function"?source.isStageAccepted(s.id):false))).every(v=>v===true))return {ok:false,reason:"ORDER"};
 const s=stages[n];if(!Array.isArray(s.criteria)||!s.criteria.length||new Set(s.criteria).size!==s.criteria.length||!s.criteria.every(c=>p.criteria.includes(c))||!Array.isArray(s.directions)||!s.directions.length||new Set(s.directions).size!==s.directions.length||!s.directions.every(d=>DIRECTIONS.some(x=>x.id===d&&x.team===request.team)))return {ok:false,reason:"SCOPE"};
 if(await source.getTaskState(request.taskId)!=="FINISHED")return {ok:false,reason:"TASK_NOT_FINISHED"};
 return {ok:true,instruction:{taskId:request.taskId,repository:request.repository,team:request.team,stage:s.id,criteria:s.criteria,directions:s.directions,directionsSchema:DIRECTIONS_SCHEMA,locks:"RC18 STOP-GATE"}};
 }catch{return {ok:false,reason:"SOURCE_ERROR"}}
}
