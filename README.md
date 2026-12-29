# Dividend Tracker

Your stock holdings in up to 5 accounts, each holding's value, gain or loss, and next dividend, from the previous trading day's close. Visitors see a sample portfolio with real prices and dividends; the owner signs in with Google to see and edit theirs.

It's a portfolio project: a small Next.js site built with clean architecture, a hand-written OAuth sign-in, and a once-a-day fetch from a rate-limited market-data API.

**Live at https://dividends.carlcastillo.dev** since 2026-12-26. It was built on 2026-12-21 inside Past Discounts' website and moved to this repository on 2026-12-25.

## How it works

```mermaid
flowchart LR
    T["dividend-tracker-refresh.timer<br/>7:00 AM Eastern"] -->|"POST /api/refresh<br/>(server only)"| R["refresh use case"]
    R -->|"2 calls: dividends,<br/>grouped daily closes"| M["Massive API"]
    R --> D[("dividends<br/>Postgres")]
    B["browser"] -->|"GET /api/portfolio"| P["portfolio use case"]
    P --> D
    B -->|"Sign in with Google<br/>(PKCE, signed cookie)"| G["Google"]
    B -->|"change /api/holdings, /api/accounts<br/>(signed in)"| H["holdings and accounts<br/>use cases"]
    H --> D
```

- **Prices are a day old on purpose.** One fetch a morning, two API calls whatever the number of holdings, so a page view never touches the API's rate limit.
- **The next dividend** is the announced one when there is one; otherwise it's estimated from the last payment (quarterly, monthly or weekly) and drawn as a dashed bar.
- **A tab per account,** such as a brokerage account and a Roth IRA, and one that adds them together.
- **Only the owner signs in.** Everyone else sees a sample portfolio: real tickers, prices and dividends, made-up shares and costs. Every API response is `private, no-store`.

The reasoning behind each choice is in [the decision records](docs/adr/README.md).

## Repository

| Folder | What |
|---|---|
| `web/core/` | The rules (next payouts, the page's math) and the use cases, with the ports they need |
| `web/infrastructure/` | Postgres (and SQLite, until it's removed), the Massive client, Google sign-in, cookie signing, settings |
| `web/app/` | The page, the sign-in page and the API routes |
| `web/database/` | The tables, as numbered SQL files, and what applies them |
| `web/composition.ts` | The one place that wires adapters to ports |
| `deploy/`, `scripts/` | The server: systemd units, the Caddy site file, and the setup, deploy and backup scripts, with what each database account may do |
| `docs/` | [The manual](docs/dividend-tracker.md), [decision records](docs/adr/README.md), [plans](docs/updates/) |

## Run the tests

Needs Node 22 or later, and Postgres 18 with `DIVIDENDS_TEST_DATABASE_URL` set (see [the manual](docs/dividend-tracker.md#setting-up-postgres-on-the-pc)). From `web/`:

```powershell
npm ci
npm test
npx next typegen; npx tsc --noEmit
npm run lint
npm run build
```

---

Copyright © 2026 Carl Castillo. All rights reserved. The code is public to read; it isn't licensed for reuse.
