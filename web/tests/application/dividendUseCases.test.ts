import { describe, expect, it } from "vitest";
import type {
  Closes,
  HoldingsStore,
  MarketData,
  MarketDataStore,
  MarketDataUpdate,
  RefreshRun,
  StoredPrice,
} from "@/core/application/dividendPorts";
import { makeDividendUseCases } from "@/core/application/dividendUseCases";
import { InvalidInputError } from "@/core/application/errors";
import { type DividendRecord, type Holding, MAX_HOLDINGS } from "@/core/domain/dividends";

/** Holdings and market data in memory; records what was saved. */
class FakeStore implements HoldingsStore, MarketDataStore {
  saved: MarketDataUpdate[] = [];
  runs: RefreshRun[] = [];
  constructor(private list: Holding[] = []) {}
  holdings() {
    return [...this.list];
  }
  saveHolding(h: Holding) {
    this.list = [...this.list.filter((x) => x.ticker !== h.ticker), h];
  }
  removeHolding(ticker: string) {
    this.list = this.list.filter((x) => x.ticker !== ticker);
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
const DEMO: Holding[] = [
  { ticker: "KO", shares: 10, avgCost: 50 },
  { ticker: "O", shares: 10, avgCost: 50 },
];

function setup(store: FakeStore, market: FakeMarket, now = NOW) {
  return makeDividendUseCases({ holdings: store, market: store, source: market, clock: { now: () => now }, demo: DEMO });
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

  it("is the sample when nobody is signed in, and never reads the owner's holdings", () => {
    const store = storeWithData([{ ticker: "MSFT", shares: 1, avgCost: 300 }]);
    let readHoldings = false;
    store.holdings = () => {
      readHoldings = true;
      return [];
    };
    const p = setup(store, new FakeMarket()).getPortfolio(null);
    expect(readHoldings).toBe(false);
    expect(p.sample).toBe(true);
    expect(p.rows.map((r) => r.ticker)).toEqual(["KO", "O"]);
    expect(p.rows[1].payout).toBeCloseTo(2.745);
    expect(p.payouts.map((x) => x.ticker)).toEqual(["O"]);
    expect(p.totals.holdings).toBe(2);
    expect(p.today).toBe("2026-12-21");
  });

  it("is the owner's holdings when signed in", () => {
    const store = storeWithData([{ ticker: "MSFT", shares: 2, avgCost: 300 }]);
    const p = setup(store, new FakeMarket()).getPortfolio("owner@example.com");
    expect(p.sample).toBe(false);
    expect(p.rows.map((r) => r.ticker)).toEqual(["MSFT"]);
    expect(p.rows[0].value).toBeCloseTo(904.3);
    expect(store.asked).toEqual([["MSFT"]]);
  });

  it("says when the prices are from (the newest close) and how the last run went", () => {
    const store = storeWithData();
    const id = store.startRun("2026-12-21T12:00:00.000Z");
    store.finishRun(id, "2026-12-21T12:00:01.000Z", { tickers: 2, notFound: [], error: "Massive answered 500" });
    const p = setup(store, new FakeMarket()).getPortfolio(null);
    expect(p.pricesAsOf).toBe("2026-12-18");
    expect(p.lastRun).toEqual({
      startedAt: "2026-12-21T12:00:00.000Z",
      finishedAt: "2026-12-21T12:00:01.000Z",
      error: "Massive answered 500",
    });
  });

  it("has no prices date and no run before the first fetch", () => {
    const p = setup(new FakeStore(), new FakeMarket()).getPortfolio(null);
    expect(p.pricesAsOf).toBeNull();
    expect(p.lastRun).toBeNull();
    expect(p.rows.every((r) => r.priceStatus === "pending")).toBe(true);
  });
});

describe("saveHolding", () => {
  const OWNER = "owner@example.com";

  it("adds a holding and answers with your portfolio, including it", () => {
    const store = new FakeStore([{ ticker: "VZ", shares: 10, avgCost: 40 }]);
    const p = setup(store, new FakeMarket()).saveHolding(OWNER, { ticker: " ko ", shares: 5, avgCost: 60 });
    expect(store.holdings()).toContainEqual({ ticker: "KO", shares: 5, avgCost: 60 });
    expect(p.sample).toBe(false);
    expect(p.rows.map((r) => r.ticker).sort()).toEqual(["KO", "VZ"]);
  });

  it("updates an existing ticker instead of adding a second one", () => {
    const store = new FakeStore([{ ticker: "KO", shares: 10, avgCost: 40 }]);
    setup(store, new FakeMarket()).saveHolding(OWNER, { ticker: "KO", shares: 12.5, avgCost: 42 });
    expect(store.holdings()).toEqual([{ ticker: "KO", shares: 12.5, avgCost: 42 }]);
  });

  it("refuses a new ticker past the limit, but still updates one already there", () => {
    const full = Array.from({ length: MAX_HOLDINGS }, (_, i) => ({ ticker: `T${i}`, shares: 1, avgCost: 1 }));
    const store = new FakeStore(full);
    const cases = setup(store, new FakeMarket());
    expect(() => cases.saveHolding(OWNER, { ticker: "NEW", shares: 1, avgCost: 1 })).toThrow(InvalidInputError);
    expect(store.holdings()).toHaveLength(MAX_HOLDINGS);
    cases.saveHolding(OWNER, { ticker: "T3", shares: 9, avgCost: 1 });
    expect(store.holdings().find((h) => h.ticker === "T3")?.shares).toBe(9);
  });

  it("fetches a newly added ticker on the next refresh", async () => {
    const store = new FakeStore();
    const market = new FakeMarket();
    const cases = setup(store, market);
    cases.saveHolding(OWNER, { ticker: "PEP", shares: 3, avgCost: 150 });
    await cases.refreshMarketData();
    expect(market.asked[0].tickers).toContain("PEP");
  });
});

describe("removeHolding", () => {
  const OWNER = "owner@example.com";

  it("removes the ticker and answers with your portfolio without it", () => {
    const store = new FakeStore([
      { ticker: "KO", shares: 10, avgCost: 40 },
      { ticker: "VZ", shares: 10, avgCost: 40 },
    ]);
    const p = setup(store, new FakeMarket()).removeHolding(OWNER, "ko");
    expect(store.holdings().map((h) => h.ticker)).toEqual(["VZ"]);
    expect(p.rows.map((r) => r.ticker)).toEqual(["VZ"]);
  });

  it("does nothing for a ticker you don't hold", () => {
    const store = new FakeStore([{ ticker: "KO", shares: 10, avgCost: 40 }]);
    setup(store, new FakeMarket()).removeHolding(OWNER, "ZZZZ");
    expect(store.holdings()).toEqual([{ ticker: "KO", shares: 10, avgCost: 40 }]);
  });
});
