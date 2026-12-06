export type MemberRole = "admin" | "resource_person" | "viewer";

export type Member = {
  email: string;
  role: MemberRole;
  display_name: string | null;
  nsnop_url: string | null;
};

export type SchoolRow = {
  udise: string;
  cluster_id: string;
  serial_no: number | null;
  name: string;
  category: string | null;
  location_label: string | null;
  map_url: string | null;
  profile_url: string | null;
  distance_text: string | null;
  distance_km: number | null;
  brte_id: string | null;
  hm_name: string | null;
  hm_phone: string | null;
};

export type TeacherRow = {
  id: string;
  udise: string;
  name: string;
  phone: string | null;
  teacher_ref: string | null;
  grade_type: string | null;
  grade_combination: string | null;
};

export type BrteRow = { id: string; name: string; phone: string };

export type VisitStatus = "in_progress" | "submitted";
export type VallamaiOptionId = "brte" | "teachers" | "both";

export type TermNumber = 1 | 2 | 3;

export type VisitRow = {
  id: string;
  udise: string;
  recorded_by: string;
  term: TermNumber;
  status: VisitStatus;
  visit_ref: string;
  check_in_at: string;
  check_out_at: string | null;
  submitted_at: string | null;
  current_step: number;
  vallamai_option: VallamaiOptionId | null;
  vallamai_item_ids: string[];
  vallamai_list_version: string | null;
  vallamai_other?: { brte?: string; teachers?: string } | null;
  submission_snapshot: unknown;
  created_at: string;
};

export type PhotoRow = {
  id: string;
  visit_id: string;
  storage_path: string;
  original_name: string;
  content_type: string;
  size_bytes: number;
  status: "pending" | "uploaded";
  created_at: string;
  uploaded_at: string | null;
};

export type KoboSubmissionRow = {
  id: string;
  asset_uid: string;
  submission_id: string;
  visit_ref: string | null;
  visit_id: string | null;
  visit_type: string | null;
  kobo_submitted_at: string | null;
  payload: Record<string, unknown>;
  received_at: string;
};
