// P07 diagnostics: one journal, explicit classes, no invented costs, no paid fallback.
import {redactText} from "./redact.mjs";

export const KINDS = {
  RATE_LIMIT: "Ограничение частоты запросов",
  QUOTA: "Ограничение баланса или квоты модели",
  AUTH_MODEL: "Ошибка авторизации модели",
  AUTH_OWNER: "Отказ авторизации владельца",
  FORBIDDEN: "Отказ в доступе",
  NOT_FOUND: "Модель или ресурс не найден",
  CONTEXT: "Превышено окно контекста",
  TIMEOUT: "Тайм-аут исполнения",
  VALIDATION: "Ошибка валидации запроса или инструмента",
  PROVIDER: "Ошибка провайдера OpenHands",
  GITHUB: "Ошибка GitHub",
  TELEGRAM: "Ошибка Telegram",
  UNKNOWN: "Причина не подтверждена",
};

const RULES = [
  [/quota|balance|billing|insufficient (?:quota|funds)|402/i, "QUOTA"],
  [/429|rate.?limit|too many requests/i, "RATE_LIMIT"],
  [/invalid api key|api key|authentication|401/i, "AUTH_MODEL"],
  [/403|forbidden|permission denied/i, "FORBIDDEN"],
  [/404|model not found|unknown model/i, "NOT_FOUND"],
  [/context.length|context window/i, "CONTEXT"],
  [/timeout|timed out/i, "TIMEOUT"],
  [/validationerror|validation error|invalid tool/i, "VALIDATION"],
];

export function classifyError(status, text, source) {
  const haystack = String(text ?? "");
  const origin = typeof source === "string" ? source.trim().toLowerCase() : "";
  // Explicit origin prevents a provider's HTTP 401 from being mistaken for
  // a model-key rejection. Never infer owner identity from arbitrary prose.
  if (origin === "owner" && ([401, 403].includes(Number(status)) || /signature|auth_date|owner authori[sz]ation/i.test(haystack))) return "AUTH_OWNER";
  if (origin === "github") return "GITHUB";
  if (origin === "telegram") return "TELEGRAM";
  for (const [pattern, code] of RULES) if (pattern.test(haystack) || pattern.test(String(status ?? ""))) return code;
  if (Number(status) >= 500) return "PROVIDER";
  return "UNKNOWN";
}

export const ACTIONS = {
  RATE_LIMIT: "Повторить позже; снизить частоту и не дублировать запуск.",
  QUOTA: "Проверить квоту владельца; платный fallback запрещён.",
  AUTH_MODEL: "Проверить активный профиль OpenHands; поручение не отправлять.",
  AUTH_OWNER: "Проверить подпись владельца и срок auth_date.",
  FORBIDDEN: "Проверить права и Origin; повтор не выполнять.",
  NOT_FOUND: "Проверить имя модели или ресурса.",
  CONTEXT: "Сократить поручение или разделить задачу.",
  TIMEOUT: "Проверить состояние среды; повтор только после сверки.",
  VALIDATION: "Исправить запрос; инструмент не выполнять.",
  PROVIDER: "Проверить доступность OpenHands; повтор после сверки.",
  GITHUB: "Проверить доступ к репозиторию и токен.",
  TELEGRAM: "Проверить получателя и транспорт; отчёт сохранить в панели.",
  UNKNOWN: "Собрать факты; не повторять запуск.",
};

export function recommendation(code) {
  return ACTIONS[code] ?? ACTIONS.UNKNOWN;
}

/** L01: one bounded, redacted journal entry; unknown fields are dropped. */
export function journalEntry({at, stage, status, message, source} = {}) {
  const time = typeof at === "string" && Number.isFinite(Date.parse(at)) ? at : null;
  const text = redactText(String(message ?? "")).slice(0, 500);
  const code = classifyError(status, message, source);
  const label = value => typeof value === "string" ? redactText(value).slice(0, 40) : null;
  return {at: time, stage: label(stage), code, kind: KINDS[code], message: text, source: label(source), action: recommendation(code)};
}

/** L04: a connection is OK only when it was actually checked. */
export function connectionState(observed = {}) {
  const state = {};
  for (const name of ["openhands", "github", "telegram", "database"]) {
    const value = observed[name];
    state[name] = value === true ? "OK" : value === false ? "FAILED" : "UNKNOWN";
  }
  return {connections: state, allOk: Object.values(state).every(x => x === "OK")};
}

/** L03/L05/L06: nothing is invented when the provider exposes no quota or cost route. */
export function quotaState(observed = null) {
  if (typeof observed !== "number" || !Number.isFinite(observed) || observed < 0) return {state: "UNOBSERVED", remaining: null, note: "Провайдер не отдал квоту: значение не подменяется нулём"};
  return {state: "OBSERVED", remaining: observed, note: null};
}

export function costState({apiConfirmed = false, amount = null} = {}) {
  if (apiConfirmed !== true || typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) return {state: "NOT_OBSERVABLE", eur: null, note: "Расходы подтверждённым API не получены"};
  return {state: "CONFIRMED", eur: amount, note: null};
}

export function analyzerQuota({confirmed = false, paid = false} = {}) {
  if (paid !== false) return {allowed: false, code: "PAID_FORBIDDEN", note: "Платный анализатор запрещён"};
  if (confirmed !== true) return {allowed: false, code: "QUOTA_UNCONFIRMED", note: "Бесплатная квота анализатора не подтверждена"};
  return {allowed: true, code: "OK", note: null};
}

/** L07: exactly one active profile; any fallback list is refused. */
export function noPaidFallback(profiles = [], active = null) {
  if (!Array.isArray(profiles) || !active) return {ok: false, code: "PROFILE_UNVERIFIED", note: "Активный профиль не подтверждён"};
  const match = profiles.filter(p => p?.name === active);
  if (match.length !== 1 || typeof match[0].model !== "string" || !match[0].model) return {ok: false, code: "PROFILE_UNVERIFIED", note: "Профиль не найден или неоднозначен"};
  if (profiles.some(p => p?.fallback === true || Array.isArray(p?.fallback_models) && p.fallback_models.length)) return {ok: false, code: "FALLBACK_FORBIDDEN", note: "Платный fallback запрещён"};
  return {ok: true, code: "OK", profile: match[0].name, model: match[0].model};
}
