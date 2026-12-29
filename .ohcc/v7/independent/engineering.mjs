// Pure candidate: no network, dispatch, or production mutation.
export const COMMANDS=Object.freeze(["DESIGN","DEVELOP","VERIFY","RELEASE"]);
export function resolveBinding(expected, records) {
 if(!expected||!Array.isArray(records)||!["project","repo","developer","branch","sha"].every(k=>typeof expected[k]==="string"&&expected[k].trim())||!/^[a-f0-9]{40}$/.test(expected.sha)) return {ok:false,reason:"IDENTITY_UNKNOWN"};
 const matches=records.filter(r=>r&&r.authorized===true&&r.evidenceVerified===true&&["project","repo","developer","branch","sha"].every(k=>r[k]===expected[k]));
 return matches.length===1?{ok:true,record:matches[0]}:{ok:false,reason:matches.length?"AMBIGUOUS":"IDENTITY_UNKNOWN"};
}
export function analyzeResult(events, identity) {
 if(!identity||!Array.isArray(events)||!events.length) return {state:"UNKNOWN",accepted:false};
 const valid=events.filter(e=>e&&e.task===identity.task&&e.stage===identity.stage&&e.sha===identity.sha);
 if(valid.length!==events.length||valid.some(e=>!Number.isSafeInteger(e.seq)||e.seq<0))return {state:"CONTRADICTION",accepted:false};
 const sorted=[...valid].sort((a,b)=>a.seq-b.seq);
 if(new Set(sorted.map(e=>e.seq)).size!==sorted.length||sorted.some((e,i)=>i&&e.seq!==sorted[i-1].seq+1))return {state:"CONTRADICTION",accepted:false};
 const allowed={DELIVERED:["RUNNING","ERROR"],RUNNING:["RUNNING","FINISHED","ERROR"],FINISHED:[],ERROR:[]};
 if(sorted.some((e,i)=>!Object.hasOwn(allowed,e.state)||(i&&!allowed[sorted[i-1].state].includes(e.state))))return {state:"CONTRADICTION",accepted:false};
 return {state:sorted.at(-1).state,accepted:false,raw:sorted};
}
export function admitStage({command,stage,binding,approved=false,locks=false,zeroCost=false,running=true,priorAccepted=false,criteria=[]}={}){
 const ok=COMMANDS.includes(command)&&/^P0[1-9]$/.test(stage||"")&&binding?.ok===true&&approved===true&&locks===true&&zeroCost===true&&running===false&&(stage==="P01"||priorAccepted===true)&&Array.isArray(criteria)&&criteria.length>0&&new Set(criteria).size===criteria.length&&criteria.every(x=>/^[A-L][0-9]{2}$/.test(x));
 return {ok,reason:ok?"READY":"STOP_GATE"};
}
export function confirmedCost(record){return record?.verified===true&&record?.source==="provider-api"&&typeof record.amount==="number"&&Number.isFinite(record.amount)&&record.amount>=0&&record.currency==="EUR"&&typeof record.receipt==="string"&&record.receipt.length>0?{known:true,amount:record.amount,zero:record.amount===0}:{known:false,amount:null,zero:false}}
export const messages=Object.freeze({IDENTITY_UNKNOWN:"Идентичность не подтверждена. Запуск запрещён.",AMBIGUOUS:"Найдены неоднозначные привязки. Требуется проверка.",CONTRADICTION:"Обнаружено противоречие в событиях. Приёмка запрещена.",STOP_GATE:"Условия допуска не выполнены. Действие заблокировано."});
