import assert from 'node:assert/strict';
import {projectCatalog} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
import {deliverReport} from '../../../supabase/functions/openhands-control-center/v7/history.mjs';
import {monitorStopped} from '../../../supabase/functions/openhands-control-center/v7/monitor.mjs';
import {processStopNotice} from '../../../supabase/functions/openhands-control-center/v7/stop-delivery.mjs';
const base={id:'a',repository:'owner/repo',branch:'dev',execution:'RUNNING',sandbox:'RUNNING'};
const tests=[]; let fails=0;
async function test(name,fn){try{await fn();tests.push(name);console.log('PASS',name)}catch(e){fails++;console.log('FAIL',name,e.message)}}
for(const execution of ['WAITING_FOR_CONFIRMATION','AWAITING_CONFIRMATION'])await test('catalog counts '+execution+' as active',()=>{const p=projectCatalog([base,{...base,id:'b',execution}]).projects[0];assert.equal(p.conflictingActive,true);assert.deepEqual(p.activeIds,['a','b'])});
await test('finished task with running sandbox stays historical',()=>assert.deepEqual(projectCatalog([{...base,execution:'FINISHED'}]).projects[0].activeIds,[]));
await test('archived waiting task is excluded',()=>assert.deepEqual(projectCatalog([{...base,execution:'WAITING_FOR_CONFIRMATION',archived:true}]).projects[0].activeIds,[]));
const raw='HTTP upstream password: synthetic-short-secret';
const safe=x=>{assert.equal(typeof x,'string');assert.ok(!x.includes('synthetic-short-secret'));assert.ok(x.includes('[секрет скрыт]'));};
await test('delivery error protects credentials before persistence',async()=>{let detail;const state=await deliverReport('k',{claimPending:async()=>({report:{},attempt_id:'a'}),send:async()=>{throw Error(raw)},mark:async(k,s,a,d)=>{detail=d;assert.equal(s,'UNCERTAIN')}});assert.equal(state,'UNCERTAIN');safe(detail)});
await test('monitor fallback report protects upstream error',async()=>{let saved;await monitorStopped({id:'a',execution:'FINISHED'},{checkpoint:async()=>null,fetchPage:async()=>({events:[],checkpoint:'end'}),persistPage:async()=>{},pendingStops:async()=>[{id:'s',taskId:'a'}],buildReport:async()=>{throw Error(raw)},ensureReport:async(t,s,r)=>{saved=r},pendingReports:async()=>[]});safe(saved.error);assert.equal(saved.verification.state,'UNVERIFIED')});
await test('durable event fallback protects upstream error',async()=>{let row=null;await processStopNotice({id:'s',task_id:'a',detected_at:'2026-01-01T00:00:00Z'},{findReport:async()=>row,checkpoint:async()=>null,fetchCloudPage:async()=>({items:[],next:''}),persistPage:async()=>{},buildReport:async()=>{throw Error(raw)},ensureReport:async(k,r)=>{row={report:r,delivery:'SENDING'}}});safe(row.report.error);assert.equal(row.report.verification.state,'UNVERIFIED')});
console.log(JSON.stringify({pass:tests.length,fail:fails}));if(fails)process.exitCode=1;
