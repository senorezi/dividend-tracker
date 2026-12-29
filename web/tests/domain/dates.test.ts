import { describe, expect, it } from "vitest";
import { addDays, daysBetween, localDate } from "@/core/domain/dates";

describe("localDate", () => {
  it("uses the given time zone, not UTC", () => {
    // 03:30 UTC on Jan 1 is still Dec 31 in New York.
    expect(localDate(new Date("2026-01-01T03:30:00Z"), "America/New_York")).toBe("2025-12-31");
    expect(localDate(new Date("2026-01-01T05:30:00Z"), "America/New_York")).toBe("2026-01-01");
  });
});

describe("daysBetween", () => {
  it("counts calendar days either way", () => {
    expect(daysBetween("2026-12-31", "2027-01-02")).toBe(2);
    expect(daysBetween("2027-01-02", "2026-12-31")).toBe(2);
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2); // across the switch to daylight saving time
    expect(daysBetween("2026-03-07", "2026-03-07")).toBe(0);
  });
});

describe("addDays", () => {
  it("moves across months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09"); // across the switch to daylight saving time
  });
});
