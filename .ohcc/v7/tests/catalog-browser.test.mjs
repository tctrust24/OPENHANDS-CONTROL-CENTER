import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {projectCatalog} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=await readFile(new URL('../../../index.html',import.meta.url),'utf8');
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[],unexpected=[],writes=[];
const repo='tctrust24/Test',key=repo.toLowerCase(),id='a'.repeat(32),archive='b'.repeat(32);
const peer='c'.repeat(32);
const sessions=[{id,repository:repo,branch:'main',execution:'FINISHED',sandbox:'PAUSED',model:'model-a'},{id:peer,repository:repo,branch:'main',execution:'FINISHED',sandbox:'PAUSED',model:'model-b'},{id:archive,repository:repo,branch:'old',execution:'ARCHIVED',sandbox:'ARCHIVED',archived:true}];
let saved=null,featureEnabled=true;
page.on('pageerror',e=>errors.push(e.message));
page.on('dialog',d=>d.accept());
await page.route('**/*',async r=>{
 const url=new URL(r.request().url());
 if(url.origin==='http://ohcc.test'){return r.fulfill({contentType:'text/html',body:source});}
 if(url.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
 if(url.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
  const body=r.request().postDataJSON();let result;
  if(body.action==='list'){result={ok:true,projects:[],next:null};headers['access-control-expose-headers']='X-OHCC-V7-Catalog';headers['x-ohcc-v7-catalog']=featureEnabled?'1':'0';}
  else if(body.action==='self_test') result={ok:true,version:'synthetic',checks:{}};
  else if(body.action==='v7_catalog'){
   const catalog=projectCatalog(sessions,saved?{[key]:{id:saved.taskId,branch:'main'}}:{});
   catalog.projects[0].priority=saved?.priority??null;
   result={ok:true,...catalog};
  }else if(body.action==='v7_catalog_select'){
   writes.push(body);saved=body;result={ok:true,message:'Выбор сохранён. Поручение не отправлено.'};
  }else{unexpected.push(body.action);result={ok:false,error:'Unexpected test request'};}
  return r.fulfill({status:200,headers,json:result});
 }
 unexpected.push(url.hostname);return r.abort();
});
let count=0;const check=(name,ok)=>{assert.ok(ok,name);console.log('PASS',name);count++;};
try{
 await page.goto('http://ohcc.test/');
 await page.getByText('Синхронизировано с OpenHands').waitFor();
 await page.locator('[data-page=projects]').click();
 await page.getByRole('button',{name:'Единый каталог v7'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByText('Единый каталог v7',{exact:true}).waitFor();
 const primary=dialog.getByLabel('Основной разработчик'),priority=dialog.getByLabel('Приоритет');
 check('archived option visible but disabled',await primary.locator('option[value="'+archive+'"]').isDisabled());
 check('default primary unselected',await primary.inputValue()==='');
 check('100 priority choices',await priority.locator('option').count()===100);
 check('model conflict shown to the owner',await dialog.getByText('Разные модели в проекте: требуется сверка владельцем').count()===1);
 check('both models listed',await dialog.getByText('Модель: model-a, model-b',{exact:false}).count()>=1);
 await primary.selectOption(id);await priority.selectOption('100');
 await dialog.getByRole('button',{name:'Сохранить выбор'}).click();
 await page.getByText('Выбор сохранён. Поручение не отправлено.').waitFor();
 check('exact approved synthetic selection',writes.length===1&&writes[0].taskId===id&&writes[0].priority===100&&writes[0].approved===true);
 await page.getByRole('button',{name:'Единый каталог v7'}).click();
 await dialog.getByText('Единый каталог v7',{exact:true}).waitFor();
 check('saved primary and priority displayed',await primary.inputValue()===id&&await priority.inputValue()==='100');
 check('no horizontal overflow at mobile width',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 check('no renderer errors or unmocked requests',errors.length===0&&unexpected.length===0);
 await dialog.getByRole('button',{name:'Закрыть'}).click();
 featureEnabled=false;
 await page.goto('http://ohcc.test/?v7preview=1');
 await page.getByText('Синхронизировано с OpenHands').waitFor();
 await page.locator('[data-page=projects]').click();
 check('server-disabled catalog cannot be exposed by preview query',await page.getByRole('button',{name:'Единый каталог v7'}).count()===0);
 console.log(JSON.stringify({passed:count,scope:'actual Chromium UI; intercepted synthetic Telegram and REST; no production'}));
}finally{await browser.close();}
