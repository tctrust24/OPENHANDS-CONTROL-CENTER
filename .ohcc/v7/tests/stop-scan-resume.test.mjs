import assert from 'node:assert/strict';
import {recoverStopScan,processStopNotice} from '../../../supabase/functions/openhands-control-center/v7/stop-delivery.mjs';
const key={taskId:'a'.repeat(32),stopId:'s'},cutoff='2026-01-01T00:00:00.000Z',notice={task_id:key.taskId,id:key.stopId,detected_at:cutoff};
let cursor=null,revision=0,state=null,pages=[],stored=new Map(),reports=[],sends=0,broken=false,failPersist=false;
const pagesCount=60;
const at=i=>new Date(Date.parse(cutoff)+1000*(2-i)).toISOString();
const io={
 loadScan:async()=>({revision,state:structuredClone(state)}),checkpoint:async()=>cursor,
 fetchCloudPage:async(id,c)=>{const page=c?Number(c):0;pages.push(page);if(broken&&page===10)throw Error('HTTP 503');return {items:Array.from({length:50},(_,j)=>{const i=page*50+j;return {id:'e'+i,timestamp:at(i),conversation_id:key.taskId,content:'answer '+i,error:i===4?'error 4':null}}),next:page+1<pagesCount?String(page+1):''};},
 normalizeEvent:(id,e)=>({taskId:id,id:e.id,at:e.timestamp,text:e.content,error:e.error}),reportAnswer:e=>({text:e.content+' full tail'}),
 persistScanPage:async(k,events,old,next,r,candidate)=>{assert.deepEqual(k,key);assert.equal(r,revision);assert.equal(old,cursor);if(failPersist)throw Error('transaction rollback');for(const e of events){if(stored.has(e.id))assert.deepEqual(stored.get(e.id),e);stored.set(e.id,e)}cursor=next;revision++;state=structuredClone(candidate);},
 countObserved:async()=>[...stored.values()].filter(e=>Date.parse(e.at)<=Date.parse(cutoff)).length,
 findReport:async()=>reports[0]??null,buildReport:async(n,events,count)=>{assert.equal(count,2998);assert.equal(events[0].id,'e2');assert.equal(events[0].reportAnswer.text,'answer 2 full tail');assert.equal(events[1].id,'e4');return {count,latest:events[0].id}},
 ensureReport:async(k,report)=>{reports.push({delivery:'PENDING',report})},claimPending:async()=>{if(reports[0]?.delivery!=='PENDING')return null;reports[0].delivery='SENDING';return {report:reports[0].report,attempt_id:'attempt'}},send:async()=>{sends++;return {ok:true}},mark:async(k,s)=>{reports[0].delivery=s}
};
let count=0;const check=(n,fn)=>{fn();console.log('PASS',n);count++};
assert.equal(await processStopNotice(notice,io),'INCOMPLETE');check('bounded first scan commits only eight 50-event pages',()=>{assert.equal(revision,8);assert.equal(stored.size,400);assert.equal(state.next,'8');assert.equal(sends,0);assert.equal(reports.length,0)});
broken=true;await assert.rejects(processStopNotice(notice,io),/503/);check('failure resumes from committed cursor without resetting to page one',()=>{assert.equal(revision,10);assert.equal(state.next,'10');assert.equal(stored.size,500);assert.equal(sends,0)});
broken=false;failPersist=true;await assert.rejects(processStopNotice(notice,io),/rollback/);check('failed transaction advances neither events nor cursor',()=>{assert.equal(revision,10);assert.equal(state.next,'10');assert.equal(stored.size,500)});failPersist=false;
let steps=0;while(!state.done){const x=await processStopNotice(notice,io);steps++;assert.ok(['INCOMPLETE','SENT'].includes(x));assert.ok(steps<12)}
check('3000-event history completes beyond former 2500 cap',()=>{assert.equal(stored.size,3000);assert.equal(revision,60);assert.equal(sends,1);assert.equal(reports[0].report.count,2998);assert.equal(pages.filter(x=>x===0).length,1)});
assert.equal(await processStopNotice(notice,io),'SKIPPED');check('finished scan never sends twice',()=>assert.equal(sends,1));
const badIO={...io,loadScan:async()=>({revision:0,state:null}),fetchCloudPage:async()=>({items:[],next:'x'}),persistScanPage:async()=>{}};
await assert.rejects(recoverStopScan(key,notice,badIO,2),/курсор/);check('repeated provider cursor fails closed',()=>{});
await assert.rejects(recoverStopScan(key,notice,{...badIO,fetchCloudPage:async()=>({items:[{id:'foreign',timestamp:cutoff,conversation_id:'wrong'}]})}),/Чужое событие/);check('foreign event rejected',()=>{});
await assert.rejects(recoverStopScan(key,notice,{...badIO,loadScan:async()=>({revision:0,state:{...state,stopId:'different'}})}),/повреждено/);check('foreign persisted scan rejected',()=>{});
console.log(JSON.stringify({cases:count}));
