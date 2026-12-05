import { NextResponse } from "next/server";
import { jsonError, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { getVisitBundle, signPhotoUrls } from "@/lib/data";
import { humanizeVisitType } from "@/lib/kobo/payload";

/** Current saved state of a visit, polled by the visit screen. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi();
  if (ctx instanceof NextResponse) return ctx;
  const bundle = await getVisitBundle(ctx.supabase, id);
  if (!bundle) return jsonError("Visit not found", 404);
  const previews = await signPhotoUrls(ctx.supabase, bundle.photos);
  return NextResponse.json(
    {
      visit: bundle.visit,
      photos: bundle.photos.map((p) => ({ ...p, previewUrl: previews[p.id] ?? null })),
      kobo: bundle.kobo.map((k) => ({
        id: k.id,
        submissionId: k.submission_id,
        visitType: humanizeVisitType(k.visit_type),
        submittedAt: k.kobo_submitted_at,
        receivedAt: k.received_at,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
