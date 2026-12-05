export type SchoolVisitState = "completed" | "in_progress" | "not_started";

export type ProgressRow = { udise: string; has_started: boolean; has_submitted: boolean };

export function schoolState(p: ProgressRow | undefined): SchoolVisitState {
  if (!p) return "not_started";
  if (p.has_submitted) return "completed";
  if (p.has_started) return "in_progress";
  return "not_started";
}

/**
 * Dashboard counts by distinct school, so repeat visits never inflate progress.
 *   completed   – at least one submitted visit
 *   in progress – a started (checked-in) visit and no submitted visit
 *   remaining   – no visit started yet
 */
export function summarizeProgress(schoolUdises: string[], progress: ProgressRow[]) {
  const byUdise = new Map(progress.map((p) => [p.udise, p]));
  const counts = { total: 0, completed: 0, inProgress: 0, remaining: 0 };
  for (const udise of new Set(schoolUdises)) {
    counts.total++;
    const s = schoolState(byUdise.get(udise));
    if (s === "completed") counts.completed++;
    else if (s === "in_progress") counts.inProgress++;
    else counts.remaining++;
  }
  return counts;
}
