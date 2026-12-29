export function reportBranch(task,verified){
 const reported=typeof task?.branch==="string"?task.branch:null;
 const valid=verified?.repository===task?.repository&&verified?.taskId===task?.id&&/^[a-f0-9]{40}$/.test(verified?.head??"")&&typeof verified?.branch==="string"&&verified.branch.length>0&&verified?.trusted===true;
 return {reported,verified:valid?verified.branch:null,head:valid?verified.head:null,text:"Ветка среды: "+(reported??"не подтверждена")+"\nВетка разработки: "+(valid?verified.branch:"не подтверждена")};
}
export function releaseGate(ids,reviews,identity,verify){
 if(!Array.isArray(ids)||ids.length!==109||new Set(ids).size!==109||!Array.isArray(reviews)||typeof verify!=="function")return false;
 return ids.every(id=>{const rows=reviews.filter(r=>r.id===id);return rows.length===1&&rows[0].status==="PASS"&&rows[0].commit===identity.commit&&rows[0].repository===identity.repository&&rows[0].reviewer!==identity.developer&&verify(rows[0])===true});
}
