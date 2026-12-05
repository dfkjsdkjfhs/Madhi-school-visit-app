import type { VallamaiOptionId } from "@/lib/types";

export type VallamaiItem = { id: string; label: string };
export type VallamaiOption = { id: VallamaiOptionId; label: string; items: VallamaiItem[] };
export type VallamaiConfig = {
  /** Stored with each visit so reports show which list was used. */
  version: string;
  /** false while these are development fixtures. Set true for Foundation-approved copy. */
  approved: boolean;
  options: VallamaiOption[];
};

/**
 * DEVELOPMENT FIXTURES — not Foundation copy.
 * Replace the labels with the Foundation-approved BRTE Vallamai and Teachers
 * Vallamai lists, keep item IDs stable once visits reference them, bump
 * `version`, and set `approved: true`.
 */
export const VALLAMAI: VallamaiConfig = {
  version: "dev-fixture-1",
  approved: false,
  options: [
    {
      id: "brte",
      label: "BRTE Vallamai",
      items: [
        { id: "brte.dev.01", label: "[Fixture] BRTE item 1" },
        { id: "brte.dev.02", label: "[Fixture] BRTE item 2" },
        { id: "brte.dev.03", label: "[Fixture] BRTE item 3" },
        { id: "brte.dev.04", label: "[Fixture] BRTE item 4" },
      ],
    },
    {
      id: "teachers",
      label: "Teachers Vallamai",
      items: [
        { id: "teachers.dev.01", label: "[Fixture] Teachers item 1" },
        { id: "teachers.dev.02", label: "[Fixture] Teachers item 2" },
        { id: "teachers.dev.03", label: "[Fixture] Teachers item 3" },
        { id: "teachers.dev.04", label: "[Fixture] Teachers item 4" },
        { id: "teachers.dev.05", label: "[Fixture] Teachers item 5" },
      ],
    },
  ],
};

export function getVallamaiOption(id: string | null | undefined, config = VALLAMAI) {
  return config.options.find((o) => o.id === id) ?? null;
}

/**
 * Validates a selection against the configured list. Items from another option
 * are rejected, so only the final choice's selections are ever saved.
 */
export function validateVallamaiSelection(
  optionId: string,
  itemIds: string[],
  config = VALLAMAI,
): { ok: true; option: VallamaiOption; itemIds: string[] } | { ok: false; error: string } {
  const option = getVallamaiOption(optionId, config);
  if (!option) return { ok: false, error: "Unknown Vallamai option" };
  const allowed = new Set(option.items.map((i) => i.id));
  const unique = [...new Set(itemIds)];
  const bad = unique.filter((id) => !allowed.has(id));
  if (bad.length) return { ok: false, error: `Items not in ${option.label}: ${bad.join(", ")}` };
  // keep configured order
  return { ok: true, option, itemIds: option.items.map((i) => i.id).filter((id) => unique.includes(id)) };
}
