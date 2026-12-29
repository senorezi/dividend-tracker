# 0006. Postgres for the portfolio's data

Status: accepted, 2026-12-28. Supersedes [0004](0004-sqlite-owned-by-the-website.md).

## Context

The data is still small: one owner, under two hundred rows. SQLite was fast enough and never failed. But the website, the part open to the internet, owned its file and could do anything to it, dropping a table included. By then the server ran Postgres for the other two projects, each set up, backed up and restored the same way, and this site was the exception.

## Decision

A database of its own, `dividends`, on the server's Postgres 18, with three accounts:

- `dividends-owner` owns the tables. Only a deploy uses it.
- `dividends`, the website, reads and changes rows, in transactions that are read-only unless they ask otherwise.
- `dividends-backup` reads.

No account can open another project's database. Table changes are numbered SQL files, run by `deploy.sh`. The use cases reach the data through one port, `DividendStore`, whose `changing` lets in one change at a time by locking `accounts`.

## Consequences

- Every deploy tries what each account may not do (`scripts/check-rights.sh`), and stops if any of it works.
- Asking the database now takes a wait, so another request can come between a look and a write. A rule such as "at most 5 accounts" and its write must be in one `changing`.
- Shares, costs and amounts are stored as exact decimals.
- Tests and development need a Postgres running. CI starts one.
- `dividends.db` and the code that reads it stay for at least a week as the way back ([plan](../updates/2026-12-28-postgres-plan.md), phase 4).
