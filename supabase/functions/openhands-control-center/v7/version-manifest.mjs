// Optional project version manifest (option B of VERSION-MANIFEST-OPTIONS.md). It is a
// pure validator: adopting it for QA binding stays an owner decision, so nothing here
// changes how an existing project is verified.
export const VERSION_SCHEMA = "ohcc.version.v1";
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const ALLOWED = new Set(["schema", "project", "version", "stage", "buildPolicy", "notes"]);
const SECRET = /(bearer\s|ghp_|github_pat_|sk-[A-Za-z0-9]{8,}|xox[baprs]-|\b\d{6,12}:[A-Za-z0-9_-]{20,}\b|api[-_ ]?key\s*[:=]|password\s*[:=]|secret\s*[:=])/i;

export function parseVersionManifest(value) {
  const doc = typeof value === "string" ? JSON.parse(value) : value;
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw Error("Манифест версии должен быть объектом");
  const unknown = Object.keys(doc).filter(k => !ALLOWED.has(k));
  if (unknown.length) throw Error("Неизвестные поля манифеста: " + unknown.join(", "));
  if (doc.schema !== VERSION_SCHEMA) throw Error("Схема манифеста версии не подтверждена");
  if (typeof doc.project !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(doc.project)) throw Error("Проект манифеста не подтверждён");
  if (typeof doc.version !== "string" || !SEMVER.test(doc.version)) throw Error("Версия манифеста не является semver");
  if (doc.buildPolicy !== undefined && doc.buildPolicy !== "testedCommit") throw Error("Политика сборки не подтверждена");
  if (doc.stage !== undefined && (typeof doc.stage !== "string" || !doc.stage.trim())) throw Error("Этап манифеста не подтверждён");
  if (doc.notes !== undefined && typeof doc.notes !== "string") throw Error("Примечание манифеста не подтверждено");
  if (SECRET.test(JSON.stringify(doc))) throw Error("Манифест содержит признаки секрета");
  return {schema: doc.schema, project: doc.project, version: doc.version, stage: doc.stage ?? null, buildPolicy: doc.buildPolicy ?? "testedCommit"};
}
