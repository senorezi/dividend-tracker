# Architecture decision records

One short file per decision that shapes the system: the context, the decision, and what follows from it. A decision that changes later gets a new record that supersedes the old one; old records aren't rewritten. Records 0001–0004 were decided on 2026-12-21 while the site was the Dividend Calculator ([its plan's decisions](../updates/2026-12-21-dividend-calculator-plan.md#decisions)) and written down here on 2026-12-25.

| # | Decision | Status |
|---|---|---|
| [0001](0001-fetch-once-a-day-inside-the-website.md) | Fetch market data once a day, inside the website | Accepted 2026-12-21 |
| [0002](0002-massive-in-two-calls.md) | Massive's free plan, two calls per fetch | Accepted 2026-12-21 |
| [0003](0003-one-owner-hand-written-sign-in.md) | One owner, a hand-written Google sign-in, a signed cookie | Accepted 2026-12-21 |
| [0004](0004-sqlite-owned-by-the-website.md) | A SQLite file the website owns | Superseded by 0006 on 2026-12-28 |
| [0005](0005-own-repository-copied-not-filtered.md) | Its own repository, copied rather than history-filtered | Accepted 2026-12-25 |
| [0006](0006-postgres-for-the-portfolio-data.md) | Postgres for the portfolio's data | Accepted 2026-12-28 |
