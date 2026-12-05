import type { PhotoRow, VisitRow } from "@/lib/types";

export type ServerPhoto = PhotoRow & { previewUrl: string | null };
export type KoboSummary = {
  id: string;
  submissionId: string;
  visitType: string;
  submittedAt: string | null;
  receivedAt: string;
};
export type VisitState = { visit: VisitRow; photos: ServerPhoto[]; kobo: KoboSummary[] };
