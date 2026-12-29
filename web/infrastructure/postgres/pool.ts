import pg from "pg";
import { checkedAddress } from "../../database/address.mjs";

const { builtins } = pg.types;
const defaultTimestamp = pg.types.getTypeParser(builtins.TIMESTAMPTZ) as (text: string) => Date;

/** How values arrive, where pg's own choice doesn't fit the page: it keeps numeric as text, and a date as a local-time Date. */
const PARSERS = new Map<number, (text: string) => unknown>([
  [builtins.NUMERIC, Number],
  [builtins.DATE, (text) => text], // YYYY-MM-DD
  [builtins.TIMESTAMPTZ, (text) => defaultTimestamp(text).toISOString()],
]);

/**
 * A small pool of connections:
 * - every transaction is read-only unless it says otherwise, whatever the role may do;
 * - a query over 5 seconds is cancelled, and so is waiting that long for a connection.
 */
export function openPool(databaseUrl: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString: checkedAddress("DIVIDENDS_DATABASE_URL", databaseUrl),
    application_name: "dividend-tracker-web",
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    options: "-c default_transaction_read_only=on -c statement_timeout=5000 -c timezone=UTC",
    types: {
      getTypeParser: ((oid: number, format?: "text" | "binary") =>
        PARSERS.get(oid) ?? pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser,
    },
  });
  // An idle connection breaks when Postgres restarts. Without a listener that would stop
  // the whole website; with one, the pool drops the connection and opens another.
  pool.on("error", (err) => console.error("An idle database connection was lost:", err.message));
  return pool;
}

/** Runs `work` in a transaction opened with `begin`: all of it is kept, or none. */
export async function transaction<T>(pool: pg.Pool, begin: string, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  let broken: Error | undefined;
  try {
    await db.query(begin);
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (err) {
    // If even this fails the connection is gone, so the pool must not hand it out again.
    await db.query("ROLLBACK").catch((lost: Error) => (broken = lost));
    throw err;
  } finally {
    db.release(broken);
  }
}
