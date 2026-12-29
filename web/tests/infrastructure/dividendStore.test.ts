// What any DividendStore must do, whichever database is behind it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DividendStore, MarketDataUpdate } from "@/core/application/dividendPorts";
import type { Holding } from "@/core/domain/dividends";
import { PgDividendStore } from "@/infrastructure/postgres/PgDividendStore";
import { SqliteDividendStore } from "@/infrastructure/sqlite/SqliteDividendStore";
import { createTestDatabase, type TestDatabase } from "../support/database";
import { div } from "../support/dividends";

type Opened = { store: DividendStore; close: () => Promise<void> };

/** One for the whole file: making a database takes far longer than emptying it. */
let postgres: TestDatabase | undefined;
afterAll(() => postgres?.drop());

const DATABASES: [string, () => Promise<Opened>][] = [
  [
    "SQLite",
    async () => {
      const dir = mkdtempSync(path.join(tmpdir(), "dividends-db-"));
      const store = new SqliteDividendStore(path.join(dir, "dividends.db"));
      return {
        store,
        close: async () => {
          store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
  [
    "Postgres",
    async () => {
      postgres ??= await createTestDatabase();
      await postgres.reset();
      return { store: new PgDividendStore(postgres.pool), close: async () => {} };
    },
  ],
];

const AT = "2026-12-28T12:00:00.000Z";
const LATER = "2026-12-29T12:00:00.123Z";
const KO: Holding = { ticker: "KO", shares: 10, avgCost: 58.4 };

describe.each(DATABASES)("a DividendStore on %s", (_name, open) => {
  let opened: Opened;
  let store: DividendStore;
  beforeEach(async () => {
    opened = await open();
    store = opened.store;
  });
  afterEach(() => opened.close());

  const accounts = () => store.reading((db) => db.accounts());
  const add = (name: string) => store.changing((db) => db.addAccount(name, AT));
  const hold = (account: number, h: Holding) => store.changing((db) => db.saveHolding(account, h, AT));
  const fetched = (update: Partial<MarketDataUpdate>) =>
    store.changing((db) =>
      db.saveMarketData({ tickers: [], dividends: [], closes: new Map(), asOf: "2026-12-18", fetchedAt: AT, ...update }),
    );

  it("starts with one empty account and no fetch", async () => {
    expect(await accounts()).toEqual([{ id: 1, name: "Individual Brokerage", holdings: [] }]);
    expect(await store.reading((db) => db.lastRun())).toBeNull();
  });

  describe("accounts and holdings", () => {
    it("are added, renamed and listed in the order they were added", async () => {
      expect(await add("Roth IRA")).toBe(2);
      expect(await add("401k")).toBe(3);
      await store.changing((db) => db.renameAccount(2, "Roth"));
      expect((await accounts()).map((a) => [a.id, a.name])).toEqual([[1, "Individual Brokerage"], [2, "Roth"], [3, "401k"]]);
    });

    it("are saved, updated and removed, sorted by ticker", async () => {
      await hold(1, { ticker: "VZ", shares: 150, avgCost: 39.2 });
      await hold(1, KO);
      await hold(1, { ticker: "KO", shares: 12.345678, avgCost: 0 });
      expect((await accounts())[0].holdings).toEqual([
        { ticker: "KO", shares: 12.345678, avgCost: 0 },
        { ticker: "VZ", shares: 150, avgCost: 39.2 },
      ]);
      await store.changing(async (db) => {
        await db.removeHolding(1, "VZ");
        await db.removeHolding(1, "NOPE");
      });
      expect((await accounts())[0].holdings.map((h) => h.ticker)).toEqual(["KO"]);
    });

    it("keep the same ticker apart in two accounts", async () => {
      await add("Roth IRA");
      await hold(1, KO);
      await hold(2, { ...KO, shares: 3 });
      await hold(2, { ...KO, shares: 4 });
      expect((await accounts()).map((a) => a.holdings)).toEqual([[KO], [{ ...KO, shares: 4 }]]);
      await store.changing((db) => db.removeHolding(2, "KO"));
      expect((await accounts()).map((a) => a.holdings)).toEqual([[KO], []]);
    });

    it("go together when an account is removed, and its number is never used again", async () => {
      await add("Roth IRA");
      await hold(1, KO);
      await hold(2, KO);
      await store.changing((db) => db.removeAccount(2));
      expect(await accounts()).toEqual([{ id: 1, name: "Individual Brokerage", holdings: [KO] }]);
      expect(await add("Roth IRA")).toBe(3);
      expect((await accounts())[1].holdings).toEqual([]);
    });

    it("refuse two accounts with one name, and a holding in an account that isn't there", async () => {
      await add("Roth IRA");
      await expect(add("roth ira")).rejects.toThrow();
      await expect(hold(9, KO)).rejects.toThrow();
      expect(await accounts()).toHaveLength(2);
    });
  });

  describe("market data", () => {
    it("replaces a fetched ticker's dividends without touching others", async () => {
      await fetched({
        tickers: ["KO", "O"],
        dividends: [div("KO", "2026-09-01", 0.51), div("KO", "2026-12-01", 0.53), div("O", "2026-12-31", 0.2745)],
        closes: new Map([["KO", 92], ["O", 58]]),
        asOf: "2026-12-17",
      });
      await fetched({ tickers: ["KO"], dividends: [div("KO", "2026-12-01", 0.53)], closes: new Map([["KO", 93.38]]), fetchedAt: LATER });
      await store.reading(async (db) => {
        expect(await db.dividends(["KO", "O"])).toEqual([div("KO", "2026-12-01", 0.53), div("O", "2026-12-31", 0.2745)]);
        expect(await db.prices(["O", "KO"])).toEqual([
          { ticker: "KO", close: 93.38, asOf: "2026-12-18", status: "ok", fetchedAt: LATER },
          { ticker: "O", close: 58, asOf: "2026-12-17", status: "ok", fetchedAt: AT },
        ]);
      });
    });

    it("keeps a dividend's missing dates, frequency and type missing", async () => {
      const bare = { ...div("KO", "2026-12-01", 0.53), payDate: null, frequency: null, distributionType: null };
      const full = { ...div("KO", "2026-12-02", 0.1), declarationDate: "2026-11-02", frequency: 0, distributionType: "special" };
      await fetched({ tickers: ["KO"], dividends: [bare, full] });
      expect(await store.reading((db) => db.dividends(["KO"]))).toEqual([bare, full]);
    });

    it("keeps the last of two reports of the same dividend", async () => {
      const unknown = { ...div("KO", "2026-12-01", 0.1), distributionType: null };
      await fetched({
        tickers: ["KO"],
        dividends: [div("KO", "2026-12-01", 0.5), unknown, div("KO", "2026-12-01", 0.53), { ...unknown, cashAmount: 0.2 }],
      });
      const amounts = (await store.reading((db) => db.dividends(["KO"]))).map((d) => d.cashAmount);
      expect(amounts.sort()).toEqual([0.2, 0.53]);
    });

    it("marks a ticker without a close as not found, keeping its last known price", async () => {
      await fetched({ tickers: ["KO"], closes: new Map([["KO", 92]]), asOf: "2026-12-17" });
      await fetched({ tickers: ["KO", "ZZZZQ"], fetchedAt: LATER });
      expect(await store.reading((db) => db.prices(["KO", "ZZZZQ"]))).toEqual([
        { ticker: "KO", close: 92, asOf: "2026-12-17", status: "not_found", fetchedAt: LATER },
        { ticker: "ZZZZQ", close: null, asOf: null, status: "not_found", fetchedAt: LATER },
      ]);
    });

    it("has nothing for no tickers", async () => {
      await store.reading(async (db) => {
        expect(await db.prices([])).toEqual([]);
        expect(await db.dividends([])).toEqual([]);
      });
    });

    it("records each fetch: started, then finished with counts or an error", async () => {
      const last = () => store.reading((db) => db.lastRun());
      const id = await store.changing((db) => db.startRun(AT));
      expect(await last()).toEqual({ id, startedAt: AT, finishedAt: null, tickers: null, notFound: [], error: null });
      await store.changing((db) => db.finishRun(id, LATER, { tickers: 7, notFound: ["ZZZZQ", "A.B"], error: null }));
      expect(await last()).toEqual({ id, startedAt: AT, finishedAt: LATER, tickers: 7, notFound: ["ZZZZQ", "A.B"], error: null });
      const second = await store.changing((db) => db.startRun(LATER));
      await store.changing((db) => db.finishRun(second, LATER, { tickers: 7, notFound: [], error: "Massive answered 500" }));
      expect(await last()).toMatchObject({ id: second, notFound: [], error: "Massive answered 500" });
    });
  });

  describe("changes", () => {
    it("leave nothing behind when they fail", async () => {
      await hold(1, KO);
      const failing = store.changing(async (db) => {
        await db.addAccount("Roth IRA", AT);
        await db.removeHolding(1, "KO");
        throw new Error("no");
      });
      await expect(failing).rejects.toThrow("no");
      expect(await accounts()).toEqual([{ id: 1, name: "Individual Brokerage", holdings: [KO] }]);
    });

    it("wait for the one before, so a rule can look and then write", async () => {
      // The first change stops between its look and its write; the second starts meanwhile.
      let looked = () => {};
      const hasLooked = new Promise<void>((resolve) => (looked = resolve));
      let go = () => {};
      const mayGo = new Promise<void>((resolve) => (go = resolve));
      const addUpTo2 = (name: string, pause?: () => Promise<void>) =>
        store.changing(async (db) => {
          const count = (await db.accounts()).length;
          await pause?.();
          if (count < 2) await db.addAccount(name, AT);
        });
      const first = addUpTo2("One", () => (looked(), mayGo));
      await hasLooked;
      const second = addUpTo2("Two");
      // If the second could get in, it would finish now. Long enough to open a connection too.
      await Promise.race([second, new Promise((resolve) => setTimeout(resolve, 500))]);
      go();
      await Promise.all([first, second]);
      expect((await accounts()).map((a) => a.name)).toEqual(["Individual Brokerage", "One"]);
    });

    it("aren't seen by a reader until they're kept", async () => {
      let go = () => {};
      const mayGo = new Promise<void>((resolve) => (go = resolve));
      const change = store.changing(async (db) => {
        await db.addAccount("Roth IRA", AT);
        await mayGo;
        await db.saveHolding(2, KO, AT);
      });
      const read = accounts();
      setTimeout(go, 50);
      // Before all of it or after all of it, never the account without its holding.
      expect([[], [KO]]).toContainEqual((await read)[1]?.holdings ?? []);
      expect((await read).length === 1 || (await read)[1].holdings.length === 1).toBe(true);
      await change;
      expect((await accounts())[1].holdings).toEqual([KO]);
    });
  });
});
