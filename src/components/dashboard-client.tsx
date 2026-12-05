"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { DirectoryTree } from "@/components/directory-tree";
import { DownloadReportButton } from "@/components/download-report-button";
import { SummaryCards, type StatusFilter } from "@/components/summary-cards";
import { Button } from "@/components/ui/button";
import type { DirectoryTree as Tree, RecentVisit } from "@/lib/data";
import { durationMs, formatDuration, formatIST } from "@/lib/visits/time";

export function DashboardClient({
  tree,
  counts,
  recentVisits,
}: {
  tree: Tree;
  counts: { total: number; completed: number; inProgress: number; remaining: number };
  recentVisits: RecentVisit[];
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [tab, setTab] = useState<"directory" | "recent">("directory");

  return (
    <div className="space-y-6">
      <SummaryCards
        counts={counts}
        activeFilter={statusFilter}
        onSelectFilter={(f) => {
          setStatusFilter(f);
          setTab("directory");
        }}
      />

      <div className="space-y-3">
        <div className="inline-flex rounded-lg border bg-card p-1" role="tablist" aria-label="Dashboard sections">
          <Button
            type="button"
            role="tab"
            aria-selected={tab === "directory"}
            size="sm"
            variant={tab === "directory" ? "default" : "ghost"}
            onClick={() => setTab("directory")}
          >
            School directory
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={tab === "recent"}
            size="sm"
            variant={tab === "recent" ? "default" : "ghost"}
            onClick={() => setTab("recent")}
          >
            Recent visits ({recentVisits.length})
          </Button>
        </div>

        {tab === "directory" ? (
          <DirectoryTree tree={tree} statusFilter={statusFilter} onClearFilter={() => setStatusFilter("all")} />
        ) : recentVisits.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
            No submitted visits yet. Complete a visit to see it here.
          </p>
        ) : (
          <ul className="space-y-2">
            {recentVisits.map((v) => (
              <li key={v.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                <Link href={`/visits/${v.id}`} className="group min-w-0 flex-1">
                  <div className="flex items-center gap-1 text-sm font-medium group-hover:underline">
                    <span className="truncate">{v.schoolName}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatIST(v.submittedAt ?? v.checkInAt)} · {formatDuration(durationMs(v.checkInAt, v.checkOutAt))}
                  </div>
                </Link>
                <DownloadReportButton visitId={v.id} size="sm" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
