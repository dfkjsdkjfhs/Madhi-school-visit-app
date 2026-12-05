import "server-only";
import type { AuthContext } from "@/lib/auth";
import { summarizeProgress, schoolState, type ProgressRow, type SchoolVisitState } from "@/lib/visits/progress";
import type { BrteRow, KoboSubmissionRow, PhotoRow, SchoolRow, TeacherRow, VisitRow } from "@/lib/types";

type Db = AuthContext["supabase"];

export type DirectorySchool = Pick<SchoolRow, "udise" | "name" | "category" | "distance_text" | "serial_no"> & {
  state: SchoolVisitState;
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
  const [districts, blocks, clusters, schools, progress] = await Promise.all([
    db.from("districts").select("id, name").order("name"),
    db.from("blocks").select("id, name, district_id").order("name"),
    db.from("clusters").select("id, name, block_id").order("name"),
    db.from("schools").select("udise, name, category, distance_text, serial_no, cluster_id").order("serial_no"),
    db.from("school_progress").select("udise, has_started, has_submitted"),
  ]);
  const d = check(districts, "districts") as { id: string; name: string }[];
  const b = check(blocks, "blocks") as { id: string; name: string; district_id: string }[];
  const c = check(clusters, "clusters") as { id: string; name: string; block_id: string }[];
  const s = check(schools, "schools") as (DirectorySchool & { cluster_id: string })[];
  const p = check(progress, "progress") as ProgressRow[];
  const byUdise = new Map(p.map((x) => [x.udise, x]));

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
  const res = await db
    .from("schools")
    .select("*, clusters(id, name, blocks(name, districts(name))), brtes(id, name, phone)")
    .eq("udise", udise)
    .maybeSingle();
  const row = check(res, "school") as
    | (SchoolRow & {
        clusters: { id: string; name: string; blocks: { name: string; districts: { name: string } } };
        brtes: BrteRow | null;
      })
    | null;
  if (!row) return null;
  const teachers = check(
    await db.from("school_teachers").select("id, udise, name, phone, teacher_ref, grade_type, grade_combination").eq("udise", udise).order("name"),
    "teachers",
  ) as TeacherRow[];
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

export async function listSchoolVisits(db: Db, udise: string): Promise<VisitRow[]> {
  const res = await db.from("visits").select("*").eq("udise", udise).order("check_in_at", { ascending: false });
  return check(res, "visits") as VisitRow[];
}

export type VisitBundle = {
  visit: VisitRow;
  photos: PhotoRow[];
  kobo: KoboSubmissionRow[];
};

export async function getVisitBundle(db: Db, visitId: string): Promise<VisitBundle | null> {
  const v = await db.from("visits").select("*").eq("id", visitId).maybeSingle();
  const visit = check(v, "visit") as VisitRow | null;
  if (!visit) return null;
  const [photos, kobo] = await Promise.all([
    db.from("visit_photos").select("*").eq("visit_id", visitId).order("created_at"),
    db.from("kobo_submissions").select("*").eq("visit_id", visitId).order("received_at"),
  ]);
  return {
    visit,
    photos: check(photos, "photos") as PhotoRow[],
    kobo: check(kobo, "classroom responses") as KoboSubmissionRow[],
  };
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
