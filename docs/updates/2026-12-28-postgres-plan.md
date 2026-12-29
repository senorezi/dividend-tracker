# Plan: move the Dividend Tracker from SQLite to PostgreSQL

Status (2026-12-28, phases 1 to 3 approved the same day, with a separate owner account):

| Phase | Status |
|---|---|
| 1 (the site waits for its database, and changes happen one at a time; still SQLite) | **Live since 2026-12-28.** |
| 2 (Postgres: tables, adapter, tests, the copy) | **Live since 2026-12-28.** |
| 3 (the server: setup, backup, switching over) | **Done 2026-12-28, 9:06 PM Eastern.** The live site runs on Postgres. Still to do: the owner's look at the page, signed in (step 7). |
| 4 (remove SQLite, a week after the switch) | **Not started.** From 2027-01-04, and only when the owner says so. |

Parts touched: this repository's data layer, tests, CI, scripts and server setup. Two sentences change in the portfolio, and one in Job Tracker. No change to the page, sign-in, the daily fetch's schedule or the address.

## Goal

| | Now | After |
|---|---|---|
| Data | `dividends.db`, a file the website owns | Postgres database `dividends`, on the server's Postgres 18, beside the other two projects' |
| What the website may do | Anything to the file, its tables included | Read, and change rows. It can't change or drop a table |
| Shares and costs | Floating-point numbers (`REAL`) | Exact decimals (`numeric`) |
| Dates and times | Text | `date` and `timestamptz` |
| Table changes | Run by the website when it opens the file | Numbered SQL files, run once each by `deploy.sh` before the restart |
| Backup | A copy of the file, gzip | `pg_dump`, read back to check it |
| The page | | The same page, the same numbers |

**Why, honestly:** not speed or size. The site has one user and under a hundred rows, and [ADR 0004](../adr/0004-sqlite-owned-by-the-website.md) chose SQLite for good reasons. What it gains: the database itself limits what the website can do, all three projects are set up, backed up and restored the same way, and the server no longer has two kinds of database. What it costs: tests and development need Postgres running.

## What the investigation found

**The rules rely on SQLite answering at once.** "At most 5 accounts", "at least one", "50 holdings" and "only one fetch at a time" are each a look, then a write (`dividendUseCases.ts`). SQLite answers without waiting, so nothing can come between the two. Postgres makes the code wait, and another request can. Tried on 2026-12-28 on a throwaway Postgres 18.6 database with made-up rows, by making two requests overlap:

| Two "add account" requests at 4 accounts | Accounts afterwards |
|---|---|
| Written the way it is today | **6** |
| With a lock around the look and the write | 5 |

It would take two windows or a double click, so it's rare. But "at least one account" is something the page depends on. A test that only sends requests together isn't enough: 100 such pairs never overlapped badly. The test has to hold the first request open.

**The page is read in several questions.** Accounts, holdings, prices, dividends and the last fetch are separate queries. Today nothing can change between them. In Postgres they need one shared snapshot, or a page could mix old prices with new dividends.

**`pg` returns three types differently from SQLite.** `numeric` and `bigint` arrive as text, and a `date` arrives as a local-time `Date`, which can land on the wrong day. The adapter has to convert them. `numeric` loses nothing: 20,000 made-up numbers came back exactly the same.

**One insert can't hold the same dividend twice.** SQLite's `INSERT OR REPLACE` keeps the last one. Postgres refuses the whole statement ("cannot affect row a second time"), so the adapter keeps the last one itself.

**A removed account's number is never used again,** so an old window can't write to a newer account. The copy has to carry over SQLite's counter (`sqlite_sequence`), not only the highest number in use.

**The server is ready.** Postgres 18 runs with no network port. Each project's database refuses other projects' accounts (checked 2026-12-28), and 2.8 GB of memory is available. `dividends.db` has both schema steps, 7 prices, 39 dividends and 8 fetches, none unfinished. Every stored date and time has the expected shape.

**Little code touches the database.** One adapter, `composition.ts`, one setting, and the two ports. The routes only need to wait for their answers.

**Checks before any change (2026-12-28):** 220 tests in 29 files pass; the type check and lint are clean.

## Plan

Each phase works on its own. Phases 1 and 2 stay on a local branch, `postgres`, until phase 3 is approved.

### Phase 1: the site waits, and changes happen one at a time

Still on SQLite. Nothing a visitor or the owner sees changes.

1. **`core/application/dividendPorts.ts`:** the two stores become one port with two ways in:

   ```ts
   interface DividendStore {
     /** Everything `work` reads is from one moment. */
     reading<T>(work: (db: StoreReader) => Promise<T>): Promise<T>;
     /** One change at a time; all of it is kept, or none. */
     changing<T>(work: (db: StoreWriter) => Promise<T>): Promise<T>;
   }
   ```

   All methods return promises. `accountsWithHoldings()` replaces one holdings query per account.
2. **`core/application/dividendUseCases.ts`:** each rule and its write go in one `changing`. The daily fetch uses two, one to record its start and one to save, and holds nothing while it waits for Massive.
3. **`infrastructure/sqlite/SqliteDividendStore.ts`:** implements the port. A queue keeps another request out while a change waits.
4. **`app/api/_lib/`:** `respondPrivate` and the four response helpers wait for the work, so a late failure still gets a 400 or a plain 500, never an unhandled error.

**Tests:** `respond.test.ts` (a rejected promise becomes a 400 or a 500, still `private, no-store`); `dividendUseCases.test.ts` (async fakes; a 6th account, a 51st holding, removing the last account and a second fetch, each with the first request held open); `SqliteDividendStore.test.ts` (a failed change leaves nothing behind; a second change waits).

### Phase 1 results

Built 2026-12-28 as planned.

- **Tests:** 234 in 30 files pass (220 before). `dividendStore.test.ts` is new: what any store must do. The type check and lint are clean.
- **Same answers:** the old and new code, on two copies of the PC's `dividends.db`, gave the same answer to all 44 requests: reading, adding, renaming, removing, and refused ones.
- **The overlap tests catch the problem:** with waiting in line taken out, 6 use case tests and 2 store tests fail.

### Phase 2: Postgres

1. **`web/database/migrations/0001_tables.sql` (new):** the same five tables:
   - `shares`, `avg_cost`, `close` and `cash_amount` as `numeric`, with checks: shares above 0, cost not negative.
   - Account names unique whatever their case, by an index on `lower(name)`.
   - Dividends unique with an empty type counted as a value (`NULLS NOT DISTINCT`), so `''` no longer stands for "unknown".
   - `not_found` as a list of text instead of JSON.
   - The first account, "Individual Brokerage".
2. **`web/database/migrate.mjs` (new):** applies each numbered file once, one run at a time, each in its own transaction. The same rules as in the other two projects.
3. **`infrastructure/postgres/pool.ts`, `PgDividendStore.ts` (new):** at most 5 connections, 5 seconds per query, read-only unless inside `changing`. `reading` uses one snapshot (`REPEATABLE READ`); `changing` locks `accounts` first.
4. **`infrastructure/config.ts`, `composition.ts`:** a setting, `DIVIDENDS_DATABASE_URL`. When it's set the site uses Postgres; empty, the file.
5. **`web/database/copy-from-sqlite.mjs` (new, removed in phase 4):** opens the file read-only, fills empty tables in one transaction, carries over the account counter, and compares every row. It prints counts, never holdings.

**Tests:** the store's tests run on both databases, so both must give the same answers. New: numbers, dates and times come back unchanged; the overlaps from phase 1 on real Postgres; a snapshot while a fetch is saved; Postgres restarting; migrations (once each, a failing one leaves nothing); the copy (a changed row is caught, a non-empty database is refused, the counter carries over). They need `DIVIDENDS_TEST_DATABASE_URL` and fail with instructions without it, rather than being skipped. CI gets a Postgres 18 service, as in Job Tracker.

### Phase 2 results

Built 2026-12-28.

- **Tests:** 270 in 33 files pass, in 11 seconds; the database tests ran five times in a row without a failure. The type check, lint and build are clean.
- **The scripts, run for real** on a throwaway database with a copy of the PC's file: migrate twice, copy (49 rows, all equal), and refusals for a database without tables, one with data, a wrong password and a bad address. No message repeats a password.
- **The lock matters:** without it, the tests that hold a change open fail.

**Different from the plan:**

- `web/database/address.mjs` is new: the site, the scripts and the tests check an address the same way.
- Tickers sort byte by byte (`COLLATE "C"`), so the PC and the server list them in the same order.
- The first version of the shared overlap test passed on Postgres even without the lock. It waited 50 ms, and opening a second connection takes 55. It now waits until the second change finishes or is clearly held back.
- The tests ran with the PC's `tracker` role, because the `dividends` role doesn't exist yet. They only made and dropped their own databases.

**Not checked yet:** the built site answering from Postgres. That's the rehearsal in phase 3.

### Phase 3: the server

**Three accounts, each with only what it needs:**

| Account | May |
|---|---|
| `dividends-owner` (new) | Own the tables. Used only during a deploy: tests and migrations |
| `dividends` (the website) | Connect to `dividends`, read, and change rows. Read-only unless a change asks otherwise |
| `dividends-backup` | Read everything in `dividends`, change nothing |

- **`scripts/server-setup.sql`, `web-grants.sql`, `check-rights.sh` (new):** the roles and database, the website's rights, and a check on every deploy that the website can't drop a table and that neither account can open another project's database.
- **`scripts/server-setup.sh`:** checks that Postgres is there (the portfolio's shared base installs it), makes the account and runs the SQL.
- **`scripts/deploy.sh`:** tests as `dividends-owner` in throwaway databases, build, migrate, rights, check, restart.
- **`scripts/backup-db.sh`:** `pg_dump`, read back with `pg_restore`, newest 7 kept. The SQLite backups stay until phase 4.
- **systemd units:** the website starts after Postgres. In phase 4 it loses its right to write to the disk at all.

**The switch,** between 10:00 AM and 11:00 PM Eastern, away from every project's daily jobs. Stop at the first step that isn't right:

1. Set up and deploy. The site stays on SQLite.
2. Rehearse: copy into a throwaway database, run the same build on a spare port reading it, and compare its sample page with the live one.
3. Stop the website and take a last SQLite backup. Stopping it means no edit can be lost during the copy.
4. Copy. Every row must be equal.
5. Fill in the setting and start the website. Steps 3 to 5 should take under a minute.
6. Run the daily fetch and a backup by hand. Restore that backup into a throwaway database and count its rows.
7. You sign in, look at each tab, then change a holding and change it back.

**Going back:** empty the setting and restart. `dividends.db` still holds everything up to the switch. Unlike Past Discounts, which can fetch its emails again, **holdings you change after the switch would have to be typed in again.**

**Tests:** ShellCheck, and the scripts on a temporary Postgres on the PC with made-up holdings, including each right removed in turn, a failed backup and a restore.

### Phase 3 results

Done 2026-12-28, between 9:00 and 9:10 PM Eastern.

- **The switch:** the site was down for about 2 seconds. Every row was equal: 2 accounts, 10 holdings, 7 prices, 39 dividends, 8 fetches. The rows were copied from the last SQLite backup, so that backup was proved good too.
- **The rehearsal:** the same build on two spare ports, one on a Postgres copy and one on a SQLite copy, gave the same answer to all 19 requests, signed in and out, changes and refusals included. The sample was also the same as the live site's. Both copies were deleted.
- **Afterwards, by hand:** a daily fetch (13 tickers, 72 dividends, none missing, no error), then a backup, restored into a throwaway database: every table identical.
- **The scripts,** on a temporary Postgres on the PC with made-up holdings: `check-rights.sh` caught all 12 things broken on purpose (a right too many or too few, another project's database opened, Postgres stopped), and the restore steps in the manual were run as written, apart from the service commands. ShellCheck is clean in CI.
- **Tests:** 270 in 33 files pass on the PC, in CI and on the server; the type check, lint and build are clean.
- **The portfolio** says Postgres in all three places, live the same evening.

**Different from the plan:**

- The nightly backup still backs up `dividends.db` as well, so going back stays covered until phase 4.
- The copy ran from the last SQLite backup instead of the live file, which `dividends-owner` can't open.

**Not done:** the note in Job Tracker's ADR 0001 still says this site is on SQLite.

### Phase 4: remove SQLite

At least a week after the switch, with 7 good fetches and backups, and only when you say so. Remove the SQLite adapter and its tests, the copy script, the second half of `backup-db.sh`, `DIVIDENDS_DB` and the website's write access to its data folder. **Deleting `dividends.db` and the SQLite backups needs a separate yes.** Past Discounts removes its SQLite from 2027-01-04, so both can be done together.

## Privacy

- Holdings stay in their own database. The other projects' accounts can't connect to it, and it can't connect to theirs.
- The repository is public: no password, holding or server address in code, tests, output or this plan. Test data is made up.
- Backups hold holdings, so only `dividends-backup` can open them, as now.

## Rollout

**Steps only you can do:**

1. Before phase 2, on the PC. This asks for the `postgres` password, then for a new one for `dividends`, and shows neither:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE ROLE dividends LOGIN CREATEDB;" -c "CREATE DATABASE dividends OWNER dividends;" -c "\password dividends"
   ```

   Then add `DIVIDENDS_TEST_DATABASE_URL=postgresql://dividends:<password>@localhost:5432/dividends` to `web/.env.local`.
2. Approve phase 3 (merge, push and the server steps), and later phase 4 and its deletions.
3. After the switch, on the PC: set `DIVIDENDS_DATABASE_URL` in `web/.env.local` and restart the dev server.

**Other repositories, after the switch:**

- `carl-castillo-portfolio`: the Dividend Tracker's page and diagram say "SQLite" in three places.
- `job-tracker`: the note in ADR 0001 ends "The Dividend Tracker is still on SQLite."

## Docs to update

- `docs/adr/0006-postgres-for-the-portfolio-data.md` (new), which supersedes 0004; the table in `docs/adr/README.md`.
- `docs/dividend-tracker.md`: Layout, Run it, Tests, "dividends.db" (becomes "Database"), Files, Server (roles, settings, deploy, restore), History.
- `README.md` (the diagram, the folders, running the tests), `CLAUDE.md` (layout, tests, private files), `docs/STATUS.md`.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Its own database, or a schema in another project's? | Its own | An account that can't connect can't leak or break anything, whatever its rights inside |
| Who changes the tables? | A separate owner account, at deploy time | The website is the part open to the internet. It never needs to change a table |
| Keep both databases for a week? | Yes, as with Past Discounts | A way back in seconds, and the same tests check both |
| `numeric` or floating point? | `numeric` for storage; the page's math stays as it is | Money belongs in exact decimals. Changing the math would change what's tested today for no visible gain |
| How are changes kept apart? | One lock, one change at a time | One owner makes a few changes a week. Finer locking would be harder to get right, for nothing |
| An ORM (Prisma, Drizzle)? | No, plain SQL with `pg` | The other two projects do the same, and there are about 15 short queries |
| A script to copy the server's data to the PC? | No | It would put real holdings on the PC. The PC's own file can be copied once instead |

## Questions for you

1. **Go ahead with phases 1 and 2?** Both stay on a local branch: nothing is pushed and the server isn't touched. I'd ask again before phase 3.
2. **Is a separate owner account on the server fine?** I recommend it. The simpler choice is letting the website own its tables, as it does now.

## Files to change

| File | Change | Phase |
|---|---|---|
| `web/core/application/dividendPorts.ts`, `dividendUseCases.ts` | `reading` and `changing`; async | 1 |
| `web/app/api/_lib/respond.ts`, `portfolio.ts`, `holdings.ts`, `accounts.ts` | Wait for the work | 1 |
| `web/infrastructure/sqlite/SqliteDividendStore.ts` | The new port; removed in phase 4 | 1, 4 |
| `web/database/` | New: `migrations/0001_tables.sql`, `migrate.mjs`, `copy-from-sqlite.mjs` | 2 |
| `web/infrastructure/postgres/` | New: `pool.ts`, `PgDividendStore.ts` | 2 |
| `web/infrastructure/config.ts`, `web/composition.ts` | `DIVIDENDS_DATABASE_URL` | 2 |
| `web/package.json` | `pg`, `@types/pg` | 2 |
| `web/tests/` | The tests above, and a throwaway-database helper | 1, 2 |
| `.github/workflows/ci.yml` | A Postgres 18 service | 2 |
| `scripts/` | New: `server-setup.sql`, `web-grants.sql`, `check-rights.sh`. Changed: `server-setup.sh`, `deploy.sh`, `backup-db.sh` | 3 |
| `deploy/systemd/` | After Postgres; no write access in phase 4 | 3, 4 |
| Docs | As listed above | with each phase |
