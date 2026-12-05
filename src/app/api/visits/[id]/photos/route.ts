import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES, photoStoragePath } from "@/lib/photos/rules";

const Body = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(255),
  type: z.string().refine((t) => ALLOWED_PHOTO_TYPES.includes(t), "Unsupported image type"),
  size: z.number().int().positive().max(MAX_PHOTO_BYTES, "Photo is larger than 30 MB"),
});

/**
 * Registers a photo (idempotent on the client-generated id) and returns a
 * signed upload URL for the private bucket. The browser uploads directly so
 * it can show progress; /complete then verifies the object and attaches it.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: visitId } = await params;
  if (!uuid.safeParse(visitId).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;
  const body = await readJson(req, Body);
  if ("response" in body) return body.response;
  const { id, name, type, size } = body.data;
  const path = photoStoragePath(visitId, id, type);

  const existing = await ctx.supabase.from("visit_photos").select("*").eq("id", id).maybeSingle();
  if (existing.error) return jsonError(existing.error.message, 500);
  if (existing.data && existing.data.visit_id !== visitId) return jsonError("Photo belongs to another visit", 409);
  if (existing.data?.status === "uploaded") {
    return NextResponse.json({ photo: existing.data, alreadyUploaded: true });
  }
  if (!existing.data) {
    const ins = await ctx.supabase
      .from("visit_photos")
      .insert({ id, visit_id: visitId, storage_path: path, original_name: name, content_type: type, size_bytes: size });
    if (ins.error && ins.error.code !== "23505") {
      const status = ins.error.code === "42501" ? 403 : 500;
      return jsonError(status === 403 ? "This visit is closed or not yours" : ins.error.message, status);
    }
  }

  const signed = await ctx.supabase.storage.from("visit-photos").createSignedUploadUrl(path, { upsert: true });
  if (signed.error) return jsonError(`Could not prepare upload: ${signed.error.message}`, 502);
  return NextResponse.json({ photoId: id, path, signedUrl: signed.data.signedUrl });
}
