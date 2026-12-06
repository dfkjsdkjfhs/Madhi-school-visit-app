"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/status-badge";
import type { StatusFilter } from "@/components/summary-cards";
import type { DirectorySchool, DirectoryTree as Tree } from "@/lib/data";
import type { TermNumber } from "@/lib/types";

type GroupMode = "cluster" | "brte";

function Section({
  title,
  meta,
  level,
  labelOverride,
  defaultOpen,
  forceOpen,
  children,
}: {
  title: string;
  meta?: string;
  level: 0 | 1 | 2;
  labelOverride?: string;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const isOpen = forceOpen || open;
  const label = labelOverride ?? ["District", "Block", "Cluster"][level];
  return (
    <Collapsible open={isOpen} onOpenChange={setOpen}>
      <CollapsibleTrigger
        className="flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        style={{ paddingLeft: `${0.5 + level * 0.75}rem` }}
      >
        {isOpen ? <ChevronDown className="size-4 shrink-0" aria-hidden /> : <ChevronRight className="size-4 shrink-0" aria-hidden />}
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
          <span className="block truncate font-medium">{title}</span>
        </span>
        {meta && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{meta}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  );
}

function SchoolList({ schools, term }: { schools: DirectorySchool[]; term: TermNumber }) {
  return (
    <ul className="pb-1 pl-5">
      {schools.map((s) => (
        <li key={s.udise}>
          <Link
            href={`/schools/${s.udise}?term=${term}`}
            className="flex items-center gap-2 rounded-lg px-2 py-2.5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium leading-snug">{s.name}</span>
              <span className="block text-xs text-muted-foreground">
                {s.udise}
                {s.distance_text ? ` · ${s.distance_text} from starting point` : ""}
              </span>
            </span>
            <StatusBadge state={s.states[term]} />
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const FILTER_LABELS: Record<Exclude<StatusFilter, "all">, string> = {
  completed: "Completed",
  in_progress: "In progress",
  not_started: "Remaining",
};

export function DirectoryTree({
  tree,
  term = 1,
  statusFilter = "all",
  onClearFilter,
}: {
  tree: Tree;
  term?: TermNumber;
  statusFilter?: StatusFilter;
  onClearFilter?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [groupBy, setGroupBy] = useState<GroupMode>("cluster");
  const q = query.trim().toLowerCase();
  const hasFilter = statusFilter !== "all" || Boolean(q);

  const filtered = useMemo(() => {
    if (!q && statusFilter === "all") return tree;
    return tree
      .map((d) => ({
        ...d,
        blocks: d.blocks
          .map((b) => ({
            ...b,
            clusters: b.clusters
              .map((c) => ({
                ...c,
                schools: c.schools.filter((s) => {
                  if (statusFilter !== "all" && s.states[term] !== statusFilter) return false;
                  if (!q) return true;
                  return (
                    s.name.toLowerCase().includes(q) ||
                    s.udise.includes(q) ||
                    c.name.toLowerCase().includes(q) ||
                    (s.brte?.name.toLowerCase().includes(q) ?? false)
                  );
                }),
              }))
              .filter((c) => c.schools.length),
          }))
          .filter((b) => b.clusters.length),
      }))
      .filter((d) => d.blocks.length);
  }, [tree, term, q, statusFilter]);

  const total = tree.reduce((n, d) => n + d.blocks.reduce((m, b) => m + b.clusters.reduce((k, c) => k + c.schools.length, 0), 0), 0);

  if (total === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        No schools imported yet. Run <code>npm run import:directory</code> (see README).
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label className="sr-only" htmlFor="directory-search">Search schools</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id="directory-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search school, UDISE, cluster, or BRTE"
            className="h-11 pl-9 pr-9"
            inputMode="search"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
        <div className="inline-flex rounded-lg border bg-card p-1" role="group" aria-label="Group schools by">
          <Button
            type="button"
            size="sm"
            variant={groupBy === "cluster" ? "default" : "ghost"}
            className="h-9 flex-1 sm:flex-initial"
            onClick={() => setGroupBy("cluster")}
          >
            Cluster
          </Button>
          <Button
            type="button"
            size="sm"
            variant={groupBy === "brte" ? "default" : "ghost"}
            className="h-9 flex-1 sm:flex-initial"
            onClick={() => setGroupBy("brte")}
          >
            BRTE
          </Button>
        </div>
      </div>
      {statusFilter !== "all" && (
        <div className="flex items-center justify-between rounded-lg border bg-accent/50 px-3 py-2 text-xs">
          <span>
            Showing <strong>{FILTER_LABELS[statusFilter]}</strong> schools
          </span>
          {onClearFilter && (
            <button type="button" onClick={onClearFilter} className="inline-flex items-center gap-1 font-medium hover:underline">
              <X className="size-3.5" aria-hidden /> Clear
            </button>
          )}
        </div>
      )}
      {filtered.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {q ? `No schools match “${query}”.` : `No ${FILTER_LABELS[statusFilter as Exclude<StatusFilter, "all">].toLowerCase()} schools.`}
        </p>
      )}
      <div className="rounded-xl border bg-card p-1">
        {filtered.map((d) => (
          <Section key={d.id} title={d.name} level={0} defaultOpen forceOpen={hasFilter}>
            {d.blocks.map((b) => {
              if (groupBy === "cluster") {
                return (
                  <Section key={b.id} title={b.name} level={1} defaultOpen forceOpen={hasFilter} meta={`${b.clusters.length} clusters`}>
                    {b.clusters.map((c) => {
                      const done = c.schools.filter((s) => s.states[term] === "completed").length;
                      return (
                        <Section key={c.id} title={c.name} level={2} forceOpen={hasFilter} meta={`${done}/${c.schools.length} done`}>
                          <SchoolList schools={c.schools} term={term} />
                        </Section>
                      );
                    })}
                  </Section>
                );
              }

              const brteGroups = new Map<string, { id: string; name: string; schools: DirectorySchool[] }>();
              for (const c of b.clusters) {
                for (const s of c.schools) {
                  const key = s.brte?.id ?? "unassigned";
                  const name = s.brte?.name ?? "Unassigned BRTE";
                  const entry = brteGroups.get(key) ?? { id: key, name, schools: [] };
                  entry.schools.push(s);
                  brteGroups.set(key, entry);
                }
              }
              const groups = [...brteGroups.values()].sort((a, b) => a.name.localeCompare(b.name));

              return (
                <Section key={b.id} title={b.name} level={1} defaultOpen forceOpen={hasFilter} meta={`${groups.length} BRTEs`}>
                  {groups.map((g) => {
                    const done = g.schools.filter((s) => s.states[term] === "completed").length;
                    return (
                      <Section
                        key={g.id}
                        title={g.name}
                        level={2}
                        labelOverride="BRTE"
                        forceOpen={hasFilter}
                        meta={`${done}/${g.schools.length} done`}
                      >
                        <SchoolList schools={g.schools} term={term} />
                      </Section>
                    );
                  })}
                </Section>
              );
            })}
          </Section>
        ))}
      </div>
    </div>
  );
}
