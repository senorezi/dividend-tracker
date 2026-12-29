// What only Postgres does. What any store must do is in dividendStore.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkedAddress } from "@/database/address.mjs";
import { PgDividendStore } from "@/infrastructure/postgres/PgDividendStore";
import { openPool } from "@/infrastructure/postgres/pool";
import { createTestDatabase, onServer, type TestDatabase } from "../support/database";
import { div } from "../support/dividends";

const AT = "2026-12-28T12:00:00.000Z";
let db: TestDatabase;
let store: PgDividendStore;

beforeAll(async () => {
  db = await createTestDatabase();
  store = new PgDividendStore(db.pool);
});
beforeEach(() => db.reset());
afterAll(() => db.drop());

/** A gate: `opened` resolves once `open` is called. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open: () => open(), opened };
}

describe("PgDividendStore", () => {
  it("keeps every number exactly, however many decimals", async () => {
    const numbers = [0.1, 1 / 3, 12.345678, 0.000001, 1e-7, 999999.999999, 123456789.123456];
    await store.changing(async (tx) => {
      for (const [i, n] of numbers.entries()) await tx.saveHolding(1, { ticker: `T${i}`, shares: n, avgCost: n }, AT);
    });
    const [{ holdings }] = await store.reading((tx) => tx.accounts());
    expect(holdings.map((h) => h.shares)).toEqual(numbers);
    expect(holdings.map((h) => h.avgCost)).toEqual(numbers);
  });

  it("keeps a date on its day, whatever the time zone", async () => {
    const zone = process.env.TZ;
    try {
      for (const tz of ["Pacific/Honolulu", "UTC", "Pacific/Auckland"]) {
        process.env.TZ = tz;
        const update = { tickers: ["KO"], dividends: [div("KO", "2026-12-31", 0.5)], closes: new Map([["KO", 1]]) };
        await store.changing((tx) => tx.saveMarketData({ ...update, asOf: "2027-01-01", fetchedAt: AT }));
        const [dividend, price] = await store.reading(async (tx) => [(await tx.dividends(["KO"]))[0], (await tx.prices(["KO"]))[0]] as const);
        expect([dividend.exDividendDate, dividend.payDate, price.asOf, price.fetchedAt], tz).toEqual(["2026-12-31", "2027-01-15", "2027-01-01", AT]);
      }
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it("answers everything in one reading from one moment, even when a fetch is saved halfway", async () => {
    const save = (close: number, day: string) =>
      store.changing((tx) =>
        tx.saveMarketData({ tickers: ["KO"], dividends: [div("KO", day, close)], closes: new Map([["KO", close]]), asOf: day, fetchedAt: AT }),
      );
    await save(1, "2026-12-01");
    await store.reading(async (tx) => {
      expect((await tx.prices(["KO"]))[0].close).toBe(1);
      await save(2, "2026-12-02"); // doesn't wait for the reader
      expect((await tx.dividends(["KO"])).map((d) => d.cashAmount)).toEqual([1]);
    });
    expect((await store.reading((tx) => tx.dividends(["KO"]))).map((d) => d.cashAmount)).toEqual([2]);
  });

  it("lets people read while a change is waiting", async () => {
    const { open, opened } = gate();
    const inside = gate();
    const change = store.changing(async (tx) => {
      await tx.renameAccount(1, "Joint");
      inside.open();
      await opened;
    });
    await inside.opened;
    expect((await store.reading((tx) => tx.accounts()))[0].name).toBe("Individual Brokerage");
    open();
    await change;
    expect((await store.reading((tx) => tx.accounts()))[0].name).toBe("Joint");
  });

  it("makes a second website process wait too", async () => {
    const other = openPool(db.url);
    try {
      const { open, opened } = gate();
      const inside = gate();
      const order: string[] = [];
      const first = store.changing(async () => (inside.open(), await opened, order.push("first")));
      await inside.opened;
      const second = new PgDividendStore(other).changing(async () => order.push("second"));
      await vi.waitFor(async () => {
        const { rows } = await onServer("SELECT 1 FROM pg_stat_activity WHERE datname = $1 AND wait_event_type = 'Lock'", [db.name]);
        expect(rows).toHaveLength(1);
      });
      open();
      await Promise.all([first, second]);
      expect(order).toEqual(["first", "second"]);
    } finally {
      await other.end();
    }
  });

  it("refuses a write while reading, and outside a change", async () => {
    await expect(store.reading((tx) => (tx as unknown as { removeAccount(id: number): Promise<void> }).removeAccount(1))).rejects.toThrow(/read-only/);
    await expect(db.pool.query("DELETE FROM accounts")).rejects.toThrow(/read-only/);
  });

  it("refuses what the page never sends: no shares, a negative cost, a made-up status", async () => {
    const hold = (shares: number, avgCost: number) => store.changing((tx) => tx.saveHolding(1, { ticker: "KO", shares, avgCost }, AT));
    await expect(hold(0, 1)).rejects.toThrow(/holdings_shares_check/);
    await expect(hold(1, -1)).rejects.toThrow(/holdings_avg_cost_check/);
    await expect(db.client.query("INSERT INTO prices VALUES ('KO', 1, '2026-12-18', 'maybe', now())")).rejects.toThrow(/prices_status_check/);
  });

  it("goes on after Postgres drops its connections", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await store.reading((tx) => tx.accounts());
    await onServer("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND application_name = 'dividend-tracker-web'", [db.name]);
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    expect(await store.reading((tx) => tx.accounts())).toHaveLength(1);
    log.mockRestore();
  });
});

describe("checkedAddress", () => {
  it("takes the server's and the PC's kind of address", () => {
    for (const ok of ["postgresql:///dividends", "postgresql:///dividends?host=/run/postgresql&user=dividends", "postgres://dividends:s%2Fcret@localhost:5432/dividends"]) {
      expect(checkedAddress("X", ok)).toBe(ok);
    }
  });

  it("refuses anything else without repeating it", () => {
    for (const bad of ["", undefined, "dividends.db", "postgresql://dividends:hunter2/x@localhost:5432/dividends", "postgresql://dividends:hunter2#x@localhost/dividends", "postgresql://hunter2 x"]) {
      expect(() => checkedAddress("X", bad)).toThrow(/^X isn't a Postgres address(?!.*hunter2)/);
    }
  });
});
