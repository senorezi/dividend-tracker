// What the use cases need from the outside world.
// infrastructure/ implements these: PgDividendStore and SqliteDividendStore (the database),
// and MassiveMarketData (the market-data API).

import type { AccountHoldings, DividendRecord, Holding } from "../domain/dividends";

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

/** What can be read. */
export interface StoreReader {
  /** The owner's accounts in the order they were added, each with its holdings sorted by ticker; always at least one. */
  accounts(): Promise<AccountHoldings[]>;
  /** Sorted by ticker; tickers never fetched are left out. */
  prices(tickers: string[]): Promise<StoredPrice[]>;
  /** Sorted by ticker, then ex-dividend date. */
  dividends(tickers: string[]): Promise<DividendRecord[]>;
  lastRun(): Promise<RefreshRun | null>;
}

/** What can be changed, besides everything that can be read. */
export interface StoreWriter extends StoreReader {
  /** Answers with the new account's id. */
  addAccount(name: string, at: string): Promise<number>;
  renameAccount(id: number, name: string): Promise<void>;
  /** Removes the account and its holdings. */
  removeAccount(id: number): Promise<void>;
  /** Adds the ticker to the account, or replaces its shares and cost there. */
  saveHolding(accountId: number, holding: Holding, at: string): Promise<void>;
  removeHolding(accountId: number, ticker: string): Promise<void>;
  saveMarketData(update: MarketDataUpdate): Promise<void>;
  startRun(at: string): Promise<number>;
  finishRun(id: number, at: string, result: { tickers: number; notFound: string[]; error: string | null }): Promise<void>;
}

/**
 * The site's data: accounts, holdings, prices, dividends and the record of each fetch.
 * Everything goes through these two. Don't call one inside the other, and don't wait for
 * anything slow (the market-data API) inside `changing`: other changes are waiting.
 */
export interface DividendStore {
  /** Everything `work` reads is from one moment. */
  reading<T>(work: (db: StoreReader) => Promise<T>): Promise<T>;
  /**
   * One change at a time, and all of it is kept or none. A rule such as "at most 5
   * accounts" looks and then writes: both go in one `changing`, or another request can
   * get in between.
   */
  changing<T>(work: (db: StoreWriter) => Promise<T>): Promise<T>;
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
