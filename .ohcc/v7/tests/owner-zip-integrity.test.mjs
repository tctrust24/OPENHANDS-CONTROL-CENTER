// Independent K04 regression: real archive, full manifest, special entries and bounded inflate.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {extractArchive,verifyArchive,buildEntry,crc32,REQUIRED} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';
const dir=mkdtempSync(join(tmpdir(),'ohcc-owner-zip-'));
const check=async(id,fn)=>{await fn();console.log('PASS',id)};
const sha=ch=>ch.repeat(40);
function rehash(manifest,hashes){return createHash('sha256').update([manifest.version,manifest.testedCommit,...Object.keys(hashes).map(n=>n+':'+hashes[n]).sort()].join('\n')).digest('hex')}
try {
 const path=join(dir,'valid.zip');execFileSync('python3',['-c',`import zipfile\nz=zipfile.ZipFile(${JSON.stringify(path)},'w',zipfile.ZIP_DEFLATED)\nfor n in ${JSON.stringify([...REQUIRED,'extra.txt'])}: z.writestr(n,'actual '+n)\nz.close()`]);
 const bytes=new Uint8Array(readFileSync(path)),m=await buildEntry({channel:'TEST',bytes,testedCommit:sha('a'),version:'7.0.0',qaReport:'QA-REPORT.md',head:sha('a')});
 await check('K04 real complete manifest and archive',async()=>{assert.equal((await verifyArchive(m,bytes)).ok,true);assert.equal(crc32(bytes),m.crc32)});
 await check('K04 corrupt archive refused',async()=>{const bad=Uint8Array.from(bytes);bad[30]^=1;assert.equal((await verifyArchive(m,bad)).ok,false)});
 await check('K04/G09 omitted file with recomputed source digest refused',async()=>{const hashes={...m.fileHashes};delete hashes['extra.txt'];assert.equal((await verifyArchive({...m,fileHashes:hashes,sourceSha256:rehash(m,hashes)},bytes)).ok,false)});
 await check('K04 wrong manifest count refused',async()=>assert.equal((await verifyArchive({...m,files:m.files-1},bytes)).ok,false));
 await check('K04 incomplete manifest refused',async()=>{const {sourceSha256,fileHashes,...rest}=m;assert.equal((await verifyArchive(rest,bytes)).ok,false)});
 const link=join(dir,'link.zip');execFileSync('python3',['-c',`import zipfile,stat\nz=zipfile.ZipFile(${JSON.stringify(link)},'w');i=zipfile.ZipInfo('link.txt');i.create_system=3;i.external_attr=(stat.S_IFLNK|0o777)<<16;z.writestr(i,'../outside');z.close()`]);
 await check('K04 Unix symbolic link refused',async()=>assert.rejects(()=>extractArchive(new Uint8Array(readFileSync(link))),/ARCHIVE_FILE_TYPE/));
 const forged=join(dir,'forged.zip');execFileSync('python3',['-c',`import zipfile,struct\np=${JSON.stringify(forged)}\nz=zipfile.ZipFile(p,'w',zipfile.ZIP_DEFLATED);z.writestr('x.txt','x'*200000);z.close()\nb=bytearray(open(p,'rb').read());i=b.find(b'PK\\x01\\x02');struct.pack_into('<I',b,i+24,1);struct.pack_into('<I',b,22,1);open(p,'wb').write(b)`]);
 await check('K04 inflate stops at forged output size',async()=>assert.rejects(()=>extractArchive(new Uint8Array(readFileSync(forged))),/ARCHIVE_SIZE/));
 if(process.argv[2]&&process.argv[3]){const actual=new Uint8Array(readFileSync(process.argv[2])),m=JSON.parse(readFileSync(process.argv[3],'utf8'));await check('K04 real published archive verifies',async()=>{const v=await verifyArchive(m,actual);assert.equal(v.ok,true,JSON.stringify(v));assert.equal(v.files,m.files)})}
} finally {rmSync(dir,{recursive:true,force:true})}
