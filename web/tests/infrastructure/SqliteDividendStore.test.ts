// The Dividend Tracker's own database, dividends.db, on a temporary file.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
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
    expect(store.accounts()).toEqual([{ id: 1, name: "Individual Brokerage" }]);
    expect(store.holdings(1)).toEqual([]);
    expect(store.lastRun()).toBeNull();
    store.saveHolding(1, { ticker: "KO", shares: 10, avgCost: 58.4 }, "2026-12-21T12:00:00Z");
    store.close();
    store = new SqliteDividendStore(file);
    expect(store.holdings(1)).toEqual([{ ticker: "KO", shares: 10, avgCost: 58.4 }]);
  });

  it("saves, updates and removes holdings, sorted by ticker", () => {
    const at = "2026-12-21T12:00:00Z";
    store.saveHolding(1, { ticker: "VZ", shares: 150, avgCost: 39.2 }, at);
    store.saveHolding(1, { ticker: "KO", shares: 10, avgCost: 58.4 }, at);
    store.saveHolding(1, { ticker: "KO", shares: 12.5, avgCost: 60 }, at);
    expect(store.holdings(1)).toEqual([
      { ticker: "KO", shares: 12.5, avgCost: 60 },
      { ticker: "VZ", shares: 150, avgCost: 39.2 },
    ]);
    store.removeHolding(1, "VZ");
    store.removeHolding(1, "NOPE");
    expect(store.holdings(1).map((h) => h.ticker)).toEqual(["KO"]);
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

describe("accounts", () => {
  const at = "2026-12-28T12:00:00Z";
  const ko = { ticker: "KO", shares: 10, avgCost: 58.4 };

  it("adds, renames and lists them in the order they were added", () => {
    expect(store.addAccount("Roth IRA", at)).toBe(2);
    expect(store.addAccount("401k", at)).toBe(3);
    store.renameAccount(2, "Roth");
    expect(store.accounts()).toEqual([
      { id: 1, name: "Individual Brokerage" },
      { id: 2, name: "Roth" },
      { id: 3, name: "401k" },
    ]);
  });

  it("keeps the same ticker apart in two accounts", () => {
    store.addAccount("Roth IRA", at);
    store.saveHolding(1, ko, at);
    store.saveHolding(2, { ...ko, shares: 3 }, at);
    store.saveHolding(2, { ...ko, shares: 4 }, at);
    expect(store.holdings(1)).toEqual([ko]);
    expect(store.holdings(2)).toEqual([{ ...ko, shares: 4 }]);
    store.removeHolding(2, "KO");
    expect(store.holdings(1)).toEqual([ko]);
    expect(store.holdings(2)).toEqual([]);
  });

  it("removes an account with its holdings only, and never reuses its id", () => {
    store.addAccount("Roth IRA", at);
    store.saveHolding(1, ko, at);
    store.saveHolding(2, ko, at);
    store.removeAccount(2);
    expect(store.accounts()).toHaveLength(1);
    expect(store.holdings(1)).toEqual([ko]);
    expect(store.holdings(2)).toEqual([]);
    expect(store.addAccount("Roth IRA", at)).toBe(3);
    expect(store.holdings(3)).toEqual([]);
  });

  it("refuses two accounts with one name, and a holding in an account that isn't there", () => {
    store.addAccount("Roth IRA", at);
    expect(() => store.addAccount("roth ira", at)).toThrow();
    expect(() => store.saveHolding(9, ko, at)).toThrow();
  });
});

describe("a database from before accounts (until 2026-12-28)", () => {
  // The schema the site created then, with made-up rows.
  const OLD = `
    CREATE TABLE holdings (ticker TEXT PRIMARY KEY, shares REAL NOT NULL, avg_cost REAL NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE prices (ticker TEXT PRIMARY KEY, close REAL, as_of TEXT, status TEXT NOT NULL, fetched_at TEXT NOT NULL);
    CREATE TABLE dividends (ticker TEXT NOT NULL, ex_dividend_date TEXT NOT NULL, pay_date TEXT, declaration_date TEXT,
      cash_amount REAL NOT NULL, frequency INTEGER, distribution_type TEXT NOT NULL,
      PRIMARY KEY (ticker, ex_dividend_date, distribution_type));
    CREATE TABLE refresh_runs (id INTEGER PRIMARY KEY, started_at TEXT NOT NULL, finished_at TEXT, tickers INTEGER,
      not_found TEXT, error TEXT);
    INSERT INTO holdings VALUES ('VZ', 150, 39.2, '2026-12-21T12:00:00Z'), ('KO', 12.345678, 58.4, '2026-12-22T12:00:00Z');
    INSERT INTO prices VALUES ('KO', 93.38, '2026-12-18', 'ok', '2026-12-21T12:00:00Z');
    INSERT INTO dividends VALUES ('KO', '2026-12-01', '2027-01-15', NULL, 0.53, 4, 'recurring');
    INSERT INTO refresh_runs VALUES (7, '2026-12-21T12:00:00Z', '2026-12-21T12:00:01Z', 6, '[]', NULL);`;
  let old: string;

  /** Runs SQL on the file directly, as another program would. */
  function raw<T>(work: (db: DatabaseSync) => T): T {
    const db = new DatabaseSync(old);
    try {
      return work(db);
    } finally {
      db.close();
    }
  }

  beforeEach(() => {
    old = path.join(dir, "old.db");
    raw((db) => db.exec(OLD));
  });

  it("moves every holding into Individual Brokerage and keeps everything else", () => {
    const upgraded = new SqliteDividendStore(old);
    expect(upgraded.accounts()).toEqual([{ id: 1, name: "Individual Brokerage" }]);
    expect(upgraded.holdings(1)).toEqual([
      { ticker: "KO", shares: 12.345678, avgCost: 58.4 },
      { ticker: "VZ", shares: 150, avgCost: 39.2 },
    ]);
    expect(upgraded.prices(["KO"])[0].close).toBe(93.38);
    expect(upgraded.dividends(["KO"])).toEqual([div("KO", "2026-12-01", 0.53)]);
    expect(upgraded.lastRun()?.id).toBe(7);
    upgraded.close();
    expect(raw((db) => db.prepare("SELECT updated_at AS at FROM holdings WHERE ticker = 'KO'").get()?.at)).toBe("2026-12-22T12:00:00Z");
  });

  it("upgrades once: opening it again changes nothing", () => {
    let upgraded = new SqliteDividendStore(old);
    upgraded.renameAccount(1, "Joint");
    upgraded.addAccount("Roth IRA", "2026-12-28T12:00:00Z");
    upgraded.close();
    upgraded = new SqliteDividendStore(old);
    expect(upgraded.accounts().map((a) => a.name)).toEqual(["Joint", "Roth IRA"]);
    expect(upgraded.holdings(1)).toHaveLength(2);
    upgraded.close();
  });

  it("is left as it was when the upgrade fails", () => {
    raw((db) => db.exec("CREATE VIEW holdings_new AS SELECT 1 AS x")); // in the upgrade's way
    expect(() => new SqliteDividendStore(old)).toThrow();
    raw((db) => {
      expect(db.prepare("SELECT count(*) AS n FROM holdings").get()?.n).toBe(2);
      expect(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'accounts'").get()?.n).toBe(0);
    });
  });
});
