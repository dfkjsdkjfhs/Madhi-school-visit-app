import { NextResponse } from "next/server";
import { dbError, jsonError, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";

/** Marks a photo uploaded after confirming the object exists in storage. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id: visitId, photoId } = await params;
  if (!uuid.safeParse(visitId).success || !uuid.safeParse(photoId).success) return jsonError("Invalid id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;
  const { data, error } = await ctx.supabase.rpc("complete_photo", { p_photo: photoId }).single();
  if (error) return dbError(error);
  return NextResponse.json({ photo: data });
}
