// P04: developer report claims never become acceptance by themselves.
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const kinds=["function","functional","visual","independent","release"];
export function validatePlan(plan){
 if(!Array.isArray(plan)||!plan.length||plan.length>2000||plan.some(x=>!x||typeof x.id!=="string"||!/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)||typeof x.stage!=="string"||!x.stage.trim()||x.stage.length>160||!kinds.includes(x.kind))||new Set(plan.map(x=>x.id)).size!==plan.length)throw Error("Некорректный план");
 return plan;
}
/** @param {{planApproved:boolean,planHash:string,owner:string,reviews:Array<{id:string,commit:string,planHash:string,digest:string,path:string,reviewer:string,independent:boolean,status:string}>}|null} [authority] */
export function readiness(plan,evidence,head,previous=null,authority=null){
 validatePlan(plan);
 if(!sha(head)||!Array.isArray(evidence))throw Error("Версия или доказательства не подтверждены");
 const approved=!!authority&&digest(authority.planHash)&&authority.planApproved===true;
 const groups=Object.create(null),stages=Object.create(null),rows=[];
 for(const item of plan){
  const matches=evidence.filter(e=>e?.id===item.id&&e.commit===head);
  const e=matches.length===1?matches[0]:null;
  const reviews=approved&&Array.isArray(authority.reviews)?authority.reviews.filter(r=>r.id===item.id&&r.commit===head&&r.planHash===authority.planHash):[];
  // Reviews are read from the owner-only server database, never from developer JSON.
  const review=reviews.length===1?reviews[0]:null;
  const bound=!!e&&!!review&&digest(e.digest)&&e.digest===review.digest&&typeof e.path==="string"&&e.path===review.path&&review.reviewer===authority?.owner&&review.independent===true;
  const pass=bound&&e.status==="PASS"&&review.status==="PASS";
  const state=pass?"PASS":e?.status==="FAIL"||review?.status==="FAIL"?"FAIL":"OPEN";
  rows.push({id:item.id,state,claimed:e?.status??null});
  for(const [map,key] of [[groups,item.kind],[stages,item.stage]]){const g=map[key]??={total:0,pass:0,fail:0};g.total++;if(pass)g.pass++;if(state==="FAIL")g.fail++;}
 }
 const passed=rows.filter(x=>x.state==="PASS").length;
 const signature=JSON.stringify(plan.map(x=>[x.id,x.stage,x.kind]).sort((a,b)=>a[0].localeCompare(b[0])));
 const planHash=approved?authority.planHash:null;
 const percent=approved?Math.floor(passed*100/plan.length):null;
 return {head,signature,planHash,planApproved:approved,groups,stages,rows,passed,total:plan.length,percent,delta:approved&&previous?.planHash===planHash&&previous.signature===signature&&Number.isInteger(previous.percent)?percent-previous.percent:null,publicationReady:approved&&passed===plan.length&&!!groups.independent&&!!groups.release};
}
