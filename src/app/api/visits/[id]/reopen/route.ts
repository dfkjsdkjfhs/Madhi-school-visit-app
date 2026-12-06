import { NextResponse } from "next/server";
import { dbError, jsonError, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** Reopens a submitted visit for editing and clears its cached report ZIP. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;

  const { data, error } = await ctx.supabase.rpc("reopen_visit", { p_visit: id }).single();
  if (error) return dbError(error);

  await createAdminClient().storage.from("visit-reports").remove([`${id}/report.zip`]).catch(() => {});
  return NextResponse.json({ visit: data });
}
