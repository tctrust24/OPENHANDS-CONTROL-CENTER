import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=readFileSync('index.html','utf8');
const b=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
const p=await b.newPage({viewport:{width:1280,height:900}});
await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:source});
  if(u.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
  if(u.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    const body=r.request().postDataJSON();let res={ok:true};
    if(body.action==='list')res={ok:true,projects:[]};
    else if(body.action==='self_test')res={ok:true,version:'visual-diag',checks:{database:{ok:true},telegram:{ok:false,error:'webhook missing'}}};
    return r.fulfill({status:200,headers,json:res});
  }
  return r.abort();
});
await p.goto('http://ohcc.test/?v7preview=1');
const nav=await p.locator('[data-page=diagnostics]').count();
if(nav!==1)throw Error('nav diagnostics button missing');
await p.locator('[data-page=diagnostics]').click();
await p.getByText('Диагностика',{exact:true}).first().waitFor({timeout:5000});
await p.getByText('database').waitFor({timeout:5000});
const text=await p.locator('#screen').innerText();
if(!text.includes('webhook missing'))throw Error('check error not rendered');
if(!text.includes('visual-diag'))throw Error('version not rendered');
if((text.match(/PASS/g)||[]).length<1||(text.match(/FAIL/g)||[]).length<1)throw Error('verdicts not rendered');
await b.close();
console.log(JSON.stringify({diagnosticsView:'PASS',navButton:nav,showsVersion:true,showsPass:true,showsFail:true,showsError:true}));
