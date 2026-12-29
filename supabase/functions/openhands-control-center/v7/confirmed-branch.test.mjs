import {confirmedBranch} from "./confirmed-branch.mjs";
import assert from "node:assert/strict";
const check=(a,b)=>assert.equal(a,b);
const p={id:"t",repository:"a/b",branch:"dev",identityEvidenceSha:"a".repeat(40)};const head=async()=>"b".repeat(40);check((await confirmedBranch(p,head,async()=>true)).branch,"dev");check(await confirmedBranch(p,head,async()=>false),null);check(await confirmedBranch({...p,identityConflict:true},head,async()=>true),null);check(await confirmedBranch(p,async()=>"bad",async()=>true),null);