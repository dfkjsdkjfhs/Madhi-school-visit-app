import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/server-env";
import { extractSubmission } from "@/lib/kobo/payload";
import { isAuthorizedWebhook } from "@/lib/kobo/webhook-auth";

/**
 * KoboToolbox REST Service endpoint (JSON, HTTP Basic auth).
 * Each delivery is keyed by (Kobo project UID, submission id), so retried or
 * repeated deliveries never create a second record.
 */
export async function POST(req: Request) {
  if (!isAuthorizedWebhook(req.headers.get("authorization"), serverEnv.koboWebhookUser, serverEnv.koboWebhookPassword)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "www-authenticate": 'Basic realm="kobo"' } });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "Expected a JSON object" }, { status: 400 });
  }

  const sub = extractSubmission(payload as Record<string, unknown>, {
    visitRefField: serverEnv.koboVisitRefField,
    visitTypeField: serverEnv.koboVisitTypeField,
  });
  if (!sub.assetUid || !sub.submissionId) {
    return NextResponse.json({ error: "Missing _xform_id_string or _id" }, { status: 400 });
  }
  if (serverEnv.koboAssetUid && sub.assetUid !== serverEnv.koboAssetUid) {
    return NextResponse.json({ error: "Submission is from an unexpected Kobo project" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .rpc("record_kobo_submission", {
      p_asset_uid: sub.assetUid,
      p_submission_id: sub.submissionId,
      p_visit_ref: sub.visitRef,
      p_visit_type: sub.visitType,
      p_submitted_at: sub.submittedAt,
      p_payload: payload,
    })
    .single<{ kobo_row_id: string; matched_visit_id: string | null; duplicate: boolean }>();
  if (error || !data) {
    // 5xx lets Kobo retry the delivery later.
    console.error("kobo webhook: store failed", error?.message);
    return NextResponse.json({ error: "Could not store submission" }, { status: 500 });
  }

  if (!data.matched_visit_id) {
    // Stored for review so nothing is lost; 202 stops Kobo retrying a delivery
    // that cannot match until the reference is corrected.
    return NextResponse.json(
      { status: "stored_unmatched", visitRef: sub.visitRef, message: sub.visitRef ? "No visit has this reference" : "Submission has no visit reference" },
      { status: 202 },
    );
  }
  return NextResponse.json({ status: data.duplicate ? "duplicate" : "stored", visitId: data.matched_visit_id });
}
