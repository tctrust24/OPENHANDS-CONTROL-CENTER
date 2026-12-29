import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=await readFile(new URL('../../../index.html',import.meta.url),'utf8');
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[],unexpected=[],writes=[];
const id='a'.repeat(32),stop='11111111-2222-4333-8444-555555555555',attempt='66666666-7777-4888-8999-000000000000';
let sending=[{taskId:id,stopEventId:stop,attemptId:attempt,claimCount:2,ageSeconds:5400,stale:true,leaseActive:false}];
const projection=(rows)=>({ok:true,sending:rows,stale:rows.length,requiresOwnerDecision:rows.length>0});
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async r=>{
 const url=new URL(r.request().url());
 if(url.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:source});
 if(url.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
 if(url.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
  const body=r.request().postDataJSON();let result;
  if(body.action==='list')result={ok:true,projects:[]};
  else if(body.action==='self_test')result={ok:true,version:'synthetic',checks:{}};
  else if(body.action==='v7_report_history')result={ok:true,reports:[]};
  else if(body.action==='v7_reconcile_queue'){
   if(body.decision===undefined)result=projection(sending);
   else{writes.push(body);sending=[];result={ok:true,decision:body.decision,result:{ok:true,state:'SENT'},message:'Отправка подтверждена владельцем.'};}
  }else{unexpected.push(body.action);result={ok:false,error:'Unexpected test request'};}
  return r.fulfill({status:200,headers,json:result});
 }
 unexpected.push(url.hostname);return r.abort();
});
let count=0;const check=(name,ok)=>{assert.ok(ok,name);console.log('PASS',name);count++;};
try{
 await page.goto('http://ohcc.test/?v7preview=1');
 await page.getByText('Синхронизировано с OpenHands').waitFor();
 await page.locator('[data-page=settings]').click();
 await page.getByText('Сервер: synthetic').waitFor();
 const dialog=page.locator('#modal');
 await page.evaluate(task=>{void v7HistoryDialog(task)},id);
 await dialog.getByText('История отчётов',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Сверка очереди отправки'}).click();
 await dialog.getByText('Зарезервированные отчёты требуют решения владельца.').waitFor();
 const text=await dialog.innerText();
 check('reservation details are shown in Russian',/Отчёт 11111111/.test(text)&&/Попытка: 66666666/.test(text)&&/резервирований: 2/.test(text));
 check('age and lease state are explicit',text.includes('Возраст резервирования: 5400 с')&&text.includes('Резервирование устарело'));
 check('confirm and abandon are offered',await dialog.getByRole('button',{name:'Подтвердить отправку'}).count()===1&&await dialog.getByRole('button',{name:'Закрыть как неопределённую, без повтора'}).count()===1);
 check('retry is offered only after the lease',await dialog.getByRole('button',{name:'Разрешить повтор после подтверждений'}).count()===1);
 await dialog.getByRole('button',{name:'Разрешить повтор после подтверждений'}).click();
 await dialog.getByText('Повтор отправки',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Подтвердить и разрешить повтор'}).click();
 check('retry without both confirmations is refused',(await page.locator('#notice').innerText()).includes('Нужны оба подтверждения'));
 check('no decision was sent without confirmations',writes.length===0);
 await dialog.getByLabel('Сообщение отсутствует в чате').check();
 await dialog.getByLabel('Worker мёртв, резервирование не завершится').check();
 await dialog.getByRole('button',{name:'Подтвердить и разрешить повтор'}).click();
 await page.getByText('Отправка подтверждена владельцем.').waitFor();
 check('retry sends both attestations and the attempt id',writes.length===1&&writes[0].decision==='RETRY'&&writes[0].absentFromChat===true&&writes[0].workerDead===true&&writes[0].attemptId===attempt&&writes[0].ownerAttested===true);
 check('no horizontal overflow at mobile width',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 check('no renderer errors or unmocked requests',errors.length===0&&unexpected.length===0);
 console.log(JSON.stringify({passed:count,scope:'actual Chromium UI; intercepted synthetic REST; no production'}));
}finally{await browser.close();}
