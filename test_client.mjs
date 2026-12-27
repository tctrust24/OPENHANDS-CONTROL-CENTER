import fs from 'node:fs/promises';import vm from 'node:vm';import test from 'node:test';import assert from 'node:assert/strict';
const html=await fs.readFile(new URL('./index.html',import.meta.url),'utf8'),code=html.split('<script>').at(-1).split('</script>')[0];
class E{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.open=false;this.value="";this.className="";this.textContent="";this.attrs={};this.classList={toggle:(n,on)=>{let a=this.className.split(' ').filter(x=>x&&x!==n);if(on)a.push(n);this.className=a.join(' ')}}}
 append(...c){this.children.push(...c)}replaceChildren(...c){this.children=[...c]}setAttribute(k,v){this.attrs[k]=v}showModal(){this.open=true}close(){this.open=false}querySelector(q){return find(this,x=>q.startsWith('.')&&x.className.split(' ').includes(q.slice(1)))}}
const find=(e,p)=>{if(!e||typeof e!=="object")return null;if(p(e))return e;for(const c of e.children||[]){const x=find(c,p);if(x)return x}return null};
const byText=(e,v)=>find(e,x=>x.tagName==="button"&&x.textContent===v);
const text=e=>!e?"":typeof e==="string"?e:(e.textContent||"")+" "+(e.children||[]).map(text).join(" ");
function fixture({auth=true,active=false}={}){
 const ids=Object.fromEntries(["#screen","#notice","#modal","#modal-content","#refresh"].map(k=>[k,new E("div")]));const nav=["home","projects","reports","commands","settings"].map(k=>{const el=new E("button");el.dataset.page=k;return el});
 const project={id:"a".repeat(32),name:"TEST PROJECT",repository:"tctrust24/test-project",branch:"main",execution:active?"RUNNING":"FINISHED",sandbox:"READY"};
 const sha="b".repeat(40),requests=[],clipboard=[];
 const document={querySelector:q=>ids[q],querySelectorAll:q=>nav,createElement:t=>new E(t)};
 const window={Telegram:auth?{WebApp:{initData:"mock",ready(){},expand(){}}}:undefined,addEventListener(){}};
 const pinfo={ok:true,project,head:sha,policy:{restriction:"test restrictions",exclusive:true,stopGate:false,checkedSha:sha,generation:1},documents:["AGENTS.md",".ohcc/plan.json"],canConfigure:true,externalRestriction:"",writeEnabled:true,priority:1};
 const fetch=async(u,opt)=>{const a=JSON.parse(opt.body);requests.push(a);switch(a.action){
 case "list":return Response.json({ok:true,projects:[project],next:null});
 case "project_overview":return Response.json(pinfo);
 case "structured_report":return Response.json({ok:true,report:{state:"REPORTED",percent:80,total:10,pass:8,fail:1,open:1,groups:[{kind:"browser",total:10,pass:8,fail:1,open:1}],issues:[{id:"A",stage:"2",status:"fail"}],detail:"Reported",lastDeveloperMessage:{text:"test result",timestamp:"2026-01-01"}}});
 case "command":return Response.json({ok:true,operations:[]});
 case "quick_preview":return Response.json(active?{ok:true,alreadyRunning:true,message:"already working"}:{ok:true,project,binding:{instruction:"instruction",restriction:"restriction"},requestId:"req",message:"preview"});
 case "quick_launch":return Response.json({ok:true,message:"Accepted"});
 case "notifications":return Response.json({ok:true,notifications:[]});
 case "self_test":return Response.json({ok:true,version:"6.0-RC1",writeEnabled:true,checks:{telegram:{ok:true},github:{ok:true}}});
 default:return Response.json({ok:true,message:"done"});}};
 const context=vm.createContext({document,window,location:{search:""},navigator:{clipboard:{writeText:async t=>clipboard.push(t)}},fetch,Response,AbortController,URLSearchParams,setTimeout,clearTimeout,console});vm.runInContext(code,context);
 const tick=()=>new Promise(r=>setTimeout(r,5));return {ids,nav,requests,clipboard,tick};
}
test("unauthenticated view no network",async()=>{const f=fixture({auth:false});await f.tick();assert.equal(f.requests.length,0);assert.match(text(f.ids["#notice"]),/Telegram/);});
test("home lists live metrics and project nav",async()=>{const f=fixture();await f.tick();assert.equal(f.requests[0].action,"list");assert.match(text(f.ids["#screen"]),/Рабочий обзор/);f.nav[1].onclick();assert.match(text(f.ids["#screen"]),/TEST PROJECT/);});
test("project opens and displays overview",async()=>{const f=fixture();await f.tick();f.nav[1].onclick();const b=find(f.ids["#screen"],x=>x.className==="project");assert.ok(b);b.onclick();await f.tick();assert.match(text(f.ids["#screen"]),/TEST PROJECT/);assert.ok(f.requests.some(x=>x.action==="project_overview"));});
test("project report and history and docs",async()=>{const f=fixture();await f.tick();f.nav[1].onclick();find(f.ids["#screen"],x=>x.className==="project").onclick();await f.tick();byText(f.ids["#screen"],"QA и отчёт").onclick();await f.tick();assert.match(text(f.ids["#screen"]),/80%/);assert.match(text(f.ids["#screen"]),/test result/);byText(f.ids["#screen"],"История").onclick();await f.tick();assert.match(text(f.ids["#screen"]),/Операции ещё не зарегистрированы/);byText(f.ids["#screen"],"Документы").onclick();assert.match(text(f.ids["#screen"]),/AGENTS.md/);});
test("one confirmed launch invokes correct API",async()=>{const f=fixture();await f.tick();f.nav[1].onclick();find(f.ids["#screen"],x=>x.className==="project").onclick();await f.tick();byText(f.ids["#screen"],"Запустить / продолжить").onclick();await f.tick();assert.equal(f.ids["#modal"].open,true);assert.ok(f.requests.some(x=>x.action==="quick_preview"));assert.ok(!f.requests.some(x=>x.action==="quick_launch"));byText(f.ids["#modal-content"],"Подтвердить и выполнить").onclick();await f.tick();assert.ok(f.requests.some(x=>x.action==="quick_launch"&&x.approved===true));});
test("active worker never shows launch confirm",async()=>{const f=fixture({active:true});await f.tick();f.nav[1].onclick();find(f.ids["#screen"],x=>x.className==="project").onclick();await f.tick();byText(f.ids["#screen"],"Запустить / продолжить").onclick();await f.tick();assert.equal(f.ids["#modal"].open,false);assert.ok(!f.requests.some(x=>x.action==="quick_launch"));});
test("reports navigation reads notifications",async()=>{const f=fixture();await f.tick();f.nav[2].onclick();await f.tick();assert.ok(f.requests.some(x=>x.action==="notifications"));assert.match(text(f.ids["#screen"]),/TEST PROJECT/);});
test("all command templates clickable",async()=>{const f=fixture();await f.tick();f.nav[3].onclick();const list=f.ids["#screen"].children.filter(x=>x.className==="card");assert.equal(list.length,18);for(const c of list){await byText(c,"Скопировать команду").onclick();}assert.equal(f.clipboard.length,18);assert.ok(f.clipboard.every(s=>s.length>100));});
test("settings checks version and integration",async()=>{const f=fixture();await f.tick();f.nav[4].onclick();await f.tick();assert.match(text(f.ids["#screen"]),/6.0-RC1/);assert.match(text(f.ids["#screen"]),/PASS/);});
test("client actions present in server",async()=>{const server=await fs.readFile(new URL("./supabase/functions/openhands-control-center/index.ts",import.meta.url),"utf8");const actions=[...new Set([...code.matchAll(/api\("([^"]+)"/g)].map(m=>m[1]))];for(const a of actions)assert.ok(server.includes('body.action==="'+a+'"')||server.includes('body.action === "'+a+'"'),a);assert.ok(server.includes('const PROJECT_URL = "https://ebhvdcncwxymbonwonzh.supabase.co"'));});
