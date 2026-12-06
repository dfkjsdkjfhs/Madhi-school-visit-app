import { CheckCircle2, CircleDashed, Clock, School } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatusFilter = "all" | "completed" | "in_progress" | "not_started";
type Counts = { total: number; completed: number; inProgress: number; remaining: number };

export function SummaryCards({
  counts,
  totalLabel = "Total schools",
  interactive = true,
  activeFilter = "all",
  onSelectFilter,
}: {
  counts: Counts;
  totalLabel?: string;
  interactive?: boolean;
  activeFilter?: StatusFilter;
  onSelectFilter?: (filter: StatusFilter) => void;
}) {
  const cards: { key: StatusFilter; label: string; value: number; Icon: typeof School; tone: string }[] = [
    { key: "all", label: totalLabel, value: counts.total, Icon: School, tone: "text-primary" },
    { key: "completed", label: "Completed", value: counts.completed, Icon: CheckCircle2, tone: "text-success" },
    { key: "in_progress", label: "In progress", value: counts.inProgress, Icon: Clock, tone: "text-warning" },
    { key: "not_started", label: "Remaining", value: counts.remaining, Icon: CircleDashed, tone: "text-muted-foreground" },
  ];
  const pct = counts.total ? Math.round((counts.completed / counts.total) * 100) : 0;
  return (
    <section aria-label="Visit progress" className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map(({ key, label, value, Icon, tone }) => {
          const isActive = interactive && activeFilter === key;
          const nextFilter: StatusFilter = key !== "all" && isActive ? "all" : key;
          if (!interactive) {
            return (
              <div key={key} className="rounded-xl border bg-card p-3 text-left shadow-xs">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  {label}
                  <Icon className={`size-4 ${tone}`} aria-hidden />
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
              </div>
            );
          }
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectFilter?.(nextFilter)}
              aria-pressed={isActive}
              className={cn(
                "rounded-xl border bg-card p-3 text-left shadow-xs transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring",
                isActive && key !== "all" && "border-primary ring-2 ring-primary/30",
              )}
            >
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                {label}
                <Icon className={`size-4 ${tone}`} aria-hidden />
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Schools completed">
          <div className="h-full rounded-full bg-success transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="tabular-nums">{pct}% complete</span>
      </div>
    </section>
  );
}
