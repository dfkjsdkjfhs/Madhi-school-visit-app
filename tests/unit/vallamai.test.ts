import { describe, expect, it } from "vitest";
import { VALLAMAI, validateVallamaiSelection } from "@/config/vallamai";

describe("Vallamai lists", () => {
  it("have stable, unique item IDs across both options", () => {
    const ids = VALLAMAI.options.flatMap((o) => o.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(VALLAMAI.approved).toBe(true);
    expect(VALLAMAI.options.map((o) => o.label)).toEqual(["BRTE Vallamai", "Teachers Vallamai"]);
  });
  it("accepts only items of the chosen option, in configured order", () => {
    const r = validateVallamaiSelection("teachers", [
      "teachers.thulir_book_usages",
      "teachers.assessment_all_students",
      "teachers.assessment_all_students",
    ]);
    expect(r).toMatchObject({
      ok: true,
      itemIds: ["teachers.assessment_all_students", "teachers.thulir_book_usages"],
    });
    const bad = validateVallamaiSelection("teachers", ["brte.pre_observation_discuss"]);
    expect(bad.ok).toBe(false);
    expect(validateVallamaiSelection("other", []).ok).toBe(false);
  });
});
