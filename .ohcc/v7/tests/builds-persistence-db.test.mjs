// Direct PostgreSQL checks for the shipped builds schema. No HTTP, no adapter.
import {execFileSync} from 'node:child_process';
const PSQL = (sql) => {
  try { return {ok: true, out: execFileSync('psql', ['-h','127.0.0.1','-p','55432','-U','postgres','-d','ohcc_v7test','-t','-A','-c',sql], {env: {...process.env, PATH: '/workspace/.ohcc-env/bin:' + process.env.PATH}, stdio: ['ignore','pipe','pipe']}).toString().trim()}; }
  catch (e) { return {ok: false, out: String(e.stderr || e.message).split('\n')[0]}; }
};
const sha = (c) => c.repeat(64);
const out = {buildsPersistence: 'FAIL'};
PSQL("delete from ohcc_v7_builds");
const ins = PSQL(`insert into ohcc_v7_builds(version,channel,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values('7.0.0','TEST','${'c'.repeat(40)}','${sha('a')}','${sha('b')}',123456,2,'{"a":1}','{"k":"v"}') returning version||'|'||channel||'|'||files`);
out.insert = ins;
out.readback = PSQL("select version||'|'||channel||'|'||artifact_sha256 from ohcc_v7_builds");
const dup = PSQL(`insert into ohcc_v7_builds(version,channel,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values('7.0.0','TEST','${'c'.repeat(40)}','${sha('a')}','${sha('b')}',1,1,'{}','{}')`);
out.duplicateRejected = dup.ok === false && /duplicate key|unique/i.test(dup.out);
const badSha = PSQL(`insert into ohcc_v7_builds(version,channel,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values('7.0.2','TEST','${'c'.repeat(40)}','${sha('a')}','short',1,1,'{}','{}')`);
out.badShaRejected = badSha.ok === false;
const badJson = PSQL(`insert into ohcc_v7_builds(version,channel,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values('7.0.3','TEST','${'c'.repeat(40)}','${sha('a')}','${sha('d')}',1,1,'{}','not json')`);
out.badJsonRejected = badJson.ok === false;
out.count = PSQL("select count(*) from ohcc_v7_builds");
out.buildsPersistence = ins.ok && out.readback.out.startsWith('7.0.0|TEST|') && out.duplicateRejected && out.badShaRejected && out.badJsonRejected && out.count.out === '1' ? 'PASS' : 'FAIL';
console.log(JSON.stringify(out));
if (out.buildsPersistence !== 'PASS') process.exit(1);
