// Execute the actual journalDialog function with a minimal DOM adapter; not Chromium.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const src=await readFile(new URL('../../../index.html',import.meta.url),'utf8');
const start=src.indexOf('async function journalDialog('),end=src.indexOf('async function loadDiagnostics()',start);
assert(start>=0&&end>start);
const id='a'.repeat(32),entry={occurredAt:'2026-12-29T10:00:00Z',source:'github',journalEntry:{code:'GITHUB',kind:'Ошибка GitHub',message:'Сборка остановлена',action:'Проверить подключение GitHub'}};
const response=(entries=[],next=null)=>({projectId:id,readOnly:true,sources:['github'],entries,next});
function harness(api){
 let nodes=[],messages=[],requests=[];const modal={open:false};
 const node=(...children)=>({children:children.filter(x=>x!=null)});
 const ctx=vm.createContext({selected:id,page:'diagnostics',loadEpoch:1,modal,api:async(action,args)=>{requests.push({action,args});return api(action,args);},working:async fn=>fn(),heading:node,caption:node,title:node,date:node,card:node,el:node,btn:(label,callback)=>({label,callback}),closeModal:()=>{modal.open=false;},modalShow:(...children)=>{modal.open=true;nodes=children;},msg:(...args)=>messages.push(args)});
 vm.runInContext(src.slice(start,end),ctx);
 const flat=()=>JSON.stringify(nodes),buttons=()=>nodes.filter(n=>n.label);
 return {ctx,modal,requests,messages,flat,buttons,call:(offset=0)=>ctx.journalDialog(id,offset)};
}
let n=0;async function check(name,fn){await fn();n++;console.log('PASS',name);}
await check('actual message code and recommendation',async()=>{const h=harness(()=>response([entry]));await h.call();assert.match(h.flat(),/Сборка остановлена/);assert.match(h.flat(),/GITHUB/);assert.match(h.flat(),/Проверить подключение GitHub/);});
await check('empty page with next',async()=>{const h=harness(()=>response([],20));await h.call();assert.match(h.flat(),/Записей нет/);assert(h.buttons().some(b=>b.label==='Следующая страница'));});
await check('previous page request',async()=>{const h=harness(()=>response([entry]));await h.call(20);await h.buttons().find(b=>b.label==='Предыдущая страница').callback();assert.equal(h.requests[1].args.offset,0);});
await check('next page request',async()=>{const h=harness((_,a)=>response([entry],a.offset?null:20));await h.call();await h.buttons().find(b=>b.label==='Следующая страница').callback();assert.equal(h.requests[1].args.offset,20);});
await check('authorization failure visibly reported',async()=>{const h=harness(()=>{throw Error('Доступ запрещён')});await h.call();assert.equal(h.modal.open,false);assert.equal(h.messages.at(-1)[0],'Доступ запрещён');});
await check('pagination failure in modal',async()=>{let calls=0;const h=harness(()=>{if(++calls===1)return response([entry],20);throw Error('Сбой страницы')});await h.call();await h.call(20);assert.match(h.flat(),/Сбой страницы/);assert(h.buttons().some(b=>b.label==='Повторить чтение'));});
await check('wrong project fail closed',async()=>{const h=harness(()=>({...response([entry]),projectId:'b'.repeat(32)}));await h.call();assert.equal(h.modal.open,false);assert.equal(h.messages.at(-1)[0],'Некорректный ответ журнала');});
await check('invalid next fail closed',async()=>{const h=harness(()=>response([entry],999));await h.call();assert.equal(h.modal.open,false);});
await check('legacy record cannot be silently blank',async()=>{const h=harness(()=>response([{journalEntry:{text:'legacy'}}]));await h.call();assert.equal(h.modal.open,false);assert.equal(h.messages.at(-1)[0],'Некорректная запись журнала');});
await check('stale response cannot open modal after navigation',async()=>{let complete;const h=harness(()=>new Promise(r=>complete=r));const p=h.call();h.ctx.loadEpoch++;h.ctx.page='projects';complete(response([entry]));await p;assert.equal(h.modal.open,false);});
await check('unselected project performs no IO',async()=>{const h=harness(()=>response([entry]));h.ctx.selected=null;await h.call();assert.equal(h.requests.length,0);});
console.log(JSON.stringify({passed:n,scope:'actual journalDialog function; minimal DOM adapter, not Chromium'}));
