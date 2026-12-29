// P03: candidate entry point that preserves the source report and evaluates its binding.
// It never throws on missing evidence: the report is returned visible but UNVERIFIED,
// because a stop notification must not be dropped when proofs are unavailable.
import {stopReport} from "./reports.mjs";
import {evaluateBinding} from "./binding.mjs";

export function boundStopReport(input) {
  const report = stopReport(input);
  const verification = evaluateBinding({
    session: input?.session,
    project: input?.project,
    notice: input?.notice ?? (input?.project?.id ? {task_id: input.project.id} : undefined),
    // The report's own hash is used as-is: the caller must never substitute a plan hash.
    report: {taskId: report.taskId, stage: input?.report?.stage, testedCommit: input?.report?.testedCommit, planHash: input?.report?.planHash ?? input?.report?.plan_hash},
    plan: input?.plan,
    build: input?.build,
  });
  return {...report, verification};
}
