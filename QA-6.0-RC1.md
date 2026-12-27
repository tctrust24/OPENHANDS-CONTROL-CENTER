# OHCC 6.0-RC1 — протокол проверки (27.12.2026)

**Не FINAL.** Изменения сохранены в ветке ohcc-6.0-release-candidate. Production Telegram и Supabase не заменены. EDS не изменялся. Ни один работающий разработчик не остановлен и ни одна новая среда OpenHands не создана.

## Подтверждённое состояние production
Действующий index.html обращается к самостоятельному Supabase TELEGRAM-CONTROL-CENTER (ebhvdcncwxymbonwonzh), Edge Function версия 6 / код 5.2. В нём quick_preview и quick_launch имеются. Старый проект с функцией версии 20 — не целевой сервер, изменения там запрещены. Предупреждение на пользовательском скриншоте соответствует условию writesEnabled() (требуется явное значение false); фактическая текущая настройка через менеджер секретов не проверена. Реальный каталог политик: 26 строк, 14 с repo/branch, 1 с локальным разрешением; 12 без идентификации. Журнал операций пуст на момент чтения.

## Изменения
- Раздельные экраны, группировка репозиториев и выбор среды, 18 копируемых инструкций, локальные режимы, очередь, отчёты и диагностика.
- Единая связка API. Обработчики project_overview, structured_report и project_followup.
- Идемпотентный readback повторных подтверждений, автоматическое продолжение ранее утверждённого поручения после подтверждённого восстановления, сохранение контроля стоимости, LOCKS и запрета дублирования.
- Отчёты по согласованному .ohcc/plan.json и .ohcc/report.json; неизвестный/устаревший результат не считается готовностью. Заявленные результаты разработчика отделены от независимой приёмки.
- Фактическое последнее доступное сообщение агента при наличии данных, с редактированием типовых секретов.
- Проверяемый допуск только при наличии инженерных документов и подтверждения владельца.

## QA
58 локальных тестов backend на Node TS: PASS 58/58.
10 тестов логики клиентского интерфейса с симулированным DOM и мок-API: PASS 10/10.
Не являются реальным Telegram E2E, не подтверждают визуальную адаптацию в браузере или реальную стоимость/выполнение.
Обязательная матрица 300 критериев не закрыта: 68 проверок выполнены; остальные не заявлены как PASS.
Не выполнено: независимая приёмка, реальный браузер (локальный Chromium недоступен), проверка реальной авторизации Telegram и настроек секретов, реальный запуск и readback каждой разрешённой существующей среды, проверка работающего webhook, расписания и фактических отчётов. Не выдавать как FINAL и не снимать проектные ограничения для прохождения испытаний.

## Проверка после публикации
1. Сохранить резервную копию действующего index.html и index.ts; совпадение версии кандидата на обоих компонентах.
2. Выполнить live self_test в Telegram: Telegram, OpenHands, DB, GitHub; проверить webhook и cron.
3. Подтвердить серверный флаг OHCC_WRITE_DISABLED после проверок без изменений токенов, иных контроллеров или авторизации. Не включать фоновый AUTO без отдельной проверки. 
4. Установить реальные параметры допуска выбранного проекта с проверкой GitHub HEAD, утверждённых LOCKS и эксклюзивности.
5. Для каждой разрешённой существующей среды проверить live state, стоимость, актуальный HEAD, отсутствие активного дубля, разрешённость операции. Не отправлять тест в рабочую сессию. Проверить readback существующей операции либо реальный безопасный запуск именно утверждённого поручения.
6. Проверить исходное и итоговое сообщение, историю, отсутствие повторов, QA и доказательства.
7. Только после прохождения согласованной матрицы маркировать FINAL; иначе сохранить RC и исправить дефекты.

## SHA256
- index.ts: 331f8978155e090425c831fe9f568623bd521f98e1c68cc20c425598e454dc70
- index.html: 6749a8dcf450e1749733cb79a43c989c1a8247d75e7198dea853fbee1f377d46
- test_backend.mjs: 36aa3aff81ba327085fa57944328ecfcf27157befa11273f45e29eaab1006017

## Вывод тестов
```
✔ health (6.895946ms)
✔ unauthorized action (1.084586ms)
✔ forbidden origin (0.512444ms)
✔ CORS valid (0.275676ms)
✔ invalid JSON (0.477601ms)
✔ invalid webhook (0.421776ms)
✔ invalid monitor (0.700998ms)
✔ valid owner auth (15.190421ms)
✔ foreign account (1.279581ms)
✔ old auth (1.21324ms)
✔ auth mutation (0.630231ms)
✔ no plan yields no progress (0.392262ms)
✔ no report yields no progress (0.266712ms)
✔ stale report no percentage (0.144608ms)
✔ current report uses denominator (0.154833ms)
✔ PASS without evidence isn't PASS (0.132801ms)
✔ all required PASS still reported (0.160052ms)
✔ unknown criterion rejected (0.245431ms)
✔ duplicate criterion rejected (0.075934ms)
✔ duplicate results rejected (0.060862ms)
✔ zero denom rejected (0.051097ms)
✔ unknown status rejected (0.058258ms)
✔ cost null (0.063336ms)
✔ cost {} (0.021492ms)
✔ cost {"accumulated_cost":0} (0.075824ms)
✔ cost {"accumulated_cost":0,"cost_by_currency":{}} (0.021582ms)
✔ cost {"accumulated_cost":"0.000","cost_by_currency":{"USD":"0.00"}} (0.104968ms)
✔ cost {"accumulated_cost":1} (0.024417ms)
✔ cost {"accumulated_cost":0,"cost_by_currency":{"EUR":1}} (0.024437ms)
✔ cost {"accumulated_cost":0,"cost_by_currency":{"USD":1}} (0.016635ms)
✔ cost {"accumulated_cost":-1} (0.014722ms)
✔ path AGENTS.md (0.245009ms)
✔ path .ohcc/plan.json (0.109876ms)
✔ path ../secret (0.026921ms)
✔ path /etc/file (0.018488ms)
✔ path foo/../bar (0.014773ms)
✔ path a?b (0.014081ms)
✔ path API_KEY.json (0.014532ms)
✔ repository allowlist (0.077597ms)
✔ valid repository (0.057687ms)
✔ bad id (0.087812ms)
✔ uuid normalize (0.075324ms)
✔ runtime allowlisted (0.43709ms)
✔ runtime reject https://evil.example/api/conversations/49793670d13b41e99135671ce604a3b1 (0.086641ms)
✔ runtime reject http://runtime.all-hands.dev/api/conversations/49793670d13b41e99135671ce604a3b1 (0.037607ms)
✔ runtime reject https://runtime.all-hands.dev/api/conversations/49793670d13b41e99135671ce604a3b1?a=b (0.061723ms)
✔ runtime reject https://runtime.all-hands.dev/api/conversations/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa (0.077256ms)
✔ stable operation ID (6.340417ms)
✔ resume vs dispatch distinct (0.516599ms)
✔ submission without owner confirmation (0.929953ms)
✔ active worker preview makes no dispatch (1.512392ms)
✔ paused write disabled completely before dispatch (0.726697ms)
✔ owner authorized but unknown action rejected (2.601175ms)
✔ developer message filters non-agent and redacts (0.688389ms)
✔ mock actual launch {} (14.188889ms)
✔ mock actual launch {"paused":true} (8.187734ms)
✔ mock actual launch {"sendStatus":502} (5.243241ms)
✔ mock duplicate sibling blocked before mutation (0.897154ms)
ℹ tests 58
ℹ suites 0
ℹ pass 58
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 288.342563
✔ unauthenticated view no network (10.205927ms)
✔ home lists live metrics and project nav (9.448184ms)
✔ project opens and displays overview (13.114749ms)
✔ project report and history and docs (43.195107ms)
✔ one confirmed launch invokes correct API (23.036588ms)
✔ active worker never shows launch confirm (18.294825ms)
✔ reports navigation reads notifications (14.754846ms)
✔ all command templates clickable (6.6631ms)
✔ settings checks version and integration (12.41682ms)
✔ client actions present in server (2.300649ms)
ℹ tests 10
ℹ suites 0
ℹ pass 10
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 293.690869

```
