// What only the SQLite file does: creating its tables, and upgrading an older file. What
// any store must do is in dividendStore.test.ts.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDividendStore } from "@/infrastructure/sqlite/SqliteDividendStore";
import { div } from "../support/dividends";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "dividends-db-"));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("opens an existing file again, with what was saved", async () => {
  const file = path.join(dir, "dividends.db");
  let store = new SqliteDividendStore(file);
  await store.changing((db) => db.saveHolding(1, { ticker: "KO", shares: 10, avgCost: 58.4 }, "2026-12-21T12:00:00Z"));
  store.close();
  store = new SqliteDividendStore(file);
  expect((await store.reading((db) => db.accounts()))[0].holdings).toEqual([{ ticker: "KO", shares: 10, avgCost: 58.4 }]);
  store.close();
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

  it("moves every holding into Individual Brokerage and keeps everything else", async () => {
    const upgraded = new SqliteDividendStore(old);
    await upgraded.reading(async (db) => {
      expect(await db.accounts()).toEqual([
        {
          id: 1,
          name: "Individual Brokerage",
          holdings: [
            { ticker: "KO", shares: 12.345678, avgCost: 58.4 },
            { ticker: "VZ", shares: 150, avgCost: 39.2 },
          ],
        },
      ]);
      expect((await db.prices(["KO"]))[0].close).toBe(93.38);
      expect(await db.dividends(["KO"])).toEqual([div("KO", "2026-12-01", 0.53)]);
      expect((await db.lastRun())?.id).toBe(7);
    });
    upgraded.close();
    expect(raw((db) => db.prepare("SELECT updated_at AS at FROM holdings WHERE ticker = 'KO'").get()?.at)).toBe("2026-12-22T12:00:00Z");
  });

  it("upgrades once: opening it again changes nothing", async () => {
    let upgraded = new SqliteDividendStore(old);
    await upgraded.changing(async (db) => {
      await db.renameAccount(1, "Joint");
      await db.addAccount("Roth IRA", "2026-12-28T12:00:00Z");
    });
    upgraded.close();
    upgraded = new SqliteDividendStore(old);
    const accounts = await upgraded.reading((db) => db.accounts());
    expect(accounts.map((a) => [a.name, a.holdings.length])).toEqual([["Joint", 2], ["Roth IRA", 0]]);
    upgraded.close();
  });

  it("is left as it was when the upgrade fails", async () => {
    raw((db) => db.exec("CREATE VIEW holdings_new AS SELECT 1 AS x")); // in the upgrade's way
    expect(() => new SqliteDividendStore(old)).toThrow();
    raw((db) => {
      expect(db.prepare("SELECT count(*) AS n FROM holdings").get()?.n).toBe(2);
      expect(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'accounts'").get()?.n).toBe(0);
    });
  });
});
