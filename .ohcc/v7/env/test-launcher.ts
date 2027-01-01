// Isolated test launcher: only this process rewrites the production origin onto
// loopback PostgREST. Everything else is refused, redirects are never followed.
const EXPECTED = "https://ebhvdcncwxymbonwonzh.supabase.co";
const LOCAL = Deno.env.get("OHCC_TEST_DB_ORIGIN") || "http://127.0.0.1:3997";
const HANDLER = "http://127.0.0.1:8000";
if (new URL(LOCAL).hostname !== "127.0.0.1") throw new Error("OHCC_TEST_LOCAL_MUST_BE_LOOPBACK");
const nativeFetch = globalThis.fetch;
globalThis.fetch = ((input: any, init?: any) => {
  const req = new Request(input, init);
  const u = new URL(req.url);
  if (u.origin === EXPECTED && u.pathname.startsWith("/rest/v1/")) {
    const dest = new URL(LOCAL);
    dest.pathname = u.pathname.slice("/rest/v1".length);
    dest.search = u.search;
    return nativeFetch(new Request(dest, {...req, redirect: "error"}));
  }
  if (u.origin === LOCAL || u.origin === HANDLER) return nativeFetch(new Request(req, {redirect: "error"}));
  return Promise.reject(new Error("OHCC_TEST_BLOCKED_EXTERNAL " + u.origin));
}) as typeof fetch;
await import("../../../supabase/functions/openhands-control-center/index.ts");
