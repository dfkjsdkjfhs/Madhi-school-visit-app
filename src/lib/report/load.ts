import "server-only";
import type { AuthContext } from "@/lib/auth";
import { getSchool, getVisitBundle } from "@/lib/data";
import { humanizeVisitType, responseEntries } from "@/lib/kobo/payload";
import { extensionFor } from "@/lib/photos/rules";
import type { ReportData } from "@/lib/report/build";
import type { SubmissionSnapshot } from "@/lib/visits/snapshot";

/** Assembles report data from the saved, submitted visit. */
export async function loadReportData(ctx: AuthContext, visitId: string): Promise<ReportData | null> {
  const bundle = await getVisitBundle(ctx.supabase, visitId);
  if (!bundle || bundle.visit.status !== "submitted") return null;
  const snap = bundle.visit.submission_snapshot as SubmissionSnapshot | null;
  const school = snap?.school ?? (await getSchool(ctx.supabase, bundle.visit.udise).then((s) => s && snapshotSchool(s)));
  if (!school) return null;

  const uploaded = bundle.photos.filter((p) => p.status === "uploaded");
  const photos = await Promise.all(
    uploaded.map(async (p, i) => {
      const { data, error } = await ctx.supabase.storage.from("visit-photos").download(p.storage_path);
      if (error || !data) throw new Error(`Could not read photo ${p.original_name}: ${error?.message ?? "missing"}`);
      const base = p.original_name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60) || "photo";
      return {
        fileName: `${String(i + 1).padStart(2, "0")}-${base}.${extensionFor(p.content_type)}`,
        originalName: p.original_name,
        bytes: new Uint8Array(await data.arrayBuffer()),
      };
    }),
  );

  return {
    generatedAt: new Date().toISOString(),
    visit: {
      ref: bundle.visit.visit_ref,
      recordedBy: snap?.recordedBy ?? "—",
      checkInAt: bundle.visit.check_in_at,
      checkOutAt: bundle.visit.check_out_at,
      submittedAt: bundle.visit.submitted_at,
    },
    school,
    vallamai: snap?.vallamai ?? { optionLabel: bundle.visit.vallamai_option, listVersion: bundle.visit.vallamai_list_version, approvedList: false, items: [] },
    classroom: bundle.kobo.map((k) => ({
      submissionId: k.submission_id,
      visitType: humanizeVisitType(k.visit_type),
      submittedAt: k.kobo_submitted_at ?? k.received_at,
      entries: responseEntries(k.payload),
      raw: k.payload,
    })),
    photos,
  };
}

export function snapshotSchool(s: NonNullable<Awaited<ReturnType<typeof getSchool>>>): ReportData["school"] {
  return {
    name: s.name,
    udise: s.udise,
    category: s.category,
    district: s.district,
    block: s.block,
    cluster: `${s.cluster.name} (${s.cluster.id})`,
    distanceText: s.distance_text,
    locationLabel: s.location_label,
    mapUrl: s.map_url,
    profileUrl: s.profile_url,
    brte: s.brte ? { name: s.brte.name, phone: s.brte.phone } : null,
    hm: { name: s.hm_name, phone: s.hm_phone },
    teachers: s.teachers.map((t) => ({ name: t.name, phone: t.phone })),
  };
}
