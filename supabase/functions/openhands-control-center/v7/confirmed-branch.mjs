export async function confirmedBranch(p,readHead,verify){
 if(!p?.repository||!p?.branch||p.identityConflict||!p.id)return null;
 try{const head=await readHead(p);if(!/^[a-f0-9]{40}$/.test(head))return null;if(p.identityEvidenceSha&&!await verify(p.repository,p.identityEvidenceSha,head))return null;return {branch:p.branch,head,scope:"ENVIRONMENT_BRANCH_ONLY"};}catch{return null}
}
