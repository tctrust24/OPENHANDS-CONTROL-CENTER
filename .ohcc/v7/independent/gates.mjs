// Independent candidate. Pure, fail-closed; no external calls.
export const REQUIRED_IDS = Object.freeze(["A01","A02","A03","A04","A05","A06","A07","A08","B01","B02","B03","B04","B05","B06","B07","C01","C02","C03","C04","C05","C06","C07","C08","C09","C10","D01","D02","D03","D04","D05","D06","D07","D08","E01","E02","E03","E04","E05","E06","E07","E08","F01","F02","F03","F04","F05","F06","F07","F08","F09","F10","G01","G02","G03","G04","G05","G06","G07","G08","G09","G10","H01","H02","H03","H04","H05","H06","H07","H08","I01","I02","I03","I04","I05","I06","I07","I08","I09","I10","J01","J02","J03","J04","J05","J06","J07","J08","J09","J10","J11","J12","J13","J14","K01","K02","K03","K04","K05","K06","K07","K08","L01","L02","L03","L04","L05","L06","L07","L08"]);
export function assess({expected={},observed={},criteria=[],evidence=[],ownerApproved=false,cost=null,running=true,locks=false}={}) {
 const sha=s=>typeof s==="string"&&/^[a-f0-9]{40}$/.test(s);
 const digest=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
 const identity=sha(expected.sha)&&["repo","branch","developer","sha"].every(k=>typeof expected[k]==="string"&&expected[k].length>0&&expected[k]===observed[k]);
 const ids=new Set(criteria.map(c=>c.id));
 const valid=e=>e&&e.sourceSha===expected.sha&&digest(e.artifactSha256)&&e.reviewerRole==="independent"&&e.reviewerId&&e.developerId&&e.reviewerId!==e.developerId&&e.exitCode===0&&e.expected===e.observed&&e.expected!==undefined&&e.command&&e.contradiction===false;
 const accepted=criteria.filter(c=>c.status==="PASS"&&evidence.some(e=>e.id===c.id&&valid(e))).map(c=>c.id);
 const zeroCost=cost!=null&&cost.confirmed===true&&cost.currency==="EUR"&&cost.amount===0;
 const complete=criteria.length===109&&ids.size===109&&REQUIRED_IDS.every(id=>ids.has(id))&&accepted.length===109;
 return {identity,accepted,zeroCost,launchAllowed:identity&&zeroCost&&running===false&&locks===true&&ownerApproved===true,releaseAllowed:identity&&zeroCost&&running===false&&complete&&locks===true&&ownerApproved===true};
}
export function archiveMatches({testedSha,buildSha,expectedDigest,actualDigest}={}) {
 return /^[a-f0-9]{40}$/.test(testedSha||"")&&testedSha===buildSha&&/^[a-f0-9]{64}$/.test(expectedDigest||"")&&expectedDigest===actualDigest;
}
