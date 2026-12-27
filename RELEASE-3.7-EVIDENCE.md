# OHCC 3.7 — 2026-12-27
- Supabase Edge v19 ACTIVE; production /health HTTP 200 returned 3.7, 25 commands, APPROVED_ONLY (request 1994).
- Unauthenticated approval HTTP 401 (1995); anon/authenticated cannot execute registration RPC, service role can. Rollback gate test did not create an EDS approval.
- GitHub Pages HTTP 200, new approval form present (1999). UI commit 019fb279a6fcfbeb44a23e864ead5b2c69c32f64, backend eddf6e7a911078f6f7e1ced3319166ec779ff5bb, migration 6d9a355f4917a5b5c035e1c1215e5eeb33bcfcf0.
- Monitor continues observing 26 environments at 14:57 UTC. Tests: existing 25 command routes, authorization, write gates, notification delivery mocks, EDS adapter, owner intent pending/registered distinction.
- Existing EDS settings/source, Telegram token and webhook unchanged. No new environment, paid service or actual approval created. Live launch E2E is NOT confirmed; absent current EDS approvals, missing fresh verified source and earlier provider HTTP 403 remain distinct conditions. No bypass or fabricated verification.
