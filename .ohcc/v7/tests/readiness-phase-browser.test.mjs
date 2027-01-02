import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {readiness} from "../../../supabase/functions/openhands-control-center/v7/readiness.mjs";
import {projectCatalog} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=await readFile(new URL('../../../index.html',import.meta.url),'utf8');
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[],unexpected=[],writes=[];
const repo='tctrust24/Test',key=repo.toLowerCase(),id='a'.repeat(32),archive='b'.repeat(32);
const sessions=[{id,repository:repo,branch:'main',execution:'FINISHED',sandbox:'PAUSED'},{id:archive,repository:repo,branch:'old',execution:'ARCHIVED',sandbox:'ARCHIVED',archived:true}];
let saved={taskId:id,priority:100};
const head="a".repeat(40),hash="b".repeat(64),digest="c".repeat(64);
const plan=[{id:"F1",phase:"Разработка",stage:"Сборка",kind:"function"},{id:"F2",phase:"Проверка",stage:"Сборка",kind:"functional"},{id:"F3",stage:"Старая задача",kind:"visual"}];
const proof=[{id:"F1",commit:head,status:"PASS",digest,path:"proof"},{id:"F2",commit:head,status:"FAIL",digest,path:"proof"}];
const snap=readiness(plan,proof,head,null,{planApproved:true,planHash:hash,owner:"owner",reviews:[{...proof[0],reviewer:"owner",planHash:hash,independent:true}]});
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
  if(body.action==='list'){headers['x-ohcc-v7-catalog']='1';headers['access-control-expose-headers']='x-ohcc-v7-catalog';result={ok:true,projects:[],next:null};}
  else if(body.action==='self_test') result={ok:true,version:'synthetic',checks:{}};
  else if(body.action==='v7_catalog'){
   const catalog=projectCatalog(sessions,saved?{[key]:{id:saved.taskId,branch:'main'}}:{});
   catalog.projects[0].priority=saved?.priority??null;
   result={ok:true,...catalog};
  }else if(body.action==='v7_readiness'){result={ok:true,...snap,build:head,planHash:hash,planURL:'https://example.invalid/plan',history:[]};}else if(body.action==='v7_catalog_select'){
   writes.push(body);saved=body;result={ok:true,message:'Выбор сохранён. Поручение не отправлено.'};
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
 await page.locator('[data-page=projects]').click();await page.getByRole('button',{name:'Единый каталог v7',exact:true}).click();
 const dialog=page.locator('#modal');
 await dialog.getByText('Единый каталог v7',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Готовность выбранного проекта'}).click();
 await dialog.getByText('Готовность проекта',{exact:true}).waitFor();
 check('phase grouping visible',await dialog.getByRole('heading',{name:'Разработка',exact:true}).count()===1&&await dialog.getByRole('heading',{name:'Проверка',exact:true}).count()===1);
 check('unknown phase not guessed',await dialog.getByText('Фаза не указана в плане',{exact:true}).count()===1);
 const filter=dialog.getByLabel('Фильтр задач');
 check('all three tasks visible',await dialog.getByText('F1 · PASS',{exact:true}).count()===1&&await dialog.getByText('F2 · FAIL',{exact:true}).count()===1&&await dialog.getByText('F3 · OPEN',{exact:true}).count()===1);
 await filter.selectOption('REMAINING');
 check('remaining includes FAIL and OPEN, excludes PASS',await dialog.getByText('F1 · PASS',{exact:true}).count()===0&&await dialog.getByText('F2 · FAIL',{exact:true}).count()===1&&await dialog.getByText('F3 · OPEN',{exact:true}).count()===1);
 await filter.selectOption('PASS');
 check('accepted filter',await dialog.getByText('F1 · PASS',{exact:true}).count()===1&&await dialog.getByText('F2 · FAIL',{exact:true}).count()===0);
 await filter.selectOption('FAIL');
 check('failed filter',await dialog.getByText('F2 · FAIL',{exact:true}).count()===1&&await dialog.getByText('F3 · OPEN',{exact:true}).count()===0);
 check('mobile dialog has no horizontal overflow',await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth));
 check('no page errors, writes or escaped requests',errors.length===0&&unexpected.length===0&&writes.length===0);
 console.log(JSON.stringify({passed:count,scope:'actual Chromium UI; intercepted synthetic Telegram and REST; no production'}));
}finally{await browser.close();}
