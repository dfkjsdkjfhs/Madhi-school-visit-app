import type { KoboSubmissionRow, PhotoRow, VisitRow } from "@/lib/types";

export const STEPS = [
  { n: 1, title: "NSNOP & check-in", short: "Check-in" },
  { n: 2, title: "Photos", short: "Photos" },
  { n: 3, title: "Classroom visit", short: "Classroom" },
  { n: 4, title: "Vallamai", short: "Vallamai" },
  { n: 5, title: "Check-out & submit", short: "Submit" },
] as const;

export const MIN_PHOTOS = 1;

export type VisitState = {
  visit: Pick<VisitRow, "check_in_at" | "check_out_at" | "status" | "vallamai_option"> | null;
  photos: Pick<PhotoRow, "status">[];
  /** Uploads still queued or failed on this device (not yet a DB row or still pending). */
  localPendingUploads?: number;
  kobo: Pick<KoboSubmissionRow, "id">[];
};

export function completedSteps(s: VisitState): Set<number> {
  const done = new Set<number>();
  if (!s.visit) return done;
  if (s.visit.check_in_at) done.add(1);
  const uploaded = s.photos.filter((p) => p.status === "uploaded").length;
  const pending = s.photos.filter((p) => p.status === "pending").length + (s.localPendingUploads ?? 0);
  if (uploaded >= MIN_PHOTOS && pending === 0) done.add(2);
  if (s.kobo.length > 0) done.add(3);
  if (s.visit.vallamai_option) done.add(4);
  if (s.visit.status === "submitted") done.add(5);
  return done;
}

export type SubmissionIssue = { step: number; message: string };

/** Server-side submission rules; the database function re-checks the same rules. */
export function submissionIssues(s: VisitState): SubmissionIssue[] {
  const issues: SubmissionIssue[] = [];
  if (!s.visit) return [{ step: 1, message: "Check in to start the visit." }];
  const pending = s.photos.filter((p) => p.status === "pending").length + (s.localPendingUploads ?? 0);
  const uploaded = s.photos.filter((p) => p.status === "uploaded").length;
  if (pending > 0) issues.push({ step: 2, message: `${pending} photo upload(s) still pending or failed. Retry or remove them.` });
  else if (uploaded < MIN_PHOTOS) issues.push({ step: 2, message: "Add at least one photo." });
  if (s.kobo.length === 0) issues.push({ step: 3, message: "Classroom visit responses have not been received yet." });
  if (!s.visit.vallamai_option) issues.push({ step: 4, message: "Choose BRTE Vallamai or Teachers Vallamai." });
  if (!s.visit.check_out_at) issues.push({ step: 5, message: "Check out before submitting." });
  return issues;
}

/** Maps "step:N message" errors raised by submit_visit() to an issue. */
export function parseDbStepError(message: string): SubmissionIssue | null {
  const m = message.match(/step:(\d)\s+(.*)/);
  return m ? { step: Number(m[1]), message: m[2] } : null;
}
