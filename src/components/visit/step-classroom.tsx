"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Copy, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buildKoboLaunchUrl } from "@/lib/kobo/payload";
import { formatIST } from "@/lib/visits/time";
import type { KoboSummary } from "./types";

const POLL_MS = 15000;

export function StepClassroom({
  visitId,
  visitRef,
  submissions,
  formUrl,
  prefillPath,
  active,
  editable,
  onRefresh,
}: {
  visitId: string;
  visitRef: string;
  submissions: KoboSummary[];
  formUrl: string;
  prefillPath: string;
  active: boolean;
  editable: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState<"Individual visit" | "Support visit" | null>(null);
  const launchUrl = buildKoboLaunchUrl(formUrl, visitRef, prefillPath);

  async function check() {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      setChecking(false);
    }
  }

  async function confirmManual(visitType: "Individual visit" | "Support visit") {
    setConfirming(visitType);
    try {
      const res = await fetch(`/api/visits/${visitId}/classroom`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visitType }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Could not confirm submission");
      }
      await onRefresh();
      toast.success(`Classroom visit confirmed (${visitType})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not confirm submission");
    } finally {
      setConfirming(null);
    }
  }

  // Poll while this step is open and the tab is visible; also re-check on return.
  useEffect(() => {
    if (!active) return;
    const tick = () => {
      if (document.visibilityState === "visible") void onRefresh();
    };
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [active, onRefresh]);

  async function copyRef() {
    try {
      await navigator.clipboard.writeText(visitRef);
      toast.success("Visit reference copied");
    } catch {
      toast.error("Copy failed. Type the reference shown instead.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          One form covers both <strong>Individual visit</strong> and <strong>Support visit</strong>; choose the visit type inside the
          form. Responses are attached to this visit when the form is submitted.
        </p>
        <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/50 p-3">
          <div>
            <div className="text-xs text-muted-foreground">Visit reference</div>
            <div className="font-mono text-lg font-semibold tracking-wider">{visitRef}</div>
            <div className="text-xs text-muted-foreground">
              {prefillPath ? "Filled into the form automatically. Do not change it." : "Enter this in the form's visit reference question."}
            </div>
          </div>
          <Button variant="outline" size="icon" onClick={copyRef} aria-label="Copy visit reference">
            <Copy aria-hidden />
          </Button>
        </div>
        {editable &&
          (launchUrl ? (
            <Button asChild className="h-12 w-full text-base">
              <a href={launchUrl} target="_blank" rel="noopener noreferrer">
                Open Classroom Visit Form <ExternalLink aria-hidden />
              </a>
            </Button>
          ) : (
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">The classroom visit form link is not configured (KOBO_FORM_URL).</p>
          ))}
      </div>

      <div className="space-y-2 border-t pt-5" aria-live="polite">
        <div className="flex items-center justify-between">
          <h3 className="font-medium">Responses</h3>
          <Button variant="ghost" size="sm" onClick={check} disabled={checking}>
            {checking ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />} Check now
          </Button>
        </div>
        {submissions.length === 0 ? (
          <div className="space-y-3">
            <div className="flex gap-3 rounded-lg bg-warning/12 p-3 text-sm">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div>
                <div className="font-medium">Pending</div>
                <div className="text-muted-foreground">
                  After submitting the form on KoboToolbox, confirm the visit type below to continue.
                </div>
              </div>
            </div>
            {editable && (
              <div className="space-y-2 rounded-lg border p-3">
                <div className="text-sm font-medium">I have submitted the Kobo form as:</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    disabled={confirming !== null}
                    onClick={() => confirmManual("Individual visit")}
                  >
                    {confirming === "Individual visit" && <Loader2 className="animate-spin" aria-hidden />}
                    Individual visit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    disabled={confirming !== null}
                    onClick={() => confirmManual("Support visit")}
                  >
                    {confirming === "Support visit" && <Loader2 className="animate-spin" aria-hidden />}
                    Support visit
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {submissions.map((s) => (
              <li key={s.id} className="flex gap-3 rounded-lg bg-success/10 p-3 text-sm">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <div>
                  <div className="font-medium">Received · {s.visitType}</div>
                  <div className="text-muted-foreground">
                    Submitted {formatIST(s.submittedAt ?? s.receivedAt)} · Kobo #{s.submissionId}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
