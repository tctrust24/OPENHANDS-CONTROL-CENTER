import assert from "node:assert/strict";
const check=(id,a,b)=>{assert.equal(a,b,id);console.log("PASS",id)};
{const {evaluateBinding}=await import("../../../supabase/functions/openhands-control-center/v7/binding.mjs");
const h="a".repeat(40),d="b".repeat(64);check("QA-001",evaluateBinding({report:{taskId:"self",stage:"P01",planHash:d,testedCommit:h},plan:{stages:["P01"],hash:d,approved:true},build:{repository:"a/b",commit:h,commitVerified:true,version:"1",versionVerified:true,qa:{repository:"a/b",commit:h,stageCriteria:["A01"],reviews:[{id:"A01",status:"PASS",digest:d,digestVerified:true}]}}}).verified,false);}
{const {TEAMS,DIRECTIONS,admission}=await import("../../../supabase/functions/openhands-control-center/v7/teams.mjs");
check("QA-002",admission({teams:TEAMS.map(t=>({...t,id:"X"+t.id})),directions:DIRECTIONS.map(d=>({...d,team:"X"+d.team})),standard:{ok:true},design:{approved:true},control:{ok:true}}).ok,false);check("QA-003",admission({standard:{ok:true},design:{approved:"false"},control:{ok:true}}).ok,false);}
{const {costState,quotaState}=await import("../../../supabase/functions/openhands-control-center/v7/diagnostics.mjs");
check("QA-007",costState({apiConfirmed:true,amount:-1}).state,"NOT_OBSERVABLE");check("QA-008",costState({apiConfirmed:true,amount:null}).state,"NOT_OBSERVABLE");check("QA-009",quotaState(-1).state,"UNOBSERVED");}
{const {includeInBuild}=await import("../../../supabase/functions/openhands-control-center/v7/defects.mjs");
let denied=false;try{includeInBuild({state:"VERIFIED",fixCommit:"a".repeat(40),history:[]},{buildSha:"b".repeat(40),version:"1.0.0"})}catch{denied=true}check("QA-004",denied,true);}
{const {telegramDelivery,listArchive}=await import("../../../supabase/functions/openhands-control-center/v7/builds.mjs");
check("QA-005",telegramDelivery({recipientAuthorized:true,entry:{sha256:"x"}}).state,"BLOCKED");const b=new Uint8Array(22);new DataView(b.buffer).setUint32(0,0x06054b50,true);new DataView(b.buffer).setUint16(4,1,true);let denied=false;try{listArchive(b)}catch{denied=true}check("QA-006",denied,true);}