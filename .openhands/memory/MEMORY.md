# Project memory — SOVA-CHATGPT-SCREEN-CAPTURE

- Editions: `src/local` (LOCAL, unrestricted, no licence code) and `src/cws` (store
  build, ExtensionPay product `chatgpt-screen-capture-pro`, FREE/PRO quota machine in
  `src/cws/license.js`). Baseline zips in `baseline/` are immutable; `main` and the
  baseline branch must stay untouched. Work happens on `development/1.7.9-1.8.7`.
- Full QA order: `python3 tools/check_static.py`, `node tools/qa/unit.mjs`,
  `CSC_QA_HEADED=1 CSC_QA_EDITIONS=local,cws node tools/qa/run_qa.mjs`,
  `python3 tools/make_report.py`, `python3 tools/verify_build.py` (re-runs
  `build.py --pack` and repacks with the fresh QA-REPORT.md), `python3 tools/check_store.py`.
  `make_report.py` must run before `verify_build.py`/pack build: the pack embeds
  QA-REPORT.md. `make_report.py` reads the source-audit map from `qa/code-completion.json`
  (produced by `python3 tools/audit_code.py`, 63/63 DONE) to fill CODE_COMPLETION/OWNER-QA.
- After any QA-REPORT/docs change, rerun `verify_build.py` once so the pack and
  dist/SHA256SUMS.json embed the final content, then commit (pack hash goes in the
  commit message, not in the pack itself).
- Screen capture scenarios need a real display: Xvfb on `:99` plus `CSC_QA_HEADED=1`
  (auto desktop-capture source). For real OS-level keys (native `chrome.commands`
  Alt+Shift+1..4, Alt+D split) Openbox must be running on `:99`
  (`openbox` + `xdotool`); windowactivate needs a window manager or it errors.
  C03W (real window-source picker) is NOT automatable here and honestly returns NOT_RUN.
- `run_qa.mjs` writes per-edition reports (`runtime-local.json`, `runtime-cws.json`) and a
  merged `runtime.json`. Archive smoke of the built ZIPs: extract each zip, run
  `CSC_QA_SOURCE_{LOCAL,CWS}=<dir> CSC_QA_EDITIONS=local|cws CSC_QA_REPORT_SUFFIX=archive-<ed>
  CSC_QA_ONLY=B01,C02,T01,T06,E03,E05(< ,R03 for cws)> node tools/qa/run_qa.mjs`, then trim
  the auto-appended R02/R03 rows to keep the 6+6 PASS archive shape (12 rows).
- L04: the first scroll part can be committed before the finishing capture records the
  lifetime trial, so wait for `status().scrollTrialUsed` instead of polling once.
- Runtime evidence: `qa/reports/*.json`; `qa/scenarios.json` statuses are written back
  from the executed reports by `make_report.py`. R02 (authenticated live ChatGPT) has
  no credentials here and must stay NOT_RUN with its reason.
- Final values (2026-12-27 closure): static 176/176, unit 110/110, runtime 93 rows
  (90 PASS/0 FAIL/3 NOT_RUN), archive smoke 12/12, build 23/23, store 11/11, i18n 0
  mismatches (LOCAL 44/CWS 52). Deterministic zips:
  LOCAL `cf905e3df72c…`, CWS `e802973b391d…`, pack hash recorded in dist/SHA256SUMS.json.
- See `.openhands/memory/2026-12-26.md` for hotkey root cause and port details.
- Plan-gated formats in tests must go through `DOWNLOAD`/`DOWNLOAD_ZIP`: `MEM_EXPORT` is
  answered by the offscreen document, whose entitlement snapshot only comes from the `policy`
  field the worker attaches, so a direct workspace call always sees the fail-closed FREE state.
- Chrome's own site-access permission bubble IS automatable (2026-12-29): disposable
  `--user-data-dir` + copy of the extension, click the product toggle, raise the browser window
  with `xdotool search --onlyvisible --name <unique tab title>` + `windowactivate` (needs a WM:
  `openbox`), `import -window root` screenshot, `convert -resize 200%` + `tesseract --psm 11 tsv`,
  then a real `xdotool click` on the `Allow` label (en/es/ru/fr/de). Coordinates from TSV are in
  2x pixels: divide by 2.
- `unzip` is NOT installed in this sandbox; extract archives with `python3 -c "zipfile..."`.
- Gate map for CWS (all `pro_required` on FREE): worker `background.js` cases
  START_CAPTURE→reserveCapture, SPLIT→gateSplit, DOWNLOAD/DOWNLOAD_ZIP/HISTORY_EXPORT→gateExport,
  CHAT_IMPORT→preflightTransfer/transfer, SEND_ATTACHED→allowExisting, SET_PREFS→gateHistoryLimit
  +gateHotkeys, HOTKEY_TRIGGER→hotkeysAllowed, MARK_SENT→gateHistoryLimit clamp; offscreen
  `MEM_EXPORT(_ZIP)`, `MEM_HIST_EXPORT_ZIP`, `MEM_SPLIT` re-check via `CSC_POLICY.allows`.
  `MEM_*` messages bypass the worker entirely, so the offscreen boundary is the real gate there.

## OPENHANDS-CONTROL-CENTER (OHCC 7.0)
- Repo `tctrust24/OPENHANDS-CONTROL-CENTER`; work only on `ohcc-v7-development`, `main` must
  stay `9bacc2c`. Acceptance lives in `.ohcc/v7/acceptance.json` (109 criteria, 5 PASS/104 OPEN);
  developer runs never certify — never edit statuses.
- Zero-cost env is reproducible: `bash .ohcc/v7/env/bootstrap.sh` then
  `bash .ohcc/v7/env/qa-runner.sh <stamp>` (12 steps, 158 assertions). Pins in
  `.ohcc/v7/env/environment-lock.json`. Prefix `$HOME/.ohcc-env`, PG on 127.0.0.1:55432.
- Sandbox quirks learned: Chromium needs the `chromium-sandbox` apt package (no unprivileged
  userns) and the Playwright MCP needs `/opt/google/chrome/chrome` (symlink to
  /usr/lib/chromium/chromium). Deno refuses to spawn a child while `LD_LIBRARY_PATH` is set
  (sandbox exports it) — `env -u LD_LIBRARY_PATH -u LD_LIBRARY_PATH_ORIG`.
- `rollback-native.mjs` guards `OHCC_DEPLOY_DIR` to `/tmp/ohcc-rollback.*`; QA fixtures create
  cluster-global roles, so drop QA databases *and* roles before re-running.
- Real Telegram and Supabase credentials are absent: delivery and deployed-config criteria must
  stay OPEN/BLOCKED, never faked. Provider pagination is verifiable read-only with
  `OPENHANDS_API_KEY` via `.ohcc/v7/env/readonly-verify.py`.
