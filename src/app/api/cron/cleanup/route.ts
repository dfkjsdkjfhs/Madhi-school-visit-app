import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Deletes uploaded photos and cached report ZIPs for visits whose report was
 * downloaded more than 7 days ago, while keeping the visit completion record.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET || process.env.KOBO_WEBHOOK_PASSWORD;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return jsonError("Unauthorized", 401);
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("cleanup_expired_visit_files", { p_days: 7 });
  if (error) return jsonError(error.message, 500);

  const rows = (data ?? []) as { visit_id: string; photo_paths: string[] }[];
  const allPhotos = rows.flatMap((r) => r.photo_paths ?? []);
  const allReports = rows.map((r) => `${r.visit_id}/report.zip`);

  if (allPhotos.length > 0) {
    await admin.storage.from("visit-photos").remove(allPhotos);
  }
  if (allReports.length > 0) {
    await admin.storage.from("visit-reports").remove(allReports);
  }

  return NextResponse.json({
    cleanedVisits: rows.length,
    removedPhotos: allPhotos.length,
    removedReports: allReports.length,
  });
}
