import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHmac} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=await readFile(new URL('../../../index.html',import.meta.url),'utf8');
assert.equal(process.env.OHCC_LOCAL_API,'http://127.0.0.1:8000');
const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});
const secret=createHmac('sha256','WebAppData').update('synthetic-bot').digest();
p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[],unexpected=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async r=>{
 const url=new URL(r.request().url());
 if(url.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:source});
 if(url.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:'+JSON.stringify(p.toString())+',ready(){},expand(){}}};'});
 if(url.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
  const body=r.request().postDataJSON();
  if(body.action==='self_test')return r.fulfill({status:200,headers,json:{ok:true,version:'isolated',checks:{}}});
  const res=await fetch(process.env.OHCC_LOCAL_API+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify(body)});
  return r.fulfill({status:res.status,headers,json:await res.json()});
 }
 unexpected.push(url.hostname);return r.abort();
});
let count=0;const check=(name,ok)=>{assert.ok(ok,name);console.log('PASS',name);count++;};
try{
 await page.goto('http://ohcc.test/?v7preview=1');
 await page.getByText('Синхронизировано с OpenHands').waitFor();
 await page.locator('[data-page=settings]').click();
 await page.getByText('Сервер: isolated').waitFor();
 const dialog=page.locator('#modal');
 await page.getByRole('button',{name:'Единый каталог v7 (тест)'}).click();await dialog.getByText('Единый каталог v7',{exact:true}).waitFor();
 await dialog.getByLabel('Основной разработчик').selectOption('a'.repeat(32));
 check('Chromium selected exact existing sandbox',await dialog.getByLabel('Основной разработчик').inputValue()==='a'.repeat(32));
 await dialog.getByRole('button',{name:'История выбранной среды'}).click();
 await dialog.getByText('История отчётов',{exact:true}).waitFor();
 const history=await (await fetch(process.env.OHCC_LOCAL_API+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({initData:p.toString(),action:'v7_report_history',id:'a'.repeat(32)})})).json();
 const stored=history.reports[0].report;const dom=await dialog.innerText();
 check('Chromium report complete raw text equality',await dialog.locator('pre').allTextContents().then(x=>x.includes(stored.raw)));
 check('Chromium report tail and secret redaction',dom.includes('КОНЕЦ_ОТВЕТА')&&!dom.includes('synthetic-tail-secret'));
 check('Chromium report delivery visible',dom.includes('Доставка: Подтверждена'));
 check('Chromium mobile no horizontal document overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 check('Chromium no renderer errors or escaped requests',errors.length===0&&unexpected.length===0);
 console.log('OHCC_CONTROLLER_BROWSER_PASS '+count);
}catch(e){console.error('BROWSER_DIAGNOSTICS',JSON.stringify({errors,unexpected,modal:(await page.locator('#modal').innerText()).slice(0,2000)}));throw e;}finally{await browser.close();}
