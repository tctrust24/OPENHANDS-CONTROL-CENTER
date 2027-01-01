import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {makeLoopbackFetch} from './loopback-fetch.mjs';
let received = [];
const server = createServer(async (req,res)=>{
  let data=''; for await (const chunk of req) data+=chunk;
  received.push({method:req.method,url:req.url,headers:req.headers,body:data});
  if (req.url === '/redirect') {res.writeHead(302,{location:'https://example.invalid/blocked'});res.end();return}
  res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');
});
server.listen(0,'127.0.0.1'); await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const target='https://test-db.invalid';
const adapter=makeLoopbackFetch({nativeFetch:fetch.bind(globalThis),targetOrigin:target,dbOrigin:root,handlerOrigin:root});
let count=0; const test=async(name,fn)=>{await fn();++count;console.log('PASS',name)};
try{
 await test('URL GET retains path and query',async()=>{assert.equal((await adapter(new URL(target+'/rest/v1/items?select=a&order=asc'))).status,200);assert.equal(received.at(-1).url,'/items?select=a&order=asc')});
 await test('string POST retains method headers and body',async()=>{await adapter(target+'/rest/v1/items',{method:'POST',headers:{authorization:'Bearer synthetic-only','content-type':'application/json'},body:'{"name":"test"}'});assert.equal(received.at(-1).method,'POST');assert.equal(received.at(-1).headers.authorization,'Bearer synthetic-only');assert.equal(received.at(-1).body,'{"name":"test"}')});
 await test('Request POST retains method headers body',async()=>{await adapter(new Request(target+'/rest/v1/items',{method:'POST',headers:{prefer:'return=representation'},body:'record'}));assert.equal(received.at(-1).method,'POST');assert.equal(received.at(-1).headers.prefer,'return=representation');assert.equal(received.at(-1).body,'record')});
 await test('local handler route allowed',async()=>{await adapter(root+'/health');assert.equal(received.at(-1).url,'/health')});
 await test('external origins and deceptive subdomain blocked',async()=>{let before=received.length;for(const url of ['https://example.invalid/','https://test-db.invalid.evil.invalid/rest/v1/items',target+'/functions/v1/anything'])await assert.rejects(adapter(url),/BLOCKED_EXTERNAL/);assert.equal(received.length,before)});
 await test('redirect to external destination refused',async()=>{await assert.rejects(adapter(target+'/rest/v1/redirect'));assert.equal(received.at(-1).url,'/redirect')});
 await test('double slash cannot change origin',async()=>{await adapter(target+'/rest/v1//evil.invalid/path');assert.equal(received.at(-1).url,'//evil.invalid/path')});
 await test('aborted requests stay aborted',async()=>{const signal=AbortSignal.abort();await assert.rejects(adapter(target+'/rest/v1/items',{signal}));});
 await test('non-loopback configuration rejected',async()=>{assert.throws(()=>makeLoopbackFetch({nativeFetch:fetch,targetOrigin:target,dbOrigin:'https://example.invalid',handlerOrigin:root}),/INVALID_LOOPBACK/)});
 console.log('TOTAL',count);
}finally{server.closeAllConnections();server.close();}
