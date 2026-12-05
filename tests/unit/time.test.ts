import { describe, expect, it } from "vitest";
import { durationMs, formatDuration, formatIST, formatISTTime, istDate } from "@/lib/visits/time";

describe("IST display", () => {
  it("shows UTC timestamps in Asia/Kolkata", () => {
    // 04:35 UTC = 10:05 IST
    expect(formatIST("2026-12-04T04:35:00Z")).toBe("4 Dec 2026, 10:05 am IST");
    expect(formatISTTime("2026-12-04T04:35:00Z")).toBe("10:05 am IST");
  });
  it("uses the India date for file names across midnight UTC", () => {
    expect(istDate("2026-12-04T20:00:00Z")).toBe("2026-12-05");
  });
  it("computes elapsed time from saved check-in and check-out", () => {
    const ms = durationMs("2026-12-04T04:35:00Z", "2026-12-04T06:20:59Z");
    expect(formatDuration(ms)).toBe("1 h 45 min");
    expect(formatDuration(durationMs("2026-12-04T04:35:00Z", "2026-12-04T05:17:00Z"))).toBe("42 min");
    expect(formatDuration(durationMs("2026-12-04T04:35:00Z", null))).toBe("—");
    expect(durationMs("2026-12-04T05:00:00Z", "2026-12-04T04:00:00Z")).toBeNull();
  });
});
