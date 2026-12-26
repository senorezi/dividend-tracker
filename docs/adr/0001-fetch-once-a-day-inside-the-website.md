# 0001. Fetch market data once a day, inside the website

Status: accepted, 2026-12-21

## Context

The page needs each holding's latest close and its dividends. The data source allows about 5 calls a minute on its free plan. The owner is fine with yesterday's numbers.

## Decision

A systemd timer calls `POST /api/refresh` at 7:00 AM Eastern with a bearer secret; the website fetches and saves. A page view only reads the database, never the API. The endpoint is closed from outside at the web server (404), and the secret is compared in constant time.

Turned down: fetching on page load (rate limits and slow pages), a separate script (a second owner of the database and its schema, or a TypeScript runner on the server).

## Consequences

- Prices are always a trading day behind, and the page says which close they're from.
- One language and one owner for the database: the schema and the payout rules live once.
- A failed fetch leaves the previous day's data in place, and the systemd job fails so the monitor notices.
