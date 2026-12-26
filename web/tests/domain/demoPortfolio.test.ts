import { describe, expect, it } from "vitest";
import { DEMO_HOLDINGS } from "@/core/domain/demoPortfolio";
import { normalizeTicker } from "@/core/domain/dividends";

describe("the sample portfolio", () => {
  it("has unique tickers, written as the API expects", () => {
    const tickers = DEMO_HOLDINGS.map((h) => h.ticker);
    expect(new Set(tickers).size).toBe(tickers.length);
    for (const t of tickers) expect(normalizeTicker(t)).toBe(t);
  });

  it("has positive shares and costs", () => {
    for (const h of DEMO_HOLDINGS) {
      expect(h.shares).toBeGreaterThan(0);
      expect(h.avgCost).toBeGreaterThan(0);
    }
  });

  // So the sample shows every state: a monthly payer (O) and one with no dividend (BRK.B).
  it("includes a monthly payer and a stock with no dividend", () => {
    const tickers = DEMO_HOLDINGS.map((h) => h.ticker);
    expect(tickers).toContain("O");
    expect(tickers).toContain("BRK.B");
  });
});
