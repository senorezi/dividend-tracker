import { describe, expect, it, vi } from "vitest";
import type {
  Closes,
  DividendStore,
  MarketData,
  MarketDataUpdate,
  RefreshRun,
  StoredPrice,
  StoreReader,
  StoreWriter,
} from "@/core/application/dividendPorts";
import { makeDividendUseCases } from "@/core/application/dividendUseCases";
import { InvalidInputError } from "@/core/application/errors";
import { type Account, type AccountHoldings, type DividendRecord, type Holding, MAX_ACCOUNTS, MAX_HOLDINGS } from "@/core/domain/dividends";

/** Answers a moment later, as a database does, so another request can get in between. */
function later<A extends unknown[], T>(answer: (...args: A) => T) {
  return async (...args: A): Promise<T> => {
    await new Promise((resolve) => setImmediate(resolve));
    return answer(...args);
  };
}

/**
 * Holdings and market data in memory; records what was saved. The tests look at it and set
 * it up directly; the use cases only get reading() and changing(), which answer later.
 */
class FakeStore implements DividendStore {
  private line: Promise<unknown> = Promise.resolve();
  private db(): StoreWriter {
    return {
      accounts: later(() => this.accounts().map((a) => ({ ...a, holdings: this.holdings(a.id) }))),
      prices: later((tickers) => this.prices(tickers)),
      dividends: later((tickers) => this.dividends(tickers)),
      lastRun: later(() => this.lastRun()),
      addAccount: later((name) => this.addAccount(name)),
      renameAccount: later((id, name) => this.renameAccount(id, name)),
      removeAccount: later((id) => this.removeAccount(id)),
      saveHolding: later((id, h) => this.saveHolding(id, h)),
      removeHolding: later((id, ticker) => this.removeHolding(id, ticker)),
      saveMarketData: later((update) => this.saveMarketData(update)),
      startRun: later((at) => this.startRun(at)),
      finishRun: later((id, at, result) => this.finishRun(id, at, result)),
    };
  }
  reading<T>(work: (db: StoreReader) => Promise<T>): Promise<T> {
    return work(this.db());
  }
  changing<T>(work: (db: StoreWriter) => Promise<T>): Promise<T> {
    const result = this.line.then(() => work(this.db()));
    this.line = result.catch(() => {});
    return result;
  }

  saved: MarketDataUpdate[] = [];
  runs: RefreshRun[] = [];
  private list: AccountHoldings[];
  private nextId: number;
  /** One account (id 1) with these holdings, then any others. */
  constructor(first: Holding[] = [], ...others: AccountHoldings[]) {
    this.list = [{ id: 1, name: "Individual Brokerage", holdings: first }, ...others];
    this.nextId = this.list.length + 1;
  }
  accounts(): Account[] {
    return this.list.map(({ id, name }) => ({ id, name }));
  }
  addAccount(name: string) {
    this.list.push({ id: this.nextId, name, holdings: [] });
    return this.nextId++;
  }
  renameAccount(id: number, name: string) {
    this.list = this.list.map((a) => (a.id === id ? { ...a, name } : a));
  }
  removeAccount(id: number) {
    this.list = this.list.filter((a) => a.id !== id);
  }
  holdings(accountId: number): Holding[] {
    return [...(this.list.find((a) => a.id === accountId)?.holdings ?? [])];
  }
  private change(accountId: number, work: (h: readonly Holding[]) => Holding[]) {
    this.list = this.list.map((a) => (a.id === accountId ? { ...a, holdings: work(a.holdings) } : a));
  }
  saveHolding(accountId: number, h: Holding) {
    this.change(accountId, (list) => [...list.filter((x) => x.ticker !== h.ticker), h]);
  }
  removeHolding(accountId: number, ticker: string) {
    this.change(accountId, (list) => list.filter((x) => x.ticker !== ticker));
  }
  saveMarketData(update: MarketDataUpdate) {
    this.saved.push(update);
  }
  quotes: StoredPrice[] = [];
  divs: DividendRecord[] = [];
  asked: string[][] = [];
  prices(tickers: string[]): StoredPrice[] {
    this.asked.push(tickers);
    return this.quotes.filter((q) => tickers.includes(q.ticker));
  }
  dividends(tickers: string[]): DividendRecord[] {
    return this.divs.filter((d) => tickers.includes(d.ticker));
  }
  startRun(at: string) {
    const id = this.runs.length + 1;
    this.runs.push({ id, startedAt: at, finishedAt: null, tickers: null, notFound: [], error: null });
    return id;
  }
  finishRun(id: number, at: string, result: { tickers: number; notFound: string[]; error: string | null }) {
    const run = this.runs.find((r) => r.id === id)!;
    Object.assign(run, { finishedAt: at, ...result });
  }
  lastRun() {
    return this.runs.at(-1) ?? null;
  }
}

/** The market-data API: fixed answers, and what it was asked. */
class FakeMarket implements MarketData {
  asked: { method: string; tickers: string[]; day: string }[] = [];
  constructor(
    private readonly answers: { dividends?: DividendRecord[]; closes?: Closes | null; fail?: string } = {},
  ) {}
  async dividends(tickers: string[], since: string) {
    this.asked.push({ method: "dividends", tickers, day: since });
    if (this.answers.fail) throw new Error(this.answers.fail);
    return this.answers.dividends ?? [];
  }
  async closes(tickers: string[], latestDay: string) {
    this.asked.push({ method: "closes", tickers, day: latestDay });
    return this.answers.closes === undefined ? { asOf: latestDay, closes: new Map() } : this.answers.closes;
  }
}

// 7:00 AM Eastern on Monday, Dec 21, 2026.
const NOW = new Date("2026-12-21T12:00:00Z");
const DEMO: AccountHoldings[] = [
  {
    id: 1,
    name: "Sample one",
    holdings: [
      { ticker: "KO", shares: 10, avgCost: 50 },
      { ticker: "O", shares: 10, avgCost: 50 },
    ],
  },
  { id: 2, name: "Sample two", holdings: [{ ticker: "O", shares: 4, avgCost: 60 }] },
];
const ROTH = (...holdings: Holding[]): AccountHoldings => ({ id: 2, name: "Roth IRA", holdings });

function setup(store: FakeStore, market: FakeMarket, now = NOW) {
  return makeDividendUseCases({ store, source: market, clock: { now: () => now }, demo: DEMO });
}

describe("refreshMarketData", () => {
  it("fetches your tickers and the sample's, once each", async () => {
    const store = new FakeStore([
      { ticker: "MSFT", shares: 1, avgCost: 300 },
      { ticker: "KO", shares: 5, avgCost: 40 },
    ]);
    const market = new FakeMarket();
    await setup(store, market).refreshMarketData();
    expect(market.asked.map((a) => a.tickers)).toEqual([
      ["KO", "MSFT", "O"],
      ["KO", "MSFT", "O"],
    ]);
  });

  it("fetches a ticker held in two accounts once, and every account's tickers", async () => {
    const ko = { ticker: "KO", shares: 1, avgCost: 1 };
    const store = new FakeStore([ko], ROTH(ko, { ticker: "PEP", shares: 1, avgCost: 1 }));
    const market = new FakeMarket();
    await setup(store, market).refreshMarketData();
    expect(market.asked[0].tickers).toEqual(["KO", "O", "PEP"]);
  });

  it("asks for about 400 days of dividends and yesterday's close, in Eastern time", async () => {
    const market = new FakeMarket();
    await setup(new FakeStore(), market).refreshMarketData();
    expect(market.asked).toEqual([
      { method: "dividends", tickers: ["KO", "O"], day: "2025-11-16" },
      { method: "closes", tickers: ["KO", "O"], day: "2026-12-20" },
    ]);
  });

  it("saves everything it fetched and records the run", async () => {
    const dividends: DividendRecord[] = [
      {
        ticker: "O",
        exDividendDate: "2026-12-31",
        payDate: "2027-01-15",
        declarationDate: "2026-12-08",
        cashAmount: 0.2745,
        frequency: 12,
        distributionType: "recurring",
      },
    ];
    const closes = { asOf: "2026-12-18", closes: new Map([["KO", 93.38], ["O", 58.14]]) };
    const store = new FakeStore();
    const result = await setup(store, new FakeMarket({ dividends, closes })).refreshMarketData();

    expect(result).toEqual({ status: "done", tickers: 2, asOf: "2026-12-18", dividends: 1, notFound: [] });
    expect(store.saved).toEqual([
      { tickers: ["KO", "O"], dividends, closes: closes.closes, asOf: "2026-12-18", fetchedAt: NOW.toISOString() },
    ]);
    expect(store.runs).toEqual([
      { id: 1, startedAt: NOW.toISOString(), finishedAt: NOW.toISOString(), tickers: 2, notFound: [], error: null },
    ]);
  });

  it("names a ticker the API has no close for", async () => {
    const store = new FakeStore([{ ticker: "ZZZZQ", shares: 1, avgCost: 1 }]);
    const closes = { asOf: "2026-12-18", closes: new Map([["KO", 93.38], ["O", 58.14]]) };
    const result = await setup(store, new FakeMarket({ closes })).refreshMarketData();
    expect(result).toMatchObject({ status: "done", notFound: ["ZZZZQ"] });
    expect(store.runs[0].notFound).toEqual(["ZZZZQ"]);
  });

  it("records a failed fetch and keeps the data it had", async () => {
    const store = new FakeStore();
    const result = await setup(store, new FakeMarket({ fail: "Massive answered 500" })).refreshMarketData();
    expect(result).toEqual({ status: "failed", error: "Massive answered 500" });
    expect(store.saved).toEqual([]);
    expect(store.runs[0]).toMatchObject({ finishedAt: NOW.toISOString(), error: "Massive answered 500" });
  });

  it("fails when no trading day had closes", async () => {
    const store = new FakeStore();
    const result = await setup(store, new FakeMarket({ closes: null })).refreshMarketData();
    expect(result).toMatchObject({ status: "failed" });
    expect(store.saved).toEqual([]);
  });

  it("refuses to start while a run that began under 30 minutes ago is unfinished", async () => {
    const store = new FakeStore();
    store.startRun(new Date(NOW.getTime() - 10 * 60_000).toISOString());
    const market = new FakeMarket();
    const result = await setup(store, market).refreshMarketData();
    expect(result).toEqual({ status: "running", startedAt: "2026-12-21T11:50:00.000Z" });
    expect(market.asked).toEqual([]);
  });

  it("starts anyway when the unfinished run is older than 30 minutes (it died)", async () => {
    const store = new FakeStore();
    store.startRun(new Date(NOW.getTime() - 45 * 60_000).toISOString());
    const result = await setup(store, new FakeMarket()).refreshMarketData();
    expect(result.status).toBe("done");
  });
});

describe("getPortfolio", () => {
  function storeWithData(holdings: Holding[] = []) {
    const store = new FakeStore(holdings);
    store.quotes = [
      { ticker: "KO", close: 93.38, asOf: "2026-12-18", status: "ok", fetchedAt: "x" },
      { ticker: "O", close: 58.14, asOf: "2026-12-17", status: "ok", fetchedAt: "x" },
      { ticker: "MSFT", close: 452.15, asOf: "2026-12-18", status: "ok", fetchedAt: "x" },
    ];
    store.divs = [
      {
        ticker: "O",
        exDividendDate: "2026-12-31",
        payDate: "2027-01-15",
        declarationDate: "2026-12-08",
        cashAmount: 0.2745,
        frequency: 12,
        distributionType: "recurring",
      },
    ];
    return store;
  }

  it("is the sample when nobody is signed in, and never reads the owner's holdings", async () => {
    const store = storeWithData([{ ticker: "MSFT", shares: 1, avgCost: 300 }]);
    let readHoldings = false;
    store.holdings = () => {
      readHoldings = true;
      return [];
    };
    store.accounts = () => {
      readHoldings = true;
      return [];
    };
    const p = await setup(store, new FakeMarket()).getPortfolio(null);
    expect(readHoldings).toBe(false);
    expect(p.sample).toBe(true);
    expect(p.accounts.map((a) => [a.id, a.name])).toEqual([[1, "Sample one"], [2, "Sample two"]]);
    const [first, second] = p.accounts;
    expect(first.rows.map((r) => r.ticker)).toEqual(["KO", "O"]);
    expect(first.rows[1].payout).toBeCloseTo(2.745);
    expect(first.months.map((m) => m.month)).toEqual(p.accounts[1].months.map((m) => m.month));
    expect(first.months[0]).toMatchObject({ month: "2027-01", payments: [{ ticker: "O", payDate: "2027-01-15" }] });
    expect(first.totals.holdings).toBe(2);
    expect(second.rows.map((r) => r.ticker)).toEqual(["O"]);
    expect(second.totals.nextPayouts).toBeCloseTo(1.098);
    expect(p.today).toBe("2026-12-21");
  });

  it("is the owner's holdings when signed in", async () => {
    const store = storeWithData([{ ticker: "MSFT", shares: 2, avgCost: 300 }]);
    const p = await setup(store, new FakeMarket()).getPortfolio("owner@example.com");
    expect(p.sample).toBe(false);
    expect(p.accounts).toHaveLength(1);
    expect(p.accounts[0].name).toBe("Individual Brokerage");
    expect(p.accounts[0].rows.map((r) => r.ticker)).toEqual(["MSFT"]);
    expect(p.accounts[0].rows[0].value).toBeCloseTo(904.3);
    expect(store.asked).toEqual([["MSFT"]]);
  });

  it("works out each account on its own, with the same ticker in two of them", async () => {
    const store = storeWithData([{ ticker: "KO", shares: 2, avgCost: 50 }]);
    const roth = ROTH({ ticker: "KO", shares: 1, avgCost: 90 }, { ticker: "O", shares: 10, avgCost: 50 });
    const accounts = new FakeStore(store.holdings(1), roth, { id: 3, name: "Empty", holdings: [] });
    accounts.quotes = store.quotes;
    accounts.divs = store.divs;
    const p = await setup(accounts, new FakeMarket()).getPortfolio("owner@example.com");
    expect(p.accounts.map((a) => a.rows.map((r) => r.ticker))).toEqual([["KO"], ["KO", "O"], []]);
    expect(p.accounts[0].totals.value).toBeCloseTo(186.76);
    expect(p.accounts[1].totals.value).toBeCloseTo(674.78);
    expect(p.accounts[1].rows[0].gain).toBeCloseTo(3.38);
    expect(p.accounts.map((a) => a.months[0].payments.length)).toEqual([0, 1, 0]);
    expect(p.accounts.map((a) => a.months.length)).toEqual([12, 12, 12]);
    expect(p.pricesAsOf).toBe("2026-12-18");
    expect(accounts.asked).toEqual([["KO", "O"]]);
  });

  it("adds the accounts together once there are two", async () => {
    const store = storeWithData([{ ticker: "KO", shares: 2, avgCost: 50 }]);
    const cases = setup(store, new FakeMarket());
    expect((await cases.getPortfolio("owner@example.com")).combined).toBeNull();
    await cases.addAccount("owner@example.com", "Roth IRA");
    const p = await cases.saveHolding("owner@example.com", 2, { ticker: "KO", shares: 6, avgCost: 70 });
    expect(p.combined?.rows).toMatchObject([{ ticker: "KO", shares: 8, avgCost: 65 }]);
    expect(p.combined?.totals.value).toBeCloseTo(747.04);
    const sample = (await cases.getPortfolio(null)).combined;
    expect(sample?.rows.map((r) => [r.ticker, r.shares])).toEqual([["KO", 10], ["O", 14]]);
    expect(sample?.months[0].payments).toHaveLength(1);
  });

  it("says when the prices are from (the newest close) and how the last run went", async () => {
    const store = storeWithData();
    const id = store.startRun("2026-12-21T12:00:00.000Z");
    store.finishRun(id, "2026-12-21T12:00:01.000Z", { tickers: 2, notFound: [], error: "Massive answered 500" });
    const p = await setup(store, new FakeMarket()).getPortfolio(null);
    expect(p.pricesAsOf).toBe("2026-12-18");
    expect(p.lastRun).toEqual({
      startedAt: "2026-12-21T12:00:00.000Z",
      finishedAt: "2026-12-21T12:00:01.000Z",
      error: "Massive answered 500",
    });
  });

  it("has no prices date and no run before the first fetch", async () => {
    const p = await setup(new FakeStore(), new FakeMarket()).getPortfolio(null);
    expect(p.pricesAsOf).toBeNull();
    expect(p.lastRun).toBeNull();
    expect(p.accounts[0].rows.every((r) => r.priceStatus === "pending")).toBe(true);
  });
});

describe("saveHolding", () => {
  const OWNER = "owner@example.com";

  it("adds a holding and answers with your portfolio, including it", async () => {
    const store = new FakeStore([{ ticker: "VZ", shares: 10, avgCost: 40 }]);
    const p = await setup(store, new FakeMarket()).saveHolding(OWNER, 1, { ticker: " ko ", shares: 5, avgCost: 60 });
    expect(store.holdings(1)).toContainEqual({ ticker: "KO", shares: 5, avgCost: 60 });
    expect(p.sample).toBe(false);
    expect(p.accounts[0].rows.map((r) => r.ticker).sort()).toEqual(["KO", "VZ"]);
  });

  it("updates an existing ticker instead of adding a second one", async () => {
    const store = new FakeStore([{ ticker: "KO", shares: 10, avgCost: 40 }]);
    await setup(store, new FakeMarket()).saveHolding(OWNER, 1, { ticker: "KO", shares: 12.5, avgCost: 42 });
    expect(store.holdings(1)).toEqual([{ ticker: "KO", shares: 12.5, avgCost: 42 }]);
  });

  it("refuses a new ticker past the limit, but still updates one already there", async () => {
    const full = Array.from({ length: MAX_HOLDINGS }, (_, i) => ({ ticker: `T${i}`, shares: 1, avgCost: 1 }));
    const store = new FakeStore(full);
    const cases = setup(store, new FakeMarket());
    await expect(cases.saveHolding(OWNER, 1, { ticker: "NEW", shares: 1, avgCost: 1 })).rejects.toThrow(InvalidInputError);
    expect(store.holdings(1)).toHaveLength(MAX_HOLDINGS);
    await cases.saveHolding(OWNER, 1, { ticker: "T3", shares: 9, avgCost: 1 });
    expect(store.holdings(1).find((h) => h.ticker === "T3")?.shares).toBe(9);
  });

  it("keeps the limit per account, not in total", async () => {
    const full = Array.from({ length: MAX_HOLDINGS }, (_, i) => ({ ticker: `T${i}`, shares: 1, avgCost: 1 }));
    const store = new FakeStore(full, ROTH());
    await setup(store, new FakeMarket()).saveHolding(OWNER, 2, { ticker: "NEW", shares: 1, avgCost: 1 });
    expect(store.holdings(2).map((h) => h.ticker)).toEqual(["NEW"]);
  });

  it("changes only the account it's given", async () => {
    const store = new FakeStore([{ ticker: "KO", shares: 10, avgCost: 40 }], ROTH({ ticker: "KO", shares: 3, avgCost: 60 }));
    await setup(store, new FakeMarket()).saveHolding(OWNER, 2, { ticker: "KO", shares: 5, avgCost: 61 });
    expect(store.holdings(1)).toEqual([{ ticker: "KO", shares: 10, avgCost: 40 }]);
    expect(store.holdings(2)).toEqual([{ ticker: "KO", shares: 5, avgCost: 61 }]);
  });

  it("refuses an account that's gone", async () => {
    const cases = setup(new FakeStore(), new FakeMarket());
    await expect(cases.saveHolding(OWNER, 9, { ticker: "KO", shares: 1, avgCost: 1 })).rejects.toThrow(/no longer exists/);
  });

  it("fetches a newly added ticker on the next refresh", async () => {
    const store = new FakeStore();
    const market = new FakeMarket();
    const cases = setup(store, market);
    await cases.saveHolding(OWNER, 1, { ticker: "PEP", shares: 3, avgCost: 150 });
    await cases.refreshMarketData();
    expect(market.asked[0].tickers).toContain("PEP");
  });
});

describe("removeHolding", () => {
  const OWNER = "owner@example.com";

  it("removes the ticker and answers with your portfolio without it", async () => {
    const store = new FakeStore([
      { ticker: "KO", shares: 10, avgCost: 40 },
      { ticker: "VZ", shares: 10, avgCost: 40 },
    ]);
    const p = await setup(store, new FakeMarket()).removeHolding(OWNER, 1, "ko");
    expect(store.holdings(1).map((h) => h.ticker)).toEqual(["VZ"]);
    expect(p.accounts[0].rows.map((r) => r.ticker)).toEqual(["VZ"]);
  });

  it("does nothing for a ticker you don't hold", async () => {
    const store = new FakeStore([{ ticker: "KO", shares: 10, avgCost: 40 }]);
    await setup(store, new FakeMarket()).removeHolding(OWNER, 1, "ZZZZ");
    expect(store.holdings(1)).toEqual([{ ticker: "KO", shares: 10, avgCost: 40 }]);
  });
});

describe("accounts", () => {
  const OWNER = "owner@example.com";
  const KO = { ticker: "KO", shares: 1, avgCost: 1 };

  it("adds an empty account, last, with its name tidied", async () => {
    const store = new FakeStore([KO]);
    const p = await setup(store, new FakeMarket()).addAccount(OWNER, "  Roth   IRA ");
    expect(p.sample).toBe(false);
    expect(p.accounts.map((a) => [a.id, a.name, a.rows.length])).toEqual([[1, "Individual Brokerage", 1], [2, "Roth IRA", 0]]);
  });

  it("refuses one past the limit", async () => {
    const store = new FakeStore();
    const cases = setup(store, new FakeMarket());
    for (let i = 2; i <= MAX_ACCOUNTS; i++) await cases.addAccount(OWNER, `Account ${i}`);
    await expect(cases.addAccount(OWNER, "One more")).rejects.toThrow(InvalidInputError);
    await expect(cases.addAccount(OWNER, "One more")).rejects.toThrow(/up to 5 accounts/);
    expect(store.accounts()).toHaveLength(MAX_ACCOUNTS);
  });

  it("refuses a name another account has, whatever its case, when adding or renaming", async () => {
    const store = new FakeStore([], ROTH());
    const cases = setup(store, new FakeMarket());
    await expect(cases.addAccount(OWNER, "roth ira")).rejects.toThrow("You already have an account named Roth IRA.");
    await expect(cases.renameAccount(OWNER, 1, " ROTH  IRA")).rejects.toThrow("You already have an account named Roth IRA.");
    expect(store.accounts().map((a) => a.name)).toEqual(["Individual Brokerage", "Roth IRA"]);
  });

  it("renames an account, and lets it change only its case", async () => {
    const store = new FakeStore([KO], ROTH());
    const cases = setup(store, new FakeMarket());
    expect((await cases.renameAccount(OWNER, 2, "Roth ira")).accounts[1].name).toBe("Roth ira");
    expect((await cases.renameAccount(OWNER, 1, "Joint")).accounts[0]).toMatchObject({ id: 1, name: "Joint", rows: [{ ticker: "KO" }] });
  });

  it("removes an account and its holdings, leaving the others", async () => {
    const store = new FakeStore([KO], ROTH(KO));
    const p = await setup(store, new FakeMarket()).removeAccount(OWNER, 1);
    expect(p.accounts.map((a) => [a.name, a.rows.length])).toEqual([["Roth IRA", 1]]);
  });

  it("keeps at least one account", async () => {
    const store = new FakeStore([KO]);
    await expect(setup(store, new FakeMarket()).removeAccount(OWNER, 1)).rejects.toThrow(/at least one account/);
    expect(store.holdings(1)).toEqual([KO]);
  });

  it("refuses to change an account that's gone", async () => {
    const cases = setup(new FakeStore([KO], ROTH()), new FakeMarket());
    await expect(cases.renameAccount(OWNER, 9, "Joint")).rejects.toThrow(/no longer exists/);
    await expect(cases.removeAccount(OWNER, 9)).rejects.toThrow(/no longer exists/);
    await expect(cases.removeHolding(OWNER, 9, "KO")).rejects.toThrow(/no longer exists/);
  });
});

describe("requests at the same moment", () => {
  const OWNER = "owner@example.com";
  const KO = { ticker: "KO", shares: 1, avgCost: 1 };
  /** How many went through, of requests sent together. */
  async function kept(...requests: Promise<unknown>[]): Promise<number> {
    return (await Promise.allSettled(requests)).filter((r) => r.status === "fulfilled").length;
  }

  it("never add a 6th account", async () => {
    const store = new FakeStore();
    for (let i = 2; i < MAX_ACCOUNTS; i++) store.addAccount(`Account ${i}`);
    const cases = setup(store, new FakeMarket());
    expect(await kept(cases.addAccount(OWNER, "One"), cases.addAccount(OWNER, "Two"))).toBe(1);
    expect(store.accounts()).toHaveLength(MAX_ACCOUNTS);
  });

  it("never give two accounts one name", async () => {
    const store = new FakeStore();
    const cases = setup(store, new FakeMarket());
    expect(await kept(cases.addAccount(OWNER, "Roth IRA"), cases.addAccount(OWNER, "roth ira"))).toBe(1);
    expect(store.accounts()).toHaveLength(2);
  });

  it("never remove the last account", async () => {
    const store = new FakeStore([KO], ROTH(KO));
    const cases = setup(store, new FakeMarket());
    expect(await kept(cases.removeAccount(OWNER, 1), cases.removeAccount(OWNER, 2))).toBe(1);
    expect(store.accounts()).toHaveLength(1);
  });

  it("never add a 51st holding", async () => {
    const store = new FakeStore(Array.from({ length: MAX_HOLDINGS - 1 }, (_, i) => ({ ...KO, ticker: `T${i}` })));
    const cases = setup(store, new FakeMarket());
    const add = (ticker: string) => cases.saveHolding(OWNER, 1, { ...KO, ticker });
    expect(await kept(add("ONE"), add("TWO"))).toBe(1);
    expect(store.holdings(1)).toHaveLength(MAX_HOLDINGS);
  });

  it("never save a holding in an account that's being removed", async () => {
    const store = new FakeStore([KO], ROTH());
    const cases = setup(store, new FakeMarket());
    expect(await kept(cases.removeAccount(OWNER, 2), cases.saveHolding(OWNER, 2, KO))).toBe(1);
  });

  it("start one fetch, not two", async () => {
    const store = new FakeStore();
    const market = new FakeMarket();
    const cases = setup(store, market);
    const results = await Promise.all([cases.refreshMarketData(), cases.refreshMarketData()]);
    expect(results.map((r) => r.status).sort()).toEqual(["done", "running"]);
    expect(store.runs).toHaveLength(1);
  });

  it("aren't kept waiting by a fetch that waits for the market data", async () => {
    const store = new FakeStore();
    const market = new FakeMarket();
    let answer = () => {};
    market.closes = () => new Promise((resolve) => (answer = () => resolve({ asOf: "2026-12-18", closes: new Map() })));
    const cases = setup(store, market);
    const fetching = cases.refreshMarketData();
    await cases.saveHolding(OWNER, 1, KO); // would never finish if the fetch held on to the store
    expect(store.holdings(1)).toEqual([KO]);
    await vi.waitFor(() => expect(store.runs).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    answer();
    expect((await fetching).status).toBe("done");
  });
});
