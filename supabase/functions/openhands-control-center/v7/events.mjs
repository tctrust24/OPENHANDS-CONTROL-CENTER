// P03: pure event reconciliation, no network or delivery side effects.
export function reconcileEvents(events, previousIds=[]){
 const seen=new Set(previousIds), accepted=[], conflicts=[], fingerprints=new Map();
 for(const e of events){
  if(!e||typeof e.id!=="string"||!e.id||typeof e.taskId!=="string"||!e.taskId||typeof e.at!=="string"||!Number.isFinite(Date.parse(e.at)))continue;
  const key=JSON.stringify([e.taskId,e.id]);
  const fingerprint=JSON.stringify([e.at,e.kind,e.text]);
  if(fingerprints.has(key)&&fingerprints.get(key)!==fingerprint){conflicts.push(key);continue;}
  fingerprints.set(key,fingerprint);
  if(seen.has(key))continue;
  seen.add(key);accepted.push({...e,key});
 }
 const bad=new Set(conflicts);
 return {events:accepted.filter(e=>!bad.has(e.key)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.key.localeCompare(b.key)),conflicts:[...bad]};
}
