import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { AnalyticsClient } from "@/components/analytics-client";
import { AppHeader } from "@/components/app-header";
import { requireMember } from "@/lib/auth";
import { getAnalyticsData } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const ctx = await requireMember();
  const { schools, visits } = await getAnalyticsData(ctx.supabase);

  return (
    <>
      <AppHeader ctx={ctx} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-5 pb-16">
        <div className="space-y-1">
          <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden /> All schools
          </Link>
          <h1 className="text-xl font-semibold">Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Bar charts showing live completion progress across clusters, BRTEs, school categories, and submitted visits.
          </p>
        </div>
        <AnalyticsClient schools={schools} visits={visits} />
      </main>
    </>
  );
}
