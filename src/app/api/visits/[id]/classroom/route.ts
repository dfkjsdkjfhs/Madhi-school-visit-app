import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { getVisitBundle } from "@/lib/data";
import { createAdminClient } from "@/lib/supabase/admin";

const Body = z.object({
  visitType: z.enum(["Individual visit", "Support visit"]),
});

/**
 * Records a manual confirmation that the classroom visit form was submitted
 * on KoboToolbox, when Kobo REST Services webhook is not configured.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;

  const parsed = await readJson(req, Body);
  if ("response" in parsed) return parsed.response;

  const bundle = await getVisitBundle(ctx.supabase, id);
  if (!bundle || bundle.visit.recorded_by !== ctx.userId) return jsonError("Visit not found", 404);
  if (bundle.visit.status !== "in_progress") return jsonError("Visit is already submitted", 409);

  const { visitType } = parsed.data;
  const admin = createAdminClient();
  const { error } = await admin.rpc("record_kobo_submission", {
    p_asset_uid: "manual-confirmation",
    p_submission_id: `manual-${bundle.visit.visit_ref}`,
    p_visit_ref: bundle.visit.visit_ref,
    p_visit_type: visitType,
    p_submitted_at: new Date().toISOString(),
    p_payload: {
      source: "manual_confirmation",
      visit_ref: bundle.visit.visit_ref,
      visit_type: visitType,
      note: "Submitted on KoboToolbox and confirmed manually in app.",
    },
  });

  if (error) {
    return jsonError("Could not confirm classroom visit", 500, { detail: error.message });
  }
  return NextResponse.json({ ok: true, visitType });
}
