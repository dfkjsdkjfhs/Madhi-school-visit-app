import { AlertTriangle } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { DashboardClient } from "@/components/dashboard-client";
import { requireMember } from "@/lib/auth";
import { getDirectory, listRecentSubmittedVisits } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireMember();
  const [{ tree, counts }, recentVisits] = await Promise.all([
    getDirectory(ctx.supabase),
    listRecentSubmittedVisits(ctx.supabase),
  ]);

  let unmatched = 0;
  if (ctx.role === "admin") {
    const { count } = await ctx.supabase.from("kobo_submissions").select("id", { count: "exact", head: true }).is("visit_id", null);
    unmatched = count ?? 0;
  }

  return (
    <>
      <AppHeader ctx={ctx} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-5">
        <div>
          <h1 className="text-xl font-semibold">School visits</h1>
          <p className="text-sm text-muted-foreground">Tap any card to filter schools, or switch to Recent visits for reports.</p>
        </div>
        {unmatched > 0 && (
          <p role="status" className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {unmatched} classroom form submission(s) arrived without a matching visit reference. Review them in the
            kobo_submissions table (visit_id is empty).
          </p>
        )}
        <DashboardClient tree={tree} counts={counts} recentVisits={recentVisits} />
      </main>
    </>
  );
}
