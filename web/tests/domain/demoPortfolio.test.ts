import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS } from "@/core/domain/demoPortfolio";
import { normalizeTicker } from "@/core/domain/dividends";

const tickersOf = (i: number) => DEMO_ACCOUNTS[i].holdings.map((h) => h.ticker);

describe("the sample portfolio", () => {
  it("has two named accounts, so a visitor sees the tabs", () => {
    expect(DEMO_ACCOUNTS.map((a) => a.name)).toEqual(["Individual Brokerage", "Roth IRA"]);
    expect(new Set(DEMO_ACCOUNTS.map((a) => a.id)).size).toBe(2);
  });

  it("has unique tickers in each account, written as the API expects", () => {
    for (const i of [0, 1]) {
      expect(new Set(tickersOf(i)).size).toBe(tickersOf(i).length);
      for (const t of tickersOf(i)) expect(normalizeTicker(t)).toBe(t);
    }
  });

  it("has positive shares and costs", () => {
    for (const h of DEMO_ACCOUNTS.flatMap((a) => a.holdings)) {
      expect(h.shares).toBeGreaterThan(0);
      expect(h.avgCost).toBeGreaterThan(0);
    }
  });

  // So the first tab shows every state: a monthly payer (O) and one with no dividend (BRK.B).
  it("opens on a monthly payer and a stock with no dividend", () => {
    expect(tickersOf(0)).toContain("O");
    expect(tickersOf(0)).toContain("BRK.B");
  });

  it("adds no ticker of its own in the second account, so its prices are already fetched", () => {
    for (const t of tickersOf(1)) expect(tickersOf(0)).toContain(t);
  });
});
