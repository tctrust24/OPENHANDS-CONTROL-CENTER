# CC7.0 — 109 критериев: доказательства и блокеры

Проверенный коммит таблицы: 94d53aa0a188319f5d9cd6f7655d12bb7aca66f4  
Ветка: cc7-independent-engineering  
Рабочее дерево чистое на момент прогона: True  
Итог: 109 критериев — VERIFIED_LOCALLY 96, ACCEPTED_BY_OWNER 11, BLOCKED 2, OPEN 0.

Статус PASS в acceptance.json присваивает только владелец/контролёр. Здесь PASS не присваивается.

| ID | Требование | Вердикт разработчика | Доказательство |
|---|---|---|---|
| A01 | Зафиксировать RC18 | ACCEPTED_BY_OWNER | .ohcc/v7/baseline/VERIFICATION.json<br>commit 4e26b237c982a1da5b542358028efd5d72dce7bf |
| A02 | Синхронизировать действующий сервер с GitHub | BLOCKED | .ohcc/v7/evidence/env-blockers.json |
| A03 | Резервирование и откат | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-labelled-evidence-for-the-remaining-criteria.log |
| A04 | Сохранить механизм запуска | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-handler-parity-and-launch-gate.log |
| A05 | Сохранить авторизацию и токены | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-handler-parity-and-launch-gate.log |
| A06 | Сохранить выбранную модель | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| A07 | Защита RUNNING | ACCEPTED_BY_OWNER | .ohcc/v7/controller/controller-active-guard-results.json (42e518dc460b0a96bf290bc20bcfb346fbd0c585): independent 11/11 native Deno HTTP on 24d83afdf22a5a26e61d51c63d2856ae919b66af; active lifecycle states and duplicate/owner negative checks; no external writes. Revalidate upon handler changes; not deployment approval.<br>.ohcc/v7/baseline/P01-guard-results.json: baseline sibling and pagination saf |
| A08 | Обратная совместимость | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-handler-parity-and-launch-gate.log |
| B01 | Разделить проекты и активные/исторические среды | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| B02 | Проверять проект, репозиторий и разработчика | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| B03 | Разрешать привязки по доказательствам | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| B04 | Автообнаружение проектов | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| B05 | Выбор основного разработчика | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: Native Deno owner-approved select -> actual PostgREST/PostgreSQL -> GET catalog -> Chromium displays saved developer. This criterion tests selection/persistence, not live provider identity (B02/B03 remain OPEN). |
| B06 | Приоритеты | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: Native Deno owner-approved priority 100 persisted and displayed by Chromium; prior PostgreSQL invalid 0 and API 0/101 denied. |
| B07 | Общий обзор | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| C01 | Четыре комплексные команды ChatGPT | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P05-teams-directions-standard-and-admission-gate.log |
| C02 | 38 инженерных направлений | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P05-teams-directions-standard-and-admission-gate.log |
| C03 | Стандарт GitHub | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P05-teams-directions-standard-and-admission-gate.log |
| C04 | Логика управления до дизайна | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P05-teams-directions-standard-and-admission-gate.log |
| C05 | Интерактивный прототип и утверждение | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-labelled-evidence-for-the-remaining-criteria.log |
| C06 | Полный пакет рендеров | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-visual-package-completeness-and-hashes.log<br>.ohcc/v7/evidence/verify-real-Chromium-renders-with-PNG-hashes.log |
| C07 | Сохранение визуальных материалов в GitHub | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-visual-package-completeness-and-hashes.log |
| C08 | Индивидуальные этапы и задачи | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P05-teams-directions-standard-and-admission-gate.log |
| C09 | Специализированные критерии | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P05-teams-directions-standard-and-admission-gate.log |
| C10 | Допуск инженерного пакета | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P05-teams-directions-standard-and-admission-gate.log |
| D01 | Содержательные ответы OpenHands | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log<br>.ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| D02 | Результат последней сессии | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log<br>.ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| D03 | Причина остановки | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log<br>.ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| D04 | Ошибки и блокеры | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log<br>.ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| D05 | История всех сессий | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| D06 | Восстановление пропущенных событий | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: Real database durable queue after provider fixture 503, recovered two pages; actual provider cursor contract remains OPEN.<br>.ohcc/v7/evidence/P01-rollback-colab.json: Official OpenHands cursor contract agrees with cloud history retrieval; actual multi-page recovery remains OPEN.<br>.ohcc/v7/controller/stop-scan-native-results.json (a9b7ad3249750b |
| D07 | Различать доставку и выполнение | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: One simulated delivery plus repeat scan without duplicates; actual execution/delivery semantics remain OPEN.<br>Independent executable re-run exact commit 2ae3ec1a3b1ee59ab7254c2befdb7514df3465ff: .ohcc/v7/controller/ninth-developer-acceptance.json (53 assertions PASS, 65/65 source pins). Developer's native logs PANEL1/CN1/I01/DB2 verified; D07 rea |
| D08 | Привязка результата к этапу и версии | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log<br>.ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| E01 | Автоотчёт после остановки | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| E02 | Понятный русский язык | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| E03 | Результаты тестирования | ACCEPTED_BY_OWNER | Independent executable re-run exact commit 2ae3ec1a3b1ee59ab7254c2befdb7514df3465ff: .ohcc/v7/controller/ninth-developer-acceptance.json (53 assertions PASS, 65/65 source pins). Developer's native logs PANEL1/CN1/I01/DB2 verified; D07 real PostgreSQL queue state/REST and Chromium display are separate from execution, E03 explicit test-results projection and unknown case; external actual Telegram de |
| E04 | Ошибки и оставшиеся задачи | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| E05 | Изменение готовности | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log<br>.ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| E06 | Следующее действие | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log<br>.ohcc/v7/evidence/verify-P03-P04-report-panel.log |
| E07 | Полный исходный ответ | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| E08 | Та же информация в панели | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: Chromium retrieved report and events through real Deno/PostgREST; complete live content parity remains OPEN.<br>.ohcc/v7/controller/controller-ninth-native-results.json (7446623cbf5ce1c312265ff8ea5489b26ac09e44), independently executed on 452459d5c6d049e289a3cf2716b8190e141a8246 plus three audit patches, handler blob 2d11fae3b4b362f7aa1da6104698dfc |
| F01 | Фазы и этапы | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| F02 | Выполненные и оставшиеся задачи | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| F03 | Готовность функций | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| F04 | Функциональное QA | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-UI-evidence-journey-visuals-render-compare-audio-video.log |
| F05 | Визуальное QA | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-UI-evidence-journey-visuals-render-compare-audio-video.log |
| F06 | Независимая приёмка | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-labelled-evidence-for-the-remaining-criteria.log |
| F07 | История готовности | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: Actual PostgREST/PostgreSQL saved progress snapshot, retrieved history used to calculate -33 point delta; Chromium receives persisted readiness snapshot. |
| F08 | Не засчитывать неподтверждённое | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: Wrong plan and digest, unconfirmed review rejected; actual independent evidence review remains OPEN.<br>.ohcc/v7/evidence/P01-rollback-colab.json: Real GitHub connector verified exact file bytes/blob; candidate live evidence validation and independent acceptance remain OPEN.<br>Independent native Deno/PostgreSQL/PostgREST tests: .ohcc/v7/controller |
| F09 | Возврат при регрессии | ACCEPTED_BY_OWNER | .ohcc/v7/evidence/P01-P04-colab-integration.json: Actual Deno/PostgREST: reviewed PASS became FAIL after controlled report regression, passed=0 and delta=-33; Chromium displays 0/3. |
| F10 | Готовность публикации отдельно | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P01-P04-criterion-logic.log |
| G01 | Общий раздел дефектов | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log<br>.ohcc/v7/evidence/verify-P06-defect-registry-in-Chromium.log |
| G02 | Реестр проекта | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log<br>.ohcc/v7/evidence/verify-P06-defect-registry-in-Chromium.log |
| G03 | Уникальные номера | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log |
| G04 | Сохранение в GitHub | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log |
| G05 | Скриншоты и файлы | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log |
| G06 | Голосовые дефекты | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log |
| G07 | Передача выбранных дефектов существующему разработчику | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log<br>.ohcc/v7/evidence/verify-P06-defect-registry-in-Chromium.log |
| G08 | Исправление и повторное QA | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log<br>.ohcc/v7/evidence/verify-P06-defect-registry-in-Chromium.log |
| G09 | Подтверждение включения в сборку | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log<br>.ohcc/v7/evidence/verify-P06-defect-registry-in-Chromium.log<br>.ohcc/v7/evidence/verify-build-source-artifact-identity-and-real-PostgreSQL-manifest.log |
| G10 | История закрытия и повторного открытия | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P06-defect-registry-on-PostgreSQL-and-git.log<br>.ohcc/v7/evidence/verify-P06-defect-registry-in-Chromium.log |
| H01 | Кнопочное меню | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-chat-surface-menu-picker-launch-attachments-confirm-and-report-file.log |
| H02 | Выбор проекта в чате | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-chat-surface-menu-picker-launch-attachments-confirm-and-report-file.log |
| H03 | Запуск без технических команд | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-chat-surface-menu-picker-launch-attachments-confirm-and-report-file.log |
| H04 | Нативные голосовые сообщения | BLOCKED | .ohcc/v7/evidence/env-blockers.json |
| H05 | Изображения и документы | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-chat-surface-menu-picker-launch-attachments-confirm-and-report-file.log |
| H06 | Распознавание в бесплатной квоте | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-labelled-evidence-for-the-remaining-criteria.log |
| H07 | Подтверждение и редактирование | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-chat-surface-menu-picker-launch-attachments-confirm-and-report-file.log |
| H08 | Отчёты и сборки в чате | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-chat-surface-menu-picker-launch-attachments-confirm-and-report-file.log |
| I01 | Программные переходы этапов | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log |
| I02 | Выбор команды по состоянию | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log |
| I03 | Адресные поручения по критериям | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log |
| I04 | Бесплатный ИИ после проверки квоты | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log<br>.ohcc/v7/evidence/verify-free-AI-adapter-offline-analysis-and-refusals.log |
| I05 | Анализ ответов | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-free-AI-adapter-offline-analysis-and-refusals.log |
| I06 | Противоречия и недостоверность | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log<br>.ohcc/v7/evidence/verify-free-AI-adapter-offline-analysis-and-refusals.log |
| I07 | Ручной и AUTO режимы | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log |
| I08 | LOCKS и STOP-GATE | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log |
| I09 | Предотвращение бессмысленных повторов | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log |
| I10 | Работа без внешнего ИИ | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-controller.log<br>.ohcc/v7/evidence/verify-free-AI-adapter-offline-analysis-and-refusals.log |
| J01 | Функциональные проверки | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log |
| J02 | Визуальные проверки | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log<br>.ohcc/v7/evidence/verify-real-Chromium-renders-with-PNG-hashes.log |
| J03 | Сравнение с рендерами | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-UI-evidence-journey-visuals-render-compare-audio-video.log |
| J04 | Логика управления и навигация | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log |
| J05 | Кнопки и сценарии | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log |
| J06 | Реальный браузер | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log |
| J07 | Звук и голос | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-UI-evidence-journey-visuals-render-compare-audio-video.log |
| J08 | Видео | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-UI-evidence-journey-visuals-render-compare-audio-video.log |
| J09 | Изображения | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-real-Chromium-renders-with-PNG-hashes.log |
| J10 | Интеграции | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-labelled-evidence-for-the-remaining-criteria.log |
| J11 | Безопасность и производительность | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log |
| J12 | Адаптивность, языки, темы | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log |
| J13 | Регрессия | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-product-QA-matrix-in-Chromium.log |
| J14 | Независимая приёмка | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-UI-evidence-journey-visuals-render-compare-audio-video.log |
| K01 | Раздел сборок | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log |
| K02 | Актуальные архивы | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log |
| K03 | Связь с протестированной версией | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log<br>.ohcc/v7/evidence/verify-build-source-artifact-identity-and-real-PostgreSQL-manifest.log |
| K04 | SHA256, CRC и распаковка | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log |
| K05 | TEST и STORE | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log |
| K06 | История версий | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log |
| K07 | Скачивание из панели | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log |
| K08 | Файлы или защищённые ссылки в Telegram | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P08-builds.log |
| L01 | Журнал ошибок | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log |
| L02 | Ошибки авторизации моделей | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log |
| L03 | Квоты и ресурсы | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log |
| L04 | Подключения OpenHands/GitHub | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log |
| L05 | Расходы по подтверждённому API | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log |
| L06 | Квота анализатора | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log<br>.ohcc/v7/evidence/verify-free-AI-adapter-offline-analysis-and-refusals.log |
| L07 | Запрет платного fallback | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log<br>.ohcc/v7/evidence/verify-free-AI-adapter-offline-analysis-and-refusals.log |
| L08 | Рекомендуемые действия при ошибках | VERIFIED_LOCALLY | .ohcc/v7/evidence/verify-P07-diagnostics.log |
