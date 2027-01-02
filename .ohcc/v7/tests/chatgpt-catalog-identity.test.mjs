import assert from 'node:assert/strict';
import {projectCatalog,verifyProjectIdentity} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
const a={id:'a',repository:'owner/repo',branch:'dev',execution:'FINISHED',sandbox:'STOPPED',developer:'alice'};
const catalog=(...s)=>projectCatalog(s);
const selected=(c,id,d='alice')=>verifyProjectIdentity(c,'owner/repo',d,{selectedId:id,repository:'owner/repo',branch:'dev'});
const cases=[
  ['sandbox RUNNING counts despite terminal execution',()=>assert.deepEqual(catalog({...a,sandbox:'RUNNING'}).projects[0].activeIds,['a'])],
  ['sandbox waiting counts as active',()=>assert.deepEqual(catalog({...a,sandbox:'AWAITING_CONFIRMATION'}).projects[0].activeIds,['a'])],
  ['archived running session is excluded',()=>assert.deepEqual(catalog({...a,sandbox:'RUNNING',archived:true}).projects[0].activeIds,[])],
  ['finished stopped session is not active',()=>assert.deepEqual(catalog(a).projects[0].activeIds,[])],
  ['selected missing developer cannot inherit sibling identity',()=>assert.throws(()=>selected(catalog(a,{...a,id:'b',developer:null}),'b'),/не подтверждён каталогом/)],
  ['selected developer from explicit matching session',()=>assert.equal(selected(catalog(a,{...a,id:'b',developer:'bob'}),'b','bob').sessionId,'b')],
  ['selected developer mismatch refused despite matching sibling',()=>assert.throws(()=>selected(catalog(a,{...a,id:'b',developer:'bob'}),'b'),/не совпадает/)],
  ['archived developer does not block explicit valid session',()=>assert.equal(selected(catalog(a,{...a,id:'b',developer:'bob',archived:true}),'a').verified,true)],
  ['archived explicit session refused',()=>assert.throws(()=>selected(catalog(a,{...a,id:'b',archived:true}),'b'),/историческая/)],
  ['same-branch duplicate requires explicit selection',()=>assert.throws(()=>verifyProjectIdentity(catalog(a,{...a,id:'b'}),'owner/repo','alice'),/требуется выбор/)],
  ['only non-archived session resolves implicitly',()=>assert.equal(verifyProjectIdentity(catalog(a,{...a,id:'b',developer:'bob',archived:true}),'owner/repo','alice').sessionId,'a')],
];
for(const [name,fn] of cases){fn();console.log('PASS '+name);}
console.log(JSON.stringify({cases:cases.length,failed:0,scope:'pure runtime module, synthetic provider data'}));
