import { NextResponse } from "next/server";
import { z } from "zod";
import { dbError, readJson } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";

/** Check in: creates the visit with the server time, or returns the open one (retry-safe). */
export async function POST(req: Request) {
  const ctx = await requireMemberApi({ record: true });
  if (ctx instanceof NextResponse) return ctx;
  const body = await readJson(
    req,
    z.object({
      udise: z.string().regex(/^\d{11}$/),
      term: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
    }),
  );
  if ("response" in body) return body.response;

  const { data, error } = await ctx.supabase
    .rpc("start_visit", { p_udise: body.data.udise, p_term: body.data.term })
    .single();
  if (error) return dbError(error);
  return NextResponse.json({ visit: data });
}
