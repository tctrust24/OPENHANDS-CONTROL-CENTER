// H06 and I01-I09 evidence: runs the existing suites and records only what they printed.
// Nothing is inferred here; a criterion without a PASS line stays without evidence.
import {execFileSync} from "node:child_process";
import {writeFileSync} from "node:fs";
import {createHash} from "node:crypto";

const ROOT = new URL("../../..", import.meta.url).pathname;
const SUITES = [
  ".ohcc/v7/tests/controller-criteria.test.mjs",
  ".ohcc/v7/tests/ai-adapter.test.mjs",
  ".ohcc/v7/tests/cc7-gap-criteria.test.mjs",
];
const WANTED = ["H06", "I01", "I02", "I03", "I04", "I05", "I06", "I07", "I08", "I09"];

const commit = execFileSync("git", ["rev-parse", "HEAD"], {cwd: ROOT, encoding: "utf8"}).trim();
const suites = [];
const byCriterion = Object.fromEntries(WANTED.map(id => [id, []]));

for (const file of SUITES) {
  const started = Date.now();
  let stdout = "", status = 0;
  try {
    stdout = execFileSync(process.execPath, [file], {cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]});
  } catch (error) {
    status = typeof error.status === "number" ? error.status : 1;
    stdout = String(error.stdout ?? "") + String(error.stderr ?? "");
  }
  const lines = stdout.split("\n").filter(Boolean);
  for (const line of lines) {
    const match = /^PASS (H06(?:-local)?|I0[1-9])\s+(.+)$/.exec(line);
    if (match) byCriterion[match[1].split("-")[0]].push({suite: file, check: match[2].trim()});
  }
  suites.push({
    file,
    command: `node ${file}`,
    exitCode: status,
    ms: Date.now() - started,
    stdoutSha256: createHash("sha256").update(stdout).digest("hex"),
    lines: lines.length,
  });
}

const criteria = Object.fromEntries(WANTED.map(id => [id, {
  checks: byCriterion[id],
  passed: byCriterion[id].length > 0,
  acceptance: "owner",
}]));

const evidence = {
  observedAt: new Date().toISOString(),
  commit,
  note: "Executed checks only. A criterion with an empty list has no engineering evidence yet; independent acceptance stays with the owner.",
  suites,
  criteria,
};
const out = `${ROOT}/.ohcc/v7/evidence/h06-i-series-${commit.slice(0, 12)}.json`;
writeFileSync(out, JSON.stringify(evidence, null, 2) + "\n");
console.log(JSON.stringify({
  evidence: out.replace(ROOT, ""),
  commit: commit.slice(0, 12),
  suites: suites.map(s => ({file: s.file, rc: s.exitCode})),
  passed: Object.entries(criteria).filter(([, c]) => c.passed).map(([id]) => id),
  missing: Object.entries(criteria).filter(([, c]) => !c.passed).map(([id]) => id),
}));
