// Advisory route: server-derived gate and flag, no caller trust for owner/plan/history.
import {spawn} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {APPROVED_IDS} from '/workspace/project/OPENHANDS-CONTROL-CENTER/supabase/functions/openhands-control-center/v7/approved-matrix.mjs';
const T='test:'+randomBytes(12).toString('hex'), O=String(200000000+Math.floor(Math.random()*9999999));
const sign=(f,t)=>{const p=new URLSearchParams(f);const c=Array.from(p.entries()).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');const s=createHmac('sha256','WebAppData').update(t).digest();p.set('hash',createHmac('sha256',s).update(c).digest('hex'));return p.toString();};
const initData=sign({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(O),first_name:'T'})},T);
const run=async(flag)=>{const ch=spawn('deno',['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'],{env:{...process.env,SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co',SUPABASE_SERVICE_ROLE_KEY:process.env.S71_JWT||'dummy',TELEGRAM_BOT_TOKEN:T,TELEGRAM_OWNER_ID:O,OHCC_TEST_DB_ORIGIN:'http://127.0.0.1:3997',OHCC_WRITE_DISABLED:'false',OHCC_RC18_STOP_GATE:'1',OHCC_V7_READINESS_ENABLED:flag},stdio:'ignore',detached:true});
 const post=async(b)=>{const r=await fetch('http://127.0.0.1:8000/',{method:'POST',headers:{Origin:'https://tctrust24.github.io','content-type':'application/json'},body:JSON.stringify({...b,initData})});return {status:r.status,body:await r.json()};};
 try{for(let i=0;i<40;i++){try{await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)});break;}catch{await sleep(400);}}
  const full=APPROVED_IDS.map(id=>({id,status:'PASS'}));
  const out={};
  out.disabled=flag!=="true"?await post({action:'v7_transition_plan',phase:'P06',matrix:full}):null;
  if(flag==="true"){
   out.gateOverride=await post({action:'v7_transition_plan',phase:'P06',matrix:full,stopGate:false,planApproved:true,acceptanceSource:'OWNER',lastAdvance:{phase:'P06',head:'a'.repeat(40)},head:'a'.repeat(40)});
   out.forgedHistory=await post({action:'v7_transition_plan',phase:'P06',matrix:full,history:[{phase:'P06',head:'a'.repeat(40),tool:'qa',criteria:['G01'],status:'PASS',rc:0}],tool:'qa',criteria:['G01']});
  }
  return out;
 }finally{try{process.kill(-ch.pid,'SIGKILL')}catch{} await sleep(400);}};
const off=await run('false'); const on=await run('true');
console.log(JSON.stringify({disabled:{status:off.disabled.status,error:off.disabled.body.error},gate:on.gateOverride.body.decision?.code,gateBodyStopGateIgnored:on.gateOverride.body.decision?.code!=='ADVANCE',forgedHistorySkip:on.forgedHistory.body.repeat?.skip,decision:on.forgedHistory.body.decision?.code}));
