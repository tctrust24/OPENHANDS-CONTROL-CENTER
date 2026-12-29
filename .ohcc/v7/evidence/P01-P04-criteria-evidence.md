# P01-P04 criterion-by-criterion evidence (developer input)

Total 109 criteria: 5 PASS, 104 OPEN. In P01-P04 scope: 41.

Statuses are copied from `.ohcc/v7/acceptance.json`, which was not modified. This table is input for independent review, not an acceptance decision.

| Criterion | Requirement | Phase | Status | Evidence available | Remaining gap |
| --- | --- | --- | --- | --- | --- |
| A01 | Зафиксировать RC18 | P01 | PASS | Existing evidence: .ohcc/v7/baseline/VERIFICATION.json; commit 4e26b237c982a1da5b542358028efd5d72dce7bf | Not re-verified in this session. |
| A02 | Синхронизировать действующий сервер с GitHub | P01 | OPEN | Read-only correspondence: deployed /health returns version 6.0-RC18 and commands 25, equal to the repository VERSION and COMMANDS registry; five pinned blobs match on ohcc-v7-development. | Deployed source bytes, schema and frontend artefact were not read (no service credential, production writes forbidden); full synchronisation stays unproven. |
| A03 | Резервирование и откат | P01 | OPEN | Local rollback rehearsal on real PostgreSQL 17: R01 5 checks, R02 7 checks, exact RC18 backend and pinned RC8 frontend restored; baseline blobs pinned in the repository. | Rollback of the deployed environment was not rehearsed and is forbidden under the STOP-GATE. |
| A04 | Сохранить механизм запуска | P01 | OPEN | Deployed command registry count 25 equals the repository registry; start/help paths covered by the 45 handler checks. | Live launch behaviour was not exercised: launch writes are prohibited. |
| A05 | Сохранить авторизацию и токены | P01 | OPEN | Credentials present but never read or copied; no token, model or profile was changed in this session; provider calls are GET only. | Continuity of the deployed authorisation and token values cannot be attested by the developer. |
| A06 | Сохранить выбранную модель | P01 | OPEN | Active runtime model observed as openhands/deepseek-v4.1-flash with is_subscription false (free proxy); no model switch occurred. | Product-level model preservation criterion needs owner confirmation of the intended model. |
| A07 | Защита RUNNING | P01 | OPEN | RUNNING de-duplication: restored RC18 does not repeat the terminal report, next lifecycle processed additively (R02); a stop notice whose report cannot be built is now still persisted (degraded UNVERIFIED) instead of being lost (call-graph and delivery checks). | Not exercised against the deployed RUNNING environment (no production writes). |
| A08 | Обратная совместимость | P01 | OPEN | Restored RC18 monitor behaviour and Chromium catalog match the baseline; deployed health still reports RC18. | Full deployed backward compatibility is not proven. |
| B01 | Разделить проекты и активные/исторические среды | P02 | OPEN | projectCatalog over 28 real sessions produced 12 projects with 13 identity-unresolved entries and 0 conflicting-active false positives; archived sessions excluded. | UI-level separation and historical/active presentation belong to later phases. |
| B02 | Проверять проект, репозиторий и разработчика | P02 | OPEN | Identity projection uses provider fields selected_repository/selected_branch/execution_status/sandbox_status; missing identity is kept unresolved instead of guessed (13/28). | Developer identity (who owns the session) is not asserted by the adapter and needs product-level evidence. |
| B03 | Разрешать привязки по доказательствам | P02 | OPEN | Binding acceptance requires a 40-hex evidence SHA and matching task id in the candidate handler (covered by 45 handler checks); selection validation rejects foreign environments. | Real binding decisions in production were not performed. |
| B04 | Автообнаружение проектов | P02 | OPEN | discoverCatalog walked the real provider cursors (3 pages) to exactly the same 12 projects as the single-page projection. | AUTO discovery stays disabled by policy; enabling it is out of scope. |
| B05 | Выбор основного разработчика | P02 | PASS | Existing evidence: .ohcc/v7/evidence/P01-P04-colab-integration.json: Native Deno owner-approved select -> actual PostgREST/PostgreSQL -> GET catalog -> Chromium displays saved developer. This criterion tests selection/persistence, not live provider identity (B02/B03 remain OPEN). | Not re-verified in this session. |
| B06 | Приоритеты | P02 | PASS | Existing evidence: .ohcc/v7/evidence/P01-P04-colab-integration.json: Native Deno owner-approved priority 100 persisted and displayed by Chromium; prior PostgreSQL invalid 0 and API 0/101 denied. | Not re-verified in this session. |
| B07 | Общий обзор | P02 | OPEN | Existing evidence:  | Not re-verified in this session. |
| C01 | Четыре комплексные команды ChatGPT | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C02 | 38 инженерных направлений | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C03 | Стандарт GitHub | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C04 | Логика управления до дизайна | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C05 | Интерактивный прототип и утверждение | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C06 | Полный пакет рендеров | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C07 | Сохранение визуальных материалов в GitHub | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C08 | Индивидуальные этапы и задачи | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C09 | Специализированные критерии | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| C10 | Допуск инженерного пакета | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| D01 | Содержательные ответы OpenHands | P03 | OPEN | reconcileEvents accepted the real events of this session (614 at the latest read) with zero duplicates and stable ordering; the full developer answer is preserved after safe redaction (redact.mjs, 10 cases) with a sha256 digest and per-category redaction counts. | Delivery to Telegram was not tested; content quality is a product criterion. |
| D02 | Результат последней сессии | P03 | OPEN | Event ordering and selection helpers are exercised by the 45 handler checks and the 14 monitor/readiness checks. | The last session result rendering in the panel was not verified end to end. |
| D03 | Причина остановки | P03 | OPEN | classifyAgentError maps real provider error kinds/codes into Russian reasons (unit-covered). | Requires a real stopped session of the deployed environment to confirm. |
| D04 | Ошибки и блокеры | P03 | OPEN | Error and blocker reporting exists in the panel code path; this run itself records blockers honestly in env-blockers.json. | Not verified in the deployed UI. |
| D05 | История всех сессий | P03 | OPEN | History recovery adapter enforces per-page task id, non-empty id, advancing checkpoint and bounded pages; own-session history paging verified read-only (7 pages / 614 events in the latest walk, distinct ids, sort held). | Full cross-session history recovery in production is not proven. |
| D06 | Восстановление пропущенных событий | P03 | OPEN | Replay de-duplication proven on real data: re-running reconcileEvents with the same ids accepted 0 new events; a conflicting duplicate is flagged. | Missed-event recovery against a live outage was not simulated. |
| D07 | Различать доставку и выполнение | P03 | OPEN | Delivery state machine distinguishes SENT/UNCERTAIN and never retries ambiguous delivery (unit-covered); real transport blocked. | Telegram delivery cannot be distinguished from execution without an authorised test destination. |
| D08 | Привязка результата к этапу и версии | P03 | OPEN | binding.mjs separates identity from QA. Identity requires the report's OWN plan hash (never substituted) to match the approved plan, the exact repository commit verified through GitHub, a repository match and a version declared by the report; QA requires independent owner-attested reviews for that commit and plan with a sha256 evidence digest. The candidate handler builds every stop report through boundStopReport() and never fills in a missing hash; 24 targeted cases plus 8 real-REST checks (missing hash, wrong hash, fabricated commit, stale build, restoration) and a monitor-path check that the stored report keeps its own hash. | Not verified against the deployed stage/build data, and the deployed version 44 still runs the older report path; verification is therefore candidate-only until an authorised deploy. |
| E01 | Автоотчёт после остановки | P03 | OPEN | Auto-report composition is covered by unit and handler checks. | Sending a report requires the Telegram transport, which is blocked here. |
| E02 | Понятный русский язык | P03 | OPEN | Panel and message render from one Russian field table (21 fields); a fixture test asserts every label and prose value is Russian and that unknown values read «не подтверждено/Не подтверждено» instead of stripping to English. | Full linguistic review by the owner was not performed. |
| E03 | Результаты тестирования | P03 | OPEN | Local test evidence is complete: 12 steps, 158 assertions, plus 24 read-only contract checks. | Test results shown to the owner in the panel were not verified live. |
| E04 | Ошибки и оставшиеся задачи | P03 | OPEN | Remaining tasks and blockers are reported in STATUS.md and env-blockers.json. | Panel rendering not verified. |
| E05 | Изменение готовности | P03 | OPEN | Readiness changes are computed by the readiness adapter (15 fixtures); a stored stop report now carries its binding state (VERIFIED/UNVERIFIED with reasons) instead of silently looking authoritative. | Recording readiness changes in production is forbidden. |
| E06 | Следующее действие | P03 | OPEN | Next step is stated in STATUS.md for every phase. | Panel rendering not verified. |
| E07 | Полный исходный ответ | P03 | OPEN | The full source answer is preserved whole (19648 chars in the long-source test) and only 10 secret categories are replaced; rawSha256 and counts are stored, the message renderer emits the whole preserved text, and a browser check confirms the redacted source rendered from real REST contains no secret. | Real Telegram message body not delivered; chunking of long reports is only unit-covered. |
| E08 | Та же информация в панели | P03 | OPEN | Panel parity is a UI criterion covered by later phases. | Requires the deployed panel and an authorised session. |
| F01 | Фазы и этапы | P04 | OPEN | Phase and stage model is exercised by monitor/readiness checks (14+15) and a reported stage must belong to the approved plan before a report is bound. | Deployed stage data not read. |
| F02 | Выполненные и оставшиеся задачи | P04 | OPEN | Completed and remaining tasks are summarised by the readiness adapter fixtures. | Live project state not read. |
| F03 | Готовность функций | P04 | OPEN | Feature readiness projection covered by 15 readiness fixtures. | Independent judgement of readiness remains with the owner. |
| F04 | Функциональное QA | P04 | OPEN | Functional QA of P01-P04 is exactly this package plus env-qa-run3 / env-qa-clean-restore. | Independent functional QA is not performed by the developer. |
| F05 | Визуальное QA | P04 | OPEN | Chromium rendered the catalog and the smoke page; screenshots stored as evidence. | Visual QA against approved renders belongs to P05 and is not done. |
| F06 | Независимая приёмка | P04 | OPEN | Not developer-decidable. | Independent acceptance by controller/owner is required; no self-certification. |
| F07 | История готовности | P04 | PASS | Existing evidence: .ohcc/v7/evidence/P01-P04-colab-integration.json: Actual PostgREST/PostgreSQL saved progress snapshot, retrieved history used to calculate -33 point delta; Chromium receives persisted readiness snapshot. | Not re-verified in this session. |
| F08 | Не засчитывать неподтверждённое | P04 | OPEN | Unconfirmed items are explicitly marked unresolved or blocked in this package. | Rule compliance is confirmed only by owner review. |
| F09 | Возврат при регрессии | P04 | PASS | Existing evidence: .ohcc/v7/evidence/P01-P04-colab-integration.json: Actual Deno/PostgREST: reviewed PASS became FAIL after controlled report regression, passed=0 and delta=-33; Chromium displays 0/3. | Not re-verified in this session. |
| F10 | Готовность публикации отдельно | P04 | OPEN | Publication readiness is separate from technical readiness by design (release guard checks). | Not evaluated; K-block belongs to P08. |
| G01 | Общий раздел дефектов | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G02 | Реестр проекта | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G03 | Уникальные номера | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G04 | Сохранение в GitHub | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G05 | Скриншоты и файлы | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G06 | Голосовые дефекты | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G07 | Передача выбранных дефектов существующему разработчику | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G08 | Исправление и повторное QA | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G09 | Подтверждение включения в сборку | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| G10 | История закрытия и повторного открытия | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H01 | Кнопочное меню | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H02 | Выбор проекта в чате | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H03 | Запуск без технических команд | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H04 | Нативные голосовые сообщения | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H05 | Изображения и документы | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H06 | Распознавание в бесплатной квоте | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H07 | Подтверждение и редактирование | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| H08 | Отчёты и сборки в чате | P06 | OPEN | - | Outside P01-P04; P06 is frozen until the gate is cleared. |
| I01 | Программные переходы этапов | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I02 | Выбор команды по состоянию | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I03 | Адресные поручения по критериям | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I04 | Бесплатный ИИ после проверки квоты | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I05 | Анализ ответов | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I06 | Противоречия и недостоверность | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I07 | Ручной и AUTO режимы | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I08 | LOCKS и STOP-GATE | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I09 | Предотвращение бессмысленных повторов | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| I10 | Работа без внешнего ИИ | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| J01 | Функциональные проверки | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J02 | Визуальные проверки | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J03 | Сравнение с рендерами | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J04 | Логика управления и навигация | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J05 | Кнопки и сценарии | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J06 | Реальный браузер | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J07 | Звук и голос | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J08 | Видео | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J09 | Изображения | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J10 | Интеграции | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J11 | Безопасность и производительность | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J12 | Адаптивность, языки, темы | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J13 | Регрессия | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| J14 | Независимая приёмка | P05 | OPEN | - | Outside P01-P04; P05 is frozen until the gate is cleared. |
| K01 | Раздел сборок | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| K02 | Актуальные архивы | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| K03 | Связь с протестированной версией | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| K04 | SHA256, CRC и распаковка | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| K05 | TEST и STORE | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| K06 | История версий | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| K07 | Скачивание из панели | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| K08 | Файлы или защищённые ссылки в Telegram | P08 | OPEN | - | Outside P01-P04; P08 is frozen until the gate is cleared. |
| L01 | Журнал ошибок | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| L02 | Ошибки авторизации моделей | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| L03 | Квоты и ресурсы | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| L04 | Подключения OpenHands/GitHub | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| L05 | Расходы по подтверждённому API | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| L06 | Квота анализатора | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| L07 | Запрет платного fallback | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
| L08 | Рекомендуемые действия при ошибках | P07 | OPEN | - | Outside P01-P04; P07 is frozen until the gate is cleared. |
