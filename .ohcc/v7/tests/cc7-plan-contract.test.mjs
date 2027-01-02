import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateProjectPlan,reportMatchesPlan,readiness,projectStages,stageCriteriaIds} from '../../../supabase/functions/openhands-control-center/v7/readiness.mjs';
const repo='TCTrust24/OPENHANDS-CONTROL-CENTER';
const plan=JSON.parse(await readFile(new URL('../../plan.json',import.meta.url),'utf8'));
const approved=JSON.parse(await readFile(new URL('../acceptance.json',import.meta.url),'utf8'));
const hash='b'.repeat(64),head='a'.repeat(40);
assert.deepEqual(plan.criteria.map(({id,requirement})=>({id,requirement})),approved.criteria.map(({id,requirement})=>({id,requirement})));
assert.equal(validateProjectPlan(repo,plan).length,109);
assert.ok(projectStages(repo,plan.criteria).includes("P09"));
assert.equal(stageCriteriaIds(repo,plan.criteria,"P09").length,109);
assert.equal(stageCriteriaIds(repo,plan.criteria,"P01").length,8);
assert.equal(readiness(validateProjectPlan(repo,plan),[],head,null,{planApproved:true,planHash:hash,owner:'owner',reviews:[]}).total,109);
for(const mutate of [
 p=>p.criteria.pop(),
 p=>p.criteria[0].required=false,
 p=>p.criteria[0].id='UNKNOWN',
 p=>p.criteria[0].id=p.criteria[1].id,
 p=>p.criteria[0].requirement='Сокращённое требование',
 p=>p.criteria.find(c=>c.id==='C06').kind='function',
 p=>p.criteria[0].stage='SHORT',
 p=>p.version='6.0',
 p=>p.finalIntegrationStage='P08',
]){
 const copy=structuredClone(plan);mutate(copy);assert.throws(()=>validateProjectPlan(repo,copy));
}
assert.equal(validateProjectPlan('owner/another',{schema:'ohcc.plan.v1',criteria:[{id:'one',stage:'one',kind:'function'}]}).length,1);
assert.equal(reportMatchesPlan({plan_hash:hash},hash),true);
assert.equal(reportMatchesPlan({planHash:hash},hash),true);
assert.equal(reportMatchesPlan({plan_hash:hash,planHash:'c'.repeat(64)},hash),false);
assert.equal(reportMatchesPlan({},hash),false);
assert.equal(reportMatchesPlan({plan_hash:'c'.repeat(64)},hash),false);
console.log('PASS full 109 criterion plan, 9 reduction/tamper rejection cases, generic compatibility, exact report binding');
