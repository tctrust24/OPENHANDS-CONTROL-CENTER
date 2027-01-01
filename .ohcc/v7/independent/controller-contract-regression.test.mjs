import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const controller=await import(process.env.OHCC_CONTROLLER_FILE ? pathToFileURL(process.env.OHCC_CONTROLLER_FILE).href : '../../../supabase/functions/openhands-control-center/v7/controller.mjs');
const {nextTransition,repeatGuard,authority}=controller;
const ledger=JSON.parse(readFileSync(process.env.OHCC_LEDGER_FILE || new URL('../acceptance.json',import.meta.url))).criteria;
assert.equal(ledger.length,109);
assert.equal(new Set(ledger.map(x=>x.id)).size,109);
// Synthetic in-memory state only. No real STOP-GATE mutation, dispatch, or network.
const matrix=ledger.map(c=>({...c,status:'PASS'}));
const head='f'.repeat(40);
const b={phase:'P01',matrix,head,stopGate:false,planApproved:true,acceptanceSource:'OWNER'};
const c={phase:'P06',head,tool:'test',criteria:['I09','I08'],eventId:'2'};
const h={...c,eventId:'1',status:'PASS',rc:0};
const fail={...h,status:'FAIL',rc:1};
const cases=[
 ['RC18 blocks',()=>nextTransition({...b,stopGate:true}).code,'STOP_GATE'],
 ['RUNNING blocks',()=>nextTransition({...b,running:['RUNNING']}).code,'RUNNING_DUPLICATE_FORBIDDEN'],
 ['unknown phase',()=>nextTransition({...b,phase:'P99'}).code,'PHASE_UNKNOWN'],
 ['open phase blocks',()=>nextTransition({...b,matrix:matrix.map(x=>x.id==='A01'?{...x,status:'OPEN'}:x)}).code,'CRITERIA_OPEN'],
 ['failed phase blocks',()=>nextTransition({...b,matrix:matrix.map(x=>x.id==='A01'?{...x,status:'FAIL'}:x)}).code,'CRITERIA_FAILED'],
 ['manual owner required',()=>nextTransition({...b,acceptanceSource:'DEVELOPER'}).code,'MANUAL_REQUIRES_OWNER'],
 ['auto owner required',()=>nextTransition({...b,mode:'AUTO',acceptanceSource:'DEVELOPER'}).code,'AUTO_REQUIRES_OWNER_ACCEPTANCE'],
 ['manual replay',()=>nextTransition({...b,lastAdvance:{phase:'P01',head}}).code,'ALREADY_ADVANCED'],
 ['auto replay',()=>nextTransition({...b,mode:'AUTO',lastAdvance:{phase:'P01',head}}).code,'ALREADY_ADVANCED'],
 ['final phase holds',()=>nextTransition({...b,phase:'P09'}).code,'FINAL_PHASE'],
 ['authority denies production',()=>authority({mode:'AUTO',stopGate:true,planApproved:true}).canWriteProduction,false],
 ['authority denies launch',()=>authority({mode:'AUTO',stopGate:true,planApproved:true}).canLaunch,false],
 ['matching PASS',()=>repeatGuard([h],c).skip,true],
 ['changed HEAD',()=>repeatGuard([h],{...c,head:'a'.repeat(40)}).skip,false],
 ['changed tool',()=>repeatGuard([h],{...c,tool:'other'}).skip,false],
 ['changed criteria',()=>repeatGuard([h],{...c,criteria:['I09']}).skip,false],
 ['criteria permutation',()=>repeatGuard([h],{...c,criteria:['I08','I09']}).skip,true],
 ['FAIL only',()=>repeatGuard([fail],c).skip,false],
 ['later FAIL',()=>repeatGuard([h,fail],c).skip,false],
 ['rc nonzero',()=>repeatGuard([{...h,rc:1}],c).skip,false],
 ['malformed history item',()=>repeatGuard([null],c).skip,false],
 ['null candidate',()=>repeatGuard([h],null).skip,false],
 ['incomplete matrix cannot advance',()=>nextTransition({...b,matrix:[matrix[0]]}).action==='ADVANCE',false],
 ['duplicate matrix cannot advance',()=>nextTransition({...b,matrix:[...matrix,matrix[0]]}).action==='ADVANCE',false]
];
let pass=0;
for(const [name,fn,expected] of cases){
 try{const actual=fn();const ok=actual===expected;pass+=Number(ok);console.log(JSON.stringify({name,actual,expected,ok}));}
 catch(error){console.log(JSON.stringify({name,error:error.message,ok:false}));}
}
console.log(`PASS ${pass}/${cases.length}`);
if(pass!==cases.length)process.exitCode=1;
