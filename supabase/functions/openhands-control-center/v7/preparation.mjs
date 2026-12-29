// P05: deterministic preparation gate; never launches a developer.
export function preparationGate(p){
 const stages=[
 ["design",["requirements","functions","architecture","scenarios","screens","buttons"]],
 ["prototype",["prototype","navigationReview","ownerPrototypeApproval"]],
 ["visual",["renders","states","themes","sizes","renderIndex"]],
 ["engineering",["tasks","dependencies","locks","qaMatrix","expectedEvidence"]],
 ["admission",["packageVerification","ownerAdmission"]]
 ];
 const missing=[];let next=null;
 for(const [stage,keys] of stages){
  const absent=keys.filter(k=>p?.[k]?.verified!==true||typeof p[k].evidence!=="string"||!p[k].evidence.trim());
  if(absent.length){missing.push({stage,absent});next??=stage;}
 }
 return {next,missing,ready:missing.length===0,launchAuthorized:false};
}
