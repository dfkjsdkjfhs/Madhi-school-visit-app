import { describe, expect, it } from "vitest";
import { completedSteps, parseDbStepError, submissionIssues } from "@/lib/visits/steps";

const visit = { check_in_at: "2026-12-04T04:35:00Z", check_out_at: null, status: "in_progress" as const, vallamai_option: null };

describe("visit steps", () => {
  it("marks steps complete from saved data", () => {
    expect([...completedSteps({ visit: null, photos: [], kobo: [] })]).toEqual([]);
    expect([...completedSteps({ visit, photos: [], kobo: [] })]).toEqual([1]);
    const done = completedSteps({
      visit: { ...visit, vallamai_option: "brte" },
      photos: [{ status: "uploaded" }],
      kobo: [{ id: "k" }],
    });
    expect([...done].sort()).toEqual([1, 2, 3, 4]);
  });

  it("keeps photos incomplete while uploads are pending or failed locally", () => {
    const s = { visit, photos: [{ status: "uploaded" as const }], kobo: [], localPendingUploads: 1 };
    expect(completedSteps(s).has(2)).toBe(false);
    expect(submissionIssues(s).find((i) => i.step === 2)?.message).toMatch(/pending or failed/);
  });

  it("lists the step needing attention", () => {
    const issues = submissionIssues({ visit, photos: [{ status: "pending" }], kobo: [] });
    expect(issues.map((i) => i.step)).toEqual([2, 3, 4, 5]);
    expect(submissionIssues({
      visit: { ...visit, check_out_at: "2026-12-04T06:00:00Z", vallamai_option: "teachers" },
      photos: [{ status: "uploaded" }],
      kobo: [{ id: "k" }],
    })).toEqual([]);
  });

  it("maps database guard errors to a step", () => {
    expect(parseDbStepError("step:3 Classroom visit responses not received yet")).toEqual({
      step: 3, message: "Classroom visit responses not received yet",
    });
    expect(parseDbStepError("something else")).toBeNull();
  });
});
