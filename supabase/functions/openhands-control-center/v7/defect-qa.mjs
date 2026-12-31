// G08: the owner's assertion is insufficient without immutable GitHub QA report + log.
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_.-]{1,100}$/.test(x);
const fail=code=>{throw Error("G08: "+code)};
export async function verifyDefectQA({defect,repository,result,claim,reviewer,readArtifact,ancestor,safePath}){
 if(defect?.state!=="FIXED"||defect.repository!==repository||!sha(defect.fixCommit))fail("Сначала зафиксируйте исправление");
 if(!["PASS","FAIL"].includes(result)||!reviewer||claim?.approved!==true||!sha(claim.commit)||!safePath(claim.path)||!digest(claim.sha256))fail("Требуется подтверждённый отчёт QA");
 if(!await ancestor(defect.fixCommit,claim.commit))fail("Коммит доказательства не содержит исправление");
 const artifact=await readArtifact(claim.path,claim.commit);
 if(!artifact||artifact.hash!==claim.sha256)fail("SHA256 отчёта не совпадает");
 let report;try{report=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(artifact.bytes))}catch{fail("Некорректный JSON отчёта QA")}
 if(report?.schema!=="ohcc.defect-qa.v1"||report.repository!==repository||report.defectNumber!==defect.number||report.testedCommit!==defect.fixCommit||report.result!==result||!validId(report.runId))fail("Отчёт не относится к этому исправлению");
 if((defect.qaAttempts??[]).some(a=>a.proof?.runId===report.runId))fail("Этот запуск QA уже зарегистрирован");
 if(!Array.isArray(report.checks)||report.checks.length<1||report.checks.length>1000||report.checks.some(c=>!validId(c?.id)||!["PASS","FAIL"].includes(c.status))||new Set(report.checks.map(c=>c.id)).size!==report.checks.length)fail("Некорректные результаты проверок");
 const expected=report.checks.some(c=>c.status==="FAIL")?"FAIL":"PASS";
 if(expected!==result)fail("Результаты QA противоречат отчёту");
 if(!safePath(report.log?.path)||report.log.path===claim.path||!digest(report.log.sha256))fail("Не указан проверяемый журнал");
 const log=await readArtifact(report.log.path,claim.commit);
 if(!log||log.hash!==report.log.sha256)fail("SHA256 журнала не совпадает");
 let lines;try{lines=new Set(new TextDecoder("utf-8",{fatal:true}).decode(log.bytes).split(/\r?\n/).map(x=>x.trim()))}catch{fail("Некорректный текст журнала")}
 if(!lines.has("TESTED="+defect.fixCommit)||!lines.has("RUN="+report.runId)||report.checks.some(c=>!lines.has(c.status+" "+c.id)||lines.has((c.status==="PASS"?"FAIL":"PASS")+" "+c.id)))fail("Журнал не подтверждает результаты");
 return {schema:report.schema,repository,defectNumber:defect.number,testedCommit:defect.fixCommit,result,runId:report.runId,reportCommit:claim.commit,reportPath:claim.path,reportSha256:artifact.hash,logPath:report.log.path,logSha256:log.hash,checks:report.checks.length,reviewer};
}
