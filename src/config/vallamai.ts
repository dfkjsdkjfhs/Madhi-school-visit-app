import type { VallamaiOptionId } from "@/lib/types";

export type VallamaiItem = { id: string; label: string };
export type VallamaiOption = { id: "brte" | "teachers"; label: string; items: VallamaiItem[] };
export type VallamaiConfig = {
  /** Stored with each visit so reports show which list was used. */
  version: string;
  /** false while these are development fixtures. Set true for Foundation-approved copy. */
  approved: boolean;
  options: VallamaiOption[];
};

/**
 * Foundation-approved BRTE Vallamai and Teachers Vallamai checklists.
 * Keep item IDs stable once visits reference them.
 */
export const VALLAMAI: VallamaiConfig = {
  version: "1",
  approved: true,
  options: [
    {
      id: "brte",
      label: "BRTE Vallamai",
      items: [
        { id: "brte.pre_observation_discuss", label: "Pre observation discuss" },
        { id: "brte.classroom_observation", label: "Classroom observation" },
        { id: "brte.post_observation_discuss", label: "Post observation discuss" },
        { id: "brte.sharing_feedback_teacher", label: "Sharing the feedback with teacher" },
        { id: "brte.on_spot_assessment", label: "On spot assessment" },
      ],
    },
    {
      id: "teachers",
      label: "Teachers Vallamai",
      items: [
        { id: "teachers.assessment_all_students", label: "Assessment done for all students 1, 2 and 3" },
        { id: "teachers.analysis_student_performance", label: "Analysis student performance" },
        { id: "teachers.thulir_book_usages", label: "Thulir book usages" },
        { id: "teachers.super_drills_usages", label: "Super drills usages" },
      ],
    },
  ],
};

export function getVallamaiOption(id: string | null | undefined, config = VALLAMAI) {
  if (id === "both") {
    return {
      id: "both" as const,
      label: config.options.map((o) => o.label).join(" & "),
      items: config.options.flatMap((o) => o.items),
    };
  }
  return config.options.find((o) => o.id === id) ?? null;
}

/**
 * Validates a selection against the configured list (single option or both).
 */
export function validateVallamaiSelection(
  optionId: string,
  itemIds: string[],
  config = VALLAMAI,
): { ok: true; option: { id: VallamaiOptionId; label: string; items: VallamaiItem[] }; itemIds: string[] } | { ok: false; error: string } {
  const option = getVallamaiOption(optionId, config);
  if (!option) return { ok: false, error: "Unknown Vallamai option" };
  const allowed = new Set(option.items.map((i) => i.id));
  const unique = [...new Set(itemIds)];
  const bad = unique.filter((id) => !allowed.has(id));
  if (bad.length) return { ok: false, error: `Items not in ${option.label}: ${bad.join(", ")}` };
  // keep configured order
  return { ok: true, option, itemIds: option.items.map((i) => i.id).filter((id) => unique.includes(id)) };
}
