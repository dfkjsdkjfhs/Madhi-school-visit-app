"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/status-badge";
import type { DirectoryTree as Tree } from "@/lib/data";

function Section({
  title,
  meta,
  level,
  defaultOpen,
  forceOpen,
  children,
}: {
  title: string;
  meta?: string;
  level: 0 | 1 | 2;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const isOpen = forceOpen || open;
  const label = ["District", "Block", "Cluster"][level];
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

export function DirectoryTree({ tree }: { tree: Tree }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!q) return tree;
    return tree
      .map((d) => ({
        ...d,
        blocks: d.blocks
          .map((b) => ({
            ...b,
            clusters: b.clusters
              .map((c) => ({
                ...c,
                schools: c.schools.filter((s) => s.name.toLowerCase().includes(q) || s.udise.includes(q) || c.name.toLowerCase().includes(q)),
              }))
              .filter((c) => c.schools.length),
          }))
          .filter((b) => b.clusters.length),
      }))
      .filter((d) => d.blocks.length);
  }, [tree, q]);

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
      <label className="relative block">
        <span className="sr-only">Search schools</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search school name, UDISE or cluster"
          className="h-11 pl-9"
          inputMode="search"
        />
      </label>
      {filtered.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No schools match “{query}”.</p>}
      <div className="rounded-xl border bg-card p-1">
        {filtered.map((d) => (
          <Section key={d.id} title={d.name} level={0} defaultOpen forceOpen={Boolean(q)}>
            {d.blocks.map((b) => (
              <Section key={b.id} title={b.name} level={1} defaultOpen forceOpen={Boolean(q)} meta={`${b.clusters.length} clusters`}>
                {b.clusters.map((c) => {
                  const done = c.schools.filter((s) => s.state === "completed").length;
                  return (
                    <Section key={c.id} title={c.name} level={2} forceOpen={Boolean(q)} meta={`${done}/${c.schools.length} done`}>
                      <ul className="pb-1 pl-5">
                        {c.schools.map((s) => (
                          <li key={s.udise}>
                            <Link
                              href={`/schools/${s.udise}`}
                              className="flex items-center gap-2 rounded-lg px-2 py-2.5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium leading-snug">{s.name}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {s.udise}
                                  {s.distance_text ? ` · ${s.distance_text}` : ""}
                                </span>
                              </span>
                              <StatusBadge state={s.state} />
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </Section>
                  );
                })}
              </Section>
            ))}
          </Section>
        ))}
      </div>
    </div>
  );
}
