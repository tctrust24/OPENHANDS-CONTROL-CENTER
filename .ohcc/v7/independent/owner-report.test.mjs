import {reportBranch,releaseGate} from "./owner-report.mjs";
import assert from "node:assert/strict";
const check=x=>assert.equal(x,true);
const t={id:"1",repository:"a/b",branch:"old"},v={taskId:"1",repository:"a/b",branch:"new",head:"a".repeat(40),trusted:true};check(reportBranch(t,v).verified==="new");check(reportBranch(t,{...v,taskId:"2"}).verified===null);check(reportBranch(t,{...v,trusted:false}).verified===null);check(reportBranch(t,null).reported==="old");check(!releaseGate(["A01"],[],{},()=>true));