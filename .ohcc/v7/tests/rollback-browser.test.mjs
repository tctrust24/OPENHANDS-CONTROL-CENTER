import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHmac,createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('playwright');
assert.ok(process.env.OHCC_DEPLOY_DIR?.startsWith('/tmp/ohcc-rollback.'));
assert.equal(process.env.OHCC_LOCAL_API,'http://127.0.0.1:8000');
const bytes=await readFile(process.env.OHCC_DEPLOY_DIR+'/index.html');
assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'d68933d2aaff08aaa5da47472ab0f8aa461e3d3a');
const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});
const secret=createHmac('sha256','WebAppData').update('synthetic-bot').digest();
p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[],unexpected=[],calls=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async r=>{
 const url=new URL(r.request().url());
 if(url.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:bytes});
 if(url.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:'+JSON.stringify(p.toString())+',ready(){},expand(){}}};'});
 if(url.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
  const body=r.request().postDataJSON();calls.push(body.action);
  const res=await fetch(process.env.OHCC_LOCAL_API+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify(body)});
  return r.fulfill({status:res.status,headers,json:await res.json()});
 }
 unexpected.push(url.hostname);return r.abort();
});
try{
 await page.goto('http://ohcc.test/?v7preview=1');
 await page.getByText('Синхронизировано с OpenHands').waitFor();
 assert.equal(await page.getByRole('button',{name:'Единый каталог v7 (тест)'}).count(),0);
 assert.ok(calls.includes('list'));assert.equal(errors.length,0);assert.equal(unexpected.length,0);
 console.log('PASS restored pinned RC8 frontend loads native RC18 catalog in Chromium');
}finally{await browser.close();}
