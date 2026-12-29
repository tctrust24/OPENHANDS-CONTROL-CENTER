import {stopReport,renderStopReport} from "../../../supabase/functions/openhands-control-center/v7/reports.mjs";
const p={id:"a",repository:"o/r",branch:"main",execution:"FINISHED"},r={state:"REPORTED",testedCommit:"a".repeat(40),percent:80,pass:8,total:10,lastDeveloperMessage:{text:"secret"}};
const redact=x=>x.replace("secret","[hidden]");
const a=stopReport({project:p,report:r,previousPercent:90,samePlan:true},redact);
const cases=[["progress",a.progress===80],["regression",a.delta===-10],["redaction",a.raw==="[hidden]"],["no acceptance",a.independentlyVerified===false],["stale",stopReport({project:p,report:{...r,state:"STALE"}},redact).progress===null],["different plan",stopReport({project:p,report:r,previousPercent:90},redact).delta===null],["running",stopReport({project:{...p,execution:"RUNNING"},report:r},redact).next.includes("не повторять")],["unknown reason",a.reason==="Не подтверждено"],["render",renderStopReport(a).includes("80%")]];
if(cases.some(x=>!x[1]))throw Error(JSON.stringify(cases));console.log(cases);
