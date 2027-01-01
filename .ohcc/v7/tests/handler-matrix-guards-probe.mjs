import {spawn} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const T='test:'+randomBytes(12).toString('hex'), O=String(200000000+Math.floor(Math.random()*9999999));
const sign=(f,t)=>{const p=new URLSearchParams(f);const c=Array.from(p.entries()).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');const s=createHmac('sha256','WebAppData').update(t).digest();p.set('hash',createHmac('sha256',s).update(c).digest('hex'));return p.toString();};
const initData=sign({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(O),first_name:'T'})},T);
const ch=spawn('deno',['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'],{env:{...process.env,SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co',SUPABASE_SERVICE_ROLE_KEY:process.env.S71_JWT||'dummy',TELEGRAM_BOT_TOKEN:T,TELEGRAM_OWNER_ID:O,OHCC_TEST_DB_ORIGIN:'http://127.0.0.1:3997',OHCC_WRITE_DISABLED:'false',OHCC_RC18_STOP_GATE:'1'},stdio:'ignore',detached:true});
const adv=async(matrix)=>{const r=await fetch('http://127.0.0.1:8000/',{method:'POST',headers:{Origin:'https://tctrust24.github.io','content-type':'application/json'},body:JSON.stringify({action:'v7_transition_plan',phase:'P06',matrix,stopGate:false,mode:'AUTO',initData})});const j=await r.json();return j.decision?.code;};
try{
 for(let i=0;i<40;i++){try{await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)});break;}catch{await sleep(400);}}
 const base=[{id:'G01',status:'PASS'},{id:'G02',status:'PASS'}];
 console.log(JSON.stringify({unknown:await adv([...base,{id:'Z99',status:'PASS'}]),dup:await adv([...base,{id:'G01',status:'PASS'}]),partial:await adv(base)}));
}finally{try{process.kill(-ch.pid,'SIGKILL')}catch{}}
