# S71 PostgreSQL provenance / independent QA

Published source commit `eef37e16825e22fd1ec3781c96f19a6b55f6d7f8`.

| File | Bytes | Git blob SHA-1 | SHA256 | CRC32 |
|---|---:|---|---|---|
| `supabase/ohcc-v7-defects.sql` | 1149 | `c811f217657d728bae8b6c8a5df5e819b41132df` | `c4f10bd947eb6887c3a6dcbbbdf49b592366b1b9b6f3097fb32b7eb1e064bf4c` | `651f5fe8` |
| `supabase/ohcc-v7-builds.sql` | 1068 | `2988e7920df1e7fa6208c7f36d23e4965252471b` | `9f6a241246cf64aba4b7d802ba033ed26dbebf597b0ee5edf7973475935c34c7` | `4fa83ee3` |

Recomputed with Python hashlib/zlib from exact UTF-8 bytes retrieved from GitHub. S70 developer reported another local defects SQL blob `d98ecc5b5832db2fff269ca39d34021f3628ec33` (7303 bytes), unverified local contents. Do not overwrite or integrate without comparison. Developer’s S70 local commit `819120507e39be0fb2881fd8f3fc1abec510d888` is not published; controller-defects-db.test.mjs and test-launcher.ts are unavailable on published branch. S70 reports noAuth 401, signed HTTP path reaches PostgREST but HTTP 500, create/list/summary blocked and no SQL readback. Independent execution of real PostgreSQL is blocked in this environment by missing postgres/psql binaries. S71 instructed to diagnose exact local HTTP request and independently execute direct-psql G11/builds checks. No full criterion acceptance increment, no production modification, no cost initiated.
