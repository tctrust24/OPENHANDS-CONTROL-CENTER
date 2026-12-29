import {readiness} from "../../../supabase/functions/openhands-control-center/v7/readiness.mjs";
const plan=[{id:"a",stage:"dev",kind:"function"},{id:"b",stage:"qa",kind:"independent"},{id:"c",stage:"release",kind:"release"}],head="a".repeat(40),hash="d".repeat(64),digest="e".repeat(64);
const ev=plan.map(x=>({id:x.id,commit:head,status:"PASS",path:"proof.txt",digest,independent:true}));
const authority={planApproved:true,planHash:hash,owner:"owner",reviews:ev.map(e=>({...e,reviewer:"owner",planHash:hash}))};
const calc=(p,e,h=head,prev=null,a=authority)=>readiness(p,e,h,prev,a);
const full=calc(plan,ev);
const planV=[{id:"a",stage:"dev",kind:"function"},{id:"v",stage:"qa",kind:"visual"},{id:"b",stage:"qa",kind:"independent"},{id:"c",stage:"release",kind:"release"}];
const evV=planV.map(x=>({id:x.id,commit:head,status:"PASS",path:"proof.txt",digest,independent:true}));
const authV={...authority,reviews:evV.map(e=>({...e,reviewer:"owner",planHash:hash}))};
const withVisual=calc(planV,evV,head,null,authV);
const noVisualEvidence=calc(planV,evV.filter(e=>e.id!=="v"),head,null,authV);
const denied=readiness(planV,evV,head);
const noRelease=calc(planV.filter(x=>x.kind!=="release"),evV.filter(e=>e.id!=="c"),head,null,authV);
const cases=[
 ["full verified owner approval",full.publicationReady],["stale",calc(plan,ev,"b".repeat(40)).passed===0],
 ["unapproved denominator",readiness(plan,ev,head).percent===null],["self acceptance",readiness(plan,ev,head).passed===0],
 ["no proof",calc(plan,[{...ev[0],digest:null}]).passed===0],
 ["unattested review",!calc(plan,ev,head,null,{...authority,reviews:authority.reviews.map(x=>({...x,independent:false}))}).publicationReady],
 ["foreign reviewer",calc(plan,ev,head,null,{...authority,owner:"different"}).passed===0],
 ["modified artifact",calc(plan,ev.map(x=>({...x,digest:"f".repeat(64)}))).passed===0],
 ["regression",calc(plan,ev.slice(0,1),head,full).delta===-67],
 ["duplicate evidence",calc(plan,[...ev,ev[0]]).passed===2],["stage counts",full.stages.qa.pass===1],
 ["changed denominator",calc(plan.slice(0,2),ev,head,full).delta===null],
 ["changed plan hash",calc(plan,ev,head,full,{...authority,planHash:"f".repeat(64)}).delta===null],
 ["failed review overrides claim",calc(plan,ev,head,null,{...authority,reviews:authority.reviews.map(x=>x.id==="a"?{...x,status:"FAIL"}:x)}).rows[0].state==="FAIL"],
 ["prototype-like stage safe",calc([{...plan[0],stage:"__proto__"}],ev).stages.__proto__.total===1],
 ["F05 visual evidence tracked separately",withVisual.visual.tracked&&withVisual.visual.ids.length===1&&withVisual.visual.passed===1&&withVisual.publicationReady],
 ["F05 missing visual evidence fails closed",!noVisualEvidence.publicationReady&&noVisualEvidence.publication.state==="BLOCKED"&&noVisualEvidence.publication.reasons.some(r=>r.code==="VISUAL_EVIDENCE_MISSING")],
 ["F10 publication default deny",denied.publication.state==="DENIED"&&!denied.publicationReady],
 ["F10 missing release review blocks publication",noRelease.publication.state==="BLOCKED"&&noRelease.publication.reasons.some(r=>r.code==="RELEASE_REVIEW_MISSING")],
 ["F10 publication state is distinct",withVisual.publication.state==="READY"&&denied.publication.state==="DENIED"]
];
if(cases.some(x=>!x[1]))throw Error(JSON.stringify(cases));console.log(cases);
