import { NextResponse } from "next/server";
import { jsonError, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";

/** Removes a photo (and its stored file) from an open visit. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id: visitId, photoId } = await params;
  if (!uuid.safeParse(visitId).success || !uuid.safeParse(photoId).success) return jsonError("Invalid id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;

  const { data: photo, error } = await ctx.supabase
    .from("visit_photos").select("id, storage_path").eq("id", photoId).eq("visit_id", visitId).maybeSingle();
  if (error) return jsonError(error.message, 500);
  if (!photo) return NextResponse.json({ deleted: false });

  const removed = await ctx.supabase.storage.from("visit-photos").remove([photo.storage_path]);
  if (removed.error) return jsonError(`Could not remove the stored file: ${removed.error.message}`, 502);
  const del = await ctx.supabase.from("visit_photos").delete().eq("id", photoId).select("id");
  if (del.error) return jsonError(del.error.message, 500);
  if (!del.data?.length) return jsonError("This visit is closed or not yours", 403);
  return NextResponse.json({ deleted: true });
}
