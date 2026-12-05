import { NextResponse } from "next/server";
import { jsonError, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { buildReportZip, reportFileName } from "@/lib/report/build";
import { loadReportData } from "@/lib/report/load";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

/**
 * Downloads the report package for a submitted visit. The ZIP is generated
 * from the saved visit on first request, stored privately, and served through
 * a short-lived signed URL (so large photo sets are not limited by function
 * response size). Later downloads reuse the stored package.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi();
  if (ctx instanceof NextResponse) return ctx;

  const { data: visit, error } = await ctx.supabase
    .from("visits")
    .select("id, udise, visit_ref, check_in_at, submitted_at, status, schools(name)")
    .eq("id", id)
    .maybeSingle();
  if (error) return jsonError(error.message, 500);
  if (!visit) return jsonError("Visit not found", 404);
  if (visit.status !== "submitted") return jsonError("The report is available after the visit is submitted", 409);

  const schoolRel = visit.schools as unknown as { name: string } | { name: string }[] | null;
  const schoolName = (Array.isArray(schoolRel) ? schoolRel[0]?.name : schoolRel?.name) ?? visit.udise;
  const path = `${id}/report.zip`;
  const fileName = reportFileName(schoolName, visit.submitted_at ?? visit.check_in_at);
  const bucket = ctx.supabase.storage.from("visit-reports");

  let signed = await bucket.createSignedUrl(path, 300, { download: fileName });
  if (signed.error) {
    let data;
    try {
      data = await loadReportData(ctx, id);
    } catch (e) {
      return jsonError(e instanceof Error ? e.message : "Could not build the report", 502);
    }
    if (!data) return jsonError("Visit not found", 404);
    const zip = await buildReportZip(data);
    const up = await bucket.upload(path, zip, { contentType: "application/zip", upsert: false });
    if (up.error && !/exists|duplicate/i.test(up.error.message)) {
      return jsonError(`Could not store the report: ${up.error.message}`, 502);
    }
    signed = await bucket.createSignedUrl(path, 300, { download: fileName });
    if (signed.error) return jsonError(`Could not create a download link: ${signed.error.message}`, 502);
  }

  // Record the first download timestamp to start the 7-day retention window.
  await createAdminClient()
    .rpc("mark_report_downloaded", { p_visit: id })
    .then(
      () => {},
      () => {},
    );

  if (new URL(req.url).searchParams.get("format") === "json") {
    return NextResponse.json({ url: signed.data.signedUrl, fileName });
  }
  return NextResponse.redirect(signed.data.signedUrl, 303);
}
