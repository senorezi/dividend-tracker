import { describe, expect, it } from "vitest";
import {
  combinedHoldings,
  type DividendRecord,
  marketDate,
  nextPayout,
  normalizeAccountName,
  normalizeTicker,
  payoutPoints,
  portfolioRows,
  portfolioTotals,
  type Quote,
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

describe("payoutPoints", () => {
  const today = "2026-12-21";
  const quotes = new Map<string, Quote>();

  it("has one point per holding with a dated payout, by pay date then ticker", () => {
    const dividends = [
      div({ ticker: "KO" }),
      div({ ticker: "VZ", exDividendDate: "2027-01-08", payDate: "2027-02-01", cashAmount: 0.7075, declarationDate: "2026-12-03" }),
      div({ ticker: "T", exDividendDate: "2027-01-11", payDate: "2027-02-01", cashAmount: 0.2775 }),
      div({ ticker: "X", exDividendDate: "2027-01-05", payDate: null, cashAmount: 1 }),
    ];
    const holdings = ["KO", "VZ", "T", "X", "BRK.B"].map((ticker) => ({ ticker, shares: 100, avgCost: 1 }));
    const points = payoutPoints(portfolioRows(holdings, quotes, dividends, today));
    expect(points.map((p) => [p.ticker, p.payDate])).toEqual([
      ["T", "2027-02-01"],
      ["VZ", "2027-02-01"],
      ["KO", "2027-03-15"],
    ]);
    expect(points[1]).toEqual({
      ticker: "VZ",
      payDate: "2027-02-01",
      exDate: "2027-01-08",
      perShare: 0.7075,
      shares: 100,
      amount: 70.75,
      estimated: false,
      declaredOn: "2026-12-03",
      basedOn: null,
    });
    expect(points[2]).toMatchObject({ estimated: true, exDate: null, declaredOn: null, basedOn: "2026-12-15" });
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
