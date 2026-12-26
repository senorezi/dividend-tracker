# Plan: a Dividend Calculator project — your holdings, their value and each one's next dividend, behind a Google sign-in

> **History.** This plan was written in the `discount-tracker` repository (now Past Discounts), where the Dividend Tracker was built as the **Dividend Calculator**, a project inside the portfolio site at `pastdiscounts.com/dividend-calculator`. It moved to this repository on 2026-12-25 (see [the manual](../dividend-tracker.md#history)). Paths below are the old ones: `/dividend-calculator` is now `/`, and `/api/dividend-calculator/…` is `/api/…`.

Status (2026-12-21):

| Phase | Status |
|---|---|
| 1 (the database and the daily fetch) | **Deployed 2026-12-21** (commit b613c5d). See [Phase 1 results](#phase-1-results). |
| 2 (the page, with the sample portfolio) | **Deployed 2026-12-21** (commit b613c5d). See [Phase 2 results](#phase-2-results). |
| 3 (Google sign-in; your holdings when signed in) | **Deployed 2026-12-21** (commit b613c5d). See [Phase 3 results](#phase-3-results). Waiting on your settings in the server's `web.env` (Rollout step 3). |
| 4 (adding, editing and removing holdings in the page) | **Deployed 2026-12-21** (commit b613c5d). See [Phase 4 results](#phase-4-results). |

**Deployed to https://pastdiscounts.com on 2026-12-21** (commit b613c5d), all four phases together: `server-setup.sh` (the `dividends` folder, the units, `dividend-refresh.timer`, Caddy, the new `web.env` lines), then `deploy.sh` (both test suites and the build passed on the server). Checked through Cloudflare: `/past-discounts`, `/dividend-calculator` and `/dividend-calculator/sign-in` 200; `/api/dividend-calculator/portfolio` 200 twice with the sample, `Cache-Control: private, no-store`, `cf-cache-status: DYNAMIC`; `POST /api/dividend-calculator/refresh` 404 (Caddy); `PUT /api/dividend-calculator/holdings` without a cookie 401; `/api/auth/google` redirects to `?error=unavailable` until the Google settings are in; `/api/categories` unchanged (`public, max-age=300`). **Still to do:** you fill `MASSIVE_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `AUTH_ALLOWED_EMAIL` in `/etc/discount-tracker/web.env` (Rollout step 3); then Claude restarts the site, runs the first fetch by hand (step 6) and checks sign-in. Until then the server's sample shows "Prices aren't in yet".

Parts touched: **the portfolio site** (a second project in the Projects menu) and **the server** (a new timer, a new database file, env settings, Caddy). Past Discounts and ingest don't change: no `public.db`, `discounts.db`, redaction or `tracker` change.

## Goal

A second project in the portfolio, **Dividend Calculator**, at `/dividend-calculator`.

| | Signed out (anyone) | Signed in (you) |
|---|---|---|
| Who | Visitors, hiring managers | Only your Google account |
| Holdings | A **sample portfolio** with made-up shares and costs, labeled as a sample | Yours, typed into the page and saved in a new database |
| Prices and dividends | Real, fetched once a day | Real, fetched once a day |
| Editing | None | Add, change and remove holdings |

The page has, top to bottom: the title and a status line ("Prices as of close Fri, Dec 18"), a **bar chart of each holding's next dividend payout** (placed by pay date, height = $ payout), and a **table**, one row per ticker: ticker, avg cost, shares, current price, total value, gain/loss, next payout date, $ payout, with a totals row.

Data is fetched **once a day, in the morning, for the previous trading day's close**. Nothing calls the market-data API when someone opens the page. A ticker added today shows its price after tomorrow's fetch (you said a day late is fine).

## What the investigation found

**The site is public, with your name in the header.** A table of real shares, costs and dollar totals there would publish your positions under your name. Your answer (2026-12-21): sign in with Google to see your data; signed-out visitors see dummy data.

**The free API: Massive (formerly Polygon.io)**, your choice on 2026-12-21. Read from its docs on 2026-12-21:

| | What the docs say |
|---|---|
| Dividends | `GET /stocks/v1/dividends`, "included in all Stocks plans", updated daily, 2 years of history on the free Basic plan. Filters: `ticker.any_of` (comma-separated, so **every ticker in one call**), `ex_dividend_date.gte`, `limit` up to 5000, `sort`. Fields: `ticker`, `cash_amount`, `declaration_date`, `ex_dividend_date`, `record_date`, `pay_date`, `frequency` (0 irregular, 1 annual, 2 semi-annual, 4 quarterly, 12 monthly, …), `distribution_type` (recurring, special, …). The older `/v3/reference/dividends` is deprecated. |
| Price | `GET /v2/aggs/ticker/{ticker}/prev`, the previous day's bar (`c` is the close), "included in all Stocks plans", end-of-day on Basic. One ticker per call. |
**Checked with your free key on 2026-12-21** (read-only calls to `https://api.massive.com` with the key in an `Authorization: Bearer` header; script in the session's scratchpad, not the repo):

| Question | Answer |
|---|---|
| Every ticker's dividends in one call? | **Yes.** `ticker.any_of` with 10 tickers and `ex_dividend_date.gte=2025-11-01` returned 54 rows, no second page. |
| Announced but not yet paid dividends included? | **Yes.** 6 of the 10 tickers had a `pay_date` on or after 2026-12-21, each with its `declaration_date`: O $0.2745 paid 2027-01-15 (monthly), VZ $0.7075 on 2027-02-01, MSFT $0.98 on 2027-03-11 (declared 2026-12-02), and others. KO (last paid 2026-12-15), JNJ and PG had none announced, so they'd be estimated. |
| Fields actually returned | `ticker`, `cash_amount`, `currency`, `declaration_date`, `ex_dividend_date`, `record_date`, `pay_date`, `frequency`, `distribution_type`, `id`. The docs also list `split_adjusted_cash_amount` and `historical_adjustment_factor`; the free plan didn't return them, so the code doesn't use them. |
| Every ticker's close in one call (grouped daily)? | **Yes, on the free plan.** `/v2/aggs/grouped/locale/us/market/stocks/2026-12-18` returned 12,654 tickers, `BRK.B` included (KO closed at $93.38). |
| An unknown ticker | `/v2/aggs/ticker/ZZZZQ/prev` answers 200 with `resultsCount: 0`; in grouped daily it's simply missing. |
| Rate limit | **About 5 calls a minute.** The 7th call within a second got `429` ("You've exceeded the maximum requests per minute"), with no `Retry-After` header. |

Turned down: Alpha Vantage (25 calls a day, 2 per ticker: about 12 tickers), Yahoo Finance via `yfinance` (unofficial, against its terms, breaks without notice).

**What a day's fetch costs: 2 calls**, whatever the number of holdings: one for every ticker's dividends and one for every close (grouped daily). On a weekend or market holiday, grouped daily for that date has no results, so the job steps back a day at a time (13 seconds apart, at most 5 days). That's why nothing is fetched when the page opens, and the rate limit never matters.

**"Next dividend" often isn't announced yet.** Companies declare a dividend 2–6 weeks before paying it (MSFT declared on 2026-12-02 for a 2027-03-11 payment; KO, paid 2026-12-15, had nothing announced on 2026-12-21). Your answer (2026-12-21): estimate it from the last payment and mark it.

**The web side has never written data.** `web/` only reads `public.db` (`SqliteDiscountReadRepository`, `node:sqlite`, read-only). Holdings typed into the page need a database the website can write. `node:sqlite` (Node 22.14, as on the server) writes too, so no new package.

**"Same SQL instance":** SQLite has no server or instance; each database is a file. The new one is **`dividends.db`**, a separate file on the same server, opened with the same `node:sqlite`. Separate from `public.db` and the private database on purpose: `tracker publish` never sees it, so holdings can't reach the public data by mistake, and the website (user `web`) can own it without being given any access to the email data.

**Server sandbox.** `discount-web.service` runs as `web` with `ProtectSystem=strict` and only `/var/lib/discount-tracker/public` writable. The new database needs its own writable folder. Secrets go in `/etc/discount-tracker/web.env`, which the service already loads.

**Cloudflare caches `/api/`.** The cache rule (production plan, phase 8) makes `/api/*` cacheable and respects the origin's `Cache-Control`. Every API response today is `public, max-age=300` (`web/app/api/_lib/respond.ts`). **A response with your holdings must be `private, no-store`**, or Cloudflare could serve your portfolio to the next visitor. This is the single most important rule in the plan; it has its own tests and a `curl` check after deploy.

**Next.js 16 and sessions** (`node_modules/next/dist/docs/app/guides/authentication-with-cache-components.md`): with `cacheComponents`, reading `cookies()` in a page must sit behind `<Suspense>`, or the build fails. This site already avoids that: pages are client views over API routes, and only API routes may use `composition.ts` (`tests/architecture.test.ts`). The Dividend Calculator does the same: the page is a static shell, and the client view asks `/api/dividend-calculator/portfolio`, which reads the cookie and answers with the sample or your holdings. No session reads in components, and nothing about you in the static shell.

**Sign-in.** "Gmail authentication" here means **Sign in with Google** with only the `openid email` scopes: it tells the site which Google account you are, and nothing else. It has no Gmail access, and it's separate from the scraper's read-only Gmail login. These scopes are non-sensitive, so Google doesn't need to verify the app.

**Privacy page.** Past Discounts' Privacy page says "There are no accounts, no ads, no analytics and no cookies." That stays true for Past Discounts: the Dividend Calculator sets a cookie only when someone clicks **Sign in**, and only your account gets past it. The sign-in page says so in one line.

No discount data is involved, so no queries were run on `discounts.db` or `public.db`.

## Plan

Each phase works on its own and is tested before the next starts. Phases 1–4 deploy together, after phase 4 (until then there's no way to enter holdings on the server). Web layers are named as in the manual: `core/domain`, `core/application`, `infrastructure`, `app`.

### Phase 1: the database and the daily fetch

No page yet. At the end of the phase the server fills `dividends.db` every morning.

The checks this phase was to start with (rate limit, announced dividends, grouped daily) were done during planning on 2026-12-21; see [What the investigation found](#what-the-investigation-found).

**Code:**

1. **`core/domain/dividends.ts` (domain, pure):**
   - Types: `Holding` (ticker, shares, avgCost), `PriceBar` (ticker, close, asOf), `DividendRecord` (the Massive fields above), `NextPayout` (payDate, exDate, perShare, amount, `estimated` flag, and what an estimate was based on).
   - `nextPayout(records, today)`: the rules, each tested:
     - **Announced:** the earliest `pay_date` on or after today. A regular and a special dividend paid the same day are added together.
     - **Estimated:** otherwise, the latest recurring dividend (frequency 1, 2, 3, 4 or 12; weekly-style frequencies by days), its pay date moved forward one period at a time until it's on or after today, with the same amount per share.
     - **None:** no records in 2 years, only irregular or special ones, or the last payment more than two periods ago (a dividend that was probably cut). The table says "No dividend".
     - "Today" is the date in Eastern time, like the rest of the site.
   - `normalizeTicker`: uppercase, trimmed; `BRK.B` stays `BRK.B`.
2. **`core/domain/demoPortfolio.ts` (domain):** the sample holdings: about 6 well-known tickers with made-up shares and costs, including one monthly payer and one that pays no dividend, so the sample shows every state. Prices and dividends for them are fetched like yours, so the sample is real market data with made-up positions. (See [Open questions](#open-questions).)
3. **`core/application/dividendPorts.ts` (application):** `HoldingsStore` (list, save, remove), `MarketDataStore` (save and read prices, dividends and refresh runs), `MarketData` (fetch dividends for many tickers; fetch closes), and the existing `Clock`.
4. **`core/application/dividendUseCases.ts` (application):** `refreshMarketData()`: tickers = your holdings plus the sample's; dividends in one call since about 400 days ago; closes; save everything; record the run (start, end, how many tickers, any that weren't found, error). Refuses to start while a run that began under 30 minutes ago hasn't finished.
5. **`infrastructure/sqlite/SqliteDividendStore.ts` and `dividendSchema.ts` (infrastructure):** opens `dividends.db` read-write (WAL), creates the tables if they're missing. The web owns this schema; Python never opens the file.

   ```sql
   CREATE TABLE holdings (
     ticker     TEXT PRIMARY KEY,   -- "KO", "BRK.B"
     shares     REAL NOT NULL,      -- fractional shares allowed
     avg_cost   REAL NOT NULL,      -- per share, USD
     updated_at TEXT NOT NULL       -- ISO 8601 UTC
   );
   CREATE TABLE prices (
     ticker     TEXT PRIMARY KEY,
     close      REAL,               -- NULL when the API doesn't know the ticker
     as_of      TEXT,               -- the trading day of the close, YYYY-MM-DD
     status     TEXT NOT NULL,      -- ok | not_found
     fetched_at TEXT NOT NULL
   );
   CREATE TABLE dividends (
     ticker            TEXT NOT NULL,
     ex_dividend_date  TEXT NOT NULL,
     pay_date          TEXT,
     declaration_date  TEXT,
     cash_amount       REAL NOT NULL,  -- per share
     frequency         INTEGER,
     distribution_type TEXT,
     PRIMARY KEY (ticker, ex_dividend_date, distribution_type)
   );
   CREATE TABLE refresh_runs (
     id INTEGER PRIMARY KEY, started_at TEXT NOT NULL, finished_at TEXT,
     tickers INTEGER, not_found TEXT, error TEXT
   );
   ```

   A refresh replaces each fetched ticker's dividend rows in one transaction, so the page never sees half a day.
6. **`infrastructure/market/MassiveMarketData.ts` (infrastructure):** two calls, `/stocks/v1/dividends` (`ticker.any_of`, following `next_url`) and grouped daily for the latest trading day, with `fetch` passed in so tests don't touch the network. Grouped daily starts at yesterday (Eastern) and steps back a day while a date has no results (weekend, holiday), at most 5 days, 13 seconds apart. On a `429` it waits 60 s (Massive sends no `Retry-After`) and retries, up to 5 times, like the Gmail backfill. Only the holdings' tickers are kept from the 12,000-row response. The key is sent as a header, never in the URL or a log.
7. **`infrastructure/config.ts`:** `DIVIDENDS_DB` (default `../dividends.db` on the PC, like `public.db`), `MASSIVE_API_KEY`, `DIVIDENDS_REFRESH_SECRET`. Missing settings fail only the Dividend Calculator's routes, never Past Discounts.
8. **`composition.ts`:** `dividendServices()`, built once, next to `services()`.
9. **`app/api/dividend-calculator/refresh/route.ts` (entry point):** `POST` with `Authorization: Bearer <DIVIDENDS_REFRESH_SECRET>` runs `refreshMarketData()` and answers with the run's summary. Wrong or missing secret: 401. Caddy also refuses this path from outside (Rollout), so only the server itself can call it.
10. **Server:** `deploy/systemd/dividend-refresh.service` (oneshot, `curl` to `127.0.0.1:3000` with the secret from `web.env`, a 15-minute limit) and `dividend-refresh.timer` (**7:00 AM Eastern daily**, after the 6:00 email run, `Persistent=true`). Monday's run gets Friday's close. `scripts/server-setup.sh` creates `/var/lib/discount-tracker/dividends` (owner `web`, group `web`, setgid, `2770`), installs the units, and `discount-web.service` gains that folder in `ReadWritePaths`. `scripts/backup-db.sh` also backs up `dividends.db` (the `tracker` user is in the `web` group, as for `public.db`).

**Tests (written first):**

| File | Cases |
|---|---|
| `web/tests/domain/dividends.test.ts` (new) | Announced: earliest future pay date; a regular and a special on the same day add up; a past pay date isn't "next". Estimated: quarterly moves 3 months, monthly 1, annual 12; moved more than one period when the last payment is old; month-end dates (Jan 31 + 1 month); flagged `estimated` with its source payment. None: no records; only special/irregular; last payment over two periods ago. "Today" in Eastern time near midnight UTC. `normalizeTicker`. |
| `web/tests/domain/demoPortfolio.test.ts` (new) | Unique tickers; positive shares and costs; at least one monthly payer and one non-payer. |
| `web/tests/application/dividendUseCases.test.ts` (new) | With fakes: fetches the union of your tickers and the sample's, once each; records a run with its counts; marks a ticker the API doesn't know as `not_found`; a failed fetch is recorded as an error and keeps yesterday's data; a second run during a running one is refused. |
| `web/tests/infrastructure/SqliteDividendStore.test.ts` (new) | On a temporary file: tables created on first open; reopening an existing file works; a refresh replaces a ticker's dividends without touching others; holdings save, update and remove. |
| `web/tests/infrastructure/MassiveMarketData.test.ts` (new) | With a fake `fetch` and canned JSON shaped like the real responses of 2026-12-21: the URL has `ticker.any_of`; `next_url` is followed; grouped daily steps back over a weekend and stops after 5 empty days; only the asked tickers are returned, and a missing one comes back as not found; a `429` waits and retries, then gives up after 5; the key is in a header, not the URL. |
| `web/tests/api/refresh.test.ts` (new) | No secret or a wrong one: 401, and the use case isn't run. |
| `web/tests/architecture.test.ts` | Unchanged; must still pass with the new files. |

### Phase 1 results

Built on 2026-12-21, after your approval the same day. Not deployed: phases 1–4 deploy together.

**What was built:**

- **Domain:** `core/domain/dividends.ts` (`Holding`, `DividendRecord`, `NextPayout`, `nextPayout`, `marketDate`, `normalizeTicker`, `MARKET_TIME_ZONE`) and `core/domain/demoPortfolio.ts` (KO 120 @ $58.40, JNJ 40 @ $152.10, O 200 @ $54.75, VZ 150 @ $39.20, MSFT 25 @ $310.50, BRK.B 10 @ $350; open question 1's proposal, still yours to change).
- **Application:** `dividendPorts.ts` (`HoldingsStore`, `MarketDataStore`, `MarketData`) and `dividendUseCases.ts` (`refreshMarketData`).
- **Infrastructure:** `SqliteDividendStore.ts` and `dividendSchema.ts` (the schema above), `MassiveMarketData.ts`, and three settings in `config.ts`.
- **Entry points:** `composition.ts` gains `dividendServices()` and `dividendRefreshSecret()`; `app/api/dividend-calculator/refresh/route.ts` with its logic in `app/api/_lib/refresh.ts`.
- **Server:** `deploy/systemd/dividend-refresh.service` and `.timer`; `discount-web.service` (the dividends folder writable, `UMask=0002`); `discount-backup.service` and `scripts/backup-db.sh` (back up `dividends.db`); `scripts/server-setup.sh` (the folder, the units, the `web.env` lines); the Caddyfile (404 for the refresh path); a comment in `healthcheck-ping.sh`.

**Tests (written first; all 6 suites failed because the modules didn't exist, then passed):**

| File | Tests |
|---|---|
| `web/tests/domain/dividends.test.ts` (new) | 16: announced (earliest, due today, regular + special, no pay date yet, past ignored); estimated (quarterly, monthly/semi-annual/annual, weekly, several periods, month ends without drift, latest recurring); none (no records, only special/irregular, cut, exactly two periods); Eastern date; tickers |
| `web/tests/domain/demoPortfolio.test.ts` (new) | 3 |
| `web/tests/application/dividendUseCases.test.ts` (new) | 8: union of tickers, dates asked, what's saved and recorded, not found, failure keeps the data, no trading day, a running run refused, a dead one replaced |
| `web/tests/infrastructure/SqliteDividendStore.test.ts` (new) | 6: tables on first open and reopen, holdings, replacing one ticker's dividends, not found keeps the last close, no tickers, runs |
| `web/tests/infrastructure/MassiveMarketData.test.ts` (new) | 9: one call with the key in a header, `next_url`, a `next_url` on another host refused, no tickers, `429` retries and giving up, errors without the key, grouped daily keeping asked tickers, weekend and holiday, giving up after 5 weekdays |
| `web/tests/api/refresh.test.ts` (new) | 4: the right secret runs it (`private, no-store`); 6 wrong headers get 401 without running; no secret configured is 503; 409 and 502 |

**Checks (2026-12-21):**

| Check | Result |
|---|---|
| `npm test` | 194 passed, 24 files (46 new) |
| `npx tsc --noEmit` | No errors |
| `npm run lint` | No errors |
| `npm run build` | Passed; `/api/dividend-calculator/refresh` is dynamic, every other route as before |
| Python `pytest` | 122 passed |
| Impeccable | Not run: no visitor-facing change in this phase |

**Measured (2026-12-21, about 3:47 PM Eastern):** one real `refreshMarketData()` with your key, into a throwaway `dividends.db` in the session's scratchpad (the code under test, not a copy). 2 API calls, under a second. Yesterday was a Sunday, so it skipped the weekend and used Friday Dec 18's closes. Stored 6 closes and 35 dividends, none not found. Next payouts: O $0.2745 on Jan 15, VZ $0.7075 on Feb 1 and MSFT $0.98 on Mar 11 (announced); JNJ $1.34 around Mar 8 and KO $0.53 around Mar 15 (estimated); BRK.B none.

**Different from the plan:**

- **The refresh logic is in `app/api/_lib/refresh.ts`, and the test covers it,** not the route file: the route would open the real database through `composition.ts`. The route is three lines. The secret is compared in constant time, and an empty `DIVIDENDS_REFRESH_SECRET` turns the endpoint off (503) rather than accepting an empty header.
- **`composition.ts` exports `dividendRefreshSecret()`,** because `tests/architecture.test.ts` keeps API routes from importing `infrastructure/config.ts`.
- **`server-setup.sh` generates `DIVIDENDS_REFRESH_SECRET` itself** (`openssl rand -hex 32`, once) and adds an empty `MASSIVE_API_KEY` line, so you only paste the key. Rollout step 3 changes to match.
- **Server permissions:** `discount-web.service` gets `UMask=0002`, so `dividends.db` and its `-wal`/`-shm` files are group-writable, and `discount-backup.service` may write the dividends folder. SQLite may need to write `dividends.db-shm` to read a WAL database, even read-only. Without this the nightly backup of `dividends.db` could fail. A failed `dividends.db` backup is reported and doesn't fail the private database's backup.
- **An optional health check,** `HEALTHCHECK_DIVIDENDS_URL` in `web.env`, like the email run's.
- **`distribution_type` is stored as `''` when Massive leaves it out,** because it's part of the primary key; it reads back as null.
- **The refresh's summary has no run id,** since nothing uses it.

### Phase 2: the page, with the sample portfolio

Anyone can open `/dividend-calculator` and see the sample, priced from phase 1's data.

**Code:**

1. **`lib/routes.ts`:** `DIVIDEND_CALCULATOR = "/dividend-calculator"` and `dividendCalculatorPath(page)`, like `pastDiscountsPath`. `HOME` stays Past Discounts.
2. **`lib/projects.ts`:** a second entry, `dividend-calculator`, "Dividend Calculator", after Past Discounts.
3. **`core/domain/dividends.ts`:** `portfolioRows(holdings, prices, payouts)`: per row, total value (shares × close), cost (shares × avg cost), gain/loss in dollars and percent, and the $ payout (shares × amount per share); and `portfolioTotals(rows)`: total value, total cost, gain/loss, and the sum of the next payouts. A row without a price yet has no value or gain (shown as "—", with "price after tomorrow's update"), and is left out of the totals, which then say "of 5 holdings with a price".
4. **`core/application/dividendUseCases.ts`:** `getPortfolio(owner)`: the sample when `owner` is null; phase 3 passes your holdings. Returns the rows, the totals, the chart points, the prices' date, and the last run (time, and an error if the latest run failed).
5. **`app/api/dividend-calculator/portfolio/route.ts`:** `GET`. **Always `Cache-Control: private, no-store`**, even for the sample, so a cached sample can't be served to you and a cached portfolio can't be served to anyone. `respond.ts` gains a `cache: "public" | "private"` option; existing routes keep `public, max-age=300`.
6. **`app/dividend-calculator/layout.tsx`:** `PortfolioShell current="dividend-calculator"`, tab titles (`%s · Dividend Calculator`), and the project's footer: "Prices are the previous trading day's close, from Massive. Dividends after the next announced one are estimates. Not financial advice."
7. **`app/dividend-calculator/page.tsx`** renders the header and, in `<Suspense>`, the client view **`_components/DividendView.tsx`**, which fetches the portfolio. Components (see [Design](#design)): `PayoutChart.tsx`, `HoldingsTable.tsx`, and `_components/dividends.module.css`.
8. **`lib/format.ts`:** dollars with cents (`$1,234.56`), signed gain/loss (`+$120.40`, `−$35.10`, with a real minus sign), percent with one decimal.

**Tests (written first):**

| File | Cases |
|---|---|
| `web/tests/domain/dividends.test.ts` | Value, cost, gain/loss and percent for one row; avg cost 0 gives no percent; payout = shares × per share with fractional shares; a row without a price is "—" and outside the totals; a non-payer has no payout; totals add up (`toBeCloseTo`). Chart points: one per holding with a payout, sorted by pay date, then ticker; estimated ones flagged. |
| `web/tests/application/dividendUseCases.test.ts` | `getPortfolio(null)` is the sample and never reads your holdings; the prices' date and a failed latest run are passed through. |
| `web/tests/api/respond.test.ts` | The private option sends `private, no-store`; the default is unchanged. |
| `web/tests/api/portfolio.test.ts` (new) | The portfolio route's response is `private, no-store`. |
| `web/tests/lib/routes.test.ts`, `projects.test.ts` | `dividendCalculatorPath`; the new project is listed second, its link equals `dividendCalculatorPath()`; Past Discounts is still first and still `HOME`. |
| `web/tests/lib/format.test.ts` (new, or in an existing format test) | Money, signed gain/loss with a minus sign, percent. |
| `web/tests/lib/links.test.ts` | Also flags `"/dividend-calculator` written by hand outside `routes.ts`. |

**Then:** Impeccable `audit` and `polish` on `PayoutChart` and `HoldingsTable`, and `impeccable detect --json --changed`. Read the `dataviz` skill before writing the chart. `npm run build` must list `/dividend-calculator` as static (the data comes from the API).

### Phase 2 results

Built on 2026-12-21, after your approval the same day. Not deployed: phases 1–4 deploy together.

**What a visitor sees at `/dividend-calculator`:** "Dividend Calculator" second in the Projects menu, marked while you're in it. Under the title, a note that this is a sample portfolio and a line with the prices' date and the last update (it warns when the data is more than 4 days old or the last run failed). Then the payout chart: one bar per holding with a next payout, sorted by pay date, solid when announced and dashed when estimated, with a tooltip on hover or keyboard focus (date, amount, shares × per share). Then the table: ticker, avg cost, shares, price, value, gain/loss, next payout and payout, sortable by every column, with a totals row. The footer says the prices are the previous trading day's close and later dividends are estimates.

**What was built:**

- **Domain:** `dividends.ts` gains `Quote`, `PriceStatus`, `PortfolioRow`, `PortfolioTotals`, `PayoutPoint`, `Portfolio`, and `portfolioRows`, `portfolioTotals`, `payoutPoints`.
- **Application:** `getPortfolio(owner)`. `null` gives the sample without reading your holdings; a non-null owner already reads them, so phase 3 only has to pass it.
- **Entry points:** `app/api/dividend-calculator/portfolio/route.ts` (`GET`, `private, no-store`); `respond.ts` gains `respondPrivate()` and `PRIVATE_CACHE_CONTROL`.
- **Pages:** `app/dividend-calculator/layout.tsx` (shell, titles, footer), `page.tsx` (a static header, then the client view), and `_components/DividendView.tsx`, `PayoutChart.tsx`, `HoldingsTable.tsx`, `dividends.module.css`.
- **lib:** `routes.ts` (`DIVIDEND_CALCULATOR`, `dividendCalculatorPath()`), `projects.ts` (the second project), `format.ts` (money, signed money and percent, per share, shares), `dividendText.ts` (the status line, the table's cells, the tooltip's math, the chart's summary for screen readers), `holdingsTable.ts` (sorting), `palette.ts` (`CHROME.hover`).

**Tests (written first; the new ones failed because the code didn't exist, then passed):**

| File | Tests |
|---|---|
| `web/tests/domain/dividends.test.ts` | 26 (10 new): one row's value, cost, gain and percent; avg cost 0; fractional shares; a row without a price; a non-payer; totals of priced rows only; chart points sorted by date then ticker, estimated ones flagged |
| `web/tests/application/dividendUseCases.test.ts` | 12 (4 new): `getPortfolio(null)` is the sample and doesn't read holdings; prices' date and last run passed through; a failed run's error; an owner's holdings |
| `web/tests/api/respond.test.ts` | 6: `respondPrivate` sends `private, no-store`, its errors too; `respond` unchanged |
| `web/tests/api/privateRoutes.test.ts` (new) | 2: every route under `app/api/dividend-calculator/` answers through `respondPrivate` or `refreshResponse` |
| `web/tests/lib/format.test.ts` (new) | 5 |
| `web/tests/lib/dividendText.test.ts` (new) | 14 |
| `web/tests/lib/holdingsTable.test.ts` (new) | 5 |
| `web/tests/lib/routes.test.ts`, `projects.test.ts`, `links.test.ts` | Extended: `dividendCalculatorPath`, the project listed second, `"/dividend-calculator` by hand outside `routes.ts` flagged |

**Checks (2026-12-21):**

| Check | Result |
|---|---|
| `npm test` | 241 passed, 28 files (47 new since phase 1) |
| `npx tsc --noEmit` | No errors |
| `npm run lint` | No errors |
| `npm run build` | Passed; `/dividend-calculator` static, `/api/dividend-calculator/portfolio` and `/refresh` dynamic |
| Python `pytest` | 122 passed |
| Impeccable `audit` | 18/20, saved to `.impeccable/audit/2026-12-21T21-05-59Z__web-app-dividend-calculator.md` |
| `impeccable detect --json --changed` | `[]` |
| Built HTML | One `<main>`, `aria-current` on the Dividend Calculator link, title "Dividend Calculator · Carl Castillo" |

**Polish fixes from the audit:** the notes in `title` tooltips (an estimate's basis, a missing price) are also screen-reader text in the row; the chart's key shows only the kinds on the chart; the hover wash comes from `CHROME.hover` instead of a hard-coded color. Not checked in a browser: the dev server wasn't running, so screenshots weren't taken.

**Local data:** the PC's `dividends.db` was filled by one real refresh (6 tickers, 35 dividends, prices as of Friday 2026-12-18), so the page has data on the dev server. It's gitignored.

**Different from the plan:**

- **`respondPrivate()` instead of a `cache` option** on `respond()`, and **`privateRoutes.test.ts` instead of `portfolio.test.ts`:** a route test would open the real database, so a test reads every Dividend Calculator route file and fails if one answers any other way. A future route can't forget.
- **No `<Suspense>` in `page.tsx`:** the header is static and `DividendView` is a client component that fetches the API, so nothing on the server waits.
- **`lib/dividendText.ts` and `lib/holdingsTable.ts`:** the wording and sorting the components need, as tested plain functions (components have no test runner).

### Phase 3: Google sign-in, and your holdings when signed in

**Code:**

1. **`core/application/auth.ts` (application):** `signIn(code, verifier)`: asks an `IdentityProvider` port for the Google account, accepts it only if its email equals `AUTH_ALLOWED_EMAIL` and Google says it's verified, and returns a session (email, expiry 30 days). `isAllowed(email)` compares case-insensitively.
2. **`infrastructure/auth/GoogleIdentity.ts`:** the sign-in redirect URL (`openid email`, `state`, a `nonce`, PKCE) and the code exchange at Google's token endpoint with the client secret. The ID token comes straight from Google over HTTPS, so per Google's docs its signature check can be skipped; its `aud`, `iss`, `exp`, `nonce` and `email_verified` are still checked.
3. **`infrastructure/auth/sessionCookie.ts`:** the session cookie `dc_session`: the email and expiry, signed with HMAC-SHA256 (`SESSION_SECRET`, `node:crypto`), `HttpOnly`, `Secure` (not on `localhost`), `SameSite=Lax`, 30 days. A sign-in cookie `dc_oauth` holds `state`, `nonce` and the PKCE verifier for 10 minutes. No session table: there's one user.
4. **Routes:** `app/api/auth/google/route.ts` (`GET`: sets `dc_oauth`, redirects to Google), `app/api/auth/google/callback/route.ts` (checks `state`, signs in, sets `dc_session`, clears `dc_oauth`, goes to `/dividend-calculator`; on failure goes to the sign-in page with `?error=not-allowed` or `?error=failed`), `app/api/auth/sign-out/route.ts` (`POST`: clears the cookie). All `no-store`.
5. **`/api/dividend-calculator/portfolio`** reads `dc_session`: valid → your holdings (`getPortfolio(owner)`), and the response says `signedIn: true`; anything else → the sample.
6. **`app/dividend-calculator/sign-in/page.tsx`:** the login page you asked for: one **Sign in with Google** button, one line ("Only the owner's account can sign in. Signing in sets one cookie that keeps you signed in for 30 days."), and the error messages. Visitors who aren't you see "That Google account can't sign in here", and the sample is one link away.
7. **The status line** on the calculator: "Sample portfolio · Sign in" when signed out; "Your holdings · Sign out" when signed in.
8. **`config.ts`:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_ALLOWED_EMAIL`, `SESSION_SECRET`, `SITE_URL` (for the redirect URI: `https://pastdiscounts.com/api/auth/google/callback`, and `http://localhost:3000/…` on the PC in `web/.env.local`, which `.gitignore` already covers).

**Tests (written first):**

| File | Cases |
|---|---|
| `web/tests/application/auth.test.ts` (new) | With a fake provider: your email signs in; another email, or an unverified one, is refused; case doesn't matter; the session lasts 30 days from the clock. |
| `web/tests/infrastructure/sessionCookie.test.ts` (new) | Sign then verify; a changed payload, a changed signature, another secret, or an expired cookie is rejected; the cookie's flags (`HttpOnly`, `SameSite=Lax`, `Secure` except on localhost). |
| `web/tests/infrastructure/GoogleIdentity.test.ts` (new) | The redirect URL's scopes, `state`, PKCE challenge and redirect URI; with a fake `fetch`: a token whose `aud`, `iss`, `nonce` or `exp` is wrong is refused. |
| `web/tests/api/portfolio.test.ts` | No cookie or a bad one: the sample. A valid one: your holdings. **Both `private, no-store`.** |
| `web/tests/api/auth.test.ts` (new) | Callback with a mismatched `state`: no session, redirect with an error. Sign-out clears the cookie. |

**Then:** Impeccable on the sign-in page and the status line (`audit`, `polish`, detector).

### Phase 3 results

Built on 2026-12-21, after your approval the same day. Not deployed: phases 1–4 deploy together. **Not yet tried against Google:** that needs the web client from Rollout step 2 and the settings in `web/.env.local`; every step is covered by tests with a fake Google.

**What a visitor sees:** the status line ends with **Sign in**, which opens `/dividend-calculator/sign-in`: a header, one card with **Sign in with Google** and the note "Only the owner's Google account can sign in. Signing in sets one cookie that keeps you signed in for 30 days.", and "See the sample portfolio" under it. Someone else's Google account comes back to the same page with "That Google account can't sign in here. Only the owner's account can." Signed in, you see your holdings (none until phase 4), and the status line reads "Your holdings. Sign out".

**What was built:**

- **Application:** `core/application/auth.ts` (`makeAuth`: `startSignIn`, `finishSignIn`, `owner`) and `authPorts.ts` (`IdentityProvider`, `Signer`).
- **Infrastructure:** `infrastructure/auth/GoogleIdentity.ts` (the sign-in address with PKCE S256 and a nonce; the code exchange; the ID token's issuer, audience, expiry and nonce checked) and `HmacSigner.ts`; `config.ts` gains the five settings and `authReady()`.
- **Entry points:** `composition.ts` gains `authServices()` (null until the settings are all there) and `siteUrl()`. Routes `app/api/auth/google`, `google/callback` and `sign-out`, with their logic in `app/api/_lib/auth.ts` and `cookies.ts`; the portfolio route's logic moved to `app/api/_lib/portfolio.ts` and now reads the session.
- **Pages:** `app/dividend-calculator/sign-in/page.tsx` and `SignInMessage.tsx`; `DividendView.tsx` gains Sign in / Sign out.
- **lib:** `routes.ts` (`SIGN_IN_WITH_GOOGLE`, `GOOGLE_CALLBACK`, `SIGN_OUT`), `dividendText.ts` (`signInError`).
- **Server:** `scripts/server-setup.sh` adds empty `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_ALLOWED_EMAIL`, `SITE_URL=https://pastdiscounts.com` and a generated `SESSION_SECRET` to `web.env`.

**Tests (written first; the 6 new files failed because the modules didn't exist, and the extended ones failed on the missing exports, then all passed):**

| File | Tests |
|---|---|
| `web/tests/application/auth.test.ts` (new) | 10: the pending token's contents and 10 minutes; the owner signs in for 30 days; case and spaces ignored; another account, an unverified one or an empty email refused; nobody when no owner is set; a wrong or missing state, code, cookie, Google's error, an expired or wrong-kind token fail without asking Google; Google refusing; `owner` for a valid, forged, expired, wrong-kind or other-email session; a changed owner email ends the session |
| `web/tests/infrastructure/HmacSigner.test.ts` (new) | 4: round trip; a changed payload, signature or secret refused; malformed and non-object tokens; a short secret |
| `web/tests/infrastructure/GoogleIdentity.test.ts` (new) | 7: the sign-in address (scopes, state, nonce, S256 challenge, no secret in it); new random values each time; the code exchange's form; the issuer without https; an unverified email; wrong audience, issuer, nonce or expiry refused; Google's errors never show the secret |
| `web/tests/infrastructure/config.test.ts` (new) | 3: defaults, the settings read, `authReady` |
| `web/tests/api/cookies.test.ts` (new) | 6: reading, `Secure` only on https, clearing |
| `web/tests/api/authRoutes.test.ts` (new) | 9: sign-in sets the pending cookie and redirects; not configured; the callback passes Google's answer and the cookie; success sets the session and clears the pending cookie; failure redirects with the reason and sets no session; sign-out (303); all `private, no-store` |
| `web/tests/api/portfolio.test.ts` (new) | 4: no cookie or a bad one gives the sample, a valid one your holdings, both `private, no-store`; not configured gives the sample |
| `web/tests/api/privateRoutes.test.ts` | Now also scans `app/api/auth/`, and a new test fails a `GET` route without `await connection()` |
| `web/tests/lib/routes.test.ts`, `dividendText.test.ts` | The sign-in paths; `signInError` |

**Checks (2026-12-21):**

| Check | Result |
|---|---|
| `npm test` | 288 passed, 35 files (47 new since phase 2) |
| `npx tsc --noEmit` | No errors |
| `npm run lint` | No errors |
| `npm run build` | Passed; `/dividend-calculator/sign-in` static; `/api/auth/google`, `/callback`, `/sign-out` and the portfolio route dynamic |
| Python `pytest` | 122 passed |
| `impeccable detect --json` on the changed UI files | `[]` |
| Design check | The page and the inline actions use the existing tokens; focus rings on every control; the error is Ink on a Wash tint with `role="alert"`; the button's border is Pencil Gray for 3:1 against the card. Not checked in a browser: the dev server wasn't running, so no screenshots |

**Different from the plan:**

- **The build caught a static callback.** Without sign-in settings, the callback answered without reading the request, so `npm run build` saved it as a static redirect. Every `GET` route under `app/api/auth/` and `app/api/dividend-calculator/` now starts with `await connection()`, and `privateRoutes.test.ts` fails one that doesn't.
- **The cookies are signed by `HmacSigner`, a `Signer` port,** and their headers are written in `app/api/_lib/cookies.ts`; the plan's single `sessionCookie.ts` became these two, so the use case (expiry, kind, owner) is tested with a fake signer.
- **`config.test.ts` and `authReady()`:** sign-in stays off, and the sign-in page says so, until all four settings are there and the secret is at least 32 characters.
- **The session also ends when `AUTH_ALLOWED_EMAIL` changes,** because every request compares the cookie's email with it.
- **Sign out is a plain form** (`POST`, then a 303 back), so it works without JavaScript.
- **The sign-in page isn't indexed** (`robots: noindex`), and its message for `?error=` only shows known reasons, never the parameter itself.
- **The plan's `tests/api/auth.test.ts` is `authRoutes.test.ts`** plus `cookies.test.ts`.

### Phase 4: adding, editing and removing holdings

**Code:**

1. **`app/api/dividend-calculator/holdings/route.ts`:** `PUT` (add or change: ticker, shares, avg cost) and `DELETE` (`?ticker=`). Each needs a valid session **and** an `Origin` header matching `SITE_URL` (with `SameSite=Lax`, this blocks another site from changing your holdings). 401 without a session, 403 on a wrong origin, 400 on bad input. `no-store`.
2. **`app/api/_lib/params.ts`:** zod: ticker 1–10 characters, letters, digits and one `.` (`BRK.B`), uppercased; shares above 0 and below a billion, up to 6 decimals; avg cost from 0 to $1,000,000. At most 50 holdings, so the chart and the table stay readable (the fetch is 2 calls at any size).
3. **`core/application/dividendUseCases.ts`:** `saveHolding`, `removeHolding`.
4. **`_components/HoldingForm.tsx`:** signed in only: an **Add holding** row above the table (Ticker, Shares, Avg cost, **Add**), and per row **Edit** (the row's shares and cost become fields, **Save** / **Cancel**) and **Remove** (asks once). A new ticker shows "Price after tomorrow's update" until the next run; one the API didn't know shows "Ticker not found" after it. Errors appear next to the field they're about.

**Tests (written first):**

| File | Cases |
|---|---|
| `web/tests/api/params.test.ts` | Ticker: `brk.b` → `BRK.B`; empty, too long, `A B`, `$KO` refused. Shares: 0, negative, too many decimals refused; 0.5 accepted. Avg cost: negative refused, 0 accepted. |
| `web/tests/api/holdings.test.ts` (new) | No session: 401 and nothing saved. Wrong or missing `Origin`: 403. A 51st holding: 400. A good `PUT` saves; `DELETE` removes. |
| `web/tests/application/dividendUseCases.test.ts` | Saving an existing ticker updates it; removing an unknown one does nothing; the next refresh fetches a newly added ticker. |

**Then:** Impeccable `harden` on the form (empty, error and overflow states), `audit` and `polish` on `HoldingForm` and `HoldingsTable`, detector.

### Phase 4 results

Built on 2026-12-21, after your approval the same day. Not deployed: phases 1–4 deploy together, and nothing is committed yet. Like phase 3, not yet tried in a browser: it needs sign-in set up (Rollout steps 2–3, or `web/.env.local` on the PC).

**What you see, signed in:** an **Add holding** form at the top of the Holdings card (Ticker, Shares, Avg cost per share, **Add holding**), and **Edit** and **Remove** on each row. Edit turns the row's avg cost and shares into fields with **Save** and **Cancel** (Enter and Escape work too); Remove asks "Remove KO?" in the row, with focus on **Keep**. Problems show under the field or the row, in Ink, not red. With no holdings: "No holdings yet. Add your first one above." At 50 holdings the form gives way to a note. Visitors see no change.

**What was built:**

- **Domain:** `MAX_HOLDINGS` (50) in `dividends.ts`.
- **Application:** `saveHolding(owner, holding)` and `removeHolding(owner, ticker)` in `dividendUseCases.ts`, each answering with the portfolio; `errors.ts` (`InvalidInputError`, for the 51st holding).
- **Entry points:** `app/api/dividend-calculator/holdings/route.ts` (`PUT`, `DELETE`) with its logic in `app/api/_lib/holdings.ts`; `respond.ts` answers `InvalidInputError` with a 400.
- **lib:** `holdingInput.ts`: `HoldingInput`, `TickerQuery` and `checkHolding`, shared by the form and the API.
- **Pages:** `_components/HoldingForm.tsx`, `holdingsApi.ts`; `HoldingsTable.tsx` gains `editable`, Edit, Remove, focus handling and a live region; `DividendView.tsx` passes the new portfolio back in.

**Tests (written first; the 4 new or changed files failed because the modules didn't exist, then passed):**

| File | Tests |
|---|---|
| `web/tests/lib/holdingInput.test.ts` (new) | 10: ticker (`brk.b` → `BRK.B`; empty, 11 characters, `A B`, `$KO`, two dots refused); shares (0.5, commas, numbers accepted; 0, negative, 7 decimals, a billion, empty, words, `1e3` refused); avg cost (0, `$`, commas accepted; negative, over $1,000,000 refused); `TickerQuery`; `checkHolding`'s per-field messages and the ticker you already hold |
| `web/tests/api/holdings.test.ts` (new) | 7: `PUT` saves and answers with the portfolio; `DELETE` removes; no or a bad session 401 without saving; a missing or other `Origin` 403 without saving; bad input and a non-JSON body 400; the full list's message as a 400; other methods 405. All `private, no-store` |
| `web/tests/application/dividendUseCases.test.ts` | 18 (6 new): adding answers with your portfolio; an existing ticker is updated, not added twice; the 51st refused while updating still works; a new ticker is fetched at the next refresh; removing; removing a ticker you don't hold does nothing |
| `web/tests/api/respond.test.ts` | 7 (1 new): `InvalidInputError` is a 400 with its message |
| `web/tests/api/privateRoutes.test.ts` | Now expects the holdings route too, answering through `holdingsResponse` |

**Checks (2026-12-21):**

| Check | Result |
|---|---|
| `npm test` | 312 passed, 37 files (24 new since phase 3) |
| `npx tsc --noEmit` | No errors |
| `npm run lint` | No errors (an effect that set state was rewritten to use a ref) |
| `npm run build` | Passed; `/api/dividend-calculator/holdings` dynamic, the pages static |
| Python `pytest` | 122 passed |
| `impeccable detect --json` on the changed UI files | `[]` |
| Impeccable `harden` (by reading the code: empty, error, overflow, narrow, keyboard) | Two fixes: the ticker field widened to fit 10 capitals; the row being edited tints with a background image, so the sticky ticker cell on a phone stays opaque. A wrong field gets a 2px Ink border rather than an inset shadow. Not checked in a browser: no screenshots, since the dev server wasn't running |

**Different from the plan:**

- **The rules live in `lib/holdingInput.ts`, not `params.ts`,** so the form checks with exactly what the API checks. The form also refuses a ticker you already hold (the API would quietly update it).
- **Each change answers with the whole portfolio,** so the page redraws without a second request.
- **A 51st holding is refused in the use case** (`InvalidInputError`), not the schema, because only the use case knows how many you have; updating one of the 50 still works.
- **`DELETE` of a ticker you don't hold answers 200** with your portfolio (nothing to remove), not 404.
- **Remove's confirmation puts focus on Keep,** so pressing Enter twice doesn't remove a holding.

## Design

Impeccable is installed. Its `shape` pass ran on 2026-12-21: project context loaded (`PRODUCT.md`, `DESIGN.md`), one round of questions, answered by you the same day (sign-in with dummy data for visitors, Massive, marked estimates, one bar per holding). The page sits inside the existing visual world ("The Price Ledger"), and the structure is fixed by your description, so no concept round was needed.

**The brief:**

- **Job and audience.** Two audiences. **You**, signed in, checking what's coming and how positions are doing, a few times a week: mode **Operate** (scan, compare, edit). **Visitors**, signed out, seeing what the project does: the sample must look like a working tool, not a placeholder, and say plainly that it's a sample.
- **Outcome.** In one look: when the next dividends arrive and how much each is, then each position's value and gain. The chart answers "what's coming", the table carries the numbers.
- **Visual direction: inherit.** The same tokens and rules as Past Discounts: Ledger Paper, Card White cards with hairlines, Ink and Pencil Gray, the system font, tabular figures. The chart's bars are Series 1 (Ledger Blue's twin), one color, because the bars are one series; tickers label them, not colors. **An estimated payout is a dashed outline with a Wash fill**, a solid bar is an announced one: the system's existing rule, "a dashed border, not color, marks a guess." The table marks estimates with the dashed tag "estimated".
- **Gain/loss without red and green.** The Ink-Only Chrome Rule and color-blind readability: gains and losses are written with a sign (`+$120.40 (+8.1%)`, `−$35.10 (−2.0%)`) in Ink. No color carries the meaning.
- **Structure.**
  - Header: "Dividend Calculator" (the one `<h1>`), a subtitle, then a status line: where the data is from and when ("Prices as of close Fri, Dec 18"), and Sample / Your holdings with Sign in / Sign out.
  - Chart card: one bar per holding with a payout, sorted by pay date, the x-axis label being ticker over date ("KO / Jan 15"), y-axis in dollars. Hover or focus shows: ticker, pay date, ex-dividend date, "$0.51 × 120 shares = $61.20", and "Announced Dec 1" or "Estimated from the Oct 1 payment". A note under the chart: "Dashed bars are estimates." With no payouts: "None of these holdings pays a dividend."
  - Table card: columns in your order; numbers right-aligned and tabular; a totals row (`<tfoot>`); sortable headers reusing the all-stores table's buttons; sorted by next payout date when the page opens. The table is the chart's accessible equal: every bar's numbers are in it.
  - Signed in: the **Add holding** row above the table, Edit / Remove per row (phase 4).
- **States.** Loading (the cards' frames with "Loading…", as on Compare); no holdings yet ("Add your first holding" with the form); a holding with no price yet; a ticker not found; a non-payer; an announced payout with no pay date yet ("Pay date not announced", no bar); the latest fetch failed ("The last update failed; showing Thu, Dec 17's prices"); data older than 4 days (the timer stopped) said the same way; the API unreachable ("Couldn't load data", as elsewhere).
- **Ranges.** 0 to 50 holdings; payouts from a few cents to thousands of dollars (the y-axis scales; labels stay readable); tickers up to 10 characters.
- **Responsive.** Under 640px the table scrolls sideways with the ticker column fixed on the left; the chart keeps its height and its bars narrow, and with more than about 12 bars the chart scrolls sideways instead of squeezing labels.
- **Accessibility.** WCAG 2.2 AA as in `PRODUCT.md`. Form fields with visible labels and `inputmode="decimal"`; errors tied to fields with `aria-describedby`; Remove confirms; focus returns to the row after Save or Cancel; the bars are keyboard-focusable with the tooltip on focus; `aria-live` announces "Saved" and "Removed".
- **Anti-goals.** No live prices or "market open" badges (the data is a day old on purpose), no red/green, no portfolio pie chart, no account settings, no new colors.

**Suggestions turned down:** a row of three summary figures over the chart (Total value, Gain/loss, Next 30 days) like the store page's. The totals row carries the same numbers, and you didn't ask for them; easy to add later.

## Rollout

Steps only you can do, before the deploy:

1. **Massive:** ~~sign up and get the free key~~ **Done 2026-12-21**; it's in `web/.env.local` on the PC (gitignored). It goes in the server's env file too (below), not through the chat.
2. **Google Cloud** (project **My First Project**, the one the scraper uses; see [Open questions](#open-questions)): Google Auth Platform → **Clients → Create client → Web application**, named "Portfolio sign-in", with redirect URIs `https://pastdiscounts.com/api/auth/google/callback` and `http://localhost:3000/api/auth/google/callback`. Copy the client ID and secret. The Gmail Desktop client isn't touched. When the domain moves (portfolio plan, phase 4), add the new domain's callback.
3. **Server env** (`ssh discount-tracker`, `sudo nano /etc/discount-tracker/web.env`), after `server-setup.sh` has run: paste your key after `MASSIVE_API_KEY=` (the script adds the line, `DIVIDENDS_DB` and a generated `DIVIDENDS_REFRESH_SECRET`; changed in phase 1). Phase 3 adds `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_ALLOWED_EMAIL` (your Google address), `SITE_URL=https://pastdiscounts.com` and `SESSION_SECRET`. Claude can give you the exact lines without the values.

Then Claude:

4. Commit, push, run `scripts/server-setup.sh` (the new folder, the units, the sandbox change, Caddy) and `deploy.sh`.
5. **Caddy:** `respond /api/dividend-calculator/refresh* 404` in the site block, so the refresh can only be started from the server.
6. `sudo systemctl start dividend-refresh` once, and read its journal.
7. **Checks with `curl` through Cloudflare:**

   | Request | Expected |
   |---|---|
   | `/dividend-calculator` | 200 |
   | `/api/dividend-calculator/portfolio` (twice) | 200, the sample, `cache-control: private, no-store`, and **no** `cf-cache-status: HIT` |
   | `/api/dividend-calculator/refresh` (`POST`) | 404 (Caddy) |
   | `/api/dividend-calculator/holdings` (`PUT`, no cookie) | 401 |
   | `/api/categories` | still cached as before |

8. You sign in at `/dividend-calculator/sign-in`, add your holdings, and see them priced after the next morning's run (or Claude starts a run by hand).

No `tracker reclassify`, no `public.db` rebuild, no `publish.toml` change.

## Docs to update

| File | What changes |
|---|---|
| `docs/discount-tracker.md` → opening paragraph and Dashboard intro | The portfolio has a second project; one paragraph on what the Dividend Calculator is, linking this plan. (The manual is about Past Discounts; the calculator gets a short section of its own rather than a second manual.) |
| `docs/discount-tracker.md` → new section **Dividend Calculator** | What it shows signed out and in; the daily fetch (time, Massive, rate limit); the next-payout rules; `dividends.db`'s schema; sign-in and the session cookie; why every response is `no-store`. |
| `docs/discount-tracker.md` → How it works (table) | Rows for the new files in `core/`, `infrastructure/`, `app/api/dividend-calculator/`, `app/api/auth/`, `app/dividend-calculator/`, `lib/routes.ts`, `lib/projects.ts` |
| `docs/discount-tracker.md` → Run it | `DIVIDENDS_DB` and the sign-in settings in `web/.env.local`; how to run a refresh locally |
| `docs/discount-tracker.md` → Files, Server, Scheduled task | `dividends.db`; the new timer and how to run it by hand; the backup now includes `dividends.db` |
| `docs/discount-tracker.md` → Troubleshooting | No new prices (timer, journal, Massive key, 429s); "That Google account can't sign in"; sign-in loops (redirect URI, `SITE_URL`, cookie on http) |
| `CLAUDE.md` | Layout: the second project and `dividends.db` as a private, gitignored file |
| `PRODUCT.md` | Operating Context: the portfolio's second project, private to its owner, with a sample for visitors |
| `DESIGN.md`, `.impeccable/design.json` | Payout bar chart (dashed estimates), holdings table with totals, holding form, sign-in page; run `/impeccable document` after phase 4 |
| `.claude/skills/cc-feature/SKILL.md` | The app now has a fourth part; `PayoutChart`, `HoldingsTable`, `HoldingForm` and the sign-in page as Impeccable targets; `dividends.db` in the standing rules |
| `docs/updates/2026-12-16-portfolio-site-plan.md` | Not edited (dated history); its "More projects" line is what this delivers |

Before finishing: grep every `*.md` and `web/app/**/*.tsx` for "first project", "one project", "no accounts", "no cookies" and "only `public.db`", and fix what's no longer true.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Who sees real holdings | **Only you, signed in with Google; others see a sample** | Your answer, 2026-12-21. The site shows your name. |
| Holdings: a JSON file or the page | **Typed into the page, saved in `dividends.db`** | Your answer, 2026-12-21 (was a JSON file). |
| Which database | **A new SQLite file, `dividends.db`, owned by the website** | SQLite has no instance to share; a separate file keeps holdings out of `tracker publish` and gives `web` write access to nothing else. |
| Data source | **Massive's free key** | Your choice. Official, one call for every ticker's dividends. |
| When it's fetched | **Once a day, 7:00 AM Eastern, by a timer; never when the page opens** | Your answer: yesterday's numbers are fine. Keeps the API's rate limit out of page loads. |
| Where the fetch runs | **In the website (an internal route a timer calls), not the Python `tracker`** | One language and one owner for `dividends.db`; the schema and the payout rules live once, on the web side. `tracker` stays the email scraper. Turned down: a Python command (two owners of one file, the schema in two places) and a Node script (needs a TypeScript runner the server doesn't have). |
| Next dividend not announced | **Estimate from the last payment, marked; dashed bar** | Your answer. Same "dashed = guess" rule as Past Discounts' guessed categories. |
| Chart | **One bar per holding's next payout** | Your answer. Payouts by month for 12 months is a later option. |
| Sign-in library | **Written here (Google's OAuth with PKCE, about 150 lines, tested), no Auth.js** | One user, one provider. Auth.js for Next.js 16 is still a beta with its own conventions. Turned down: Cloudflare Access (no sign-in page of your own, and no sample for visitors). |
| Session storage | **A signed cookie, no session table** | One user; signing out clears it, and changing `SESSION_SECRET` signs out everywhere. |
| Sample portfolio's prices | **Real prices and dividends, made-up shares and costs** | Fake prices for real tickers would look like errors; real data makes the sample look like the working tool it is. Costs nothing extra: the same 2 calls cover every ticker. |
| Prices: one call per ticker or grouped daily | **Grouped daily** | Works on the free plan (checked 2026-12-21): 1 call for every close, against 1 call per ticker at 5 a minute. |
| Gain/loss color | **None; signs and words** | The Ink-Only Chrome Rule and color-blind readability. |
| Every portfolio response | **`private, no-store`, the sample too** | Cloudflare caches `/api/`. One rule for the route is safer than a rule per case. |

## Later, not in this plan

- Payouts by month for the next 12 months, and a yearly income total.
- A summary row of figures (total value, gain/loss, next 30 days).
- Dividend history per holding; dividends you've actually received.
- A "Refresh now" button for a newly added ticker (it would spend API calls during the day).

## Open questions

1. **The sample portfolio.** Proposed: KO, JNJ, O (monthly), VZ, MSFT and BRK.B (no dividend), with round made-up share counts and costs. Fine, or other tickers?
2. **Google Cloud project for sign-in.** Proposed: a new Web client in the scraper's project, **My First Project**. Its consent screen is named "Past Discounts", so Google will say "Sign in to continue to Past Discounts". Only you will see it. Or a new project named for the portfolio (cleaner name, one more project to keep).
3. **What you hold.** Massive covers US stocks and ETFs. Do you hold mutual funds (VTSAX-style), non-US listings or anything in another currency? Those wouldn't get prices.
4. ~~About how many holdings?~~ **Moot (2026-12-21):** grouped daily works on the free plan, so the morning fetch is 2 calls at any size.

You'll type your holdings into the page after phase 4, so they never go into the repository or the chat.

## Files to change

| File | Change | Phase |
|---|---|---|
| `web/core/domain/dividends.ts`, `demoPortfolio.ts` | New: payout rules, row and total math, the sample | 1, 2 |
| `web/core/application/dividendPorts.ts`, `dividendUseCases.ts`, `auth.ts` | New: ports and use cases | 1–4 |
| `web/infrastructure/sqlite/SqliteDividendStore.ts`, `dividendSchema.ts` | New: `dividends.db` | 1 |
| `web/infrastructure/market/MassiveMarketData.ts` | New: the API client | 1 |
| `web/infrastructure/auth/GoogleIdentity.ts`, `sessionCookie.ts` | New: sign-in | 3 |
| `web/infrastructure/config.ts`, `web/composition.ts` | New settings; `dividendServices()` | 1, 3 |
| `web/app/api/dividend-calculator/{refresh,portfolio,holdings}/route.ts` | New | 1, 2, 4 |
| `web/app/api/auth/google/route.ts`, `google/callback/route.ts`, `sign-out/route.ts` | New | 3 |
| `web/app/api/_lib/respond.ts`, `params.ts` | Private caching option; holding input | 2, 4 |
| `web/app/dividend-calculator/layout.tsx`, `page.tsx`, `sign-in/page.tsx` | New | 2, 3 |
| `web/app/dividend-calculator/_components/DividendView.tsx`, `PayoutChart.tsx`, `HoldingsTable.tsx`, `HoldingForm.tsx`, `dividends.module.css` | New | 2, 4 |
| `web/lib/routes.ts`, `projects.ts`, `format.ts` | New path, menu entry, money formats | 2 |
| `web/tests/…` | See each phase | 1–4 |
| `deploy/systemd/dividend-refresh.service`, `.timer`; `deploy/systemd/discount-web.service` | New timer; writable folder | 1 |
| `deploy/caddy/Caddyfile` | Refuse the refresh path from outside | 1 |
| `scripts/server-setup.sh`, `scripts/backup-db.sh` | New folder and units; back up `dividends.db` | 1 |
| `.gitignore` | Already covers `*.db` and `.env*`; no change | |
| `docs/discount-tracker.md`, `CLAUDE.md`, `PRODUCT.md`, `DESIGN.md`, `.claude/skills/cc-feature/SKILL.md` | See [Docs to update](#docs-to-update) | 1–4 |
