import { describe, expect, it } from "vitest";
import type { PayoutMonth } from "@/core/domain/dividends";
import { barLabel, columnName, isOver, openMonth, openQuarter, quarterNote, quarters } from "@/lib/payoutMonths";

const TODAY = "2026-12-28";

const month = (key: string, announced = 0, estimated = 0): PayoutMonth => ({
  month: key,
  announced,
  estimated,
  total: announced + estimated,
  payments: [],
});

/** Twelve months from a quarter's first, with the same estimate in each. */
function year(from: string, amounts: Record<string, [number, number]> = {}, each = 10): PayoutMonth[] {
  const [y, m] = from.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const key = `${y + Math.floor((m - 1 + i) / 12)}-${String(((m - 1 + i) % 12) + 1).padStart(2, "0")}`;
    return month(key, ...(amounts[key] ?? [0, each]));
  });
}

describe("quarters", () => {
  it("are Q1 to Q4 of the calendar year", () => {
    const all = quarters(year("2027-01"));
    expect(all.map((q) => [q.label, q.name])).toEqual([
      ["Q1", "January to March 2027"],
      ["Q2", "April to June 2027"],
      ["Q3", "July to September 2027"],
      ["Q4", "October to December 2027"],
    ]);
    expect(all[1].months.map((m) => m.month)).toEqual(["2027-04", "2027-05", "2027-06"]);
  });

  it("say the year for the ones in the next year", () => {
    expect(quarters(year("2027-10")).map((q) => q.label)).toEqual(["Q4", "Q1 2028", "Q2 2028", "Q3 2028"]);
  });
});

describe("openQuarter", () => {
  it("is the one chosen, or the first when it isn't there", () => {
    const all = quarters(year("2027-01"));
    expect(openQuarter(all, "2027-Q3").label).toBe("Q3");
    expect(openQuarter(all, null).label).toBe("Q1");
    expect(openQuarter(all, "2026-Q4").label).toBe("Q1");
  });
});

describe("openMonth", () => {
  const q1 = (amounts: Record<string, [number, number]>) => quarters(year("2027-01", amounts, 0))[0];

  it("is the one chosen while its quarter is open", () => {
    expect(openMonth(q1({ "2027-01": [5, 0] }), "2027-03", TODAY).month).toBe("2027-03");
    expect(openMonth(q1({ "2027-01": [5, 0] }), "2027-04", TODAY).month).toBe("2027-01");
  });

  it("is otherwise the first with a payment", () => {
    expect(openMonth(q1({ "2027-02": [0, 5] }), null, TODAY).month).toBe("2027-02");
  });

  it("is the first that isn't over when none has a payment", () => {
    expect(openMonth(q1({}), null, "2027-02-10").month).toBe("2027-02");
    expect(openMonth(q1({}), "2027-01", "2027-02-10").month).toBe("2027-02");
  });
});

describe("isOver", () => {
  it("is true for months before this one", () => {
    expect(isOver(month("2027-01"), "2027-02-01")).toBe(true);
    expect(isOver(month("2027-02"), "2027-02-28")).toBe(false);
  });
});

describe("barLabel", () => {
  it("is in whole dollars", () => {
    expect(barLabel(156.33, 234)).toBe("$156");
    expect(barLabel(12345.6, 20000)).toBe("$12,346");
    expect(barLabel(0, 234)).toBe("$0");
  });

  it("never calls a payment $0", () => {
    expect(barLabel(0.4, 234)).toBe("<$1");
  });

  it("has cents when every month is under $10", () => {
    expect(barLabel(0.4, 9.5)).toBe("$0.40");
    expect(barLabel(0, 9.5)).toBe("$0");
  });
});

describe("columnName", () => {
  it("says the month, its total and how much is announced", () => {
    expect(columnName(month("2027-03", 24.5, 131.83), TODAY)).toBe(
      "March 2027: $156.33, $24.50 announced and $131.83 estimated",
    );
    expect(columnName(month("2027-01", 78.23), TODAY)).toBe("January 2027: $78.23, announced");
    expect(columnName(month("2027-04", 0, 5), TODAY)).toBe("April 2027: $5.00, estimated");
    expect(columnName(month("2027-05"), TODAY)).toBe("May 2027: nothing expected");
    expect(columnName(month("2027-01"), "2027-02-10")).toBe("January 2027: over");
  });
});

describe("quarterNote", () => {
  const note = (amounts: Record<string, [number, number]>, today = TODAY) =>
    quarterNote(quarters(year("2027-01", amounts, 0))[0], today);

  it("says the months and how much is announced", () => {
    expect(note({ "2027-01": [78.23, 0], "2027-02": [0, 50] })).toBe(
      "January to March 2027. $78.23 is announced; the rest repeats each holding's last payment.",
    );
    expect(note({ "2027-01": [78.23, 0] })).toBe("January to March 2027, all of it announced.");
    expect(note({ "2027-02": [0, 50] })).toBe(
      "January to March 2027. Not announced yet: it repeats each holding's last payment.",
    );
    expect(note({})).toBe("January to March 2027. No dividends expected.");
  });

  it("says it starts today in the quarter we're in", () => {
    expect(note({ "2027-02": [50, 0] }, "2027-02-10")).toBe("From today to the end of March 2027, all of it announced.");
  });
});
