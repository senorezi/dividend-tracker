// Applies migrations/NNNN_name.sql in order, each in its own transaction, and records them
// in schema_migrations so each runs once. To change a table, add a file; never edit one
// that a database already has.
//
//   DIVIDENDS_DATABASE_URL=postgresql:///dividends node database/migrate.mjs
//
// Plain JavaScript, because deploy.sh runs it as it is, without a build.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { checkedAddress } from "./address.mjs";

export const MIGRATIONS = fileURLToPath(new URL("./migrations", import.meta.url));
/** pg_advisory_lock: one migrator at a time per database. */
const LOCK = 7_315_020;

/** @param {string} folder */
function numbered(folder) {
  const files = readdirSync(folder).filter((f) => f.endsWith(".sql")).sort();
  const wrong = files.find((f) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(f));
  if (wrong) throw new Error(`${wrong}: migrations are named NNNN_name.sql`);
  const twice = files.find((f, i) => files[i - 1]?.slice(0, 4) === f.slice(0, 4));
  if (twice) throw new Error(`Two migrations are numbered ${twice.slice(0, 4)}`);
  if (files.length === 0) throw new Error("There are no migrations");
  return files;
}

/**
 * The files this database hasn't had yet.
 * @param {pg.Client} client
 * @param {string} [folder]
 * @returns {Promise<string[]>}
 */
export async function pending(client, folder = MIGRATIONS) {
  const files = numbered(folder);
  const { rows } = await client.query("SELECT to_regclass('public.schema_migrations') IS NOT NULL AS made");
  if (!rows[0].made) return files;
  const done = await client.query("SELECT name FROM public.schema_migrations");
  const names = new Set(done.rows.map((r) => r.name));
  return files.filter((f) => !names.has(f));
}

/**
 * Applies what's missing and answers with the names. A file that fails is undone entirely
 * and stops the run; the ones before it stay.
 * @param {pg.Client} client
 * @param {string} [folder]
 * @returns {Promise<string[]>}
 */
export async function migrate(client, folder = MIGRATIONS) {
  await client.query("SELECT pg_advisory_lock($1)", [LOCK]);
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const missing = await pending(client, folder);
    for (const name of missing) {
      await client.query("BEGIN");
      try {
        await client.query(readFileSync(path.join(folder, name), "utf8"));
        await client.query("INSERT INTO public.schema_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`${name}: ${err instanceof Error ? err.message : err}`, { cause: err });
      }
    }
    return missing;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK]);
  }
}

/**
 * Connects to DIVIDENDS_DATABASE_URL, runs `work` and reports a failure by its message
 * alone: an address can hold a password.
 * @param {(client: pg.Client) => Promise<void>} work
 */
export async function command(work) {
  let client;
  try {
    const connectionString = checkedAddress("DIVIDENDS_DATABASE_URL", process.env.DIVIDENDS_DATABASE_URL);
    client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
    await client.connect();
    await work(client);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await command(async (client) => {
    const applied = await migrate(client);
    console.log(applied.length ? `applied ${applied.join(", ")}` : "the tables are up to date");
  });
}
