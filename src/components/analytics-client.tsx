"use client";
import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import type { AnalyticsSchool, AnalyticsVisit } from "@/lib/data";
import type { TermNumber } from "@/lib/types";
import { durationMs, formatDuration } from "@/lib/visits/time";

type BarRow = {
  label: string;
  value: number;
  total: number;
  sublabel?: string;
};

function BarChartCard({
  title,
  subtitle,
  rows,
  emptyText = "No data matches the selected filters.",
}: {
  title: string;
  subtitle?: string;
  rows: BarRow[];
  emptyText?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.total, r.value)));
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <div className="space-y-3">
            {rows.map((r) => {
              const totalPct = Math.round((r.total / max) * 100);
              const fillPct = r.total > 0 ? Math.round((r.value / r.total) * 100) : 0;
              return (
                <div key={r.label} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{r.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {r.sublabel ?? `${r.value} / ${r.total} (${fillPct}%)`}
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.label}: ${r.value} of ${r.total}`}>
                    <div className="h-full rounded-full bg-muted/80" style={{ width: `${totalPct}%` }}>
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${r.total > 0 ? (r.value / r.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function AnalyticsClient({ schools, visits }: { schools: AnalyticsSchool[]; visits: AnalyticsVisit[] }) {
  const [term, setTerm] = useState<"all" | "1" | "2" | "3">("all");
  const [clusterId, setClusterId] = useState("all");
  const [brteId, setBrteId] = useState("all");
  const [category, setCategory] = useState("all");

  const activeTerm: TermNumber | null = term === "1" ? 1 : term === "2" ? 2 : term === "3" ? 3 : null;
  const activeTerms = useMemo<TermNumber[]>(() => (activeTerm ? [activeTerm] : [1, 2, 3]), [activeTerm]);

  const clusters = useMemo(
    () =>
      [...new Map(schools.map((s) => [s.clusterId, s.clusterName])).entries()].sort((a, b) =>
        a[1].localeCompare(b[1]),
      ),
    [schools],
  );
  const brtes = useMemo(
    () =>
      [...new Map(schools.map((s) => [s.brteId, s.brteName])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    [schools],
  );
  const categories = useMemo(
    () => [...new Set(schools.map((s) => s.category))].sort((a, b) => a.localeCompare(b)),
    [schools],
  );

  const filteredSchools = useMemo(
    () =>
      schools.filter((s) => {
        if (clusterId !== "all" && s.clusterId !== clusterId) return false;
        if (brteId !== "all" && s.brteId !== brteId) return false;
        if (category !== "all" && s.category !== category) return false;
        return true;
      }),
    [schools, clusterId, brteId, category],
  );

  const filteredUdises = useMemo(() => new Set(filteredSchools.map((s) => s.udise)), [filteredSchools]);
  const filteredVisits = useMemo(
    () => visits.filter((v) => filteredUdises.has(v.udise) && (!activeTerm || v.term === activeTerm)),
    [visits, filteredUdises, activeTerm],
  );

  let completedCount = 0;
  let inProgressCount = 0;
  let remainingCount = 0;
  for (const s of filteredSchools) {
    for (const t of activeTerms) {
      const st = s.states[t];
      if (st === "completed") completedCount++;
      else if (st === "in_progress") inProgressCount++;
      else remainingCount++;
    }
  }
  const totalSlots = filteredSchools.length * activeTerms.length;

  const avgDurationMs = useMemo(() => {
    const durations = filteredVisits
      .map((v) => durationMs(v.checkInAt, v.checkOutAt))
      .filter((d): d is number => d !== null && d >= 0);
    if (durations.length === 0) return null;
    return Math.round(durations.reduce((a, b) => a + b, 0) / durations.length);
  }, [filteredVisits]);

  const byCluster: BarRow[] = useMemo(() => {
    const map = new Map<string, { label: string; value: number; total: number }>();
    for (const s of filteredSchools) {
      const cur = map.get(s.clusterId) ?? { label: s.clusterName, value: 0, total: 0 };
      for (const t of activeTerms) {
        cur.total++;
        if (s.states[t] === "completed") cur.value++;
      }
      map.set(s.clusterId, cur);
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredSchools, activeTerms]);

  const byBrte: BarRow[] = useMemo(() => {
    const map = new Map<string, { label: string; value: number; total: number }>();
    for (const s of filteredSchools) {
      const cur = map.get(s.brteId) ?? { label: s.brteName, value: 0, total: 0 };
      for (const t of activeTerms) {
        cur.total++;
        if (s.states[t] === "completed") cur.value++;
      }
      map.set(s.brteId, cur);
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredSchools, activeTerms]);

  const byCategory: BarRow[] = useMemo(() => {
    const map = new Map<string, { label: string; value: number; total: number }>();
    for (const s of filteredSchools) {
      const cur = map.get(s.category) ?? { label: s.category, value: 0, total: 0 };
      for (const t of activeTerms) {
        cur.total++;
        if (s.states[t] === "completed") cur.value++;
      }
      map.set(s.category, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [filteredSchools, activeTerms]);

  const visitBreakdown: BarRow[] = useMemo(() => {
    const total = Math.max(1, filteredVisits.length);
    let individual = 0;
    let support = 0;
    let brteVal = 0;
    let teachersVal = 0;
    for (const v of filteredVisits) {
      if (v.visitTypes.some((t) => /individual/i.test(t))) individual++;
      if (v.visitTypes.some((t) => /support/i.test(t))) support++;
      if (v.vallamaiOption === "brte" || v.vallamaiOption === "both") brteVal++;
      if (v.vallamaiOption === "teachers" || v.vallamaiOption === "both") teachersVal++;
    }
    return [
      { label: "Individual visits", value: individual, total, sublabel: `${individual} visit(s)` },
      { label: "Support visits", value: support, total, sublabel: `${support} visit(s)` },
      { label: "BRTE Vallamai used", value: brteVal, total, sublabel: `${brteVal} visit(s)` },
      { label: "Teachers Vallamai used", value: teachersVal, total, sublabel: `${teachersVal} visit(s)` },
    ];
  }, [filteredVisits]);

  const hasFilters = term !== "all" || clusterId !== "all" || brteId !== "all" || category !== "all";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs">
          <span className="font-medium text-muted-foreground">Term</span>
          <Select value={term} onChange={(e) => setTerm(e.target.value as "all" | "1" | "2" | "3")}>
            <option value="all">Overall (All 3 Terms)</option>
            <option value="1">Term 1</option>
            <option value="2">Term 2</option>
            <option value="3">Term 3</option>
          </Select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium text-muted-foreground">Cluster</span>
          <Select value={clusterId} onChange={(e) => setClusterId(e.target.value)}>
            <option value="all">All clusters ({clusters.length})</option>
            {clusters.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium text-muted-foreground">BRTE</span>
          <Select value={brteId} onChange={(e) => setBrteId(e.target.value)}>
            <option value="all">All BRTEs ({brtes.length})</option>
            {brtes.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium text-muted-foreground">School category</span>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories ({categories.length})</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </label>
        {hasFilters && (
          <div className="sm:col-span-2 lg:col-span-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setTerm("all");
                setClusterId("all");
                setBrteId("all");
                setCategory("all");
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden /> Reset filters
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-3">
          <div className="text-xs text-muted-foreground">{activeTerm ? `Term ${activeTerm} schools` : "Total visits (3 terms)"}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{totalSlots}</div>
        </div>
        <div className="rounded-xl border bg-card p-3">
          <div className="text-xs text-muted-foreground">Completed / In progress / Remaining</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            <span className="text-success">{completedCount}</span> / {inProgressCount} / {remainingCount}
          </div>
        </div>
        <div className="col-span-2 rounded-xl border bg-card p-3 sm:col-span-1">
          <div className="text-xs text-muted-foreground">Submitted visits (avg time)</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {filteredVisits.length}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              {avgDurationMs !== null ? `(${formatDuration(avgDurationMs)})` : ""}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <BarChartCard
          title="Completion by Cluster"
          subtitle={activeTerm ? `Term ${activeTerm}: completed vs total schools in each cluster` : "Overall (all 3 terms): completed vs total visits per cluster"}
          rows={byCluster}
        />
        <BarChartCard
          title="Completion by BRTE"
          subtitle={activeTerm ? `Term ${activeTerm}: completed vs total schools per BRTE` : "Overall (all 3 terms): completed vs total visits per BRTE"}
          rows={byBrte}
        />
        <BarChartCard
          title="Schools by Category"
          subtitle={activeTerm ? `Term ${activeTerm}: completed vs total schools per category` : "Overall (all 3 terms): completed vs total visits per category"}
          rows={byCategory}
        />
        <BarChartCard
          title="Submitted Visits Breakdown"
          subtitle={filteredVisits.length ? `Across ${filteredVisits.length} submitted visit(s)` : "No submitted visits yet for these filters"}
          rows={filteredVisits.length ? visitBreakdown : []}
        />
      </div>
    </div>
  );
}
