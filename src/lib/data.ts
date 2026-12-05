import "server-only";
import type { AuthContext } from "@/lib/auth";
import { summarizeProgress, schoolState, type ProgressRow, type SchoolVisitState } from "@/lib/visits/progress";
import type { BrteRow, KoboSubmissionRow, PhotoRow, SchoolRow, TeacherRow, VisitRow } from "@/lib/types";

type Db = AuthContext["supabase"];

export type DirectorySchool = Pick<SchoolRow, "udise" | "name" | "category" | "distance_text" | "serial_no"> & {
  state: SchoolVisitState;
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
  const [districts, blocks, clusters, brtes, schools, progress] = await Promise.all([
    db.from("districts").select("id, name").order("name"),
    db.from("blocks").select("id, name, district_id").order("name"),
    db.from("clusters").select("id, name, block_id").order("name"),
    db.from("brtes").select("id, name, phone").order("name"),
    db.from("schools").select("udise, name, category, distance_text, serial_no, cluster_id, brte_id").order("serial_no"),
    db.from("school_progress").select("udise, has_started, has_submitted"),
  ]);
  const d = check(districts, "districts") as { id: string; name: string }[];
  const b = check(blocks, "blocks") as { id: string; name: string; district_id: string }[];
  const c = check(clusters, "clusters") as { id: string; name: string; block_id: string }[];
  const br = check(brtes, "brtes") as BrteRow[];
  const s = check(schools, "schools") as (Pick<SchoolRow, "udise" | "name" | "category" | "distance_text" | "serial_no" | "cluster_id" | "brte_id">)[];
  const p = check(progress, "progress") as ProgressRow[];
  const byUdise = new Map(p.map((x) => [x.udise, x]));
  const brteById = new Map(br.map((x) => [x.id, { id: x.id, name: x.name, phone: x.phone }]));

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
              .map((x) => ({
                udise: x.udise,
                name: x.name,
                category: x.category,
                distance_text: x.distance_text,
                serial_no: x.serial_no,
                state: schoolState(byUdise.get(x.udise)),
                brte: x.brte_id ? brteById.get(x.brte_id) ?? null : null,
              })),
          })),
      })),
  }));

  return { tree, counts: summarizeProgress(s.map((x) => x.udise), p) };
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
  distance_text: string | null;
  map_url: string | null;
};

/** Returns up to 5 unsubmitted schools in the same cluster (ordered by distance). */
export async function listNearbyRemainingSchools(
  db: Db,
  currentUdise: string,
  clusterId: string,
  distanceKm: number | null,
): Promise<NearbySchool[]> {
  const [schoolsRes, progressRes] = await Promise.all([
    db
      .from("schools")
      .select("udise, name, distance_text, distance_km, map_url")
      .eq("cluster_id", clusterId)
      .neq("udise", currentUdise),
    db.from("school_progress").select("udise, has_submitted"),
  ]);
  const schools = check(schoolsRes, "nearby schools") as (NearbySchool & { distance_km: number | null })[];
  const submitted = new Set(
    (check(progressRes, "progress") as { udise: string; has_submitted: boolean }[])
      .filter((p) => p.has_submitted)
      .map((p) => p.udise),
  );
  const base = distanceKm ?? 0;
  return schools
    .filter((s) => !submitted.has(s.udise))
    .sort((a, b) => Math.abs((a.distance_km ?? base) - base) - Math.abs((b.distance_km ?? base) - base))
    .slice(0, 5)
    .map(({ udise, name, distance_text, map_url }) => ({ udise, name, distance_text, map_url }));
}

export async function listSchoolVisits(db: Db, udise: string): Promise<VisitRow[]> {
  const res = await db.from("visits").select("*").eq("udise", udise).order("check_in_at", { ascending: false });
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
