# Developer verification — all 109 criteria

Developer evidence only; acceptance.json is read-only here and independent acceptance stays with the controller/owner.

Counts: ACCEPTED_BY_OWNER=5, BLOCKED=49, VERIFIED_LOCALLY=55

| Criterion | Requirement | Acceptance | Developer verdict | Evidence / reason |
|---|---|---|---|---|
| A01 | Зафиксировать RC18 | PASS | ACCEPTED_BY_OWNER |  |
| A02 | Синхронизировать действующий сервер с GitHub | OPEN | BLOCKED | Deployed source bytes and schema need the Supabase service credential; production reads are outside the STOP-GATE. |
| A03 | Резервирование и откат | OPEN | BLOCKED | Rollback of the deployed environment is a production action; only the local rehearsal is allowed. |
| A04 | Сохранить механизм запуска | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-handler.test.mjs |
| A05 | Сохранить авторизацию и токены | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-handler.test.mjs |
| A06 | Сохранить выбранную модель | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| A07 | Защита RUNNING | OPEN | VERIFIED_LOCALLY | env -u LD_LIBRARY_PATH -u LD_LIBRARY_PATH_ORIG deno run --allow-net=127.0.0.1:8000,app.all-hands.dev,ebhvdcncwxymbonwonzh.supabase.co --allow-env --allow-read .ohcc/v7/controller/controller-active-guard.test.mjs |
| A08 | Обратная совместимость | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-handler.test.mjs |
| B01 | Разделить проекты и активные/исторические среды | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| B02 | Проверять проект, репозиторий и разработчика | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| B03 | Разрешать привязки по доказательствам | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| B04 | Автообнаружение проектов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| B05 | Выбор основного разработчика | PASS | ACCEPTED_BY_OWNER | Live identity of deployed sessions is provider data; the mapping is proven, the deployed values are not read. |
| B06 | Приоритеты | PASS | ACCEPTED_BY_OWNER | Deployed priority values are production data; the local persistence is proven. |
| B07 | Общий обзор | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| C01 | Четыре комплексные команды ChatGPT | OPEN | BLOCKED | Design and prototype work needs owner approval of the design direction first. |
| C02 | 38 инженерных направлений | OPEN | BLOCKED | 38 directions are a design deliverable that the owner must approve. |
| C03 | Стандарт GitHub | OPEN | BLOCKED | GitHub design standard is an owner decision. |
| C04 | Логика управления до дизайна | OPEN | BLOCKED | Prototype pages need an approved design direction. |
| C05 | Интерактивный прототип и утверждение | OPEN | BLOCKED | Approval is an owner action by definition. |
| C06 | Полный пакет рендеров | OPEN | BLOCKED | Renders need the approved prototype. |
| C07 | Сохранение визуальных материалов в GitHub | OPEN | BLOCKED | Design system is a design deliverable pending approval. |
| C08 | Индивидуальные этапы и задачи | OPEN | BLOCKED | Stage and task cards depend on the approved design. |
| C09 | Специализированные критерии | OPEN | BLOCKED | Specialised criteria are an owner decision. |
| C10 | Допуск инженерного пакета | OPEN | BLOCKED | The admission package needs C01-C09. |
| D01 | Содержательные ответы OpenHands | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| D02 | Результат последней сессии | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| D03 | Причина остановки | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| D04 | Ошибки и блокеры | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| D05 | История всех сессий | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| D06 | Восстановление пропущенных событий | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| D07 | Различать доставку и выполнение | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| D08 | Привязка результата к этапу и версии | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| E01 | Автоотчёт после остановки | OPEN | BLOCKED | Generation and queueing are proven; the transport needs an authorised Telegram test recipient. |
| E02 | Понятный русский язык | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| E03 | Результаты тестирования | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| E04 | Ошибки и оставшиеся задачи | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| E05 | Изменение готовности | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| E06 | Следующее действие | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| E07 | Полный исходный ответ | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| E08 | Та же информация в панели | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs, node .ohcc/v7/tests/criteria-panel-browser.test.mjs |
| F01 | Фазы и этапы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| F02 | Выполненные и оставшиеся задачи | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| F03 | Готовность функций | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| F04 | Функциональное QA | OPEN | BLOCKED | Owner-attested review of the current build cannot be produced by the developer. |
| F05 | Визуальное QA | OPEN | BLOCKED | Owner-attested review records are owner data. |
| F06 | Независимая приёмка | OPEN | BLOCKED | Independent acceptance is an owner action. |
| F07 | История готовности | PASS | ACCEPTED_BY_OWNER | Deployed owner review is owner data. |
| F08 | Не засчитывать неподтверждённое | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| F09 | Возврат при регрессии | PASS | ACCEPTED_BY_OWNER | Deployed regression state is owner data. |
| F10 | Готовность публикации отдельно | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/criteria-logic.test.mjs |
| G01 | Общий раздел дефектов | OPEN | BLOCKED | The defects registry needs a deployed table and the panel dialog; production writes are forbidden. |
| G02 | Реестр проекта | OPEN | BLOCKED | Same as G01. |
| G03 | Уникальные номера | OPEN | BLOCKED | Same as G01. |
| G04 | Сохранение в GitHub | OPEN | BLOCKED | Same as G01. |
| G05 | Скриншоты и файлы | OPEN | BLOCKED | Same as G01. |
| G06 | Голосовые дефекты | OPEN | BLOCKED | Same as G01 plus Telegram transport. |
| G07 | Передача выбранных дефектов существующему разработчику | OPEN | BLOCKED | Same as G01. |
| G08 | Исправление и повторное QA | OPEN | BLOCKED | Same as G01. |
| G09 | Подтверждение включения в сборку | OPEN | BLOCKED | Same as G01. |
| G10 | История закрытия и повторного открытия | OPEN | BLOCKED | Same as G01. |
| H01 | Кнопочное меню | OPEN | BLOCKED | Telegram chat menu needs an authorised test recipient. |
| H02 | Выбор проекта в чате | OPEN | BLOCKED | Telegram buttons need an authorised test recipient. |
| H03 | Запуск без технических команд | OPEN | BLOCKED | Telegram project selection needs an authorised test recipient. |
| H04 | Нативные голосовые сообщения | OPEN | BLOCKED | Voice needs a confirmed free STT quota. |
| H05 | Изображения и документы | OPEN | BLOCKED | Attachments need an authorised test recipient. |
| H06 | Распознавание в бесплатной квоте | OPEN | BLOCKED | STT needs a confirmed free quota; none is confirmed. |
| H07 | Подтверждение и редактирование | OPEN | BLOCKED | Text confirmation needs an authorised test recipient. |
| H08 | Отчёты и сборки в чате | OPEN | BLOCKED | Reports in chat need an authorised test recipient. |
| I01 | Программные переходы этапов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I02 | Выбор команды по состоянию | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I03 | Адресные поручения по критериям | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I04 | Бесплатный ИИ после проверки квоты | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I05 | Анализ ответов | OPEN | BLOCKED | Answer analysis needs a free AI quota; none is confirmed, and paid fallback is forbidden. |
| I06 | Противоречия и недостоверность | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I07 | Ручной и AUTO режимы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I08 | LOCKS и STOP-GATE | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I09 | Предотвращение бессмысленных повторов | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| I10 | Работа без внешнего ИИ | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/controller-criteria.test.mjs |
| J01 | Функциональные проверки | OPEN | BLOCKED | The product QA matrix needs the deployed product UI. |
| J02 | Визуальные проверки | OPEN | BLOCKED | Same as J01. |
| J03 | Сравнение с рендерами | OPEN | BLOCKED | Same as J01. |
| J04 | Логика управления и навигация | OPEN | BLOCKED | Same as J01. |
| J05 | Кнопки и сценарии | OPEN | BLOCKED | Same as J01. |
| J06 | Реальный браузер | OPEN | BLOCKED | Same as J01. |
| J07 | Звук и голос | OPEN | BLOCKED | Sound assets are product deliverables pending owner approval. |
| J08 | Видео | OPEN | BLOCKED | Video assets are product deliverables pending owner approval. |
| J09 | Изображения | OPEN | BLOCKED | Same as J01. |
| J10 | Интеграции | OPEN | BLOCKED | Same as J01. |
| J11 | Безопасность и производительность | OPEN | BLOCKED | Security and performance of the deployed product need the deployed environment. |
| J12 | Адаптивность, языки, темы | OPEN | BLOCKED | Responsiveness, languages and themes need the approved design. |
| J13 | Регрессия | OPEN | BLOCKED | Regression of the deployed product needs the deployed environment. |
| J14 | Независимая приёмка | OPEN | BLOCKED | The admission protocol needs the independent controller run. |
| K01 | Раздел сборок | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K02 | Актуальные архивы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K03 | Связь с протестированной версией | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K04 | SHA256, CRC и распаковка | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K05 | TEST и STORE | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K06 | История версий | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K07 | Скачивание из панели | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| K08 | Файлы или защищённые ссылки в Telegram | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/builds-criteria.test.mjs |
| L01 | Журнал ошибок | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
| L02 | Ошибки авторизации моделей | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
| L03 | Квоты и ресурсы | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
| L04 | Подключения OpenHands/GitHub | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
| L05 | Расходы по подтверждённому API | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
| L06 | Квота анализатора | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
| L07 | Запрет платного fallback | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
| L08 | Рекомендуемые действия при ошибках | OPEN | VERIFIED_LOCALLY | node .ohcc/v7/tests/diagnostics-criteria.test.mjs |
