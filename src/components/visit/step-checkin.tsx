"use client";
import { useState } from "react";
import { ExternalLink, Loader2, LogIn, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiJson } from "@/lib/photos/upload";
import { formatIST } from "@/lib/visits/time";
import type { VisitRow } from "@/lib/types";

export function StepCheckIn({
  udise,
  visit,
  nsnopUrl,
  onCheckedIn,
}: {
  udise: string;
  visit: VisitRow | null;
  nsnopUrl: string | null;
  onCheckedIn: (v: VisitRow) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function checkIn() {
    setBusy(true);
    setError(null);
    try {
      const { visit } = await apiJson<{ visit: VisitRow }>("/api/visits", { method: "POST", body: JSON.stringify({ udise }) });
      onCheckedIn(visit);
      toast.success(`Checked in at ${formatIST(visit.check_in_at)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h3 className="font-medium">Namma School Namma Oor Palli (NSNOP)</h3>
        <p className="text-sm text-muted-foreground">Opens the NSNOP portal in a new tab. Your visit progress here is kept.</p>
        {nsnopUrl ? (
          <Button asChild variant="outline" className="h-11 w-full">
            <a href={nsnopUrl} target="_blank" rel="noopener noreferrer">
              Open NSNOP <ExternalLink aria-hidden />
            </a>
          </Button>
        ) : (
          <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
            Your NSNOP link has not been set up. Ask an administrator to add it to your account.
          </p>
        )}
      </div>

      <div className="space-y-2 border-t pt-5">
        <h3 className="font-medium">Check in</h3>
        {visit ? (
          <div className="rounded-lg bg-success/10 p-3">
            <div className="text-xs text-muted-foreground">Checked in (server time)</div>
            <div className="text-lg font-semibold">{formatIST(visit.check_in_at)}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              Visit reference <span className="font-mono font-medium text-foreground">{visit.visit_ref}</span>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Records the visit start time on the server. Tapping again will not change it.</p>
            <Button className="h-12 w-full text-base" onClick={checkIn} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
              Check in
            </Button>
            {error && (
              <div role="alert" className="flex items-center justify-between gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {error}
                <Button size="sm" variant="outline" onClick={checkIn} disabled={busy}>
                  <RotateCcw aria-hidden /> Retry
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
