# OHCC 6.0-RC2 — 27.12.2026

Release candidate, NOT FINAL. Telegram-specific Supabase ebhvdcncwxymbonwonzh, Edge Function version 9, active. No modification of other controllers, no new OpenHands tasks or stopping existing developers.

## Verified
- Production /health HTTP 200: 6.0-RC2, 25 commands, APPROVED_ONLY.
- Private function log OHCC_HEALTH at 21:14:48 UTC: manualEnabled=true, autoEnabled=false. Owner's configuration change verified.
- Production unauthenticated quick_launch rejected (HTTP 401).
- 14/14 mocked client tests passed, including guided policy validation, fresh approval, cancel/no dispatch, missing documents, global disabled, uncertain cost. Previous RC1 backend 58 mocked tests were documented; entire previous backend suite not rerun here. Current backend code differs in version and diagnostic logging only; local health and unauthorized POST passed.
- main index.html commit 83431a224c719609cc7d2a16a7252cb4b16a9842; backend commit a8d0ab5698e2950875e8482834f4fe6e8561583c. Client tests be63184803d923bdcb9535f2f809dc98838a670d.
- GitHub Pages live readback confirmed 6.0-RC2 and exact SHA256 c2f05cfd5cf3863134e3065389be88c21d9f6ea5efc08bd335d3e83a3f4b9499, matching tested local HTML.
- Monitor requests HTTP 200 every 5 minutes (observed up to 21:10 UTC). This does not establish real launch.

## Outstanding live acceptance
- 26 sessions in policy registry; 14 identified repository/branch; 1 pre-authorized policy; 0 journal operations. Screen Capture task c0549b54-3041-4f2e-8431-e51cfd24c380 reports execution ERROR and sandbox RUNNING. AGENTS.md in target branch confirms existing approved scope including autonomous work and testing, no paid resources, no CWS release, final mandatory QA gate. Owner-specific Telegram approval and route checks are still required.
- Real Telegram signed user interaction, live preview, actual accepted/verified dispatch, and subsequent report are not yet observed. Do not label FINAL or guarantee all-project launch before these pass. Do not bypass limitations or claim unavailable cost evidence.
