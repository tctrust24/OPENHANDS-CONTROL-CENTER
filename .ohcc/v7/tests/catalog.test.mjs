import {projectCatalog,discoverCatalog,validateSelection} from "../../../supabase/functions/openhands-control-center/v7/catalog.mjs";
const s={id:"a",repository:"Owner/Repo",branch:"main",execution:"RUNNING"};
const cases=[];
function check(name,ok){cases.push({name,ok:!!ok});if(!ok)throw Error(name);}
async function rejects(name,fn){let failed=false;try{await fn()}catch{failed=true}check(name,failed);}
check("group",projectCatalog([s,{...s,id:"b",repository:"owner/repo"}]).projectCount===1);
check("unknown",projectCatalog([{id:"x"}]).unresolved.length===1);
check("numeric ID rejected",projectCatalog([{...s,id:12}]).projectCount===0);
check("conflict",projectCatalog([s,{...s,branch:"other"}]).unresolved[0].reason==="conflicting-session");
check("primary",projectCatalog([s],{"owner/repo":{id:"a",branch:"main"}}).projects[0].primaryId==="a");
check("no implicit primary",projectCatalog([s]).projects[0].requiresSelection);
check("active conflict",projectCatalog([s,{...s,id:"b"}]).projects[0].conflictingActive);
check("dedup",projectCatalog([s,s]).sessionCount===1);
const c=await discoverCatalog(async cursor=>cursor?{projects:[{...s,id:"b"}]}:{projects:[s],next:"2"});
check("pagination",c.sessionCount===2);
check("selection",validateSelection(c,"owner/repo","a",5).priority===5);
await rejects("cursor loop",()=>discoverCatalog(async()=>({projects:[],next:"x"})));
await rejects("page limit",()=>discoverCatalog(async()=>({projects:[],next:"x"}),{},1));
await rejects("false cursor",()=>discoverCatalog(async()=>({projects:[],next:false})));
await rejects("foreign selection",()=>validateSelection(c,"owner/repo","z",5));
await rejects("invalid priority",()=>validateSelection(c,"owner/repo","a",101));
await rejects("fractional priority",()=>validateSelection(c,"owner/repo","a",1.5));
check("archived primary rejected",projectCatalog([{...s,archived:true}],{"owner/repo":{id:"a",branch:"main"}}).projects[0].primaryId===null);
check("changed branch clears primary",projectCatalog([s],{"owner/repo":{id:"a",branch:"old"}}).projects[0].primaryId===null);
check("identity conflict unresolved",projectCatalog([{...s,identityConflict:true}]).unresolved[0].reason==="conflicting-session");
await rejects("archived selection",()=>validateSelection(projectCatalog([{...s,archived:true}]),"owner/repo","a",5));
await rejects("zero priority",()=>validateSelection(c,"owner/repo","a",0));
check("max RC18 priority",validateSelection(c,"owner/repo","a",100).priority===100);
console.log(JSON.stringify(cases));