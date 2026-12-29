// Controller-only matrix integrity check; never grants PASS.
export const validate = (x)=>{if(x.total!==109||x.criteria.length!==109||new Set(x.criteria.map(c=>c.id)).size!==109)return false;return x.criteria.every(c=>/^[A-L]\d{2}$/.test(c.id)&&["PASS","OPEN"].includes(c.status)&&Array.isArray(c.evidence)&&(c.status!=="PASS"||c.evidence.length>0))};
