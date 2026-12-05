import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { listNearbySchoolsByGps } from "@/lib/data";

/** Returns unsubmitted schools nearest to the user's current GPS coordinates. */
export async function GET(req: Request) {
  const ctx = await requireMemberApi();
  if (ctx instanceof NextResponse) return ctx;

  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const exclude = searchParams.get("exclude") ?? "";
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return jsonError("Valid lat and lng coordinates are required", 400);
  }

  const schools = await listNearbySchoolsByGps(ctx.supabase, exclude, lat, lng, 5);
  return NextResponse.json({ schools });
}
