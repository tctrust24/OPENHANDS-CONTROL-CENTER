import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=readFileSync('index.html','utf8');
const project={id:'a'.repeat(32),name:'Проект',repository:'tctrust24/Test',branch:'main',execution:'FINISHED',sandbox:'PAUSED'};
async function run(mode){
  const b=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
  const p=await b.newPage({viewport:{width:1280,height:900}});
  const actions=[];let policyCalls=0;
  await p.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:source});
    if(u.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
    if(u.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
      const body=r.request().postDataJSON();actions.push(body.action);if(body.action==='configure_policy')policyCalls++;
      if(mode==='unauthorized'&&body.action==='project_overview')return r.fulfill({status:401,headers,json:{ok:false,error:'Не авторизовано'}});
      let res={ok:true};
      if(body.action==='list')res={ok:true,projects:[project]};
      else if(body.action==='project_overview')res={ok:true,project,head:'c'.repeat(40),writeEnabled:false,policy:{exclusive:true,stopGate:true,checkedSha:'c'.repeat(40)}};
      return r.fulfill({status:200,headers,json:res});
    }
    return r.abort();
  });
  await p.goto('http://ohcc.test/?v7preview=1');
  await p.getByText('Синхронизировано с OpenHands').waitFor({timeout:10000});
  await p.locator('[data-page=projects]').click();
  await p.locator('button.project').first().click();
  await p.getByText('Исполнение').first().waitFor({timeout:8000});
  const nav=await p.locator('[data-page=action-confirmation]').count();
  await p.locator('[data-page=action-confirmation]').click();
  await p.getByText('Подтверждение действия',{exact:true}).first().waitFor({timeout:8000});
  const approve=p.getByRole('button',{name:'Подтвердить'});
  const out={mode,nav};
  if(mode==='unauthorized'){
    const t=await p.locator('#screen').innerText();
    out.errorShown=/Не авторизовано|Не авторизован|authoriz/i.test(t);
    out.approveButtons=await approve.count();
    await b.close();return out;
  }
  out.disabledBefore=await approve.isDisabled();
  const boxes=p.locator('#screen input[type=checkbox]');
  out.checkboxes=await boxes.count();
  await boxes.nth(0).check();await boxes.nth(1).check();
  out.enabledAfter=!(await approve.isDisabled());
  const before=policyCalls;
  await approve.click();
  await p.waitForTimeout(700);
  out.singleDispatch=policyCalls===before+1;
  out.dispatchActions=actions.slice(actions.length-(policyCalls-before));
  await p.getByRole('button',{name:'Отмена'}).click();
  out.disabledAfterCancel=await approve.isDisabled();
  out.uncheckedAfterCancel=(await p.locator('#screen input[type=checkbox]:checked').count())===0;
  await b.close();return out;
}
const approve=await run('approve');
const unauth=await run('unauthorized');
const ok=approve.nav===1&&approve.disabledBefore===true&&approve.checkboxes===2&&approve.enabledAfter===true&&approve.singleDispatch===true&&approve.disabledAfterCancel===true&&approve.uncheckedAfterCancel===true&&unauth.errorShown===true&&unauth.approveButtons===0;
console.log(JSON.stringify({actionConfirmation:ok?'PASS':'FAIL',approve,unauth}));
if(!ok)process.exit(1);
