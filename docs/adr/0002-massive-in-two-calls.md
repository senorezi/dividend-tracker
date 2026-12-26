# 0002. Massive's free plan, two calls per fetch

Status: accepted, 2026-12-21

## Context

Per-ticker price calls would grow with the number of holdings, against a limit of about 5 calls a minute.

## Decision

Use Massive (formerly Polygon.io) and make two calls per fetch, whatever the number of holdings: the dividends endpoint with every ticker at once, and grouped daily, which returns every US ticker's close for one day. Weekends are skipped without a call; a holiday has no results, so the fetch steps back a weekday at a time, at most 5. A `429` waits a minute and retries, up to 5 times. The API key goes in a header, never in a URL or an error message.

## Consequences

- Up to 50 holdings, plus the sample's 6 tickers, cost the same two calls.
- The first full fetch (2026-12-21) took under a second.
- A ticker missing from the day's closes is marked "not found" and keeps its last price.
