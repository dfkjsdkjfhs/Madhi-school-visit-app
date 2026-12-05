import { School } from "lucide-react";

/** Placeholder mark until Madi Foundation brand assets are supplied. */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
        <School className="size-4" aria-hidden />
      </span>
      <span>Madi Foundation</span>
    </span>
  );
}
