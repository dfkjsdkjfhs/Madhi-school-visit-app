"use client";
import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { STEPS } from "@/lib/visits/steps";

export function StepProgress({
  current,
  completed,
  locked,
  onSelect,
}: {
  current: number;
  completed: Set<number>;
  locked: (step: number) => boolean;
  onSelect: (step: number) => void;
}) {
  const pct = (completed.size / STEPS.length) * 100;
  return (
    <nav aria-label="Visit steps" className="space-y-2">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Step {current} of {STEPS.length}: <span className="font-medium text-foreground">{STEPS[current - 1].title}</span>
        </span>
        <span className="tabular-nums">{completed.size}/{STEPS.length} done</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
      <ol className="grid grid-cols-5 gap-1">
        {STEPS.map((s) => {
          const isDone = completed.has(s.n);
          const isCurrent = s.n === current;
          const isLocked = locked(s.n);
          return (
            <li key={s.n}>
              <button
                type="button"
                onClick={() => onSelect(s.n)}
                disabled={isLocked}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Step ${s.n}: ${s.title}${isDone ? " (done)" : ""}${isLocked ? " (locked until check-in)" : ""}`}
                className="group flex w-full flex-col items-center gap-1 rounded-lg py-1.5 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span
                  className={cn(
                    "grid size-8 place-items-center rounded-full border-2 text-sm font-semibold transition-colors",
                    isDone && "border-primary bg-primary text-primary-foreground",
                    !isDone && isCurrent && "border-primary text-primary",
                    !isDone && !isCurrent && "border-border text-muted-foreground",
                    isCurrent && "ring-2 ring-primary/30 ring-offset-2 ring-offset-background",
                  )}
                >
                  {isDone ? <Check className="size-4" aria-hidden /> : isLocked ? <Lock className="size-3.5" aria-hidden /> : s.n}
                </span>
                <span className={cn("text-[11px] leading-tight", isCurrent ? "font-semibold" : "text-muted-foreground")}>{s.short}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
