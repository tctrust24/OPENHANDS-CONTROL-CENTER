import {validate} from "./matrix-integrity.mjs";
import {validateEvidenceBinding} from "./evidence-binding.mjs";
import {assess,required} from "./backup-completeness.mjs";
import {checkReport} from "./report-trust.mjs";
export const runQA = (input)=>{try{const matrixOK=validate(input.matrix);const evidenceOK=Array.isArray(input.evidence)&&input.evidence.length>0&&input.evidence.every(x=>validateEvidenceBinding(x.claim,x.observed));const backup=assess(input.backup,required);const report=checkReport(input.report,input.trusted);return {matrixOK,evidenceOK,backup,report,ready:matrixOK&&evidenceOK&&backup.ready&&report.verified,productionAuthorized:false}}catch{return {ready:false,productionAuthorized:false,error:"INVALID_INPUT"}}};

// Owner-approved phase eligibility only; never authorizes production or dispatch.
export const phaseCriterionIds = ["A01","A02","A03","A04","A05","A06","A07","A08","B01","B02","B03","B04","B05","B06","B07","D01","D02","D03","D04","D05","D06","D07","D08","E01","E02","E03","E04","E05","E06","E07","E08","F01","F02","F03","F04","F05","F06","F07","F08","F09","F10"];
export const phaseEligible = (rows,prereq,approval,expected)=>{if(approval?.approved!==true||approval?.proposalCommit!=="a508ceac4ec560c33361903f35c247ff062fb32e"||!Array.isArray(rows)||rows.length!==expected.length||rows.some(x=>!x||!expected.includes(x.id))||new Set(rows.map(x=>x.id)).size!==expected.length)return false;return rows.every(x=>["F05","F10"].includes(x.id)?["OPEN","PASS"].includes(x.status)&&prereq?.[x.id]===true:x.status==="PASS")};
