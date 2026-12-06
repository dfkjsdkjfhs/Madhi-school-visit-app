import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/server-env";
import type { Member, MemberRole } from "@/lib/types";

export type AuthContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  email: string;
  role: MemberRole;
  member: Member;
};

/**
 * Supabase auth (email/password or Google) proves identity; single-user
 * email lock (AUTHORIZED_USER_EMAIL) + public.members decide access.
 * Cached per request to avoid duplicate auth/member round-trips.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null | "forbidden"> => {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return null;
  const email = (user.email ?? "").trim().toLowerCase();
  if (!user.email_confirmed_at) return "forbidden";
  if (serverEnv.authorizedUserEmail && email !== serverEnv.authorizedUserEmail) {
    return "forbidden";
  }
  const { data: member } = await supabase
    .from("members")
    .select("email, role, display_name, nsnop_url, active")
    .eq("email", email)
    .maybeSingle();
  if (!member || !member.active) return "forbidden";
  return {
    supabase,
    userId: user.id,
    email: user.email ?? "",
    role: member.role as MemberRole,
    member: {
      email: member.email,
      role: member.role as MemberRole,
      display_name: member.display_name,
      nsnop_url: member.nsnop_url,
    },
  };
});

/** For pages: redirects to sign-in or the not-authorized page. */
export async function requireMember(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (ctx === null) redirect("/login");
  if (ctx === "forbidden") redirect("/not-authorized");
  return ctx;
}

export const canRecord = (role: MemberRole) => role === "admin" || role === "resource_person";

/** For route handlers: returns the context or a JSON error response. */
export async function requireMemberApi(opts: { record?: boolean } = {}): Promise<AuthContext | NextResponse> {
  const ctx = await getAuthContext();
  if (ctx === null) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (ctx === "forbidden") return NextResponse.json({ error: "Not authorized for Madi Foundation records" }, { status: 403 });
  if (opts.record && !canRecord(ctx.role)) {
    return NextResponse.json({ error: "Your account can view visits but not record them" }, { status: 403 });
  }
  return ctx;
}
