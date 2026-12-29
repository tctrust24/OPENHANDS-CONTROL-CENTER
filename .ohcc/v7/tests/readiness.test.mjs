import {readiness} from "../../../supabase/functions/openhands-control-center/v7/readiness.mjs";
const plan=[{id:"a",stage:"dev",kind:"function"},{id:"b",stage:"qa",kind:"independent"},{id:"c",stage:"release",kind:"release"}],head="a".repeat(40),ev=plan.map(x=>({id:x.id,commit:head,status:"PASS",proof:"artifact",independent:true}));
const full=readiness(plan,ev,head);
const cases=[["full",full.publicationReady],["stale",readiness(plan,ev,"b".repeat(40)).passed===0],["no proof",readiness(plan,[{...ev[0],proof:""}],head).passed===0],["self acceptance",!readiness(plan,ev.map(x=>({...x,independent:false})),head).publicationReady],["regression",readiness(plan,ev.slice(0,1),head,full).delta===-67],["duplicate evidence",readiness(plan,[...ev,ev[0]],head).passed===2],["stage counts",full.stages.qa.pass===1],["changed denominator",readiness(plan.slice(0,2),ev,head,full).delta===null]];
if(cases.some(x=>!x[1]))throw Error(JSON.stringify(cases));
console.log(cases);
