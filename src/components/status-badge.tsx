import { CheckCircle2, CircleDashed, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SchoolVisitState } from "@/lib/visits/progress";

const STYLES: Record<SchoolVisitState, { label: string; className: string; Icon: typeof Clock }> = {
  completed: { label: "Completed", className: "bg-success/12 text-success", Icon: CheckCircle2 },
  in_progress: { label: "In progress", className: "bg-warning/18 text-[oklch(0.45_0.1_70)]", Icon: Clock },
  not_started: { label: "Not started", className: "bg-muted text-muted-foreground", Icon: CircleDashed },
};

export function StatusBadge({ state, className }: { state: SchoolVisitState; className?: string }) {
  const s = STYLES[state];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", s.className, className)}>
      <s.Icon className="size-3" aria-hidden />
      {s.label}
    </span>
  );
}
