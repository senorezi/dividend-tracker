import { describe, expect, it } from "vitest";
import type { NextPayout, PortfolioRow } from "@/core/domain/dividends";
import { firstHoldingDirection, sortHoldings } from "@/lib/holdingsTable";

function row(ticker: string, over: Partial<PortfolioRow> = {}): PortfolioRow {
  return {
    ticker,
    shares: 10,
    avgCost: 50,
    price: 60,
    priceAsOf: "2026-12-18",
    priceStatus: "ok",
    value: 600,
    cost: 500,
    gain: 100,
    gainPct: 20,
    next: null,
    payout: null,
    ...over,
  };
}

const announced = (payDate: string | null, exDate = "2027-01-01"): NextPayout => ({
  kind: "announced",
  payDate,
  exDate,
  perShare: 1,
  declaredOn: null,
});

describe("sortHoldings", () => {
  const rows = [
    row("VZ", { next: announced("2027-02-01"), payout: 70, gain: -10, value: 400 }),
    row("BRK.B", { value: 5000, gain: 1500 }),
    row("O", { next: announced("2027-01-15"), payout: 55, gain: 50, value: 1100 }),
    row("X", { next: announced(null, "2027-01-05"), payout: 10, price: null, value: null, gain: null }),
  ];

  it("sorts by next payout, soonest first, with no dividend last", () => {
    expect(sortHoldings(rows, "nextPayout", "ascending").map((r) => r.ticker)).toEqual(["X", "O", "VZ", "BRK.B"]);
    expect(sortHoldings(rows, "nextPayout", "descending").map((r) => r.ticker)).toEqual(["VZ", "O", "X", "BRK.B"]);
  });

  it("sorts numbers, with missing values last either way", () => {
    expect(sortHoldings(rows, "gain", "descending").map((r) => r.ticker)).toEqual(["BRK.B", "O", "VZ", "X"]);
    expect(sortHoldings(rows, "gain", "ascending").map((r) => r.ticker)).toEqual(["VZ", "O", "BRK.B", "X"]);
    expect(sortHoldings(rows, "payout", "descending").map((r) => r.ticker)).toEqual(["VZ", "O", "X", "BRK.B"]);
  });

  it("sorts tickers A to Z, and breaks ties by ticker", () => {
    expect(sortHoldings(rows, "ticker", "ascending").map((r) => r.ticker)).toEqual(["BRK.B", "O", "VZ", "X"]);
    expect(sortHoldings(rows, "shares", "descending").map((r) => r.ticker)).toEqual(["BRK.B", "O", "VZ", "X"]);
  });

  it("doesn't change the rows it's given", () => {
    const copy = [...rows];
    sortHoldings(rows, "ticker", "ascending");
    expect(rows).toEqual(copy);
  });
});

describe("firstHoldingDirection", () => {
  it("is A to Z for tickers, soonest for payouts, biggest first for numbers", () => {
    expect(firstHoldingDirection("ticker")).toBe("ascending");
    expect(firstHoldingDirection("nextPayout")).toBe("ascending");
    expect(firstHoldingDirection("value")).toBe("descending");
  });
});
