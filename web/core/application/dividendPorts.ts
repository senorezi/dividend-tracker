// What the use cases need from the outside world.
// infrastructure/ implements these: SqliteDividendStore (dividends.db) and
// MassiveMarketData (the market-data API).

import type { Account, DividendRecord, Holding } from "../domain/dividends";

/** The owner's accounts and the holdings in each, typed into the page. */
export interface HoldingsStore {
  /** In the order they were added; always at least one. */
  accounts(): Account[];
  /** Answers with the new account's id. */
  addAccount(name: string, at: string): number;
  renameAccount(id: number, name: string): void;
  /** Removes the account and its holdings. */
  removeAccount(id: number): void;
  /** One account's, sorted by ticker. */
  holdings(accountId: number): Holding[];
  /** Adds the ticker to the account, or replaces its shares and cost there. */
  saveHolding(accountId: number, holding: Holding, at: string): void;
  removeHolding(accountId: number, ticker: string): void;
}

/** A ticker's last known close. */
export type StoredPrice = {
  ticker: string;
  /** Null if the API never had a close for it. */
  close: number | null;
  /** The trading day of the close. */
  asOf: string | null;
  /** not_found: the latest fetch had no close for it (a wrong ticker, or not traded). */
  status: "ok" | "not_found";
  fetchedAt: string;
};

/** One morning's fetch, saved at once. */
export type MarketDataUpdate = {
  tickers: string[];
  /** Replace these tickers' dividends. */
  dividends: DividendRecord[];
  /** Closes on asOf; a ticker missing here is marked not_found. */
  closes: Map<string, number>;
  asOf: string;
  fetchedAt: string;
};

export type RefreshRun = {
  id: number;
  startedAt: string;
  /** Null while running, or if the run died. */
  finishedAt: string | null;
  tickers: number | null;
  notFound: string[];
  error: string | null;
};

/** Prices, dividends and the record of each fetch. */
export interface MarketDataStore {
  /** In one transaction, so a reader never sees half a fetch. */
  saveMarketData(update: MarketDataUpdate): void;
  /** Sorted by ticker; tickers never fetched are left out. */
  prices(tickers: string[]): StoredPrice[];
  /** Sorted by ticker, then ex-dividend date. */
  dividends(tickers: string[]): DividendRecord[];
  startRun(at: string): number;
  finishRun(id: number, at: string, result: { tickers: number; notFound: string[]; error: string | null }): void;
  lastRun(): RefreshRun | null;
}

/** Every close of one trading day. */
export type Closes = { asOf: string; closes: Map<string, number> };

/** The market-data API. */
export interface MarketData {
  /** Every dividend of these tickers with an ex-dividend date on or after `since`. */
  dividends(tickers: string[], since: string): Promise<DividendRecord[]>;
  /** Closes on the latest trading day on or before `latestDay`; null if none in 5 weekdays. */
  closes(tickers: string[], latestDay: string): Promise<Closes | null>;
}
