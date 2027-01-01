// Real Chromium, isolated HTTP fixtures. Each case closes its page even on failure.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
const CANDIDATES=[process.env.OHCC_PLAYWRIGHT_ROOT,process.env.NODE_PATH,'/workspace/.ohcc-env/nodeqa/node_modules','/workspace/.ohcc-tools/nodeqa/node_modules',`${process.env.HOME}/.npm/_npx`].filter(Boolean);
const resolvePlaywright=()=>{for(const base of CANDIDATES){for(const root of base.split(':').filter(Boolean)){const dir=root.endsWith('playwright')?root:`${root}/playwright`;if(existsSync(dir))return createRequire(`${root.replace(/\/playwright$/,'')}/index.js`)('playwright');}}return createRequire(import.meta.url)('playwright');};
const {chromium}=resolvePlaywright();
const src=await readFile(new URL('../../../index.html',import.meta.url),'utf8');
const id='a'.repeat(32),proj={id,name:'Проект журнал',repository:'tctrust24/Test',branch:'main',execution:'FINISHED',sandbox:'PAUSED'};
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
const entry={eventId:'e1',occurredAt:'2026-12-29T10:00:00Z',source:'github',journalEntry:{code:'GITHUB',kind:'Ошибка GitHub',message:'Сборка остановлена',action:'Проверить подключение GitHub'}};
const response=(entries=[],next=null)=>({ok:true,projectId:id,readOnly:true,sources:entries.length?['github']:[],entries,next});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox'],timeout:15000});
let failed=0;const results=[];
async function run(name,fixture,fn,selected=true){
 let page;
 try{
  page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const journalRequests=[];
  await page.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url());
   if(u.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:src});
   if(u.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
   if(u.hostname!=='ebhvdcncwxymbonwonzh.supabase.co')return r.abort();
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
   const body=req.postDataJSON();
   let data;
   if(body.action==='list')data={ok:true,projects:[proj],next:null};
   else if(body.action==='project_overview')data={ok:true,project:proj,head:'c'.repeat(40),writeEnabled:false,policy:{exclusive:true,stopGate:true}};
   else if(body.action==='self_test')data={ok:true,version:'t',checks:{database:{ok:true}}};
   else if(body.action==='v7_journal'){journalRequests.push(body);const out=fixture(body);return r.fulfill({status:out.status??200,headers:cors,json:out.body});}
   else data={ok:true};
   return r.fulfill({status:200,headers:cors,json:data});
  });
  await page.goto('http://ohcc.test/?v7preview=1'+(selected?'&project='+id:''),{timeout:10000});
  if(selected)await page.getByText('Запись отключена серверной настройкой',{exact:true}).waitFor();
  else await page.getByText('Синхронизировано с OpenHands',{exact:true}).waitFor();
  await page.locator('[data-page=diagnostics]').click();
  await page.getByText('Версия: t',{exact:true}).waitFor();
  await fn(page,journalRequests);
  assert.deepEqual(errors,[]);
  results.push(name);console.log('PASS',name);
 }catch(e){failed++;console.error('FAIL',name,e.message);}
 finally{if(page)await page.close().catch(()=>{});}
}
try{
 await run('journal renders actual schema',()=>({body:response([entry])}),async p=>{
  await p.getByRole('button',{name:'Журнал событий проекта'}).click();
  await p.locator('#modal').getByText(entry.journalEntry.message,{exact:true}).waitFor();
  const t=await p.locator('#modal-content').innerText();assert.match(t,/Только чтение/);assert.match(t,/GITHUB/);assert.match(t,/Проверить подключение GitHub/);
 });
 await run('journal refusal',()=>({status:403,body:{ok:false,error:'Доступ запрещён'}}),async p=>{
  await p.getByRole('button',{name:'Журнал событий проекта'}).click();await p.locator('#notice').getByText('Доступ запрещён',{exact:true}).waitFor();
  assert.equal(await p.locator('#modal').isVisible(),false);
 });
 await run('journal empty and real pagination',b=>({body:b.offset===0?response([],20):response([entry])}),async(p,requests)=>{
  await p.getByRole('button',{name:'Журнал событий проекта'}).click();await p.getByText('Записей нет',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Следующая страница'}).click();await p.getByText(entry.journalEntry.message,{exact:true}).waitFor();
  await p.getByRole('button',{name:'Предыдущая страница'}).click();await p.getByText('Записей нет',{exact:true}).waitFor();
  assert.deepEqual(requests.map(x=>[x.id,x.offset,x.limit]),[[id,0,20],[id,20,20],[id,0,20]]);
 });
 await run('wrong project refused',()=>({body:{...response([entry]),projectId:'b'.repeat(32)}}),async p=>{
  await p.getByRole('button',{name:'Журнал событий проекта'}).click();await p.locator('#notice').getByText('Некорректный ответ журнала',{exact:true}).waitFor();
  assert.equal(await p.locator('#modal').isVisible(),false);
 });
 await run('explicit project selection',()=>{throw Error('journal called before project selected');},async(p,requests)=>{
  await p.getByRole('button',{name:'Выбрать проект для журнала'}).click();await p.getByText('Группировка по репозиториям. Среды без привязки отображаются отдельно.',{exact:true}).waitFor();
  assert.equal(requests.length,0);
 },false);
}finally{await browser.close();}
console.log(JSON.stringify({passed:results.length,failed,results}));
if(failed)process.exitCode=1;
