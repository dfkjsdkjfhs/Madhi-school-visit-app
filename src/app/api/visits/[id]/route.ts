import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";

/** Saves the step the person is on, so returning or refreshing resumes there. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;
  const body = await readJson(req, z.object({ currentStep: z.number().int().min(1).max(5) }));
  if ("response" in body) return body.response;

  const { data, error } = await ctx.supabase
    .from("visits")
    .update({ current_step: body.data.currentStep, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id, current_step")
    .maybeSingle();
  if (error) return jsonError(error.message, 500);
  if (!data) return jsonError("Visit not found or already submitted", 409);
  return NextResponse.json({ visit: data });
}
