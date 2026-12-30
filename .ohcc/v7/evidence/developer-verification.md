# Developer verification — all 109 criteria

Developer evidence only; acceptance.json is read-only here and independent acceptance stays with the controller/owner.

Tested commit `69514bc1be99772a6651fbcfec756c0d28ceeb34` (tree `56bb6be85f27`) on `ohcc-v7-development`, source worktree dirty before the run: False, generated 2026-12-30T12:54:08Z.

Bound matrix run `.ohcc/v7/evidence/env-qa-20261230T124845Z.json` (51 steps, 790 assertions, 0 failed, commit `69514bc1be99772a6651fbcfec756c0d28ceeb34`).

Counts: ACCEPTED_BY_OWNER=12, BLOCKED=2, VERIFIED_LOCALLY=95

| Criterion | Requirement | Acceptance | Developer verdict | Evidence / reason |
|---|---|---|---|---|
| A01 | Зафиксировать RC18 | PASS | ACCEPTED_BY_OWNER |  |
| A02 | Синхронизировать действующий сервер с GitHub | OPEN | BLOCKED | Synchronising the deployed server with GitHub needs the production service credential and a deployment action; both are outside the STOP-GATE. The unauthenticated call is refused with 401, which is recorded. |
| A03 | Резервирование и откат | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-gap-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| A04 | Сохранить механизм запуска | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-handler.test.mjs |
| A05 | Сохранить авторизацию и токены | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-handler.test.mjs |
| A06 | Сохранить выбранную модель | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| A07 | Защита RUNNING | PASS | ACCEPTED_BY_OWNER |  |
| A08 | Обратная совместимость | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-handler.test.mjs |
| B01 | Разделить проекты и активные/исторические среды | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| B02 | Проверять проект, репозиторий и разработчика | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| B03 | Разрешать привязки по доказательствам | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| B04 | Автообнаружение проектов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| B05 | Выбор основного разработчика | PASS | ACCEPTED_BY_OWNER |  |
| B06 | Приоритеты | PASS | ACCEPTED_BY_OWNER |  |
| B07 | Общий обзор | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| C01 | Четыре комплексные команды ChatGPT | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/teams-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C02 | 38 инженерных направлений | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/teams-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C03 | Стандарт GitHub | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/teams-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C04 | Логика управления до дизайна | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/teams-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C05 | Интерактивный прототип и утверждение | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-gap-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C06 | Полный пакет рендеров | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/visual-package.test.mjs, node .ohcc/v7/tests/renders-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C07 | Сохранение визуальных материалов в GitHub | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/visual-package.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C08 | Индивидуальные этапы и задачи | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/teams-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C09 | Специализированные критерии | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/teams-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| C10 | Допуск инженерного пакета | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/teams-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| D01 | Содержательные ответы OpenHands | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| D02 | Результат последней сессии | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| D03 | Причина остановки | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| D04 | Ошибки и блокеры | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| D05 | История всех сессий | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| D06 | Восстановление пропущенных событий | PASS | ACCEPTED_BY_OWNER |  |
| D07 | Различать доставку и выполнение | PASS | ACCEPTED_BY_OWNER |  |
| D08 | Привязка результата к этапу и версии | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| E01 | Автоотчёт после остановки | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| E02 | Понятный русский язык | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| E03 | Результаты тестирования | PASS | ACCEPTED_BY_OWNER |  |
| E04 | Ошибки и оставшиеся задачи | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| E05 | Изменение готовности | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| E06 | Следующее действие | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| E07 | Полный исходный ответ | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| E08 | Та же информация в панели | PASS | ACCEPTED_BY_OWNER |  |
| F01 | Фазы и этапы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| F02 | Выполненные и оставшиеся задачи | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| F03 | Готовность функций | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| F04 | Функциональное QA | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-ui-evidence.test.mjs |
| F05 | Визуальное QA | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-ui-evidence.test.mjs |
| F06 | Независимая приёмка | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-gap-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| F07 | История готовности | PASS | ACCEPTED_BY_OWNER |  |
| F08 | Не засчитывать неподтверждённое | PASS | ACCEPTED_BY_OWNER |  |
| F09 | Возврат при регрессии | PASS | ACCEPTED_BY_OWNER |  |
| F10 | Готовность публикации отдельно | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| G01 | Общий раздел дефектов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs, node .ohcc/v7/tests/defects-panel-browser.test.mjs |
| G02 | Реестр проекта | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs, node .ohcc/v7/tests/defects-panel-browser.test.mjs |
| G03 | Уникальные номера | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs |
| G04 | Сохранение в GitHub | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs |
| G05 | Скриншоты и файлы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs |
| G06 | Голосовые дефекты | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs |
| G07 | Передача выбранных дефектов существующему разработчику | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs, node .ohcc/v7/tests/defects-panel-browser.test.mjs |
| G08 | Исправление и повторное QA | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs, node .ohcc/v7/tests/defects-panel-browser.test.mjs |
| G09 | Подтверждение включения в сборку | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs, node .ohcc/v7/tests/defects-panel-browser.test.mjs, node .ohcc/v7/tests/builds-persistence.test.mjs |
| G10 | История закрытия и повторного открытия | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/defects-criteria.test.mjs, node .ohcc/v7/tests/defects-panel-browser.test.mjs |
| H01 | Кнопочное меню | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/chat-criteria.test.mjs |
| H02 | Выбор проекта в чате | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/chat-criteria.test.mjs |
| H03 | Запуск без технических команд | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/chat-criteria.test.mjs |
| H04 | Нативные голосовые сообщения | OPEN | BLOCKED | A native Telegram voice message needs a real bot with an authorised test destination; the intake path is proven. |
| H05 | Изображения и документы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/chat-criteria.test.mjs |
| H06 | Распознавание в бесплатной квоте | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-gap-criteria.test.mjs |
| H07 | Подтверждение и редактирование | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/chat-criteria.test.mjs |
| H08 | Отчёты и сборки в чате | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/chat-criteria.test.mjs |
| I01 | Программные переходы этапов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I02 | Выбор команды по состоянию | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I03 | Адресные поручения по критериям | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I04 | Бесплатный ИИ после проверки квоты | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/ai-adapter.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I05 | Анализ ответов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/ai-adapter.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I06 | Противоречия и недостоверность | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/ai-adapter.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I07 | Ручной и AUTO режимы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I08 | LOCKS и STOP-GATE | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I09 | Предотвращение бессмысленных повторов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| I10 | Работа без внешнего ИИ | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs, node .ohcc/v7/tests/ai-adapter.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| J01 | Функциональные проверки | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs |
| J02 | Визуальные проверки | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs, node .ohcc/v7/tests/renders-browser.test.mjs |
| J03 | Сравнение с рендерами | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-ui-evidence.test.mjs |
| J04 | Логика управления и навигация | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs |
| J05 | Кнопки и сценарии | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs |
| J06 | Реальный браузер | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs |
| J07 | Звук и голос | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-ui-evidence.test.mjs |
| J08 | Видео | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-ui-evidence.test.mjs |
| J09 | Изображения | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/renders-browser.test.mjs |
| J10 | Интеграции | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-gap-criteria.test.mjs |
| J11 | Безопасность и производительность | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs |
| J12 | Адаптивность, языки, темы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs |
| J13 | Регрессия | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/product-qa-browser.test.mjs |
| J14 | Независимая приёмка | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/cc7-ui-evidence.test.mjs |
| K01 | Раздел сборок | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K02 | Актуальные архивы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K03 | Связь с протестированной версией | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs, node .ohcc/v7/tests/builds-persistence.test.mjs |
| K04 | SHA256, CRC и распаковка | PASS | ACCEPTED_BY_OWNER |  |
| K05 | TEST и STORE | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K06 | История версий | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K07 | Скачивание из панели | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K08 | Файлы или защищённые ссылки в Telegram | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| L01 | Журнал ошибок | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| L02 | Ошибки авторизации моделей | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| L03 | Квоты и ресурсы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| L04 | Подключения OpenHands/GitHub | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| L05 | Расходы по подтверждённому API | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| L06 | Квота анализатора | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/ai-adapter.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| L07 | Запрет платного fallback | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/ai-adapter.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
| L08 | Рекомендуемые действия при ошибках | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs, node .ohcc/v7/tests/criteria-kinds.test.mjs |
