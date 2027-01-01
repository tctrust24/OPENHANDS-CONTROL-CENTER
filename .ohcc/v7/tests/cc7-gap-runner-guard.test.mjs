import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const runner = '.ohcc/v7/tests/cc7-gap-criteria.test.mjs';
function run(only,fetchSource){
  const module='data:text/javascript,'+encodeURIComponent(fetchSource);
  const r=spawnSync(process.execPath,['--import',module,runner],{encoding:'utf8',env:{...process.env,OHCC_ONLY:only,GITHUB_TOKEN:''}});
  assert.equal(r.error,undefined);
  const rows=r.stdout.split('\n').filter(l=>l.startsWith('{'));
  return {code:r.status,summary:rows.length?JSON.parse(rows.at(-1)):null,stdout:r.stdout,stderr:r.stderr};
}
const deny='globalThis.fetch=async()=>{throw Error("UNEXPECTED_NETWORK_CALL")}';
let r=run('F06,C05',deny);assert.equal(r.code,0);assert.equal(r.summary.passed,2);
assert.deepEqual(r.summary.blocked,[]);console.log('PASS offline selection performs no GitHub request');
r=run('TYPO',deny);assert.equal(r.code,2);assert.match(r.stderr,/INVALID_OHCC_ONLY/);console.log('PASS unknown selection rejected');
r=run('F06,F06',deny);assert.equal(r.code,2);console.log('PASS duplicate selection rejected');
r=run('',deny);assert.equal(r.code,2);console.log('PASS empty selection rejected');
r=run('J10-github,F06','globalThis.fetch=async()=>new Response("{}",{status:403})');assert.equal(r.code,77);assert.deepEqual(r.summary.blocked,['J10-github']);assert.equal(r.summary.passed,1);console.log('PASS denied GitHub is accounted BLOCKED, other check runs, exit 77');
r=run('J10-github','globalThis.fetch=async()=>new Response(JSON.stringify({full_name:"tctrust24/OPENHANDS-CONTROL-CENTER",visibility:"public",archived:false}),{status:200})');assert.equal(r.code,0);assert.equal(r.summary.passed,1);console.log('PASS valid GitHub fixture is accounted PASS');
r=run('J10-github,F06','globalThis.fetch=async()=>new Response("{}",{status:500})');assert.equal(r.code,1);assert.deepEqual(r.summary.failed,['J10-github']);assert.equal(r.summary.passed,1);console.log('PASS real assertion failure is not downgraded to BLOCKED and subsequent test runs');
console.log(JSON.stringify({passed:7}));
