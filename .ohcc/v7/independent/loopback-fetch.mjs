// Test-only transport. Never import from or deploy with the production handler.
// Capture native fetch before installing this adapter.
export function makeLoopbackFetch({nativeFetch, targetOrigin, dbOrigin, handlerOrigin}) {
  const target = new URL(targetOrigin), db = new URL(dbOrigin), handler = new URL(handlerOrigin);
  for (const local of [db, handler]) {
    if (local.protocol !== 'http:' || local.hostname !== '127.0.0.1' || !local.port ||
        local.username || local.password || local.pathname !== '/' || local.search || local.hash)
      throw new Error('OHCC_TEST_INVALID_LOOPBACK');
  }
  if (target.protocol !== 'https:' || target.username || target.password ||
      target.pathname !== '/' || target.search || target.hash)
    throw new Error('OHCC_TEST_INVALID_TARGET');
  return async (input, init) => {
    const req = new Request(input, {...init, redirect: 'error'});
    const url = new URL(req.url);
    if (url.origin === handler.origin && !url.username && !url.password) return nativeFetch(req);
    if (url.origin !== target.origin || !url.pathname.startsWith('/rest/v1/'))
      throw new Error('OHCC_TEST_BLOCKED_EXTERNAL');
    const suffix = url.pathname.slice('/rest/v1'.length);
    // Construct from trusted origin, not new URL(suffix, db): a //evil suffix must never switch hosts.
    const dest = new URL(db.origin);
    dest.pathname = suffix;
    dest.search = url.search;
    if (dest.origin !== db.origin) throw new Error('OHCC_TEST_BLOCKED_EXTERNAL');
    return nativeFetch(new Request(dest, req));
  };
}
