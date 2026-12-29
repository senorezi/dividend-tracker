// A throwaway Postgres database with the site's tables, for the tests that need one.
//
// It reads DIVIDENDS_TEST_DATABASE_URL from the environment or web/.env.local, and fails
// without it instead of skipping: a green run must mean the queries were really tested.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { checkedAddress } from "@/database/address.mjs";
import { migrate } from "@/database/migrate.mjs";
import { openPool } from "@/infrastructure/postgres/pool";

const SETTING = "DIVIDENDS_TEST_DATABASE_URL";

function baseUrl(): string {
  const file = path.join(__dirname, "..", "..", ".env.local");
  const fromFile = existsSync(file) ? readFileSync(file, "utf8").match(new RegExp(`^${SETTING}=(.+)$`, "m"))?.[1].trim() : "";
  const url = process.env[SETTING] || fromFile;
  if (!url) throw new Error(`${SETTING} isn't set. These tests need Postgres: see "Setting up Postgres" in docs/dividend-tracker.md.`);
  return checkedAddress(SETTING, url);
}

/** Runs SQL next to the test databases, on the one in the setting. */
export async function onServer(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  const client = new pg.Client({ connectionString: baseUrl() });
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
}

export type TestDatabase = {
  name: string;
  url: string;
  /** As the website connects. */
  pool: pg.Pool;
  /** As the owner connects, to set things up and look at them. */
  client: pg.Client;
  /** Empties the tables, back to how a new database starts. */
  reset: () => Promise<void>;
  drop: () => Promise<void>;
};

export async function createTestDatabase({ tables = true } = {}): Promise<TestDatabase> {
  const name = `dividends_test_${randomUUID().slice(0, 13).replaceAll("-", "")}`;
  await onServer(`CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8'`);
  const address = new URL(baseUrl());
  address.pathname = `/${name}`;
  const url = address.href;
  const client = new pg.Client({ connectionString: url });
  client.on("error", () => {}); // a test may end every connection
  await client.connect();
  if (tables) await migrate(client);
  const pool = openPool(url);
  return {
    name,
    url,
    pool,
    client,
    reset: async () => {
      await client.query("TRUNCATE accounts, holdings, prices, dividends, refresh_runs RESTART IDENTITY");
      await client.query("INSERT INTO accounts (name, created_at) VALUES ('Individual Brokerage', now())");
    },
    drop: async () => {
      await pool.end();
      await client.end().catch(() => {});
      // Not WITH (FORCE): that fails when Postgres's own autovacuum is in there. This waits for it.
      await onServer(`DROP DATABASE ${name}`);
    },
  };
}
