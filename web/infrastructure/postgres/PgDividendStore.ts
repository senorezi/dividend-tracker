import type pg from "pg";
import type {
  DividendStore,
  MarketDataUpdate,
  RefreshRun,
  StoredPrice,
  StoreReader,
  StoreWriter,
} from "../../core/application/dividendPorts";
import type { Account, AccountHoldings, DividendRecord, Holding } from "../../core/domain/dividends";
import { transaction } from "./pool";

/** The `dividends` database: the owner's accounts and holdings, prices, dividends and the fetch log. */
export class PgDividendStore implements DividendStore {
  constructor(private readonly pool: pg.Pool) {}

  reading<T>(work: (db: StoreReader) => Promise<T>): Promise<T> {
    // Repeatable read: every question is answered from the moment of the first one.
    return transaction(this.pool, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", (db) => work(new Tables(db)));
  }

  changing<T>(work: (db: StoreWriter) => Promise<T>): Promise<T> {
    return transaction(this.pool, "BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE", async (db) => {
      // One change at a time: another one waits here until this is kept or undone, then sees
      // it. Reading doesn't wait.
      await db.query("LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE");
      return work(new Tables(db));
    });
  }
}

/** The questions and changes themselves, inside the open transaction. */
class Tables implements StoreWriter {
  constructor(private readonly db: pg.PoolClient) {}

  private async all<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.db.query<T>(sql, params)).rows;
  }

  async accounts(): Promise<AccountHoldings[]> {
    const accounts = await this.all<Account>("SELECT id, name FROM accounts ORDER BY id");
    const held = await this.all<Holding & { accountId: number }>(
      `SELECT account_id AS "accountId", ticker, shares, avg_cost AS "avgCost" FROM holdings ORDER BY account_id, ticker`,
    );
    return accounts.map(({ id, name }) => ({
      id,
      name,
      holdings: held
        .filter((h) => h.accountId === id)
        .map(({ ticker, shares, avgCost }) => ({ ticker, shares, avgCost })),
    }));
  }

  async addAccount(name: string, at: string): Promise<number> {
    const [row] = await this.all<{ id: number }>("INSERT INTO accounts (name, created_at) VALUES ($1, $2) RETURNING id", [name, at]);
    return row.id;
  }

  async renameAccount(id: number, name: string): Promise<void> {
    await this.db.query("UPDATE accounts SET name = $2 WHERE id = $1", [id, name]);
  }

  async removeAccount(id: number): Promise<void> {
    await this.db.query("DELETE FROM accounts WHERE id = $1", [id]);
  }

  async saveHolding(accountId: number, h: Holding, at: string): Promise<void> {
    await this.db.query(
      `INSERT INTO holdings (account_id, ticker, shares, avg_cost, updated_at) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (account_id, ticker) DO UPDATE SET shares = excluded.shares, avg_cost = excluded.avg_cost,
         updated_at = excluded.updated_at`,
      [accountId, h.ticker, h.shares, h.avgCost, at],
    );
  }

  async removeHolding(accountId: number, ticker: string): Promise<void> {
    await this.db.query("DELETE FROM holdings WHERE account_id = $1 AND ticker = $2", [accountId, ticker]);
  }

  async saveMarketData(u: MarketDataUpdate): Promise<void> {
    await this.db.query("DELETE FROM dividends WHERE ticker = ANY ($1)", [u.tickers]);
    // The last report of a dividend counts. One INSERT can't change the same row twice, so
    // that's settled here. ON CONFLICT is for a ticker that wasn't in u.tickers.
    const once = [
      ...new Map(u.dividends.map((d) => [JSON.stringify([d.ticker, d.exDividendDate, d.distributionType]), d])).values(),
    ];
    await this.db.query(
      `INSERT INTO dividends (ticker, ex_dividend_date, pay_date, declaration_date, cash_amount, frequency, distribution_type)
       SELECT * FROM unnest($1::text[], $2::date[], $3::date[], $4::date[], $5::numeric[], $6::integer[], $7::text[])
       ON CONFLICT ON CONSTRAINT dividends_once DO UPDATE SET pay_date = excluded.pay_date,
         declaration_date = excluded.declaration_date, cash_amount = excluded.cash_amount, frequency = excluded.frequency`,
      [
        once.map((d) => d.ticker),
        once.map((d) => d.exDividendDate),
        once.map((d) => d.payDate),
        once.map((d) => d.declarationDate),
        once.map((d) => d.cashAmount),
        once.map((d) => d.frequency),
        once.map((d) => d.distributionType || null),
      ],
    );
    // Not found: keep the last known close, so a day without trading doesn't erase it.
    await this.db.query(
      `INSERT INTO prices (ticker, close, as_of, status, fetched_at)
       SELECT ticker, close, CASE WHEN close IS NOT NULL THEN $3::date END,
         CASE WHEN close IS NULL THEN 'not_found' ELSE 'ok' END, $4
       FROM unnest($1::text[], $2::numeric[]) AS fetched (ticker, close)
       ON CONFLICT (ticker) DO UPDATE SET close = coalesce(excluded.close, prices.close),
         as_of = coalesce(excluded.as_of, prices.as_of), status = excluded.status, fetched_at = excluded.fetched_at`,
      [u.tickers, u.tickers.map((t) => u.closes.get(t) ?? null), u.asOf, u.fetchedAt],
    );
  }

  prices(tickers: string[]): Promise<StoredPrice[]> {
    return this.all<StoredPrice>(
      `SELECT ticker, close, as_of AS "asOf", status, fetched_at AS "fetchedAt" FROM prices
       WHERE ticker = ANY ($1) ORDER BY ticker`,
      [tickers],
    );
  }

  dividends(tickers: string[]): Promise<DividendRecord[]> {
    return this.all<DividendRecord>(
      `SELECT ticker, ex_dividend_date AS "exDividendDate", pay_date AS "payDate", declaration_date AS "declarationDate",
         cash_amount AS "cashAmount", frequency, distribution_type AS "distributionType"
       FROM dividends WHERE ticker = ANY ($1) ORDER BY ticker, ex_dividend_date, distribution_type NULLS FIRST`,
      [tickers],
    );
  }

  async startRun(at: string): Promise<number> {
    const [row] = await this.all<{ id: number }>("INSERT INTO refresh_runs (started_at) VALUES ($1) RETURNING id", [at]);
    return row.id;
  }

  async finishRun(id: number, at: string, r: { tickers: number; notFound: string[]; error: string | null }): Promise<void> {
    await this.db.query("UPDATE refresh_runs SET finished_at = $2, tickers = $3, not_found = $4, error = $5 WHERE id = $1", [
      id,
      at,
      r.tickers,
      r.notFound,
      r.error,
    ]);
  }

  async lastRun(): Promise<RefreshRun | null> {
    const [row] = await this.all<RefreshRun>(
      `SELECT id, started_at AS "startedAt", finished_at AS "finishedAt", tickers, not_found AS "notFound", error
       FROM refresh_runs ORDER BY id DESC LIMIT 1`,
    );
    return row ?? null;
  }
}
