"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { VallamaiConfig } from "@/config/vallamai";
import { apiJson } from "@/lib/photos/upload";
import type { VallamaiOptionId, VisitRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type SaveState = "idle" | "saving" | "saved" | "error";
type SingleOption = "brte" | "teachers";
type OtherTextMap = { brte: string; teachers: string };

function initialSelectedTypes(opt: VallamaiOptionId | null): SingleOption[] {
  if (opt === "both") return ["brte", "teachers"];
  if (opt === "brte" || opt === "teachers") return [opt];
  return [];
}

function toOptionId(types: SingleOption[]): VallamaiOptionId | null {
  if (types.includes("brte") && types.includes("teachers")) return "both";
  if (types.includes("brte")) return "brte";
  if (types.includes("teachers")) return "teachers";
  return null;
}

export function StepVallamai({
  visit,
  config,
  editable,
  onSaved,
}: {
  visit: VisitRow;
  config: VallamaiConfig;
  editable: boolean;
  onSaved: (v: Pick<VisitRow, "vallamai_option" | "vallamai_item_ids" | "vallamai_other">) => void;
}) {
  const [selectedTypes, setSelectedTypes] = useState<SingleOption[]>(() => initialSelectedTypes(visit.vallamai_option));
  const [activeTab, setActiveTab] = useState<SingleOption>(() => {
    const init = initialSelectedTypes(visit.vallamai_option);
    return init[0] ?? "brte";
  });
  const [drafts, setDrafts] = useState<Record<SingleOption, string[]>>(() => ({
    brte: visit.vallamai_item_ids.filter((id) => id.startsWith("brte.")),
    teachers: visit.vallamai_item_ids.filter((id) => id.startsWith("teachers.")),
  }));
  const [otherText, setOtherText] = useState<OtherTextMap>(() => ({
    brte: visit.vallamai_other?.brte ?? "",
    teachers: visit.vallamai_other?.teachers ?? "",
  }));
  const [save, setSave] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);

  const combinedOption = toOptionId(selectedTypes);
  const combinedItems = selectedTypes.flatMap((t) => drafts[t] ?? []);

  async function persist(opt: VallamaiOptionId, itemIds: string[], other: OtherTextMap) {
    const mine = ++seq.current;
    setSave("saving");
    setError(null);
    try {
      const { visit: saved } = await apiJson<{
        visit: Pick<VisitRow, "vallamai_option" | "vallamai_item_ids" | "vallamai_other">;
      }>(`/api/visits/${visit.id}/vallamai`, {
        method: "PUT",
        body: JSON.stringify({ option: opt, itemIds, otherText: other }),
      });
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

  function schedule(opt: VallamaiOptionId | null, itemIds: string[], other: OtherTextMap, delay = 500) {
    window.clearTimeout(timer.current);
    if (!opt) return;
    timer.current = window.setTimeout(() => void persist(opt, itemIds, other), delay);
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function toggleType(opt: SingleOption, checked: boolean) {
    const nextTypes: SingleOption[] = checked
      ? (["brte", "teachers"] as SingleOption[]).filter((t) => t === opt || selectedTypes.includes(t))
      : selectedTypes.filter((t) => t !== opt);
    setSelectedTypes(nextTypes);
    if (checked) setActiveTab(opt);
    else if (activeTab === opt && nextTypes.length > 0) setActiveTab(nextTypes[0]);

    const nextOption = toOptionId(nextTypes);
    const nextItems = nextTypes.flatMap((t) => drafts[t] ?? []);
    if (nextOption) schedule(nextOption, nextItems, otherText, 0);
  }

  function toggleItem(opt: SingleOption, itemId: string, checked: boolean) {
    const cur = drafts[opt] ?? [];
    const childIds = (config.options.find((o) => o.id === opt)?.items ?? [])
      .filter((i) => i.parentId === itemId)
      .map((i) => i.id);
    const nextOptItems = checked
      ? [...new Set([...cur, itemId])]
      : cur.filter((i) => i !== itemId && !childIds.includes(i));
    const nextDrafts = { ...drafts, [opt]: nextOptItems };
    setDrafts(nextDrafts);
    const nextItems = selectedTypes.flatMap((t) => nextDrafts[t] ?? []);
    schedule(combinedOption, nextItems, otherText);
  }

  function updateOtherReason(opt: SingleOption, value: string) {
    const nextOther = { ...otherText, [opt]: value };
    setOtherText(nextOther);
    schedule(combinedOption, combinedItems, nextOther);
  }

  const visibleOption = selectedTypes.includes(activeTab)
    ? config.options.find((o) => o.id === activeTab) ?? null
    : null;

  return (
    <div className="space-y-5">
      {!config.approved && (
        <p className="flex gap-2 rounded-md bg-warning/12 p-3 text-xs">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          Development checklist. Final BRTE and Teachers Vallamai lists are awaiting Foundation copy.
        </p>
      )}
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">Vallamai type (select one or both)</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {config.options.map((o) => {
            const isChecked = selectedTypes.includes(o.id);
            const isActive = activeTab === o.id && isChecked;
            const count = (drafts[o.id] ?? []).length;
            return (
              <div
                key={o.id}
                onClick={() => {
                  if (isChecked) setActiveTab(o.id);
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3.5 transition-colors",
                  isChecked && "border-primary/60 bg-accent/50",
                  isActive && "border-primary ring-2 ring-primary/25",
                )}
              >
                <Label htmlFor={`vallamai-${o.id}`} className="flex cursor-pointer items-center gap-3">
                  <Checkbox
                    id={`vallamai-${o.id}`}
                    checked={isChecked}
                    onCheckedChange={(c) => toggleType(o.id, c === true)}
                    disabled={!editable}
                    className="size-5"
                  />
                  <span className="text-base font-medium">{o.label}</span>
                </Label>
                {isChecked && (
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {count} selected
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      {visibleOption && (
        <div className="border-t pt-5">
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{visibleOption.label} checklist</legend>
            {visibleOption.items
              .filter((item) => !item.parentId)
              .map((item) => {
                const id = `item-${item.id}`;
                const itemsForOpt = drafts[visibleOption.id] ?? [];
                const isChecked = itemsForOpt.includes(item.id);
                const children = visibleOption.items.filter((c) => c.parentId === item.id);
                return (
                  <div key={item.id} className="space-y-2 rounded-lg border p-3">
                    <Label htmlFor={id} className="flex cursor-pointer items-start gap-3 font-normal leading-snug">
                      <Checkbox
                        id={id}
                        checked={isChecked}
                        onCheckedChange={(c) => toggleItem(visibleOption.id, item.id, c === true)}
                        disabled={!editable}
                        className="mt-0.5 size-5"
                      />
                      <span>{item.label}</span>
                    </Label>
                    {children.length > 0 && isChecked && (
                      <div className="ml-8 space-y-2 border-l pl-3 pt-1">
                        {children.map((sub) => {
                          const subId = `item-${sub.id}`;
                          return (
                            <Label
                              key={sub.id}
                              htmlFor={subId}
                              className="flex cursor-pointer items-center gap-2.5 text-sm font-normal"
                            >
                              <Checkbox
                                id={subId}
                                checked={itemsForOpt.includes(sub.id)}
                                onCheckedChange={(c) => toggleItem(visibleOption.id, sub.id, c === true)}
                                disabled={!editable}
                                className="size-4"
                              />
                              <span>{sub.label}</span>
                            </Label>
                          );
                        })}
                      </div>
                    )}
                    {item.isOther && isChecked && (
                      <div className="ml-8 pt-1">
                        <Input
                          value={otherText[visibleOption.id]}
                          onChange={(e) => updateOtherReason(visibleOption.id, e.target.value)}
                          placeholder="Enter reason..."
                          disabled={!editable}
                          className="h-10"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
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
        {save === "error" && combinedOption && (
          <span role="alert" className="inline-flex flex-wrap items-center gap-2 text-destructive">
            Not saved: {error}
            <Button size="sm" variant="outline" onClick={() => void persist(combinedOption, combinedItems, otherText)}>
              <RotateCcw aria-hidden /> Retry
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}
