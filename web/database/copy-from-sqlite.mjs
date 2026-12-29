// The one-time move from dividends.db: copies every row into an empty Postgres database and
// compares each one before keeping any of it. Prints counts, never holdings.
//
//   DIVIDENDS_DATABASE_URL=postgresql:///dividends node database/copy-from-sqlite.mjs PATH
//
// Reads the file, never changes it. Removed with the rest of SQLite (phase 4 of
// docs/updates/2026-12-28-postgres-plan.md).
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { command, pending } from "./migrate.mjs";

/** The schema steps the site's last SQLite version makes (SCHEMA_STEPS in dividendSchema.ts). */
const FILE_VERSION = 2;

const time = (/** @type {string | null} */ t) => (t === null ? null : new Date(t).toISOString());

/** Each table: how a row reads in the file, and in Postgres, in the same form and order. */
const TABLES = [
  {
    name: "accounts",
    from: "SELECT id, name, created_at FROM accounts ORDER BY id",
    row: (r) => ({ id: r.id, name: r.name, created_at: time(r.created_at) }),
    back: "SELECT id, name, created_at FROM accounts ORDER BY id",
  },
  {
    name: "holdings",
    from: "SELECT account_id, ticker, shares, avg_cost, updated_at FROM holdings ORDER BY account_id, ticker",
    row: (r) => ({ ...r, shares: Number(r.shares), avg_cost: Number(r.avg_cost), updated_at: time(r.updated_at) }),
    back: "SELECT account_id, ticker, shares, avg_cost, updated_at FROM holdings ORDER BY account_id, ticker",
  },
  {
    name: "prices",
    from: "SELECT ticker, close, as_of, status, fetched_at FROM prices ORDER BY ticker",
    row: (r) => ({ ...r, close: r.close === null ? null : Number(r.close), fetched_at: time(r.fetched_at) }),
    back: "SELECT ticker, close, as_of::text, status, fetched_at FROM prices ORDER BY ticker",
  },
  {
    name: "dividends",
    from: `SELECT ticker, ex_dividend_date, pay_date, declaration_date, cash_amount, frequency,
             nullif(distribution_type, '') AS distribution_type
           FROM dividends ORDER BY ticker, ex_dividend_date, distribution_type`,
    row: (r) => ({ ...r, cash_amount: Number(r.cash_amount) }),
    back: `SELECT ticker, ex_dividend_date::text, pay_date::text, declaration_date::text, cash_amount, frequency,
             distribution_type
           FROM dividends ORDER BY ticker, dividends.ex_dividend_date, distribution_type NULLS FIRST`,
  },
  {
    name: "refresh_runs",
    from: "SELECT id, started_at, finished_at, tickers, not_found, error FROM refresh_runs ORDER BY id",
    row: (r) => ({
      ...r,
      started_at: time(r.started_at),
      finished_at: time(r.finished_at),
      not_found: typeof r.not_found === "string" ? JSON.parse(r.not_found) : (r.not_found ?? []),
    }),
    back: "SELECT id, started_at, finished_at, tickers, not_found, error FROM refresh_runs ORDER BY id",
  },
];

/** Everything in the file, at one moment. @param {string} file */
function readFile(file) {
  if (!existsSync(file)) throw new Error(`There's no file ${file}`);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("BEGIN");
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version !== FILE_VERSION) {
      throw new Error(`The file is at schema version ${version}, not ${FILE_VERSION}: open it once with the website first`);
    }
    const tables = TABLES.map((t) => ({ ...t, rows: db.prepare(t.from).all().map((r) => t.row({ ...r })) }));
    // The highest account number ever used, which can be a removed account's.
    const lastAccount = Number(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'accounts'").get()?.seq ?? 0);
    return { tables, lastAccount };
  } finally {
    db.close();
  }
}

/**
 * Copies the file into the empty database behind `client`, all of it or none. Answers with
 * each table's row count.
 * @param {string} file
 * @param {import("pg").Client} client
 * @returns {Promise<Record<string, number>>}
 */
export async function copyFromSqlite(file, client) {
  const { tables, lastAccount } = readFile(file);
  if ((await pending(client)).length) throw new Error("The database's tables aren't up to date: run migrate.mjs first");
  await client.query("BEGIN");
  try {
    await client.query("LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE");
    const { rows } = await client.query(`SELECT (SELECT count(*) FROM accounts) <= 1 AND NOT EXISTS (SELECT FROM holdings)
      AND NOT EXISTS (SELECT FROM prices) AND NOT EXISTS (SELECT FROM dividends) AND NOT EXISTS (SELECT FROM refresh_runs) AS empty`);
    if (!rows[0].empty) throw new Error("The database already has data: nothing was copied");
    await client.query("DELETE FROM accounts"); // the one every new database starts with

    for (const { name, rows } of tables) {
      for (const row of rows) {
        const columns = Object.keys(row);
        await client.query(
          `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")})`,
          Object.values(row),
        );
      }
    }
    const lastRun = Math.max(0, ...tables[4].rows.map((r) => r.id));
    for (const [table, last] of /** @type {[string, number][]} */ ([["accounts", lastAccount], ["refresh_runs", lastRun]])) {
      if (last) await client.query("SELECT setval(pg_get_serial_sequence($1, 'id'), $2)", [table, last]);
    }

    for (const { name, rows, row, back } of tables) {
      const copied = (await client.query(back)).rows.map((r) => row({ ...r }));
      if (copied.length !== rows.length) throw new Error(`${name}: ${rows.length} rows in the file, ${copied.length} copied`);
      const different = rows.findIndex((r, i) => !isDeepStrictEqual({ ...r }, { ...copied[i] }));
      if (different >= 0) throw new Error(`${name}: row ${different + 1} isn't the same after copying`);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
  return Object.fromEntries(tables.map((t) => [t.name, t.rows.length]));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await command(async (client) => {
    if (!process.argv[2]) throw new Error("usage: copy-from-sqlite.mjs PATH");
    const counts = await copyFromSqlite(process.argv[2], client);
    console.log("Copied, and every row is equal:");
    for (const [table, count] of Object.entries(counts)) console.log(`  ${table.padEnd(14)}${String(count).padStart(5)}`);
  });
}
