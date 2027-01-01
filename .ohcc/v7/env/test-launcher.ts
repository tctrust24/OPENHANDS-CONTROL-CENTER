// Isolated test launcher. The production handler keeps its own SUPABASE_URL and its
// project guard; only this process redirects that exact origin to loopback PostgREST.
// Every other outbound request is refused instead of being sent.
const EXPECTED = "https://ebhvdcncwxymbonwonzh.supabase.co";
const LOCAL = Deno.env.get("OHCC_TEST_DB_ORIGIN") || "http://127.0.0.1:3996";
const original = globalThis.fetch;
globalThis.fetch = ((input: any, init?: any) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith(LOCAL)) return original(input, init);
  if (url.startsWith(EXPECTED + "/rest/v1/")) return original(LOCAL + url.slice(EXPECTED.length), init);
  return Promise.reject(new Error("OHCC_TEST_BLOCKED_EXTERNAL " + url));
}) as typeof fetch;
await import("../../../supabase/functions/openhands-control-center/index.ts");
