"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, LocateFixed, LogOut, MapPin, Pencil, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DownloadReportButton } from "@/components/download-report-button";
import type { NearbySchool } from "@/lib/data";
import { ApiError, apiJson } from "@/lib/photos/upload";
import type { TermNumber, VisitRow } from "@/lib/types";
import { STEPS, type SubmissionIssue } from "@/lib/visits/steps";
import { durationMs, formatDuration, formatIST } from "@/lib/visits/time";

export function StepSubmit({
  visit,
  term = 1,
  issues,
  editable,
  returnCluster = "all",
  onVisit,
  goToStep,
}: {
  visit: VisitRow;
  term?: TermNumber;
  issues: SubmissionIssue[];
  editable: boolean;
  returnCluster?: string;
  onVisit: (v: VisitRow) => void;
  goToStep: (n: number) => void;
}) {
  const [busy, setBusy] = useState<"checkout" | "submit" | "reopen" | null>(null);
  const [serverIssues, setServerIssues] = useState<SubmissionIssue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nearbyModalOpen, setNearbyModalOpen] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<"idle" | "locating" | "ready" | "denied" | "unavailable">("idle");
  const [nearbySchools, setNearbySchools] = useState<NearbySchool[]>([]);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const submitted = visit.status === "submitted";

  async function checkOut() {
    setBusy("checkout");
    setError(null);
    try {
      const { visit: v } = await apiJson<{ visit: VisitRow }>(`/api/visits/${visit.id}/checkout`, { method: "POST" });
      onVisit(v);
      toast.success(`Checked out at ${formatIST(v.check_out_at)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check-out failed");
    } finally {
      setBusy(null);
    }
  }

  const openNearbyGpsPopup = useCallback(() => {
    setNearbyModalOpen(true);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("unavailable");
      return;
    }
    setGpsStatus("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });
        try {
          const res = await apiJson<{ schools: NearbySchool[] }>(
            `/api/schools/nearby?lat=${lat}&lng=${lng}&exclude=${encodeURIComponent(visit.udise)}&term=${visit.term ?? 1}`,
          );
          setNearbySchools(res.schools.filter((s) => s.udise !== visit.udise));
          setGpsStatus("ready");
        } catch {
          setNearbySchools([]);
          setGpsStatus("unavailable");
        }
      },
      () => {
        setGpsStatus("denied");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [visit.udise, visit.term]);

  const closeNearbyAndRedirect = useCallback(() => {
    setNearbyModalOpen(false);
    const targetTerm = visit.term ?? term;
    const clusterQs = returnCluster !== "all" ? `&cluster=${encodeURIComponent(returnCluster)}` : "";
    window.location.assign(`/?term=${targetTerm}${clusterQs}`);
  }, [visit.term, term, returnCluster]);

  async function editReport() {
    if (busy !== null) return;
    setBusy("reopen");
    setError(null);
    try {
      const { visit: v } = await apiJson<{ visit: VisitRow }>(`/api/visits/${visit.id}/reopen`, { method: "POST" });
      onVisit(v);
      toast.success("Report reopened for editing.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reopen report");
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    if (busy !== null) return;
    setBusy("submit");
    setError(null);
    setServerIssues(null);
    try {
      const { visit: v } = await apiJson<{ visit: VisitRow }>(`/api/visits/${visit.id}/submit`, { method: "POST" });
      onVisit(v);
      toast.success("Report generated successfully. You can now download it.");
      openNearbyGpsPopup();
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.body?.issues)) setServerIssues(e.body.issues as SubmissionIssue[]);
      else setError(e instanceof Error ? e.message : "Submission failed. Your progress is saved.");
    } finally {
      setBusy(null);
    }
  }

  const shownIssues = serverIssues ?? issues.filter((i) => i.step !== 5);
  const duration = formatDuration(durationMs(visit.check_in_at, visit.check_out_at));

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-1 gap-2 rounded-lg border p-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Check-in</dt>
          <dd className="font-medium">{formatIST(visit.check_in_at)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Check-out</dt>
          <dd className="font-medium">{formatIST(visit.check_out_at)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Time at school</dt>
          <dd className="font-medium">{duration}</dd>
        </div>
      </dl>

      {!visit.check_out_at && editable && (
        <Button className="h-12 w-full text-base" variant="outline" onClick={checkOut} disabled={busy !== null}>
          {busy === "checkout" ? <Loader2 className="animate-spin" aria-hidden /> : <LogOut aria-hidden />}
          Check out
        </Button>
      )}

      {submitted ? (
        <div className="space-y-4">
          <div className="space-y-3 rounded-lg border border-success/40 bg-success/10 p-4">
            <div className="flex items-center gap-2 font-medium text-success">
              <CheckCircle2 className="size-5" aria-hidden /> Report generated successfully. You can now download it.
            </div>
            <p className="text-xs text-muted-foreground">
              Submitted on {formatIST(visit.submitted_at)}
            </p>
            <p className="text-sm text-muted-foreground">
              Photos and report files will be deleted 7 days after you download this report. Your visit completion record will stay.
            </p>
            <div className="flex flex-wrap gap-2">
              <DownloadReportButton visitId={visit.id} className="h-11" />
              <Button type="button" variant="outline" className="h-11" onClick={editReport} disabled={busy !== null}>
                {busy === "reopen" ? <Loader2 className="animate-spin" aria-hidden /> : <Pencil className="size-4" aria-hidden />}
                Edit report
              </Button>
              <Button type="button" variant="outline" className="h-11" onClick={openNearbyGpsPopup}>
                <LocateFixed className="size-4" aria-hidden /> Nearby Schools
              </Button>
              <Button asChild variant="outline" className="h-11">
                <Link href={`/?term=${visit.term ?? 1}${returnCluster !== "all" ? `&cluster=${encodeURIComponent(returnCluster)}` : ""}`}>
                  Back to Term {visit.term ?? 1} list
                </Link>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        editable && (
          <>
            {shownIssues.length > 0 && (
              <div role="alert" className="space-y-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
                <div className="font-medium">Before submitting:</div>
                <ul className="space-y-1.5">
                  {shownIssues.map((i) => (
                    <li key={`${i.step}-${i.message}`} className="flex items-start justify-between gap-2">
                      <span className="flex gap-1.5">
                        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                        <span>
                          <span className="font-medium">Step {i.step} ({STEPS[i.step - 1].short}):</span> {i.message}
                        </span>
                      </span>
                      {i.step !== 5 && (
                        <Button size="sm" variant="outline" className="h-7 shrink-0" onClick={() => goToStep(i.step)}>
                          Go
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Button
              className="h-12 w-full text-base"
              onClick={submit}
              disabled={busy !== null || !visit.check_out_at}
            >
              {busy === "submit" ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              {busy === "submit" ? "Submitting…" : "Submit visit"}
            </Button>
            {!visit.check_out_at && <p className="text-center text-xs text-muted-foreground">Check out first to submit.</p>}
          </>
        )
      )}

      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {nearbyModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nearby-dialog-title"
          onClick={closeNearbyAndRedirect}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-xl border bg-card p-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="nearby-dialog-title" className="text-base font-semibold">
                  Nearby Schools (GPS)
                </h3>
                <p className="text-xs text-muted-foreground">
                  {coords
                    ? `Current GPS: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)} · sorted nearest to farthest`
                    : "Unvisited schools nearest to your current GPS location."}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close nearby schools"
                onClick={closeNearbyAndRedirect}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </div>

            {gpsStatus === "locating" && (
              <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Getting your current GPS location…
              </p>
            )}
            {gpsStatus === "denied" && (
              <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
                <p className="font-medium">Location access is needed</p>
                <p className="text-xs text-muted-foreground">
                  Please allow location access in your browser, then tap <strong>Retry GPS</strong>.
                </p>
                <Button type="button" size="sm" variant="outline" onClick={openNearbyGpsPopup}>
                  <LocateFixed className="size-3.5" aria-hidden /> Retry GPS
                </Button>
              </div>
            )}
            {gpsStatus === "unavailable" && (
              <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
                <p className="text-xs text-muted-foreground">
                  GPS location is unavailable on this device right now.
                </p>
                <Button type="button" size="sm" variant="outline" onClick={openNearbyGpsPopup}>
                  <LocateFixed className="size-3.5" aria-hidden /> Retry GPS
                </Button>
              </div>
            )}
            {gpsStatus === "ready" && nearbySchools.length === 0 && (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                No nearby schools found.
              </p>
            )}
            {gpsStatus === "ready" && nearbySchools.length > 0 && (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {nearbySchools.map((s) => {
                  const directionsUrl = coords
                    ? `https://www.google.com/maps/dir/?api=1&origin=${coords.lat},${coords.lng}&destination=${s.lat},${s.lng}`
                    : s.mapUrl;
                  return (
                    <li key={s.udise} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                      <Link
                        href={`/schools/${s.udise}?term=${visit.term ?? 1}`}
                        className="min-w-0 flex-1 hover:underline"
                      >
                        <div className="truncate font-medium">{s.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {s.udise} · {s.distanceKm} km away
                        </div>
                      </Link>
                      {directionsUrl && (
                        <a
                          href={directionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-2.5 text-xs hover:bg-accent"
                        >
                          <MapPin className="size-3.5" aria-hidden /> Directions
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <Button type="button" variant="outline" className="w-full" onClick={closeNearbyAndRedirect}>
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
