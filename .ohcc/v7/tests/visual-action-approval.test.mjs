import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const source=readFileSync('index.html','utf8');
const project={id:'a'.repeat(32),name:'Проект',repository:'tctrust24/Test',branch:'main',execution:'FINISHED',sandbox:'PAUSED'};
async function scenario(mode){
  const b=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
  const p=await b.newPage({viewport:{width:1280,height:900}});
  const sent=[];let policyCalls=0;
  await p.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin==='http://ohcc.test')return r.fulfill({contentType:'text/html',body:source});
    if(u.origin==='https://telegram.org')return r.fulfill({contentType:'application/javascript',body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
    if(u.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
      const body=r.request().postDataJSON();
      if(body.action==='configure_policy'){
        policyCalls++;sent.push({id:body.id,head:body.head,approved:body.approved,locks:body.locksAttested,exclusive:body.exclusiveAttested});
        if(mode==='denied')return r.fulfill({status:401,headers,json:{ok:false,error:'Не авторизовано'}});
        return r.fulfill({status:200,headers,json:{ok:true,message:'Правила сохранены'}});
      }
      let res={ok:true};
      if(body.action==='list')res={ok:true,projects:[project]};
      else if(body.action==='project_overview')res={ok:true,project,head:'c'.repeat(40),writeEnabled:false,policy:{exclusive:true,stopGate:true,generation:3,checkedSha:'c'.repeat(40)}};
      return r.fulfill({status:200,headers,json:res});
    }
    return r.abort();
  });
  await p.goto('http://ohcc.test/?v7preview=1');
  await p.getByText('Синхронизировано с OpenHands').waitFor({timeout:15000});
  await p.locator('[data-page=projects]').click();
  await p.locator('button.project').first().click();
  await p.getByText('Исполнение').first().waitFor({timeout:10000});
  await p.locator('[data-page=action-confirmation]').click();
  await p.getByText('Подтверждение действия',{exact:true}).first().waitFor({timeout:8000});
  const approve=p.getByRole('button',{name:'Подтвердить'});
  const boxes=p.locator('#screen input[type=checkbox]');
  await boxes.nth(0).check();await boxes.nth(1).check();
  const out={mode};
  if(mode==='canceled'){
    await p.getByRole('button',{name:'Отмена'}).click();
    await p.waitForTimeout(400);
    out.calls=policyCalls;out.disabled=await approve.isDisabled();
    await b.close();return out;
  }
  if(mode==='duplicate'){
    await Promise.all([approve.click({force:true}),approve.click({force:true}).catch(()=>{})]);
    await p.waitForTimeout(900);
    out.calls=policyCalls;out.sent=sent;
    await b.close();return out;
  }
  await approve.click({force:true});
  await p.waitForTimeout(900);
  out.calls=policyCalls;out.sent=sent;
  const t=await p.locator('#screen').innerText().catch(()=> '');
  out.accepted=/сохранены|принято/i.test(t);
  out.rejected=/отклонена/i.test(t);
  await b.close();return out;
}
const authorized=await scenario('authorized');
const denied=await scenario('denied');
const canceled=await scenario('canceled');
const duplicate=await scenario('duplicate');
const ok=authorized.calls===1&&authorized.sent[0].head==='c'.repeat(40)&&authorized.sent[0].approved===true&&authorized.sent[0].locks===true&&authorized.sent[0].exclusive===true
 &&denied.calls===1&&denied.rejected===true
 &&canceled.calls===0&&canceled.disabled===true
 &&duplicate.calls===1;
console.log(JSON.stringify({actionApproval:ok?'PASS':'FAIL',authorized,denied,canceled,duplicate}));
if(!ok)process.exit(1);
