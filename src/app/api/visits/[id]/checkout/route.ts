import { NextResponse } from "next/server";
import { dbError, jsonError, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";

/** Check out: records the server end time once; retries return the original. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;
  const { data, error } = await ctx.supabase.rpc("check_out_visit", { p_visit: id }).single();
  if (error) return dbError(error);
  return NextResponse.json({ visit: data });
}
