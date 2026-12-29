// P04: approved denominator, evidence bound to exact build.
export function readiness(plan, evidence, head, previous=null){
 if(!Array.isArray(plan)||!plan.length||new Set(plan.map(x=>x.id)).size!==plan.length||plan.some(x=>!x.id||!x.stage||!["function","functional","visual","independent","release"].includes(x.kind)))throw Error("Некорректный план");
 const groups={},stages={},rows=[];
 for(const item of plan){
  const matches=evidence.filter(e=>e.id===item.id&&e.commit===head);
  const e=matches.length===1?matches[0]:null;
  const pass=!!e&&e.status==="PASS"&&typeof e.proof==="string"&&!!e.proof.trim()&&(item.kind!=="independent"||e.independent===true);
  const state=pass?"PASS":e?.status==="FAIL"?"FAIL":"OPEN";
  rows.push({id:item.id,state});
  for(const [map,key] of [[groups,item.kind],[stages,item.stage]]){const g=map[key]??={total:0,pass:0,fail:0};g.total++;if(pass)g.pass++;if(state==="FAIL")g.fail++;}
 }
 const passed=rows.filter(x=>x.state==="PASS").length;
 const signature=JSON.stringify(plan.map(x=>[x.id,x.stage,x.kind]).sort((a,b)=>a[0].localeCompare(b[0])));
 const percent=Math.floor(passed*100/plan.length);
 return {head,signature,groups,stages,rows,passed,total:plan.length,percent,delta:previous?.signature===signature&&Number.isInteger(previous.percent)?percent-previous.percent:null,publicationReady:passed===plan.length&&!!groups.independent&&!!groups.release};
}
