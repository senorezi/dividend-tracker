// The Dividend Tracker's use cases, built by makeDividendUseCases with their
// adapters (composition.ts in the app, fakes in the tests).

import type { DividendRecord, Holding, Portfolio, Quote } from "../domain/dividends";
import { MAX_HOLDINGS, marketDate, normalizeTicker, payoutPoints, portfolioRows, portfolioTotals } from "../domain/dividends";
import { addDays } from "../domain/dates";
import type { Clock } from "./ports";
import type { HoldingsStore, MarketData, MarketDataStore } from "./dividendPorts";
import { InvalidInputError } from "./errors";

/** How far back dividends are fetched: enough to estimate an annual payer's next one. */
const DIVIDEND_DAYS = 400;
/** A run unfinished after this long is taken to have died. */
const RUN_TIMEOUT_MS = 30 * 60_000;

export type RefreshSummary =
  | { status: "done"; tickers: number; asOf: string; dividends: number; notFound: string[] }
  | { status: "running"; startedAt: string }
  | { status: "failed"; error: string };

export type DividendDeps = {
  holdings: HoldingsStore;
  market: MarketDataStore;
  source: MarketData;
  clock: Clock;
  /** The sample portfolio; its tickers are fetched too. */
  demo: readonly Holding[];
};

export function makeDividendUseCases({ holdings, market, source, clock, demo }: DividendDeps) {
  const self = {
    /**
     * The page's data. `owner` is who's signed in: null for a visitor, who gets the
     * sample portfolio (the owner's holdings aren't even read); anyone else gets the
     * owner's holdings (sign-in lets only the owner through).
     */
    getPortfolio(owner: string | null): Portfolio {
      const list = owner === null ? [...demo] : holdings.holdings();
      const tickers = list.map((h) => h.ticker);
      const quotes = new Map<string, Quote>(
        market.prices(tickers).map((p) => [p.ticker, { close: p.close, asOf: p.asOf, status: p.status }]),
      );
      const today = marketDate(clock.now());
      const rows = portfolioRows(list, quotes, market.dividends(tickers), today);
      const dates = rows.map((r) => r.priceAsOf).filter((d): d is string => d !== null);
      const run = market.lastRun();
      return {
        sample: owner === null,
        today,
        rows,
        totals: portfolioTotals(rows),
        payouts: payoutPoints(rows),
        pricesAsOf: dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null,
        lastRun: run ? { startedAt: run.startedAt, finishedAt: run.finishedAt, error: run.error } : null,
      };
    },

    /**
     * The daily fetch: the previous trading day's closes and about 400 days of
     * dividends, for the owner's tickers and the sample's, saved at once. A failure
     * is recorded and leaves the last good data in place.
     */
    async refreshMarketData(): Promise<RefreshSummary> {
      const now = clock.now();
      const last = market.lastRun();
      if (last && last.finishedAt === null && now.getTime() - Date.parse(last.startedAt) < RUN_TIMEOUT_MS) {
        return { status: "running", startedAt: last.startedAt };
      }

      const tickers = [...new Set([...holdings.holdings(), ...demo].map((h) => h.ticker))].sort();
      const runId = market.startRun(now.toISOString());
      try {
        const today = marketDate(now);
        const dividends: DividendRecord[] = await source.dividends(tickers, addDays(today, -DIVIDEND_DAYS));
        const closes = await source.closes(tickers, addDays(today, -1));
        if (!closes) throw new Error("No closing prices in the last 5 weekdays.");
        const notFound = tickers.filter((t) => !closes.closes.has(t));
        market.saveMarketData({ tickers, dividends, closes: closes.closes, asOf: closes.asOf, fetchedAt: now.toISOString() });
        market.finishRun(runId, clock.now().toISOString(), { tickers: tickers.length, notFound, error: null });
        return { status: "done", tickers: tickers.length, asOf: closes.asOf, dividends: dividends.length, notFound };
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        market.finishRun(runId, clock.now().toISOString(), { tickers: tickers.length, notFound: [], error });
        return { status: "failed", error };
      }
    },

    /**
     * Adds a holding, or changes the shares and cost of one you have; answers with your
     * portfolio. A new ticker gets its price at the next morning's fetch (unless the
     * sample already holds it). At most MAX_HOLDINGS.
     */
    saveHolding(owner: string, holding: Holding): Portfolio {
      const ticker = normalizeTicker(holding.ticker);
      const current = holdings.holdings();
      if (!current.some((h) => h.ticker === ticker) && current.length >= MAX_HOLDINGS) {
        throw new InvalidInputError(`You can keep up to ${MAX_HOLDINGS} holdings. Remove one to add another.`);
      }
      holdings.saveHolding({ ...holding, ticker }, clock.now().toISOString());
      return self.getPortfolio(owner);
    },

    /** Removes a holding (nothing happens for a ticker you don't hold); answers with your portfolio. */
    removeHolding(owner: string, ticker: string): Portfolio {
      holdings.removeHolding(normalizeTicker(ticker));
      return self.getPortfolio(owner);
    },
  };
  return self;
}

export type DividendUseCases = ReturnType<typeof makeDividendUseCases>;
