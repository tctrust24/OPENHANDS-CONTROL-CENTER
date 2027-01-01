# S87 independent repeat guard provenance

Published development controller blob `d24d33d016873332ec382aefc690c07b2142c649` at `supabase/functions/openhands-control-center/v7/controller.mjs`, freshly retrieved and Git blob SHA-1 verified from exact UTF-8 bytes. Executed directly as an ES module in local Node without network or production access.

Candidate: phase P06, HEAD 40 f characters, tool test, criteria [I09], eventId 2. History uses eventId 1 with matching logical fields. Actual regression:

| Case | Expected skip | Actual | Result |
|---|---|---|---|
| Matching PASS rc=0 | true | true | PASS |
| Different HEAD | false | false | PASS |
| Matching FAIL rc=1 | false | true | FAIL |
| Later FAIL after PASS | false | true | FAIL |
| Malformed null history item | false | throws TypeError | FAIL |

2/5 PASS; I09 remains OPEN. S85/S86 developer reports 8/8 on local unpublished controller blob `06ca9410b9931a25d1303b7c3d31a03b6913e116`; not independently accepted. Obtain that exact source and its tests before integration.

S83 test reconstructed at S86 with prefix 2607 bytes and final 740 bytes, total 3347; SHA256 `6caf892fcc56d6db518ccafd5c0126e159d81dbbe66b0f6326de064a2eb43a49`, CRC32 `b9fe2936`, blob `cc7924690513f7242f3dd0d4799818c7e95a53ef`. Node syntax check exit 0. Published exact source and re-fetched at `ded88d7a3574ca792d0561e763cfdb5f781136a0`. Test contains local PostgreSQL fixture deletion and must only be run against disposable loopback test DB, never production. Native Deno/PostgreSQL unavailable in independent shell; execution not claimed.

Owner ledger at `693bd2700d541580551a2aaed101f9c0dab0d767` still 27/109 PASS, 82 OPEN. I01, I08, I09 and C06 are OPEN. RC18 STOP-GATE retained. No production, main or Actions changes.