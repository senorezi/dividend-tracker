import { describe, expect, it } from "vitest";
import { formatDayIn, formatMoney, formatMonth, formatPerShare, formatShares, formatSignedMoney, formatSignedPercent, shortMonth } from "@/lib/format";

describe("months", () => {
  it("writes a month in full with its year, or in three letters", () => {
    expect(formatMonth("2027-01")).toBe("January 2027");
    expect(shortMonth("2027-12")).toBe("Dec");
  });
});

// The numbers on the page. Minus signs are real minus signs (−), not hyphens.
describe("money formats", () => {
  it("writes dollars with cents, always", () => {
    expect(formatMoney(1234.5)).toBe("$1,234.50");
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(6.625)).toBe("$6.63");
    expect(formatMoney(-35.1)).toBe("−$35.10");
  });

  it("writes a gain or loss with its sign", () => {
    expect(formatSignedMoney(120.4)).toBe("+$120.40");
    expect(formatSignedMoney(-35.1)).toBe("−$35.10");
    expect(formatSignedMoney(0)).toBe("$0.00");
    // Rounds to a cent before choosing the sign: no "−$0.00".
    expect(formatSignedMoney(-0.004)).toBe("$0.00");
  });

  it("writes a percent change with one decimal and its sign", () => {
    expect(formatSignedPercent(8.06)).toBe("+8.1%");
    expect(formatSignedPercent(-2)).toBe("−2.0%");
    expect(formatSignedPercent(0.01)).toBe("0.0%");
    expect(formatSignedPercent(1234.5)).toBe("+1,234.5%");
  });

  it("writes a dividend per share with up to 4 decimals", () => {
    expect(formatPerShare(0.2745)).toBe("$0.2745");
    expect(formatPerShare(0.53)).toBe("$0.53");
    expect(formatPerShare(1.5)).toBe("$1.50");
  });

  it("writes shares as typed, up to 6 decimals", () => {
    expect(formatShares(120)).toBe("120");
    expect(formatShares(1500)).toBe("1,500");
    expect(formatShares(12.5)).toBe("12.5");
    expect(formatShares(0.123456)).toBe("0.123456");
  });
});

describe("formatDayIn", () => {
  it("leaves the year out when it's the given one", () => {
    expect(formatDayIn("2026-12-18", "2026")).toBe("Dec 18");
    expect(formatDayIn("2027-01-15", "2026")).toBe("Jan 15, 2027");
  });
});
