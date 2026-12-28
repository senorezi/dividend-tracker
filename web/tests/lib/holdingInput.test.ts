import { describe, expect, it } from "vitest";
import { checkHolding, HoldingBody, HoldingInput, HoldingQuery } from "@/lib/holdingInput";

const good = { ticker: "ko", shares: "120", avgCost: "58.40" };

describe("HoldingInput: ticker", () => {
  it("uppercases and trims, and allows one dot", () => {
    expect(HoldingInput.parse({ ...good, ticker: " brk.b " }).ticker).toBe("BRK.B");
    expect(HoldingInput.parse({ ...good, ticker: "msft" }).ticker).toBe("MSFT");
    expect(HoldingInput.parse({ ...good, ticker: "ABCDEFGHIJ" }).ticker).toBe("ABCDEFGHIJ");
  });

  it("refuses empty, too long, spaces, symbols and extra dots", () => {
    for (const ticker of ["", "  ", "ABCDEFGHIJK", "A B", "$KO", "BRK..B", "BRK.B.C", ".KO", "KO.", "KO-B"]) {
      expect(HoldingInput.safeParse({ ...good, ticker }).success, ticker).toBe(false);
    }
  });
});

describe("HoldingInput: shares", () => {
  it("accepts fractions up to 6 decimals, as text or a number", () => {
    expect(HoldingInput.parse({ ...good, shares: "0.5" }).shares).toBe(0.5);
    expect(HoldingInput.parse({ ...good, shares: "1,250.123456" }).shares).toBe(1250.123456);
    expect(HoldingInput.parse({ ...good, shares: 3 }).shares).toBe(3);
  });

  it("refuses 0, negative, too many decimals, a billion, empty and words", () => {
    for (const shares of ["0", "-1", "0.1234567", "1000000000", "", "ten", "1e3", -2, 0, Number.NaN]) {
      expect(HoldingInput.safeParse({ ...good, shares }).success, String(shares)).toBe(false);
    }
  });
});

describe("HoldingInput: avg cost", () => {
  it("accepts 0, a dollar sign and commas", () => {
    expect(HoldingInput.parse({ ...good, avgCost: "0" }).avgCost).toBe(0);
    expect(HoldingInput.parse({ ...good, avgCost: "$1,234.56" }).avgCost).toBe(1234.56);
    expect(HoldingInput.parse({ ...good, avgCost: "1000000" }).avgCost).toBe(1_000_000);
  });

  it("refuses negative, over $1,000,000, empty and words", () => {
    for (const avgCost of ["-0.01", "1000000.01", "", "free"]) {
      expect(HoldingInput.safeParse({ ...good, avgCost }).success, avgCost).toBe(false);
    }
  });
});

describe("HoldingBody and HoldingQuery", () => {
  it("say which account, and normalize the ticker", () => {
    expect(HoldingBody.parse({ ...good, accountId: 2 })).toEqual({ accountId: 2, ticker: "KO", shares: 120, avgCost: 58.4 });
    expect(HoldingQuery.parse({ account: "2", ticker: "brk.b" })).toEqual({ account: 2, ticker: "BRK.B" });
  });

  it("refuse a missing account or a bad ticker", () => {
    expect(HoldingBody.safeParse(good).success).toBe(false);
    expect(HoldingQuery.safeParse({ ticker: "KO" }).success).toBe(false);
    expect(HoldingQuery.safeParse({ account: "2", ticker: "A B" }).success).toBe(false);
  });
});

describe("checkHolding", () => {
  it("gives the holding when every field is right", () => {
    expect(checkHolding(good)).toEqual({ ok: true, holding: { ticker: "KO", shares: 120, avgCost: 58.4 } });
  });

  it("gives a message per wrong field, for the form to show next to it", () => {
    const result = checkHolding({ ticker: "A B", shares: "0", avgCost: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["avgCost", "shares", "ticker"]);
    expect(result.errors.ticker).toMatch(/BRK\.B/);
    expect(result.errors.shares).toMatch(/more than 0/);
    expect(result.errors.avgCost).toMatch(/\$1,000,000/);
  });

  it("refuses a ticker already in the list when adding", () => {
    const result = checkHolding({ ...good, ticker: "ko" }, ["KO", "VZ"]);
    expect(result).toEqual({ ok: false, errors: { ticker: "KO is already in this account. Use Edit to change it." } });
  });
});
