import { describe, expect, it } from "vitest";
import { summarizeProgress } from "@/lib/visits/progress";

describe("dashboard counts", () => {
  it("counts distinct schools so repeat visits do not inflate progress", () => {
    const schools = ["a", "b", "c", "d", "a"];
    const progress = [
      { udise: "a", has_started: true, has_submitted: true }, // two submitted visits collapse in the view
      { udise: "b", has_started: true, has_submitted: false },
      { udise: "c", has_started: false, has_submitted: false },
    ];
    expect(summarizeProgress(schools, progress)).toEqual({ total: 4, completed: 1, inProgress: 1, remaining: 2 });
  });
  it("starts at all remaining", () => {
    const schools = Array.from({ length: 91 }, (_, i) => String(i));
    expect(summarizeProgress(schools, [])).toEqual({ total: 91, completed: 0, inProgress: 0, remaining: 91 });
  });
});
