import assert from 'node:assert/strict';
import {journalEntry, classifyError, analyzerQuota, recommendation} from '../../../supabase/functions/openhands-control-center/v7/diagnostics.mjs';
let n=0;
function check(name,fn){fn();n++;console.log('PASS', name);}
check('owner-401',()=>assert.equal(journalEntry({source:'owner',status:401,message:'owner signature invalid'}).code,'AUTH_OWNER'));
check('owner-403',()=>assert.equal(classifyError(403,'denied',' OWNER '),'AUTH_OWNER'));
check('owner-origin-not-guessed',()=>assert.equal(classifyError(401,'owner signature invalid','openhands'),'AUTH_MODEL'));
check('github-401',()=>assert.equal(journalEntry({source:'github',status:401,message:'bad credentials'}).code,'GITHUB'));
check('telegram-500',()=>assert.equal(journalEntry({source:'telegram',status:500,message:'server error'}).code,'TELEGRAM'));
check('legacy-model-401',()=>assert.equal(classifyError(401,'invalid api key'),'AUTH_MODEL'));
check('strict-confirmation',()=>{for(const value of ['false','true',1,0,{},[],null,undefined])assert.equal(analyzerQuota({confirmed:value}).allowed,false);});
check('strict-paid-flag',()=>{for(const value of ['false','true',1,0,{},[],null,true])assert.equal(analyzerQuota({confirmed:true,paid:value}).allowed,false);});
check('true-free-confirmation',()=>assert.equal(analyzerQuota({confirmed:true,paid:false}).allowed,true));
check('redact-stage',()=>assert.ok(!journalEntry({stage:'token: synthetic-secret',message:'test'}).stage.includes('synthetic-secret')));
check('redact-source',()=>assert.ok(!journalEntry({source:'token: synthetic-secret',message:'test'}).source.includes('synthetic-secret')));
check('bounded-labels',()=>{const r=journalEntry({stage:'x'.repeat(100),source:'x'.repeat(100),message:'x'.repeat(1000)});assert.equal(r.stage.length,40);assert.equal(r.source.length,40);assert.equal(r.message.length,500);});
console.log(JSON.stringify({passed:n}));
