# 0004. A SQLite file the website owns

Status: accepted, 2026-12-21

## Context

The data is small: one owner's holdings, a close per ticker, a year of dividends, and a log of fetches.

## Decision

One SQLite file, `dividends.db`, in WAL mode, created by the website on first open. Each fetch is saved in one transaction, and a second fetch while one is running is refused.

## Consequences

- No database server to run or back up separately; the nightly backup copies one file.
- The website is the only writer, so there's no locking between processes beyond SQLite's own.
