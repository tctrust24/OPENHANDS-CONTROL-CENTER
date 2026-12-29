const REQUIRED=Object.freeze(["A01","A02","A03","A04","A05","A06","A07","A08","B01","B02","B03","B04","B05","B06","B07","C01","C02","C03","C04","C05","C06","C07","C08","C09","C10","D01","D02","D03","D04","D05","D06","D07","D08","E01","E02","E03","E04","E05","E06","E07","E08","F01","F02","F03","F04","F05","F06","F07","F08","F09","F10","G01","G02","G03","G04","G05","G06","G07","G08","G09","G10","H01","H02","H03","H04","H05","H06","H07","H08","I01","I02","I03","I04","I05","I06","I07","I08","I09","I10","J01","J02","J03","J04","J05","J06","J07","J08","J09","J10","J11","J12","J13","J14","K01","K02","K03","K04","K05","K06","K07","K08","L01","L02","L03","L04","L05","L06","L07","L08"]);
export function reportBranch(task,verified){
 const reported=typeof task?.branch==="string"?task.branch:null;
 const valid=verified?.repository===task?.repository&&verified?.taskId===task?.id&&/^[a-f0-9]{40}$/.test(verified?.head??"")&&typeof verified?.branch==="string"&&verified.branch.length>0&&verified?.trusted===true;
 return {reported,verified:valid?verified.branch:null,head:valid?verified.head:null,text:"Ветка среды: "+(reported??"не подтверждена")+"\nВетка разработки: "+(valid?verified.branch:"не подтверждена")};
}
export function releaseGate(ids,reviews,identity,verify){
 if(!Array.isArray(ids)||ids.length!==REQUIRED.length||new Set(ids).size!==REQUIRED.length||!REQUIRED.every(id=>ids.includes(id))||!Array.isArray(reviews)||reviews.length!==REQUIRED.length||typeof verify!=="function"||!identity?.repository||!identity?.developer||!/^[a-f0-9]{40}$/.test(identity?.commit??""))return false;
 return ids.every(id=>{const rows=reviews.filter(r=>r.id===id);return rows.length===1&&rows[0].status==="PASS"&&rows[0].commit===identity.commit&&rows[0].repository===identity.repository&&typeof rows[0].reviewer==="string"&&rows[0].reviewer.length>0&&rows[0].reviewer!==identity.developer&&/^[a-f0-9]{64}$/.test(rows[0].digest??"")&&verify(rows[0])===true});
}
