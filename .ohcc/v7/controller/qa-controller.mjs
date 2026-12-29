import {validate} from "./matrix-integrity.mjs";
import {validateEvidenceBinding} from "./evidence-binding.mjs";
import {assess,required} from "./backup-completeness.mjs";
import {checkReport} from "./report-trust.mjs";
export const runQA = (input)=>{try{const matrixOK=validate(input.matrix);const evidenceOK=Array.isArray(input.evidence)&&input.evidence.length>0&&input.evidence.every(x=>validateEvidenceBinding(x.claim,x.observed));const backup=assess(input.backup,required);const report=checkReport(input.report,input.trusted);return {matrixOK,evidenceOK,backup,report,ready:matrixOK&&evidenceOK&&backup.ready&&report.verified,productionAuthorized:false}}catch{return {ready:false,productionAuthorized:false,error:"INVALID_INPUT"}}};
