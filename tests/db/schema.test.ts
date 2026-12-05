import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { parseDirectoryWorkbook, type DirectoryImport } from "@/lib/directory/parse-workbook";
import { asUser, createTestDb, type TestDb } from "./harness";

const RP = { id: "11111111-1111-4111-8111-111111111111", email: "rp@example.org" };
const RP2 = { id: "22222222-2222-4222-8222-222222222222", email: "rp2@example.org" };
const VIEWER = { id: "33333333-3333-4333-8333-333333333333", email: "viewer@example.org" };
const STRANGER = { id: "44444444-4444-4444-8444-444444444444", email: "someone@gmail.com" };
const ADMIN = { id: "55555555-5555-4555-8555-555555555555", email: "admin@example.org" };

let db: TestDb;
let payload: DirectoryImport;
const UDISE = "33072200101";

async function rows<T>(user: Parameters<typeof asUser>[1], sql: string, params: unknown[] = []) {
  return asUser(db, user, async (tx) => (await tx.query<T>(sql, params)).rows);
}

beforeAll(async () => {
  db = await createTestDb();
  for (const u of [RP, RP2, VIEWER, STRANGER, ADMIN]) {
    await db.query(`insert into auth.users(id, email, email_confirmed_at) values ($1, $2, now())`, [u.id, u.email]);
  }
  await db.exec(`
    insert into public.members(email, role) values
      ('rp@example.org', 'resource_person'),
      ('rp2@example.org', 'resource_person'),
      ('viewer@example.org', 'viewer'),
      ('admin@example.org', 'admin');
  `);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile("data/school-directory.xlsx");
  payload = parseDirectoryWorkbook(wb, "school-directory.xlsx");
  await rows("service_role", `select public.import_directory($1::jsonb)`, [JSON.stringify(payload)]);
});

describe("directory import", () => {
  it("loads 91 schools under Kallakurichi → Thirunavalur → 9 clusters", async () => {
    const [counts] = await rows<Record<string, number>>(RP, `
      select (select count(*)::int from schools) as schools,
             (select count(*)::int from districts) as districts,
             (select count(*)::int from blocks) as blocks,
             (select count(*)::int from clusters) as clusters,
             (select count(*)::int from schools where brte_id is not null) as with_brte,
             (select count(*)::int from school_teachers) as teachers`);
    expect(counts).toEqual({ schools: 91, districts: 1, blocks: 1, clusters: 9, with_brte: 91, teachers: 91 });
    const [h] = await rows<{ district: string; block: string }>(RP, `
      select d.name as district, b.name as block from districts d join blocks b on b.district_id = d.id`);
    expect(h).toEqual({ district: "KALLAKURICHI", block: "Thirunavalur" });
  });

  it("preserves distance text and workbook hyperlinks", async () => {
    const [s] = await rows<Record<string, unknown>>(RP, `select * from schools where udise = $1`, [UDISE]);
    expect(s.distance_text).toBe("20.9 KM");
    expect(Number(s.distance_km)).toBe(20.9);
    expect(s.map_url).toBe("https://maps.app.goo.gl/E9wvSG7JkxjHWn2cA");
    expect(String(s.profile_url)).toMatch(/^https:\/\/stackschools\.com\/schools\/33072200101\//);
  });

  it("is safe to rerun", async () => {
    await rows("service_role", `select public.import_directory($1::jsonb)`, [JSON.stringify(payload)]);
    const [c] = await rows<{ s: number; t: number; b: number; r: number }>("service_role", `
      select (select count(*)::int from schools) s, (select count(*)::int from school_teachers) t,
             (select count(*)::int from brtes) b, (select count(*)::int from import_runs) r`);
    expect(c).toEqual({ s: 91, t: 91, b: 5, r: 2 });
  });

  it("cannot be run by signed-in users", async () => {
    await expect(rows(ADMIN, `select public.import_directory('{}'::jsonb)`)).rejects.toThrow(/permission denied/);
  });
});

describe("access control", () => {
  it("hides the directory from signed-in non-members", async () => {
    const r = await rows<{ n: number }>(STRANGER, `select count(*)::int n from schools`);
    expect(r[0].n).toBe(0);
    const v = await rows<{ n: number }>(STRANGER, `select count(*)::int n from visits`);
    expect(v[0].n).toBe(0);
  });

  it("does not trust unconfirmed emails", async () => {
    const id = "66666666-6666-4666-8666-666666666666";
    await db.query(`insert into auth.users(id, email, email_confirmed_at) values ($1, 'unconfirmed@example.org', null)`, [id]);
    await db.query(`insert into members(email, role) values ('unconfirmed@example.org', 'admin')`);
    const r = await rows<{ n: number }>({ id, email: "unconfirmed@example.org" }, `select count(*)::int n from schools`);
    expect(r[0].n).toBe(0);
  });

  it("lets viewers read but not record visits", async () => {
    const r = await rows<{ n: number }>(VIEWER, `select count(*)::int n from schools`);
    expect(r[0].n).toBe(91);
    await expect(rows(VIEWER, `select * from start_visit($1)`, [UDISE])).rejects.toThrow(/Not authorized/);
  });

  it("only shows the NSNOP link to its own account (and admins)", async () => {
    await db.query(`update members set nsnop_url = 'https://example.org/rp' where email = 'rp@example.org'`);
    const own = await rows<{ email: string }>(RP, `select email from members`);
    expect(own.map((m) => m.email)).toEqual(["rp@example.org"]);
    const viewer = await rows<{ email: string }>(VIEWER, `select email from members`);
    expect(viewer.map((m) => m.email)).toEqual(["viewer@example.org"]);
    const admin = await rows<{ n: number }>(ADMIN, `select count(*)::int n from members`);
    expect(admin[0].n).toBeGreaterThanOrEqual(5);
  });
});

describe("visit lifecycle", () => {
  let visitId: string;
  let checkIn: string;
  let ref: string;

  it("check-in is retry-safe and keeps the original server time", async () => {
    const [a] = await rows<{ id: string; check_in_at: string; visit_ref: string }>(RP, `select * from start_visit($1)`, [UDISE]);
    await new Promise((r) => setTimeout(r, 20));
    const [b] = await rows<{ id: string; check_in_at: string }>(RP, `select * from start_visit($1)`, [UDISE]);
    expect(b.id).toBe(a.id);
    expect(new Date(b.check_in_at).getTime()).toBe(new Date(a.check_in_at).getTime());
    expect(a.visit_ref).toMatch(/^MV-[0-9A-F]{8}$/);
    visitId = a.id;
    checkIn = a.check_in_at;
    ref = a.visit_ref;
  });

  it("keeps a separate visit per person", async () => {
    const [other] = await rows<{ id: string }>(RP2, `select * from start_visit($1)`, [UDISE]);
    expect(other.id).not.toBe(visitId);
  });

  it("blocks direct edits to timestamps and other people's visits", async () => {
    await expect(rows(RP, `update visits set check_in_at = now() - interval '1 day' where id = $1`, [visitId]))
      .rejects.toThrow(/permission denied/);
    await expect(rows(RP, `insert into visits(udise, recorded_by, visit_ref) values ($1, $2, 'MV-X')`, [UDISE, RP.id]))
      .rejects.toThrow(/permission denied/);
    const updated = await rows(RP2, `update visits set current_step = 3 where id = $1 returning id`, [visitId]);
    expect(updated).toHaveLength(0);
    const own = await rows(RP, `update visits set current_step = 2 where id = $1 returning id`, [visitId]);
    expect(own).toHaveLength(1);
  });

  it("counts the school as in progress", async () => {
    const [p] = await rows<{ has_started: boolean; has_submitted: boolean }>(VIEWER, `select * from school_progress where udise = $1`, [UDISE]);
    expect(p).toEqual({ udise: UDISE, has_started: true, has_submitted: false });
  });

  it("refuses submission until each step is complete", async () => {
    await expect(rows(RP, `select * from submit_visit($1, '{}')`, [visitId])).rejects.toThrow(/step:5/);
  });

  it("check-out is retry-safe", async () => {
    const [a] = await rows<{ check_out_at: string; check_in_at: string }>(RP, `select * from check_out_visit($1)`, [visitId]);
    const [b] = await rows<{ check_out_at: string }>(RP, `select * from check_out_visit($1)`, [visitId]);
    expect(b.check_out_at).toEqual(a.check_out_at);
    expect(a.check_in_at).toEqual(checkIn);
    await expect(rows(RP, `select * from submit_visit($1, '{}')`, [visitId])).rejects.toThrow(/step:2 Add at least one photo/);
  });

  it("attaches photos only after the object exists in private storage", async () => {
    const photoId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const objectPath = `${visitId}/${photoId}.jpg`;
    await rows(RP, `insert into visit_photos(id, visit_id, storage_path, original_name, content_type, size_bytes)
                    values ($1, $2, $3, 'a.jpg', 'image/jpeg', 10)`, [photoId, visitId, objectPath]);
    await expect(rows(RP2, `insert into visit_photos(visit_id, storage_path, original_name, content_type, size_bytes)
                    values ($1, $2, 'b.jpg', 'image/jpeg', 10)`, [visitId, `${visitId}/x.jpg`])).rejects.toThrow(/row-level security/);
    await expect(rows(RP, `select * from submit_visit($1, '{}')`, [visitId])).rejects.toThrow(/step:2 Photo uploads are still pending/);
    await expect(rows(RP, `select * from complete_photo($1)`, [photoId])).rejects.toThrow(/Upload not found/);

    // Storage policy: someone else cannot write to this path; the owner can.
    await expect(rows(RP2, `insert into storage.objects(bucket_id, name) values ('visit-photos', $1)`, [objectPath]))
      .rejects.toThrow(/row-level security/);
    await expect(rows(RP, `insert into storage.objects(bucket_id, name) values ('visit-photos', $1)`, [`${visitId}/unregistered.jpg`]))
      .rejects.toThrow(/row-level security/);
    await rows(RP, `insert into storage.objects(bucket_id, name) values ('visit-photos', $1)`, [objectPath]);

    const [done] = await rows<{ status: string }>(RP, `select * from complete_photo($1)`, [photoId]);
    expect(done.status).toBe("uploaded");
    const [again] = await rows<{ status: string }>(RP, `select * from complete_photo($1)`, [photoId]);
    expect(again.status).toBe("uploaded");
    const seen = await rows(STRANGER, `select * from storage.objects where bucket_id = 'visit-photos'`);
    expect(seen).toHaveLength(0);
    await expect(rows(RP, `select * from submit_visit($1, '{}')`, [visitId])).rejects.toThrow(/step:3/);
  });

  it("stores each Kobo submission once and attaches it to the visit", async () => {
    const call = (sub: string, refValue: string | null, type: string) =>
      rows<{ kobo_row_id: string; matched_visit_id: string | null; duplicate: boolean }>("service_role",
        `select * from record_kobo_submission('aAsset', $1, $2, $3, now(), '{"a":1}'::jsonb)`, [sub, refValue, type]);
    const [first] = await call("1001", ref, "individual");
    expect(first).toMatchObject({ matched_visit_id: visitId, duplicate: false });
    const [repeat] = await call("1001", ref, "individual");
    expect(repeat).toMatchObject({ matched_visit_id: visitId, duplicate: true, kobo_row_id: first.kobo_row_id });
    const [support] = await call("1002", ref, "support");
    expect(support.matched_visit_id).toBe(visitId);
    const [unmatched] = await call("1003", "MV-NOPE0000", "individual");
    expect(unmatched.matched_visit_id).toBeNull();

    const subs = await rows<{ submission_id: string; delivery_count: number; visit_type: string }>(RP,
      `select submission_id, delivery_count, visit_type from kobo_submissions where visit_id = $1 order by submission_id`, [visitId]);
    expect(subs).toEqual([
      { submission_id: "1001", delivery_count: 2, visit_type: "individual" },
      { submission_id: "1002", delivery_count: 1, visit_type: "support" },
    ]);
    await expect(rows(RP, `insert into kobo_submissions(asset_uid, submission_id, payload) values ('x','y','{}')`))
      .rejects.toThrow(/permission denied/);
    await expect(rows(RP, `select * from submit_visit($1, '{}')`, [visitId])).rejects.toThrow(/step:4/);
  });

  it("submits once, then the visit is locked and the school counts as completed", async () => {
    await rows(RP, `update visits set vallamai_option = 'brte', vallamai_item_ids = '{brte.dev.01}' where id = $1`, [visitId]);
    const [a] = await rows<{ status: string; submitted_at: string }>(RP, `select * from submit_visit($1, '{"ok":true}')`, [visitId]);
    expect(a.status).toBe("submitted");
    const [b] = await rows<{ submitted_at: string }>(RP, `select * from submit_visit($1, '{}')`, [visitId]);
    expect(b.submitted_at).toEqual(a.submitted_at);

    const locked = await rows(RP, `update visits set vallamai_option = 'teachers' where id = $1 returning id`, [visitId]);
    expect(locked).toHaveLength(0);
    const [p] = await rows<{ has_submitted: boolean }>(VIEWER, `select * from school_progress where udise = $1`, [UDISE]);
    expect(p.has_submitted).toBe(true);

    // A new check-in after submission starts a new visit record.
    const [next] = await rows<{ id: string }>(RP, `select * from start_visit($1)`, [UDISE]);
    expect(next.id).not.toBe(visitId);
  });

  it("lets members store the report package only for submitted visits", async () => {
    await rows(VIEWER, `insert into storage.objects(bucket_id, name) values ('visit-reports', $1)`, [`${visitId}/report.zip`]);
    const [open] = await rows<{ id: string }>(RP2, `select id from visits where recorded_by = $1 and status = 'in_progress'`, [RP2.id]);
    await expect(rows(RP2, `insert into storage.objects(bucket_id, name) values ('visit-reports', $1)`, [`${open.id}/report.zip`]))
      .rejects.toThrow(/row-level security/);
    await expect(rows(STRANGER, `insert into storage.objects(bucket_id, name) values ('visit-reports', $1)`, [`${visitId}/other.zip`]))
      .rejects.toThrow(/row-level security/);
  });
});
