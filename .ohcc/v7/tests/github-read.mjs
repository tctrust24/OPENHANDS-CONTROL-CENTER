// GitHub reads for a public repository must survive a rejected credential: an expired token is not
// an outage, and an exhausted anonymous quota is an external blocker, not a defect of the product.
export function isAuthBlock(status) {
  return status === 401 || status === 403;
}

export function blockNow(suite, detail) {
  console.log('BLOCKED ' + suite + ' ' + detail);
  if (globalThis.Deno) Deno.exit(77);
  process.exit(77);
}

export async function ghFetch(url, {token = '', headers = {}} = {}) {
  const base = {accept: 'application/vnd.github+json', 'user-agent': 'ohcc-qa', ...headers};
  const first = await fetch(url, {headers: token ? {...base, authorization: 'Bearer ' + token} : base});
  if (first.status !== 401 || !token) return first;
  return await fetch(url, {headers: base});
}
