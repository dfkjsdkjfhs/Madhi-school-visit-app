"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { VallamaiConfig } from "@/config/vallamai";
import { apiJson } from "@/lib/photos/upload";
import type { VisitRow } from "@/lib/types";

type SaveState = "idle" | "saving" | "saved" | "error";
type SingleOption = "brte" | "teachers";

export function StepVallamai({
  visit,
  config,
  editable,
  onSaved,
}: {
  visit: VisitRow;
  config: VallamaiConfig;
  editable: boolean;
  onSaved: (v: Pick<VisitRow, "vallamai_option" | "vallamai_item_ids">) => void;
}) {
  const initialOption: SingleOption | null =
    visit.vallamai_option === "brte" || visit.vallamai_option === "teachers"
      ? visit.vallamai_option
      : visit.vallamai_option === "both"
        ? "brte"
        : null;

  const [option, setOption] = useState<SingleOption | null>(initialOption);
  const [drafts, setDrafts] = useState<Record<string, string[]>>(
    initialOption
      ? {
          brte: visit.vallamai_item_ids.filter((id) => id.startsWith("brte.")),
          teachers: visit.vallamai_item_ids.filter((id) => id.startsWith("teachers.")),
        }
      : {},
  );
  const [save, setSave] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);

  const current = config.options.find((o) => o.id === option) ?? null;
  const selected = option ? drafts[option] ?? [] : [];

  async function persist(opt: SingleOption, itemIds: string[]) {
    const mine = ++seq.current;
    setSave("saving");
    setError(null);
    try {
      const { visit: saved } = await apiJson<{ visit: Pick<VisitRow, "vallamai_option" | "vallamai_item_ids"> }>(
        `/api/visits/${visit.id}/vallamai`,
        { method: "PUT", body: JSON.stringify({ option: opt, itemIds }) },
      );
      if (mine === seq.current) {
        setSave("saved");
        onSaved(saved);
      }
    } catch (e) {
      if (mine === seq.current) {
        setSave("error");
        setError(e instanceof Error ? e.message : "Could not save");
      }
    }
  }

  function schedule(opt: SingleOption, itemIds: string[], delay = 500) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void persist(opt, itemIds), delay);
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function chooseOption(value: string) {
    const opt = value as SingleOption;
    setOption(opt);
    schedule(opt, drafts[opt] ?? [], 0);
  }

  function toggle(itemId: string, checked: boolean) {
    if (!option) return;
    const next = checked ? [...new Set([...selected, itemId])] : selected.filter((i) => i !== itemId);
    setDrafts((d) => ({ ...d, [option]: next }));
    schedule(option, next);
  }

  return (
    <div className="space-y-5">
      {!config.approved && (
        <p className="flex gap-2 rounded-md bg-warning/12 p-3 text-xs">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          Development checklist. Final BRTE and Teachers Vallamai lists are awaiting Foundation copy.
        </p>
      )}
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">Vallamai type</legend>
        <RadioGroup value={option ?? ""} onValueChange={chooseOption} disabled={!editable} className="gap-2">
          {config.options.map((o) => (
            <Label
              key={o.id}
              htmlFor={`vallamai-${o.id}`}
              className="flex cursor-pointer items-center gap-3 rounded-lg border p-3.5 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
            >
              <RadioGroupItem id={`vallamai-${o.id}`} value={o.id} />
              <span className="text-base font-medium">{o.label}</span>
            </Label>
          ))}
        </RadioGroup>
      </fieldset>

      {current && (
        <div className="border-t pt-5">
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{current.label} checklist</legend>
            {current.items.map((item) => {
              const id = `item-${item.id}`;
              return (
                <Label key={item.id} htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal leading-snug">
                  <Checkbox
                    id={id}
                    checked={selected.includes(item.id)}
                    onCheckedChange={(c) => toggle(item.id, c === true)}
                    disabled={!editable}
                    className="mt-0.5 size-5"
                  />
                  <span>{item.label}</span>
                </Label>
              );
            })}
            <p className="text-xs text-muted-foreground">{selected.length} selected</p>
          </fieldset>
        </div>
      )}

      <div className="min-h-6 text-sm" aria-live="polite">
        {save === "saving" && (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Saving…
          </span>
        )}
        {save === "saved" && (
          <span className="inline-flex items-center gap-1.5 text-success">
            <CheckCircle2 className="size-4" aria-hidden /> Saved
          </span>
        )}
        {save === "error" && option && (
          <span role="alert" className="inline-flex flex-wrap items-center gap-2 text-destructive">
            Not saved: {error}
            <Button size="sm" variant="outline" onClick={() => void persist(option, selected)}>
              <RotateCcw aria-hidden /> Retry
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}
