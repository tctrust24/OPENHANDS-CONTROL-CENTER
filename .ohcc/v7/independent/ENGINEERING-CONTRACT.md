# CC7 independent engineering contract
Base: 60151c2a6d31ea7053b13f6a83faea81788c7c5f. Candidate only; no production deployment, no paid calls, no new sandbox. RC18 and STOP-GATE remain mandatory.

## C01 — four commands
DESIGN: produce requirements, navigation, render inventory and acceptance plan; no implementation until owner approval.
DEVELOP: select approved stage and open criteria; verify repository and existing developer; refuse RUNNING.
VERIFY: read pinned source and evidence; execute independent positive and negative tests; never infer PASS from developer claims.
RELEASE: verify approved artifact digest, all gates and owner authorization; otherwise deny.

## C02 — engineering directions
01 requirements; 02 architecture; 03 repository identity; 04 developer identity; 05 versioning; 06 backup; 07 rollback; 08 authentication; 09 authorization; 10 secret handling; 11 model continuity; 12 quota; 13 cost; 14 concurrency; 15 idempotency; 16 discovery; 17 pagination; 18 history; 19 event recovery; 20 reporting; 21 localization; 22 navigation; 23 accessibility; 24 responsive layout; 25 themes; 26 visual assets; 27 functional QA; 28 visual QA; 29 regression; 30 defect registry; 31 attachments; 32 voice; 33 video; 34 Telegram transport; 35 build integrity; 36 release gates; 37 observability; 38 independent acceptance.

## C03–C10
Store approved requirements, stage plan, criterion IDs, renders and evidence in GitHub, with immutable commit references. Navigation precedes rendering: projects → project → developer/status → approved action → confirmation → result/history; global defects, builds, diagnostics and settings. Prototype must expose loading, empty, error, unauthorized, running and finished states. Render inventory: overview, project detail, action confirmation, report, defects, build list, diagnostics, settings; mobile and desktop, supported themes. Actual renders and owner approval remain OPEN. Every stage must identify inputs, outputs, dependencies, negative tests and criterion IDs. No stage admission without approved plan, identity, quota and locks.

## E02/L08 — Russian operator messages
RUNNING: «Разработчик выполняет поручение. Повторный запуск недоступен.»
FINISHED: «Поручение завершено. Требуется проверка результата.»
AUTH: «Ошибка авторизации. Проверьте подключение; токены не изменены.»
QUOTA: «Бесплатная квота не подтверждена. Платный запуск запрещён.»
DIVERGED: «Ветки расходятся. Требуется безопасная интеграция без force-push.»
UNKNOWN: «Состояние не подтверждено. Запуск заблокирован.»

## Acceptance rules
A02/B02/B03: compare deployed identity, repository, branch, exact SHA and authorized developer; missing evidence denies binding. F04/F05/F06/J14: independent reviewer, pinned source, actual test output, expected/observed results, visual reference where relevant. F10: separate release state; require all 109 accepted plus owner authorization. G09/K03: bind defect fix and archive to tested commit and SHA256; reject mismatches. I05/I06: preserve raw result, distinguish delivery/execution/acceptance; contradictions fail closed. L05: unknown costs are unknown, never zero by default. J03/J04: compare approved renders and navigation with actual browser captures, including back, error and disabled states. Final autonomy test: Telegram functions with Control Center developer stopped; do not stop active developer to run it.
