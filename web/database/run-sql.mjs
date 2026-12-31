// Runs one file of SQL on the database. In k3s it sets the website's rights after each
// migration; on the server deploy.sh does that with psql.
//
//   DIVIDENDS_DATABASE_URL=postgresql:///dividends node database/run-sql.mjs database/web-grants.sql
import { readFileSync } from "node:fs";
import { command } from "./migrate.mjs";

const file = process.argv[2];

await command(async (client) => {
  if (!file) throw new Error("Name the file to run.");
  await client.query(readFileSync(file, "utf8"));
  console.log(`ran ${file}`);
});
