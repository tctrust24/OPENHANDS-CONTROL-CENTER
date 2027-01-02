import { APPROVED_IDS, APPROVED_MATRIX_SIZE, APPROVED_REQUIREMENTS, APPROVED_PLAN_LABELS } from "./approved-matrix.mjs";
// P04: developer report claims never become acceptance by themselves.
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const kinds=["function","functional","visual","independent","release"];
export function validatePlan(plan){
 if(!Array.isArray(plan)||!plan.length||plan.length>2000||plan.some(x=>!x||typeof x.id!=="string"||!/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)||typeof x.stage!=="string"||!x.stage.trim()||x.stage.length>160||!kinds.includes(x.kind)||(x.phase!==undefined&&(typeof x.phase!=="string"||!x.phase.trim()||x.phase.length>160)))||new Set(plan.map(x=>x.id)).size!==plan.length)throw Error("Некорректный план");
 return plan;
}
export const CC7_FINAL_INTEGRATION_STAGE="P09";
export const isCC7Repository=repo=>typeof repo==="string"&&repo.toLowerCase()==="tctrust24/openhands-control-center";
export function validateProjectPlan(repository,data){
 if(!data||data.schema!=="ohcc.plan.v1"||!Array.isArray(data.criteria)||data.criteria.some(c=>!c||typeof c.id!=="string"||typeof c.stage!=="string"||typeof c.kind!=="string"||(c.required!==undefined&&typeof c.required!=="boolean"))||new Set(data.criteria.map(c=>c.id)).size!==data.criteria.length)throw Error("План не подтверждён");
 const required=validatePlan(data.criteria.filter(c=>c.required!==false));
 if(isCC7Repository(repository)){
  const byId=new Map(required.map(c=>[c.id,c]));
  if(data.version!=="7.0"||data.finalIntegrationStage!==CC7_FINAL_INTEGRATION_STAGE||data.criteria.length!==APPROVED_MATRIX_SIZE||required.length!==APPROVED_MATRIX_SIZE||APPROVED_IDS.some(id=>{const c=byId.get(id);return !c||c.requirement!==APPROVED_REQUIREMENTS[id]||[c.phase,c.stage,c.kind].join("|")!==APPROVED_PLAN_LABELS[id];}))throw Error("CC7.0: требуется полный утверждённый план из 109 обязательных критериев без изменений");
 }
 return required;
}
// P09 in CONTROL.md is the cross-stage integration and regression of A–L.
export function projectStages(repository,plan){
 const stages=[...new Set(plan.map(c=>c.stage))];
 if(isCC7Repository(repository))stages.push(CC7_FINAL_INTEGRATION_STAGE);
 return stages;
}
export function stageCriteriaIds(repository,plan,stage){
 return (isCC7Repository(repository)&&stage===CC7_FINAL_INTEGRATION_STAGE?plan:plan.filter(c=>c.stage===stage)).map(c=>c.id);
}
export function reportMatchesPlan(report,planHash){
 if(!digest(planHash)||!report)return false;
 const hashes=[report.plan_hash,report.planHash].filter(x=>x!==undefined&&x!==null);
 return hashes.length>0&&hashes.every(hash=>hash===planHash);
}
/** @param {{planApproved:boolean,planHash:string,owner:string,reviews:Array<{id:string,commit:string,planHash:string,digest:string,path:string,reviewer:string,independent:boolean,status:string}>}|null} [authority] */
export function readiness(plan,evidence,head,previous=null,authority=null){
 validatePlan(plan);
 if(!sha(head)||!Array.isArray(evidence))throw Error("Версия или доказательства не подтверждены");
 const approved=!!authority&&digest(authority.planHash)&&authority.planApproved===true&&typeof authority.owner==="string"&&authority.owner.trim().length>0;
 const groups=Object.create(null),stages=Object.create(null),phases=new Map(),rows=[];
 for(const item of plan){
  const matches=evidence.filter(e=>e?.id===item.id&&e.commit===head);
  const e=matches.length===1?matches[0]:null;
  const reviews=approved&&Array.isArray(authority.reviews)?authority.reviews.filter(r=>r.id===item.id&&r.commit===head&&r.planHash===authority.planHash):[];
  // Reviews are read from the owner-only server database, never from developer JSON.
  const review=reviews.length===1?reviews[0]:null;
  const bound=!!e&&!!review&&digest(e.digest)&&e.digest===review.digest&&typeof e.path==="string"&&e.path.trim().length>0&&e.path===review.path&&review.reviewer===authority?.owner&&review.independent===true;
  const pass=bound&&e.status==="PASS"&&review.status==="PASS";
  // Any FAIL claim for this commit wins, including the case of several evidence rows
  // where no single row could be chosen; otherwise the state stays OPEN.
  const state=pass?"PASS":matches.some(r=>r.status==="FAIL")||reviews.some(r=>r.status==="FAIL")?"FAIL":"OPEN";
  const phase=item.phase??null;
  rows.push({id:item.id,phase,stage:item.stage,kind:item.kind,state,claimed:e?.status??null});
  const group=phases.get(phase)??{phase,total:0,pass:0,fail:0,open:0,stages:new Map()};
  phases.set(phase,group);
  const stage=group.stages.get(item.stage)??{stage:item.stage,total:0,pass:0,fail:0,open:0};
  group.stages.set(item.stage,stage);
  for(const g of [group,stage]){g.total++;g[state==="PASS"?"pass":state==="FAIL"?"fail":"open"]++;}
  for(const [map,key] of [[groups,item.kind],[stages,item.stage]]){const g=map[key]??={total:0,pass:0,fail:0};g.total++;if(pass)g.pass++;if(state==="FAIL")g.fail++;}
 }
 const passed=rows.filter(x=>x.state==="PASS").length;
 const visualIds=plan.filter(x=>x.kind==="visual").map(x=>x.id);
 const visual={tracked:visualIds.length>0,ids:visualIds,passed:0,missing:[],unverified:[]};
 for(const id of visualIds){const row=rows.find(r=>r.id===id);if(!row||row.claimed===null)visual.missing.push(id);else if(row.state!=="PASS")visual.unverified.push(id);else visual.passed++;}
 const signature=JSON.stringify(plan.map(x=>x.phase===undefined?[x.id,x.stage,x.kind]:[x.id,x.stage,x.kind,x.phase]).sort((a,b)=>a[0].localeCompare(b[0])));
 const planHash=approved?authority.planHash:null;
 const percent=approved?Math.floor(passed*100/plan.length):null;
 // F05/F10 prerequisites: publication is a separate state, default deny, and visual or
 // release evidence that is missing blocks it instead of being ignored.
 const publication=(()=>{
  if(!approved)return{state:"DENIED",reasons:[{code:"PLAN_NOT_APPROVED"}]};
  const reasons=[];
  const failed=rows.filter(r=>r.state==="FAIL").map(r=>r.id);
  const open=rows.filter(r=>r.state!=="PASS").map(r=>r.id);
  if(failed.length)reasons.push({code:"CRITERIA_FAILED",ids:failed.slice(0,50)});
  if(open.length)reasons.push({code:"CRITERIA_NOT_PASSED",ids:open.slice(0,50)});
  if(!groups.independent)reasons.push({code:"INDEPENDENT_REVIEW_MISSING"});
  if(!groups.release)reasons.push({code:"RELEASE_REVIEW_MISSING"});
  if(visual.tracked&&visual.missing.length)reasons.push({code:"VISUAL_EVIDENCE_MISSING",ids:visual.missing.slice(0,50)});
  else if(visual.tracked&&visual.unverified.length)reasons.push({code:"VISUAL_EVIDENCE_UNVERIFIED",ids:visual.unverified.slice(0,50)});
  return{state:reasons.length?"BLOCKED":"READY",reasons};
 })();
 const phaseGroups=[...phases.values()].map(g=>({...g,stages:[...g.stages.values()]}));
 const counts={pass:passed,fail:rows.filter(r=>r.state==="FAIL").length,open:rows.filter(r=>r.state==="OPEN").length};
 return {head,signature,planHash,planApproved:approved,groups,stages,phaseGroups,counts,rows,passed,total:plan.length,percent,delta:approved&&previous?.planHash===planHash&&previous.signature===signature&&Number.isInteger(previous.percent)?percent-previous.percent:null,visual,publication,publicationReady:publication.state==="READY"};
}
