import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireMemberApi } from "@/lib/auth";
import { listNearbySchoolsByGps } from "@/lib/data";
import type { TermNumber } from "@/lib/types";

/**
 * Returns unsubmitted schools nearest to either:
 * - the given GPS coordinates (`lat` & `lng`), or
 * - a reference school (`schoolUdise`) using its stored coordinates.
 */
export async function GET(req: Request) {
  const ctx = await requireMemberApi();
  if (ctx instanceof NextResponse) return ctx;

  const { searchParams } = new URL(req.url);
  const exclude = searchParams.get("exclude") ?? "";
  const schoolUdise = searchParams.get("schoolUdise") ?? "";
  const termParam = Number(searchParams.get("term"));
  const term: TermNumber | undefined =
    termParam === 1 || termParam === 2 || termParam === 3 ? termParam : undefined;

  let lat = Number(searchParams.get("lat"));
  let lng = Number(searchParams.get("lng"));

  if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && schoolUdise) {
    const { data: refSchool } = await ctx.supabase
      .from("schools")
      .select("lat, lng")
      .eq("udise", schoolUdise)
      .maybeSingle();
    if (refSchool?.lat != null && refSchool?.lng != null) {
      lat = refSchool.lat;
      lng = refSchool.lng;
    }
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return jsonError("Valid lat/lng or geocoded schoolUdise is required", 400);
  }

  const schools = await listNearbySchoolsByGps(ctx.supabase, exclude || schoolUdise, lat, lng, 5, term);
  return NextResponse.json({ schools, origin: { lat, lng } });
}
