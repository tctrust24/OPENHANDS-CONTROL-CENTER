// Free AI adapter. Two independent layers:
//  - analyseAnswer(): deterministic, offline analysis of a developer answer. No
//    network, no key, so the product keeps working without any external AI.
//  - createAdapter(): an optional OpenAI-compatible or Ollama client that is
//    refused unless it is explicitly free-only and a key or local URL exists.
// A paid provider can never be selected: there is no fallback path and the
// free-only flag is mandatory.

export const FREE_ONLY_FLAG = "OHCC_AI_FREE_ONLY";
export const KINDS = ["offline", "openai-compatible", "ollama"];
const EVIDENCE = /(PASS|FAIL|лог|SHA|sha256|exit\s*code|код\s*возврата|доказательств|evidence)/i;
const ABSOLUTE = /(всё\s+готово|полностью\s+готов|на\s+100\s*%|100%|без\s+ошибок|идеально)/i;
const BLOCKER = /(блокер|не\s+удалось|невозможно|ошибк|FAIL|заблокирован)/i;

export function sentences(text) {
  return String(text ?? "")
    .split(/(?<=[.!?])\s+|\n+/)
    .map(line => line.trim())
    .filter(Boolean);
}

function negationPair(a, b) {
  const norm = s => s.toLowerCase().replace(/[^a-zа-яё0-9 ]+/gi, " ").split(/\s+/).filter(Boolean);
  const words = new Set(norm(a));
  for (const word of norm(b)) {
    const negated = value => /(^|[^а-яёa-z])не([^а-яёa-z]|$)/i.test(value);
    if (word.length > 3 && words.has(word) && negated(b) !== negated(a)) return word;
  }
  return null;
}

export function analyseAnswer(text) {
  const list = sentences(text);
  const findings = [];
  for (let i = 0; i < list.length; i += 1) {
    const line = list[i];
    if (BLOCKER.test(line)) findings.push({type: "BLOCKER", line, detail: "остановка или ошибка"});
    if (ABSOLUTE.test(line) && !EVIDENCE.test(line)) {
      findings.push({type: "UNSUPPORTED_CLAIM", line, detail: "утверждение о готовности без доказательства"});
    }
    for (let j = i + 1; j < list.length; j += 1) {
      const word = negationPair(line, list[j]);
      if (word) findings.push({type: "CONTRADICTION", line, detail: "противоречие по слову «" + word + "»: " + list[j]});
    }
  }
  const unsupported = findings.filter(f => f.type === "UNSUPPORTED_CLAIM").length;
  const supported = list.filter(line => EVIDENCE.test(line) && !BLOCKER.test(line)).length;
  const readinessDelta = Math.max(-5, Math.min(5, supported - unsupported));
  const blocker = findings.find(f => f.type === "BLOCKER");
  return {
    confidence: "RULES",
    findings,
    counts: {
      blockers: findings.filter(f => f.type === "BLOCKER").length,
      contradictions: findings.filter(f => f.type === "CONTRADICTION").length,
      unsupported: unsupported,
      supported,
    },
    readinessDelta,
    nextAction: blocker ? "разобрать: " + blocker.line : unsupported ? "запросить доказательство" : "продолжить по плану",
    verdict: findings.some(f => f.type === "CONTRADICTION" || f.type === "UNSUPPORTED_CLAIM") ? "REVIEW" : "OK",
  };
}

// Advisory offline interpretation of a real, already redacted developer response.
// This path is intentionally independent of provider configuration and key/quota.
// A log-looking word is not proof; this layer never grants or changes acceptance.
export function observedAnswerAnalysis(text, sourceTruncated = false, quota) {
  // L06: the analyzer stays on the free offline path. A caller-supplied quota is
  // honoured only when it is strictly {confirmed:true, paid:false}; anything else
  // is denied before any work, and no external call exists on this path at all.
  if (quota !== undefined && !(quota && quota.confirmed === true && quota.paid === false)) {
    return {mode:"REFUSED",state:"QUOTA_NOT_CONFIRMED",sourceChars:0,analysedChars:0,limited:false,
      findings:[],counts:{blockers:0,contradictions:0,unsupported:0},
      text:"Анализ отклонён: бесплатная квота не подтверждена. Внешний вызов не выполнялся."};
  }
  const full = typeof text === "string" ? text : "";
  if (!full.trim() || full === "Не подтверждено") return {
    mode:"OFFLINE",state:"NO_ANSWER",sourceChars:0,analysedChars:0,limited:false,
    findings:[],counts:{blockers:0,contradictions:0,unsupported:0},
    text:"Нет доступного ответа для локального анализа. Приёмка не изменена."
  };
  // Bound input and number of pairs; the full original response remains elsewhere.
  const source = full.slice(0,12000);
  const items = sentences(source);
  const analysed = items.slice(0,80).join("\n");
  const limited = sourceTruncated === true || full.length > source.length || items.length > 80;
  const result = analyseAnswer(analysed);
  const findings = result.findings.slice(0,12).map(f=>({
    type:f.type,line:String(f.line).slice(0,240),detail:String(f.detail).slice(0,300)
  }));
  const counts={blockers:result.counts.blockers,contradictions:result.counts.contradictions,unsupported:result.counts.unsupported};
  const state=result.verdict==="REVIEW"||counts.blockers>0?"REVIEW":"NO_ALERTS";
  const labels={BLOCKER:"Возможная ошибка или блокер",CONTRADICTION:"Возможное противоречие",UNSUPPORTED_CLAIM:"Неподтверждённое заявление"};
  const summary=[
    "Локальный анализ без внешнего ИИ; результат подсказочный, не независимая приёмка.",
    "Возможные блокеры: "+counts.blockers+" · противоречия: "+counts.contradictions+" · заявления без доказательств: "+counts.unsupported,
    ...(limited?["Проанализирован ограниченный фрагмент; полный доступный ответ сохранён отдельно."]:[]),
    ...findings.slice(0,6).map(f=>(labels[f.type]||f.type)+": "+f.line),
    "Наличие слова PASS, ссылки или хэша в сообщении само по себе не подтверждает тест. Приёмка не изменена."
  ].join("\n");
  return {mode:"OFFLINE",state,sourceChars:full.length,analysedChars:analysed.length,limited,findings,counts,text:summary};
}

export function adapterConfig(env = {}) {
  const kind = env.OHCC_AI_KIND || "offline";
  return {
    kind,
    url: env.OHCC_AI_URL || "",
    key: env.OHCC_AI_KEY || "",
    model: env.OHCC_AI_MODEL || "",
    freeOnly: env[FREE_ONLY_FLAG] === "1",
  };
}

export function checkAdapter(config) {
  if (!KINDS.includes(config.kind)) return {ok: false, code: "AI_KIND_UNKNOWN"};
  if (config.kind === "offline") return {ok: true, mode: "offline"};
  if (config.freeOnly !== true) return {ok: false, code: "PAID_FALLBACK_FORBIDDEN"};
  if (!/^https?:\/\//.test(config.url)) return {ok: false, code: "AI_URL_MISSING"};
  if (config.kind === "openai-compatible" && !config.key) return {ok: false, code: "AI_KEY_MISSING"};
  if (!config.model) return {ok: false, code: "AI_MODEL_MISSING"};
  return {ok: true, mode: config.kind};
}

export function requestPlan(config, prompt) {
  const endpoint = config.kind === "ollama"
    ? config.url.replace(/\/$/, "") + "/api/chat"
    : config.url.replace(/\/$/, "") + "/v1/chat/completions";
  const headers = {"content-type": "application/json"};
  if (config.key) headers.authorization = "Bearer " + config.key;
  const body = config.kind === "ollama"
    ? {model: config.model, stream: false, messages: [{role: "user", content: prompt}]}
    : {model: config.model, stream: false, temperature: 0, messages: [{role: "user", content: prompt}]};
  return {method: "POST", endpoint, headers, body};
}

// Configuration is not proof of available free quota. The optional observer is an
// internal server dependency, not supplied by an HTTP client. There is no live
// authoritative observer in CC7 yet, so external requests are disabled by default.
export function analyzerQuotaStatus() {
  return {mode:"OFFLINE",state:"NOT_REQUIRED_OFFLINE",externalAllowed:false,externalQuota:"UNCONFIRMED",remaining:null,paidFallback:false};
}

export function createAdapter(env = {}, fetchImpl = globalThis.fetch, observeFreeQuota = null) {
  const config = adapterConfig(env);
  const state = checkAdapter(config);
  return {
    config,
    state,
    /** Analyse locally; this is the default and needs nothing external. */
    analyse: text => analyseAnswer(text),
    /** Ask the configured free model. Refused unless checkAdapter passes. */
    async ask(prompt, {timeoutMs = 20000} = {}) {
      if (!state.ok) throw Error(state.code);
      if (state.mode === "offline") return {mode: "offline", text: "", analysis: analyseAnswer(prompt)};
      // No request is planned or issued until a fresh, model/endpoint-bound
      // trusted observation positively confirms remaining free capacity.
      if (typeof observeFreeQuota !== "function") throw Error("QUOTA_UNCONFIRMED");
      let q;
      try { q = await observeFreeQuota({kind:config.kind,url:config.url,model:config.model}); }
      catch { throw Error("QUOTA_UNCONFIRMED"); }
      if (!q || q.confirmed !== true || q.paid !== false ||
          typeof q.remaining !== "number" || !Number.isFinite(q.remaining) || q.remaining <= 0 ||
          q.kind !== config.kind || q.url !== config.url || q.model !== config.model ||
          !Number.isSafeInteger(q.expiresAt) || q.expiresAt <= Date.now()) throw Error("QUOTA_UNCONFIRMED");
      const plan = requestPlan(config, prompt);
      const response = await fetchImpl(plan.endpoint, {
        method: plan.method, headers: plan.headers, body: JSON.stringify(plan.body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw Error("AI_HTTP_" + response.status);
      const data = await response.json();
      const text = config.kind === "ollama" ? data?.message?.content : data?.choices?.[0]?.message?.content;
      if (typeof text !== "string") throw Error("AI_BAD_RESPONSE");
      return {mode: state.mode, text, analysis: analyseAnswer(text)};
    },
  };
}
