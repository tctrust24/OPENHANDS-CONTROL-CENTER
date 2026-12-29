# RC18 rollback procedure — not rehearsed
1. Stop promotion of candidate; do not stop OpenHands developers or change tokens.
2. Verify target project ebhvdcncwxymbonwonzh and function openhands-control-center.
3. Verify baseline index.ts blob bc420c3ef84e94e7057ead99f6aae77c127f5082 and deployment metadata version 44, verify_jwt=false. Preserve existing secrets and configuration.
4. Before any promotion, capture frontend and database schema compatibility; require additive migrations or a separately tested rollback. No destructive migration.
5. Rehearse restoring baseline in isolated runtime with synthetic secrets and mocked external calls. Verify health, authorization, launch guards and frontend compatibility.
6. Only if production rollback is necessary, redeploy exact baseline source and restore matching frontend if changed; do not rotate secrets or alter webhook/cron. Verify health, source readback and owner read-only self-test. No live developer launch for verification.
7. Record results; if any mismatch, stop promotion and diagnose. No production rollback performed now.
