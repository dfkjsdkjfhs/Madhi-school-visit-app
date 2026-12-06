import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, uuid } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { VALLAMAI, validateVallamaiSelection } from "@/config/vallamai";

/** Saves the chosen Vallamai option, selections, and optional "Other" reason text. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return jsonError("Invalid visit id", 400);
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;
  const body = await readJson(
    req,
    z.object({
      option: z.enum(["brte", "teachers", "both"]),
      itemIds: z.array(z.string()).max(200),
      otherText: z
        .object({
          brte: z.string().max(500).optional(),
          teachers: z.string().max(500).optional(),
        })
        .optional(),
    }),
  );
  if ("response" in body) return body.response;

  const valid = validateVallamaiSelection(body.data.option, body.data.itemIds);
  if (!valid.ok) return jsonError(valid.error, 422);

  const patch: Record<string, unknown> = {
    vallamai_option: valid.option.id,
    vallamai_item_ids: valid.itemIds,
    vallamai_list_version: VALLAMAI.version,
    updated_at: new Date().toISOString(),
  };
  if (body.data.otherText !== undefined) {
    patch.vallamai_other = {
      brte: body.data.otherText.brte?.trim() || "",
      teachers: body.data.otherText.teachers?.trim() || "",
    };
  }

  const { data, error } = await ctx.supabase
    .from("visits")
    .update(patch)
    .eq("id", id)
    .select("id, vallamai_option, vallamai_item_ids, vallamai_list_version, vallamai_other")
    .maybeSingle();
  if (error) return jsonError(error.message, 500);
  if (!data) return jsonError("Visit not found or already submitted", 409);
  return NextResponse.json({ visit: data });
}
