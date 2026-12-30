// Telegram chat surface: button menu, project picker, launch without technical
// commands, attachments, text confirmation and report delivery as a file.
// Every effect goes through the injected `io`, so the same code runs in Deno and
// in Node tests fed the exact payloads Telegram sends.

export const CALLBACK_LIMIT = 64;
export const DOCUMENT_LIMIT = 5 * 1024 * 1024;
export const PENDING_TTL_MS = 10 * 60 * 1000;

export const MENU = [
  [{text: "Проекты", data: "m:projects"}, {text: "Отчёты", data: "m:reports"}],
  [{text: "Статус", data: "m:status"}, {text: "Помощь", data: "m:help"}],
];

export function newChatState() {
  return {pending: new Map(), seq: 0};
}

export function keyboard(rows) {
  return {inline_keyboard: rows.map(row => row.map(b => ({text: b.text, callback_data: b.data})))};
}

export function callbackData(rows) {
  return rows.flatMap(row => row.map(b => b.data));
}

function nextToken(state) {
  state.seq += 1;
  return ("k" + state.seq.toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 12);
}

function isOwnerPrivate(from, chat, io) {
  return !!chat && chat.type === "private"
    && String(chat.id) === String(io.ownerId)
    && String(from?.id) === String(io.ownerId);
}

function pendingItem(state, key, now) {
  const item = state.pending.get(key);
  if (!item) return null;
  if (item.expires <= now) {
    state.pending.delete(key);
    return null;
  }
  return item;
}

function draftKeyboard(t) {
  return keyboard([[{text: "Подтвердить", data: "k:" + t}, {text: "Изменить", data: "e:" + t}]]);
}

async function sendMenu(chatId, io) {
  await io.send(chatId, "OpenHands Control Center\nВыберите действие кнопкой. Команды вводить не нужно.", keyboard(MENU));
}

async function sendProjects(chatId, io) {
  const catalog = await io.projects();
  if (!catalog.ok || !catalog.projects?.length) {
    await io.send(chatId, "Проекты не получены: " + (catalog.catalogError || "каталог пуст") + ". Повторите позже.");
    return;
  }
  const rows = [];
  for (let i = 0; i < catalog.projects.length; i += 2) {
    rows.push(catalog.projects.slice(i, i + 2).map(p => ({text: String(p.name || p.id).slice(0, 40), data: "p:" + p.id})));
  }
  rows.push([{text: "Меню", data: "m:help"}]);
  await io.send(chatId, "Выберите проект кнопкой.", keyboard(rows));
}

async function sendProjectCard(chatId, id, io) {
  await io.send(chatId, io.reportText(await io.run("status", id)), keyboard([
    [{text: "Статус", data: "a:st:" + id}, {text: "Отчёты", data: "a:rep:" + id}],
    [{text: "Запустить", data: "a:ln:" + id}],
    [{text: "К проектам", data: "m:projects"}],
  ]));
}

async function sendReport(chatId, id, io) {
  const report = await io.report(id);
  if (!report.ok) {
    await io.send(chatId, "Отчёт не получен: " + (report.error || "нет данных"));
    return;
  }
  await io.send(chatId, String(report.text).slice(0, 3900), keyboard([[{text: "Прислать файлом", data: "f:rep:" + id}]]));
}

async function launchPreview(chatId, id, io, state, now) {
  const preview = await io.preview(id, "continue");
  if (!preview.ok) {
    await io.send(chatId, "Запуск недоступен: " + (preview.error || "проверка не пройдена") + ". STOP-GATE и APPROVED_ONLY обязательны.");
    return;
  }
  if (preview.alreadyRunning) {
    await io.send(chatId, "Проект уже работает. Повторный запуск не требуется.");
    return;
  }
  if (!preview.binding) {
    await io.send(chatId, "План запуска не подтверждён. Запуск не выполняется.");
    return;
  }
  const t = nextToken(state);
  state.pending.set("launch:" + t, {kind: "launch", chatId, id, binding: preview.binding, expires: now + PENDING_TTL_MS});
  await io.send(chatId, "Проверка пройдена.\nПрофиль: " + (preview.binding.profileName || "не указан")
    + "\nМодель: " + (preview.binding.model || "не указана")
    + "\nВетка: " + (preview.binding.branch || "не указана"),
    keyboard([[{text: "Подтвердить запуск", data: "c:ln:" + t}]]));
}

async function confirmLaunch(chatId, t, io, state, now) {
  const item = pendingItem(state, "launch:" + t, now);
  if (!item || item.chatId !== chatId) {
    await io.send(chatId, "Подтверждение устарело. Откройте проект и повторите запуск.");
    return;
  }
  state.pending.delete("launch:" + t);
  try {
    const result = await io.launch(item.id, {binding: item.binding, requestId: io.uuid()});
    await io.send(chatId, result?.text || "Запуск отправлен.");
  } catch (error) {
    await io.send(chatId, "Запуск не выполнен: " + (error instanceof Error ? error.message : "ошибка"));
  }
}

async function acceptAttachment(msg, io, state, now) {
  const chatId = String(msg.chat.id);
  const doc = msg.document || msg.photo?.[msg.photo.length - 1];
  if (!doc) return {handled: true, action: "attachment-empty"};
  const name = msg.document?.file_name || "photo-" + (doc.file_unique_id || "x") + ".jpg";
  const size = Number(doc.file_size || 0);
  if (!size || size > DOCUMENT_LIMIT) {
    await io.send(chatId, "Файл не принят: допустимый размер до " + Math.round(DOCUMENT_LIMIT / 1024 / 1024) + " МБ.");
    return {handled: true, action: "attachment-too-large"};
  }
  const file = await io.download(doc.file_id);
  const hash = await io.sha256(file.bytes);
  const caption = String(msg.caption || "").trim();
  const text = caption || "Вложение " + name + ", " + size + " байт";
  const t = nextToken(state);
  state.pending.set("draft:" + t, {kind: "draft", chatId, token: t, text, hash, name, size, expires: now + PENDING_TTL_MS});
  await io.send(chatId, "Принято: " + name + " (" + size + " байт)\nSHA256: " + hash
    + "\n\nТекст для подтверждения:\n" + text, draftKeyboard(t));
  return {handled: true, action: "attachment-draft", hash};
}

async function confirmDraft(chatId, t, io, state, now) {
  const item = pendingItem(state, "draft:" + t, now);
  if (!item || item.chatId !== chatId) {
    await io.send(chatId, "Черновик устарел. Пришлите файл или текст заново.");
    return;
  }
  state.pending.delete("draft:" + t);
  await io.send(chatId, "Текст подтверждён.\n" + item.text + "\nSHA256: " + item.hash);
}

async function editDraft(chatId, t, io, state, now) {
  const item = pendingItem(state, "draft:" + t, now);
  if (!item || item.chatId !== chatId) {
    await io.send(chatId, "Черновик устарел. Пришлите файл или текст заново.");
    return;
  }
  await io.send(chatId, "Пришлите исправленный текст одним сообщением.");
}

async function handleMessage(msg, io, state, now) {
  if (!isOwnerPrivate(msg.from, msg.chat, io)) return {handled: true, action: "ignored-foreign-chat"};
  const chatId = String(msg.chat.id);
  const text = typeof msg.text === "string" ? msg.text.trim() : "";

  if (msg.document || msg.photo) return acceptAttachment(msg, io, state, now);

  if (msg.voice || msg.audio) {
    await io.send(chatId, "Голосовые сообщения требуют подтверждённой бесплатной квоты распознавания. Пока пришлите текст или файл.");
    return {handled: true, action: "voice-refused"};
  }

  const draftEntry = [...state.pending.entries()].find(([, v]) => v.kind === "draft" && v.chatId === chatId);
  if (draftEntry && text && !text.startsWith("/")) {
    const item = pendingItem(state, draftEntry[0], now);
    if (item) {
      item.text = text;
      item.hash = await io.sha256(new TextEncoder().encode(text));
      await io.send(chatId, "Черновик обновлён. Проверьте текст и подтвердите.", draftKeyboard(item.token));
      return {handled: true, action: "draft-edited"};
    }
  }

  if (!text) return {handled: true, action: "empty-message"};

  const [raw, ...rest] = text.split(/\s+/);
  const command = raw.replace(/^\//, "").split("@")[0];
  const arg = rest.join(" ");

  if (command === "start" || command === "help" || command === "menu") {
    await sendMenu(chatId, io);
    return {handled: true, action: "menu"};
  }
  if (command === "projects" || command === "reports") {
    await sendProjects(chatId, io);
    return {handled: true, action: "projects"};
  }
  if (io.writeCommands?.has?.(command)) {
    await io.send(chatId, "Изменяющие команды запускаются кнопкой «Запустить» в карточке проекта или в Mini App. STOP-GATE и APPROVED_ONLY обязательны.");
    return {handled: true, action: "write-command-gated"};
  }
  try {
    await io.send(chatId, io.reportText(await io.run(command, arg)));
  } catch (error) {
    await io.send(chatId, error instanceof Error ? error.message : "Ошибка");
  }
  return {handled: true, action: "command"};
}

async function handleCallback(cq, io, state, now) {
  const chatId = String(cq.message?.chat?.id ?? "");
  if (!isOwnerPrivate(cq.from, cq.message?.chat, io)) {
    await io.answer(cq.id, "Недоступно");
    return {handled: true, action: "callback-ignored"};
  }
  await io.answer(cq.id);
  const [kind, sub, arg] = String(cq.data || "").split(":");

  if (kind === "m") {
    if (sub === "projects" || sub === "reports") await sendProjects(chatId, io);
    else if (sub === "status") await io.send(chatId, io.reportText(await io.run("settings", "")));
    else await sendMenu(chatId, io);
    return {handled: true, action: "menu-" + sub};
  }
  if (kind === "p") {
    await sendProjectCard(chatId, sub, io);
    return {handled: true, action: "project-card"};
  }
  if (kind === "a") {
    if (sub === "ln") await launchPreview(chatId, arg, io, state, now);
    else if (sub === "rep") await sendReport(chatId, arg, io);
    else await io.send(chatId, io.reportText(await io.run("status", arg)));
    return {handled: true, action: "project-action-" + sub};
  }
  if (kind === "c" && sub === "ln") {
    await confirmLaunch(chatId, arg, io, state, now);
    return {handled: true, action: "launch-confirmed"};
  }
  if (kind === "k") {
    await confirmDraft(chatId, sub, io, state, now);
    return {handled: true, action: "draft-confirmed"};
  }
  if (kind === "e") {
    await editDraft(chatId, sub, io, state, now);
    return {handled: true, action: "draft-edit-requested"};
  }
  if (kind === "f" && sub === "rep") {
    const report = await io.report(arg);
    if (!report.ok) {
      await io.send(chatId, "Отчёт не получен: " + (report.error || "нет данных"));
      return {handled: true, action: "report-file-failed"};
    }
    const name = "report-" + arg + ".md";
    await io.sendFile(chatId, {name, content: report.text, caption: "Отчёт Control Center"});
    await io.send(chatId, "Отчёт отправлен файлом: " + name);
    return {handled: true, action: "report-file-sent"};
  }
  await io.send(chatId, "Кнопка не распознана. Откройте меню /menu.");
  return {handled: true, action: "callback-unknown"};
}

export async function handleUpdate(update, io, state, now = Date.now()) {
  if (!update || typeof update !== "object") return {handled: false, reason: "not-an-update"};
  if (update.callback_query) return handleCallback(update.callback_query, io, state, now);
  if (update.message) return handleMessage(update.message, io, state, now);
  return {handled: false, reason: "unsupported-update"};
}
