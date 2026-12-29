// Independent candidate. Pure, fail-closed; no external calls.
export function assess({expected={},observed={},criteria=[],evidence=[],ownerApproved=false,cost=null,running=true,locks=false}={}) {
 const sha=s=>typeof s==="string"&&/^[a-f0-9]{40}$/.test(s);
 const digest=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
 const identity=sha(expected.sha)&&["repo","branch","developer","sha"].every(k=>typeof expected[k]==="string"&&expected[k].length>0&&expected[k]===observed[k]);
 const ids=new Set(criteria.map(c=>c.id));
 const valid=e=>e&&e.sourceSha===expected.sha&&digest(e.artifactSha256)&&e.reviewerRole==="independent"&&e.reviewerId&&e.developerId&&e.reviewerId!==e.developerId&&e.exitCode===0&&e.expected===e.observed&&e.expected!==undefined&&e.command&&e.contradiction===false;
 const accepted=criteria.filter(c=>c.status==="PASS"&&evidence.some(e=>e.id===c.id&&valid(e))).map(c=>c.id);
 const zeroCost=cost!==null&&cost.confirmed===true&&cost.currency==="EUR"&&cost.amount===0;
 const complete=criteria.length===109&&ids.size===109&&accepted.length===109;
 return {identity,accepted,zeroCost,launchAllowed:identity&&zeroCost&&running===false&&locks===true&&ownerApproved===true,releaseAllowed:identity&&zeroCost&&complete&&locks===true&&ownerApproved===true};
}
export function archiveMatches({testedSha,buildSha,expectedDigest,actualDigest}={}) {
 return /^[a-f0-9]{40}$/.test(testedSha||"")&&testedSha===buildSha&&/^[a-f0-9]{64}$/.test(expectedDigest||"")&&expectedDigest===actualDigest;
}
