// The Dividend Tracker's use cases, built by makeDividendUseCases with their
// adapters (composition.ts in the app, fakes in the tests).

import type { Account, AccountHoldings, DividendRecord, Holding, Portfolio, PortfolioView, Quote } from "../domain/dividends";
import {
  combinedHoldings,
  MAX_ACCOUNTS,
  MAX_HOLDINGS,
  marketDate,
  normalizeAccountName,
  normalizeTicker,
  payoutPoints,
  portfolioRows,
  portfolioTotals,
} from "../domain/dividends";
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
  /** The sample portfolio's accounts; their tickers are fetched too. */
  demo: readonly AccountHoldings[];
};

/** Every ticker in these accounts, once each. */
function tickersIn(accounts: readonly AccountHoldings[]): string[] {
  return [...new Set(accounts.flatMap((a) => a.holdings.map((h) => h.ticker)))].sort();
}

export function makeDividendUseCases({ holdings, market, source, clock, demo }: DividendDeps) {
  const ownAccounts = (): AccountHoldings[] =>
    holdings.accounts().map((a) => ({ ...a, holdings: holdings.holdings(a.id) }));

  /** The account, or a refusal when it's gone (removed in another window). */
  function existing(id: number): Account {
    const account = holdings.accounts().find((a) => a.id === id);
    if (!account) throw new InvalidInputError("That account no longer exists. Reload the page.");
    return account;
  }

  /** The name, tidied, or a refusal when another account has it: two tabs would read the same. */
  function freeName(raw: string, except?: number): string {
    const name = normalizeAccountName(raw);
    const taken = holdings.accounts().find((a) => a.id !== except && a.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new InvalidInputError(`You already have an account named ${taken.name}.`);
    return name;
  }

  const self = {
    /**
     * The page's data. `owner` is who's signed in: null for a visitor, who gets the
     * sample portfolio (the owner's holdings aren't even read); anyone else gets the
     * owner's accounts (sign-in lets only the owner through).
     */
    getPortfolio(owner: string | null): Portfolio {
      const list = owner === null ? demo : ownAccounts();
      const tickers = tickersIn(list);
      const quotes = new Map<string, Quote>(
        market.prices(tickers).map((p) => [p.ticker, { close: p.close, asOf: p.asOf, status: p.status }]),
      );
      const today = marketDate(clock.now());
      const dividends = market.dividends(tickers);
      const view = (held: readonly Holding[]): PortfolioView => {
        const rows = portfolioRows(held, quotes, dividends, today);
        return { rows, totals: portfolioTotals(rows), payouts: payoutPoints(rows) };
      };
      const dates = [...quotes.values()].map((q) => q.asOf).filter((d): d is string => d !== null);
      const run = market.lastRun();
      return {
        sample: owner === null,
        today,
        accounts: list.map(({ id, name, holdings: held }) => ({ id, name, ...view(held) })),
        combined: list.length > 1 ? view(combinedHoldings(list)) : null,
        pricesAsOf: dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null,
        lastRun: run ? { startedAt: run.startedAt, finishedAt: run.finishedAt, error: run.error } : null,
      };
    },

    /**
     * The daily fetch: the previous trading day's closes and about 400 days of
     * dividends, for the tickers in every account and the sample's, saved at once. A failure
     * is recorded and leaves the last good data in place.
     */
    async refreshMarketData(): Promise<RefreshSummary> {
      const now = clock.now();
      const last = market.lastRun();
      if (last && last.finishedAt === null && now.getTime() - Date.parse(last.startedAt) < RUN_TIMEOUT_MS) {
        return { status: "running", startedAt: last.startedAt };
      }

      const tickers = tickersIn([...ownAccounts(), ...demo]);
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

    /** Adds an empty account, last; answers with your portfolio. At most MAX_ACCOUNTS. */
    addAccount(owner: string, rawName: string): Portfolio {
      if (holdings.accounts().length >= MAX_ACCOUNTS) {
        throw new InvalidInputError(`You can keep up to ${MAX_ACCOUNTS} accounts. Remove one to add another.`);
      }
      holdings.addAccount(freeName(rawName), clock.now().toISOString());
      return self.getPortfolio(owner);
    },

    renameAccount(owner: string, id: number, rawName: string): Portfolio {
      existing(id);
      holdings.renameAccount(id, freeName(rawName, id));
      return self.getPortfolio(owner);
    },

    /** Removes an account and its holdings, unless it's the only one: the page always has one to show. */
    removeAccount(owner: string, id: number): Portfolio {
      existing(id);
      if (holdings.accounts().length === 1) {
        throw new InvalidInputError("Keep at least one account. You can rename this one.");
      }
      holdings.removeAccount(id);
      return self.getPortfolio(owner);
    },

    /**
     * Adds a holding to an account, or changes the shares and cost of one it has; answers
     * with your portfolio. A new ticker gets its price at the next morning's fetch (unless
     * the sample already holds it). At most MAX_HOLDINGS in an account.
     */
    saveHolding(owner: string, accountId: number, holding: Holding): Portfolio {
      existing(accountId);
      const ticker = normalizeTicker(holding.ticker);
      const current = holdings.holdings(accountId);
      if (!current.some((h) => h.ticker === ticker) && current.length >= MAX_HOLDINGS) {
        throw new InvalidInputError(`You can keep up to ${MAX_HOLDINGS} holdings in an account. Remove one to add another.`);
      }
      holdings.saveHolding(accountId, { ...holding, ticker }, clock.now().toISOString());
      return self.getPortfolio(owner);
    },

    /** Removes a holding (nothing happens for a ticker the account doesn't hold); answers with your portfolio. */
    removeHolding(owner: string, accountId: number, ticker: string): Portfolio {
      existing(accountId);
      holdings.removeHolding(accountId, normalizeTicker(ticker));
      return self.getPortfolio(owner);
    },
  };
  return self;
}

export type DividendUseCases = ReturnType<typeof makeDividendUseCases>;
