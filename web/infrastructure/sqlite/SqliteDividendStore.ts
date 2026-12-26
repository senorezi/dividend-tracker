import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  HoldingsStore,
  MarketDataStore,
  MarketDataUpdate,
  RefreshRun,
  StoredPrice,
} from "../../core/application/dividendPorts";
import type { DividendRecord, Holding } from "../../core/domain/dividends";
import { DIVIDEND_SCHEMA } from "./dividendSchema";

type RunRow = {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  tickers: number | null;
  notFound: string | null;
  error: string | null;
};

/** dividends.db, read-write: the owner's holdings, prices, dividends and the fetch log. */
export class SqliteDividendStore implements HoldingsStore, MarketDataStore {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    // A reader (the page) and the morning fetch may overlap: WAL lets them, and the
    // busy timeout waits out a write instead of failing.
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(DIVIDEND_SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  private all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }

  private run(sql: string, ...params: SQLInputValue[]): void {
    this.db.prepare(sql).run(...params);
  }

  private transaction(work: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      work();
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  holdings(): Holding[] {
    return this.all<Holding>("SELECT ticker, shares, avg_cost AS avgCost FROM holdings ORDER BY ticker");
  }

  saveHolding(h: Holding, at: string): void {
    this.run(
      `INSERT INTO holdings (ticker, shares, avg_cost, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (ticker) DO UPDATE SET shares = excluded.shares, avg_cost = excluded.avg_cost,
         updated_at = excluded.updated_at`,
      h.ticker,
      h.shares,
      h.avgCost,
      at,
    );
  }

  removeHolding(ticker: string): void {
    this.run("DELETE FROM holdings WHERE ticker = ?", ticker);
  }

  saveMarketData(u: MarketDataUpdate): void {
    this.transaction(() => {
      const del = this.db.prepare("DELETE FROM dividends WHERE ticker = ?");
      for (const t of u.tickers) del.run(t);
      const ins = this.db.prepare(
        `INSERT OR REPLACE INTO dividends (ticker, ex_dividend_date, pay_date, declaration_date, cash_amount,
           frequency, distribution_type) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const d of u.dividends) {
        ins.run(d.ticker, d.exDividendDate, d.payDate, d.declarationDate, d.cashAmount, d.frequency, d.distributionType ?? "");
      }
      const found = this.db.prepare(
        `INSERT INTO prices (ticker, close, as_of, status, fetched_at) VALUES (?, ?, ?, 'ok', ?)
         ON CONFLICT (ticker) DO UPDATE SET close = excluded.close, as_of = excluded.as_of, status = 'ok',
           fetched_at = excluded.fetched_at`,
      );
      // Not found: keep the last known close, so a day without trading doesn't erase it.
      const missing = this.db.prepare(
        `INSERT INTO prices (ticker, close, as_of, status, fetched_at) VALUES (?, NULL, NULL, 'not_found', ?)
         ON CONFLICT (ticker) DO UPDATE SET status = 'not_found', fetched_at = excluded.fetched_at`,
      );
      for (const t of u.tickers) {
        const close = u.closes.get(t);
        if (close === undefined) missing.run(t, u.fetchedAt);
        else found.run(t, close, u.asOf, u.fetchedAt);
      }
    });
  }

  prices(tickers: string[]): StoredPrice[] {
    if (tickers.length === 0) return [];
    return this.all<StoredPrice>(
      `SELECT ticker, close, as_of AS asOf, status, fetched_at AS fetchedAt FROM prices
       WHERE ticker IN (${placeholders(tickers)}) ORDER BY ticker`,
      ...tickers,
    );
  }

  dividends(tickers: string[]): DividendRecord[] {
    if (tickers.length === 0) return [];
    return this.all<DividendRecord & { distributionType: string }>(
      `SELECT ticker, ex_dividend_date AS exDividendDate, pay_date AS payDate, declaration_date AS declarationDate,
         cash_amount AS cashAmount, frequency, distribution_type AS distributionType
       FROM dividends WHERE ticker IN (${placeholders(tickers)}) ORDER BY ticker, ex_dividend_date`,
      ...tickers,
    ).map((d) => ({ ...d, distributionType: d.distributionType || null }));
  }

  startRun(at: string): number {
    const result = this.db.prepare("INSERT INTO refresh_runs (started_at) VALUES (?)").run(at);
    return Number(result.lastInsertRowid);
  }

  finishRun(id: number, at: string, r: { tickers: number; notFound: string[]; error: string | null }): void {
    this.run(
      "UPDATE refresh_runs SET finished_at = ?, tickers = ?, not_found = ?, error = ? WHERE id = ?",
      at,
      r.tickers,
      JSON.stringify(r.notFound),
      r.error,
      id,
    );
  }

  lastRun(): RefreshRun | null {
    const row = this.all<RunRow>(
      `SELECT id, started_at AS startedAt, finished_at AS finishedAt, tickers, not_found AS notFound, error
       FROM refresh_runs ORDER BY id DESC LIMIT 1`,
    )[0];
    if (!row) return null;
    return { ...row, notFound: row.notFound ? (JSON.parse(row.notFound) as string[]) : [] };
  }
}

function placeholders(values: unknown[]): string {
  return values.map(() => "?").join(", ");
}
