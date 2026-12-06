import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { DownloadReportButton } from "@/components/download-report-button";
import { SchoolDetailsCard } from "@/components/school-details";
import { VisitFlow } from "@/components/visit/visit-flow";
import { VALLAMAI } from "@/config/vallamai";
import { canRecord, requireMember } from "@/lib/auth";
import { getSchool, getVisitAttachments, listSchoolVisits, signPhotoUrls } from "@/lib/data";
import { humanizeVisitType } from "@/lib/kobo/payload";
import { serverEnv } from "@/lib/server-env";
import { durationMs, formatDuration, formatIST } from "@/lib/visits/time";
import type { TermNumber } from "@/lib/types";
import type { VisitState } from "@/components/visit/types";

export const dynamic = "force-dynamic";

export default async function SchoolPage({
  params,
  searchParams,
}: {
  params: Promise<{ udise: string }>;
  searchParams: Promise<{ step?: string; term?: string; cluster?: string }>;
}) {
  const ctx = await requireMember();
  const { udise } = await params;
  const { step, term: termParam, cluster: clusterParam } = await searchParams;
  const parsedTerm = Number(termParam);
  const term: TermNumber = parsedTerm === 2 || parsedTerm === 3 ? parsedTerm : 1;
  const returnCluster = clusterParam?.trim() || "all";
  if (!/^\d{11}$/.test(udise)) notFound();
  const [school, visits] = await Promise.all([
    getSchool(ctx.supabase, udise),
    listSchoolVisits(ctx.supabase, udise),
  ]);
  if (!school) notFound();

  const recorder = canRecord(ctx.role);
  const open = recorder
    ? visits.find((v) => v.status === "in_progress" && v.recorded_by === ctx.userId && (v.term ?? 1) === term) ?? null
    : null;
  const requested = Number(step);
  const initialStep =
    Number.isInteger(requested) && requested >= 1 && requested <= 5 ? requested : open?.current_step ?? 1;

  let initial: VisitState | null = null;
  if (open) {
    const { photos, kobo } = await getVisitAttachments(ctx.supabase, open.id);
    const previews = initialStep === 2 ? await signPhotoUrls(ctx.supabase, photos) : {};
    initial = {
      visit: open,
      photos: photos.map((p) => ({ ...p, previewUrl: previews[p.id] ?? null })),
      kobo: kobo.map((k) => ({
        id: k.id,
        submissionId: k.submission_id,
        visitType: humanizeVisitType(k.visit_type),
        submittedAt: k.kobo_submitted_at,
        receivedAt: k.received_at,
      })),
    };
  }
  const submitted = visits.filter((v) => v.status === "submitted");
  const othersOpen = visits.filter((v) => v.status === "in_progress" && v.recorded_by !== ctx.userId);

  return (
    <>
      <AppHeader ctx={ctx} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-4 pb-16">
        <Link
          href={`/?term=${term}${returnCluster !== "all" ? `&cluster=${encodeURIComponent(returnCluster)}` : ""}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden /> All schools
        </Link>
        <SchoolDetailsCard school={school} />

        {recorder ? (
          <VisitFlow
            key={`${term}-${initial?.visit.id ?? "new"}`}
            udise={udise}
            term={term}
            returnCluster={returnCluster}
            initial={initial}
            initialStep={initialStep}
            nsnopUrl={ctx.member.nsnop_url}
            koboFormUrl={serverEnv.koboFormUrl}
            koboPrefillPath={serverEnv.koboPrefillPath}
            vallamai={VALLAMAI}
          />
        ) : (
          <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
            Your account can view visits and download reports. Recording visits needs a resource person account.
          </p>
        )}

        {othersOpen.length > 0 && (
          <p className="text-sm text-muted-foreground">{othersOpen.length} visit(s) by other team members are in progress here.</p>
        )}

        <section aria-labelledby="past-heading" className="space-y-3">
          <h2 id="past-heading" className="font-semibold">Submitted visits</h2>
          {submitted.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No submitted visits yet.</p>
          ) : (
            <ul className="space-y-2">
              {submitted.map((v) => (
                <li key={v.id} className="flex flex-col gap-2 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                  <Link href={`/visits/${v.id}`} className="group min-w-0 text-sm">
                    <div className="flex items-center gap-1 font-medium group-hover:underline">
                      {formatIST(v.check_in_at)} <ChevronRight className="size-4" aria-hidden />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatDuration(durationMs(v.check_in_at, v.check_out_at))}
                    </div>
                  </Link>
                  <DownloadReportButton visitId={v.id} size="sm" />
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
