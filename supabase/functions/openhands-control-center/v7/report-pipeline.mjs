// P03: the candidate entry point that both preserves the source report and refuses to
// accept a report that is not bound to one session, one approved stage and one build.
import {stopReport} from "./reports.mjs";
import {bindReport} from "./binding.mjs";

export function boundStopReport(input) {
  const report = stopReport(input);
  const binding = bindReport({
    project: input?.project,
    report: input?.report,
    notice: input?.notice ?? (input?.project?.id ? {task_id: input.project.id} : undefined),
    plan: input?.plan,
    build: input?.build,
  });
  return {...report, binding};
}
