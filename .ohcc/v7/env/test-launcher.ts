// Isolated test launcher. The production handler keeps its own SUPABASE_URL and project
// guard; this process only rewrites that exact origin onto loopback PostgREST. Nothing
// else leaves the machine, and no key is ever logged.
const EXPECTED = "https://ebhvdcncwxymbonwonzh.supabase.co";
const LOCAL = Deno.env.get("OHCC_TEST_DB_ORIGIN") || "http://127.0.0.1:3997";
const HANDLER = "http://127.0.0.1:8000";
const nativeFetch = globalThis.fetch;
globalThis.fetch = ((input: any, init?: any) => {
  const req = new Request(input, init);
  const u = new URL(req.url);
  if (u.origin === EXPECTED && u.pathname.startsWith("/rest/v1/")) {
    const v = new URL(u.pathname.slice("/rest/v1".length) + u.search, LOCAL);
    return nativeFetch(new Request(v, req));
  }
  if (u.origin === LOCAL || u.origin === HANDLER) return nativeFetch(req);
  return Promise.reject(new Error("OHCC_TEST_BLOCKED_EXTERNAL " + u.origin));
}) as typeof fetch;
await import("../../../supabase/functions/openhands-control-center/index.ts");
