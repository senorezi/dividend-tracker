// The Dividend Tracker's own database, dividends.db, on a temporary file.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DividendRecord } from "@/core/domain/dividends";
import { SqliteDividendStore } from "@/infrastructure/sqlite/SqliteDividendStore";

let dir: string;
let file: string;
let store: SqliteDividendStore;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "dividends-db-"));
  file = path.join(dir, "dividends.db");
  store = new SqliteDividendStore(file);
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

function div(ticker: string, exDividendDate: string, cashAmount: number): DividendRecord {
  return {
    ticker,
    exDividendDate,
    payDate: "2027-01-15",
    declarationDate: null,
    cashAmount,
    frequency: 4,
    distributionType: "recurring",
  };
}

describe("SqliteDividendStore", () => {
  it("creates its tables on first open, and opens an existing file again", () => {
    expect(store.holdings()).toEqual([]);
    expect(store.lastRun()).toBeNull();
    store.saveHolding({ ticker: "KO", shares: 10, avgCost: 58.4 }, "2026-12-21T12:00:00Z");
    store.close();
    store = new SqliteDividendStore(file);
    expect(store.holdings()).toEqual([{ ticker: "KO", shares: 10, avgCost: 58.4 }]);
  });

  it("saves, updates and removes holdings, sorted by ticker", () => {
    const at = "2026-12-21T12:00:00Z";
    store.saveHolding({ ticker: "VZ", shares: 150, avgCost: 39.2 }, at);
    store.saveHolding({ ticker: "KO", shares: 10, avgCost: 58.4 }, at);
    store.saveHolding({ ticker: "KO", shares: 12.5, avgCost: 60 }, at);
    expect(store.holdings()).toEqual([
      { ticker: "KO", shares: 12.5, avgCost: 60 },
      { ticker: "VZ", shares: 150, avgCost: 39.2 },
    ]);
    store.removeHolding("VZ");
    store.removeHolding("NOPE");
    expect(store.holdings().map((h) => h.ticker)).toEqual(["KO"]);
  });

  it("replaces a fetched ticker's dividends without touching others", () => {
    const fetchedAt = "2026-12-20T12:00:00Z";
    store.saveMarketData({
      tickers: ["KO", "O"],
      dividends: [div("KO", "2026-09-01", 0.51), div("KO", "2026-12-01", 0.53), div("O", "2026-12-31", 0.2745)],
      closes: new Map([["KO", 92], ["O", 58]]),
      asOf: "2026-12-17",
      fetchedAt,
    });
    store.saveMarketData({
      tickers: ["KO"],
      dividends: [div("KO", "2026-12-01", 0.53)],
      closes: new Map([["KO", 93.38]]),
      asOf: "2026-12-18",
      fetchedAt: "2026-12-21T12:00:00Z",
    });
    expect(store.dividends(["KO", "O"]).map((d) => [d.ticker, d.exDividendDate])).toEqual([
      ["KO", "2026-12-01"],
      ["O", "2026-12-31"],
    ]);
    expect(store.dividends(["O"])[0]).toEqual(div("O", "2026-12-31", 0.2745));
    expect(store.prices(["KO", "O"])).toEqual([
      { ticker: "KO", close: 93.38, asOf: "2026-12-18", status: "ok", fetchedAt: "2026-12-21T12:00:00Z" },
      { ticker: "O", close: 58, asOf: "2026-12-17", status: "ok", fetchedAt },
    ]);
  });

  it("marks a ticker without a close as not found, keeping its last known price", () => {
    store.saveMarketData({ tickers: ["KO"], dividends: [], closes: new Map([["KO", 92]]), asOf: "2026-12-17", fetchedAt: "a" });
    store.saveMarketData({ tickers: ["KO", "ZZZZQ"], dividends: [], closes: new Map(), asOf: "2026-12-18", fetchedAt: "b" });
    expect(store.prices(["KO", "ZZZZQ"])).toEqual([
      { ticker: "KO", close: 92, asOf: "2026-12-17", status: "not_found", fetchedAt: "b" },
      { ticker: "ZZZZQ", close: null, asOf: null, status: "not_found", fetchedAt: "b" },
    ]);
  });

  it("returns nothing for no tickers", () => {
    expect(store.prices([])).toEqual([]);
    expect(store.dividends([])).toEqual([]);
  });

  it("records runs: started, then finished with counts or an error", () => {
    const id = store.startRun("2026-12-21T12:00:00Z");
    expect(store.lastRun()).toEqual({
      id,
      startedAt: "2026-12-21T12:00:00Z",
      finishedAt: null,
      tickers: null,
      notFound: [],
      error: null,
    });
    store.finishRun(id, "2026-12-21T12:00:05Z", { tickers: 7, notFound: ["ZZZZQ"], error: null });
    expect(store.lastRun()).toMatchObject({ finishedAt: "2026-12-21T12:00:05Z", tickers: 7, notFound: ["ZZZZQ"] });
    const second = store.startRun("2026-12-22T12:00:00Z");
    store.finishRun(second, "2026-12-22T12:00:01Z", { tickers: 7, notFound: [], error: "Massive answered 500" });
    expect(store.lastRun()).toMatchObject({ id: second, error: "Massive answered 500" });
  });
});
