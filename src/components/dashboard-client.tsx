"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Loader2, LocateFixed, MapPin, Search, X } from "lucide-react";
import { DirectoryTree } from "@/components/directory-tree";
import { DownloadReportButton } from "@/components/download-report-button";
import { SummaryCards, type StatusFilter } from "@/components/summary-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { DirectorySchool, DirectoryTree as Tree, NearbySchool, RecentVisit, TermCounts } from "@/lib/data";
import { apiJson } from "@/lib/photos/upload";
import type { TermNumber } from "@/lib/types";
import { formatIST } from "@/lib/visits/time";
import type { SchoolVisitState } from "@/lib/visits/progress";
import { cn } from "@/lib/utils";

type TermSelection = "overall" | "1" | "2" | "3";

const TAB_ACTIVE_CLASS =
  "bg-[#23211d] text-[#fffdf7] hover:bg-[#23211d]/90 hover:text-[#fffdf7] dark:bg-[#e7e2d8] dark:text-[#151515] dark:hover:bg-[#e7e2d8]/90 dark:hover:text-[#151515]";

const TERM_DESCRIPTION: Record<TermSelection, string> = {
  overall: "Here are the details you need to know about the overall progress.",
  "1": "Here are the details relevant to Term 1. Explore the progress here.",
  "2": "Here are the details relevant to Term 2. Explore the progress here.",
  "3": "Here are the details relevant to Term 3. Explore the progress here.",
};

function termBadgeProps(state: SchoolVisitState) {
  if (state === "completed") return { label: "Completed", className: "bg-success/15 text-success hover:bg-success/15" };
  if (state === "in_progress") return { label: "In progress", className: "bg-warning/15 text-warning hover:bg-warning/15" };
  return { label: "Pending", className: "bg-muted text-muted-foreground hover:bg-muted" };
}

function retentionLabel(reportDownloadedAt: string | null, filesCleanedAt: string | null) {
  if (filesCleanedAt) return "Files expired & cleaned (record kept)";
  if (!reportDownloadedAt) return "Files expire 7 days after download";
  const expiresAt = new Date(new Date(reportDownloadedAt).getTime() + 7 * 86_400_000);
  const daysLeft = Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 86_400_000));
  const dateText = formatIST(expiresAt.toISOString());
  if (daysLeft === 0) return `Expires today (${dateText})`;
  return `Expires on ${dateText} (${daysLeft} day${daysLeft === 1 ? "" : "s"} left)`;
}

export function DashboardClient({
  greetingName,
  initialTerm = "overall",
  initialCluster = "all",
  tree,
  countsByTerm,
  overallCounts,
  submittedReports,
}: {
  greetingName: string | null;
  initialTerm?: TermSelection;
  initialCluster?: string;
  tree: Tree;
  countsByTerm: Record<TermNumber, TermCounts>;
  overallCounts: TermCounts;
  submittedReports: RecentVisit[];
}) {
  const [selectedTerm, setSelectedTerm] = useState<TermSelection>(initialTerm);
  const [selectedCluster, setSelectedCluster] = useState<string>(initialCluster);
  const [overallQuery, setOverallQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [tab, setTab] = useState<"directory" | "nearby" | "reports">("directory");
  const [reportQuery, setReportQuery] = useState("");
  const [gpsStatus, setGpsStatus] = useState<"idle" | "locating" | "ready" | "denied" | "unavailable">("idle");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbySchools, setNearbySchools] = useState<NearbySchool[]>([]);

  const activeTerm: TermNumber | null =
    selectedTerm === "1" ? 1 : selectedTerm === "2" ? 2 : selectedTerm === "3" ? 3 : null;

  const locateNearby = useCallback((termForQuery: TermNumber | null) => {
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
          const qs = termForQuery ? `&term=${termForQuery}` : "";
          const res = await apiJson<{ schools: NearbySchool[] }>(`/api/schools/nearby?lat=${lat}&lng=${lng}${qs}`);
          setNearbySchools(res.schools);
          setGpsStatus("ready");
        } catch {
          setGpsStatus("unavailable");
        }
      },
      () => {
        setGpsStatus("denied");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, []);

  useEffect(() => {
    if (tab === "nearby" && gpsStatus === "idle") {
      locateNearby(activeTerm);
    }
  }, [tab, gpsStatus, activeTerm, locateNearby]);

  const termReports = useMemo(
    () => (activeTerm ? submittedReports.filter((r) => r.term === activeTerm) : []),
    [submittedReports, activeTerm],
  );

  const filteredReports = useMemo(() => {
    const q = reportQuery.trim().toLowerCase();
    return termReports.filter((r) => {
      if (q && !r.schoolName.toLowerCase().includes(q) && !r.udise.includes(q)) return false;
      return true;
    });
  }, [termReports, reportQuery]);

  const overallMatches = useMemo(() => {
    const q = overallQuery.trim().toLowerCase();
    if (!q) return [];
    const out: {
      school: DirectorySchool;
      district: string;
      block: string;
      cluster: string;
    }[] = [];
    for (const d of tree) {
      for (const b of d.blocks) {
        for (const c of b.clusters) {
          for (const s of c.schools) {
            const hit =
              s.name.toLowerCase().includes(q) ||
              s.udise.includes(q) ||
              d.name.toLowerCase().includes(q) ||
              b.name.toLowerCase().includes(q) ||
              c.name.toLowerCase().includes(q) ||
              (s.brte?.name.toLowerCase().includes(q) ?? false);
            if (hit) out.push({ school: s, district: d.name, block: b.name, cluster: c.name });
          }
        }
      }
    }
    return out;
  }, [tree, overallQuery]);

  function syncUrl(nextTerm: TermSelection, nextCluster: string) {
    const params = new URLSearchParams();
    if (nextTerm !== "overall") params.set("term", nextTerm);
    if (nextCluster !== "all") params.set("cluster", nextCluster);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `/?${qs}` : "/");
  }

  function selectTerm(next: TermSelection) {
    setSelectedTerm(next);
    setStatusFilter("all");
    if (next !== "overall") {
      setTab("directory");
    }
    syncUrl(next, selectedCluster);
  }

  function selectCluster(clusterId: string) {
    setSelectedCluster(clusterId);
    syncUrl(selectedTerm, clusterId);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">{greetingName ? `Hi ${greetingName} 👋` : "Hi there 👋"}</h1>
        <p className="text-sm text-muted-foreground">{TERM_DESCRIPTION[selectedTerm]}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
        <label htmlFor="term-selector" className="text-sm font-medium">
          Viewing period
        </label>
        <Select
          id="term-selector"
          value={selectedTerm}
          onChange={(e) => selectTerm(e.target.value as TermSelection)}
          className="min-w-44 font-medium"
        >
          <option value="overall">Overall (All 3 Terms)</option>
          <option value="1">Term 1</option>
          <option value="2">Term 2</option>
          <option value="3">Term 3</option>
        </Select>
      </div>

      {activeTerm === null ? (
        <div className="space-y-6">
          <SummaryCards counts={overallCounts} totalLabel="Total Visits" interactive={false} />

          <section aria-labelledby="term-breakdown-heading" className="space-y-3">
            <h2 id="term-breakdown-heading" className="text-sm font-semibold">
              Progress by Term
            </h2>

            <div className="space-y-3">
              <div className="relative">
                <label className="sr-only" htmlFor="overall-search">Search by school, NBRD/BRTE, district, or cluster</label>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  id="overall-search"
                  value={overallQuery}
                  onChange={(e) => setOverallQuery(e.target.value)}
                  placeholder="Search by School, NBRD/BRTE, District, or Cluster"
                  className="h-11 pl-9 pr-9"
                  inputMode="search"
                />
                {overallQuery && (
                  <button
                    type="button"
                    onClick={() => setOverallQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </div>

              {overallQuery.trim() && (
                overallMatches.length === 0 ? (
                  <p className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
                    No schools match “{overallQuery}”.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {overallMatches.map(({ school, district, cluster }) => (
                      <li key={school.udise} className="space-y-2 rounded-xl border bg-card p-3">
                        <div>
                          <div className="text-sm font-medium">{school.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {district} · {cluster}
                            {school.brte ? ` · ${school.brte.name}` : ""}
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {([1, 2, 3] as TermNumber[]).map((t) => {
                            const badge = termBadgeProps(school.states[t]);
                            return (
                              <Link
                                key={t}
                                href={`/schools/${school.udise}?term=${t}`}
                                className="flex items-center justify-between gap-1 rounded-lg border px-2.5 py-2 text-xs hover:bg-accent"
                              >
                                <span className="font-medium">Term {t}</span>
                                <Badge className={badge.className}>{badge.label}</Badge>
                              </Link>
                            );
                          })}
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </div>

            <div className="overflow-hidden rounded-xl border bg-card">
              <div className="grid grid-cols-4 border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
                <span>Term</span>
                <span className="text-right">Completed</span>
                <span className="text-right">In Progress</span>
                <span className="text-right">Remaining</span>
              </div>
              {([1, 2, 3] as TermNumber[]).map((t) => {
                const c = countsByTerm[t];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => selectTerm(String(t) as TermSelection)}
                    className="grid w-full grid-cols-4 items-center border-b px-3 py-3 text-left text-sm last:border-b-0 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="flex items-center gap-1 font-medium">
                      Term {t} <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
                    </span>
                    <span className="text-right font-semibold tabular-nums text-success">{c.completed}</span>
                    <span className="text-right font-semibold tabular-nums text-warning">{c.inProgress}</span>
                    <span className="text-right font-semibold tabular-nums text-muted-foreground">{c.remaining}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <SummaryCards
            counts={countsByTerm[activeTerm]}
            totalLabel="Total schools"
            activeFilter={statusFilter}
            onSelectFilter={(f) => {
              setStatusFilter(f);
              setTab("directory");
            }}
          />

          <div className="space-y-3">
            <div className="flex flex-wrap gap-1 rounded-lg border bg-card p-1" role="tablist" aria-label="Dashboard sections">
              <Button
                type="button"
                role="tab"
                aria-selected={tab === "directory"}
                size="sm"
                variant="ghost"
                className={cn(tab === "directory" && TAB_ACTIVE_CLASS)}
                onClick={() => setTab("directory")}
              >
                School Directory
              </Button>
              <Button
                type="button"
                role="tab"
                aria-selected={tab === "nearby"}
                size="sm"
                variant="ghost"
                className={cn(tab === "nearby" && TAB_ACTIVE_CLASS)}
                onClick={() => setTab("nearby")}
              >
                Nearby Schools
              </Button>
              <Button
                type="button"
                role="tab"
                aria-selected={tab === "reports"}
                size="sm"
                variant="ghost"
                className={cn(tab === "reports" && TAB_ACTIVE_CLASS)}
                onClick={() => setTab("reports")}
              >
                Submitted Reports ({termReports.length})
              </Button>
            </div>

            {tab === "directory" && (
              <DirectoryTree
                tree={tree}
                term={activeTerm}
                statusFilter={statusFilter}
                selectedCluster={selectedCluster}
                onSelectCluster={selectCluster}
                onClearFilter={() => setStatusFilter("all")}
              />
            )}

            {tab === "nearby" && (
              <div className="space-y-3 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">Nearby Schools (Term {activeTerm})</h2>
                    <p className="text-xs text-muted-foreground">
                      Uses your device&apos;s current GPS location to find unvisited Term {activeTerm} schools closest to you.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => locateNearby(activeTerm)}
                    disabled={gpsStatus === "locating"}
                  >
                    <LocateFixed className="size-3.5" aria-hidden />
                    {gpsStatus === "locating" ? "Locating…" : "Refresh GPS"}
                  </Button>
                </div>

                {gpsStatus === "locating" && (
                  <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Requesting GPS location and finding nearby schools…
                  </p>
                )}
                {gpsStatus === "denied" && (
                  <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
                    <p className="font-medium">Location access is needed</p>
                    <p className="text-xs text-muted-foreground">
                      Please allow location access in your browser settings, then tap <strong>Refresh GPS</strong> to sort unvisited schools by distance from where you are now.
                    </p>
                  </div>
                )}
                {gpsStatus === "unavailable" && (
                  <p className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
                    GPS location is unavailable on this device right now. Use a mobile device with location enabled, or browse the School Directory tab.
                  </p>
                )}
                {gpsStatus === "ready" && nearbySchools.length === 0 && (
                  <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                    All schools have been completed for Term {activeTerm}!
                  </p>
                )}
                {gpsStatus === "ready" && nearbySchools.length > 0 && (
                  <ul className="space-y-2">
                    {nearbySchools.map((s) => {
                      const directionsUrl = coords
                        ? `https://www.google.com/maps/dir/?api=1&origin=${coords.lat},${coords.lng}&destination=${s.lat},${s.lng}`
                        : s.mapUrl;
                      return (
                        <li key={s.udise} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                          <Link href={`/schools/${s.udise}?term=${activeTerm}`} className="min-w-0 flex-1 hover:underline">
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
                              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border px-3 text-xs hover:bg-accent"
                            >
                              <MapPin className="size-3.5" aria-hidden /> Directions
                            </a>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {tab === "reports" && (
              <div className="space-y-3">
                <div className="relative">
                  <label className="sr-only" htmlFor="reports-search">Search submitted reports by school name</label>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    id="reports-search"
                    value={reportQuery}
                    onChange={(e) => setReportQuery(e.target.value)}
                    placeholder={`Search Term ${activeTerm} reports by school name or UDISE`}
                    className="h-10 pl-9 pr-9"
                    inputMode="search"
                  />
                  {reportQuery && (
                    <button
                      type="button"
                      onClick={() => setReportQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  )}
                </div>

                {filteredReports.length === 0 ? (
                  <p className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
                    No reports submitted yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {filteredReports.map((r) => (
                      <li
                        key={r.id}
                        className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium">{r.schoolName}</span>
                            <Badge variant="secondary" className="text-[11px]">
                              Term {r.term}
                            </Badge>
                            <Badge className="bg-success/15 text-success hover:bg-success/15 text-[11px]">
                              Submitted
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Submitted {formatIST(r.submittedAt ?? r.checkInAt)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {retentionLabel(r.reportDownloadedAt, r.filesCleanedAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/visits/${r.id}`}>View</Link>
                          </Button>
                          <DownloadReportButton visitId={r.id} size="sm" />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
