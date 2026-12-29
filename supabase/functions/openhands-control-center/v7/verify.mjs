// Server-side Git ancestry gate. Never accept a comparison supplied by the client.

const REPO = /^[-\w.]+\/[-\w.]+$/;
const SHA = /^[a-f0-9]{40}$/;

/** Same check as verifyAncestry but with the reason, for reports and tests. */
export async function verifyAncestryDetailed(repository, base, head, read) {
  if (typeof repository !== "string" || !REPO.test(repository)) return {ok: false, code: "REPOSITORY_INVALID"};
  if (![base, head].every(x => typeof x === "string" && SHA.test(x))) return {ok: false, code: "SHA_INVALID"};
  if (typeof read !== "function") return {ok: false, code: "READER_MISSING"};
  let r;
  try { r = await read(repository, "/compare/" + base + "..." + head); }
  catch (error) { return {ok: false, code: "PROVIDER_UNAVAILABLE", detail: String(error?.message ?? error).slice(0, 200)}; }
  if (r?.base_commit?.sha !== base || r?.merge_base_commit?.sha !== base || r?.behind_by !== 0) return {ok: false, code: "NOT_ANCESTOR"};
  if (base === head) return r?.status === "identical" && r?.ahead_by === 0 ? {ok: true, code: "IDENTICAL"} : {ok: false, code: "STATUS_UNEXPECTED"};
  if (r?.status !== "ahead" || !Number.isSafeInteger(r?.ahead_by) || r.ahead_by <= 0) return {ok: false, code: "STATUS_UNEXPECTED"};
  return {ok: true, code: "ANCESTOR", aheadBy: r.ahead_by};
}

export async function verifyAncestry(repository, base, head, read) {
  return (await verifyAncestryDetailed(repository, base, head, read)).ok;
}

/**
 * The branches that really hold this commit as their head, straight from the provider.
 * A claimed branch is never trusted: an empty list means "not proven".
 */
export async function provenBranches(repository, sha, read) {
  if (typeof repository !== "string" || !REPO.test(repository) || typeof sha !== "string" || !SHA.test(sha) || typeof read !== "function") return [];
  try {
    const r = await read(repository, "/commits/" + sha + "/branches-where-head");
    if (!Array.isArray(r)) return [];
    return [...new Set(r.filter(x => x?.commit?.sha === sha && typeof x?.name === "string" && x.name.trim()).map(x => x.name.trim()))].sort();
  } catch { return []; }
}
