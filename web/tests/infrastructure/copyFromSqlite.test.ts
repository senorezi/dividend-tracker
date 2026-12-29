// The one-time move from dividends.db (removed with SQLite).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DividendStore } from "@/core/application/dividendPorts";
import { copyFromSqlite } from "@/database/copy-from-sqlite.mjs";
import { PgDividendStore } from "@/infrastructure/postgres/PgDividendStore";
import { SqliteDividendStore } from "@/infrastructure/sqlite/SqliteDividendStore";
import { createTestDatabase, type TestDatabase } from "../support/database";
import { div } from "../support/dividends";

const AT = "2026-12-28T12:00:00.123Z";
let db: TestDatabase;
let dir: string;
let file: string;

beforeAll(async () => {
  db = await createTestDatabase();
});
afterAll(() => db.drop());

beforeEach(async () => {
  await db.reset();
  dir = mkdtempSync(path.join(tmpdir(), "dividends-copy-"));
  file = path.join(dir, "dividends.db");
  const sqlite = new SqliteDividendStore(file);
  await sqlite.changing(async (tx) => {
    for (const name of ["Roth IRA", "401k", "Gone"]) await tx.addAccount(name, AT);
    await tx.removeAccount(2);
    await tx.removeAccount(4); // the newest: its number must not come back
    await tx.renameAccount(1, "Joint");
    await tx.saveHolding(1, { ticker: "KO", shares: 12.345678, avgCost: 58.4 }, AT);
    await tx.saveHolding(1, { ticker: "BRK.B", shares: 1, avgCost: 0 }, AT);
    await tx.saveHolding(3, { ticker: "KO", shares: 1 / 3, avgCost: 60 }, AT);
    await tx.saveMarketData({
      tickers: ["KO", "ZZZZQ"],
      dividends: [
        div("KO", "2026-12-01", 0.53),
        { ...div("KO", "2026-12-01", 0.1), distributionType: null, payDate: null, frequency: null },
        { ...div("KO", "2026-12-01", 0.2), distributionType: "special", declarationDate: "2026-11-01" },
      ],
      closes: new Map([["KO", 93.38]]),
      asOf: "2026-12-24",
      fetchedAt: AT,
    });
    await tx.finishRun(await tx.startRun(AT), AT, { tickers: 2, notFound: ["ZZZZQ"], error: null });
    await tx.finishRun(await tx.startRun(AT), AT, { tickers: 2, notFound: [], error: "Massive answered 500" });
    await tx.startRun(AT);
  });
  sqlite.close();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const everything = (store: DividendStore) =>
  store.reading(async (tx) => ({
    accounts: await tx.accounts(),
    prices: await tx.prices(["KO", "ZZZZQ"]),
    dividends: await tx.dividends(["KO"]),
    run: await tx.lastRun(),
  }));

describe("copyFromSqlite", () => {
  it("copies everything: both stores then answer the same", async () => {
    expect(await copyFromSqlite(file, db.client)).toEqual({ accounts: 2, holdings: 3, prices: 2, dividends: 3, refresh_runs: 3 });
    const sqlite = new SqliteDividendStore(file);
    const before = await everything(sqlite);
    sqlite.close();
    expect(await everything(new PgDividendStore(db.pool))).toEqual(before);
    expect(before.accounts.map((a) => a.id)).toEqual([1, 3]);
  });

  it("goes on numbering where the file stopped, past removed accounts", async () => {
    await copyFromSqlite(file, db.client);
    const store = new PgDividendStore(db.pool);
    expect(await store.changing((tx) => tx.addAccount("New", AT))).toBe(5);
    expect(await store.changing((tx) => tx.startRun(AT))).toBe(4);
  });

  it("keeps nothing when a row isn't the same afterwards", async () => {
    await db.client.query(`CREATE FUNCTION spoil() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.shares := NEW.shares + 0.000001; RETURN NEW; END $$;
      CREATE TRIGGER spoil BEFORE INSERT ON holdings FOR EACH ROW WHEN (NEW.account_id = 3) EXECUTE FUNCTION spoil()`);
    try {
      await expect(copyFromSqlite(file, db.client)).rejects.toThrow("holdings: row 3 isn't the same after copying");
    } finally {
      await db.client.query("DROP FUNCTION spoil CASCADE");
    }
    expect((await everything(new PgDividendStore(db.pool))).accounts).toEqual([{ id: 1, name: "Individual Brokerage", holdings: [] }]);
  });

  it("refuses a database that already has data", async () => {
    await copyFromSqlite(file, db.client);
    await expect(copyFromSqlite(file, db.client)).rejects.toThrow(/already has data/);
  });

  it("refuses a missing file, and one the website hasn't brought up to date", async () => {
    await expect(copyFromSqlite(path.join(dir, "nope.db"), db.client)).rejects.toThrow(/no file/);
    const old = new DatabaseSync(path.join(dir, "old.db"));
    old.close();
    await expect(copyFromSqlite(path.join(dir, "old.db"), db.client)).rejects.toThrow(/schema version 0, not 2/);
  });
});
