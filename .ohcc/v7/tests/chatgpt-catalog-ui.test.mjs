import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
// Execute inline application logic with a minimal DOM double. This is not a
// browser, screenshot, layout or visual acceptance test.
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8');
const src=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const source=src.slice(0,src.lastIndexOf('render();if(tg?.initData)'));
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.textContent='';this.classList={toggle(){}};this.style={};}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=[...nodes]}
 setAttribute(){}
 get text(){return this.textContent+this.children.map(n=>n.text??String(n)).join(' ')}
}
const fixture={id:'a'.repeat(32),name:'Example',repository:'owner/example',branch:'dev',execution:'FINISHED',sandbox:'RUNNING'};
const nav=['home','projects','reports','commands','settings','builds','diagnostics','defects','action-confirmation'].map(page=>Object.assign(new Element('button'),{dataset:{page}}));
function setup(auth=true){
 const elements=new Map();const get=k=>{if(!elements.has(k))elements.set(k,new Element());return elements.get(k)};
 const queue=[];const calls=[];const tg=auth?{initData:'synthetic',ready(){},expand(){}}:undefined;
 const ctx=vm.createContext({window:{Telegram:{WebApp:tg},addEventListener(){}},document:{querySelector:get,querySelectorAll:()=>nav,createElement:t=>new Element(t)},URLSearchParams,location:{search:''},AbortController,setTimeout,clearTimeout,fetch:async(url,opts)=>{const body=JSON.parse(opts.body);calls.push(body);assert.equal(body.action,'list');const result=queue.shift();if(result instanceof Error)throw result;const flag=result?.v7CatalogEnabled;return Response.json(result,{headers:typeof flag==='boolean'?{'x-ohcc-v7-catalog':flag?'1':'0'}:{}});}});
 vm.runInContext(source,ctx);
 const run=js=>vm.runInContext(js,ctx);
 return {get,queue,calls,run,screen:()=>get('#screen').text,notice:()=>get('#notice').text};
}
let n=0;
async function test(name,fn){await fn();n++;console.log('PASS '+name)}
await test('unauthorized overview does not fabricate zero counts',()=>{const t=setup(false);t.run('render()');assert.match(t.screen(),/не авторизован/);assert.doesNotMatch(t.screen(),/Репозитории|Работают/);assert.equal(t.calls.length,0);});
await test('unauthorized navigation preserves reason and never claims no projects',()=>{const t=setup(false);t.run('nav("projects")');assert.match(t.screen(),/не авторизован/);assert.match(t.notice(),/не авторизован/);assert.doesNotMatch(t.screen(),/Нет подходящих проектов/);assert.equal(t.calls.length,0);});
await test('real empty catalog is distinguished from unavailable catalog',async()=>{const t=setup();t.queue.push({ok:true,projects:[],next:null});await t.run('load()');assert.equal(t.run('complete'),true);t.run('nav("projects")');assert.match(t.screen(),/Нет подходящих проектов/);});
await test('all pages loaded before catalog is confirmed',async()=>{const t=setup();t.queue.push({ok:true,projects:[fixture],next:'next'},{ok:true,projects:[{...fixture,id:'b'.repeat(32),name:'Two'}],next:null});await t.run('load()');assert.equal(t.run('all.length'),2);assert.equal(t.run('complete'),true);assert.equal(t.calls.length,2);});
await test('identical overlapping page records deduplicate',async()=>{const t=setup();t.queue.push({ok:true,projects:[fixture],next:'next'},{ok:true,projects:[fixture],next:null});await t.run('load()');assert.equal(t.run('all.length'),1);assert.equal(t.run('complete'),true);});
await test('contradictory duplicate page records fail closed',async()=>{const t=setup();t.queue.push({ok:true,projects:[fixture],next:'next'},{ok:true,projects:[{...fixture,execution:'RUNNING'}],next:null});await t.run('load()');assert.equal(t.run('complete'),false);assert.equal(t.run('all.length'),0);t.run('nav("projects")');assert.match(t.screen(),/Противоречивые данные/);assert.doesNotMatch(t.screen(),/Нет подходящих проектов/);});
await test('malformed response and repeated cursor are not empty-success',async()=>{for(const pages of [[{ok:true,projects:{}}],[{ok:true,projects:[{}]}],[{ok:true,projects:[],next:42}],[{ok:true,projects:[],next:'x'},{ok:true,projects:[],next:'x'}]]){const t=setup();t.queue.push(...pages);await t.run('load()');assert.equal(t.run('complete'),false);assert.ok(t.run('loadError'));}});
await test('failed refresh removes stale metrics and selected launch target',async()=>{const t=setup();t.queue.push({ok:true,projects:[fixture],next:null});await t.run('load()');t.run('selected=all[0].id');t.queue.push(new Error('Fixture offline'));await t.run('load()');assert.equal(t.run('selected'),null);assert.equal(t.run('all.length'),0);assert.equal(t.run('complete'),false);assert.doesNotMatch(t.screen(),/Работают|Требуют внимания/);assert.match(t.screen(),/Fixture offline/);});
await test('active execution is never hidden by paused sandbox',()=>{const t=setup();assert.equal(t.run('status({execution:"RUNNING",sandbox:"PAUSED"})'),'RUNNING');assert.equal(t.run('status({execution:"WAITING_FOR_CONFIRMATION",sandbox:"PAUSED"})'),'WAITING_FOR_CONFIRMATION');assert.equal(t.run('status({execution:"FINISHED",sandbox:"PAUSED"})'),'PAUSED');});
await test('registered catalog link is enabled by server without preview query',async()=>{const t=setup();t.queue.push({ok:true,projects:[fixture],next:null,v7CatalogEnabled:true});await t.run('load()');t.run('nav("projects")');assert.match(t.screen(),/Единый каталог v7/);});
await test('disabled server catalog is never offered by preview query',async()=>{const t=setup();t.queue.push({ok:true,projects:[fixture],next:null,v7CatalogEnabled:false});await t.run('load()');t.run('nav("projects")');assert.doesNotMatch(t.screen(),/Единый каталог v7/);});
console.log(JSON.stringify({cases:n,scope:'inline JavaScript + DOM double, no browser/visual acceptance'}));
