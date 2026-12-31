// Synthetic immutable upstream replay for the HTTP/SQL tests, never a production QA result.
import {createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const hash=b=>createHash('sha256').update(b).digest('hex');
function files(repository,number,fix,result,runId){
 const prefix='.ohcc/qa/'+number+'-'+fix+'-'+result+'-'+runId;
 const log=Buffer.from('TESTED='+fix+'\nRUN='+runId+'\n'+result+' regression\n');
 const report=Buffer.from(JSON.stringify({schema:'ohcc.defect-qa.v1',repository,defectNumber:number,testedCommit:fix,result,runId,checks:[{id:'regression',status:result}],log:{path:prefix+'.log',sha256:hash(log)}}));
 return {prefix,log,report};
}
export function qaRequest(repository,number,fix,result,runId,commit=fix){
 const f=files(repository,number,fix,result,runId);
 return {result,qaProof:{commit,path:f.prefix+'.json',sha256:hash(f.report),approved:true}};
}
export function qaContent(repository,path,mode='normal'){
 const m=/^\.ohcc\/qa\/(\d{4,})-([a-f0-9]{40})-(PASS|FAIL)-([A-Za-z0-9_.-]+)\.(json|log)$/.exec(path);
 if(!m||mode==='qa_missing')return null;
 const f=files(repository,m[1],m[2],m[3],m[4]);let b=m[5]==='json'?f.report:f.log;
 if(mode==='qa_bad_log'&&m[5]==='log')b=Buffer.from('tampered log');
 return {type:'file',encoding:'base64',size:b.length,content:b.toString('base64')};
}
