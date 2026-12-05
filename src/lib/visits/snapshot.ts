import type { ReportData } from "@/lib/report/build";

/** Stored on the visit at submission so reports keep the details as submitted. */
export type SubmissionSnapshot = {
  recordedBy: string;
  school: ReportData["school"];
  vallamai: ReportData["vallamai"];
  photoCount: number;
  classroomSubmissionIds: string[];
};
