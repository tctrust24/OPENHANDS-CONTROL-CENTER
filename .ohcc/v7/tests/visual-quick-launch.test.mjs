import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=readFileSync('index.html','utf8');
const project={id:'a'.repeat(32),name:'Проект',repository:'tctrust24/Test',branch:'main',execution:'FINISHED',sandbox:'PAUSED'};
const REQ='11111111-2222-4333-8444-555555555555';
async function scenario(mode){
  const b=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
  const p=await b.newPage({viewport:{width:1280,height:900}});
  const launches=[];
  await p.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:source});
    if(u.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
    if(u.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
      const body=r.request().postDataJSON();
      if(body.action==='quick_launch'){
        launches.push({id:body.id,command:body.command,approved:body.approved,requestId:body.requestId,head:body.binding&&body.binding.head});
        if(mode==='denied')return r.fulfill({status:403,headers,json:{ok:false,error:'Нет прав владельца'}});
        if(mode==='running')return r.fulfill({status:409,headers,json:{ok:false,error:'Задача уже выполняется (RUNNING)'}});
        return r.fulfill({status:200,headers,json:{ok:true,message:'Операция зарегистрирована'}});
      }
      let res={ok:true};
      if(body.action==='list')res={ok:true,projects:[project]};
      else if(body.action==='project_overview')res={ok:true,project,head:'c'.repeat(40),writeEnabled:true,policy:{exclusive:true,stopGate:false,generation:3,checkedSha:'c'.repeat(40)}};
      else if(body.action==='quick_preview')res={ok:true,requestId:REQ,project,message:'Поручение готово',binding:{profileName:'free',model:'m',instruction:'Инструкция',restriction:'Ограничения',head:'c'.repeat(40)}};
      return r.fulfill({status:200,headers,json:res});
    }
    return r.abort();
  });
  await p.goto('http://ohcc.test/?v7preview=1');
  await p.getByText('Синхронизировано с OpenHands').waitFor({timeout:15000});
  await p.locator('[data-page=projects]').click();
  await p.locator('button.project').first().click();
  await p.getByText('Исполнение').first().waitFor({timeout:10000});
  const tab=p.getByRole('button',{name:/Контроль|Управление/});
  if(await tab.count())await tab.first().click({force:true});
  await p.getByRole('button',{name:/Запустить \/ продолжить/}).first().click({force:true});
  await p.getByText('Поручение готово').waitFor({timeout:8000});
  const out={mode};
  if(mode==='canceled'){
    await p.getByRole('button',{name:/Отмена/}).first().click({force:true});
    await p.waitForTimeout(600);
    out.launches=launches.length;
    await b.close();return out;
  }
  await p.getByRole('button',{name:/Подтвердить и выполнить/}).first().click({force:true});
  await p.waitForTimeout(900);
  out.launches=launches.length;out.sent=launches;
  const t=await p.locator('body').innerText().catch(()=> '');
  out.errorShown=/Нет прав|уже выполняется|RUNNING/i.test(t);
  out.okShown=/зарегистрирована/i.test(t);
  await b.close();return out;
}
const approved=await scenario('approved');
const denied=await scenario('denied');
const canceled=await scenario('canceled');
const running=await scenario('running');
const ok=approved.launches===1&&approved.sent[0].approved===true&&approved.sent[0].requestId===REQ&&approved.sent[0].command==='continue'&&approved.sent[0].id===project.id&&approved.okShown===true
 &&denied.launches===1&&denied.errorShown===true
 &&canceled.launches===0
 &&running.launches===1&&running.errorShown===true;
console.log(JSON.stringify({quickLaunch:ok?'PASS':'FAIL',approved,denied,canceled,running}));
if(!ok)process.exit(1);
