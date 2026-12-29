// Server-side Git ancestry gate. Never accept a comparison supplied by the client.
export async function verifyAncestry(repository,base,head,read){
 if(typeof repository!=="string"||!/^[-\w.]+\/[-\w.]+$/.test(repository)||![base,head].every(x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x))||typeof read!=="function")return false;
 try{
 const r=await read(repository,"/compare/"+base+"..."+head);
 return r?.base_commit?.sha===base && r?.merge_base_commit?.sha===base && r?.behind_by===0 && (base===head?r?.status==="identical"&&r?.ahead_by===0:r?.status==="ahead"&&Number.isSafeInteger(r?.ahead_by)&&r.ahead_by>0);
 }catch{return false}
}
