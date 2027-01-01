# S76 independent regression and P04 schema provenance

Published source commit `eef37e16825e22fd1ec3781c96f19a6b55f6d7f8`; independently retrieved and rehashed 31 Git blobs. Node 24.24.0, local Python ZIP fixture; no real outbound provider requests or production writes.

| Test | Passed | Exit |
|---|---:|---:|
| builds-criteria | 8 | 0 |
| controller-active-guard | 14 | 0 |
| criteria-handler | 3 | 0 |
| diagnostics-criteria | 8 | 0 |
| history-secret-projection | 36 (21+7+6+2) | 0 |
| readiness-phase | 8 | 0 |
| stop-scan-resume | 8 | 0 |
| zip-matrix-binding | 18 | 0 |
| rc18-unit | 11 | 0 |
| Total | 114 | all 0 |

Scope: real module/handler code with synthetic upstreams and Node Deno shim, real fixture ZIP. Not live provider dispatch, live PostgreSQL or current unpushed developer HEAD. No criterion acceptance increment.

S75 developer local HEAD `9754decddfdbc5c8df34a5e37202dd77d21fc07d` reports corrected Request adapter and real defects POST→SQL→list/summary, but RC18/RUNNING remain blocked on absent plan/review tables. Found published staging migration `.ohcc/v7/staging/P04-progress.sql`, blob `17178fee069435803f4b0843ddb1ba571c006e8d`, bytes/SHA256/CRC32 `2202 3748706d9dd114b6869fef0f3d05226b39099f20b375b1aa5136ebb7ad2d53b1 c266a3ed` containing both required tables with FK/RLS. Existing isolated-sql.sql and integration-db.sql use staging migration directly. S76 sent the exact paths; local-only DB, no production deployment or real dispatch.

## Verified source blob SHA-1
- `aac5b7c2cd0bfda2fa64b8d4c101f4360efd02df` `.ohcc/v7/tests/diagnostics-criteria.test.mjs`
- `fb57cda8d1944e42e5867b2e21917703ea7f85ad` `.ohcc/v7/tests/builds-criteria.test.mjs`
- `b742e6ca3715de49fbb1d363cccdffd6702c3a01` `.ohcc/v7/tests/controller-active-guard.test.mjs`
- `e9fa3d03d1e453865286e6a05db86b48957a0f46` `.ohcc/v7/tests/history-secret-projection.test.mjs`
- `449982d8c75798b8a0f400c4e15f3d3cd83dc153` `.ohcc/v7/tests/readiness-phase.test.mjs`
- `6b132abbea25cbf059c2d4c59bcdc01c25b8d747` `.ohcc/v7/tests/stop-scan-resume.test.mjs`
- `0aac496a12e9a2f5014a9f9a3ae0df1fba3b4aec` `.ohcc/v7/tests/zip-matrix-binding.test.mjs`
- `c410112b0c80949bdb13094819c7a288089e1534` `.ohcc/v7/tests/criteria-handler.test.mjs`
- `989f9cb6dd227b3997890bb8385e1c847ebd18ee` `.ohcc/v7/tests/rc18-unit.cjs`
- `51c7686dcf21c27c78e1b4cfd92c94f8f8c1d462` `supabase/functions/openhands-control-center/v7/readiness.mjs`
- `bc420c3ef84e94e7057ead99f6aae77c127f5082` `.ohcc/v7/baseline/RC18/index.ts`
- `08af35076243085c3d2af69178f1cfbb601eeb4f` `supabase/functions/openhands-control-center/v7/stop-delivery.mjs`
- `bfd5fd617a53d749fcee975d9587e4d320ef2200` `supabase/functions/openhands-control-center/v7/diagnostics.mjs`
- `dceabe753ffabe22b593f33cf87d3ea499701ad1` `supabase/functions/openhands-control-center/v7/catalog.mjs`
- `921c6bd0b4aa9ba5bf74c144d2da6273a5877312` `supabase/functions/openhands-control-center/index.ts`
- `b307aa665228948943de9e36f9d1aed1014dd761` `.ohcc/v7/env/qa-matrix-summary.mjs`
- `a822be34884baf3cc30995280332558aadbd2d2d` `supabase/functions/openhands-control-center/v7/builds.mjs`
- `be2b45d9b9ca01d649d8ca98dac8a700df85cbfc` `supabase/functions/openhands-control-center/v7/chat.mjs`
- `0f846d2b7895921faeb93030c3dc3e086ec55527` `supabase/functions/openhands-control-center/v7/report-pipeline.mjs`
- `70925bdbeb49c8b1c49ed89d0149477cfbf84029` `supabase/functions/openhands-control-center/v7/version-manifest.mjs`
- `fb641a8ce6ad10520a396d7ac023e67ad3d4cc75` `supabase/functions/openhands-control-center/v7/verify.mjs`
- `13d96da5fafcdf00a2e49386b443f752aa635efe` `supabase/functions/openhands-control-center/v7/provider-map.mjs`
- `8f8bba454fd419575fc0d95b9db736115f4ad5fe` `supabase/functions/openhands-control-center/v7/history.mjs`
- `473e24ac79231ddfb664c88ad9c230d06122bfed` `supabase/functions/openhands-control-center/v7/defects.mjs`
- `02f64bc0d20ca233d63eef272306d97e6b72c9ad` `supabase/functions/openhands-control-center/v7/redact.mjs`
- `1c5ace796cc2471f6f130eeb71b9c95d9a08fc03` `supabase/functions/openhands-control-center/v7/engineering-dispatch.mjs`
- `cbfac81f658489ae2d20a24a3c628f32d5e9ed79` `supabase/functions/openhands-control-center/v7/reports.mjs`
- `1dc6a084336e525945249bac43654dfc0b0e2c24` `supabase/functions/openhands-control-center/v7/queue.mjs`
- `8a4cafbc1ec2657955efa01c1919c133d8653fae` `supabase/functions/openhands-control-center/v7/binding.mjs`
- `e6932ad3a0213e4a1663f7878ddbe120077f5b18` `supabase/functions/openhands-control-center/v7/confirmed-branch.mjs`
- `0cd3fb6a326314eb98460c3c7436f6f1fc4566a7` `supabase/functions/openhands-control-center/v7/teams.mjs`
