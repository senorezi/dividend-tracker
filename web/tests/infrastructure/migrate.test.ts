import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { migrate, MIGRATIONS, pending } from "@/database/migrate.mjs";
import { createTestDatabase, type TestDatabase } from "../support/database";

let db: TestDatabase;
let dir: string;
beforeEach(async () => {
  db = await createTestDatabase({ tables: false });
  dir = mkdtempSync(path.join(tmpdir(), "migrations-"));
});
afterEach(async () => {
  await db.drop();
  rmSync(dir, { recursive: true, force: true });
});
const file = (name: string, sql: string) => writeFileSync(path.join(dir, name), sql);
const made = async (table: string) => (await db.client.query("SELECT to_regclass($1) IS NOT NULL AS yes", [table])).rows[0].yes as boolean;

describe("migrate", () => {
  it("makes the site's tables once", async () => {
    expect(await pending(db.client)).toEqual(["0001_tables.sql"]);
    expect(await migrate(db.client)).toEqual(["0001_tables.sql"]);
    expect(await migrate(db.client)).toEqual([]);
    expect((await db.client.query("SELECT id, name FROM accounts")).rows).toEqual([{ id: 1, name: "Individual Brokerage" }]);
  });

  it("applies only what's missing, in order", async () => {
    file("0001_a.sql", "CREATE TABLE a (n integer)");
    await migrate(db.client, dir);
    file("0010_c.sql", "INSERT INTO b VALUES (1)");
    file("0002_b.sql", "CREATE TABLE b (n integer)");
    expect(await migrate(db.client, dir)).toEqual(["0002_b.sql", "0010_c.sql"]);
  });

  it("undoes a file that fails, keeps the ones before it, and can go on once it's fixed", async () => {
    file("0001_a.sql", "CREATE TABLE a (n integer)");
    file("0002_b.sql", "CREATE TABLE b (n integer); SELECT nope");
    await expect(migrate(db.client, dir)).rejects.toThrow(/^0002_b\.sql: .*nope/);
    expect([await made("a"), await made("b")]).toEqual([true, false]);
    file("0002_b.sql", "CREATE TABLE b (n integer)");
    expect(await migrate(db.client, dir)).toEqual(["0002_b.sql"]);
  });

  it("runs once when two start together", async () => {
    const other = new pg.Client({ connectionString: db.url });
    await other.connect();
    const both = await Promise.all([migrate(db.client, MIGRATIONS), migrate(other, MIGRATIONS)]);
    await other.end();
    expect(both.map((names) => names.length).sort()).toEqual([0, 1]);
  });

  it("refuses badly named files", async () => {
    file("tables.sql", "SELECT 1");
    await expect(migrate(db.client, dir)).rejects.toThrow(/NNNN_name/);
    rmSync(path.join(dir, "tables.sql"));
    file("0001_a.sql", "SELECT 1");
    file("0001_b.sql", "SELECT 1");
    await expect(migrate(db.client, dir)).rejects.toThrow(/Two migrations are numbered 0001/);
  });
});
