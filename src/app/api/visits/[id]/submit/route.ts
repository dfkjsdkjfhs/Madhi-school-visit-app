import { NextResponse } from "next/server";
import { jsonError, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { getSchool, getVisitBundle } from "@/lib/data";
import { snapshotSchool } from "@/lib/report/load";
import { VALLAMAI, getVallamaiOption } from "@/config/vallamai";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseDbStepError, submissionIssues } from "@/lib/visits/steps";
import type { SubmissionSnapshot } from "@/lib/visits/snapshot";

/** Validates and finalizes the visit. Safe to retry. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;

  const bundle = await getVisitBundle(ctx.supabase, id);
  if (!bundle || bundle.visit.recorded_by !== ctx.userId) return jsonError("Visit not found", 404);
  if (bundle.visit.status === "submitted") return NextResponse.json({ visit: bundle.visit, alreadySubmitted: true });

  const issues = submissionIssues(bundle);
  if (issues.length) return jsonError("Some steps need attention", 422, { issues });

  const school = await getSchool(ctx.supabase, bundle.visit.udise);
  if (!school) return jsonError("School not found", 404);
  const option = getVallamaiOption(bundle.visit.vallamai_option);
  const selected = new Set(bundle.visit.vallamai_item_ids);
  const other = bundle.visit.vallamai_other ?? {};
  const snapshot: SubmissionSnapshot = {
    recordedBy: "Harish - Senior Resource Person",
    school: snapshotSchool(school),
    vallamai: {
      optionLabel: option?.label ?? null,
      listVersion: bundle.visit.vallamai_list_version ?? VALLAMAI.version,
      approvedList: VALLAMAI.approved,
      items: (option?.items ?? []).map((i) => {
        let label = i.label;
        if (i.isOther && selected.has(i.id)) {
          const reason = i.id.startsWith("brte.") ? other.brte : other.teachers;
          if (reason) label = `${i.label}: ${reason}`;
        }
        return { id: i.id, label, selected: selected.has(i.id) };
      }),
    },
    photoCount: bundle.photos.filter((p) => p.status === "uploaded").length,
    classroomSubmissionIds: bundle.kobo.map((k) => k.submission_id),
  };

  const { data, error } = await ctx.supabase.rpc("submit_visit", { p_visit: id, p_snapshot: snapshot }).single();
  if (error) {
    const issue = parseDbStepError(error.message);
    if (issue) return jsonError("Some steps need attention", 422, { issues: [issue] });
    return jsonError("Could not submit the visit. Your progress is saved; please try again.", 500, { detail: error.message });
  }
  await createAdminClient().storage.from("visit-reports").remove([`${id}/report.zip`]).catch(() => {});
  return NextResponse.json({ visit: data });
}
