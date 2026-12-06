import "server-only";
import type { AuthContext } from "@/lib/auth";
import { summarizeProgress, schoolState, type ProgressRow, type SchoolVisitState } from "@/lib/visits/progress";
import type { BrteRow, KoboSubmissionRow, PhotoRow, SchoolRow, TeacherRow, TermNumber, VisitRow } from "@/lib/types";

type Db = AuthContext["supabase"];

export type TermCounts = { total: number; completed: number; inProgress: number; remaining: number };

export type DirectorySchool = Pick<SchoolRow, "udise" | "name" | "category" | "distance_text" | "serial_no"> & {
  state: SchoolVisitState;
  states: Record<TermNumber, SchoolVisitState>;
  brte: { id: string; name: string; phone: string } | null;
};
export type DirectoryTree = {
  id: string;
  name: string;
  blocks: { id: string; name: string; clusters: { id: string; name: string; schools: DirectorySchool[] }[] }[];
}[];

function check<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`Could not load ${what}: ${res.error.message}`);
  return res.data as T;
}

export async function getDirectory(db: Db) {
  const [districts, blocks, clusters, brtes, schools, termProgress] = await Promise.all([
    db.from("districts").select("id, name").order("name"),
    db.from("blocks").select("id, name, district_id").order("name"),
    db.from("clusters").select("id, name, block_id").order("name"),
    db.from("brtes").select("id, name, phone").order("name"),
    db.from("schools").select("udise, name, category, distance_text, serial_no, cluster_id, brte_id").order("serial_no"),
    db.from("school_term_progress").select("udise, term, has_started, has_submitted"),
  ]);
  const d = check(districts, "districts") as { id: string; name: string }[];
  const b = check(blocks, "blocks") as { id: string; name: string; district_id: string }[];
  const c = check(clusters, "clusters") as { id: string; name: string; block_id: string }[];
  const br = check(brtes, "brtes") as BrteRow[];
  const s = check(schools, "schools") as Pick<SchoolRow, "udise" | "name" | "category" | "distance_text" | "serial_no" | "cluster_id" | "brte_id">[];
  const tp = check(termProgress, "term progress") as (ProgressRow & { term: TermNumber })[];
  const brteById = new Map(br.map((x) => [x.id, { id: x.id, name: x.name, phone: x.phone }]));

  const byTerm = {
    1: new Map<string, ProgressRow>(),
    2: new Map<string, ProgressRow>(),
    3: new Map<string, ProgressRow>(),
  };
  for (const row of tp) {
    if (row.term === 1 || row.term === 2 || row.term === 3) {
      byTerm[row.term].set(row.udise, row);
    }
  }

  const udises = s.map((x) => x.udise);
  const countsByTerm: Record<TermNumber, TermCounts> = {
    1: summarizeProgress(udises, [...byTerm[1].values()]),
    2: summarizeProgress(udises, [...byTerm[2].values()]),
    3: summarizeProgress(udises, [...byTerm[3].values()]),
  };
  const overallCounts: TermCounts = {
    total: countsByTerm[1].total + countsByTerm[2].total + countsByTerm[3].total,
    completed: countsByTerm[1].completed + countsByTerm[2].completed + countsByTerm[3].completed,
    inProgress: countsByTerm[1].inProgress + countsByTerm[2].inProgress + countsByTerm[3].inProgress,
    remaining: countsByTerm[1].remaining + countsByTerm[2].remaining + countsByTerm[3].remaining,
  };

  const tree: DirectoryTree = d.map((district) => ({
    id: district.id,
    name: district.name,
    blocks: b
      .filter((x) => x.district_id === district.id)
      .map((block) => ({
        id: block.id,
        name: block.name,
        clusters: c
          .filter((x) => x.block_id === block.id)
          .map((cluster) => ({
            id: cluster.id,
            name: cluster.name,
            schools: s
              .filter((x) => x.cluster_id === cluster.id)
              .map((x) => {
                const states: Record<TermNumber, SchoolVisitState> = {
                  1: schoolState(byTerm[1].get(x.udise)),
                  2: schoolState(byTerm[2].get(x.udise)),
                  3: schoolState(byTerm[3].get(x.udise)),
                };
                return {
                  udise: x.udise,
                  name: x.name,
                  category: x.category,
                  distance_text: x.distance_text,
                  serial_no: x.serial_no,
                  state: states[1],
                  states,
                  brte: x.brte_id ? brteById.get(x.brte_id) ?? null : null,
                };
              }),
          })),
      })),
  }));

  return { tree, counts: countsByTerm[1], countsByTerm, overallCounts };
}

export type SchoolDetails = SchoolRow & {
  cluster: { id: string; name: string };
  block: string;
  district: string;
  brte: BrteRow | null;
  teachers: TeacherRow[];
};

export async function getSchool(db: Db, udise: string): Promise<SchoolDetails | null> {
  const [schoolRes, teachersRes] = await Promise.all([
    db
      .from("schools")
      .select("*, clusters(id, name, blocks(name, districts(name))), brtes(id, name, phone)")
      .eq("udise", udise)
      .maybeSingle(),
    db
      .from("school_teachers")
      .select("id, udise, name, phone, teacher_ref, grade_type, grade_combination")
      .eq("udise", udise)
      .order("name"),
  ]);
  const row = check(schoolRes, "school") as
    | (SchoolRow & {
        clusters: { id: string; name: string; blocks: { name: string; districts: { name: string } } };
        brtes: BrteRow | null;
      })
    | null;
  if (!row) return null;
  const teachers = check(teachersRes, "teachers") as TeacherRow[];
  const { clusters, brtes, ...school } = row;
  return {
    ...school,
    cluster: { id: clusters.id, name: clusters.name },
    block: clusters.blocks.name,
    district: clusters.blocks.districts.name,
    brte: brtes,
    teachers,
  };
}

export async function getOpenVisit(db: Db, udise: string, userId: string): Promise<VisitRow | null> {
  const res = await db.from("visits").select("*").eq("udise", udise).eq("recorded_by", userId).eq("status", "in_progress").maybeSingle();
  return check(res, "visit") as VisitRow | null;
}

export type NearbySchool = {
  udise: string;
  name: string;
  distanceKm: number;
  mapUrl: string | null;
  lat: number;
  lng: number;
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Returns up to 5 unsubmitted schools nearest to the given coordinates (for a term or overall). */
export async function listNearbySchoolsByGps(
  db: Db,
  currentUdise: string,
  lat: number,
  lng: number,
  limit = 5,
  term?: TermNumber,
): Promise<NearbySchool[]> {
  const [schoolsRes, progressRes] = await Promise.all([
    db.from("schools").select("udise, name, map_url, lat, lng").neq("udise", currentUdise),
    term
      ? db.from("school_term_progress").select("udise, has_submitted").eq("term", term)
      : db.from("school_progress").select("udise, has_submitted"),
  ]);
  const schools = check(schoolsRes, "nearby schools") as {
    udise: string;
    name: string;
    map_url: string | null;
    lat: number | null;
    lng: number | null;
  }[];
  const submitted = new Set(
    (check(progressRes, "progress") as { udise: string; has_submitted: boolean }[])
      .filter((p) => p.has_submitted)
      .map((p) => p.udise),
  );
  return schools
    .filter((s): s is typeof s & { lat: number; lng: number } => !submitted.has(s.udise) && s.lat != null && s.lng != null)
    .map((s) => ({
      udise: s.udise,
      name: s.name,
      distanceKm: Math.round(haversineKm(lat, lng, s.lat, s.lng) * 10) / 10,
      mapUrl: s.map_url,
      lat: s.lat,
      lng: s.lng,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

export type RecentVisit = {
  id: string;
  udise: string;
  schoolName: string;
  term: TermNumber;
  visitRef: string;
  checkInAt: string;
  checkOutAt: string | null;
  submittedAt: string | null;
  reportDownloadedAt: string | null;
  filesCleanedAt: string | null;
};

export async function listRecentSubmittedVisits(db: Db, limit = 100): Promise<RecentVisit[]> {
  const res = await db
    .from("visits")
    .select("id, udise, term, visit_ref, check_in_at, check_out_at, submitted_at, report_downloaded_at, files_cleaned_at, schools(name)")
    .eq("status", "submitted")
    .order("submitted_at", { ascending: false })
    .limit(limit);
  const rows = check(res, "recent visits") as (VisitRow & {
    report_downloaded_at: string | null;
    files_cleaned_at: string | null;
    schools: { name: string } | { name: string }[] | null;
  })[];
  return rows.map((v) => {
    const rel = v.schools;
    const schoolName = (Array.isArray(rel) ? rel[0]?.name : rel?.name) ?? v.udise;
    return {
      id: v.id,
      udise: v.udise,
      schoolName,
      term: (v.term === 2 || v.term === 3 ? v.term : 1) as TermNumber,
      visitRef: v.visit_ref,
      checkInAt: v.check_in_at,
      checkOutAt: v.check_out_at,
      submittedAt: v.submitted_at,
      reportDownloadedAt: v.report_downloaded_at,
      filesCleanedAt: v.files_cleaned_at,
    };
  });
}

export type AnalyticsSchool = {
  udise: string;
  name: string;
  category: string;
  clusterId: string;
  clusterName: string;
  brteId: string;
  brteName: string;
  states: Record<TermNumber, SchoolVisitState>;
};

export type AnalyticsVisit = {
  id: string;
  udise: string;
  term: TermNumber;
  checkInAt: string;
  checkOutAt: string | null;
  submittedAt: string | null;
  vallamaiOption: string | null;
  visitTypes: string[];
};

export async function getAnalyticsData(db: Db): Promise<{ schools: AnalyticsSchool[]; visits: AnalyticsVisit[] }> {
  const [clustersRes, brtesRes, schoolsRes, termProgressRes, visitsRes, koboRes] = await Promise.all([
    db.from("clusters").select("id, name"),
    db.from("brtes").select("id, name"),
    db.from("schools").select("udise, name, category, cluster_id, brte_id"),
    db.from("school_term_progress").select("udise, term, has_started, has_submitted"),
    db.from("visits").select("id, udise, term, status, check_in_at, check_out_at, submitted_at, vallamai_option").eq("status", "submitted"),
    db.from("kobo_submissions").select("visit_id, visit_type"),
  ]);

  const clusters = new Map((check(clustersRes, "clusters") as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const brtes = new Map((check(brtesRes, "brtes") as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const tp = check(termProgressRes, "term progress") as (ProgressRow & { term: TermNumber })[];
  const byTerm = {
    1: new Map<string, ProgressRow>(),
    2: new Map<string, ProgressRow>(),
    3: new Map<string, ProgressRow>(),
  };
  for (const row of tp) {
    if (row.term === 1 || row.term === 2 || row.term === 3) byTerm[row.term].set(row.udise, row);
  }
  const schoolsRaw = check(schoolsRes, "schools") as {
    udise: string;
    name: string;
    category: string | null;
    cluster_id: string;
    brte_id: string | null;
  }[];
  const visitsRaw = check(visitsRes, "visits") as {
    id: string;
    udise: string;
    term: TermNumber | null;
    check_in_at: string;
    check_out_at: string | null;
    submitted_at: string | null;
    vallamai_option: string | null;
  }[];
  const koboRaw = check(koboRes, "kobo") as { visit_id: string | null; visit_type: string | null }[];

  const koboByVisit = new Map<string, string[]>();
  for (const k of koboRaw) {
    if (!k.visit_id || !k.visit_type) continue;
    const arr = koboByVisit.get(k.visit_id) ?? [];
    arr.push(k.visit_type);
    koboByVisit.set(k.visit_id, arr);
  }

  const schools: AnalyticsSchool[] = schoolsRaw.map((s) => ({
    udise: s.udise,
    name: s.name,
    category: s.category?.trim() || "Uncategorized",
    clusterId: s.cluster_id,
    clusterName: clusters.get(s.cluster_id) ?? s.cluster_id,
    brteId: s.brte_id ?? "unassigned",
    brteName: s.brte_id ? brtes.get(s.brte_id) ?? "Unassigned" : "Unassigned",
    states: {
      1: schoolState(byTerm[1].get(s.udise)),
      2: schoolState(byTerm[2].get(s.udise)),
      3: schoolState(byTerm[3].get(s.udise)),
    },
  }));

  const visits: AnalyticsVisit[] = visitsRaw.map((v) => ({
    id: v.id,
    udise: v.udise,
    term: v.term === 2 || v.term === 3 ? v.term : 1,
    checkInAt: v.check_in_at,
    checkOutAt: v.check_out_at,
    submittedAt: v.submitted_at,
    vallamaiOption: v.vallamai_option,
    visitTypes: koboByVisit.get(v.id) ?? [],
  }));

  return { schools, visits };
}

export async function listSchoolVisits(db: Db, udise: string): Promise<VisitRow[]> {
  const res = await db
    .from("visits")
    .select("id, udise, recorded_by, term, status, visit_ref, check_in_at, check_out_at, submitted_at, current_step, vallamai_option, vallamai_item_ids, vallamai_list_version, vallamai_other")
    .eq("udise", udise)
    .order("check_in_at", { ascending: false });
  return check(res, "visits") as VisitRow[];
}

export type VisitBundle = {
  visit: VisitRow;
  photos: PhotoRow[];
  kobo: KoboSubmissionRow[];
};

export async function getVisitAttachments(db: Db, visitId: string): Promise<{ photos: PhotoRow[]; kobo: KoboSubmissionRow[] }> {
  const [photos, kobo] = await Promise.all([
    db.from("visit_photos").select("*").eq("visit_id", visitId).order("created_at"),
    db.from("kobo_submissions").select("*").eq("visit_id", visitId).order("received_at"),
  ]);
  return {
    photos: check(photos, "photos") as PhotoRow[],
    kobo: check(kobo, "classroom responses") as KoboSubmissionRow[],
  };
}

export async function getVisitBundle(db: Db, visitId: string): Promise<VisitBundle | null> {
  const v = await db.from("visits").select("*").eq("id", visitId).maybeSingle();
  const visit = check(v, "visit") as VisitRow | null;
  if (!visit) return null;
  const { photos, kobo } = await getVisitAttachments(db, visitId);
  return { visit, photos, kobo };
}

/** Short-lived signed URLs for uploaded photo previews. */
export async function signPhotoUrls(db: Db, photos: PhotoRow[], expiresIn = 3600): Promise<Record<string, string>> {
  const uploaded = photos.filter((p) => p.status === "uploaded");
  if (uploaded.length === 0) return {};
  const { data, error } = await db.storage.from("visit-photos").createSignedUrls(uploaded.map((p) => p.storage_path), expiresIn);
  if (error || !data) return {};
  const out: Record<string, string> = {};
  for (const item of data) {
    const photo = uploaded.find((p) => p.storage_path === item.path);
    if (photo && item.signedUrl) out[photo.id] = item.signedUrl;
  }
  return out;
}
