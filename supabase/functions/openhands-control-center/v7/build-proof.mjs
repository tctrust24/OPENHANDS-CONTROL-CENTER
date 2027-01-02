// G09/K03: bind a real immutable Git artifact commit to the independently tested
// source commit. GitHub is the reader; caller-supplied manifests/bytes are never trusted.
import {verifyArchive} from './builds.mjs';
import {parseVersionManifest} from './version-manifest.mjs';
const SHA=/^[a-f0-9]{40}$/;
const HASH=/^[a-f0-9]{64}$/;
const VERSION=/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
export const MAX_BUILD_ARCHIVE_BYTES=8*1024*1024;
const MAX_MANIFEST_BYTES=256*1024;
const GENERATED=new Set(['QA-REPORT.md','.ohcc/v7/evidence/developer-verification.json','.ohcc/v7/evidence/developer-verification.md']);
const CORE=p=>p==='index.html'||/^supabase\/functions\/openhands-control-center\/.+\.(ts|mjs|json)$/.test(p)||/^supabase\/[^/]+\.sql$/.test(p);
const fail=code=>{throw Error('G09/K03: '+code)};
function asTree(t){
 if(!Array.isArray(t?.tree)||t.truncated||t.tree.length>100000)fail('TREE_UNPROVEN');
 const map=new Map();
 for(const row of t.tree){if(!row||typeof row.path!=='string'||map.has(row.path))fail('TREE_UNPROVEN');map.set(row.path,row)}
 return map;
}
function regular(x){return x?.type==='blob'&&['100644','100755'].includes(x.mode)&&SHA.test(x.sha)&&Number.isSafeInteger(x.size)&&x.size>=0}
export async function gitBlobSha(bytes){
 const prefix=new TextEncoder().encode('blob '+bytes.byteLength+'\0');
 const buf=new Uint8Array(prefix.length+bytes.byteLength);buf.set(prefix);buf.set(bytes,prefix.length);
 return [...new Uint8Array(await crypto.subtle.digest('SHA-1',buf))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function readPinned(tree,path,max,readBlob){
 const pin=tree.get(path);
 if(!regular(pin)||pin.size<1||pin.size>max)fail('BLOB_UNAVAILABLE:'+path);
 const blob=await readBlob(pin.sha,pin.size,max);
 if(!(blob instanceof Uint8Array)||blob.length!==pin.size||await gitBlobSha(blob)!==pin.sha)fail('BLOB_HASH:'+path);
 return blob;
}
const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
export async function verifyPublishedTestBuild({repository,artifactCommit,expectedSource,expectedVersion,expectedArtifactSha256,fixCommit,readTree,readBlob,verifyAncestor,returnArchive=false}){
 if(!/^[\w.-]+\/[\w.-]+$/.test(repository)||!SHA.test(artifactCommit)||!SHA.test(fixCommit))fail('COMMIT_UNPROVEN');
 if(expectedSource!==undefined&&!SHA.test(expectedSource))fail('SOURCE_UNPROVEN');
 if(expectedVersion!==undefined&&!VERSION.test(expectedVersion))fail('VERSION_UNPROVEN');
 if(expectedArtifactSha256!==undefined&&!HASH.test(expectedArtifactSha256))fail('ARTIFACT_SHA_UNPROVEN');
 const artifactTree=asTree(await readTree(artifactCommit));
 // Canonical dist takes precedence; a corrupt canonical manifest must not downgrade
 // to a legacy registry. Both filenames are fixed, not a URL supplied by the caller.
 const canonical=artifactTree.has('dist/manifest.json');
 const manifestPath=canonical?'dist/manifest.json':'.ohcc/builds.json';
 const archivePath=canonical?'dist/ohcc-test.zip':'builds/ohcc-test.zip';
 const doc=JSON.parse(text(await readPinned(artifactTree,manifestPath,MAX_MANIFEST_BYTES,readBlob)));
 const records=canonical?[doc]:doc?.schema==='ohcc.builds.v1'&&Array.isArray(doc.entries)?doc.entries:[];
 const matches=records.filter(e=>e?.channel==='TEST'&&(!expectedSource||e.testedCommit===expectedSource)&&(!expectedVersion||e.version===expectedVersion));
 if(matches.length!==1)fail('MANIFEST_NOT_UNIQUE');
 const e=matches[0];
 if(!SHA.test(e.testedCommit)||!VERSION.test(e.version)||!HASH.test(e.sourceSha256)||!HASH.test(e.sha256)||e.file!=='ohcc-test.zip'||e.qaReport!=='QA-REPORT.md')fail('MANIFEST_UNPROVEN');
 if(e.canonicalFullMatrix===false||e.qaScope==='PARTIAL_OWNER_QA')fail('PARTIAL_TEST_NOT_CANONICAL');
 if(expectedArtifactSha256&&expectedArtifactSha256!==e.sha256)fail('ARTIFACT_SHA_CHANGED');
 // Circular source=artifact manifests cannot be produced honestly. The tested
 // source must be a strict ancestor of the commit that publishes the ZIP.
 if(e.testedCommit===artifactCommit||!(await verifyAncestor(e.testedCommit,artifactCommit)))fail('ARTIFACT_ANCESTRY');
 if(!(await verifyAncestor(fixCommit,e.testedCommit)))fail('FIX_ANCESTRY');
 const bytes=await readPinned(artifactTree,archivePath,MAX_BUILD_ARCHIVE_BYTES,readBlob);
 const verified=await verifyArchive(e,bytes,{keepBytes:true,maxEntryBytes:8*1024*1024,maxTotalBytes:32*1024*1024});
 if(!verified.ok||!verified.archive)fail('ARCHIVE_INVALID:'+verified.problems.join(','));
 const sourceTree=asTree(await readTree(e.testedCommit));
 const files=new Map(verified.archive.files.map(f=>[f.name,f]));
 // Verify actual ZIP bytes against immutable source Git objects, not just an
 // internally consistent (but potentially forged) manifest. Generated QA records
 // have separate SHA256 pins and are not executable source.
 for(const [name,file] of files){
  if(GENERATED.has(name))continue;
  const pin=sourceTree.get(name);
  if(!regular(pin)||file.size!==pin.size||await gitBlobSha(file.bytes)!==pin.sha)fail('SOURCE_BLOB:'+name);
 }
 for(const [path,pin] of sourceTree){
  if(!CORE(path)||pin.type!=='blob')continue;
  if(!regular(pin)||!files.has(path))fail('SOURCE_MISSING:'+path);
  // The publishing commit must not carry a later, different runtime payload.
  if(artifactTree.get(path)?.sha!==pin.sha)fail('PUBLISHED_SOURCE_DRIFT:'+path);
 }
 for(const [path,pin] of artifactTree){if(CORE(path)&&pin.type==='blob'&&!sourceTree.has(path))fail('PUBLISHED_SOURCE_DRIFT:'+path)}
 let version;
 if(sourceTree.has('.ohcc/v7/VERSION')){
  const file=files.get('.ohcc/v7/VERSION');if(!file)fail('VERSION_FILE_MISSING');version=text(file.bytes).trim();
 }else if(sourceTree.has('.ohcc/version.json')){
  const file=files.get('.ohcc/version.json');if(!file)fail('VERSION_FILE_MISSING');const v=parseVersionManifest(text(file.bytes));if(v.project.toLowerCase()!==repository.toLowerCase())fail('VERSION_PROJECT');version=v.version;
 }else if(sourceTree.has('package.json')){
  const file=files.get('package.json');if(!file)fail('VERSION_FILE_MISSING');version=JSON.parse(text(file.bytes)).version;
 }else fail('VERSION_FILE_MISSING');
 if(version!==e.version)fail('VERSION_MISMATCH');
 const qa=text(files.get('QA-REPORT.md').bytes);
 if(!qa.includes(e.testedCommit)||!qa.includes(e.version))fail('QA_SOURCE_VERSION_UNPROVEN');
 return {buildSha:e.testedCommit,testedCommit:e.testedCommit,artifactCommit,version:e.version,sourceSha256:e.sourceSha256,artifactSha256:e.sha256,crc32:e.crc32,files:e.files,archivePath,manifestPath,channel:'TEST',size:bytes.length,...(returnArchive?{archiveBytes:bytes,verifiedManifest:e}:{})};
}
