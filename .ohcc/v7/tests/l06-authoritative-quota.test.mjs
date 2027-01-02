import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createAdapter,analyzerQuotaStatus,observedAnswerAnalysis} from '../../../supabase/functions/openhands-control-center/v7/ai-adapter.mjs';
let n=0;async function check(name,fn){await fn();n++;console.log('PASS',name);}
const config={OHCC_AI_KIND:'openai-compatible',OHCC_AI_URL:'https://synthetic.invalid',OHCC_AI_KEY:'synthetic-key',OHCC_AI_MODEL:'m',OHCC_AI_FREE_ONLY:'1'};
let outbound=0;const transport=async()=>{outbound++;return Response.json({choices:[{message:{content:'fixture'}}]});};
const observation={confirmed:true,paid:false,remaining:10,kind:'openai-compatible',url:'https://synthetic.invalid',model:'m',expiresAt:Date.now()+60000};
await check('configuration alone never permits outbound request',async()=>{await assert.rejects(()=>createAdapter(config,transport).ask('test'),/QUOTA_UNCONFIRMED/);assert.equal(outbound,0);});
await check('missing, malformed, stale, paid, zero and foreign quota denied',async()=>{
 for(const q of [null,{}, {...observation,confirmed:'true'},{...observation,paid:'false'},{...observation,paid:true},{...observation,remaining:0},{...observation,remaining:NaN},{...observation,expiresAt:Date.now()-1},{...observation,model:'other'},{...observation,url:'https://other.invalid'},{...observation,kind:'ollama'}]){
  await assert.rejects(()=>createAdapter(config,transport,async()=>q).ask('test'),/QUOTA_UNCONFIRMED/);
 }assert.equal(outbound,0);
});
await check('observer error fails closed',async()=>{await assert.rejects(()=>createAdapter(config,transport,async()=>{throw Error('offline')}).ask('test'),/QUOTA_UNCONFIRMED/);assert.equal(outbound,0);});
await check('trusted bound quota permits only injected fixture transport',async()=>{const r=await createAdapter(config,transport,async()=>observation).ask('test');assert.equal(r.text,'fixture');assert.equal(outbound,1);});
await check('offline analysis works without quota, no network',async()=>{const r=await createAdapter({},transport).ask('test');assert.equal(r.mode,'offline');assert.equal(outbound,1);assert.equal(observedAnswerAnalysis('test').mode,'OFFLINE');});
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'true',...config};
let handler,net=0;
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
globalThis.fetch=async()=>{net++;throw Error('UNEXPECTED_NETWORK')};
await import('../../../supabase/functions/openhands-control-center/index.ts');
function signed(owner){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:owner})});
 const data=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 const key=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',key).update(data).digest('hex'));return p.toString();
}
async function call(body){const r=await handler(new Request(target+'/functions/v1/openhands-control-center',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'v7_analyzer_quota',...body})}));return {status:r.status,body:await r.json()};}
await check('unsigned client cannot retrieve quota status',async()=>{assert.equal((await call({})).status,401);assert.equal(net,0);});
await check('foreign signed client denied',async()=>{assert.equal((await call({initData:signed(999)})).status,401);assert.equal(net,0);});
await check('signed owner sees true offline status, no invented remaining',async()=>{const r=await call({initData:signed(123),quota:observation,paid:false,externalAllowed:true});assert.equal(r.status,200);assert.deepEqual(r.body.quota,analyzerQuotaStatus());assert.equal(r.body.quota.remaining,null);assert.equal(r.body.quota.externalAllowed,false);assert.equal(net,0);assert.doesNotMatch(JSON.stringify(r.body),/synthetic-key|synthetic.invalid/);});
const html=await readFile(new URL('../../../index.html',import.meta.url),'utf8'),start=html.indexOf('async function loadDiagnostics()'),end=html.indexOf('let confirmError',start);
assert(start>=0&&end>start);
function ui(diag){
 const nodes=[],args=[];const node=(...c)=>c.filter(x=>x!=null);
 const ctx=vm.createContext({diag,diagLoading:false,diagError:'',selected:null,all:[],screen:{append:(...c)=>nodes.push(...c)},append:(s,...v)=>s.append(...v),title:node,caption:node,heading:node,group:node,metric:node,card:node,btn:node,el:()=>({append:()=>{},toJSON:()=>''}),nav:()=>{},render:()=>{},api:async(...a)=>{args.push(a);return diag;}});
 vm.runInContext(html.slice(start,end),ctx);return{ctx,args,nodes};
}
await check('diagnostics presents external quota as unconfirmed',async()=>{const h=ui({version:'test',checks:{},analyzerQuota:analyzerQuotaStatus()});h.ctx.diagnosticsPage();assert.match(JSON.stringify(h.nodes),/Внешняя квота не подтверждена/);assert.match(JSON.stringify(h.nodes),/Локальный анализ/);});
await check('failed self-test still permits diagnostic rendering',async()=>{const h=ui({ok:false,checks:{},analyzerQuota:analyzerQuotaStatus()});await h.ctx.loadDiagnostics();assert.equal(h.args[0][0],'self_test');assert.equal(h.args[0][2],true);});
console.log(JSON.stringify({passed:n,realExternalCalls:net,fixtureTransportCalls:outbound,scope:'actual Request/Response auth handler; real adapter logic; synthetic transport and minimal UI DOM adapter; live external quota not configured'}));
