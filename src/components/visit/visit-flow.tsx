"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { VallamaiConfig } from "@/config/vallamai";
import type { TermNumber, VisitRow } from "@/lib/types";
import { STEPS, completedSteps, submissionIssues } from "@/lib/visits/steps";
import { StepCheckIn } from "./step-checkin";
import { StepClassroom } from "./step-classroom";
import { StepPhotos } from "./step-photos";
import { StepProgress } from "./step-progress";
import { StepSubmit } from "./step-submit";
import { StepVallamai } from "./step-vallamai";
import type { KoboSummary, ServerPhoto, VisitState } from "./types";

export type VisitFlowProps = {
  udise: string;
  term?: TermNumber;
  returnCluster?: string;
  initial: VisitState | null;
  initialStep: number;
  nsnopUrl: string | null;
  koboFormUrl: string;
  koboPrefillPath: string;
  vallamai: VallamaiConfig;
};

/** Current URL with only the step parameter changed. */
function withStep(pathname: string, n: number) {
  const params = new URLSearchParams(window.location.search);
  params.set("step", String(n));
  return `${pathname}?${params.toString()}`;
}

export function VisitFlow({ udise, term = 1, returnCluster = "all", initial, initialStep, nsnopUrl, koboFormUrl, koboPrefillPath, vallamai }: VisitFlowProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [visit, setVisit] = useState<VisitRow | null>(initial?.visit ?? null);
  const [photos, setPhotos] = useState<ServerPhoto[]>(initial?.photos ?? []);
  const [kobo, setKobo] = useState<KoboSummary[]>(initial?.kobo ?? []);
  const [unregistered, setUnregistered] = useState(0);
  const [step, setStep] = useState(visit ? initialStep : 1);
  const [loadError, setLoadError] = useState<string | null>(null);

  const editable = visit?.status !== "submitted";
  const state = { visit, photos, kobo, localPendingUploads: unregistered };
  const completed = useMemo(() => completedSteps(state), [visit, photos, kobo, unregistered]); // eslint-disable-line react-hooks/exhaustive-deps
  const issues = useMemo(() => submissionIssues(state), [visit, photos, kobo, unregistered]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async () => {
    if (!visit) return;
    try {
      const res = await fetch(`/api/visits/${visit.id}/state`, { cache: "no-store" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Could not refresh (${res.status})`);
      const body = (await res.json()) as VisitState;
      setVisit(body.visit);
      setPhotos(body.photos);
      setKobo(body.kobo);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not refresh");
    }
  }, [visit?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = useCallback(
    (n: number) => {
      if (!visit && n !== 1) return;
      setStep(n);
      window.history.replaceState(null, "", withStep(pathname, n));
      if (visit && visit.status === "in_progress") {
        void fetch(`/api/visits/${visit.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ currentStep: n }),
        }).catch(() => {});
      }
    },
    [visit, pathname],
  );

  // Keep the URL in sync on first load so a refresh returns to the same step.
  useEffect(() => {
    if (visit) window.history.replaceState(null, "", withStep(pathname, step));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const title = STEPS[step - 1].title;

  return (
    <section aria-labelledby="visit-heading" className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="visit-heading" className="font-semibold">
          {visit?.status === "submitted" ? "Submitted visit" : visit ? "Current visit" : "Start a visit"} (Term {visit?.term ?? term})
        </h2>
      </div>

      <div className="sticky top-14 z-20 -mx-4 border-b bg-background/95 px-4 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <StepProgress current={step} completed={completed} locked={(n) => !visit && n !== 1} onSelect={goTo} />
      </div>

      {loadError && (
        <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
          {loadError}. Your saved progress is unchanged.
        </p>
      )}

      <Card className="min-h-[340px]">
        <CardHeader className="pb-0">
          <CardTitle className="text-base">
            {step}. {title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {step === 1 && (
            <StepCheckIn
              udise={udise}
              term={term}
              visit={visit}
              nsnopUrl={nsnopUrl}
              onCheckedIn={(v) => {
                setVisit(v);
                window.history.replaceState(null, "", withStep(pathname, 1));
                router.refresh();
              }}
            />
          )}
          {step === 2 && visit && (
            <StepPhotos
              visitId={visit.id}
              serverPhotos={photos}
              editable={editable}
              onServerChange={refresh}
              onUnregisteredChange={setUnregistered}
            />
          )}
          {step === 3 && visit && (
            <StepClassroom
              visitId={visit.id}
              visitRef={visit.visit_ref}
              submissions={kobo}
              formUrl={koboFormUrl}
              prefillPath={koboPrefillPath}
              active={step === 3 && editable}
              editable={editable}
              onRefresh={refresh}
            />
          )}
          {step === 4 && visit && (
            <StepVallamai
              visit={visit}
              config={vallamai}
              editable={editable}
              onSaved={(v) => setVisit((cur) => (cur ? { ...cur, ...v } : cur))}
            />
          )}
          {step === 5 && visit && (
            <StepSubmit
              visit={visit}
              issues={issues}
              editable={editable}
              returnCluster={returnCluster}
              onVisit={(v) => {
                setVisit(v);
                if (v.status === "submitted") router.refresh();
              }}
              goToStep={goTo}
            />
          )}
        </CardContent>
      </Card>

      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={() => goTo(step - 1)} disabled={step === 1} className="h-11">
          <ArrowLeft aria-hidden /> Back
        </Button>
        {step < 5 && (
          <Button variant="secondary" onClick={() => goTo(step + 1)} disabled={!visit} className="h-11">
            Next: {STEPS[step].short} <ArrowRight aria-hidden />
          </Button>
        )}
      </div>
    </section>
  );
}
