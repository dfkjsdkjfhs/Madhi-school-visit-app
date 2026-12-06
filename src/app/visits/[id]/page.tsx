import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { DownloadReportButton } from "@/components/download-report-button";
import { EditVisitButton } from "@/components/edit-visit-button";
import { getVallamaiOption } from "@/config/vallamai";
import { requireMember } from "@/lib/auth";
import { getSchool, getVisitBundle, signPhotoUrls } from "@/lib/data";
import { humanizeVisitType } from "@/lib/kobo/payload";
import type { SubmissionSnapshot } from "@/lib/visits/snapshot";
import { durationMs, formatDuration, formatIST } from "@/lib/visits/time";

export const dynamic = "force-dynamic";

export default async function VisitPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMember();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const bundle = await getVisitBundle(ctx.supabase, id);
  if (!bundle) notFound();
  const { visit, photos, kobo } = bundle;
  if (visit.status === "in_progress" && visit.recorded_by === ctx.userId) redirect(`/schools/${visit.udise}?step=${visit.current_step}`);

  const school = await getSchool(ctx.supabase, visit.udise);
  const snap = visit.submission_snapshot as SubmissionSnapshot | null;
  const previews = await signPhotoUrls(ctx.supabase, photos);
  const vallamaiLabel = snap?.vallamai.optionLabel ?? getVallamaiOption(visit.vallamai_option)?.label ?? "—";
  const selectedItems = snap?.vallamai.items.filter((i) => i.selected) ?? visit.vallamai_item_ids.map((id) => ({ id, label: id }));
  const vRetention = visit as unknown as { report_downloaded_at?: string | null; files_cleaned_at?: string | null };
  const retentionText = vRetention.files_cleaned_at
    ? "Files expired & cleaned (record kept)"
    : !vRetention.report_downloaded_at
      ? "Files expire 7 days after download"
      : (() => {
          const expiresAt = new Date(new Date(vRetention.report_downloaded_at).getTime() + 7 * 86_400_000);
          const days = Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 86_400_000));
          const dateText = formatIST(expiresAt.toISOString());
          if (days === 0) return `Expires today (${dateText})`;
          return `Expires on ${dateText} (${days} day${days === 1 ? "" : "s"} left)`;
        })();

  return (
    <>
      <AppHeader ctx={ctx} />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-4 pb-16">
        <Link href={`/schools/${visit.udise}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" aria-hidden /> {school?.name ?? visit.udise}
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-lg font-semibold">Submitted Visit (Term {visit.term ?? 1})</h1>
            <p className="text-sm text-muted-foreground">
              {visit.status === "submitted" ? `Submitted ${formatIST(visit.submitted_at)}` : "In progress"} · Harish - Senior Resource Person
            </p>
            {visit.status === "submitted" && (
              <p className="text-xs text-muted-foreground">{retentionText}</p>
            )}
          </div>
          {visit.status === "submitted" && (
            <div className="flex flex-wrap gap-2">
              {visit.recorded_by === ctx.userId && (
                <EditVisitButton visitId={visit.id} udise={visit.udise} term={visit.term ?? 1} />
              )}
              <DownloadReportButton visitId={visit.id} className="h-11" />
            </div>
          )}
        </div>

        <dl className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">Check-in</dt><dd className="font-medium">{formatIST(visit.check_in_at)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Check-out</dt><dd className="font-medium">{formatIST(visit.check_out_at)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Duration</dt><dd className="font-medium">{formatDuration(durationMs(visit.check_in_at, visit.check_out_at))}</dd></div>
        </dl>

        <section className="space-y-2">
          <h2 className="font-semibold">Classroom visit</h2>
          {kobo.length === 0 ? <p className="text-sm text-muted-foreground">No responses received.</p> : (
            <ul className="space-y-1 text-sm">
              {kobo.map((k) => (
                <li key={k.id}>{humanizeVisitType(k.visit_type)} · submitted {formatIST(k.kobo_submitted_at ?? k.received_at)}</li>
              ))}
            </ul>
          )}
        </section>

        {(() => {
          const brteSelected = selectedItems.filter((i) => i.id.startsWith("brte."));
          const teacherSelected = selectedItems.filter((i) => i.id.startsWith("teachers."));
          const otherSelected = selectedItems.filter((i) => !i.id.startsWith("brte.") && !i.id.startsWith("teachers."));
          if (brteSelected.length === 0 && teacherSelected.length === 0 && otherSelected.length === 0) {
            return (
              <section className="space-y-2">
                <h2 className="font-semibold">Vallamai: {vallamaiLabel}</h2>
                <p className="text-sm text-muted-foreground">No items selected.</p>
              </section>
            );
          }
          return (
            <div className="space-y-4">
              {brteSelected.length > 0 && (
                <section className="space-y-2">
                  <h2 className="font-semibold">BRTE Vallamai</h2>
                  <ul className="list-inside list-disc text-sm">{brteSelected.map((i) => <li key={i.id}>{i.label}</li>)}</ul>
                </section>
              )}
              {teacherSelected.length > 0 && (
                <section className="space-y-2">
                  <h2 className="font-semibold">Teachers Vallamai</h2>
                  <ul className="list-inside list-disc text-sm">{teacherSelected.map((i) => <li key={i.id}>{i.label}</li>)}</ul>
                </section>
              )}
              {otherSelected.length > 0 && (
                <section className="space-y-2">
                  <h2 className="font-semibold">Vallamai: {vallamaiLabel}</h2>
                  <ul className="list-inside list-disc text-sm">{otherSelected.map((i) => <li key={i.id}>{i.label}</li>)}</ul>
                </section>
              )}
            </div>
          );
        })()}

        <section className="space-y-2">
          <h2 className="font-semibold">Photos ({photos.filter((p) => p.status === "uploaded").length})</h2>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.filter((p) => p.status === "uploaded").map((p) => (
              <li key={p.id} className="aspect-square overflow-hidden rounded-lg border bg-muted">
                {previews[p.id] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previews[p.id]} alt={p.original_name} className="size-full object-cover" loading="lazy" />
                )}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
