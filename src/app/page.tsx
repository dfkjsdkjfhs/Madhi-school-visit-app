import { AlertTriangle } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { DirectoryTree } from "@/components/directory-tree";
import { SummaryCards } from "@/components/summary-cards";
import { requireMember } from "@/lib/auth";
import { getDirectory } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireMember();
  const { tree, counts } = await getDirectory(ctx.supabase);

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
          <p className="text-sm text-muted-foreground">Counts are by school, so repeat visits are counted once.</p>
        </div>
        <SummaryCards counts={counts} />
        {unmatched > 0 && (
          <p role="status" className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {unmatched} classroom form submission(s) arrived without a matching visit reference. Review them in the
            kobo_submissions table (visit_id is empty).
          </p>
        )}
        <section aria-labelledby="directory-heading" className="space-y-3">
          <h2 id="directory-heading" className="font-semibold">Directory</h2>
          <DirectoryTree tree={tree} />
        </section>
      </main>
    </>
  );
}
