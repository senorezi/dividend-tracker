import { describe, expect, it } from "vitest";
import {
  combinedHoldings,
  type DividendRecord,
  forecastMonths,
  marketDate,
  nextPayout,
  normalizeAccountName,
  normalizeTicker,
  payoutMonths,
  portfolioRows,
  portfolioTotals,
  type Quote,
  upcomingPayouts,
} from "@/core/domain/dividends";

/** A quarterly recurring dividend; override what a case needs. */
function div(over: Partial<DividendRecord>): DividendRecord {
  return {
    ticker: "KO",
    exDividendDate: "2026-12-01",
    payDate: "2026-12-15",
    declarationDate: "2026-10-16",
    cashAmount: 0.53,
    frequency: 4,
    distributionType: "recurring",
    ...over,
  };
}

describe("nextPayout: announced", () => {
  it("is the earliest pay date on or after today", () => {
    const records = [
      div({ exDividendDate: "2027-03-01", payDate: "2027-04-01", cashAmount: 0.55 }),
      div({ exDividendDate: "2027-01-08", payDate: "2027-02-01", cashAmount: 0.53, declarationDate: "2026-12-03" }),
      div({ exDividendDate: "2026-11-01", payDate: "2026-12-01" }),
    ];
    expect(nextPayout(records, "2026-12-21")).toEqual({
      kind: "announced",
      payDate: "2027-02-01",
      exDate: "2027-01-08",
      perShare: 0.53,
      declaredOn: "2026-12-03",
    });
  });

  it("counts a payment due today", () => {
    const p = nextPayout([div({ exDividendDate: "2026-12-10", payDate: "2026-12-21" })], "2026-12-21");
    expect(p).toMatchObject({ kind: "announced", payDate: "2026-12-21" });
  });

  it("adds a regular and a special dividend paid the same day", () => {
    const records = [
      div({ exDividendDate: "2027-01-08", payDate: "2027-02-01", cashAmount: 0.5 }),
      div({ exDividendDate: "2027-01-08", payDate: "2027-02-01", cashAmount: 1.25, distributionType: "special", frequency: 0 }),
    ];
    expect(nextPayout(records, "2026-12-21")).toMatchObject({ kind: "announced", perShare: 1.75 });
  });

  it("keeps a declared dividend whose pay date isn't known yet, by its ex-dividend date", () => {
    const p = nextPayout([div({ exDividendDate: "2027-01-05", payDate: null, cashAmount: 0.6 })], "2026-12-21");
    expect(p).toEqual({ kind: "announced", payDate: null, exDate: "2027-01-05", perShare: 0.6, declaredOn: "2026-10-16" });
  });

  it("ignores a past pay date", () => {
    // Paid Dec 15; nothing announced since, so the next one is an estimate.
    expect(nextPayout([div({})], "2026-12-21")?.kind).toBe("estimated");
  });
});

describe("nextPayout: estimated", () => {
  it("moves a quarterly payment forward 3 months, with the same amount", () => {
    expect(nextPayout([div({})], "2026-12-21")).toEqual({
      kind: "estimated",
      payDate: "2027-03-15",
      perShare: 0.53,
      basedOn: { payDate: "2026-12-15", exDate: "2026-12-01" },
      lastYear: null,
    });
  });

  it("moves monthly by 1 month, semi-annual by 6 and annual by 12", () => {
    expect(nextPayout([div({ payDate: "2026-12-15", frequency: 12 })], "2026-12-21")?.payDate).toBe("2027-01-15");
    expect(nextPayout([div({ payDate: "2026-12-15", frequency: 2 })], "2026-12-21")?.payDate).toBe("2027-06-15");
    expect(nextPayout([div({ payDate: "2026-12-15", frequency: 1 })], "2026-12-21")?.payDate).toBe("2027-12-15");
  });

  it("moves weekly by 7 days", () => {
    expect(nextPayout([div({ payDate: "2026-12-18", frequency: 52 })], "2026-12-21")?.payDate).toBe("2026-12-25");
  });

  it("moves more than one period when the last payment is older", () => {
    // Monthly, last paid Nov 1: Dec 1 has passed, so Jan 1.
    expect(nextPayout([div({ payDate: "2026-11-01", frequency: 12 })], "2026-12-21")?.payDate).toBe("2027-01-01");
  });

  it("keeps the day of the month without drifting at month ends", () => {
    // Jan 31 monthly: Feb 28, then Mar 31 (not Mar 28).
    expect(nextPayout([div({ payDate: "2027-01-31", frequency: 12 })], "2027-02-01")?.payDate).toBe("2027-02-28");
    expect(nextPayout([div({ payDate: "2027-01-31", frequency: 12 })], "2027-03-01")?.payDate).toBe("2027-03-31");
  });

  it("starts from the latest recurring payment", () => {
    const records = [
      div({ payDate: "2026-09-15", cashAmount: 0.51 }),
      div({ payDate: "2026-12-15", cashAmount: 0.53 }),
      div({ payDate: "2026-12-18", cashAmount: 2, distributionType: "special", frequency: 0 }),
    ];
    expect(nextPayout(records, "2026-12-21")).toMatchObject({ payDate: "2027-03-15", perShare: 0.53 });
  });
});

describe("nextPayout: estimated from last year's date", () => {
  /** KO's real pay dates: four a year, but not every three months. */
  const ko = ["2025-12-15", "2026-04-01", "2026-07-01", "2026-10-01", "2026-12-15"].map((payDate) => div({ payDate }));

  it("takes the day it was paid a year earlier, with the last payment's amount", () => {
    const records = [...ko.slice(0, 4), div({ payDate: "2026-12-15", cashAmount: 0.55 })];
    expect(nextPayout(records, "2026-12-28")).toEqual({
      kind: "estimated",
      payDate: "2027-04-01",
      perShare: 0.55,
      basedOn: { payDate: "2026-12-15", exDate: "2026-12-01" },
      lastYear: "2026-04-01",
    });
  });

  it("does so for each payment after it", () => {
    const next = (today: string) => nextPayout(ko, today)?.payDate;
    expect(next("2027-04-01")).toBe("2027-04-01");
    expect(next("2027-04-02")).toBe("2027-07-01");
    // Less than three months after October's.
    expect(nextPayout(ko.slice(0, 4), "2026-10-02")?.payDate).toBe("2026-12-15");
  });

  it("still expects a payment whose even-interval date has passed", () => {
    expect(nextPayout(ko, "2027-03-20")?.payDate).toBe("2027-04-01");
  });

  it("uses the interval when nothing was paid around then", () => {
    const records = [div({ payDate: "2026-06-15" }), div({ payDate: "2026-12-15" })];
    expect(nextPayout(records, "2026-12-28")).toMatchObject({ payDate: "2027-03-15", lastYear: null });
  });

  it("ignores a special dividend a year earlier", () => {
    const records = [
      div({ payDate: "2026-03-25", distributionType: "special", frequency: 0 }),
      div({ payDate: "2026-12-15" }),
    ];
    expect(nextPayout(records, "2026-12-28")).toMatchObject({ payDate: "2027-03-15", lastYear: null });
  });

  it("never estimates the same day for two monthly payments in a row", () => {
    // Feb 14 is as close to Jan 31 as to Feb 28.
    const records = [div({ payDate: "2026-02-14", frequency: 12 }), div({ payDate: "2026-12-31", frequency: 12 })];
    expect(nextPayout(records, "2027-01-05")?.payDate).toBe("2027-02-14");
    expect(nextPayout(records, "2027-02-15")?.payDate).toBe("2027-02-28");
  });

  it("keeps a weekly payer on its weekday", () => {
    const records = [div({ payDate: "2025-12-26", frequency: 52 }), div({ payDate: "2026-12-18", frequency: 52 })];
    expect(nextPayout(records, "2026-12-21")).toMatchObject({ payDate: "2026-12-25", lastYear: null });
  });

  it("moves a leap day to February 28", () => {
    const records = [div({ payDate: "2028-02-29" }), div({ payDate: "2028-11-30" })];
    expect(nextPayout(records, "2028-12-28")?.payDate).toBe("2029-02-28");
  });
});

describe("nextPayout: none", () => {
  it("is null with no dividends", () => {
    expect(nextPayout([], "2026-12-21")).toBeNull();
  });

  it("is null with only special or irregular dividends", () => {
    const records = [
      div({ distributionType: "special", frequency: 0 }),
      div({ payDate: "2026-06-01", distributionType: "irregular", frequency: 0 }),
    ];
    expect(nextPayout(records, "2026-12-21")).toBeNull();
  });

  it("is null when the last payment is more than two periods ago (probably cut)", () => {
    // Quarterly, last paid May 15: Aug and Nov came and went.
    expect(nextPayout([div({ payDate: "2026-05-15" })], "2026-12-21")).toBeNull();
    // Two periods ago exactly is still estimated.
    expect(nextPayout([div({ payDate: "2026-06-21" })], "2026-12-21")?.payDate).toBe("2026-12-21");
  });
});

describe("marketDate", () => {
  it("is the date in Eastern time", () => {
    // 3:00 AM UTC on Dec 22 is still Dec 21 in New York.
    expect(marketDate(new Date("2026-12-22T03:00:00Z"))).toBe("2026-12-21");
    expect(marketDate(new Date("2026-12-22T06:00:00Z"))).toBe("2026-12-22");
  });
});

describe("portfolioRows", () => {
  const today = "2026-12-21";
  const quotes = new Map<string, Quote>([
    ["KO", { close: 93.38, asOf: "2026-12-18", status: "ok" }],
    ["BRK.B", { close: 576.17, asOf: "2026-12-18", status: "ok" }],
    ["ZZZZQ", { close: null, asOf: null, status: "not_found" }],
  ]);
  const dividends = [div({ ticker: "KO" }), div({ ticker: "O", payDate: "2027-01-15", exDividendDate: "2026-12-31", cashAmount: 0.2745, frequency: 12 })];

  it("values a holding: total, cost, gain/loss in dollars and percent", () => {
    const [ko] = portfolioRows([{ ticker: "KO", shares: 120, avgCost: 58.4 }], quotes, dividends, today);
    expect(ko).toMatchObject({ ticker: "KO", price: 93.38, priceAsOf: "2026-12-18", priceStatus: "ok" });
    expect(ko.value).toBeCloseTo(11205.6);
    expect(ko.cost).toBeCloseTo(7008);
    expect(ko.gain).toBeCloseTo(4197.6);
    expect(ko.gainPct).toBeCloseTo(59.897, 2);
  });

  it("has a loss as a negative gain", () => {
    const [row] = portfolioRows([{ ticker: "KO", shares: 10, avgCost: 100 }], quotes, [], today);
    expect(row.gain).toBeCloseTo(-66.2);
    expect(row.gainPct).toBeCloseTo(-6.62);
  });

  it("gives no percent when the average cost is 0", () => {
    const [row] = portfolioRows([{ ticker: "KO", shares: 10, avgCost: 0 }], quotes, [], today);
    expect(row.gain).toBeCloseTo(933.8);
    expect(row.gainPct).toBeNull();
  });

  it("multiplies the next dividend by the shares, fractional ones too", () => {
    const [ko] = portfolioRows([{ ticker: "KO", shares: 12.5, avgCost: 50 }], quotes, dividends, today);
    expect(ko.next).toMatchObject({ kind: "estimated", payDate: "2027-03-15", perShare: 0.53 });
    expect(ko.payout).toBeCloseTo(6.625);
  });

  it("has no payout for a holding without a dividend", () => {
    const [brk] = portfolioRows([{ ticker: "BRK.B", shares: 10, avgCost: 350 }], quotes, dividends, today);
    expect(brk.next).toBeNull();
    expect(brk.payout).toBeNull();
  });

  it("leaves value and gain empty without a price: never fetched, or not found", () => {
    const rows = portfolioRows(
      [
        { ticker: "O", shares: 200, avgCost: 54.75 },
        { ticker: "ZZZZQ", shares: 1, avgCost: 1 },
      ],
      quotes,
      dividends,
      today,
    );
    expect(rows[0]).toMatchObject({ priceStatus: "pending", price: null, value: null, gain: null, gainPct: null });
    expect(rows[0].payout).toBeCloseTo(54.9);
    expect(rows[1]).toMatchObject({ priceStatus: "not_found", price: null, value: null });
  });

  it("keeps a not-found ticker's last known price", () => {
    const stale = new Map<string, Quote>([["KO", { close: 92, asOf: "2026-12-17", status: "not_found" }]]);
    const [row] = portfolioRows([{ ticker: "KO", shares: 1, avgCost: 90 }], stale, [], today);
    expect(row).toMatchObject({ priceStatus: "not_found", price: 92, value: 92, gain: 2 });
  });
});

describe("portfolioTotals", () => {
  const today = "2026-12-21";
  const quotes = new Map<string, Quote>([
    ["KO", { close: 100, asOf: "2026-12-18", status: "ok" }],
    ["VZ", { close: 40, asOf: "2026-12-18", status: "ok" }],
  ]);
  const dividends = [div({ ticker: "KO" }), div({ ticker: "O", payDate: "2027-01-15", frequency: 12, cashAmount: 0.25 })];

  it("adds value, cost and gain over the holdings with a price, and every next payout", () => {
    const rows = portfolioRows(
      [
        { ticker: "KO", shares: 10, avgCost: 80 },
        { ticker: "VZ", shares: 10, avgCost: 50 },
        { ticker: "O", shares: 100, avgCost: 50 },
      ],
      quotes,
      dividends,
      today,
    );
    const t = portfolioTotals(rows);
    expect(t).toMatchObject({ holdings: 3, priced: 2 });
    expect(t.value).toBeCloseTo(1400);
    expect(t.cost).toBeCloseTo(1300);
    expect(t.gain).toBeCloseTo(100);
    expect(t.gainPct).toBeCloseTo(7.692, 2);
    expect(t.nextPayouts).toBeCloseTo(5.3 + 25);
  });

  it("is all zeros for no holdings", () => {
    expect(portfolioTotals([])).toEqual({
      holdings: 0,
      priced: 0,
      value: 0,
      cost: 0,
      gain: 0,
      gainPct: null,
      nextPayouts: 0,
    });
  });
});

/** Quarterly KO, monthly O and annual X, as known on 2026-12-28. */
const KO = ["2025-12-15", "2026-04-01", "2026-07-01", "2026-10-01", "2026-12-15"].map((payDate) => div({ payDate }));
const O = [
  div({ ticker: "O", payDate: "2026-12-15", cashAmount: 0.27, frequency: 12 }),
  div({ ticker: "O", payDate: "2027-01-15", cashAmount: 0.28, frequency: 12 }),
];
const X = [div({ ticker: "X", payDate: "2026-08-20", cashAmount: 2, frequency: 1 })];

describe("upcomingPayouts", () => {
  const dates = (records: DividendRecord[], today: string, until: string) =>
    upcomingPayouts(records, today, until).map((p) => [p.payDate, p.estimated]);

  it("continues after the last announced payment, with its amount", () => {
    expect(upcomingPayouts(O, "2026-12-28", "2027-03-31")).toEqual([
      { payDate: "2027-01-15", perShare: 0.28, estimated: false },
      { payDate: "2027-02-15", perShare: 0.28, estimated: true },
      { payDate: "2027-03-15", perShare: 0.28, estimated: true },
    ]);
  });

  it("doesn't estimate payments that are announced, however far ahead", () => {
    const records = [...KO, div({ payDate: "2027-04-01" }), div({ payDate: "2027-07-01" })];
    expect(dates(records, "2026-12-28", "2027-12-31")).toEqual([
      ["2027-04-01", false],
      ["2027-07-01", false],
      ["2027-10-01", true],
      ["2027-12-15", true],
    ]);
  });

  it("repeats the same calendar more than a year ahead", () => {
    expect(dates(KO, "2026-12-28", "2028-04-30").at(-1)).toEqual(["2028-04-01", true]);
    // In October, December's payment is known only from the year before last.
    expect(dates(KO.slice(0, 4), "2026-10-20", "2027-12-31")).toEqual([
      ["2026-12-15", true],
      ["2027-04-01", true],
      ["2027-07-01", true],
      ["2027-10-01", true],
      ["2027-12-15", true],
    ]);
  });

  it("adds payments on the same day, and keeps a special one apart from the estimates", () => {
    const special = { distributionType: "special", frequency: 0 };
    const records = [...O, div({ ticker: "O", payDate: "2027-01-15", cashAmount: 1, ...special })];
    const [first, second] = upcomingPayouts(records, "2026-12-28", "2027-02-28");
    expect(first).toEqual({ payDate: "2027-01-15", perShare: 1.28, estimated: false });
    expect(second).toEqual({ payDate: "2027-02-15", perShare: 0.28, estimated: true });
  });

  it("counts today and the last day, and nothing outside them", () => {
    expect(dates(O, "2027-01-15", "2027-02-15")).toEqual([["2027-01-15", false], ["2027-02-15", true]]);
    expect(dates(O, "2027-01-16", "2027-02-14")).toEqual([]);
  });

  it("estimates a payment announced without a pay date", () => {
    const records = [...KO, div({ exDividendDate: "2027-03-12", payDate: null })];
    expect(dates(records, "2026-12-28", "2027-04-30")).toEqual([["2027-04-01", true]]);
  });

  it("is empty for a dividend that was cut, or none", () => {
    expect(dates([div({ payDate: "2026-03-15" })], "2026-12-28", "2027-12-31")).toEqual([]);
    expect(dates([], "2026-12-28", "2027-12-31")).toEqual([]);
  });

  it("starts with the table's next payout", () => {
    for (const records of [KO, O, X, KO.slice(0, 3)]) {
      for (const today of ["2026-12-28", "2027-01-15", "2027-01-16"]) {
        const next = nextPayout(records, today);
        const [first] = upcomingPayouts(records, today, "2028-12-31");
        expect(first?.payDate).toBe(next?.payDate);
        expect(first?.perShare).toBe(next?.perShare);
      }
    }
  });
});

describe("forecastMonths", () => {
  it("is this quarter and the next three while something is still to be paid in it", () => {
    const months = forecastMonths(O, "2027-02-10");
    expect(months).toHaveLength(12);
    expect([months[0], months[11]]).toEqual(["2027-01", "2027-12"]);
    const april = [div({ ticker: "O", payDate: "2027-04-15", frequency: 12 })];
    expect(forecastMonths(april, "2027-05-02")[0]).toBe("2027-04");
    expect(forecastMonths(april, "2027-05-02")[11]).toBe("2028-03");
  });

  it("starts with the next quarter once nothing is left in this one", () => {
    expect(forecastMonths([...KO, ...O], "2026-12-28")[0]).toBe("2027-01");
    // One of several holdings still paying is enough to stay.
    expect(forecastMonths([...KO, div({ ticker: "T", payDate: "2026-12-31" })], "2026-12-28")[0]).toBe("2026-10");
  });

  it("starts with the next quarter without any dividends", () => {
    expect(forecastMonths([], "2026-11-03")[0]).toBe("2027-01");
  });
});

describe("payoutMonths", () => {
  const today = "2026-12-28";
  const dividends = [...KO, ...O, ...X];
  const months = forecastMonths(dividends, today);
  const held = (ticker: string, shares: number) => ({ ticker, shares, avgCost: 1 });
  const paying = (ticker: string) =>
    payoutMonths([held(ticker, 1)], dividends, today, months).filter((m) => m.total > 0).map((m) => m.month.slice(5));

  it("counts a holding in every month it pays", () => {
    expect(paying("O")).toHaveLength(12);
    expect(paying("KO")).toEqual(["04", "07", "10", "12"]);
    expect(paying("X")).toEqual(["08"]);
  });

  it("adds up what's announced and what's estimated, by date then ticker", () => {
    const more = [...dividends, div({ ticker: "A", payDate: "2027-04-15", cashAmount: 1 })];
    const april = payoutMonths([held("O", 100), held("KO", 10), held("A", 5)], more, today, months)[3];
    expect(april.month).toBe("2027-04");
    expect(april.payments.map((p) => [p.payDate, p.ticker, p.amount, p.estimated])).toEqual([
      ["2027-04-01", "KO", 5.3, true],
      ["2027-04-15", "A", 5, false],
      ["2027-04-15", "O", 28, true],
    ]);
    expect(april).toMatchObject({ announced: 5, estimated: 33.3, total: 38.3 });
  });

  it("keeps months without payments", () => {
    const none = { announced: 0, estimated: 0, total: 0, payments: [] };
    expect(payoutMonths([held("KO", 1)], dividends, today, months)[0]).toEqual({ month: "2027-01", ...none });
    expect(payoutMonths([], dividends, today, months)).toEqual(months.map((month) => ({ month, ...none })));
    expect(payoutMonths([held("BRK.B", 1)], dividends, today, months).every((m) => m.total === 0)).toBe(true);
  });

  it("counts only what's still to come this month", () => {
    const now = "2027-01-16";
    const [january, february] = payoutMonths([held("O", 1)], dividends, now, forecastMonths(dividends, now));
    expect(january).toMatchObject({ month: "2027-01", total: 0 });
    expect(february.total).toBe(0.28);
  });

  it("gives the accounts' sum when they're added together", () => {
    const accounts = [
      { id: 1, name: "One", holdings: [held("O", 12.5), held("KO", 3)] },
      { id: 2, name: "Two", holdings: [held("O", 4), held("X", 7)] },
    ];
    const each = accounts.map((a) => payoutMonths(a.holdings, dividends, today, months));
    payoutMonths(combinedHoldings(accounts), dividends, today, months).forEach((m, i) => {
      expect(m.total).toBeCloseTo(each[0][i].total + each[1][i].total);
    });
  });
});

describe("normalizeTicker", () => {
  it("trims and uppercases, keeping a class suffix", () => {
    expect(normalizeTicker("  ko ")).toBe("KO");
    expect(normalizeTicker("brk.b")).toBe("BRK.B");
  });
});

describe("combinedHoldings", () => {
  const account = (id: number, ...holdings: { ticker: string; shares: number; avgCost: number }[]) => ({
    id,
    name: `Account ${id}`,
    holdings,
  });

  it("adds up a ticker's shares and weights its cost by them", () => {
    const all = combinedHoldings([
      account(1, { ticker: "VZ", shares: 5, avgCost: 40 }, { ticker: "KO", shares: 10, avgCost: 50 }),
      account(2, { ticker: "KO", shares: 30, avgCost: 60 }),
      account(3),
    ]);
    expect(all).toEqual([
      { ticker: "KO", shares: 40, avgCost: 57.5 },
      { ticker: "VZ", shares: 5, avgCost: 40 },
    ]);
  });

  it("keeps fractional shares free of floating-point dust", () => {
    const [ko] = combinedHoldings([
      account(1, { ticker: "KO", shares: 0.1, avgCost: 50 }),
      account(2, { ticker: "KO", shares: 0.2, avgCost: 50 }),
    ]);
    expect(ko.shares).toBe(0.3);
    expect(ko.avgCost).toBeCloseTo(50, 9);
  });

  it("gives the same totals as the accounts added together", () => {
    const accounts = [
      account(1, { ticker: "KO", shares: 1000.123456, avgCost: 58.41 }, { ticker: "O", shares: 3, avgCost: 51.3 }),
      account(2, { ticker: "KO", shares: 7.654321, avgCost: 61.257 }),
    ];
    const quotes = new Map<string, Quote>([
      ["KO", { close: 93.38, asOf: "2026-12-18", status: "ok" }],
      ["O", { close: 58.14, asOf: "2026-12-18", status: "ok" }],
    ]);
    const totals = (h: Parameters<typeof portfolioRows>[0]) =>
      portfolioTotals(portfolioRows(h, quotes, [div({ payDate: "2027-01-15" })], "2026-12-21"));
    const each = accounts.map((a) => totals(a.holdings));
    const all = totals(combinedHoldings(accounts));
    for (const key of ["value", "cost", "gain", "nextPayouts"] as const) {
      expect(all[key], key).toBeCloseTo(each[0][key] + each[1][key], 4);
    }
    expect(all.nextPayouts).toBeGreaterThan(0);
  });
});

describe("normalizeAccountName", () => {
  it("trims, and turns runs of spaces into one", () => {
    expect(normalizeAccountName("  Roth \t  IRA ")).toBe("Roth IRA");
    expect(normalizeAccountName("   ")).toBe("");
  });
});
