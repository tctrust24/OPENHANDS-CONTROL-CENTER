// Candidate adapter; trust callbacks must be supplied by an authenticated independent service.
export const IDS=Object.freeze(["A01","A02","A03","A04","A05","A06","A07","A08","B01","B02","B03","B04","B05","B06","B07","C01","C02","C03","C04","C05","C06","C07","C08","C09","C10","D01","D02","D03","D04","D05","D06","D07","D08","E01","E02","E03","E04","E05","E06","E07","E08","F01","F02","F03","F04","F05","F06","F07","F08","F09","F10","G01","G02","G03","G04","G05","G06","G07","G08","G09","G10","H01","H02","H03","H04","H05","H06","H07","H08","I01","I02","I03","I04","I05","I06","I07","I08","I09","I10","J01","J02","J03","J04","J05","J06","J07","J08","J09","J10","J11","J12","J13","J14","K01","K02","K03","K04","K05","K06","K07","K08","L01","L02","L03","L04","L05","L06","L07","L08"]);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export async function acceptEvidence({identity,criteria,evidence,trust}={}){
 const denied={accepted:[],releaseReady:false};
 if(!identity||!sha(identity.sha)||!identity.developer||!identity.repo||!Array.isArray(criteria)||!Array.isArray(evidence)||typeof trust?.verify!=="function")return denied;
 if(criteria.length!==IDS.length||new Set(criteria.map(c=>c?.id)).size!==IDS.length||!IDS.every(id=>criteria.some(c=>c?.id===id)))return denied;
 const accepted=[];
 for(const c of criteria){
 const rows=evidence.filter(e=>e?.id===c.id);
 if(c.status!=="PASS"||rows.length!==1)continue;
 const e=rows[0];
 if(e.sha!==identity.sha||e.repo!==identity.repo||e.developer!==identity.developer||!e.reviewer||e.reviewer===identity.developer||e.exitCode!==0||e.contradiction!==false||!digest(e.digest)||typeof e.command!=="string"||!e.command.trim())continue;
 try{if(await trust.verify(e,identity)===true)accepted.push(c.id)}catch{}
 }
 return {accepted,releaseReady:accepted.length===IDS.length};
}
export async function verifyBuild({identity,build,defects,trust}={}){
 if(!identity||!sha(identity.sha)||!build||build.sha!==identity.sha||build.repo!==identity.repo||!digest(build.digest)||!["TEST","STORE"].includes(build.type)||!Array.isArray(defects)||typeof trust?.verifyBuild!=="function"||typeof trust?.verifyDefect!=="function")return false;
 if(new Set(defects.map(d=>d?.id)).size!==defects.length)return false;
 try{if(await trust.verifyBuild(build,identity)!==true)return false;
 for(const d of defects){if(!d?.id||d.status!=="CLOSED"||d.testedSha!==identity.sha||d.buildDigest!==build.digest||await trust.verifyDefect(d,identity)!==true)return false}return true}catch{return false}
}
export function stageCriteria(stage,approvedPlan){
 if(!/^P0[1-9]$/.test(stage||"")||approvedPlan?.approved!==true||!Array.isArray(approvedPlan.stages))return [];
 const rows=approvedPlan.stages.filter(s=>s?.id===stage);
 if(rows.length!==1||!Array.isArray(rows[0].criteria))return [];
 const ids=rows[0].criteria;
 return ids.length&&new Set(ids).size===ids.length&&ids.every(id=>IDS.includes(id))?[...ids]:[];
}
