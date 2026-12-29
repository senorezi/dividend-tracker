import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  DividendStore,
  MarketDataUpdate,
  RefreshRun,
  StoredPrice,
  StoreReader,
  StoreWriter,
} from "../../core/application/dividendPorts";
import type { Account, AccountHoldings, DividendRecord, Holding } from "../../core/domain/dividends";
import { SCHEMA_STEPS } from "./dividendSchema";

type RunRow = {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  tickers: number | null;
  notFound: string | null;
  error: string | null;
};

/** dividends.db, read-write: the owner's accounts and holdings, prices, dividends and the fetch log. */
export class SqliteDividendStore implements DividendStore {
  private readonly db: DatabaseSync;
  /** The last piece of work in line; it never rejects. */
  private line: Promise<unknown> = Promise.resolve();

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    // A reader (the page) and the morning fetch may overlap: WAL lets them, and the
    // busy timeout waits out a write instead of failing. Foreign keys (on by default in
    // node:sqlite) take an account's holdings with it.
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    try {
      this.upgrade();
    } catch (err) {
      this.db.close();
      throw err;
    }
  }

  /** Runs the schema steps this file hasn't had, all or none of them. */
  private upgrade(): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const done = (this.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
      if (done < SCHEMA_STEPS.length) {
        for (const step of SCHEMA_STEPS.slice(done)) this.db.exec(step);
        this.db.exec(`PRAGMA user_version = ${SCHEMA_STEPS.length}`);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }

  /**
   * One piece of work after another. There's a single connection, so without the line a
   * request could read, or even save, in the middle of another one's change.
   */
  private inLine<T>(work: () => Promise<T>): Promise<T> {
    const result = this.line.then(work);
    this.line = result.catch(() => {});
    return result;
  }

  reading<T>(work: (db: StoreReader) => Promise<T>): Promise<T> {
    return this.inLine(() => work(new Tables(this.db)));
  }

  changing<T>(work: (db: StoreWriter) => Promise<T>): Promise<T> {
    return this.inLine(async () => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const result = await work(new Tables(this.db));
        this.db.exec("COMMIT");
        return result;
      } catch (err) {
        this.db.exec("ROLLBACK");
        throw err;
      }
    });
  }
}

/** The questions and changes themselves, inside whatever transaction is open. */
class Tables implements StoreWriter {
  constructor(private readonly db: DatabaseSync) {}

  private all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }

  private run(sql: string, ...params: SQLInputValue[]): void {
    this.db.prepare(sql).run(...params);
  }

  async accounts(): Promise<AccountHoldings[]> {
    const held = this.all<Holding & { accountId: number }>(
      "SELECT account_id AS accountId, ticker, shares, avg_cost AS avgCost FROM holdings ORDER BY account_id, ticker",
    );
    return this.all<Account>("SELECT id, name FROM accounts ORDER BY id").map(({ id, name }) => ({
      id,
      name,
      holdings: held
        .filter((h) => h.accountId === id)
        .map(({ ticker, shares, avgCost }) => ({ ticker, shares, avgCost })),
    }));
  }

  async addAccount(name: string, at: string): Promise<number> {
    const result = this.db.prepare("INSERT INTO accounts (name, created_at) VALUES (?, ?)").run(name, at);
    return Number(result.lastInsertRowid);
  }

  async renameAccount(id: number, name: string): Promise<void> {
    this.run("UPDATE accounts SET name = ? WHERE id = ?", name, id);
  }

  async removeAccount(id: number): Promise<void> {
    this.run("DELETE FROM accounts WHERE id = ?", id);
  }

  async saveHolding(accountId: number, h: Holding, at: string): Promise<void> {
    this.run(
      `INSERT INTO holdings (account_id, ticker, shares, avg_cost, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (account_id, ticker) DO UPDATE SET shares = excluded.shares, avg_cost = excluded.avg_cost,
         updated_at = excluded.updated_at`,
      accountId,
      h.ticker,
      h.shares,
      h.avgCost,
      at,
    );
  }

  async removeHolding(accountId: number, ticker: string): Promise<void> {
    this.run("DELETE FROM holdings WHERE account_id = ? AND ticker = ?", accountId, ticker);
  }

  async saveMarketData(u: MarketDataUpdate): Promise<void> {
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
  }

  async prices(tickers: string[]): Promise<StoredPrice[]> {
    if (tickers.length === 0) return [];
    return this.all<StoredPrice>(
      `SELECT ticker, close, as_of AS asOf, status, fetched_at AS fetchedAt FROM prices
       WHERE ticker IN (${placeholders(tickers)}) ORDER BY ticker`,
      ...tickers,
    );
  }

  async dividends(tickers: string[]): Promise<DividendRecord[]> {
    if (tickers.length === 0) return [];
    return this.all<DividendRecord & { distributionType: string }>(
      `SELECT ticker, ex_dividend_date AS exDividendDate, pay_date AS payDate, declaration_date AS declarationDate,
         cash_amount AS cashAmount, frequency, distribution_type AS distributionType
       FROM dividends WHERE ticker IN (${placeholders(tickers)}) ORDER BY ticker, ex_dividend_date`,
      ...tickers,
    ).map((d) => ({ ...d, distributionType: d.distributionType || null }));
  }

  async startRun(at: string): Promise<number> {
    const result = this.db.prepare("INSERT INTO refresh_runs (started_at) VALUES (?)").run(at);
    return Number(result.lastInsertRowid);
  }

  async finishRun(id: number, at: string, r: { tickers: number; notFound: string[]; error: string | null }): Promise<void> {
    this.run(
      "UPDATE refresh_runs SET finished_at = ?, tickers = ?, not_found = ?, error = ? WHERE id = ?",
      at,
      r.tickers,
      JSON.stringify(r.notFound),
      r.error,
      id,
    );
  }

  async lastRun(): Promise<RefreshRun | null> {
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
